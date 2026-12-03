// Writes one row to activity_logs. Pass `prisma` or a transaction client (`tx`) as `db`
// so the log entry commits or rolls back together with the change it describes.

async function logActivity(db, actor, action, entityType, entityRef, details) {
  await db.activityLog.create({
    data: {
      userId: actor.id,
      userName: actor.name,
      action,
      entityType,
      entityRef: entityRef == null ? null : String(entityRef),
      details: details || null,
    },
  });
}

module.exports = { logActivity };
