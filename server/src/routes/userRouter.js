const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../config/db");
const { authenticate, requireAdmin } = require("../middleware/authentication mw");
const { validate } = require("../middleware/validate mw");
const { httpError } = require("../utils/httpError");
const { hashPassword, isStrongPassword, PASSWORD_RULE_MESSAGE } = require("../utils/password");
const { DEFAULT_PERMISSIONS, checkPermissionCodes } = require("../utils/permissions");
const { logActivity } = require("../utils/activityLog");
const { revokeAllForUser } = require("../utils/tokens");
const { isUniqueViolation } = require("../utils/dbErrors");
const { USER_INCLUDE, serializeUser } = require("../utils/serializers");

const router = Router();
router.use(authenticate, requireAdmin);

const id = z.coerce.number({ error: "Invalid id" }).int().positive();
const idParams = z.object({ id });
const name = z.string({ error: "Name is required" }).trim().min(1, "Name is required").max(100);
const email = z
  .string({ error: "Email is required" })
  .trim()
  .toLowerCase()
  .min(1, "Email is required")
  .pipe(z.email("Enter a valid email").max(254));
const phone = z.string().trim().max(30).transform((value) => value || null).nullable();
const password = z
  .string({ error: "A password is required." })
  .refine(isStrongPassword, PASSWORD_RULE_MESSAGE);
const projectIds = z.array(id).max(500);
const permissionCodes = z.array(z.string().max(60)).max(50);

// Create form (prototype): name, email, phone, password, status, assigned projects.
// Role is always "user" (there is exactly one Admin, created by the seed). Pages/actions
// are NOT part of this form: a new user gets the defaults and the Access page edits them.
const createUserSchema = z.object({
  name,
  email,
  phone: phone.optional(),
  password,
  isActive: z.boolean().default(true),
  projectIds: projectIds.default([]),
});
const updateUserSchema = z.object({
  name: name.optional(),
  email: email.optional(),
  phone: phone.optional(),
  password: password.optional(),
  isActive: z.boolean().optional(),
}).refine((value) => Object.keys(value).length > 0, "Nothing to update");
const projectsSchema = z.object({ projectIds });
const permissionsSchema = z.object({ permissions: permissionCodes });

async function getTarget(userId) {
  const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
  if (!user) throw httpError(404, "User not found");
  return user;
}

async function assertEmailFree(value, exceptId) {
  const clash = await prisma.user.findFirst({
    where: {
      email: { equals: value, mode: "insensitive" },
      deletedAt: null,
      ...(exceptId && { id: { not: exceptId } }),
    },
    select: { id: true },
  });
  if (clash) throw httpError(409, "Email already exists.", undefined, "EMAIL_TAKEN");
}

async function assertProjectsExist(ids) {
  const uniqueIds = [...new Set(ids)];
  const count = await prisma.project.count({ where: { id: { in: uniqueIds }, deletedAt: null } });
  if (count !== uniqueIds.length) throw httpError(400, "One or more projects do not exist.", undefined, "PROJECT_NOT_FOUND");
  return uniqueIds;
}

const reload = (userId) => prisma.user.findUnique({ where: { id: userId }, include: USER_INCLUDE });

router.get("/", async (req, res) => {
  const users = await prisma.user.findMany({
    where: { deletedAt: null },
    include: USER_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  res.json(users.map(serializeUser));
});

router.get("/:id", validate(idParams, "params"), async (req, res) => {
  res.json(serializeUser(await reload((await getTarget(req.valid.params.id)).id)));
});

router.post("/", validate(createUserSchema), async (req, res) => {
  const body = req.valid.body;

  // 1) Friendly checks first, so the Admin gets a clear message.
  await assertEmailFree(body.email);
  const projects = await assertProjectsExist(body.projectIds);
  const permissions = await checkPermissionCodes(DEFAULT_PERMISSIONS);
  const passwordHash = await hashPassword(body.password); // slow on purpose; never store the password itself

  // 2) One transaction: the user, his projects, his permissions and the log line are
  //    saved together or not at all.
  let created;
  try {
    created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name: body.name,
          email: body.email,
          phone: body.phone ?? null,
          passwordHash,
          role: "user",
          isActive: body.isActive,
          projects: { create: projects.map((projectId) => ({ projectId })) },
          permissions: { create: permissions.map((permissionCode) => ({ permissionCode })) },
        },
        include: USER_INCLUDE,
      });
      await logActivity(tx, req.user, "Create user", "user", user.id, `${user.name} <${user.email}>`);
      return user;
    });
  } catch (err) {
    // 3) The real guarantee is the unique index. If two Admin clicks race past step 1,
    //    the database rejects the second one and we answer exactly like step 1 would.
    if (isUniqueViolation(err)) throw httpError(409, "Email already exists.", undefined, "EMAIL_TAKEN");
    throw err;
  }

  res.status(201).json(serializeUser(created));
});

