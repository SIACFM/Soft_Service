jest.mock("../../config/database", () => ({
  prisma: {
    user: { findFirst: jest.fn(), findUnique: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
    project: { count: jest.fn() },
    projectUser: { deleteMany: jest.fn(), createMany: jest.fn() },
    userPermission: { deleteMany: jest.fn(), createMany: jest.fn() },
    refreshToken: { deleteMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));
jest.mock("../../utils/passwordUtils", () => ({ hashPassword: jest.fn() }));
jest.mock("../../services/activityLogService", () => ({ logActivity: jest.fn() }));
jest.mock("../../services/tokenService", () => ({ revokeAllForUser: jest.fn() }));
jest.mock("../../services/permissionService", () => ({ resolveExistingPermissionCodes: jest.fn() }));

const { prisma } = require("../../config/database");
const { hashPassword } = require("../../utils/passwordUtils");
const { logActivity } = require("../../services/activityLogService");
const { revokeAllForUser } = require("../../services/tokenService");
const { resolveExistingPermissionCodes } = require("../../services/permissionService");
const { DEFAULT_PERMISSIONS } = require("../../constants/permissions");
const userService = require("../../services/userService");
const { buildUser, buildAdmin, buildActor } = require("../helpers/factories");

const actor = buildActor();
const uniqueViolation = { code: "P2002" };

const expectRejection = (promise, status, errorCode) =>
  expect(promise).rejects.toMatchObject({ status, ...(errorCode && { errorCode }) });

describe("userService", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    // The transaction callback receives `prisma` itself, so assertions can use the same mocks.
    prisma.$transaction.mockImplementation((callback) => callback(prisma));
    hashPassword.mockResolvedValue("new-hash");
    resolveExistingPermissionCodes.mockImplementation(async (codes) => [...new Set(codes)]);
  });

  // The target user is found by findFirst; the serialized result is loaded by findUnique.
  const givenTarget = (user) => {
    prisma.user.findFirst.mockResolvedValueOnce(user);
    prisma.user.findUnique.mockResolvedValue(user);
  };

  describe("listUsers", () => {
    it("returns every non-deleted user, oldest first, serialized", async () => {
      prisma.user.findMany.mockResolvedValue([buildUser({ id: 1 }), buildUser({ id: 2, email: "b@example.com" })]);

      const users = await userService.listUsers();

      expect(prisma.user.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { deletedAt: null }, orderBy: { createdAt: "asc" } }),
      );
      expect(users.map((user) => user.id)).toEqual([1, 2]);
      users.forEach((user) => expect(user).not.toHaveProperty("passwordHash"));
    });
  });

  describe("getUserById", () => {
    it("answers 404 when the user does not exist or was deleted", async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expectRejection(userService.getUserById(5), 404);
      expect(prisma.user.findFirst).toHaveBeenCalledWith({ where: { id: 5, deletedAt: null } });
    });

    it("returns the serialized user", async () => {
      givenTarget(buildUser({ id: 5 }));

      const user = await userService.getUserById(5);

      expect(user).toMatchObject({ id: 5 });
      expect(user).not.toHaveProperty("passwordHash");
    });
  });

  describe("createUser", () => {
    const input = {
      name: "Gerges Rezk",
      email: "gerges@example.com",
      phone: undefined,
      password: "Gerges@123",
      isActive: true,
      projectIds: [3, 4],
    };

    const givenValidRequest = () => {
      prisma.user.findFirst.mockResolvedValue(null); // email is free
      prisma.project.count.mockResolvedValue(2);
      prisma.user.create.mockImplementation(async ({ data }) => buildUser({ id: 11, name: data.name, email: data.email }));
    };

    const createdData = () => prisma.user.create.mock.calls[0][0].data;

    it("refuses an email already used by another active user (case-insensitive) and writes nothing", async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 2 });

      await expectRejection(userService.createUser(actor, input), 409, "EMAIL_TAKEN");

      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { email: { equals: input.email, mode: "insensitive" }, deletedAt: null },
        select: { id: true },
      });
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it("refuses unknown or deleted projects with PROJECT_NOT_FOUND (400)", async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.project.count.mockResolvedValue(1); // only one of the two ids exists

      await expectRejection(userService.createUser(actor, input), 400, "PROJECT_NOT_FOUND");

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it("counts a duplicated project id once", async () => {
      givenValidRequest();
      prisma.project.count.mockResolvedValue(1);

      await userService.createUser(actor, { ...input, projectIds: [3, 3] });

      expect(prisma.project.count).toHaveBeenCalledWith({ where: { id: { in: [3] }, deletedAt: null } });
    });

    it("always creates a regular user with the default permissions and his projects", async () => {
      givenValidRequest();

      await userService.createUser(actor, input);

      expect(createdData()).toMatchObject({
        role: "user",
        isActive: true,
        projects: { create: [{ projectId: 3 }, { projectId: 4 }] },
        permissions: { create: DEFAULT_PERMISSIONS.map((permissionCode) => ({ permissionCode })) },
      });
    });

    it("stores the hash of the password, never the password itself", async () => {
      givenValidRequest();

      await userService.createUser(actor, input);

      expect(hashPassword).toHaveBeenCalledWith(input.password);
      expect(createdData().passwordHash).toBe("new-hash");
      expect(JSON.stringify(createdData())).not.toContain(input.password);
    });

    it.each([
      ["undefined", undefined, null],
      ["a number string", "0100", "0100"],
    ])("stores a phone of %s as %p", async (_label, phone, expected) => {
      givenValidRequest();

      await userService.createUser(actor, { ...input, phone });

      expect(createdData().phone).toBe(expected);
    });

    it("writes the activity log inside the same transaction", async () => {
      givenValidRequest();

      await userService.createUser(actor, input);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(logActivity).toHaveBeenCalledWith(
        prisma, actor, "Create user", "user", 11, "Gerges Rezk <gerges@example.com>",
      );
    });

    it("returns the serialized user without the password hash", async () => {
      givenValidRequest();

      const user = await userService.createUser(actor, input);

      expect(user).toMatchObject({ id: 11, email: "gerges@example.com" });
      expect(user).not.toHaveProperty("passwordHash");
    });

    it("turns a unique-index violation (two admin clicks racing) into EMAIL_TAKEN", async () => {
      givenValidRequest();
      prisma.user.create.mockRejectedValue(uniqueViolation);

      await expectRejection(userService.createUser(actor, input), 409, "EMAIL_TAKEN");
    });

    it("lets unexpected database errors through unchanged", async () => {
      givenValidRequest();
      const failure = new Error("connection lost");
      prisma.user.create.mockRejectedValue(failure);

      await expect(userService.createUser(actor, input)).rejects.toBe(failure);
    });
  });

  describe("updateUser", () => {
    const target = buildUser({ id: 5, name: "Gerges Rezk", email: "gerges@example.com" });
    const updatedFields = () => prisma.user.update.mock.calls[0][0].data;

    it("answers 404 when the user does not exist", async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expectRejection(userService.updateUser(actor, 5, { name: "New" }), 404);
    });

    it("refuses to deactivate the admin account", async () => {
      givenTarget(buildAdmin({ id: 5 }));

      await expectRejection(userService.updateUser(actor, 5, { isActive: false }), 400);

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it("lets the admin account change other fields", async () => {
      givenTarget(buildAdmin({ id: 5 }));

      await userService.updateUser(actor, 5, { name: "Boss" });

      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { name: "Boss" } });
    });

    it("refuses an email used by another active user, excluding the user being edited", async () => {
      givenTarget(target);
      prisma.user.findFirst.mockResolvedValueOnce({ id: 8 });

      await expectRejection(userService.updateUser(actor, 5, { email: "taken@example.com" }), 409, "EMAIL_TAKEN");

      expect(prisma.user.findFirst).toHaveBeenLastCalledWith({
        where: { email: { equals: "taken@example.com", mode: "insensitive" }, deletedAt: null, id: { not: 5 } },
        select: { id: true },
      });
      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it("skips the email check when the email is the same apart from letter case", async () => {
      givenTarget(target);

      await userService.updateUser(actor, 5, { email: "gerges@example.com" });

      expect(prisma.user.findFirst).toHaveBeenCalledTimes(1); // only the lookup of the target
    });

    it("turns a unique-index violation on update into EMAIL_TAKEN", async () => {
      givenTarget(target);
      prisma.user.findFirst.mockResolvedValueOnce(null);
      prisma.user.update.mockRejectedValue(uniqueViolation);

      await expectRejection(userService.updateUser(actor, 5, { email: "new@example.com" }), 409, "EMAIL_TAKEN");
    });

    describe("when a new password is given", () => {
      it("stores its hash, clears the lock and ends every open session", async () => {
        givenTarget(target);

        await userService.updateUser(actor, 5, { password: "Newpass1!" });

        expect(hashPassword).toHaveBeenCalledWith("Newpass1!");
        expect(updatedFields()).toEqual({ passwordHash: "new-hash", failedAttempts: 0, lockedAt: null });
        expect(revokeAllForUser).toHaveBeenCalledWith(prisma, 5);
      });

      it("never writes the plain password to the database", async () => {
        givenTarget(target);

        await userService.updateUser(actor, 5, { password: "Newpass1!" });

        expect(updatedFields()).not.toHaveProperty("password");
      });
    });

    it("ends every open session when the user is deactivated", async () => {
      givenTarget(target);

      await userService.updateUser(actor, 5, { isActive: false });

      expect(revokeAllForUser).toHaveBeenCalledWith(prisma, 5);
    });

    it.each([
      ["a name change", { name: "New name" }],
      ["a reactivation", { isActive: true }],
    ])("keeps the sessions open for %s", async (_label, changes) => {
      givenTarget(target);

      await userService.updateUser(actor, 5, changes);

      expect(revokeAllForUser).not.toHaveBeenCalled();
    });

    it("logs which fields were edited", async () => {
      givenTarget(target);

      await userService.updateUser(actor, 5, { name: "New", phone: "0100" });

      expect(logActivity).toHaveBeenCalledWith(prisma, actor, "Edit user", "user", 5, "Gerges Rezk: name, phone");
    });

    it("returns the reloaded, serialized user", async () => {
      givenTarget(target);

      await expect(userService.updateUser(actor, 5, { name: "New" })).resolves.toMatchObject({ id: 5 });
    });
  });

  describe("deleteUser", () => {
    it("answers 404 when the user does not exist", async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expectRejection(userService.deleteUser(actor, 5), 404);
    });

    it("refuses to delete the admin account", async () => {
      givenTarget(buildAdmin({ id: 5 }));

      await expectRejection(userService.deleteUser(actor, 5), 400);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("removes access and sessions, then soft-deletes and deactivates the user", async () => {
      givenTarget(buildUser({ id: 5 }));

      await userService.deleteUser(actor, 5);

      expect(prisma.userPermission.deleteMany).toHaveBeenCalledWith({ where: { userId: 5 } });
      expect(prisma.projectUser.deleteMany).toHaveBeenCalledWith({ where: { userId: 5 } });
      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 5 } });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { deletedAt: expect.any(Date), isActive: false },
      });
    });

    it("keeps the row (soft delete) so old reports still show who did what", async () => {
      givenTarget(buildUser({ id: 5 }));

      await userService.deleteUser(actor, 5);

      expect(prisma.user).not.toHaveProperty("delete");
    });

    it("logs the deletion and returns nothing", async () => {
      givenTarget(buildUser({ id: 5, name: "Gerges Rezk", email: "gerges@example.com" }));

      await expect(userService.deleteUser(actor, 5)).resolves.toBeUndefined();

      expect(logActivity).toHaveBeenCalledWith(prisma, actor, "Delete user", "user", 5, "Gerges Rezk <gerges@example.com>");
    });
  });

  describe("unlockUser", () => {
    it("answers 404 when the user does not exist", async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expectRejection(userService.unlockUser(actor, 5), 404);
    });

    it("clears the lock and the failed attempts, and logs it", async () => {
      givenTarget(buildUser({ id: 5, name: "Gerges Rezk", failedAttempts: 5, lockedAt: new Date() }));

      await userService.unlockUser(actor, 5);

      expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { failedAttempts: 0, lockedAt: null } });
      expect(logActivity).toHaveBeenCalledWith(prisma, actor, "Unlock user", "user", 5, "Gerges Rezk");
    });
  });

  describe("assignProjects", () => {
    it("refuses to change the projects of the admin (he has all of them)", async () => {
      givenTarget(buildAdmin({ id: 5 }));

      await expectRejection(userService.assignProjects(actor, 5, [1]), 400);

      expect(prisma.projectUser.deleteMany).not.toHaveBeenCalled();
    });

    it("refuses unknown or deleted projects with PROJECT_NOT_FOUND (400)", async () => {
      givenTarget(buildUser({ id: 5 }));
      prisma.project.count.mockResolvedValue(1);

      await expectRejection(userService.assignProjects(actor, 5, [1, 2]), 400, "PROJECT_NOT_FOUND");

      expect(prisma.projectUser.deleteMany).not.toHaveBeenCalled();
    });

    it("replaces the user's projects with the requested ones, without duplicates", async () => {
      givenTarget(buildUser({ id: 5 }));
      prisma.project.count.mockResolvedValue(2);

      await userService.assignProjects(actor, 5, [1, 2, 2]);

      expect(prisma.projectUser.deleteMany).toHaveBeenCalledWith({ where: { userId: 5 } });
      expect(prisma.projectUser.createMany).toHaveBeenCalledWith({
        data: [{ userId: 5, projectId: 1 }, { userId: 5, projectId: 2 }],
      });
    });

    it("removes every assignment for an empty list without calling createMany", async () => {
      givenTarget(buildUser({ id: 5 }));
      prisma.project.count.mockResolvedValue(0);

      await userService.assignProjects(actor, 5, []);

      expect(prisma.projectUser.deleteMany).toHaveBeenCalled();
      expect(prisma.projectUser.createMany).not.toHaveBeenCalled();
    });

    it("logs how many projects were assigned", async () => {
      givenTarget(buildUser({ id: 5, name: "Gerges Rezk" }));
      prisma.project.count.mockResolvedValue(2);

      await userService.assignProjects(actor, 5, [1, 2]);

      expect(logActivity).toHaveBeenCalledWith(prisma, actor, "Assign projects", "user", 5, "Gerges Rezk: 2 project(s)");
    });
  });

  describe("assignPermissions", () => {
    it("refuses to change the permissions of the admin (he has all of them)", async () => {
      givenTarget(buildAdmin({ id: 5 }));

      await expectRejection(userService.assignPermissions(actor, 5, ["page.audit"]), 400);

      expect(prisma.userPermission.deleteMany).not.toHaveBeenCalled();
    });

    it("lets the permission service errors through and changes nothing", async () => {
      givenTarget(buildUser({ id: 5 }));
      resolveExistingPermissionCodes.mockRejectedValue(
        Object.assign(new Error("nope"), { status: 400, errorCode: "PERMISSION_NOT_FOUND" }),
      );

      await expectRejection(userService.assignPermissions(actor, 5, ["page.fake"]), 400, "PERMISSION_NOT_FOUND");

      expect(prisma.userPermission.deleteMany).not.toHaveBeenCalled();
    });

    it("replaces the user's permissions with the requested ones", async () => {
      givenTarget(buildUser({ id: 5, name: "Gerges Rezk" }));

      await userService.assignPermissions(actor, 5, ["page.audit", "action.close_ca"]);

      expect(prisma.userPermission.deleteMany).toHaveBeenCalledWith({ where: { userId: 5 } });
      expect(prisma.userPermission.createMany).toHaveBeenCalledWith({
        data: [
          { userId: 5, permissionCode: "page.audit" },
          { userId: 5, permissionCode: "action.close_ca" },
        ],
      });
      expect(logActivity).toHaveBeenCalledWith(
        prisma, actor, "Update access", "user", 5, "Gerges Rezk: page.audit, action.close_ca",
      );
    });

    it("removes every permission for an empty list and logs 'none'", async () => {
      givenTarget(buildUser({ id: 5, name: "Gerges Rezk" }));

      await userService.assignPermissions(actor, 5, []);

      expect(prisma.userPermission.createMany).not.toHaveBeenCalled();
      expect(logActivity).toHaveBeenCalledWith(prisma, actor, "Update access", "user", 5, "Gerges Rezk: none");
    });
  });
});
