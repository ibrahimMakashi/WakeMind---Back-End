const crypto = require('node:crypto');
const jwt = require('jsonwebtoken');

const ISSUER = 'wakemind';
const ALGORITHM = 'HS256';
const REFRESH_TOKEN_BYTES = 32;

function signAccessToken({userId, role}, config) {
  return jwt.sign({role}, config.jwtSecret, {
    subject: userId,
    issuer: ISSUER,
    algorithm: ALGORITHM,
    expiresIn: config.accessTokenTtlSeconds,
  });
}

// Throws when the token is missing, tampered with, or expired.
function verifyAccessToken(token, config) {
  const payload = jwt.verify(token, config.jwtSecret, {issuer: ISSUER, algorithms: [ALGORITHM]});
  return {userId: payload.sub, role: payload.role};
}

function generateRefreshToken() {
  return crypto.randomBytes(REFRESH_TOKEN_BYTES).toString('base64url');
}

// Only the hash of a refresh token is stored.
function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

module.exports = {signAccessToken, verifyAccessToken, generateRefreshToken, hashToken};
