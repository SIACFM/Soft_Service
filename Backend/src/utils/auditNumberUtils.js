async function nextAuditNumber(tx, projectName, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Cairo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );

  const displayDate = `${parts.day}-${parts.month}-${parts.year.slice(-2)}`;

  const [counter] = await tx.$queryRaw`
    INSERT INTO audit_counter (id, last_number)
    VALUES (1, 1)
    ON CONFLICT (id)
    DO UPDATE SET last_number = audit_counter.last_number + 1
    RETURNING last_number
  `;

  const safeProjectName = projectName.trim().replace(/\s+/g, " ");
  return `Aud-${displayDate}-${String(counter.last_number).padStart(3, "0")}-${safeProjectName}`;
}

module.exports = { nextAuditNumber };