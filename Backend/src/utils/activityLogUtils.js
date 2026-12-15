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