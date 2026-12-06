jest.mock("../../config/database", () => ({
  prisma: {
    project: { findFirst: jest.fn(), findMany: jest.fn(), create: jest.fn(), update: jest.fn() },
    service: { findUnique: jest.fn() },
    $transaction: jest.fn(),
  },
}));
jest.mock("../../services/activityLogService", () => ({ logActivity: jest.fn() }));

const { prisma } = require("../../config/database");
const { logActivity } = require("../../services/activityLogService");
const projectService = require("../../services/projectService");
const { buildProject, buildActor } = require("../helpers/factories");

const admin = buildActor({ id: 99, role: "admin" });
const regularUser = buildActor({ id: 7, name: "Gerges Rezk", role: "user" });
const housekeeping = { id: 1, code: "housekeeping" };
const counts = { audits: 4, cas: 2 };
const uniqueViolation = { code: "P2002" };

const expectRejection = (promise, status, errorCode) =>
  expect(promise).rejects.toMatchObject({ status, ...(errorCode && { errorCode }) });

describe("projectService", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((callback) => callback(prisma));
  });

  describe("listProjects", () => {
    it("lets the admin see every non-deleted project, with audit and CA counts", async () => {
      prisma.project.findMany.mockResolvedValue([buildProject({ _count: counts })]);

      const projects = await projectService.listProjects(admin);

      expect(prisma.project.findMany).toHaveBeenCalledWith({
        where: { deletedAt: null },
        include: expect.objectContaining({ _count: { select: { audits: true, cas: true } } }),
        orderBy: { name: "asc" },
      });
      expect(projects[0].counts).toEqual(counts);
    });

    it("limits a regular user to his assigned projects and skips the counts", async () => {
      prisma.project.findMany.mockResolvedValue([buildProject()]);

      const projects = await projectService.listProjects(regularUser);

      const query = prisma.project.findMany.mock.calls[0][0];
      expect(query.where).toEqual({ deletedAt: null, users: { some: { userId: 7 } } });
      expect(query.include).not.toHaveProperty("_count");
      expect(projects[0]).not.toHaveProperty("counts");
    });

    it("returns plain numbers for the target score", async () => {
      prisma.project.findMany.mockResolvedValue([buildProject({ targetScore: { valueOf: () => 90, toString: () => "90" } })]);

      const [project] = await projectService.listProjects(admin);

      expect(project.targetScore).toBe(90);
    });
  });

  describe("getProject", () => {
    it("answers PROJECT_NOT_FOUND (404) when it does not exist", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expectRejection(projectService.getProject(admin, 10), 404, "PROJECT_NOT_FOUND");
    });

    it("answers 404, not 403, for a project outside the user's scope (does not reveal it exists)", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expectRejection(projectService.getProject(regularUser, 10), 404, "PROJECT_NOT_FOUND");

      expect(prisma.project.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 10, deletedAt: null, users: { some: { userId: 7 } } } }),
      );
    });

    it("returns the serialized project", async () => {
      prisma.project.findFirst.mockResolvedValue(buildProject({ id: 10 }));

      await expect(projectService.getProject(admin, 10)).resolves.toMatchObject({ id: 10, name: "SIACFM" });
    });
  });

  describe("createProject", () => {
    const input = { name: "New Plant", type: "Factory", location: undefined, targetScore: 80 };

    const givenValidRequest = () => {
      prisma.project.findFirst.mockResolvedValue(null); // name is free
      prisma.service.findUnique.mockResolvedValue(housekeeping);
      prisma.project.create.mockImplementation(async ({ data }) =>
        buildProject({ id: 21, name: data.name, targetScore: data.targetScore }),
      );
    };

    it("refuses a name used by another active project (case-insensitive) with 409", async () => {
      prisma.project.findFirst.mockResolvedValue({ id: 3 });

      await expectRejection(projectService.createProject(admin, input), 409, "PROJECT_NAME_TAKEN");

      expect(prisma.project.findFirst).toHaveBeenCalledWith({
        where: { name: { equals: "New Plant", mode: "insensitive" }, deletedAt: null },
        select: { id: true },
      });
      expect(prisma.project.create).not.toHaveBeenCalled();
    });

    it("fails with a plain server error (not a 4xx) when the seed has not been run", async () => {
      prisma.project.findFirst.mockResolvedValue(null);
      prisma.service.findUnique.mockResolvedValue(null);

      const error = await projectService.createProject(admin, input).catch((caught) => caught);

      expect(error.message).toMatch(/npm run db:seed/);
      expect(error.status).toBeUndefined();
    });

    it("links the housekeeping service to every new project", async () => {
      givenValidRequest();

      await projectService.createProject(admin, input);

      expect(prisma.project.create.mock.calls[0][0].data).toMatchObject({
        name: "New Plant",
        type: "Factory",
        targetScore: 80,
        services: { create: [{ serviceId: housekeeping.id }] },
      });
    });

    it.each([
      ["undefined", undefined],
      ["null", null],
    ])("stores a missing location (%s) as null", async (_label, location) => {
      givenValidRequest();

      await projectService.createProject(admin, { ...input, location });

      expect(prisma.project.create.mock.calls[0][0].data.location).toBeNull();
    });

    it("logs the creation with the target score inside the same transaction", async () => {
      givenValidRequest();

      await projectService.createProject(admin, input);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(logActivity).toHaveBeenCalledWith(prisma, admin, "Create project", "project", 21, "New Plant (target 80%)");
    });

    it("turns a unique-index violation (two admin clicks racing) into PROJECT_NAME_TAKEN", async () => {
      givenValidRequest();
      prisma.project.create.mockRejectedValue(uniqueViolation);

      await expectRejection(projectService.createProject(admin, input), 409, "PROJECT_NAME_TAKEN");
    });
  });

  describe("updateProject", () => {
    const existing = buildProject({ id: 10, name: "Old Name" });

    // First findFirst: the visible project. Second (when renaming): the name-clash lookup.
    const givenExistingProject = () => prisma.project.findFirst.mockResolvedValueOnce(existing);

    it("answers 404 when the project is not visible to the actor", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expectRejection(projectService.updateProject(admin, 10, { name: "X" }), 404, "PROJECT_NOT_FOUND");
    });

    it("refuses a new name used by another project, excluding the project being edited", async () => {
      givenExistingProject();
      prisma.project.findFirst.mockResolvedValueOnce({ id: 3 });

      await expectRejection(projectService.updateProject(admin, 10, { name: "Taken" }), 409, "PROJECT_NAME_TAKEN");

      expect(prisma.project.findFirst).toHaveBeenLastCalledWith({
        where: { name: { equals: "Taken", mode: "insensitive" }, deletedAt: null, id: { not: 10 } },
        select: { id: true },
      });
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("skips the name check when the name is not part of the change", async () => {
      givenExistingProject();
      prisma.project.findFirst.mockResolvedValue(existing);

      await projectService.updateProject(admin, 10, { targetScore: 90 });

      expect(prisma.project.update).toHaveBeenCalledWith({ where: { id: 10 }, data: { targetScore: 90 } });
      const nameLookups = prisma.project.findFirst.mock.calls.filter(([query]) => query.select);
      expect(nameLookups).toHaveLength(0);
    });

    it("saves only the changed fields and logs which ones", async () => {
      givenExistingProject();
      prisma.project.findFirst.mockResolvedValue(existing);

      await projectService.updateProject(admin, 10, { type: "Office", targetScore: 70 });

      expect(prisma.project.update).toHaveBeenCalledWith({ where: { id: 10 }, data: { type: "Office", targetScore: 70 } });
      expect(logActivity).toHaveBeenCalledWith(
        prisma, admin, "Edit project", "project", 10, "Old Name: type, targetScore",
      );
    });

    it("turns a unique-index violation on update into PROJECT_NAME_TAKEN", async () => {
      givenExistingProject();
      prisma.project.findFirst.mockResolvedValueOnce(null);
      prisma.project.update.mockRejectedValue(uniqueViolation);

      await expectRejection(projectService.updateProject(admin, 10, { name: "New" }), 409, "PROJECT_NAME_TAKEN");
    });

    it("returns the reloaded project", async () => {
      givenExistingProject();
      prisma.project.findFirst.mockResolvedValue(buildProject({ id: 10, name: "New Name" }));

      await expect(projectService.updateProject(admin, 10, { targetScore: 90 })).resolves.toMatchObject({
        id: 10,
        name: "New Name",
      });
    });
  });

  describe("deleteProject", () => {
    it("answers 404 when the project does not exist or is already deleted", async () => {
      prisma.project.findFirst.mockResolvedValue(null);

      await expectRejection(projectService.deleteProject(admin, 10), 404, "PROJECT_NOT_FOUND");
      expect(prisma.project.update).not.toHaveBeenCalled();
    });

    it("soft-deletes by setting deletedAt, so audits and CAs stay intact", async () => {
      prisma.project.findFirst.mockResolvedValue(buildProject({ id: 10, _count: counts }));

      await projectService.deleteProject(admin, 10);

      expect(prisma.project.update).toHaveBeenCalledWith({ where: { id: 10 }, data: { deletedAt: expect.any(Date) } });
      expect(prisma.project).not.toHaveProperty("delete");
    });

    it("logs how many audits and CAs were kept", async () => {
      prisma.project.findFirst.mockResolvedValue(buildProject({ id: 10, name: "Holcim Plant", _count: counts }));

      await projectService.deleteProject(admin, 10);

      expect(logActivity).toHaveBeenCalledWith(
        prisma, admin, "Delete project", "project", 10, "Holcim Plant: hidden, 4 audit(s) and 2 CA(s) kept",
      );
    });

    it("returns nothing", async () => {
      prisma.project.findFirst.mockResolvedValue(buildProject({ id: 10, _count: counts }));

      await expect(projectService.deleteProject(admin, 10)).resolves.toBeUndefined();
    });
  });
});
