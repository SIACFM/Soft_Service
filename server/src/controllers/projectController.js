const { prisma } = require("../config/db");
const { httpError } = require("../utils/httpError");
const { logActivity } = require("../utils/activityLog");
const { onUniqueViolation } = require("../utils/dbErrors");
const { PROJECT_INCLUDE, serializeProject } = require("../utils/serializers");
const { isAdmin, projectScope } = require("../utils/projectscope");
const { HOUSEKEEPING_SERVICE_CODE } = require("../constants/serviceCodes");

// ── errors ──
const projectNotFoundError = () => httpError(404, "Project not found", undefined, "PROJECT_NOT_FOUND");

// 409 Conflict: the name is already used by another project (soft-deleted projects do not count).
const projectNameTakenError = () =>
  httpError(409, "A project with this name already exists.", undefined, "PROJECT_NAME_TAKEN");

// ── helpers ──

// The Admin also gets the audit/CA counts for the Settings table; a normal user does not need them.
const buildInclude = (user) => ({
  ...PROJECT_INCLUDE,
  ...(isAdmin(user) && { _count: { select: { audits: true, cas: true } } }),
});

// 404 both when the project does not exist AND when it exists but is outside the user's scope.
async function findVisibleProject(user, projectId) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, ...projectScope(user) },
    include: buildInclude(user),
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

// The housekeeping service is needed to create a new project. It is created by the seed script.
async function findHousekeepingService() {
  const service = await prisma.service.findUnique({ where: { code: HOUSEKEEPING_SERVICE_CODE } });
  if (!service) throw new Error("The housekeeping service is missing. Run: npm run db:seed");
  return service;
}

// ── handlers ──
async function listProjects(req, res) {
  const projects = await prisma.project.findMany({
    where: projectScope(req.user),
    include: buildInclude(req.user),
    orderBy: { name: "asc" },
  });
  res.json(projects.map(serializeProject));
}

// GET/project/:id
async function getProject(req, res) {
  const project = await findVisibleProject(req.user, req.valid.params.id);
  res.json(serializeProject(project));
}

// POST/project
async function createProject(req, res) {
  const { name, type, location, targetScore } = req.valid.body;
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
        include: buildInclude(req.user),
      });
      // Log the creation of the project, including its target score.
      await logActivity(tx, req.user, "Create project", "project", created.id, `${created.name} (target ${targetScore}%)`);
      return created;
    }),
  );

  res.status(201).json(serializeProject(project));
}

// Old audits never change: a score is stored when the audit is submitted. Changing the
// target only changes how the dashboard compares from now on.
async function updateProject(req, res) {
  const project = await findVisibleProject(req.user, req.valid.params.id);
  const changes = req.valid.body;
  if (changes.name) await assertNameIsFree(changes.name, project.id);

  await onUniqueViolation(projectNameTakenError, () =>
    prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id: project.id }, data: changes });
      await logActivity(tx, req.user, "Edit project", "project", project.id, `${project.name}: ${Object.keys(changes).join(", ")}`);
    }),
  );

  res.json(serializeProject(await findVisibleProject(req.user, project.id)));
}

// SOFT DELETE so old reports remain intact and the project could be restored by clearing deletedAt.
async function deleteProject(req, res) {
  // findVisibleProject ignores already-deleted projects, so a second DELETE gives 404.
  const project = await findVisibleProject(req.user, req.valid.params.id);
  
  // Log the deletion, including how many audits and CAs are kept. The actual deletion is done in the transaction below.
  await prisma.$transaction(async (tx) => {
    await tx.project.update({ where: { id: project.id }, data: { deletedAt: new Date() } });
    await logActivity(
      tx, req.user, "Delete project", "project", project.id,
      `${project.name}: hidden, ${project._count.audits} audit(s) and ${project._count.cas} CA(s) kept`,
    );
  });

  res.status(204).end();
}

module.exports = { listProjects, getProject, createProject, updateProject, deleteProject };
