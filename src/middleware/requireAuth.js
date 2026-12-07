const {unauthorized} = require('../lib/errors');
const {verifyAccessToken} = require('../lib/tokens');

const BEARER_PREFIX = 'Bearer ';

function createRequireAuth({config, stores}) {
  return async function requireAuth(req, res, next) {
    const header = req.get('authorization') || '';
    if (!header.startsWith(BEARER_PREFIX)) {
      return next(unauthorized('missing_token', 'Sign in to continue.'));
    }

    let identity;
    try {
      identity = verifyAccessToken(header.slice(BEARER_PREFIX.length), config);
    } catch (error) {
      req.log.info({reason: error.name}, 'Access token rejected');
      return next(unauthorized('invalid_token', 'The session is not valid. Sign in again.'));
    }

    const user = await stores.users.findById(identity.userId);
    if (!user) {
      return next(unauthorized('invalid_token', 'The session is not valid. Sign in again.'));
    }
    req.user = user;
    return next();
  };
}

module.exports = {createRequireAuth};
