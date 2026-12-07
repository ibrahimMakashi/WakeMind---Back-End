const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const pinoHttp = require('pino-http');
const {createHealthRouter} = require('./routes/health');
const {createAuthRouter} = require('./routes/app/auth');
const {createMeRouter} = require('./routes/app/me');
const {createConfigRouter} = require('./routes/app/config');
const {createBillingRouter} = require('./routes/app/billing');
const {createSyncRouter} = require('./routes/app/sync');
const {createDevRouter} = require('./routes/app/dev');
const {createBillingService} = require('./services/billingService');
const {createAuthService} = require('./services/authService');
const {createRequireAuth} = require('./middleware/requireAuth');
const {createAuthLimiter} = require('./middleware/rateLimit');
const {notFoundHandler, errorHandler} = require('./middleware/errorHandler');

const JSON_BODY_LIMIT = '100kb';

function createApp({config, stores, googleVerifier, playClient = null, rtdnVerifier = null, checkDb, logger, now}) {
  const app = express();
  app.disable('x-powered-by');
  if (config.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(pinoHttp({logger}));
  app.use(helmet());
  // Browsers may call the API only from the admin website. The phone app is not a browser.
  app.use(cors({origin: config.adminOrigin ? [config.adminOrigin] : false}));
  app.use(express.json({limit: JSON_BODY_LIMIT}));

  const authService = createAuthService({stores, googleVerifier, config, logger, now});
  const requireAuth = createRequireAuth({config, stores});

  app.use(createHealthRouter({checkDb}));
  const billingService = createBillingService({stores, playClient, config, logger, now});

  app.use('/v1/auth', createAuthLimiter(config), createAuthRouter({authService, devLogin: config.devLogin}));
  app.use('/v1/me', createMeRouter({requireAuth, billingService}));
  app.use(
    '/v1/billing',
    createBillingRouter({requireAuth, billingService, rtdnVerifier, limiter: createAuthLimiter(config)}),
  );
  app.use('/v1/sync', createSyncRouter({requireAuth, stores}));
  if (config.devLogin || config.testPlanEmails.length > 0) {
    const testerEmails = config.devLogin ? null : config.testPlanEmails;
    app.use('/v1/dev', createDevRouter({requireAuth, stores, testerEmails, now}));
  }
  app.use('/v1/config', createConfigRouter({config}));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = {createApp};
