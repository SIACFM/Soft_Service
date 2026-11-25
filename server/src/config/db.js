require("dotenv").config();
const { PrismaPg } = require("@prisma/adapter-pg");
// The generated client is TypeScript (made by Prisma, not by you); tsx runs it.
const { PrismaClient } = require("../../generated/prisma/client.ts");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

module.exports = { prisma };