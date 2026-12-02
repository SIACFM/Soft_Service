const { Router } = require("express");
const { authenticate, requireAdmin } = require("../middleware/authentication mw");
const { validate } = require("../middleware/validate mw");
const { idParams } = require("../validators/commonValidator");
const { createProjectSchema, updateProjectSchema } = require("../validators/projectValidator");
const {
  listProjects,
  getProject,
  createProject,
  updateProject,
  deleteProject,
} = require("../controllers/projectController");

const router = Router();

// Everyone signed in may READ projects (only those in their scope).
// Only the Admin may create, edit or delete.
router.use(authenticate);

router.get("/", listProjects);
router.get("/:id", validate(idParams, "params"), getProject);
router.post("/", requireAdmin, validate(createProjectSchema), createProject);
router.patch("/:id", requireAdmin, validate(idParams, "params"), validate(updateProjectSchema), updateProject);
router.delete("/:id", requireAdmin, validate(idParams, "params"), deleteProject);

module.exports = router;
