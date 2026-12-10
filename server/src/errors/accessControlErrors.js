// Errors thrown by the authentication / authorization middleware.
const { httpError } = require("../utils/httpErrorUtils");

const authenticationRequiredError = () =>
  httpError(401, "Authentication required", undefined, "AUTH_REQUIRED");

const adminRequiredError = () => httpError(403, "Admin access required", undefined, "FORBIDDEN");

const permissionDeniedError = () =>
  httpError(403, "You do not have permission to do this.", undefined, "PERMISSION_DENIED");

module.exports = { authenticationRequiredError, adminRequiredError, permissionDeniedError };
