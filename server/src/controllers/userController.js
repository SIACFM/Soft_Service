const { prisma } = require("../config/db");
const { httpError } = require("../utils/httpError");
const { hashPassword } = require("../utils/password");
const { DEFAULT_PERMISSIONS, checkPermissionCodes } = require("../utils/permissions");
const { logActivity } = require("../utils/activityLog");
const { revokeAllForUser } = require("../utils/tokens");
const { onUniqueViolation } = require("../utils/dbErrors");
const { USER_INCLUDE, serializeUser } = require("../utils/serializers");

const ADMIN_ROLE = "admin";
const REGULAR_ROLE = "user";

// ── errors ──
const userNotFoundError = () => httpError(404, "User not found");
const emailTakenError = () => httpError(409, "Email already exists.", undefined, "EMAIL_TAKEN");
const projectsNotFoundError = () =>
  httpError(400, "One or more projects do not exist.", undefined, "PROJECT_NOT_FOUND");

// ── helpers ──
const isAdminUser = (user) => user.role === ADMIN_ROLE;

// Throws if the user is an Admin. The Admin account cannot be deactivated, deleted or have its projects/permissions changed.
function assertNotAdmin(user, message) {
  if (isAdminUser(user)) throw httpError(400, message);
}

// Returns the user if found and active, otherwise null.
async function findUserOrFail(userId) {
  const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
  if (!user) throw userNotFoundError();
  return user;
}

// Returns the user with all his projects and permissions
const reloadUser = (userId) =>
  prisma.user.findUnique({ where: { id: userId }, include: USER_INCLUDE });

// Checks that the email is not already used by another active user. Excludes the given userId (for updates).
async function assertEmailIsFree(email, excludedUserId) {
  const clash = await prisma.user.findFirst({
    where: {
      email: { equals: email, mode: "insensitive" },
      deletedAt: null,
      ...(excludedUserId && { id: { not: excludedUserId } }),
    },
    select: { id: true },
  });
  if (clash) throw emailTakenError();
}

// Checks that all permission codes exist in the database. Returns the same array if all are valid.
async function resolveExistingProjectIds(projectIds) {
  const uniqueIds = [...new Set(projectIds)];
  const count = await prisma.project.count({ where: { id: { in: uniqueIds }, deletedAt: null } });
  if (count !== uniqueIds.length) throw projectsNotFoundError();
  return uniqueIds;
}

// Replaces the user's project assignments with the given list. If the list is empty, the user will have no projects.
async function replaceUserProjects(tx, userId, projectIds) {
  await tx.projectUser.deleteMany({ where: { userId } });
  if (projectIds.length === 0) return;
  await tx.projectUser.createMany({ data: projectIds.map((projectId) => ({ userId, projectId })) });
}

// Replaces the user's permissions with the given list. If the list is empty, the user will have no permissions.
async function replaceUserPermissions(tx, userId, permissionCodes) {
  await tx.userPermission.deleteMany({ where: { userId } });
  if (permissionCodes.length === 0) return;
  await tx.userPermission.createMany({
    data: permissionCodes.map((permissionCode) => ({ userId, permissionCode })),
  });
}

// A new password also clears the lock, so the user can sign in straight away.
async function buildUpdateData({ password, ...fields }) {
  if (!password) return fields;
  return {
    ...fields,
    passwordHash: await hashPassword(password),
    failedAttempts: 0,
    lockedAt: null,
  };
}

// Returns true if the email is being changed to a new value (not null and not the same as before).
const emailChanged = (target, newEmail) =>
  Boolean(newEmail) && newEmail !== target.email.toLowerCase();

// Returns true if the user is being deactivated or his password is being changed. In either case, all sessions must be revoked.
const mustEndSessions = (changes) => Boolean(changes.password) || changes.isActive === false;

