const pino = require('pino');

// Tokens must never reach the logs.
const REDACTED_PATHS = ['req.headers.authorization', 'req.headers.cookie', 'req.body.refreshToken', 'req.body.idToken'];

function createLogger(level = 'info') {
  return pino({level, redact: {paths: REDACTED_PATHS, censor: '[redacted]'}});
}

module.exports = {createLogger};
