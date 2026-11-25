const { httpError } = require("../utils/httpError");


function requirePermission(code) {
  return (req, res, next) => {
    if (req.user.role === "admin" || req.user.permissions.has(code)) return next();
    next(httpError(403, "You do not have permission to do this"));
  };
}

module.exports = { requirePermission };