// ── handlers ──
// GET/users
async function listUsers(req, res) {
  const users = await prisma.user.findMany({
    where: { deletedAt: null },
    include: USER_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  res.json(users.map(serializeUser));
}

// GET/user/:id
async function getUserById(req, res) {
  const target = await findUserOrFail(req.valid.params.id);
  res.json(serializeUser(await reloadUser(target.id)));
}

// POST/user
async function createUser(req, res) {
  const { name, email, phone, password, isActive, projectIds } = req.valid.body;
  // 1) Friendly checks first, so the Admin gets a clear message.
  await assertEmailIsFree(email);
  const projects = await resolveExistingProjectIds(projectIds);
  const permissions = await checkPermissionCodes(DEFAULT_PERMISSIONS);
  const passwordHash = await hashPassword(password); 
  // 2) One transaction: the user, his projects, his permissions and the log line are saved together or not at all.
  // 3) The real guarantee is the unique index: if two Admin clicks race past step 1, the database rejects the second one and we answer exactly like step 1 would.
  const user = await onUniqueViolation(emailTakenError, () =>
    prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name,
          email,
          phone: phone ?? null,
          passwordHash,
          role: REGULAR_ROLE,
          isActive,
          projects: { create: projects.map((projectId) => ({ projectId })) },
          permissions: { create: permissions.map((permissionCode) => ({ permissionCode })) },
        },
        include: USER_INCLUDE,
      });
      await logActivity(tx, req.user, "Create user", "user", created.id, `${created.name} <${created.email}>`);
      return created;
    }),
  );
  res.status(201).json(serializeUser(user));
}

// PATCH/user/:id
async function updateUser(req, res) {
  const target = await findUserOrFail(req.valid.params.id);
  const changes = req.valid.body;
  if (changes.isActive === false) assertNotAdmin(target, "The Admin account cannot be deactivated.");
  if (emailChanged(target, changes.email)) await assertEmailIsFree(changes.email, target.id);
  const data = await buildUpdateData(changes);
  const changedFields = Object.keys(changes).join(", ");
  // Same safety net as create: the unique index has the final say if two edits race.
  await onUniqueViolation(emailTakenError, () =>
    prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: target.id }, data });
      // New password or deactivation: end every session this user has open.
      if (mustEndSessions(changes)) await revokeAllForUser(tx, target.id);
      await logActivity(tx, req.user, "Edit user", "user", target.id, `${target.name}: ${changedFields}`);
    }),
  );
  res.json(serializeUser(await reloadUser(target.id)));
}

// DELETE/user/:id
async function deleteUser(req, res) {
  const target = await findUserOrFail(req.valid.params.id);
  assertNotAdmin(target, "The Admin account cannot be deleted.");
  await prisma.$transaction(async (tx) => {
    await tx.userPermission.deleteMany({ where: { userId: target.id } });
    await tx.projectUser.deleteMany({ where: { userId: target.id } });
    await tx.refreshToken.deleteMany({ where: { userId: target.id } });
    await tx.user.update({ where: { id: target.id }, data: { deletedAt: new Date(), isActive: false } });
    await logActivity(tx, req.user, "Delete user", "user", target.id, `${target.name} <${target.email}>`);
  });
  res.status(204).end();
}

// POST/user/:id/unlock
async function unlockUser(req, res) {
  const target = await findUserOrFail(req.valid.params.id);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: target.id }, data: { failedAttempts: 0, lockedAt: null } });
    await logActivity(tx, req.user, "Unlock user", "user", target.id, target.name);
  });
  res.json(serializeUser(await reloadUser(target.id)));
}

// put/user/:id/projects
async function assignProjects(req, res) {
  const target = await findUserOrFail(req.valid.params.id);
  assertNotAdmin(target, "The Admin account has access to every project.");
  const projectIds = await resolveExistingProjectIds(req.valid.body.projectIds);
  await prisma.$transaction(async (tx) => {
    await replaceUserProjects(tx, target.id, projectIds);
    await logActivity(tx, req.user, "Assign projects", "user", target.id, `${target.name}: ${projectIds.length} project(s)`);
  });
  res.json(serializeUser(await reloadUser(target.id)));
}

// POST/user/:id/permissions
async function assignPermissions(req, res) {
  const target = await findUserOrFail(req.valid.params.id);
  assertNotAdmin(target, "The Admin account has access to every permission.");
  const permissionCodes = await checkPermissionCodes(req.valid.body.permissions);
  await prisma.$transaction(async (tx) => {
    await replaceUserPermissions(tx, target.id, permissionCodes);
    await logActivity(tx, req.user, "Update access", "user", target.id, `${target.name}: ${permissionCodes.join(", ") || "none"}`);
  });
  res.json(serializeUser(await reloadUser(target.id)));
}


module.exports = {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  unlockUser,
  assignProjects,
  assignPermissions,
};
