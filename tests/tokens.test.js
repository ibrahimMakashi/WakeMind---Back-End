const jwt = require('jsonwebtoken');
const {loadConfig} = require('../src/config/env');
const {signAccessToken, verifyAccessToken, generateRefreshToken, hashToken} = require('../src/lib/tokens');
const {BASE_ENV} = require('./helpers');

const config = loadConfig(BASE_ENV);

describe('access tokens', () => {
  it('round-trips the user id and role', () => {
    const token = signAccessToken({userId: 'u1', role: 'admin'}, config);
    expect(verifyAccessToken(token, config)).toEqual({userId: 'u1', role: 'admin'});
  });

  it('rejects a token signed with another secret', () => {
    const forged = jwt.sign({role: 'admin'}, 'another-secret-that-is-long-enough-123456', {
      subject: 'u1',
      issuer: 'wakemind',
    });
    expect(() => verifyAccessToken(forged, config)).toThrow();
  });

  it('rejects an expired token', () => {
    const expired = jwt.sign({role: 'user'}, config.jwtSecret, {subject: 'u1', issuer: 'wakemind', expiresIn: -10});
    expect(() => verifyAccessToken(expired, config)).toThrow(/expired/);
  });

  it('rejects a token from another issuer', () => {
    const other = jwt.sign({role: 'user'}, config.jwtSecret, {subject: 'u1', issuer: 'someone-else'});
    expect(() => verifyAccessToken(other, config)).toThrow();
  });

  it('rejects an unsigned token', () => {
    const unsigned = jwt.sign({role: 'admin'}, '', {subject: 'u1', issuer: 'wakemind', algorithm: 'none'});
    expect(() => verifyAccessToken(unsigned, config)).toThrow();
  });
});

describe('refresh tokens', () => {
  it('are unique and long', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
  });

  it('hash the same way every time and never equal the token', () => {
    const token = generateRefreshToken();
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toBe(token);
  });
});
