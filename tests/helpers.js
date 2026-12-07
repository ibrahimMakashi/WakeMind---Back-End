const {loadConfig} = require('../src/config/env');
const {createApp} = require('../src/app');
const {createLogger} = require('../src/lib/logger');
const {createMemoryStores} = require('../src/stores/memoryStores');
const {createFakePlayClient} = require('../src/services/fakePlayClient');

const BASE_ENV = {
  MONGODB_URI: 'mongodb://localhost:27017/wakemind-test',
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  GOOGLE_WEB_CLIENT_ID: 'test-client-id',
  ADMIN_EMAILS: 'admin@example.com',
  RATE_LIMIT_AUTH_PER_MINUTE: '1000',
};

// Stands in for Google. Tokens look like "user:<sub>:<email>:<verified>".
function createFakeGoogleVerifier() {
  return {
    async verify(idToken) {
      const [kind, sub, email, verified] = idToken.split(':');
      if (kind !== 'user') {
        throw new Error('bad token');
      }
      return {sub, email, emailVerified: verified !== 'unverified', name: 'Test User'};
    },
  };
}

function googleToken(sub, email, verified = 'verified') {
  return `user:${sub}:${email}:${verified}:padding-to-pass-length-check`;
}

// Stands in for the Pub/Sub push identity check. The token "good-push" is accepted.
const fakeRtdnVerifier = {
  async verify(token) {
    if (token !== 'good-push') {
      throw new Error('bad push token');
    }
    return {};
  },
};

function buildTestApp({env = {}, googleVerifier = createFakeGoogleVerifier(), dbUp = true, billing = true} = {}) {
  const config = loadConfig({...BASE_ENV, ...env});
  const stores = createMemoryStores();
  const state = {dbUp};
  // A clock the tests can move forward.
  const clock = {current: new Date()};
  const now = () => new Date(clock.current);
  const playClient = billing ? createFakePlayClient({productId: config.billing.productId, now}) : null;
  const app = createApp({
    config,
    stores,
    googleVerifier,
    playClient,
    rtdnVerifier: billing ? fakeRtdnVerifier : null,
    now,
    checkDb: async () => state.dbUp,
    logger: createLogger('silent'),
  });
  return {app, config, stores, state, clock, playClient};
}

const DEVICE_ID = 'device-abc12345';

module.exports = {buildTestApp, googleToken, DEVICE_ID, BASE_ENV};
