const { Router } = require("express");
const { authenticate, requireAdmin } = require("../middleware/authenticationMiddleware");
const { validate } = require("../middleware/validateMiddleware");
const { idParams } = require("../validators/commonValidator");
const {
  createUserSchema,
  updateUserSchema,
  assignProjectsSchema,
  assignPermissionsSchema,
} = require("../validators/userValidator");
const {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  unlockUser,
  assignProjects,
  assignPermissions,
} = require("../controllers/userController");

const router = Router();

router.use(authenticate, requireAdmin);

router.get("/", listUsers);
router.get("/:id", validate(idParams, "params"), getUserById );
router.post("/", validate(createUserSchema), createUser);
router.patch("/:id", validate(idParams, "params"), validate(updateUserSchema), updateUser);
router.delete("/:id", validate(idParams, "params"), deleteUser);
router.post("/:id/unlock", validate(idParams, "params"), unlockUser);
router.put("/:id/projects", validate(idParams, "params"), validate(assignProjectsSchema), assignProjects);
router.put("/:id/permissions", validate(idParams, "params"), validate(assignPermissionsSchema), assignPermissions);

module.exports = router;
