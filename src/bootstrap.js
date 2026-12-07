const mongoose = require('mongoose');
const {createApp} = require('./app');
const {createMongoStores} = require('./stores/mongoStores');
const {createGoogleVerifier} = require('./services/googleVerifier');
const {prepareDatabase} = require('./models');
const {createPlayClient} = require('./services/playClient');
const {createFakePlayClient} = require('./services/fakePlayClient');
const {createRtdnVerifier} = require('./services/rtdnVerifier');

const DB_SELECTION_TIMEOUT_MS = 8000;

async function checkDb() {
  try {
    await mongoose.connection.db.admin().ping();
    return true;
  } catch (error) {
    return false;
  }
}

// Connects the database and builds the Express app. Shared by the local server and Vercel.
async function bootstrap(config, logger) {
  logger.info({db: config.dbName}, 'Connecting to MongoDB');
  await mongoose.connect(config.mongodbUri, {serverSelectionTimeoutMS: DB_SELECTION_TIMEOUT_MS});
  await prepareDatabase();
  logger.info({db: config.dbName}, 'MongoDB ready');

  const googleVerifier = config.googleWebClientId ? createGoogleVerifier(config.googleWebClientId) : null;
  if (!googleVerifier) {
    logger.warn('GOOGLE_WEB_CLIENT_ID is not set. Google sign-in is disabled until it is.');
  }

  let playClient = null;
  if (config.billing.fake) {
    playClient = createFakePlayClient({productId: config.billing.productId});
    logger.warn('BILLING_FAKE is on. Purchases are simulated. Never use this in production.');
  } else if (config.billing.serviceAccountJson) {
    playClient = createPlayClient({
      packageName: config.billing.packageName,
      serviceAccountJson: config.billing.serviceAccountJson,
    });
  } else {
    logger.warn('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON is not set. Purchase checks are disabled until it is.');
  }
  const rtdnVerifier =
    config.billing.rtdnAudience && config.billing.rtdnServiceAccountEmail
      ? createRtdnVerifier({
          audience: config.billing.rtdnAudience,
          serviceAccountEmail: config.billing.rtdnServiceAccountEmail,
        })
      : null;
  if (config.devLogin) {
    logger.warn('DEV_LOGIN is on. Anyone can sign in with any email. Never use this in production.');
  }

  return createApp({config, stores: createMongoStores(), googleVerifier, playClient, rtdnVerifier, checkDb, logger});
}

module.exports = {bootstrap};
