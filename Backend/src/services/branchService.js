const { prisma } = require("../config/database");
const { logActivity } = require("./activityLogService");
const { isAdmin, projectScope } = require("../utils/projectScopeUtils");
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
  district: { select: { id: true, name: true, government_id: true } },
  branchServices: {
    include: {
      service: {
        select: { id: true, code: true, name_en: true, name_ar: true },
      },
    },
  },
};

const serializeBranch = (branch) => ({
  id: branch.id,
  site_name: branch.site_name,
  address: branch.address,
  project_id: branch.project_id,
  government: branch.government,
  district: branch.district,
  services: (branch.branchServices || []).map(({ service }) => service),
});

function requireAdmin(actor) {
  if (!isAdmin(actor)) {
    throw httpError(403, "Admin access required", undefined, "FORBIDDEN");
  }
}

async function assertLocation(governmentId, districtId) {
  const government = await prisma.government.findUnique({
    where: { id: governmentId },
    select: { id: true },
  });
  if (!government) throw governmentNotFoundError();

  const district = await prisma.district.findFirst({
    where: { id: districtId, government_id: governmentId },
    select: { id: true },
  });
  if (!district) throw districtNotFoundError();
}

async function assertServices(serviceIds = []) {
  const ids = [...new Set(serviceIds)];
  if (ids.length === 0) return ids;

  const found = await prisma.service.findMany({
    where: { id: { in: ids } },
    select: { id: true },
  });

  if (found.length !== ids.length) throw serviceNotFoundError();
  return ids;
}

const serviceLinks = (ids) => ({
  create: ids.map((serviceId) => ({
    service: { connect: { id: serviceId } },
  })),
});

// Auditors can read branches from projects they are assigned to.
// Admins can read all branches.
async function listBranches(actor, projectId) {
  if (projectId != null) {
    const project = await prisma.project.findFirst({
      where: { id: projectId, ...projectScope(actor) },
      select: { id: true },
    });
    if (!project) throw projectNotFoundError();
  }

  const branches = await prisma.branch.findMany({
    where: {
      ...(projectId != null && { project_id: projectId }),
      project: projectScope(actor),
    },
    include: branchInclude,
    orderBy: [{ site_name: "asc" }, { id: "asc" }],
  });

  return branches.map(serializeBranch);
}

async function getBranch(actor, branchId) {
  const branch = await prisma.branch.findFirst({
    where: {
      id: branchId,
      project: projectScope(actor),
    },
    include: branchInclude,
  });

  if (!branch) throw branchNotFoundError();
  return serializeBranch(branch);
}

async function createBranch(actor, projectId, input) {
  requireAdmin(actor);

  const project = await prisma.project.findFirst({
    where: { id: projectId, deleted_at: null },
    select: { id: true },
  });
  if (!project) throw projectNotFoundError();

  await assertLocation(input.governmentId, input.districtId);
  const serviceIds = await assertServices(input.serviceIds);

  const branch = await prisma.$transaction(async (tx) => {
    const created = await tx.branch.create({
      data: {
        site_name: input.siteName,
        address: input.address,
        project_id: projectId,
        government_id: input.governmentId,
        district_id: input.districtId,
        ...(serviceIds.length > 0 && {
          branchServices: serviceLinks(serviceIds),
        }),
      },
      include: branchInclude,
    });

    await logActivity(
      tx,
      actor,
      "Create branch",
      "branch",
      created.id,
      `${created.site_name} (project ${projectId})`,
    );

    return created;
  });

  return serializeBranch(branch);
}

async function updateBranch(actor, branchId, changes) {
  requireAdmin(actor);

  const existing = await prisma.branch.findFirst({
    where: {
      id: branchId,
      project: { deleted_at: null },
    },
    include: branchInclude,
  });
  if (!existing) throw branchNotFoundError();

  const governmentId = changes.governmentId ?? existing.government_id;
  const districtId = changes.districtId ?? existing.district_id;

  if (
    changes.governmentId !== undefined ||
    changes.districtId !== undefined
  ) {
    await assertLocation(governmentId, districtId);
  }

  const serviceIds =
    changes.serviceIds === undefined
      ? undefined
      : await assertServices(changes.serviceIds);

  const data = {
    ...(changes.siteName !== undefined && {
      site_name: changes.siteName,
    }),
    ...(changes.address !== undefined && {
      address: changes.address,
    }),
    ...(changes.governmentId !== undefined && {
      government_id: changes.governmentId,
    }),
    ...(changes.districtId !== undefined && {
      district_id: changes.districtId,
    }),
    ...(serviceIds !== undefined && {
      branchServices: {
        deleteMany: {},
        ...(serviceIds.length > 0 && serviceLinks(serviceIds)),
      },
    }),
  };

  const branch = await prisma.$transaction(async (tx) => {
    const updated = await tx.branch.update({
      where: { id: branchId },
      data,
      include: branchInclude,
    });

    await logActivity(
      tx,
      actor,
      "Edit branch",
      "branch",
      branchId,
      Object.keys(changes).join(", "),
    );

    return updated;
  });

  return serializeBranch(branch);
}

async function deleteBranch(actor, branchId) {
  requireAdmin(actor);

  const branch = await prisma.branch.findFirst({
    where: {
      id: branchId,
      project: { deleted_at: null },
    },
    include: {
      _count: { select: { audits: true } },
    },
  });

  if (!branch) throw branchNotFoundError();

  // Audit.branch is onDelete: Restrict. Preserve audited branches/history.
  if (branch._count.audits > 0) {
    throw httpError(
      409,
      "This branch has audits and cannot be deleted.",
      undefined,
      "BRANCH_HAS_AUDITS",
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.branch.delete({ where: { id: branchId } });

    await logActivity(
      tx,
      actor,
      "Delete branch",
      "branch",
      branchId,
      branch.site_name,
    );
  });
}

module.exports = {
  listBranches,
  getBranch,
  createBranch,
  updateBranch,
  deleteBranch,
};