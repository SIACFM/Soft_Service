const { prisma } = require("../config/db");
const { verifyAccessToken } = require("../utils/tokens");
const { httpError } = require("../utils/httpError");

// Runs on every protected request. The token only proves "this was issued to user N
// less than 30 minutes ago"; the database decides if N may still act right now, so
// deactivating, locking or deleting a user takes effect on his very next request.
async function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    throw httpError(401, "Authentication required", undefined, "AUTH_REQUIRED");
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    // The front end switches on the code: expired -> call /api/auth/refresh and retry once.
    if (err.name === "TokenExpiredError") {
      throw httpError(401, "Access token expired", undefined, "ACCESS_TOKEN_EXPIRED");
    }
    throw httpError(401, "Invalid token. Please sign in again.", undefined, "ACCESS_TOKEN_INVALID");
  }

  const userId = Number(payload.sub);
  if (!Number.isInteger(userId)) {
    throw httpError(401, "Invalid token. Please sign in again.", undefined, "ACCESS_TOKEN_INVALID");
  }

  const user = await prisma.user.findFirst({
    where: { id: userId, deletedAt: null },
    include: { permissions: { select: { permissionCode: true } } },
  });
  if (!user || !user.isActive || user.lockedAt) {
    throw httpError(401, "Session expired. Please sign in again.", undefined, "SESSION_EXPIRED");
  }

  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    permissions: new Set(user.permissions.map((p) => p.permissionCode)),
  };
  next();
}

function requireAdmin(req, res, next) {
  if (req.user.role !== "admin") throw httpError(403, "Admin access required", undefined, "FORBIDDEN");
  next();
}


function requirePermission(...codes) {
  return (req, res, next) => {
    if (req.user.role === "admin") return next();
    if (!codes.every((code) => req.user.permissions.has(code))) {
      throw httpError(403, "You do not have permission to do this.", undefined, "PERMISSION_DENIED");
    }
    next();
  };
}

module.exports = { authenticate, requireAdmin };
