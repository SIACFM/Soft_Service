jest.mock("../../config/database", () => ({
  prisma: {
    project: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    type: {
      findFirst: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock("../../services/activityLogService", () => ({
  logActivity: jest.fn(),
}));

const { prisma } = require("../../config/database");
const { logActivity } = require("../../services/activityLogService");
const projectService = require("../../services/projectService");

const admin = { id: 99, name: "Admin", role: "admin" };
const user = { id: 7, name: "Auditor", role: "user" };

const makeProject = (overrides = {}) => ({
  id: 5,
  name: "Tower",
  type: { id: 9, name: "CommercialOffice" },
  target_score: "90.00",
  created_at: new Date("2026-01-01T00:00:00.000Z"),
  deleted_at: null,
  ...overrides,
});

describe("projectService", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((callback) => callback(prisma));
  });

  describe("listProjects", () => {
    it("lists projects for an admin and includes audit/CA counts", async () => {
      prisma.project.findMany.mockResolvedValue([
        makeProject({
          _count: { audits: 4, cas: 2 },
        }),
      ]);

      await expect(projectService.listProjects(admin)).resolves.toEqual([
        expect.objectContaining({
          id: 5,
          name: "Tower",
          type: "CommercialOffice",
          targetScore: 90,
          counts: { audits: 4, cas: 2 },
        }),
      ]);

      expect(prisma.project.findMany).toHaveBeenCalledWith({
        where: { deleted_at: null },
        include: expect.objectContaining({
          type: { select: { id: true, name: true } },
          _count: { select: { audits: true, cas: true } },
        }),
        orderBy: { name: "asc" },
      });
    });

    it("limits a regular user to assigned active projects", async () => {
      prisma.project.findMany.mockResolvedValue([makeProject()]);

      await projectService.listProjects(user);

      expect(prisma.project.findMany).toHaveBeenCalledWith({
        where: {
          deleted_at: null,
          users: { some: { user_id: 7 } },
        },
        include: {
          type: { select: { id: true, name: true } },
        },
        orderBy: { name: "asc" },
      });
    });

    it("returns an empty array when no visible projects exist", async () => {
      prisma.project.findMany.mockResolvedValue([]);

      await expect(projectService.listProjects(user)).resolves.toEqual([]);
    });
  });

  describe("getProject", () => {
    it("returns a serialized project visible to the actor", async () => {
      prisma.project.findFirst.mockResolvedValue(makeProject());

      await expect(
        projectService.getProject(user, 5),
      ).resolves.toMatchObject({
        id: 5,
        name: "Tower",
        type: "CommercialOffice",
        targetScore: 90,
      });

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: {
          id: 5,
          deleted_at: null,
          users: { some: { user_id: 7 } },
        },
        include: {
          type: { select: { id: true, name: true } },
        },
      });
    });

    it("returns 404 when the project is missing or outside the user's scope", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(
        projectService.getProject(user, 5),
      ).rejects.toMatchObject({
        status: 404,
        errorCode: "PROJECT_NOT_FOUND",
      });
    });
  });

  describe("createProject", () => {
    const input = {
      name: "New Tower",
      type: "CommercialOffice",
      targetScore: 85,
    };

    function givenNameIsFreeAndTypeExists() {
      prisma.project.findFirst.mockResolvedValue(null);
      prisma.type.findFirst.mockResolvedValue({ id: 9 });
      prisma.project.create.mockResolvedValue(
        makeProject({
          id: 12,
          name: input.name,
          target_score: "85.00",
        }),
      );
    }

    it("creates the project using its type id and target score", async () => {
      givenNameIsFreeAndTypeExists();

      await expect(
        projectService.createProject(admin, input),
      ).resolves.toMatchObject({
        id: 12,
        name: "New Tower",
        targetScore: 85,
      });

      expect(prisma.type.findFirst).toHaveBeenCalledWith({
        where: { name: "CommercialOffice" },
        select: { id: true },
      });

      expect(prisma.project.create).toHaveBeenCalledWith({
        data: {
          name: "New Tower",
          type_id: 9,
          target_score: 85,
        },
        include: expect.objectContaining({
          type: { select: { id: true, name: true } },
          _count: { select: { audits: true, cas: true } },
        }),
      });
    });

    it("rejects a project name already used by an active project", async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 8 });

      await expect(
        projectService.createProject(admin, input),
      ).rejects.toMatchObject({
        status: 409,
        errorCode: "PROJECT_NAME_TAKEN",
      });

      expect(prisma.type.findFirst).not.toHaveBeenCalled();
      expect(prisma.project.create).not.toHaveBeenCalled();
    });

    it("rejects an unknown project type", async () => {
      prisma.project.findFirst.mockResolvedValue(null);
      prisma.type.findFirst.mockResolvedValue(null);

      await expect(
        projectService.createProject(admin, input),
      ).rejects.toMatchObject({
        status: 422,
        message: "Project type not found",
      });

      expect(prisma.project.create).not.toHaveBeenCalled();
    });

    it("logs project creation in the same transaction", async () => {
      givenNameIsFreeAndTypeExists();

      await projectService.createProject(admin, input);

      expect(logActivity).toHaveBeenCalledWith(
        prisma,
        admin,
        "Create project",
        "project",
        12,
        "New Tower (target 85%)",
      );
    });

    it("maps a unique-index conflict to PROJECT_NAME_TAKEN", async () => {
      givenNameIsFreeAndTypeExists();
      prisma.project.create.mockRejectedValue({ code: "P2002" });

      await expect(
        projectService.createProject(admin, input),
      ).rejects.toMatchObject({
        status: 409,
        errorCode: "PROJECT_NAME_TAKEN",
      });
    });
  });

  describe("updateProject", () => {
    it("maps API fields to Prisma fields and reloads the updated project", async () => {
      const existingProject = makeProject();
      const updatedProject = makeProject({
        name: "New Tower",
        type: { id: 10, name: "OfficeBuilding" },
        target_score: "80.00",
      });

      prisma.project.findFirst
        .mockResolvedValueOnce(existingProject) // visible project
        .mockResolvedValueOnce(null) // new name is available
        .mockResolvedValueOnce(updatedProject); // returned reload
      prisma.type.findFirst.mockResolvedValue({ id: 10 });

      await expect(
        projectService.updateProject(admin, 5, {
          name: "New Tower",
          type: "OfficeBuilding",
          targetScore: 80,
        }),
      ).resolves.toMatchObject({
        name: "New Tower",
        type: "OfficeBuilding",
        targetScore: 80,
      });

      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: {
          name: "New Tower",
          type_id: 10,
          target_score: 80,
        },
      });
    });

    it("does not run the name/type lookups for a target-score-only update", async () => {
      prisma.project.findFirst
        .mockResolvedValueOnce(makeProject())
        .mockResolvedValueOnce(
          makeProject({ target_score: "75.00" }),
        );

      await projectService.updateProject(admin, 5, { targetScore: 75 });

      expect(prisma.type.findFirst).not.toHaveBeenCalled();
      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { target_score: 75 },
      });
    });

    it("rejects a new name already used by another project", async () => {
      prisma.project.findFirst
        .mockResolvedValueOnce(makeProject())
        .mockResolvedValueOnce({ id: 8 });

      await expect(
        projectService.updateProject(admin, 5, { name: "Taken" }),
      ).rejects.toMatchObject({
        status: 409,
        errorCode: "PROJECT_NAME_TAKEN",
      });

      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("rejects updates when the project is not visible", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(
        projectService.updateProject(admin, 5, { targetScore: 75 }),
      ).rejects.toMatchObject({
        status: 404,
        errorCode: "PROJECT_NOT_FOUND",
      });

      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("logs the changed fields", async () => {
      prisma.project.findFirst
        .mockResolvedValueOnce(makeProject())
        .mockResolvedValueOnce(makeProject({ target_score: "75.00" }));

      await projectService.updateProject(admin, 5, { targetScore: 75 });

      expect(logActivity).toHaveBeenCalledWith(
        prisma,
        admin,
        "Edit project",
        "project",
        5,
        "Tower: targetScore",
      );
    });
  });

  describe("deleteProject", () => {
    it("soft-deletes the project and logs retained audit/CA counts", async () => {
      prisma.project.findFirst.mockResolvedValue(
        makeProject({
          _count: { audits: 4, cas: 2 },
        }),
      );

      await expect(
        projectService.deleteProject(admin, 5),
      ).resolves.toBeUndefined();

      expect(prisma.project.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { deleted_at: expect.any(Date) },
      });

      expect(logActivity).toHaveBeenCalledWith(
        prisma,
        admin,
        "Delete project",
        "project",
        5,
        "Tower: hidden, 4 audit(s) and 2 CA(s) kept",
      );
    });

    it("rejects deletion when the project is not visible", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(
        projectService.deleteProject(admin, 5),
      ).rejects.toMatchObject({
        status: 404,
        errorCode: "PROJECT_NOT_FOUND",
      });

      expect(prisma.project.update).not.toHaveBeenCalled();
    });
  });

  describe("canAccessProject", () => {
    it("checks active project access for a regular user", async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 5 });

      await expect(
        projectService.canAccessProject(user, 5),
      ).resolves.toBe(true);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: {
          id: 5,
          deleted_at: null,
          users: { some: { user_id: 7 } },
        },
        select: { id: true },
      });
    });

    it("does not require an assignment for an admin", async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 5 });

      await projectService.canAccessProject(admin, 5);

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: {
          id: 5,
          deleted_at: null,
        },
        select: { id: true },
      });
    });

    it("returns false when no matching active project exists", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expect(
        projectService.canAccessProject(user, 5),
      ).resolves.toBe(false);
    });
  });
});