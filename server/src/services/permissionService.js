const { prisma } = require("../config/database");
const { permissionNotFoundError } = require("../errors/permissionServiceErrors");

// The catalogue the Access page draws its checkboxes from (page.* and action.*).
async function listPermissions() {
  return await prisma.permission.findMany({
    orderBy: [{ kind: "desc" }, { code: "asc" }], // "page" before "action"
    select: { code: true, kind: true, label: true },
  });
}

// Checks that every code exists. Returns the codes without duplicates.
async function resolveExistingPermissionCodes(codes) {
  const uniqueCodes = [...new Set(codes)];
  if (uniqueCodes.length === 0) return uniqueCodes;

  const existingCount = await prisma.permission.count({ where: { code: { in: uniqueCodes } } });
  if (existingCount !== uniqueCodes.length) throw permissionNotFoundError();
  return uniqueCodes;
}

module.exports = { listPermissions, resolveExistingPermissionCodes };
