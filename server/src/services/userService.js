const { prisma } = require("../config/database");
const {
  userNotFoundError,
  emailTakenError,
  projectsNotFoundError,
  adminCannotBeDeactivatedError,
  adminCannotBeDeletedError,
  adminHasAllProjectsError,
  adminHasAllPermissionsError,
} = require("../errors/userServiceErrors");
const { hashPassword } = require("../utils/passwordUtils");
const { onUniqueViolation } = require("../utils/dbErrorsUtils");
const { USER_INCLUDE } = require("../utils/prismaIncludesUtils");
const { serializeUser } = require("../utils/serializersUtils");
const { ROLES } = require("../constants/roles");
const { DEFAULT_PERMISSIONS } = require("../constants/permissions");
const { logActivity } = require("./activityLogService");
const { revokeAllForUser } = require("./tokenService");
const { resolveExistingPermissionCodes } = require("./permissionService");

// ── rules ──
const isAdminUser = (user) => user.role === ROLES.ADMIN;

// The Admin account cannot be deactivated, deleted or have its projects/permissions changed.
// `createError` builds the error that explains which of those actions was refused.
function assertNotAdmin(user, createError) {
  if (isAdminUser(user)) throw createError();
}

const emailChanged = (user, newEmail) => Boolean(newEmail) && newEmail.toLowerCase() !== user.email.toLowerCase();

// A new password or a deactivation ends every refresh token the user has open.
const mustRevokeRefreshTokens = (changes) => Boolean(changes.password) || changes.isActive === false;

// ── queries ──
async function findActiveUserOrFail(userId) {
  const user = await prisma.user.findFirst({ where: { id: userId, deletedAt: null } });
  if (!user) throw userNotFoundError();
  return user;
}

const loadSerializedUser = async (userId) =>
  serializeUser(await prisma.user.findUnique({ where: { id: userId }, include: USER_INCLUDE }));

// The email must not belong to another active user. `excludedUserId` is the user being edited.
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

// Checks that all projects exist and are not deleted. Returns the ids without duplicates.
async function resolveExistingProjectIds(projectIds) {
  const uniqueIds = [...new Set(projectIds)];
  const count = await prisma.project.count({ where: { id: { in: uniqueIds }, deletedAt: null } });
  if (count !== uniqueIds.length) throw projectsNotFoundError();
  return uniqueIds;
}

// ── writes inside a transaction ──
async function replaceUserProjects(tx, userId, projectIds) {
  await tx.projectUser.deleteMany({ where: { userId } });
  if (projectIds.length === 0) return;
  await tx.projectUser.createMany({ data: projectIds.map((projectId) => ({ userId, projectId })) });
}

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
  return { ...fields, passwordHash: await hashPassword(password), failedAttempts: 0, lockedAt: null };
}

// ── use cases ──
async function listUsers() {
  const users = await prisma.user.findMany({
    where: { deletedAt: null },
    include: USER_INCLUDE,
    orderBy: { createdAt: "asc" },
  });
  return users.map(serializeUser);
}

async function getUserById(userId) {
  const user = await findActiveUserOrFail(userId);
  return loadSerializedUser(user.id);
}

async function createUser(actor, { name, email, phone, password, isActive, projectIds }) {
  await assertEmailIsFree(email);
  const projects = await resolveExistingProjectIds(projectIds);
  const permissions = await resolveExistingPermissionCodes(DEFAULT_PERMISSIONS);
  const passwordHash = await hashPassword(password);
  // 2) One transaction: the user, his projects, his permissions and the log line.
  // 3) The unique index is the real guarantee if two Admin clicks race past step 1.
  const user = await onUniqueViolation(emailTakenError, () =>
    prisma.$transaction(async (tx) => {
      const createdUser = await tx.user.create({
        data: {
          name,
          email,
          phone: phone ?? null,
          passwordHash,
          role: ROLES.USER,
          isActive,
          projects: { 
            create: projects.map((projectId) => ({ projectId })) 
          },
          permissions: { 
            create: permissions.map((permissionCode) => ({ 
              permissionCode })) 
            },
        },
        include: USER_INCLUDE,
      });
      await logActivity(tx, actor, "Create user", "user", createdUser.id, `${createdUser.name} <${createdUser.email}>`);
      return createdUser;
    }),
  );
  return serializeUser(user);
}

async function updateUser(actor, userId, changes) {
  const target = await findActiveUserOrFail(userId);
  if (changes.isActive === false) assertNotAdmin(target, adminCannotBeDeactivatedError);
  if (emailChanged(target, changes.email)) await assertEmailIsFree(changes.email, target.id);

  const data = await buildUpdateData(changes);
  // Same safety net as create: the unique index has the final say if two edits race.
  await onUniqueViolation(emailTakenError, () =>
    prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: target.id }, data });
      if (mustRevokeRefreshTokens(changes)) await revokeAllForUser(tx, target.id);
      await logActivity(tx, actor, "Edit user", "user", target.id, `${target.name}: ${Object.keys(changes).join(", ")}`);
    }),
  );
  return loadSerializedUser(target.id);
}

async function deleteUser(actor, userId) {
  const target = await findActiveUserOrFail(userId);
  assertNotAdmin(target, adminCannotBeDeletedError);

  await prisma.$transaction(async (tx) => {
    await tx.userPermission.deleteMany({ where: { userId: target.id } });
    await tx.projectUser.deleteMany({ where: { userId: target.id } });
    await tx.refreshToken.deleteMany({ where: { userId: target.id } });
    await tx.user.update({ where: { id: target.id }, data: { deletedAt: new Date(), isActive: false } });
    await logActivity(tx, actor, "Delete user", "user", target.id, `${target.name} <${target.email}>`);
  });
}

async function unlockUser(actor, userId) {
  const target = await findActiveUserOrFail(userId);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: target.id }, data: { failedAttempts: 0, lockedAt: null } });
    await logActivity(tx, actor, "Unlock user", "user", target.id, target.name);
  });
  return loadSerializedUser(target.id);
}

async function assignProjects(actor, userId, requestedProjectIds) {
  const target = await findActiveUserOrFail(userId);
  assertNotAdmin(target, adminHasAllProjectsError);
  const projectIds = await resolveExistingProjectIds(requestedProjectIds);

  await prisma.$transaction(async (tx) => {
    await replaceUserProjects(tx, target.id, projectIds);
    await logActivity(tx, actor, "Assign projects", "user", target.id, `${target.name}: ${projectIds.length} project(s)`);
  });
  return loadSerializedUser(target.id);
}

async function assignPermissions(actor, userId, requestedPermissionCodes) {
  const target = await findActiveUserOrFail(userId);
  assertNotAdmin(target, adminHasAllPermissionsError);
  const permissionCodes = await resolveExistingPermissionCodes(requestedPermissionCodes);

  await prisma.$transaction(async (tx) => {
    await replaceUserPermissions(tx, target.id, permissionCodes);
    await logActivity(tx, actor, "Update access", "user", target.id, `${target.name}: ${permissionCodes.join(", ") || "none"}`);
  });
  return loadSerializedUser(target.id);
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
