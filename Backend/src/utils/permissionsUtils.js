const { prisma } = require("../config/database");
const { httpError } = require("./httpErrorUtils");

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

module.exports = { checkPermissionCodes };