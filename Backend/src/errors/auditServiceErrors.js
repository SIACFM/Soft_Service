const multer = require('multer');

const HttpError = require('../utils/httpError');

function toHttpError(error) {
  if (error instanceof HttpError) return error;

  if (error instanceof multer.MulterError) {
    const isTooLarge = ['LIMIT_FILE_SIZE', 'LIMIT_FILE_COUNT'].includes(error.code);
    return new HttpError(isTooLarge ? 413 : 400, error.message);
  }

  return null;
}

function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  const known = toHttpError(error);
  if (known) {
    return res.status(known.status).json({ message: known.message, details: known.details });
  }

  console.error(error);
  return res.status(500).json({ message: 'Something went wrong' });
}

module.exports = errorHandler;