class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const badRequest = (message) => new HttpError(400, message);
const forbidden = (message = 'Insufficient permissions') => new HttpError(403, message);
const notFound = (message = 'Not found') => new HttpError(404, message);

/** Lets async route handlers throw; Express 4 does not catch rejected promises itself. */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const clientIp = (req) => req.ip || req.socket?.remoteAddress || '';

module.exports = { HttpError, badRequest, forbidden, notFound, asyncHandler, clientIp };
