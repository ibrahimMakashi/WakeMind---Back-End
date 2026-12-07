const {AppError} = require('../lib/errors');

function notFoundHandler(req, res) {
  res.status(404).json({error: {code: 'not_found', message: 'No such route.'}});
}

// Express calls this for every error. The next argument must stay so Express treats it as an error handler.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    const body = {code: err.code, message: err.message};
    if (err.details) {
      body.details = err.details;
    }
    return res.status(err.status).json({error: body});
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({error: {code: 'payload_too_large', message: 'The request is too large.'}});
  }
  if (err && (err.type === 'entity.parse.failed' || err.type === 'encoding.unsupported')) {
    return res.status(400).json({error: {code: 'invalid_json', message: 'The request body is not valid JSON.'}});
  }
  req.log.error({err}, 'Unhandled error');
  return res.status(500).json({error: {code: 'internal_error', message: 'Something went wrong on the server.'}});
}

module.exports = {notFoundHandler, errorHandler};
