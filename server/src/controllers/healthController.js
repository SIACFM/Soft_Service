const { prisma } = require("../config/db");
const { HOUSEKEEPING_SERVICE_CODE } = require("../constants/serviceCodes");

// Returns the sum of getValue(item) for each item in items.
const sum = (items, getValue) => items.reduce((total, item) => total + getValue(item), 0);


// Returns a summary of the service: number of components, number of questions, and total weight.
const summarizeService = (service) => ({
  components: service.components.length,
  questions: sum(service.components, (component) => component._count.questions),
  totalWeight: sum(service.components, (component) => Number(component.weight)),
});


// GET/health
async function checkHealth(req, res) {
  const service = await prisma.service.findUnique({
    where: { code: HOUSEKEEPING_SERVICE_CODE },
    include: {
      components: {
        orderBy: { sortOrder: "asc" },
        include: { _count: { select: { questions: true } } },
      },
    },
  });
  res.json({
    status: "Ok",
    database: "Connected",
    housekeeping: service && summarizeService(service),
  });
}

module.exports = { checkHealth };
