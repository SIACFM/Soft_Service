// Emergency unlock for the Admin account.
// Run on the server:   npm run admin:unlock

require("dotenv").config();
const { prisma } = require("../src/config/database");

async function main() {
  const result = await prisma.user.updateMany({
    where: { role: "admin", deletedAt: null },
    data: { failedAttempts: 0, lockedAt: null },
  });
  console.log(result.count ? "Admin account unlocked." : "No admin account found.");
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
