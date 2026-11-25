const { prisma } = require("../config/db");
const { httpError } = require("./httpError");

// These are the seeded baseline capabilities assigned to a new regular user.
const DEFAULT_PERMISSIONS = Object.freeze([
  "page.dashboard",
  "page.history",
  "page.cas",
  "page.audit",
  "action.submit_audit",
  "action.submit_ca",
  "action.edit_ca_status",
]);

async function checkPermissionCodes(codes) {
  const uniqueCodes = [...new Set(codes)];
  if (uniqueCodes.length === 0) return uniqueCodes;

  const existing = await prisma.permission.findMany({
    where: { code: { in: uniqueCodes } },
    select: { code: true },
  });
  if (existing.length !== uniqueCodes.length) {
    throw httpError(400, "One or more permission codes do not exist.");
  }
  return uniqueCodes;
}

module.exports = { DEFAULT_PERMISSIONS, checkPermissionCodes };
