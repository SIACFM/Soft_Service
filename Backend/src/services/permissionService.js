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

async function getPermissionMatrix() {
  const [permissions, users] = await Promise.all([
    prisma.permission.findMany({
      orderBy: [{ kind: "desc" }, { code: "asc" }],
      select: { code: true, kind: true, label: true },
    }),
    prisma.user.findMany({
      where: { deleted_at: null },
      select: {
        id: true,
        name: true,
        permissions: { select: { permission_code: true } },
      },
      orderBy: { name: "asc" },
    }),
  ]);
  return {
    permissions,
    users: users.map((user) => ({
      id: user.id,
      name: user.name,
      granted: user.permissions.map(({ permission_code }) => permission_code),
    })),
  };
}

async function userHasPermission(userId, permissionCode) {
  const grant = await prisma.userPermission.findUnique({
    where: { user_id_permission_code: { user_id: userId, permission_code: permissionCode } },
    select: { user_id: true },
  });
  return grant !== null;
}

module.exports = { listPermissions, resolveExistingPermissionCodes, getPermissionMatrix, userHasPermission };