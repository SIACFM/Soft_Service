const { maxFailedAttempts } = require("../config/config");
const { httpError } = require("../utils/httpErrorUtils");

const refreshTokenInvalidError = () =>
  httpError(401, "Please sign in again.", undefined, "REFRESH_TOKEN_INVALID");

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
  refreshTokenInvalidError,
  accountLockedError,
  accountDeactivatedError,
  invalidCredentialsError,
  wrongPasswordError,
  accessTokenExpiredError,
  invalidAccessTokenError,
};