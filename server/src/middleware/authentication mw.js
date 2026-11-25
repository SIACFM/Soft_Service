const jwt = require("jsonwebtoken");
const { prisma } = require("../config/db");
const { jwtSecret } = require("../config/config");
const { httpError } = require("../utils/httpError");


async function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme !== "Bearer" || !token) throw httpError(401, "Authentication required");

  let payload;
  try {
    payload = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] });
  } catch {
    throw httpError(401, "Session expired or invalid. Please sign in again.");
  }

  const user = await prisma.user.findFirst({
    where: { id: Number(payload.sub), deletedAt: null },
    include: { permissions: { select: { permissionCode: true } } },
  });
  if (!user || !user.isActive || user.lockedAt) {
    throw httpError(401, "Session expired or invalid. Please sign in again.");
  }

  req.user = {
    id: user.id,
    name: user.name,
    email: user.email,
    phone:user.phone,
    role: user.role,
    permissions: new Set(user.permissions.map((p) => p.permissionCode)),
    status:user.isActive
  };
  next();
}

function requireAdmin(req, res, next) {
  if (req.user.role !== "admin") throw httpError(403, "Admin access required");
  next();
}

module.exports = { authenticate, requireAdmin };
