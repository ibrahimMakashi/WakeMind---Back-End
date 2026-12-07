const request = require('supertest');
const jwt = require('jsonwebtoken');
const {buildTestApp, googleToken, DEVICE_ID} = require('./helpers');

function signIn(app, token = googleToken('sub-1', 'ann@example.com'), extra = {}) {
  return request(app)
    .post('/v1/auth/google')
    .send({idToken: token, deviceId: DEVICE_ID, device: {model: 'IN2011', androidVersion: '13', appVersion: '0.0.1'}, ...extra});
}

describe('POST /v1/auth/google', () => {
  it('creates the user, records the device and returns tokens', async () => {
    const {app, stores} = buildTestApp();
    const res = await signIn(app);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({email: 'ann@example.com', role: 'user'});
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toEqual(expect.any(String));
    expect(res.body.accessTokenExpiresInSeconds).toBe(900);
    expect(stores.devices.list()).toHaveLength(1);
    expect(stores.devices.list()[0]).toMatchObject({deviceId: DEVICE_ID, model: 'IN2011'});
  });

  it('stores only a hash of the refresh token', async () => {
    const {app, stores} = buildTestApp();
    const res = await signIn(app);
    const [session] = stores.sessions.list();
    expect(session.tokenHash).not.toBe(res.body.refreshToken);
    expect(JSON.stringify(session)).not.toContain(res.body.refreshToken);
  });

  it('returns the same user when the same Google account signs in again', async () => {
    const {app} = buildTestApp();
    const first = await signIn(app);
    const second = await signIn(app);
    expect(second.body.user.id).toBe(first.body.user.id);
  });

  it('gives the admin role only to listed, verified emails', async () => {
    const {app} = buildTestApp();
    const admin = await signIn(app, googleToken('sub-9', 'Admin@Example.com'));
    expect(admin.body.user.role).toBe('admin');
    const normal = await signIn(app, googleToken('sub-2', 'bob@example.com'));
    expect(normal.body.user.role).toBe('user');
  });

  it('rejects an unverified Google email', async () => {
    const {app} = buildTestApp();
    const res = await signIn(app, googleToken('sub-3', 'admin@example.com', 'unverified'));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('email_not_verified');
  });

  it('rejects a token Google does not accept', async () => {
    const {app} = buildTestApp();
    const res = await signIn(app, 'garbage-token-that-is-long-enough');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('invalid_google_token');
  });

  it('answers 503 when Google sign-in is not configured', async () => {
    const {app} = buildTestApp({googleVerifier: null});
    const res = await signIn(app);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('auth_not_configured');
  });

  it.each([
    ['a missing device id', {deviceId: undefined}],
    ['a device id with bad characters', {deviceId: 'bad id!!!!!'}],
    ['an unknown field', {isAdmin: true}],
    ['an unknown device field', {device: {model: 'x', secret: 'y'}}],
    ['a too-short token', {idToken: 'short'}],
  ])('rejects %s', async (name, patch) => {
    const {app} = buildTestApp();
    const res = await signIn(app, googleToken('sub-4', 'dan@example.com'), patch);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_request');
  });

  it('is rate limited', async () => {
    const {app} = buildTestApp({env: {RATE_LIMIT_AUTH_PER_MINUTE: '2'}});
    await signIn(app);
    await signIn(app);
    const third = await signIn(app);
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe('rate_limited');
  });
});

describe('POST /v1/auth/refresh', () => {
  it('rotates the refresh token and issues a working access token', async () => {
    const {app} = buildTestApp();
    const first = await signIn(app);
    const res = await request(app).post('/v1/auth/refresh').send({refreshToken: first.body.refreshToken});
    expect(res.status).toBe(200);
    expect(res.body.refreshToken).not.toBe(first.body.refreshToken);
    const me = await request(app).get('/v1/me').set('Authorization', `Bearer ${res.body.accessToken}`);
    expect(me.status).toBe(200);
  });

  it('revokes the whole session when an old refresh token is used again', async () => {
    const {app} = buildTestApp();
    const first = await signIn(app);
    const second = await request(app).post('/v1/auth/refresh').send({refreshToken: first.body.refreshToken});
    const replay = await request(app).post('/v1/auth/refresh').send({refreshToken: first.body.refreshToken});
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('refresh_token_reused');
    const afterwards = await request(app).post('/v1/auth/refresh').send({refreshToken: second.body.refreshToken});
    expect(afterwards.status).toBe(401);
  });

  it('rejects an unknown refresh token', async () => {
    const {app} = buildTestApp();
    const res = await request(app).post('/v1/auth/refresh').send({refreshToken: 'a'.repeat(43)});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('invalid_refresh_token');
  });

  it('rejects an expired refresh token', async () => {
    const {app, stores} = buildTestApp();
    const first = await signIn(app);
    stores.sessions.list()[0].expiresAt = new Date(Date.now() - 1000);
    const res = await request(app).post('/v1/auth/refresh').send({refreshToken: first.body.refreshToken});
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('refresh_token_expired');
  });
});

describe('POST /v1/auth/logout', () => {
  it('ends the session so the refresh token stops working', async () => {
    const {app} = buildTestApp();
    const first = await signIn(app);
    const out = await request(app).post('/v1/auth/logout').send({refreshToken: first.body.refreshToken});
    expect(out.status).toBe(204);
    const after = await request(app).post('/v1/auth/refresh').send({refreshToken: first.body.refreshToken});
    expect(after.status).toBe(401);
  });

  it('answers 204 for an unknown token so it reveals nothing', async () => {
    const {app} = buildTestApp();
    const res = await request(app).post('/v1/auth/logout').send({refreshToken: 'b'.repeat(43)});
    expect(res.status).toBe(204);
  });
});

describe('GET /v1/me', () => {
  it('returns the signed-in user', async () => {
    const {app} = buildTestApp();
    const first = await signIn(app);
    const res = await request(app).get('/v1/me').set('Authorization', `Bearer ${first.body.accessToken}`);
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({email: 'ann@example.com'});
  });

  it('needs a token', async () => {
    const {app} = buildTestApp();
    const res = await request(app).get('/v1/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('missing_token');
  });

  it('rejects a garbage token', async () => {
    const {app} = buildTestApp();
    const res = await request(app).get('/v1/me').set('Authorization', 'Bearer not.a.token');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('invalid_token');
  });

  it('rejects an expired token', async () => {
    const {app, config} = buildTestApp();
    const first = await signIn(app);
    const expired = jwt.sign({role: 'user'}, config.jwtSecret, {
      subject: first.body.user.id,
      issuer: 'wakemind',
      expiresIn: -5,
    });
    const res = await request(app).get('/v1/me').set('Authorization', `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it('rejects a valid token for a user that no longer exists', async () => {
    const {app, stores} = buildTestApp();
    const first = await signIn(app);
    stores.users.remove(first.body.user.id);
    const res = await request(app).get('/v1/me').set('Authorization', `Bearer ${first.body.accessToken}`);
    expect(res.status).toBe(401);
  });
});
