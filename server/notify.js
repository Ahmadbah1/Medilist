// Notifications (éviter le spam : consolidation simple)
import { db, now } from './db.js';
import { sendPriceDropEmail, medicineUrlFor } from './mail.js';
import { sendPushToUser } from './push.js';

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

// Publication d'un relevé : si le prix est STRICTEMENT inférieur au meilleur
// prix actif précédent du même médicament, les suiveurs reçoivent une
// notification « baisse de prix » + un e-mail (préférence activée et adresse
// vérifiée), avec journalisation anti-spam. Sinon, notification générique.
// Retourne true si une baisse a été détectée.
export async function notifyPricePublished({ medicineId, pharmacyId, price, reportId, excludeUserId, req }) {
  const prev = db
    .prepare(`SELECT MIN(price) AS best FROM price_report
               WHERE medicineId = ? AND status = 'ACTIVE' AND id != ?`)
    .get(medicineId, reportId);
  const prevBest = prev?.best ?? null;

  if (prevBest == null || !(Number(price) < Number(prevBest))) {
    notifyFollowers(medicineId, excludeUserId, 'Nouveau prix partagé',
      'Un nouveau relevé de prix est disponible pour ce médicament.', 'PRICE_REPORT', reportId);
    return false;
  }

  const med = db.prepare('SELECT commercialName FROM medicine WHERE id = ?').get(medicineId);
  const pharm = pharmacyId ? db.prepare('SELECT name FROM pharmacy WHERE id = ?').get(pharmacyId) : null;
  const followers = db
    .prepare(
      `SELECT u.id, u.email, u.emailVerified, u.notifyPrices
         FROM medicine_follow f JOIN users u ON u.id = f.userId
         WHERE f.medicineId = ? AND u.id != ? AND u.status = 'ACTIVE'`
    )
    .all(medicineId, excludeUserId || 0);

  for (const f of followers) {
    createNotification(
      f.id, 'FOLLOWED_MEDICINE_UPDATE',
      '📉 Baisse de prix sur un médicament suivi',
      `${med?.commercialName || 'Un médicament suivi'} est relevé à ${Number(price).toLocaleString('fr-FR')} FCFA${pharm ? ` chez ${pharm.name}` : ''} (avant : ${Number(prevBest).toLocaleString('fr-FR')} FCFA).`,
      'PRICE_REPORT', reportId
    );
    // Push (appareils abonnés) : immédiat, jamais bloquant pour la publication
    sendPushToUser(f.id, {
      title: '📉 Baisse de prix',
      body: `${med?.commercialName || 'Un médicament suivi'} : ${Number(price).toLocaleString('fr-FR')} FCFA${pharm ? ` chez ${pharm.name}` : ''} (avant ${Number(prevBest).toLocaleString('fr-FR')} FCFA).`,
      url: `/medicaments/${medicineId}`
    }).catch(() => {});
    // E-mail : préférence « Alertes prix » activée + adresse vérifiée uniquement
    if (f.notifyPrices === 0 || !f.emailVerified || !f.email) continue;
    // Anti-spam : pas de nouvel e-mail si une alerte pour ce médicament a déjà
    // été envoyée dans les 24 h à un prix inférieur ou égal au nouveau.
    const last = db
      .prepare('SELECT price, sentAt FROM price_alert_log WHERE userId = ? AND medicineId = ? ORDER BY id DESC LIMIT 1')
      .get(f.id, medicineId);
    if (last) {
      const recent = new Date(last.sentAt.replace(' ', 'T')) > new Date(Date.now() - 24 * 3600 * 1000);
      if (recent && Number(last.price) <= Number(price)) continue;
    }
    const r = await sendPriceDropEmail(f.email, {
      medicineName: med?.commercialName || 'Médicament suivi',
      pharmacyName: pharm?.name || null,
      oldPrice: Number(prevBest),
      newPrice: Number(price),
      url: medicineUrlFor(req, medicineId)
    });
    if (r.sent || r.stub) {
      db.prepare('INSERT INTO price_alert_log (userId, medicineId, price, sentAt) VALUES (?,?,?,?)')
        .run(f.id, medicineId, Number(price), now());
    }
  }
  return true;
}
