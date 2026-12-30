jest.mock("../../config/database", () => ({
  prisma: {
    branch_Service: {
      findUnique: jest.fn(),
    },
    branch: {
      findFirst: jest.fn(),
    },
    serviceComponent: {
      findMany: jest.fn(),
    },
    audit: {
      create: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    auditAnswer: {
      findMany: jest.fn(),
    },
    answerImage: {
      createMany: jest.fn(),
      findFirst: jest.fn(),
    },
    activityLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock("../../validators/auditValidator", () => ({
  parsePayload: jest.fn(),
  validateAudit: jest.fn(),
}));

jest.mock("../../utils/auditScoring", () => ({
  scoreAudit: jest.fn(),
  round2: jest.fn((value) => Math.round(value * 100) / 100),
}));

jest.mock("../../utils/auditStorage", () => ({
  createAuditFolder: jest.fn(),
  moveImages: jest.fn(),
  removeFolder: jest.fn(),
  removeTempFiles: jest.fn(),
  toAbsolutePath: jest.fn(),
}));

jest.mock("../../utils/auditNumberUtils", () => ({
  nextAuditNumber: jest.fn(),
}));

const { prisma } = require("../../config/database");
const { parsePayload, validateAudit } = require("../../validators/auditValidator");
const { scoreAudit } = require("../../utils/auditScoring");
const storage = require("../../utils/auditStorage");
const { nextAuditNumber } = require("../../utils/auditNumberUtils");
const auditService = require("../../services/auditService");

const admin = { id: 99, name: "Admin", role: "admin" };
const auditor = { id: 7, name: "Auditor", role: "user" };

const component = {
  id: 20,
  name_en: "Washrooms",
  name_ar: "دورات المياه",
  weight: 100,
  questions: [
    {
      id: 101,
      code: "WH-001",
      text_en: "Clean toilets",
      text_ar: "نظافة دورات المياه",
      weight: 5,
    },
  ],
};

const payload = {
  project_id: 5,
  branch_id: 12,
  service_id: 3,
  answers: [
    {
      question_id: 101,
      is_na: false,
      rating: 3,
      comment: "",
    },
  ],
};

const answerMap = new Map([
  [
    101,
    {
      is_na: false,
      rating: 3,
      comment: "",
    },
  ],
]);

const auditRecord = {
  id: 44,
  audit_no: "Aud-27-12-26-001-Example Project",
  audit_score: 100,
};

function givenValidAuditSubmission() {
  prisma.branch.findFirst.mockResolvedValue({
    id: 12,
    project_id: 5,
    project: { name: "Example Project" },
  });
  prisma.branch_Service.findUnique.mockResolvedValue({ branch_id: 12 });
  prisma.serviceComponent.findMany.mockResolvedValue([component]);

  parsePayload.mockReturnValue(payload);
  validateAudit.mockResolvedValue(answerMap);
  scoreAudit.mockReturnValue({
    total: 100,
    components: [
      {
        component,
        earnedPoints: 15,
        maxPoints: 15,
        percentage: 100,
        adjustedWeight: 100,
      },
    ],
  });

  storage.createAuditFolder.mockResolvedValue("projects/5/audit-folder");
  storage.moveImages.mockResolvedValue(new Map());
  storage.removeTempFiles.mockResolvedValue(undefined);
  storage.removeFolder.mockResolvedValue(undefined);
  nextAuditNumber.mockResolvedValue("Aud-27-12-26-001-Example Project");

  prisma.audit.create.mockResolvedValue(auditRecord);
  prisma.activityLog.create.mockResolvedValue({});
}

describe("auditService", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    prisma.$transaction.mockImplementation((callback) => callback(prisma));
    storage.removeTempFiles.mockResolvedValue(undefined);
    storage.removeFolder.mockResolvedValue(undefined);
  });

  describe("submitAudit", () => {
    it("submits a valid audit, stores its snapshot, and cleans temporary files", async () => {
      givenValidAuditSubmission();

      const result = await auditService.submitAudit({
        user: auditor,
        projectId: 5,
        branchId: 12,
        rawPayload: JSON.stringify(payload),
        files: [],
      });

      expect(result).toEqual({
        audit: auditRecord,
        isNew: true,
      });

      expect(prisma.branch.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 12,
            project_id: 5,
            project: { deleted_at: null },
          },
        }),
      );

      expect(prisma.branch_Service.findUnique).toHaveBeenCalledWith({
        where: {
          branch_id_service_id: {
            branch_id: 12,
            service_id: 3,
          },
        },
        select: { branch_id: true },
      });

      expect(nextAuditNumber).toHaveBeenCalledWith(
        prisma,
        "Example Project",
      );

      expect(prisma.audit.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            audit_no: "Aud-27-12-26-001-Example Project",
            service_id: 3,
            auditor_id: 7,
            branch_id: 12,
            project_id: 5,
            audit_score: 100,
          }),
        }),
      );

      expect(prisma.activityLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          user_id: 7,
          username: "Auditor",
          action: "SUBMIT_AUDIT",
          entity_type: "audit",
          entity_ref: "Aud-27-12-26-001-Example Project",
        }),
      });

      expect(storage.removeTempFiles).toHaveBeenCalledWith([]);
    });

    it("rejects invalid project or branch ids and still cleans temporary files", async () => {
      const files = [{ path: "temp/image.jpg" }];

      await expect(
        auditService.submitAudit({
          user: auditor,
          projectId: 0,
          branchId: 12,
          rawPayload: "{}",
          files,
        }),
      ).rejects.toMatchObject({ status: 400 });

      expect(parsePayload).not.toHaveBeenCalled();
      expect(storage.removeTempFiles).toHaveBeenCalledWith(files);
    });

    it("rejects payload ids that do not match the route ids", async () => {
      parsePayload.mockReturnValue({
        ...payload,
        project_id: 6,
      });

      await expect(
        auditService.submitAudit({
          user: auditor,
          projectId: 5,
          branchId: 12,
          rawPayload: JSON.stringify(payload),
          files: [],
        }),
      ).rejects.toMatchObject({ status: 400 });

      expect(prisma.branch.findFirst).not.toHaveBeenCalled();
    });

    it("returns 404 if the branch is not in the requested project", async () => {
      parsePayload.mockReturnValue(payload);
      prisma.branch.findFirst.mockResolvedValue(null);

      await expect(
        auditService.submitAudit({
          user: auditor,
          projectId: 5,
          branchId: 12,
          rawPayload: JSON.stringify(payload),
          files: [],
        }),
      ).rejects.toMatchObject({ status: 404 });

      expect(prisma.audit.create).not.toHaveBeenCalled();
    });

    it("rejects a service not enabled for the selected branch", async () => {
      givenValidAuditSubmission();
      prisma.branch_Service.findUnique.mockResolvedValue(null);

      await expect(
        auditService.submitAudit({
          user: auditor,
          projectId: 5,
          branchId: 12,
          rawPayload: JSON.stringify(payload),
          files: [],
        }),
      ).rejects.toMatchObject({
        status: 422,
        message: "This service is not enabled for the branch",
      });

      expect(prisma.audit.create).not.toHaveBeenCalled();
    });

    it("removes the audit folder when persistence fails", async () => {
      givenValidAuditSubmission();
      prisma.audit.create.mockRejectedValue(new Error("database write failed"));

      await expect(
        auditService.submitAudit({
          user: auditor,
          projectId: 5,
          branchId: 12,
          rawPayload: JSON.stringify(payload),
          files: [],
        }),
      ).rejects.toThrow("database write failed");

      expect(storage.removeFolder).toHaveBeenCalledWith(
        "projects/5/audit-folder",
      );
      expect(storage.removeTempFiles).toHaveBeenCalledWith([]);
    });
  });

  describe("listAudits", () => {
    it("filters by branch and service and restricts regular users to assigned projects", async () => {
      prisma.audit.findMany.mockResolvedValue([auditRecord]);

      const result = await auditService.listAudits(auditor, {
        branchId: "12",
        serviceId: "3",
        page: "2",
      });

      expect(prisma.audit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            project: {
              deleted_at: null,
              users: { some: { user_id: 7 } },
            },
            branch_id: 12,
            service_id: 3,
          },
          skip: 20,
          take: 20,
        }),
      );
      expect(result).toEqual([auditRecord]);
    });

    it("lets admins query audits without the regular-user project assignment filter", async () => {
      prisma.audit.findMany.mockResolvedValue([]);

      await auditService.listAudits(admin, {});

      expect(prisma.audit.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            project: { deleted_at: null },
            branch_id: undefined,
            service_id: undefined,
          },
          skip: 0,
          take: 20,
        }),
      );
    });
  });

  describe("getAudit", () => {
    it("returns 404 when the audit is not visible", async () => {
      prisma.audit.findFirst.mockResolvedValue(null);

      await expect(auditService.getAudit(auditor, 44)).rejects.toMatchObject({
        status: 404,
        message: "Audit not found",
      });
    });

    it("loads a visible audit with answers and images", async () => {
      prisma.audit.findFirst.mockResolvedValue(auditRecord);

      await expect(auditService.getAudit(auditor, 44)).resolves.toBe(
        auditRecord,
      );

      expect(prisma.audit.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 44,
            project: {
              deleted_at: null,
              users: { some: { user_id: 7 } },
            },
          },
          select: expect.objectContaining({
            answers: expect.any(Object),
            component_scores: expect.any(Object),
          }),
        }),
      );
    });
  });

  describe("getImage", () => {
    it("returns the image MIME type and absolute path when visible", async () => {
      prisma.answerImage.findFirst.mockResolvedValue({
        mime_type: "image/jpeg",
        storage_key: "projects/5/image.jpg",
      });
      storage.toAbsolutePath.mockReturnValue("C:/uploads/projects/5/image.jpg");

      await expect(
        auditService.getImage(auditor, 44, 81),
      ).resolves.toEqual({
        mimeType: "image/jpeg",
        absolutePath: "C:/uploads/projects/5/image.jpg",
      });

      expect(prisma.answerImage.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: 81,
            answer: {
              audit_id: 44,
              audit: {
                project: {
                  deleted_at: null,
                  users: { some: { user_id: 7 } },
                },
              },
            },
          },
        }),
      );
    });

    it("returns 404 when the image is not visible", async () => {
      prisma.answerImage.findFirst.mockResolvedValue(null);

      await expect(
        auditService.getImage(auditor, 44, 81),
      ).rejects.toMatchObject({
        status: 404,
        message: "Image not found",
      });
    });
  });
});