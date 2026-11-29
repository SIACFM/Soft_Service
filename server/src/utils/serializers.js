// this file decides what leaves the API. Never send a raw Prisma user:
// it contains passwordHash.

const USER_INCLUDE = {
  projects: { include: { project: { select: { id: true, name: true, deletedAt: true } } } },
  permissions: { select: { permissionCode: true } },
};

const PROJECT_INCLUDE = { services: { include: { service: true } } };

function serializeUser(u) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isActive: u.isActive,
    isLocked: Boolean(u.lockedAt),
    createdAt: u.createdAt,
    // The Admin sees every project; only "user" accounts have an assignment list.
    allProjects: u.role === "admin",
    projects:
      u.role === "admin"
        ? []
        : (u.projects || [])
            .filter((pu) => !pu.project.deletedAt) // a soft-deleted project disappears from his list
            .map((pu) => ({ id: pu.project.id, name: pu.project.name })),
    permissions: (u.permissions || []).map((p) => p.permissionCode).sort(),
  };
}

function serializeProject(p) {
  return {
    id: p.id,
    name: p.name,
    type: p.type,
    location: p.location,
    targetScore: Number(p.targetScore), // Prisma returns Decimal; the UI wants a number
    createdAt: p.createdAt,
    services: (p.services || []).map((ps) => ({
      code: ps.service.code,
      nameEn: ps.service.nameEn,
      nameAr: ps.service.nameAr,
    })),
    ...(p._count && { counts: { audits: p._count.audits, cas: p._count.cas } }),
  };
}

module.exports = { USER_INCLUDE, PROJECT_INCLUDE, serializeUser, serializeProject };