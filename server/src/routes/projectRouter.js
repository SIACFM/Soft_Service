const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../config/db");
const { authenticate, requireAdmin } = require("../middleware/authentication mw");
const { validate } = require("../middleware/validate mw");
const { httpError } = require("../utils/httpError");
const { logActivity } = require("../utils/activityLog");
const { isUniqueViolation } = require("../utils/dbErrors");
const { PROJECT_INCLUDE, serializeProject } = require("../utils/serializers");
const { isAdmin, projectScope } = require("../utils/projectscope");

const router = Router();

// Everyone signed in may READ projects, but only the ones in his scope.
// Only the Admin may create, edit or delete (requireAdmin is added per route below).
router.use(authenticate);

// ── validation ──
const id = z.coerce.number({ error: "Invalid id" }).int().positive();
const idParams = z.object({ id });
const name = z.string({ error: "Project name is required" }).trim().min(1, "Project name is required").max(100);
const type = z.string({ error: "Project type is required" }).trim().min(1, "Project type is required").max(50);
const location = z.string().trim().max(120).transform((value) => value || null).nullable();
// Per project, set by the Admin (Nov 14 decision). Numeric(5,2) in the database.
const targetScore = z
  .number({ error: "Target must be a number between 0 and 100" })
  .min(0, "Target must be between 0 and 100")
  .max(100, "Target must be between 0 and 100")
  .transform((value) => Math.round(value * 100) / 100);

// The prototype form: name, type, location, target. The service is NOT sent by the client:
// Phase 1 is Housekeeping only, so the server attaches it.
const createProjectSchema = z.object({ name, type, location: location.optional(), targetScore });
const updateProjectSchema = z
  .object({ name: name.optional(), type: type.optional(), location: location.optional(), targetScore: targetScore.optional() })
  .refine((value) => Object.keys(value).length > 0, "Nothing to update");

// ── helpers ──
// Admin also gets the audit/CA counts for the Settings table; a normal user does not need them.
const includeFor = (user) => ({
  ...PROJECT_INCLUDE,
  ...(isAdmin(user) && { _count: { select: { audits: true, cas: true } } }),
});

// 404 both when the project does not exist AND when it exists but is outside the user's scope.
async function findVisibleProject(user, projectId) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, ...projectScope(user) },
    include: includeFor(user),
  });
  if (!project) throw httpError(404, "Project not found", undefined, "PROJECT_NOT_FOUND");
  return project;
}

async function assertNameFree(value, exceptId) {
  const clash = await prisma.project.findFirst({
    // A soft-deleted project does not hold its name: the name can be used again.
    where: { name: { equals: value, mode: "insensitive" }, deletedAt: null, ...(exceptId && { id: { not: exceptId } }) },
    select: { id: true },
  });
  if (clash) throw httpError(409, "A project with this name already exists.", undefined, "PROJECT_NAME_TAKEN");
}

const nameTaken = () => httpError(409, "A project with this name already exists.", undefined, "PROJECT_NAME_TAKEN");

// ── routes ──
router.get("/", async (req, res) => {
  const projects = await prisma.project.findMany({
    where: { ...projectScope(req.user) },
    include: includeFor(req.user),
    orderBy: { name: "asc" },
  });
  res.json(projects.map(serializeProject));
});

router.get("/:id", validate(idParams, "params"), async (req, res) => {
  res.json(serializeProject(await findVisibleProject(req.user, req.valid.params.id)));
});

router.post("/", requireAdmin, validate(createProjectSchema), async (req, res) => {
  const body = req.valid.body;
  await assertNameFree(body.name);

  const service = await prisma.service.findUnique({ where: { code: "housekeeping" } });
  if (!service) throw new Error("The housekeeping service is missing. Run: npm run db:seed");

  let created;
  try {
    // One transaction: project + its service link + the log line, all or nothing.
    created = await prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          name: body.name,
          type: body.type,
          location: body.location ?? null,
          targetScore: body.targetScore,
          services: { create: [{ serviceId: service.id }] },
        },
        include: includeFor(req.user),
      });
      await logActivity(tx, req.user, "Create project", "project", project.id, `${project.name} (target ${body.targetScore}%)`);
      return project;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw nameTaken(); // only fires once the optional name index exists
    throw err;
  }
  res.status(201).json(serializeProject(created));
});

router.patch("/:id", requireAdmin, validate(idParams, "params"), validate(updateProjectSchema), async (req, res) => {
  const target = await findVisibleProject(req.user, req.valid.params.id);
  const body = req.valid.body;
  if (body.name) await assertNameFree(body.name, target.id);

  // Old audits never change: a score is stored when the audit is submitted. Changing the
  // target only changes how the dashboard compares from now on.
  try {
    await prisma.$transaction(async (tx) => {
      await tx.project.update({ where: { id: target.id }, data: body });
      await logActivity(tx, req.user, "Edit project", "project", target.id, `${target.name}: ${Object.keys(body).join(", ")}`);
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw nameTaken();
    throw err;
  }
  res.json(serializeProject(await findVisibleProject(req.user, target.id)));
});

// SOFT DELETE (decision of Nov 29, replaces the SRS wording "permanently removes all data").
// Same model as users: nothing is removed, the project just gets deletedAt and drops out of
// every list and scope (see projectScope.js). Its audits, answers, images, CAs, history and
// user assignments stay in the database, so old reports remain intact and a project could be
// restored later by clearing deletedAt. The log line says what was kept.
router.delete("/:id", requireAdmin, validate(idParams, "params"), async (req, res) => {
  // findVisibleProject ignores already-deleted projects, so a second DELETE gives 404.
  const target = await findVisibleProject(req.user, req.valid.params.id);
  await prisma.$transaction(async (tx) => {
    await tx.project.update({ where: { id: target.id }, data: { deletedAt: new Date() } });
    await logActivity(
      tx, req.user, "Delete project", "project", target.id,
      `${target.name}: hidden, ${target._count.audits} audit(s) and ${target._count.cas} CA(s) kept`,
    );
  });
  res.status(204).end();
});

module.exports = router;