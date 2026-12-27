const { Router } = require("express");
const { z } = require("zod");
const { authenticate, requireAdmin } = require("../middleware/authenticationMiddleware");
const { validate } = require("../middleware/validateMiddleware");
const { id, idParams } = require("../validators/commonValidator");
const { createBranchSchema, updateBranchSchema } = require("../validators/branchValidator");
const { listBranches, getBranch, createBranch, updateBranch, deleteBranch } = require("../controllers/branchController");

const router = Router();
const projectIdParams = z.object({ projectId: id });

router.use(authenticate);

router.get("/", listBranches);
router.get("/projects/:projectId", validate(projectIdParams, "params"), listBranches);
router.get("/:id", validate(idParams, "params"), getBranch);
router.post("/projects/:projectId", requireAdmin ,validate(projectIdParams, "params"), validate(createBranchSchema), createBranch);
router.patch("/:id", validate(idParams, "params"), requireAdmin, validate(updateBranchSchema), updateBranch);
router.delete("/:id", validate(idParams, "params"), requireAdmin, deleteBranch);

module.exports = router;
