// A unique index rejected the write. Prisma reports P2002; the pg driver adapter may
// surface the raw Postgres code 23505 instead. Check both.
function isUniqueViolation(err) {
  const pgCode = err?.cause?.originalCode || err?.cause?.code;
  return err?.code === "P2002" || err?.code === "23505" || pgCode === "23505";
}

// Runs `operation`; if the database rejects it because of a unique index,
// throws the error built by `createError` instead. Any other error passes through.
async function onUniqueViolation(createError, operation) {
  try {
    return await operation();
  } catch (err) {
    if (isUniqueViolation(err)) throw createError();
    throw err;
  }
}

module.exports = { isUniqueViolation, onUniqueViolation };
