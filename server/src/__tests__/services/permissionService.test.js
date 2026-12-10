jest.mock("../../config/database", () => ({
  prisma: { permission: { findMany: jest.fn(), count: jest.fn() } },
}));

const { prisma } = require("../../config/database");
const { listPermissions, resolveExistingPermissionCodes } = require("../../services/permissionService");

describe("listPermissions", () => {
  it("returns the catalogue with pages before actions, then by code", async () => {
    const catalogue = [{ code: "page.audit", kind: "page", label: "Audit" }];
    prisma.permission.findMany.mockResolvedValue(catalogue);

    const result = await listPermissions();

    expect(result).toBe(catalogue);
    expect(prisma.permission.findMany).toHaveBeenCalledWith({
      orderBy: [{ kind: "desc" }, { code: "asc" }],
      select: { code: true, kind: true, label: true },
    });
  });
});

describe("resolveExistingPermissionCodes", () => {
  it("returns an empty list without touching the database", async () => {
    await expect(resolveExistingPermissionCodes([])).resolves.toEqual([]);

    expect(prisma.permission.count).not.toHaveBeenCalled();
  });

  it("removes duplicates and returns the codes when all of them exist", async () => {
    prisma.permission.count.mockResolvedValue(2);

    const result = await resolveExistingPermissionCodes(["page.audit", "page.history", "page.audit"]);

    expect(result).toEqual(["page.audit", "page.history"]);
    expect(prisma.permission.count).toHaveBeenCalledWith({
      where: { code: { in: ["page.audit", "page.history"] } },
    });
  });

  it("throws PERMISSION_NOT_FOUND (400) when a code does not exist", async () => {
    prisma.permission.count.mockResolvedValue(1);

    await expect(resolveExistingPermissionCodes(["page.audit", "page.fake"])).rejects.toMatchObject({
      status: 400,
      errorCode: "PERMISSION_NOT_FOUND",
    });
  });

  it("does not count a duplicated code twice when comparing with the database", async () => {
    prisma.permission.count.mockResolvedValue(1);

    await expect(resolveExistingPermissionCodes(["page.audit", "page.audit"])).resolves.toEqual(["page.audit"]);
  });
});
