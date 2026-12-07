const crypto = require('node:crypto');
const {signAccessToken, generateRefreshToken, hashToken} = require('../lib/tokens');
const {unauthorized, serviceUnavailable} = require('../lib/errors');

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    picture: user.picture || '',
    createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : null,
    // Development accounts have a made-up id that starts with "dev:".
    signInMethod: String(user.googleSub || '').startsWith('dev:') ? 'test' : 'google',
  };
}

function createAuthService({stores, googleVerifier, config, logger, now = () => new Date()}) {
  async function issueTokens(user, deviceId, familyId) {
    const refreshToken = generateRefreshToken();
    await stores.sessions.create({
      userId: user.id,
      deviceId,
      familyId,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(now().getTime() + config.refreshTokenTtlDays * MS_PER_DAY),
    });
    return {
      accessToken: signAccessToken({userId: user.id, role: user.role}, config),
      accessTokenExpiresInSeconds: config.accessTokenTtlSeconds,
      refreshToken,
    };
  }

  async function signInWithGoogle({idToken, deviceId, device = {}}) {
    if (!googleVerifier) {
      throw serviceUnavailable('auth_not_configured', 'Google sign-in is not configured on this server.');
    }

    let profile;
    try {
      profile = await googleVerifier.verify(idToken);
    } catch (error) {
      logger.warn({err: error}, 'Google ID token was rejected');
      throw unauthorized('invalid_google_token', 'Google sign-in could not be verified.');
    }
    if (!profile.emailVerified || !profile.email) {
      throw unauthorized('email_not_verified', 'The Google account email is not verified.');
    }

    return completeSignIn({profile, deviceId, device});
  }

  // Shared by Google sign-in and the development sign-in.
  async function completeSignIn({profile, deviceId, device}) {
    const email = profile.email.toLowerCase();
    const role = config.adminEmails.includes(email) ? 'admin' : 'user';
    let user = await stores.users.upsertFromGoogle({
      googleSub: profile.sub,
      email,
      name: profile.name,
      picture: profile.picture || '',
      role,
    });
    if (!user.trialEndsAt) {
      // First sign-in: the free trial starts now and is never reset.
      const startedAt = now();
      const endsAt = new Date(startedAt.getTime() + config.trialDays * MS_PER_DAY);
      user = await stores.users.startTrialIfMissing(user.id, startedAt, endsAt);
    }
    await stores.devices.upsert({
      userId: user.id,
      deviceId,
      model: device.model || '',
      androidVersion: device.androidVersion || '',
      appVersion: device.appVersion || '',
    });

    const tokens = await issueTokens(user, deviceId, crypto.randomUUID());
    return {user: publicUser(user), ...tokens};
  }

  // Development only. Lets the app be tested on a phone without Google. Mounted only when DEV_LOGIN=true.
  async function signInDev({email, deviceId, device = {}}) {
    return completeSignIn({
      profile: {sub: `dev:${email.toLowerCase()}`, email, emailVerified: true, name: email.split('@')[0]},
      deviceId,
      device,
    });
  }

  async function refresh({refreshToken}) {
    const session = await stores.sessions.findByTokenHash(hashToken(refreshToken));
    if (!session) {
      throw unauthorized('invalid_refresh_token', 'The refresh token is not valid.');
    }
    if (session.revokedAt) {
      // A rotated token was used again, so it was probably copied. End the whole session family.
      await stores.sessions.revokeFamily(session.familyId);
      logger.warn({familyId: session.familyId}, 'Refresh token reuse detected, session family revoked');
      throw unauthorized('refresh_token_reused', 'The refresh token was already used. Sign in again.');
    }
    if (new Date(session.expiresAt).getTime() <= now().getTime()) {
      throw unauthorized('refresh_token_expired', 'The session expired. Sign in again.');
    }
    const user = await stores.users.findById(session.userId);
    if (!user) {
      throw unauthorized('invalid_refresh_token', 'The refresh token is not valid.');
    }

    await stores.sessions.revoke(session.id);
    const tokens = await issueTokens(user, session.deviceId, session.familyId);
    return {user: publicUser(user), ...tokens};
  }

  async function logout({refreshToken}) {
    const session = await stores.sessions.findByTokenHash(hashToken(refreshToken));
    if (session) {
      await stores.sessions.revokeFamily(session.familyId);
    }
  }

  return {signInWithGoogle, signInDev, refresh, logout, publicUser};
}

module.exports = {createAuthService, publicUser};
