const { prisma } = require("../config/database");
const {
  projectNotFoundError,
  projectNameTakenError,
  housekeepingServiceMissingError,
} = require("../errors/projectServiceErrors");
const { onUniqueViolation } = require("../utils/dbErrorsUtils");
const { PROJECT_INCLUDE } = require("../utils/prismaIncludesUtils");
const { serializeProject } = require("../utils/serializersUtils");
const { isAdmin, projectScope } = require("../utils/projectScopeUtils");
const { HOUSEKEEPING_SERVICE_CODE } = require("../constants/serviceCodes");
const { logActivity } = require("./activityLogService");

// ── queries ──
// The Admin also gets the audit/CA counts for the Settings table; a normal user does not need them.
const buildInclude = (actor) => ({
  ...PROJECT_INCLUDE,
  ...(isAdmin(actor) && { _count: { select: { audits: true, cas: true } } }),
});

// 404 both when the project does not exist AND when it is outside the actor's scope.
async function findVisibleProject(actor, projectId) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, ...projectScope(actor) },
    include: buildInclude(actor),
  });
  if (!project) throw projectNotFoundError();
  return project;
}

// A soft-deleted project does not hold its name: the name can be used again.
async function assertNameIsFree(name, excludedProjectId) {
  const clash = await prisma.project.findFirst({
    where: {
      name: { equals: name, mode: "insensitive" },
      deletedAt: null,
      ...(excludedProjectId && { id: { not: excludedProjectId } }),
    },
    select: { id: true },
  });
  if (clash) throw projectNameTakenError();
}

// The housekeeping service is created by the seed script; every new project gets it.
async function findHousekeepingService() {
  const service = await prisma.service.findUnique({ where: { code: HOUSEKEEPING_SERVICE_CODE } });
  if (!service) throw housekeepingServiceMissingError();
  return service;
}

// ── use cases ──
async function listProjects(actor) {
  const projects = await prisma.project.findMany({
    where: projectScope(actor),
    include: buildInclude(actor),
    orderBy: { name: "asc" },
  });
  return projects.map(serializeProject);
}

async function getProject(actor, projectId) {
  return serializeProject(await findVisibleProject(actor, projectId));
}

async function createProject(actor, { name, type, location, targetScore }) {
  await assertNameIsFree(name);
  const service = await findHousekeepingService();

  // One transaction: project + its service link + the log line, all or nothing.
  const project = await onUniqueViolation(projectNameTakenError, () =>
    prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: {
          name,
          type,
          location: location ?? null,
          targetScore,
          services: { create: [{ serviceId: service.id }] },
        },
        include: buildInclude(actor),
      });
      await logActivity(tx, actor, "Create project", "project", created.id, `${created.name} (target ${targetScore}%)`);
      return created;
    }),
  );
  return serializeProject(project);
}

// Old audits never change: a score is stored when the audit is submitted. Changing the
// target only changes how the dashboard compares from now on.
async function updateProject(actor, projectId, changes) {
  const project = await findVisibleProject(actor, projectId);
  if (changes.name) await assertNameIsFree(changes.name, project.id);

  await onUniqueViolation(projectNameTakenError, () =>
    prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id: project.id }, data: changes });
      await logActivity(tx, actor, "Edit project", "project", project.id, `${project.name}: ${Object.keys(changes).join(", ")}`);
    }),
  );
  return getProject(actor, project.id);
}

// SOFT DELETE so old reports remain intact and the project can be restored by clearing deletedAt.
async function deleteProject(actor, projectId) {
  // findVisibleProject ignores already-deleted projects, so a second DELETE gives 404.
  const project = await findVisibleProject(actor, projectId);

  await prisma.$transaction(async (tx) => {
    await tx.project.update({ where: { id: project.id }, data: { deletedAt: new Date() } });
    await logActivity(
      tx, actor, "Delete project", "project", project.id,
      `${project.name}: hidden, ${project._count.audits} audit(s) and ${project._count.cas} CA(s) kept`,
    );
  });
}

module.exports = { listProjects, getProject, createProject, updateProject, deleteProject };
