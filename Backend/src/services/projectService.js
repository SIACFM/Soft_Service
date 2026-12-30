const { prisma } = require("../config/database");
const {
  projectNotFoundError,
  projectNameTakenError,
} = require("../errors/projectServiceErrors");
const { onUniqueViolation } = require("../utils/dbErrorsUtils");
const { PROJECT_INCLUDE } = require("../utils/prismaIncludesUtils");
const { serializeProject } = require("../utils/serializersUtils");
const { isAdmin, projectScope } = require("../utils/projectScopeUtils");
const { httpError } = require("../utils/httpErrorUtils");
const { logActivity } = require("./activityLogService");
const { ROLES } = require("../constants/roles");


// ── queries ──
const buildInclude = (actor) => ({
  ...PROJECT_INCLUDE,
  ...(isAdmin(actor) && { _count: { select: { audits: true, cas: true } } }),
});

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
      deleted_at: null,
      ...(excludedProjectId && { id: { not: excludedProjectId } }),
    },
    select: { id: true },
  });
  if (clash) throw projectNameTakenError();
}

async function resolveTypeId(name) {
  const type = await prisma.type.findFirst({
    where: { name },
    select: { id: true },
  });
  if (!type) throw httpError(422, "Project type not found");
  return type.id;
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

async function createProject(actor, { name, type, targetScore }) {
  await assertNameIsFree(name);
  const type_id = await resolveTypeId(type);
  const project = await onUniqueViolation(projectNameTakenError, () =>
    prisma.$transaction(async (tx) => {
      const created = await tx.project.create({
        data: { name, type_id, target_score: targetScore },
        include: buildInclude(actor),
      });
      await logActivity(
        tx,
        actor,
        "Create project",
        "project",
        created.id,
        `${created.name} (target ${targetScore}%)`,
      );
      return created;
    }),
  );
  return serializeProject(project);
}

async function updateProject(actor, projectId, changes) {
  const project = await findVisibleProject(actor, projectId);
  if (changes.name) {
    await assertNameIsFree(changes.name, project.id);
  }
  const data = {};
  if (changes.name !== undefined) data.name = changes.name;
  if (changes.targetScore !== undefined) {
    data.target_score = changes.targetScore;
  }
  if (changes.type !== undefined) {
    data.type_id = await resolveTypeId(changes.type);
  }
  await onUniqueViolation(projectNameTakenError, () =>
    prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id: project.id }, data });
      await logActivity(
        tx,
        actor,
        "Edit project",
        "project",
        project.id,
        `${project.name}: ${Object.keys(changes).join(", ")}`,
      );
    }),
  );
  return getProject(actor, project.id);
}

// SOFT DELETE so old reports remain
async function deleteProject(actor, projectId) {
  const project = await findVisibleProject(actor, projectId);
  await prisma.$transaction(async (tx) => {
    await tx.project.update({ where: { id: project.id }, data: { deleted_at: new Date() } });
    await logActivity(
      tx, actor, "Delete project", "project", project.id,
      `${project.name}: hidden, ${project._count.audits} audit(s) and ${project._count.cas} CA(s) kept`,
    );
  });
}

async function canAccessProject(user, projectId) {
  const project = await prisma.project.findFirst({
    where: {
      id: projectId,
      deleted_at: null,
      ...(isAdmin(user) ? {} : { users: { some: { user_id: user.id } } }),
    },
    select: { id: true },
  });

  return Boolean(project);
}

module.exports = { listProjects, getProject, createProject, updateProject, deleteProject, canAccessProject };