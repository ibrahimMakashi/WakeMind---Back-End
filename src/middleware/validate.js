const {badRequest} = require('../lib/errors');

// Checks a request part against a zod schema and replaces it with the parsed value.
function validateBody(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const details = result.error.issues.map(issue => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));
      return next(badRequest('invalid_request', 'The request body is not valid.', details));
    }
    req.body = result.data;
    return next();
  };
}

module.exports = {validateBody};
