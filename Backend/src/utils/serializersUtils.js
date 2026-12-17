// Decides what leaves the API. Never send a raw Prisma user: it contains passwordHash.
const { ROLES } = require("../constants/roles");
const isAdminRole = (user) => user.role === ROLES.ADMIN;
// A soft-deleted project disappears from the user's list.
const serializeAssignedProjects = (user) =>
  (user.projects || [])
    .filter(({ project }) => !project.deletedAt)
    .map(({ project }) => ({ id: project.id, name: project.name }));

const serializePermissions = (user) =>
  (user.permissions || []).map(({ permissionCode }) => permissionCode).sort();

function serializeUser(user) {
  const admin = isAdminRole(user);
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    isActive: user.isActive,
    isLocked: Boolean(user.locked_at),
    createdAt: user.created_at,
    allProjects: admin,
    projects: admin ? [] : serializeAssignedProjects(user),
    permissions: serializePermissions(user),
  };
}

function serializeProject(project) {
  return {
    id: project.id,
    name: project.name,
    type: project.type,
    targetScore: Number(project.targetScore),
    createdAt: project.createdAt,
   
    ...(project._count && { counts: { audits: project._count.audits, cas: project._count.cas } }),
  };
}
module.exports = { serializeUser, serializeProject };