router.patch("/:id", validate(idParams, "params"), validate(updateUserSchema), async (req, res) => {
  const target = await getTarget(req.valid.params.id);
  const body = req.valid.body;
  if (body.isActive === false && target.role === "admin") {
    throw httpError(400, "The Admin account cannot be deactivated.");
  }
  if (body.email && body.email !== target.email.toLowerCase()) await assertEmailFree(body.email, target.id);

  const data = { ...body };
  delete data.password;
  if (body.password) {
    data.passwordHash = await hashPassword(body.password);
    data.failedAttempts = 0;
    data.lockedAt = null;
  }
  const changed = Object.keys(body).join(", ");
  try {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: target.id }, data });
      // New password or deactivation: end every session this user has open.
      if (body.password || body.isActive === false) await revokeAllForUser(tx, target.id);
      await logActivity(tx, req.user, "Edit user", "user", target.id, `${target.name}: ${changed}`);
    });
  } catch (err) {
    // Same safety net as create: the unique index has the final say if two edits race.
    if (isUniqueViolation(err)) throw httpError(409, "Email already exists.", undefined, "EMAIL_TAKEN");
    throw err;
  }
  res.json(serializeUser(await reload(target.id)));
});

router.delete("/:id", validate(idParams, "params"), async (req, res) => {
  const target = await getTarget(req.valid.params.id);
  if (target.role === "admin") throw httpError(400, "The Admin account cannot be deleted.");
  await prisma.$transaction(async (tx) => {
    await tx.userPermission.deleteMany({ where: { userId: target.id } });
    await tx.projectUser.deleteMany({ where: { userId: target.id } });
    await tx.refreshToken.deleteMany({ where: { userId: target.id } });
    await tx.user.update({ where: { id: target.id }, data: { deletedAt: new Date(), isActive: false } });
    await logActivity(tx, req.user, "Delete user", "user", target.id, `${target.name} <${target.email}>`);
  });
  res.status(204).end();
});

router.post("/:id/unlock", validate(idParams, "params"), async (req, res) => {
  const target = await getTarget(req.valid.params.id);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: target.id }, data: { failedAttempts: 0, lockedAt: null } });
    await logActivity(tx, req.user, "Unlock user", "user", target.id, target.name);
  });
  res.json(serializeUser(await reload(target.id)));
});

router.put("/:id/projects", validate(idParams, "params"), validate(projectsSchema), async (req, res) => {
  const target = await getTarget(req.valid.params.id);
  if (target.role === "admin") throw httpError(400, "The Admin account has access to every project.");
  const projects = await assertProjectsExist(req.valid.body.projectIds);
  await prisma.$transaction(async (tx) => {
    await tx.projectUser.deleteMany({ where: { userId: target.id } });
    if (projects.length) {
      await tx.projectUser.createMany({ data: projects.map((projectId) => ({ userId: target.id, projectId })) });
    }
    await logActivity(tx, req.user, "Assign projects", "user", target.id, `${target.name}: ${projects.length} project(s)`);
  });
  res.json(serializeUser(await reload(target.id)));
});

router.put("/:id/permissions", validate(idParams, "params"), validate(permissionsSchema), async (req, res) => {
  const target = await getTarget(req.valid.params.id);
  if (target.role === "admin") throw httpError(400, "The Admin account has access to every permission.");
  const permissions = await checkPermissionCodes(req.valid.body.permissions);
  await prisma.$transaction(async (tx) => {
    await tx.userPermission.deleteMany({ where: { userId: target.id } });
    if (permissions.length) {
      await tx.userPermission.createMany({
        data: permissions.map((permissionCode) => ({ userId: target.id, permissionCode })),
      });
    }
    await logActivity(tx, req.user, "Update access", "user", target.id, `${target.name}: ${permissions.join(", ") || "none"}`);
  });
  res.json(serializeUser(await reload(target.id)));
});

module.exports = router;