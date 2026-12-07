const DEFAULT_PORT = 3000;
const MIN_JWT_SECRET_LENGTH = 32;
const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const DEFAULT_REFRESH_TOKEN_TTL_DAYS = 30;
const DEFAULT_OFFLINE_GRACE_DAYS = 7;
const DEFAULT_AUTH_RATE_LIMIT_PER_MINUTE = 20;
const DEFAULT_TRIAL_DAYS = 15;
const DEFAULT_PLAY_PACKAGE_NAME = 'com.bdiscipline.app';
const DEFAULT_PLAY_PRODUCT_ID = 'bdiscipline_pro';
// Databases that belong to other projects. WakeMind must never run against them.
const PROTECTED_DB_NAMES = ['ragdb'];

function parseList(value) {
  return (value || '')
    .split(',')
    .map(item => item.trim().toLowerCase())
    .filter(Boolean);
}

function dbNameFromUri(uri) {
  const match = /^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/.exec(uri);
  return match ? decodeURIComponent(match[1]) : '';
}

function readInteger(env, name, fallback, min, problems) {
  const raw = env[name];
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min) {
    problems.push(`${name} must be a whole number of at least ${min}`);
    return fallback;
  }
  return value;
}

function loadConfig(env = process.env) {
  const problems = [];

  const mongodbUri = env.MONGODB_URI || '';
  const dbName = dbNameFromUri(mongodbUri);
  if (!mongodbUri) {
    problems.push('MONGODB_URI is required');
  } else if (!dbName) {
    problems.push('MONGODB_URI must name a database, for example .../wakemind-dev');
  } else if (PROTECTED_DB_NAMES.includes(dbName.toLowerCase())) {
    problems.push(
      `MONGODB_URI points at the database "${dbName}", which belongs to another project. Use a WakeMind database.`,
    );
  }

  const jwtSecret = env.JWT_SECRET || '';
  if (jwtSecret.length < MIN_JWT_SECRET_LENGTH) {
    problems.push(`JWT_SECRET is required and must be at least ${MIN_JWT_SECRET_LENGTH} characters`);
  }

  const port = readInteger(env, 'PORT', DEFAULT_PORT, 1, problems);
  const accessTokenTtlSeconds = readInteger(
    env,
    'ACCESS_TOKEN_TTL_SECONDS',
    DEFAULT_ACCESS_TOKEN_TTL_SECONDS,
    1,
    problems,
  );
  const refreshTokenTtlDays = readInteger(
    env,
    'REFRESH_TOKEN_TTL_DAYS',
    DEFAULT_REFRESH_TOKEN_TTL_DAYS,
    1,
    problems,
  );
  const offlineGraceDays = readInteger(env, 'OFFLINE_GRACE_DAYS', DEFAULT_OFFLINE_GRACE_DAYS, 0, problems);
  const authRateLimitPerMinute = readInteger(
    env,
    'RATE_LIMIT_AUTH_PER_MINUTE',
    DEFAULT_AUTH_RATE_LIMIT_PER_MINUTE,
    1,
    problems,
  );

  const trialDays = readInteger(env, 'TRIAL_DAYS', DEFAULT_TRIAL_DAYS, 0, problems);

  const nodeEnv = env.NODE_ENV || 'development';
  const billingFake = env.BILLING_FAKE === 'true';
  const devLogin = env.DEV_LOGIN === 'true';
  // These two switches skip real checks. They exist only for local testing.
  if (nodeEnv === 'production' && billingFake) {
    problems.push('BILLING_FAKE must not be enabled when NODE_ENV is production');
  }
  if (nodeEnv === 'production' && devLogin) {
    problems.push('DEV_LOGIN must not be enabled when NODE_ENV is production');
  }

  const playServiceAccountJson = env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON || '';
  if (playServiceAccountJson) {
    try {
      JSON.parse(playServiceAccountJson);
    } catch (error) {
      problems.push('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON must be valid JSON');
    }
  }

  if (problems.length > 0) {
    throw new Error(`Invalid server configuration:\n- ${problems.join('\n- ')}`);
  }

  return Object.freeze({
    nodeEnv,
    port,
    host: env.HOST || undefined,
    mongodbUri,
    dbName,
    jwtSecret,
    googleWebClientId: env.GOOGLE_WEB_CLIENT_ID || '',
    adminEmails: parseList(env.ADMIN_EMAILS),
    adminOrigin: env.ADMIN_ORIGIN || '',
    accessTokenTtlSeconds,
    refreshTokenTtlDays,
    offlineGraceDays,
    minAppVersion: env.MIN_APP_VERSION || '0.0.0',
    trustProxy: env.TRUST_PROXY === 'true',
    authRateLimitPerMinute,
    logLevel: env.LOG_LEVEL || 'info',
    trialDays,
    devLogin,
    testPlanEmails: parseList(env.TEST_PLAN_EMAILS),
    billing: Object.freeze({
      fake: billingFake,
      packageName: env.GOOGLE_PLAY_PACKAGE_NAME || DEFAULT_PLAY_PACKAGE_NAME,
      productId: env.GOOGLE_PLAY_PRODUCT_ID || DEFAULT_PLAY_PRODUCT_ID,
      serviceAccountJson: playServiceAccountJson,
      rtdnAudience: env.PLAY_RTDN_AUDIENCE || '',
      rtdnServiceAccountEmail: (env.PLAY_RTDN_SERVICE_ACCOUNT_EMAIL || '').toLowerCase(),
    }),
  });
}

module.exports = {loadConfig, dbNameFromUri};
