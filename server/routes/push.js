// Notifications push : état, abonnement et désabonnement (appareils de l'utilisateur)
import { Router } from 'express';
import { db, now } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler, badRequest, clean } from './helpers.js';
import { pushConfigured, pushPublicKey } from '../push.js';

const router = Router();

router.get(
  '/status',
  asyncHandler((req, res) => {
    res.json({ configured: pushConfigured(), publicKey: pushPublicKey() });
  })
);

router.post(
  '/subscribe',
  authRequired,
  asyncHandler((req, res) => {
    if (!pushConfigured()) {
      return res.status(503).json({ error: 'Les notifications push ne sont pas encore activées sur ce serveur.' });
    }
    const endpoint = clean(req.body?.endpoint, 2000);
    const p256dh = clean(req.body?.keys?.p256dh, 500);
    const auth = clean(req.body?.keys?.auth, 500);
    if (!endpoint || !p256dh || !auth) {
      return badRequest(res, 'Abonnement incomplet (endpoint ou clés manquants).');
    }
    // Endpoints réels = HTTPS ; localhost/127.0.0.1 tolérés pour le développement local
    if (!/^https:\/\//.test(endpoint) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(endpoint)) {
      return badRequest(res, 'Endpoint invalide.');
    }
    db.prepare(
      `INSERT INTO push_subscription (userId, endpoint, p256dh, auth, userAgent, createdAt, updatedAt)
       VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(endpoint) DO UPDATE SET
         userId = excluded.userId, p256dh = excluded.p256dh, auth = excluded.auth,
         userAgent = excluded.userAgent, updatedAt = excluded.updatedAt`
    ).run(req.user.id, endpoint, p256dh, auth, clean(req.headers['user-agent'], 300) || null, now(), now());
    res.json({ ok: true });
  })
);

router.post(
  '/unsubscribe',
  authRequired,
  asyncHandler((req, res) => {
    const endpoint = clean(req.body?.endpoint, 2000);
    if (endpoint) {
      db.prepare('DELETE FROM push_subscription WHERE endpoint = ? AND userId = ?').run(endpoint, req.user.id);
    } else {
      db.prepare('DELETE FROM push_subscription WHERE userId = ?').run(req.user.id);
    }
    res.json({ ok: true });
  })
);

export default router;
