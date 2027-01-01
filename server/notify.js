// Notifications (éviter le spam : consolidation simple)
import { db, now } from './db.js';

// Préférences de notification (onglet « Préférences » du profil) : mapping type -> colonne
const PREF_BY_TYPE = {
  FOLLOWED_MEDICINE_UPDATE: 'notifyPrices',
  PRICE_CONFIRMED: 'notifyPrices',
  COMMENT_REPLY: 'notifyComments',
  PRICE_REPORTED: 'notifyComments',
  MODERATION_ACTION: 'notifyModeration'
  // SYSTEM : toujours délivrée
};

export function createNotification(userId, type, title, message, entityType = null, entityId = null) {
  if (!userId) return;
  const prefCol = PREF_BY_TYPE[type];
  if (prefCol) {
    const row = db.prepare(`SELECT ${prefCol} AS pref FROM users WHERE id = ?`).get(userId);
    if (row && row.pref === 0) return; // désactivée par l'utilisateur dans son profil
  }
  // Anti-spam : ne pas dupliquer une notification identique non lue dans l'heure
  const existing = db
    .prepare(
      `SELECT id FROM notification WHERE userId = ? AND type = ? AND entityType IS ? AND entityId IS ? AND isRead = 0
       AND createdAt >= datetime('now', '-1 hour') LIMIT 1`
    )
    .get(userId, type, entityType, entityId);
  if (existing) return;
  db.prepare(
    `INSERT INTO notification (userId, type, title, message, entityType, entityId, isRead, createdAt)
     VALUES (?,?,?,?,?,?,0,?)`
  ).run(userId, type, title, message, entityType, entityId, now());
}

export function notifyFollowers(medicineId, excludeUserId, title, message, entityType, entityId) {
  const followers = db
    .prepare('SELECT userId FROM medicine_follow WHERE medicineId = ? AND userId != ?')
    .all(medicineId, excludeUserId || 0);
  for (const f of followers) {
    createNotification(f.userId, 'FOLLOWED_MEDICINE_UPDATE', title, message, entityType, entityId);
  }
}
