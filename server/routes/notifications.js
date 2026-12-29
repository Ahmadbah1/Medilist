// Notifications de l'utilisateur connecté
import { Router } from 'express';
import { db, now } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler, intOrNull } from './helpers.js';

const router = Router();

router.get(
  '/',
  authRequired,
  asyncHandler((req, res) => {
    const limit = Math.min(intOrNull(req.query.limit) || 50, 100);
    const rows = db
      .prepare('SELECT * FROM notification WHERE userId = ? ORDER BY id DESC LIMIT ?')
      .all(req.user.id, limit);
    const unread = db.prepare('SELECT COUNT(*) n FROM notification WHERE userId=? AND isRead=0').get(req.user.id).n;
    res.json({ notifications: rows, unread });
  })
);

router.get(
  '/unread-count',
  authRequired,
  asyncHandler((req, res) => {
    const unread = db.prepare('SELECT COUNT(*) n FROM notification WHERE userId=? AND isRead=0').get(req.user.id).n;
    res.json({ unread });
  })
);

router.post(
  '/read',
  authRequired,
  asyncHandler((req, res) => {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.map(intOrNull).filter(Boolean) : null;
    if (ids && ids.length) {
      db.prepare(`UPDATE notification SET isRead=1 WHERE userId=? AND id IN (${ids.map(() => '?').join(',')})`).run(req.user.id, ...ids);
    } else {
      db.prepare('UPDATE notification SET isRead=1 WHERE userId=?').run(req.user.id);
    }
    res.json({ ok: true });
  })
);

export default router;
