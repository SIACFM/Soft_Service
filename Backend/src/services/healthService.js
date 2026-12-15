const { prisma } = require("../config/database");
const { HOUSEKEEPING_SERVICE_CODE } = require("../constants/serviceCodes");

const sum = (items, getValue) =>
  items.reduce((total, item) => total + getValue(item), 0);

function summarizeService(service) {
  if (!service) return null;
  const components = service.components ?? [];
  return {
    components: components.length,
    questions: sum(components, (component) => component._count.questions),
    totalWeight: sum(components, (component) => Number(component.weight)),
  }
}

async function findHousekeepingWithComponents() {
  return prisma.service.findUnique({
    where: { code: HOUSEKEEPING_SERVICE_CODE },
    include: {
      components: {
        orderBy: { sort_order: "asc" },
        include: {
          _count: { select: { questions: true } },
        },
      },
    },
  });
}

async function getHealth() {
  const service = await findHousekeepingWithComponents();
  return {
    status: "Ok",
    database: "Connected",
    housekeeping: summarizeService(service),
  };
}
module.exports = { getHealth };