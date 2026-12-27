jest.mock("../../config/database", () => ({
  prisma: {
    service: {
      findUnique: jest.fn(),
    },
  },
}));

jest.mock("../../constants/serviceCodes", () => ({
  HOUSEKEEPING_SERVICE_CODE: "HOUSEKEEPING",
}));

const { prisma } = require("../../config/database");
const { getHealth } = require("../../services/healthService");

const buildComponent = (weight, questionCount) => ({
  weight,
  _count: { questions: questionCount },
});

describe("healthService.getHealth", () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it("queries the housekeeping service with its ordered components", async () => {
    prisma.service.findUnique.mockResolvedValue(null);

    await getHealth();

    expect(prisma.service.findUnique).toHaveBeenCalledTimes(1);
    expect(prisma.service.findUnique).toHaveBeenCalledWith({
      where: { code: "HOUSEKEEPING" },
      include: {
        components: {
          orderBy: { sort_order: "asc" },
          include: {
            _count: { select: { questions: true } },
          },
        },
      },
    });
  });

  it("returns component, question, and total-weight summaries", async () => {
    prisma.service.findUnique.mockResolvedValue({
      components: [
        buildComponent("40.5", 3),
        buildComponent("59.5", 7),
      ],
    });

    await expect(getHealth()).resolves.toEqual({
      status: "Ok",
      database: "Connected",
      housekeeping: {
        components: 2,
        questions: 10,
        totalWeight: 100,
      },
    });
  });

  it("converts Decimal-like component weights to numbers", async () => {
    const decimal = (value) => ({ valueOf: () => value });

    prisma.service.findUnique.mockResolvedValue({
      components: [
        buildComponent(decimal("0.1"), 1),
        buildComponent(decimal("0.2"), 1),
      ],
    });

    const result = await getHealth();

    expect(result.housekeeping.totalWeight).toBeCloseTo(0.3);
  });

  it.each([
    ["an empty component list", { components: [] }],
    ["a service without components", {}],
  ])("returns zero totals for %s", async (_label, service) => {
    prisma.service.findUnique.mockResolvedValue(service);

    const result = await getHealth();

    expect(result.housekeeping).toEqual({
      components: 0,
      questions: 0,
      totalWeight: 0,
    });
  });

  it("returns a null housekeeping summary when the service is missing", async () => {
    prisma.service.findUnique.mockResolvedValue(null);

    await expect(getHealth()).resolves.toEqual({
      status: "Ok",
      database: "Connected",
      housekeeping: null,
    });
  });

  it("propagates database errors", async () => {
    prisma.service.findUnique.mockRejectedValue(
      new Error("Connection refused"),
    );

    await expect(getHealth()).rejects.toThrow("Connection refused");
  });
});