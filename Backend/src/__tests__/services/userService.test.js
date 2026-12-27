jest.mock("../../config/database", () => ({
  prisma: {
    user: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    project: {
      count: jest.fn(),
    },
    user_Project: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    userPermission: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    refreshToken: {
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock("../../utils/passwordUtils", () => ({
  hashPassword: jest.fn(),
}));

jest.mock("../../services/activityLogService", () => ({
  logActivity: jest.fn(),
}));

jest.mock("../../services/tokenService", () => ({
  revokeAllForUser: jest.fn(),
}));

jest.mock("../../services/permissionService", () => ({
  resolveExistingPermissionCodes: jest.fn(),
}));

const { prisma } = require("../../config/database");
const { hashPassword } = require("../../utils/passwordUtils");
const { logActivity } = require("../../services/activityLogService");
const { revokeAllForUser } = require("../../services/tokenService");
const {
  resolveExistingPermissionCodes,
} = require("../../services/permissionService");
const userService = require("../../services/userService");

const actor = { id: 99, name: "Admin", role: "admin" };

const makeUser = (overrides = {}) => ({
  id: 5,
  name: "Sam Auditor",
  email: "sam@example.com",
  phone: "012345678901",
  password_hash: "stored-hash",
  role: "user",
  isActive: true,
  failed_attempts: 0,
  locked_at: null,
  deleted_at: null,
  created_at: new Date("2026-01-01T00:00:00.000Z"),
  projects: [],
  permissions: [],
  ...overrides,
});

const expectHttpError = (promise, status, errorCode) =>
  expect(promise).rejects.toMatchObject({
    status,
    ...(errorCode && { errorCode }),
  });

describe("userService", () => {
  beforeEach(() => {
    jest.resetAllMocks();

    prisma.$transaction.mockImplementation((callback) => callback(prisma));
    hashPassword.mockResolvedValue("hashed-password");
    resolveExistingPermissionCodes.mockImplementation(async (codes) => [
      ...new Set(codes),
    ]);
  });

  function givenExistingUser(user = makeUser()) {
    prisma.user.findFirst.mockResolvedValueOnce(user);
    prisma.user.findUnique.mockResolvedValue(user);
  }

  describe("listUsers", () => {
    it("loads active users and returns serialized user data", async () => {
      prisma.user.findMany.mockResolvedValue([
        makeUser({ id: 1 }),
        makeUser({ id: 2, email: "second@example.com" }),
      ]);

      const result = await userService.listUsers();

      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { deleted_at: null },
        include: expect.any(Object),
        orderBy: { created_at: "asc" },
      });
      expect(result.map(({ id }) => id)).toEqual([1, 2]);
      expect(result[0]).not.toHaveProperty("password_hash");
    });
  });

  describe("getUserById", () => {
    it("returns 404 for a missing or deleted user", async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expectHttpError(userService.getUserById(5), 404);

      expect(prisma.user.findFirst).toHaveBeenCalledWith({
        where: { id: 5, deleted_at: null },
      });
    });

    it("loads and serializes the matching user", async () => {
      const user = makeUser();
      prisma.user.findFirst.mockResolvedValue(user);
      prisma.user.findUnique.mockResolvedValue(user);

      await expect(userService.getUserById(5)).resolves.toMatchObject({
        id: 5,
        email: "sam@example.com",
      });

      expect(prisma.user.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 5 },
          include: expect.any(Object),
        }),
      );
    });
  });

  describe("createUser", () => {
    const input = {
      name: "Sam Auditor",
      email: "sam@example.com",
      phone: "012345678901",
      password: "StrongPass1!",
      isActive: true,
      projectIds: [2, 4],
      permissions: ["page.audit", "action.submit_audit"],
    };

    function givenValidCreation() {
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.project.count.mockResolvedValue(2);
      prisma.user.create.mockResolvedValue({
        id: 11,
        name: input.name,
        email: input.email,
      });
      prisma.user.findUnique.mockResolvedValue(
        makeUser({
          id: 11,
          name: input.name,
          email: input.email,
          projects: [
            { project: { id: 2, name: "Project A", deleted_at: null } },
            { project: { id: 4, name: "Project B", deleted_at: null } },
          ],
          permissions: [
            { permission_code: "page.audit" },
            { permission_code: "action.submit_audit" },
          ],
        }),
      );
    }

    it("creates the user with exactly the projects and permissions selected by the admin", async () => {
      givenValidCreation();

      const result = await userService.createUser(actor, input);

      expect(resolveExistingPermissionCodes).toHaveBeenCalledWith(
        input.permissions,
      );

      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            name: input.name,
            email: input.email,
            phone: input.phone,
            password_hash: "hashed-password",
            role: "user",
            isActive: true,
            projects: {
              create: [
                { project: { connect: { id: 2 } } },
                { project: { connect: { id: 4 } } },
              ],
            },
            permissions: {
              create: [
                { permission: { connect: { code: "page.audit" } } },
                {
                  permission: {
                    connect: { code: "action.submit_audit" },
                  },
                },
              ],
            },
          }),
        }),
      );

      expect(result.projects).toEqual([
        { id: 2, name: "Project A" },
        { id: 4, name: "Project B" },
      ]);
      expect(result.permissions).toEqual([
        "action.submit_audit",
        "page.audit",
      ]);
    });

    it("allows the admin to explicitly assign no projects and no permissions", async () => {
      const noAccessInput = {
        ...input,
        projectIds: [],
        permissions: [],
      };

      prisma.user.findFirst.mockResolvedValue(null);
      prisma.project.count.mockResolvedValue(0);
      prisma.user.create.mockResolvedValue({
        id: 11,
        name: input.name,
        email: input.email,
      });
      prisma.user.findUnique.mockResolvedValue(
        makeUser({ id: 11, projects: [], permissions: [] }),
      );

      await userService.createUser(actor, noAccessInput);

      expect(resolveExistingPermissionCodes).toHaveBeenCalledWith([]);
      expect(prisma.project.count).toHaveBeenCalledWith({
        where: { id: { in: [] }, deleted_at: null },
      });
      expect(prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            projects: { create: [] },
            permissions: { create: [] },
          }),
        }),
      );
    });

    it("rejects an email already used by an active user", async () => {
      prisma.user.findFirst.mockResolvedValue({ id: 22 });

      await expectHttpError(
        userService.createUser(actor, input),
        409,
        "EMAIL_TAKEN",
      );

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it("rejects a project selection containing missing or deleted projects", async () => {
      prisma.user.findFirst.mockResolvedValue(null);
      prisma.project.count.mockResolvedValue(1);

      await expectHttpError(
        userService.createUser(actor, input),
        400,
        "PROJECT_NOT_FOUND",
      );

      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it("hashes the password and does not write the plain password", async () => {
      givenValidCreation();

      await userService.createUser(actor, input);

      expect(hashPassword).toHaveBeenCalledWith(input.password);
      const { data } = prisma.user.create.mock.calls[0][0];
      expect(data.password_hash).toBe("hashed-password");
      expect(JSON.stringify(data)).not.toContain(input.password);
    });

    it("writes the activity log within the transaction", async () => {
      givenValidCreation();

      await userService.createUser(actor, input);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(logActivity).toHaveBeenCalledWith(
        prisma,
        actor,
        "Create user",
        "user",
        11,
        "Sam Auditor <sam@example.com>",
      );
    });
  });

  describe("updateUser", () => {
    it("returns 404 if the target user is missing", async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expectHttpError(
        userService.updateUser(actor, 5, { name: "New Name" }),
        404,
      );

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it("refuses to deactivate the admin account", async () => {
      givenExistingUser(makeUser({ id: 99, role: "admin" }));

      await expectHttpError(
        userService.updateUser(actor, 99, { isActive: false }),
        400,
      );

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it("rejects an email used by another active user", async () => {
      prisma.user.findFirst
        .mockResolvedValueOnce(makeUser())
        .mockResolvedValueOnce({ id: 8 });

      await expectHttpError(
        userService.updateUser(actor, 5, { email: "taken@example.com" }),
        409,
        "EMAIL_TAKEN",
      );

      expect(prisma.user.update).not.toHaveBeenCalled();
    });

    it("hashes a changed password, clears lock fields, and revokes refresh tokens", async () => {
      givenExistingUser();

      await userService.updateUser(actor, 5, {
        password: "NewStrongPass1!",
      });

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: {
          password_hash: "hashed-password",
          failed_attempts: 0,
          locked_at: null,
        },
      });
      expect(revokeAllForUser).toHaveBeenCalledWith(prisma, 5);
    });

    it("revokes refresh tokens when the user is deactivated", async () => {
      givenExistingUser();

      await userService.updateUser(actor, 5, { isActive: false });

      expect(revokeAllForUser).toHaveBeenCalledWith(prisma, 5);
    });

    it("does not revoke refresh tokens for a regular profile edit", async () => {
      givenExistingUser();

      await userService.updateUser(actor, 5, { name: "Updated Name" });

      expect(revokeAllForUser).not.toHaveBeenCalled();
    });
  });

  describe("deleteUser", () => {
    it("returns 404 if the target user is missing", async () => {
      prisma.user.findFirst.mockResolvedValue(null);

      await expectHttpError(userService.deleteUser(actor, 5), 404);
    });

    it("refuses to delete the admin account", async () => {
      prisma.user.findFirst.mockResolvedValue(
        makeUser({ id: 99, role: "admin" }),
      );

      await expectHttpError(userService.deleteUser(actor, 99), 400);

      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("clears access/session rows and soft-deletes the user", async () => {
      prisma.user.findFirst.mockResolvedValue(makeUser());

      await userService.deleteUser(actor, 5);

      expect(prisma.userPermission.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 5 },
      });
      expect(prisma.user_Project.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 5 },
      });
      expect(prisma.refreshToken.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 5 },
      });
      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: {
          deleted_at: expect.any(Date),
          isActive: false,
        },
      });
    });
  });

  describe("unlockUser", () => {
    it("clears failed attempts and the lock timestamp", async () => {
      givenExistingUser(makeUser({ failed_attempts: 5, locked_at: new Date() }));

      await userService.unlockUser(actor, 5);

      expect(prisma.user.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { failed_attempts: 0, locked_at: null },
      });
      expect(logActivity).toHaveBeenCalledWith(
        prisma,
        actor,
        "Unlock user",
        "user",
        5,
        "Sam Auditor",
      );
    });
  });

  describe("assignProjects", () => {
    it("replaces project assignments for a non-admin user", async () => {
      givenExistingUser();
      prisma.project.count.mockResolvedValue(2);

      await userService.assignProjects(actor, 5, [2, 4]);

      expect(prisma.user_Project.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 5 },
      });
      expect(prisma.user_Project.createMany).toHaveBeenCalledWith({
        data: [
          { user_id: 5, project_id: 2 },
          { user_id: 5, project_id: 4 },
        ],
      });
    });

    it("removes all assignments when given an empty array", async () => {
      givenExistingUser();
      prisma.project.count.mockResolvedValue(0);

      await userService.assignProjects(actor, 5, []);

      expect(prisma.user_Project.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 5 },
      });
      expect(prisma.user_Project.createMany).not.toHaveBeenCalled();
    });

    it("refuses to change the admin's project access", async () => {
      prisma.user.findFirst.mockResolvedValue(
        makeUser({ id: 99, role: "admin" }),
      );

      await expectHttpError(
        userService.assignProjects(actor, 99, [2]),
        400,
      );

      expect(prisma.user_Project.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe("assignPermissions", () => {
    it("replaces permissions with the explicitly requested permission codes", async () => {
      givenExistingUser();
      resolveExistingPermissionCodes.mockResolvedValue([
        "page.audit",
        "action.submit_audit",
      ]);

      await userService.assignPermissions(actor, 5, [
        "page.audit",
        "action.submit_audit",
      ]);

      expect(resolveExistingPermissionCodes).toHaveBeenCalledWith([
        "page.audit",
        "action.submit_audit",
      ]);
      expect(prisma.userPermission.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 5 },
      });
      expect(prisma.userPermission.createMany).toHaveBeenCalledWith({
        data: [
          { user_id: 5, permission_code: "page.audit" },
          { user_id: 5, permission_code: "action.submit_audit" },
        ],
      });
    });

    it("removes all permissions when given an empty array", async () => {
      givenExistingUser();
      resolveExistingPermissionCodes.mockResolvedValue([]);

      await userService.assignPermissions(actor, 5, []);

      expect(prisma.userPermission.deleteMany).toHaveBeenCalledWith({
        where: { user_id: 5 },
      });
      expect(prisma.userPermission.createMany).not.toHaveBeenCalled();
    });

    it("refuses to change the admin's permissions", async () => {
      prisma.user.findFirst.mockResolvedValue(
        makeUser({ id: 99, role: "admin" }),
      );

      await expectHttpError(
        userService.assignPermissions(actor, 99, ["page.audit"]),
        400,
      );

      expect(prisma.userPermission.deleteMany).not.toHaveBeenCalled();
    });
  });
});