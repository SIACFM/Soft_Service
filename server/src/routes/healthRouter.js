const { Router } = require("express");
const { prisma } = require("../config/db");

const router = Router();

// Sprint 0 demo: proves the server runs AND the questions/weights load from the database.
router.get("/", async (req, res) => {
  const service = await prisma.service.findUnique({
    where: { code: "housekeeping" },
    include: {
      components: {
        orderBy: { sortOrder: "asc" },
        include: { _count: { select: { questions: true } } },
      },
    },
  });

  res.json({
    status: "ok",
    database: "connected",
    housekeeping: service && {
      components: service.components.length,
      questions: service.components.reduce((n, c) => n + c._count.questions, 0),
      totalWeight: service.components.reduce((n, c) => n + Number(c.weight), 0),
    },
  });
});

module.exports = router;