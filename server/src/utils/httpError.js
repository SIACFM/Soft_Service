// errorHandler turns it into a JSON response: { error, code?, details? }.
// `errorCode` is a stable machine-readable string the front end can switch on
// (the human message can change or be translated; the code must not).
class HttpError extends Error {
  constructor(status, message, details, errorCode) {
    super(message);
    this.status = status;
    this.details = details;
    this.errorCode = errorCode;
  }
}

const httpError = (status, message, details, errorCode) =>
  new HttpError(status, message, details, errorCode);

module.exports = { HttpError, httpError };
