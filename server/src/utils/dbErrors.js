// A unique index rejected the write. Prisma reports P2002; the pg driver adapter may
// surface the raw Postgres code 23505 instead. Check both.
function isUniqueViolation(err) {
  const pgCode = err?.cause?.originalCode || err?.cause?.code;
  return err?.code === "P2002" || err?.code === "23505" || pgCode === "23505";
}

module.exports = { isUniqueViolation };
