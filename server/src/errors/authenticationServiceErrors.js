const { maxFailedAttempts } = require("../config/config");
const { httpError } = require("../utils/httpErrorUtils");

const sessionExpiredError = () =>
  httpError(401, "Session expired. Please sign in again.", undefined, "SESSION_EXPIRED");

const accountLockedError = () =>
  httpError(
    403,
    `Account locked after ${maxFailedAttempts} wrong attempts. Ask the Admin to unlock it.`,
    undefined,
    "ACCOUNT_LOCKED",
  );

const accountDeactivatedError = () =>
  httpError(403, "This account is deactivated.", undefined, "ACCOUNT_DEACTIVATED");

// Same message for a wrong password and an unknown email, so nobody can probe which emails exist.
const invalidCredentialsError = () =>
  httpError(401, "Incorrect email or password.", undefined, "INVALID_CREDENTIALS");

const wrongPasswordError = (attemptsLeft) =>
  httpError(
    401,
    `Incorrect email or password. ${attemptsLeft} attempt(s) left.`,
    { attemptsLeft },
    "INVALID_CREDENTIALS",
  );

const accessTokenExpiredError = () =>
  httpError(401, "Access token expired", undefined, "ACCESS_TOKEN_EXPIRED");

const invalidAccessTokenError = () =>
  httpError(401, "Invalid token. Please sign in again.", undefined, "ACCESS_TOKEN_INVALID");

module.exports = {
  sessionExpiredError,
  accountLockedError,
  accountDeactivatedError,
  invalidCredentialsError,
  wrongPasswordError,
  accessTokenExpiredError,
  invalidAccessTokenError,
};
