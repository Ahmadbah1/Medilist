// Notifications push Web (PWA) — VAPID, envoi aux appareils abonnés.
// Configuration par variables d'environnement :
//   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY (générées avec web-push generateVAPIDKeys)
//   VAPID_SUBJECT (mailto:contact@exemple — requis par les services push)
// Sans clés, le push est simplement désactivé (l'app continue en in-app + e-mail).
import { createRequire } from 'node:module';
import { db, now } from './db.js';

const require = createRequire(import.meta.url);
let webPush = null;
try {
  webPush = require('web-push');
} catch {
  webPush = null;
}

const PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || '';
const PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || '';
const SUBJECT = process.env.VAPID_SUBJECT || 'mailto:hayatouahmad@gmail.com';

export function pushPublicKey() {
  return PUBLIC_KEY || null;
}

export function pushConfigured() {
  return Boolean(webPush && PUBLIC_KEY && PRIVATE_KEY);
}

let configured = false;
function ensureConfigured() {
  if (!pushConfigured()) return false;
  if (configured) return true;
  try {
    webPush.setVapidDetails(SUBJECT, PUBLIC_KEY, PRIVATE_KEY);
    configured = true;
    return true;
  } catch (e) {
    console.error('[push] clés VAPID invalides :', e.message);
    return false;
  }
}

/**
 * Envoie une notification push à tous les appareils abonnés d'un utilisateur.
 * payload : { title, body, url }
 * Retourne le nombre d'envois réussis. Ne lève jamais.
 */
export async function sendPushToUser(userId, payload) {
  if (!userId || !ensureConfigured()) return 0;
  let subs = [];
  try {
    subs = db.prepare('SELECT * FROM push_subscription WHERE userId = ?').all(userId);
  } catch {
    return 0;
  }
  let sent = 0;
  for (const s of subs) {
    try {
      await webPush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify(payload),
        { TTL: 24 * 3600, urgency: 'normal' }
      );
      sent++;
      db.prepare('UPDATE push_subscription SET updatedAt = ? WHERE id = ?').run(now(), s.id);
    } catch (e) {
      const code = e.statusCode || 0;
      if (code === 404 || code === 410) {
        // Abonnement expiré/révoqué côté navigateur : on le retire
        db.prepare('DELETE FROM push_subscription WHERE id = ?').run(s.id);
      } else {
        console.error(`[push] échec d'envoi (utilisateur ${userId}) :`, e.message);
      }
    }
  }
  return sent;
}
