const { prisma } = require("../config/database");
const { httpError } = require("./httpErrorUtils");

// Baseline capabilities of a NEW regular user. Same as the prototype: all 4 pages,
// submit audit, submit CA. Closing/editing a CA status is NOT here on purpose: the SRS
// says the Admin grants it per user (see the Access page).
const DEFAULT_PERMISSIONS = Object.freeze([
  "page.dashboard",
  "page.history",
  "page.cas",
  "page.audit",
]);

async function checkPermissionCodes(codes) {
  const uniqueCodes = [...new Set(codes)];
  if (uniqueCodes.length === 0) return uniqueCodes;

  const existing = await prisma.permission.findMany({
    where: { code: { in: uniqueCodes } },
    select: { code: true },
  });
  if (existing.length !== uniqueCodes.length) {
    throw httpError(400, "One or more permission codes do not exist.", undefined, "PERMISSION_NOT_FOUND");
  }
  return uniqueCodes;
}

module.exports = { DEFAULT_PERMISSIONS, checkPermissionCodes };
