const { prisma } = require("../config/database");
const { logActivity } = require("./activityLogService");
const { isAdmin } = require("../utils/projectScopeUtils");
const { httpError } = require("../utils/httpErrorUtils");
const {
    branchNotFoundError, 
    projectNotFoundError, 
    governmentNotFoundError,
    districtNotFoundError, 
    serviceNotFoundError,
} = require("../errors/branchServiceErrors");

const branchInclude = {
  government: { select: { id: true, name: true } },
  district: { select: { id: true, name: true, government_Id: true } },
  branchServices: { include: { service: { select: { id: true, code: true, nameEn: true, nameAr: true } } } },
};

const serializeBranch = (branch) => ({
  id: branch.id,
  siteName: branch.site_name,
  address: branch.address,
  projectId: branch.projectId,
  government: branch.government,
  district: branch.district,
  services: (branch.branchServices || []).map(({ service }) => service),
});

const requireAdmin = (actor) => {
  if (!isAdmin(actor)) throw httpError(403, "Admin access required", undefined, "FORBIDDEN");
};

async function assertLocation(governmentId, districtId) {
  const government = await prisma.government.findUnique({ where: { id: governmentId }, select: { id: true } });
  if (!government) throw governmentNotFoundError();
  const district = await prisma.district.findFirst({ where: { id: districtId, government_Id: governmentId }, select: { id: true } });
  if (!district) throw districtNotFoundError();
}
async function assertServices(serviceIds) {
  const ids = [...new Set(serviceIds || [])];
  if (!ids.length) return ids;
  const found = await prisma.service.findMany({ where: { id: { in: ids } }, select: { id: true } });
  if (found.length !== ids.length) throw serviceNotFoundError();
  return ids;
}

const serviceLinks = (ids) => ({ create: ids.map((serviceId) => ({ serviceId })) });

async function listBranches(actor, projectId) {
  requireAdmin(actor);
  if (projectId != null) {
    const project = await prisma.project.findFirst({ where: { id: projectId, deletedAt: null }, select: { id: true } });
    if (!project) throw projectNotFoundError();
  }
  const rows = await prisma.branch.findMany({
    where: { ...(projectId != null && { projectId }), project: { deletedAt: null } },
    include: branchInclude,
    orderBy: [{ site_name: "asc" }, { id: "asc" }],
  });
  return rows.map(serializeBranch);
}

async function getBranch(actor, branchId) {
  requireAdmin(actor);
  const branch = await prisma.branch.findFirst({ where: { id: branchId, project: { deletedAt: null } }, include: branchInclude });
  if (!branch) throw branchNotFoundError();
  return serializeBranch(branch);
}

async function createBranch(actor, projectId, input) {
  requireAdmin(actor);
  const project = await prisma.project.findFirst({ where: { id: projectId, deletedAt: null }, select: { id: true } });
  if (!project) throw projectNotFoundError();
  await assertLocation(input.governmentId, input.districtId);
  const ids = await assertServices(input.serviceIds);
  const branch = await prisma.$transaction(async (tx) => {
    const created = await tx.branch.create({
      data: {
        site_name: input.siteName, address: input.address, projectId,
        GovernmentId: input.governmentId, DistrictId: input.districtId,
        ...(ids.length && { branchServices: serviceLinks(ids) }),
      }, include: branchInclude,
    });
    await logActivity(tx, actor, "Create branch", "branch", created.id, `${created.site_name} (project ${projectId})`);
    return created;
  });
  return serializeBranch(branch);
}

async function updateBranch(actor, branchId, changes) {
  requireAdmin(actor);
  const existing = await prisma.branch.findFirst({ where: { id: branchId, project: { deletedAt: null } }, include: branchInclude });
  if (!existing) throw branchNotFoundError();
  const governmentId = changes.governmentId ?? existing.GovernmentId;
  const districtId = changes.districtId ?? existing.DistrictId;
  if (changes.governmentId !== undefined || changes.districtId !== undefined) await assertLocation(governmentId, districtId);
  const ids = changes.serviceIds === undefined ? undefined : await assertServices(changes.serviceIds);
  const branch = await prisma.$transaction(async (tx) => {
    const updated = await tx.branch.update({
      where: { id: branchId },
      data: {
        ...(changes.siteName !== undefined && { site_name: changes.siteName }),
        ...(changes.address !== undefined && { address: changes.address }),
        ...(changes.governmentId !== undefined && { GovernmentId: changes.governmentId }),
        ...(changes.districtId !== undefined && { DistrictId: changes.districtId }),
        ...(ids !== undefined && { branchServices: { deleteMany: {}, ...(ids.length && serviceLinks(ids)) } }),
      }, include: branchInclude,
    });
    await logActivity(tx, actor, "Edit branch", "branch", branchId, Object.keys(changes).join(", "));
    return updated;
  });
  return serializeBranch(branch);
}

async function deleteBranch(actor, branchId) {
  requireAdmin(actor);
  const branch = await prisma.branch.findFirst({ where: { id: branchId, project: { deletedAt: null } }, include: branchInclude });
  if (!branch) throw branchNotFoundError();
  await prisma.$transaction(async (tx) => {
    await tx.branch.delete({ where: { id: branchId } });
    await logActivity(tx, actor, "Delete branch", "branch", branchId, branch.site_name);
  });
}

module.exports = { listBranches, getBranch, createBranch, updateBranch, deleteBranch };
