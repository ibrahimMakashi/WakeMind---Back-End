const request = require('supertest');
const {buildTestApp} = require('./helpers');

describe('GET /health', () => {
  it('reports ok when the database is up', async () => {
    const {app} = buildTestApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ok: true, db: 'up'});
  });

  it('answers 503 when the database is down, so uptime checks notice', async () => {
    const {app} = buildTestApp({dbUp: false});
    const res = await request(app).get('/health');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ok: false, db: 'down'});
  });

  it('sets security headers and hides the framework', async () => {
    const {app} = buildTestApp();
    const res = await request(app).get('/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('unknown routes and bad bodies', () => {
  it('returns a JSON 404', async () => {
    const {app} = buildTestApp();
    const res = await request(app).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('returns 400 for malformed JSON', async () => {
    const {app} = buildTestApp();
    const res = await request(app).post('/v1/auth/google').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_json');
  });

  it('returns 413 for a body over 100 KB', async () => {
    const {app} = buildTestApp();
    const res = await request(app).post('/v1/auth/google').send({idToken: 'x'.repeat(200 * 1024)});
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('payload_too_large');
  });
});

describe('CORS', () => {
  it('allows only the admin website origin', async () => {
    const {app} = buildTestApp({env: {ADMIN_ORIGIN: 'https://admin.example.com'}});
    const allowed = await request(app).get('/health').set('Origin', 'https://admin.example.com');
    const blocked = await request(app).get('/health').set('Origin', 'https://evil.example.com');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://admin.example.com');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sends no CORS headers when no admin origin is set', async () => {
    const {app} = buildTestApp();
    const res = await request(app).get('/health').set('Origin', 'https://admin.example.com');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('GET /v1/config', () => {
  it('returns the public app settings', async () => {
    const {app} = buildTestApp({env: {OFFLINE_GRACE_DAYS: '10', MIN_APP_VERSION: '1.2.0'}});
    const res = await request(app).get('/v1/config');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      minAppVersion: '1.2.0',
      offlineGraceDays: 10,
      flags: {},
      billing: {productId: 'bdiscipline_pro', basePlans: ['monthly', 'quarterly', 'yearly'], trialDays: 15},
    });
  });
});
