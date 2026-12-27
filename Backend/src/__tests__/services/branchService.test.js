jest.mock("../../config/database", () => ({
  prisma: {
    project: {
      findFirst: jest.fn(),
    },
    government: {
      findUnique: jest.fn(),
    },
    district: {
      findFirst: jest.fn(),
    },
    service: {
      findMany: jest.fn(),
    },
    branch: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock("../../services/activityLogService", () => ({
  logActivity: jest.fn(),
}));

const { prisma } = require("../../config/database");
const { logActivity } = require("../../services/activityLogService");
const branchService = require("../../services/branchService");

const admin = { id: 99, name: "Admin", role: "admin" };
const auditor = { id: 7, name: "Auditor", role: "user" };

const makeBranch = (overrides = {}) => ({
  id: 12,
  site_name: "Main Branch",
  address: "12 Example Street",
  project_id: 5,
  government_id: 2,
  district_id: 8,
  government: { id: 2, name: "Cairo" },
  district: { id: 8, name: "Nasr City", government_id: 2 },
  branchServices: [
    {
      service: {
        id: 3,
        code: "housekeeping",
        name_en: "Housekeeping",
        name_ar: "النظافة",
      },
    },
  ],
  ...overrides,
});

describe("branchService", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((callback) => callback(prisma));
  });

  describe("listBranches", () => {
    it("returns branches in a project the user can access", async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 5 });
      prisma.branch.findMany.mockResolvedValue([makeBranch()]);

      const result = await branchService.listBranches(auditor, 5);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: {
          id: 5,
          deleted_at: null,
          users: { some: { user_id: 7 } },
        },
        select: { id: true },
      });

      expect(prisma.branch.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            project_id: 5,
            project: {
              deleted_at: null,
              users: { some: { user_id: 7 } },
            },
          },
        }),
      );

      expect(result).toEqual([
        expect.objectContaining({
          id: 12,
          site_name: "Main Branch",
          project_id: 5,
          services: [
            expect.objectContaining({
              id: 3,
              code: "housekeeping",
            }),
          ],
        }),
      ]);
    });

    it("hides a project the user is not assigned to", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(branchService.listBranches(auditor, 5)).rejects.toMatchObject({
        status: 404,
        errorCode: "PROJECT_NOT_FOUND",
      });

      expect(prisma.branch.findMany).not.toHaveBeenCalled();
    });

    it("lets an admin list all branches when no project id is supplied", async () => {
      prisma.branch.findMany.mockResolvedValue([makeBranch()]);

      const result = await branchService.listBranches(admin);

      expect(prisma.project.findFirst).not.toHaveBeenCalled();
      expect(prisma.branch.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            project: { deleted_at: null },
          },
        }),
      );
      expect(result).toHaveLength(1);
    });
  });

  describe("getBranch", () => {
    it("returns a branch inside the user's project scope", async () => {
      prisma.branch.findFirst.mockResolvedValue(makeBranch());

      const result = await branchService.getBranch(auditor, 12);

      expect(prisma.branch.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 12,
            project: {
              deleted_at: null,
              users: { some: { user_id: 7 } },
            },
          },
        }),
      );
      expect(result.site_name).toBe("Main Branch");
    });

    it("returns 404 when the branch is missing or outside project scope", async () => {
      prisma.branch.findFirst.mockResolvedValue(null);

      await expect(branchService.getBranch(auditor, 12)).rejects.toMatchObject({
        status: 404,
        errorCode: "BRANCH_NOT_FOUND",
      });
    });
  });

  describe("createBranch", () => {
    const input = {
      siteName: "New Branch",
      address: "1 Sample Road",
      governmentId: 2,
      districtId: 8,
      serviceIds: [3, 4],
    };

    it("creates a branch, connects selected services, and logs the action", async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 5 });
      prisma.government.findUnique.mockResolvedValue({ id: 2 });
      prisma.district.findFirst.mockResolvedValue({ id: 8 });
      prisma.service.findMany.mockResolvedValue([{ id: 3 }, { id: 4 }]);
      prisma.branch.create.mockResolvedValue(
        makeBranch({
          site_name: "New Branch",
          address: "1 Sample Road",
          branchServices: [],
        }),
      );

      const result = await branchService.createBranch(admin, 5, input);

      expect(prisma.branch.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            site_name: "New Branch",
            address: "1 Sample Road",
            project_id: 5,
            government_id: 2,
            district_id: 8,
            branchServices: {
              create: [
                { service: { connect: { id: 3 } } },
                { service: { connect: { id: 4 } } },
              ],
            },
          }),
        }),
      );

      expect(logActivity).toHaveBeenCalledWith(
        prisma,
        admin,
        "Create branch",
        "branch",
        12,
        "New Branch (project 5)",
      );
      expect(result.site_name).toBe("New Branch");
    });

    it("rejects branch creation for a non-admin", async () => {
      await expect(
        branchService.createBranch(auditor, 5, input),
      ).rejects.toMatchObject({
        status: 403,
        errorCode: "FORBIDDEN",
      });

      expect(prisma.project.findFirst).not.toHaveBeenCalled();
    });

    it("returns 404 when the target project does not exist or is deleted", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(
        branchService.createBranch(admin, 5, input),
      ).rejects.toMatchObject({
        status: 404,
        errorCode: "PROJECT_NOT_FOUND",
      });
    });

    it("rejects a district that does not belong to the selected government", async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 5 });
      prisma.government.findUnique.mockResolvedValue({ id: 2 });
      prisma.district.findFirst.mockResolvedValue(null);

      await expect(
        branchService.createBranch(admin, 5, input),
      ).rejects.toMatchObject({
        status: 400,
        errorCode: "DISTRICT_NOT_FOUND",
      });

      expect(prisma.branch.create).not.toHaveBeenCalled();
    });

    it("rejects unknown service ids", async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 5 });
      prisma.government.findUnique.mockResolvedValue({ id: 2 });
      prisma.district.findFirst.mockResolvedValue({ id: 8 });
      prisma.service.findMany.mockResolvedValue([{ id: 3 }]);

      await expect(
        branchService.createBranch(admin, 5, input),
      ).rejects.toMatchObject({
        status: 400,
        errorCode: "SERVICE_NOT_FOUND",
      });

      expect(prisma.branch.create).not.toHaveBeenCalled();
    });
  });

  describe("updateBranch", () => {
    it("updates supplied fields and replaces service links", async () => {
      prisma.branch.findFirst.mockResolvedValue(makeBranch());
      prisma.service.findMany.mockResolvedValue([{ id: 4 }]);
      prisma.branch.update.mockResolvedValue(
        makeBranch({
          site_name: "Renamed Branch",
          branchServices: [],
        }),
      );

      const result = await branchService.updateBranch(admin, 12, {
        siteName: "Renamed Branch",
        serviceIds: [4],
      });

      expect(prisma.branch.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 12 },
          data: {
            site_name: "Renamed Branch",
            branchServices: {
              deleteMany: {},
              create: [{ service: { connect: { id: 4 } } }],
            },
          },
        }),
      );

      expect(logActivity).toHaveBeenCalledWith(
        prisma,
        admin,
        "Edit branch",
        "branch",
        12,
        "siteName, serviceIds",
      );
      expect(result.site_name).toBe("Renamed Branch");
    });

    it("returns 404 when the branch does not exist", async () => {
      prisma.branch.findFirst.mockResolvedValue(null);

      await expect(
        branchService.updateBranch(admin, 12, { siteName: "Renamed" }),
      ).rejects.toMatchObject({
        status: 404,
        errorCode: "BRANCH_NOT_FOUND",
      });

      expect(prisma.branch.update).not.toHaveBeenCalled();
    });

    it("rejects updates from non-admin users", async () => {
      await expect(
        branchService.updateBranch(auditor, 12, { siteName: "Renamed" }),
      ).rejects.toMatchObject({
        status: 403,
        errorCode: "FORBIDDEN",
      });
    });
  });

  describe("deleteBranch", () => {
    it("refuses to delete a branch that has audits", async () => {
      prisma.branch.findFirst.mockResolvedValue({
        ...makeBranch(),
        _count: { audits: 2 },
      });

      await expect(branchService.deleteBranch(admin, 12)).rejects.toMatchObject({
        status: 409,
        errorCode: "BRANCH_HAS_AUDITS",
      });

      expect(prisma.branch.delete).not.toHaveBeenCalled();
    });

    it("deletes an unaudited branch and logs the action", async () => {
      prisma.branch.findFirst.mockResolvedValue({
        ...makeBranch(),
        _count: { audits: 0 },
      });

      await branchService.deleteBranch(admin, 12);

      expect(prisma.branch.delete).toHaveBeenCalledWith({
        where: { id: 12 },
      });
      expect(logActivity).toHaveBeenCalledWith(
        prisma,
        admin,
        "Delete branch",
        "branch",
        12,
        "Main Branch",
      );
    });
  });
});