// Emergency unlock for the Admin account.
// Run on the server:   npm run admin:unlock
require("dotenv").config();
const { prisma } = require("./config/database");

async function main() {
  const result = await prisma.user.updateMany({
    where: { role: "admin", deleted_at: null },
    data: { failed_attempts: 0, locked_at: null },
  });
  console.log(result.count ? "Admin account unlocked." : "No admin account found.");
}

main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());