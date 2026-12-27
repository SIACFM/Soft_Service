async function logActivity(db, actor, action, entityType, entityRef, details) {
  return db.activityLog.create({
    data: {
      user_id: actor.id,
      username: actor.name,
      action,
      entity_type: entityType,
      entity_ref: entityRef == null ? null : String(entityRef),
      details: details || null,
    },
  });
}

module.exports = { logActivity };