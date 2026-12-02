const { Router } = require("express");
const { authenticate, requireAdmin } = require("../middleware/authentication mw");
const { listPermissions } = require("../controllers/permissionController");

const router = Router();

router.use(authenticate, requireAdmin);

router.get("/", listPermissions);

module.exports = router;
