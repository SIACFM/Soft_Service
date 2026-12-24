const dateParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo',
  year: '2-digit',
  month: '2-digit',
  day: '2-digit',
});

function toDayKey(date) {
  const parts = Object.fromEntries(dateParts.formatToParts(date).map((p) => [p.type, p.value]));
  return `${parts.year}${parts.month}${parts.day}`;
}

async function nextAuditNumber(tx, date = new Date()) {
  const day = toDayKey(date);
  const [{ lastNumber }] = await tx.$queryRaw`
    INSERT INTO "AuditCounter" ("day", "lastNumber") VALUES (${day}, 1)
    ON CONFLICT ("day") DO UPDATE SET "lastNumber" = "AuditCounter"."lastNumber" + 1
    RETURNING "lastNumber"`;

  return `AUD-${day}-${String(lastNumber).padStart(3, '0')}`;
}

module.exports = { nextAuditNumber };