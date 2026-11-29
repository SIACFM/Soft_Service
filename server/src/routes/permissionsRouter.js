const { Router } = require("express");
const { prisma } = require("../config/db");
const { authenticate, requireAdmin } = require("../middleware/authentication mw");

const router = Router();
router.use(authenticate, requireAdmin);

// The catalogue the Access page draws its checkboxes from (page.* and action.*).
// It lives in the database, so adding a permission later needs no change here.
// A user's OWN permissions already arrive inside /api/auth/me and /api/auth/login.
router.get("/", async (req, res) => {
  const permissions = await prisma.permission.findMany({
    orderBy: [{ kind: "desc" }, { code: "asc" }], // "page" before "action"; the UI may reorder
    select: { code: true, kind: true, label: true },
  });
  res.json(permissions);
});

module.exports = router;