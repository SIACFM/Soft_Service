const { prisma } = require("../config/database");
const { HOUSEKEEPING_SERVICE_CODE } = require("../constants/serviceCodes");

const sum = (items, getValue) => items.reduce((total, item) => total + getValue(item), 0);

async function summarizeService(service) {
  if (!service) return null;
  const components = service.components ?? [];
  return await {
    components: components.length,
    questions: sum(components, (component) => component._count.questions),
    totalWeight: sum(components, (component) => Number(component.weight)),
  };
}

async function findHousekeepingWithComponents() {
  return await prisma.service.findUnique({
    where: { code: HOUSEKEEPING_SERVICE_CODE },
    include: {
      components: {
        orderBy: { sortOrder: "asc" },
        include: { _count: { select: { questions: true } } },
      },
    },
  });
}

async function getHealth() {
  const service = await findHousekeepingWithComponents();
  return await{
    status: "Ok",
    database: "Connected",
    housekeeping: await summarizeService(service),
  };
}

module.exports = { getHealth };
