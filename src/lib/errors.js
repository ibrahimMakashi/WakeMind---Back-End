class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (code, message, details) => new AppError(400, code, message, details);
const unauthorized = (code, message) => new AppError(401, code, message);
const forbidden = (code, message) => new AppError(403, code, message);
const notFound = (code, message) => new AppError(404, code, message);
const serviceUnavailable = (code, message) => new AppError(503, code, message);

module.exports = {AppError, badRequest, unauthorized, forbidden, notFound, serviceUnavailable};
