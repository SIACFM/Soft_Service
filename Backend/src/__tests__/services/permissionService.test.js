jest.mock("../../config/database", () => ({
  prisma: {
    permission: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    user: {
      findMany: jest.fn(),
    },
    userPermission: {
      findUnique: jest.fn(),
    },
  },
}));

const { prisma } = require("../../config/database");
const permissionService = require("../../services/permissionService");

const catalogue = [
  { code: "page.audit", kind: "page", label: "Audit" },
  {
    code: "action.submit_audit",
    kind: "action",
    label: "Submit audit",
  },
];

const catalogueQuery = {
  orderBy: [{ kind: "desc" }, { code: "asc" }],
  select: { code: true, kind: true, label: true },
};

describe("permissionService", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe("listPermissions", () => {
    it("returns the permission catalogue in the requested order", async () => {
      prisma.permission.findMany.mockResolvedValue(catalogue);

      await expect(permissionService.listPermissions()).resolves.toEqual(
        catalogue,
      );

      expect(prisma.permission.findMany).toHaveBeenCalledWith(
        catalogueQuery,
      );
    });
  });

  describe("resolveExistingPermissionCodes", () => {
    it("returns existing permission codes without duplicates", async () => {
      prisma.permission.count.mockResolvedValue(2);

      await expect(
        permissionService.resolveExistingPermissionCodes([
          "page.audit",
          "action.submit_audit",
          "page.audit",
        ]),
      ).resolves.toEqual(["page.audit", "action.submit_audit"]);

      expect(prisma.permission.count).toHaveBeenCalledWith({
        where: {
          code: {
            in: ["page.audit", "action.submit_audit"],
          },
        },
      });
    });

    it("does not query the database for an empty array", async () => {
      await expect(
        permissionService.resolveExistingPermissionCodes([]),
      ).resolves.toEqual([]);

      expect(prisma.permission.count).not.toHaveBeenCalled();
    });

    it.each([0, 1])(
      "rejects when only %i of two requested permission codes exist",
      async (existingCount) => {
        prisma.permission.count.mockResolvedValue(existingCount);

        await expect(
          permissionService.resolveExistingPermissionCodes([
            "page.audit",
            "action.submit_audit",
          ]),
        ).rejects.toMatchObject({
          status: 400,
          errorCode: "PERMISSION_NOT_FOUND",
        });
      },
    );
  });

  describe("getPermissionMatrix", () => {
    it("returns the catalogue and each active user's granted codes", async () => {
      const users = [
        {
          id: 1,
          name: "Amr",
          permissions: [{ permission_code: "page.audit" }],
        },
        {
          id: 2,
          name: "Sara",
          permissions: [],
        },
      ];

      prisma.permission.findMany.mockResolvedValue(catalogue);
      prisma.user.findMany.mockResolvedValue(users);

      await expect(
        permissionService.getPermissionMatrix(),
      ).resolves.toEqual({
        permissions: catalogue,
        users: [
          { id: 1, name: "Amr", granted: ["page.audit"] },
          { id: 2, name: "Sara", granted: [] },
        ],
      });
    });

    it("queries active users and selects their permission codes", async () => {
      prisma.permission.findMany.mockResolvedValue([]);
      prisma.user.findMany.mockResolvedValue([]);

      await permissionService.getPermissionMatrix();

      expect(prisma.permission.findMany).toHaveBeenCalledWith(
        catalogueQuery,
      );
      expect(prisma.user.findMany).toHaveBeenCalledWith({
        where: { deleted_at: null },
        select: {
          id: true,
          name: true,
          permissions: {
            select: { permission_code: true },
          },
        },
        orderBy: { name: "asc" },
      });
    });

    it("propagates database errors", async () => {
      prisma.permission.findMany.mockResolvedValue([]);
      prisma.user.findMany.mockRejectedValue(new Error("Database unavailable"));

      await expect(
        permissionService.getPermissionMatrix(),
      ).rejects.toThrow("Database unavailable");
    });
  });

  describe("userHasPermission", () => {
    it("returns true when the permission grant exists", async () => {
      prisma.userPermission.findUnique.mockResolvedValue({ user_id: 7 });

      await expect(
        permissionService.userHasPermission(7, "page.audit"),
      ).resolves.toBe(true);

      expect(prisma.userPermission.findUnique).toHaveBeenCalledWith({
        where: {
          user_id_permission_code: {
            user_id: 7,
            permission_code: "page.audit",
          },
        },
        select: { user_id: true },
      });
    });

    it("returns false when the permission grant does not exist", async () => {
      prisma.userPermission.findUnique.mockResolvedValue(null);

      await expect(
        permissionService.userHasPermission(7, "page.audit"),
      ).resolves.toBe(false);
    });
  });
});