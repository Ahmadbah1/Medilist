// Notifications (éviter le spam : consolidation simple)
import { db, now } from './db.js';

export function createNotification(userId, type, title, message, entityType = null, entityId = null) {
  if (!userId) return;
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
