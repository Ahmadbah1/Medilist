// Digest hebdomadaire « baisses de prix de ma localité ».
// - À la demande : POST /api/me/digest (bouton sur la page Notifications).
// - Automatique : exécuter ce script chaque semaine (cron), ex. lundi 08:00 :
//     0 8 * * 1  cd /chemin/MediList && node server/digest.js
//   Sur Vercel, planifier un Cron qui appelle une URL protégée (CRON_SECRET)
//   serait l'équivalent — voir README. Anti-doublon : digest_log (1/semaine).
import { db, now } from './db.js';
import { sendWeeklyDigestEmail, appBaseUrl } from './mail.js';
import { createNotification } from './notify.js';

// Lundi de la semaine courante (YYYY-MM-DD) — clé d'anti-doublon hebdomadaire
export function weekStartOf(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = (d.getDay() + 6) % 7; // lundi = 0
  d.setDate(d.getDate() - day);
  return d.toISOString().slice(0, 10);
}

// Baisses de prix des 7 derniers jours dans une localité :
// relevés actifs dont le prix battait le meilleur prix actif précédent du médicament.
export function weeklyDropsForCity(cityId, days = 7) {
  const rows = db
    .prepare(
      `SELECT pr.id, pr.price, pr.medicineId, pr.pharmacyId, pr.createdAt,
              m.commercialName AS medicineName, p.name AS pharmacyName
         FROM price_report pr
         JOIN medicine m ON m.id = pr.medicineId
         JOIN pharmacy p ON p.id = pr.pharmacyId
         WHERE pr.status = 'ACTIVE' AND p.cityId = ?
           AND pr.createdAt >= datetime('now', '-${Number(days)} days')
         ORDER BY pr.createdAt ASC, pr.id ASC`
    )
    .all(cityId);

  // Point de départ : meilleur prix actif AVANT la semaine (sinon la première
  // baisse du lundi serait ignorée faute de comparaison)
  const bestByMedicine = new Map();
  for (const r of db
    .prepare(`SELECT medicineId, MIN(price) AS best FROM price_report
               WHERE status = 'ACTIVE' AND createdAt < datetime('now', '-${Number(days)} days')
               GROUP BY medicineId`)
    .all()) {
    bestByMedicine.set(r.medicineId, Number(r.best));
  }
  const drops = [];
  for (const r of rows) {
    const prevBest = bestByMedicine.get(r.medicineId);
    if (prevBest != null && Number(r.price) < prevBest) {
      const existing = drops.find((d) => d.medicineId === r.medicineId);
      if (!existing || Number(r.price) < existing.newPrice) {
        const entry = {
          medicineId: r.medicineId,
          medicineName: r.medicineName,
          pharmacyName: r.pharmacyName,
          oldPrice: prevBest,
          newPrice: Number(r.price)
        };
        if (existing) drops[drops.indexOf(existing)] = entry;
        else drops.push(entry);
      }
    }
    if (prevBest == null || Number(r.price) < prevBest) bestByMedicine.set(r.medicineId, Number(r.price));
  }
  return drops.sort((a, b) => b.oldPrice - b.newPrice);
}

// Envoie le digest à un utilisateur (si éligible). Retourne un statut explicite.
export async function sendWeeklyDigestToUser(user, req = null) {
  if (!user?.cityId) return { ok: false, reason: 'no-city' };
  if (user.notifyPrices === 0) return { ok: false, reason: 'notifications-disabled' };
  if (!user.emailVerified || !user.email) return { ok: false, reason: 'email-not-verified' };
  const weekStart = weekStartOf();
  const already = db.prepare('SELECT id FROM digest_log WHERE userId = ? AND weekStart = ?').get(user.id, weekStart);
  if (already) return { ok: false, reason: 'already-sent', weekStart };

  const drops = weeklyDropsForCity(user.cityId, 7);
  if (!drops.length) return { ok: true, reason: 'no-drops', weekStart, drops: [] };

  const city = db.prepare('SELECT name FROM city WHERE id = ?').get(user.cityId);
  const r = await sendWeeklyDigestEmail(user.email, {
    cityName: city?.name || 'votre localité',
    drops,
    baseUrl: appBaseUrl(req)
  });
  if (!r.sent && !r.stub) return { ok: false, reason: 'send-failed', weekStart, drops };

  db.prepare('INSERT OR IGNORE INTO digest_log (userId, weekStart, sentAt) VALUES (?,?,?)').run(user.id, weekStart, now());
  createNotification(user.id, 'SYSTEM', '📬 Votre récapitulatif hebdomadaire',
    `${drops.length} baisse(s) de prix cette semaine à ${city?.name || 'votre localité'} — le détail a été envoyé à votre e-mail.`, null, null);
  return { ok: true, reason: 'sent', weekStart, drops };
}

async function main() {
  const users = db
    .prepare(
      `SELECT * FROM users WHERE status = 'ACTIVE' AND cityId IS NOT NULL
         AND notifyPrices = 1 AND emailVerified = 1 AND email IS NOT NULL`
    )
    .all();
  let sent = 0, skipped = 0;
  for (const u of users) {
    const r = await sendWeeklyDigestToUser(u, null);
    if (r.reason === 'sent') sent++;
    else skipped++;
  }
  console.log(`[digest] Terminé : ${sent} envoyé(s), ${skipped} ignoré(s) (déjà reçu, aucune baisse, etc.).`);
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  main()
    .then(() => process.exit(0))
    .catch((e) => { console.error('[digest] Échec :', e); process.exit(1); });
}
