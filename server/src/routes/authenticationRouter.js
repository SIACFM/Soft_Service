const { Router } = require("express");
const { validate } = require("../middleware/validateMiddleware");
const { authenticate } = require("../middleware/authenticationMiddleware");
const { loginSchema } = require("../validators/authenticationValidator");
const { login, refresh, logout, getCurrentUser } = require("../controllers/authenticationController");

const router = Router();

router.post("/login", validate(loginSchema), login);
router.post("/refresh", refresh);
router.post("/logout", logout); // needs no access token: an expired one must still be able to log out
router.get("/me", authenticate, getCurrentUser);

module.exports = router;
