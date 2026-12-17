const { Router } = require("express");
const { authenticate, requireAdmin } = require("../middleware/authenticationMiddleware");
const { listPermissions, getPermissionMatrix } = require("../controllers/permissionController");

const router = Router();

router.use(authenticate, requireAdmin);

router.get("/", listPermissions);

router.get("/Access", getPermissionMatrix);

module.exports = router;