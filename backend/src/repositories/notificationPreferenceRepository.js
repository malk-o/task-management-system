'use strict';

/** US9 (Member E): which notification types a user has muted. The table is created automatically. */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  PRIMARY KEY (user_id, type)
);
`;

function createNotificationPreferenceRepository(db) {
  db.exec(SCHEMA);

  return {
    findMutedTypes(userId) {
      return db.prepare('SELECT type FROM notification_preferences WHERE user_id = ? ORDER BY type')
        .all(userId).map((row) => row.type);
    },
    isMuted(userId, type) {
      return db.prepare('SELECT 1 AS found FROM notification_preferences WHERE user_id = ? AND type = ?')
        .get(userId, type) !== undefined;
    },
    /** Replaces the user's muted types with exactly this list. */
    replaceMutedTypes(userId, types) {
      db.prepare('DELETE FROM notification_preferences WHERE user_id = ?').run(userId);
      const insert = db.prepare('INSERT INTO notification_preferences (user_id, type) VALUES (?, ?)');
      types.forEach((type) => insert.run(userId, type));
    },
  };
}

module.exports = { createNotificationPreferenceRepository };
