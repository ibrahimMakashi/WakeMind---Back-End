const {rateLimit} = require('express-rate-limit');

const WINDOW_MS = 60 * 1000;

function createAuthLimiter(config) {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit: config.authRateLimitPerMinute,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({error: {code: 'rate_limited', message: 'Too many attempts. Try again in a minute.'}});
    },
  });
}

module.exports = {createAuthLimiter};
