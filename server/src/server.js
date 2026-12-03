const { port } = require("./config/config");
const app = require("./app");
const { prisma } = require("./config/database");
const { cleanupExpiredRefreshTokens } = require("./services/tokenService");

const server = app.listen(port, () => {
  console.log(`Server listening on http://localhost:${port}`);
});

// Housekeeping: delete expired refresh tokens at start-up and every 6 hours.
const purge = () => cleanupExpiredRefreshTokens().catch((e) => console.error("token cleanup failed:", e.message));
purge();
setInterval(purge, 6 * 60 * 60 * 1000).unref();

function shutdown() {
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
