jest.mock("../../config/database", () => ({
  prisma: {
    service: { findUnique: jest.fn() },
  },
}));

const { prisma } = require("../../config/database");
const { getHealth } = require("../../services/healthService");

const component = (weight, questions) => ({
  weight,
  _count: { questions },
});

describe("getHealth", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("looks up the housekeeping service with components in display order", async () => {
    prisma.service.findUnique.mockResolvedValue(null);

    await getHealth();

    expect(prisma.service.findUnique).toHaveBeenCalledWith({
      where: { code: "housekeeping" },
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

  it("reports the database as connected and sums components, questions, and weight", async () => {
    prisma.service.findUnique.mockResolvedValue({
      components: [
        component(40, 10),
        component("35.5", 7),
        component(24.5, 3),
      ],
    });

    await expect(getHealth()).resolves.toEqual({
      status: "Ok",
      database: "Connected",
      housekeeping: {
        components: 3,
        questions: 20,
        totalWeight: 100,
      },
    });
  });

  it("reports housekeeping as null when the service is not found", async () => {
    prisma.service.findUnique.mockResolvedValue(null);

    const health = await getHealth();

    expect(health.housekeeping).toBeNull();
    expect(health.status).toBe("Ok");
  });

  it("reports zero totals for a service without components", async () => {
    prisma.service.findUnique.mockResolvedValue({ components: [] });

    const health = await getHealth();

    expect(health.housekeeping).toEqual({
      components: 0,
      questions: 0,
      totalWeight: 0,
    });
  });
});