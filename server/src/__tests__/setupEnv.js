// Runs before every test file, before any source module is loaded.
// config.js throws at import time when ACCESS_TOKEN_SECRET is missing or short,
// so the tests must not depend on a developer's local .env file.
process.env.ACCESS_TOKEN_SECRET = "unit-test-secret-that-is-at-least-32-characters-long";
process.env.DOTENV_CONFIG_QUIET = "true"; // keep dotenv's startup message out of the test output
