const { authenticateAccessToken } = require("../services/authenticationService");
const {
  authenticationRequiredError,
  adminRequiredError,
  permissionDeniedError,
} = require("../errors/accessControlErrors");
const { ROLES } = require("../constants/roles");

// Extracts the token from "Authorization: Bearer <jwt>". Returns undefined if the header is not valid.
function readBearerToken(req) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  return scheme === "Bearer" && token ? token : undefined;
}

async function authenticate(req, res, next) {
  const token = readBearerToken(req);
  if (!token) throw authenticationRequiredError();

  req.user = await authenticateAccessToken(token);
  next();
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== ROLES.ADMIN) throw adminRequiredError();
  next();
}

function requirePermission(...codes) {
  return (req, res, next) => {
    if (req.user?.role === ROLES.ADMIN) return next();
    if (!codes.every((code) => req.user?.permissions.has(code))) {
      throw permissionDeniedError();
    }
    next();
  };
}

module.exports = { authenticate, requireAdmin, requirePermission };
