const { Router } = require("express");
const { checkHealth } = require("../controllers/healthController");

const router = Router();

router.get("/", checkHealth);

module.exports = router;
