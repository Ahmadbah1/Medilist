// Ressources de l'utilisateur connecté : profil, contributions, suivis, sauvegardes, suppression
import { Router } from 'express';
import { db, now, logAudit } from '../db.js';
import { authRequired, verifyPassword, clearAuthCookies } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound, clean } from './helpers.js';
import { priceReportRows, postRows } from '../queries.js';
import { recalculateReputation } from '../trust.js';

const router = Router();

// GET /api/me/contributions
router.get(
  '/contributions',
  authRequired,
  asyncHandler((req, res) => {
    const rows = priceReportRows({ authorId: req.user.id, status: ['ACTIVE', 'DISPUTED', 'OUTDATED', 'UNDER_REVIEW', 'REMOVED'], limit: 100 });
    res.json({ contributions: rows });
  })
);

// GET /api/me/posts
router.get(
  '/posts',
  authRequired,
  asyncHandler((req, res) => {
    const { rows } = postRows({ status: ['PUBLISHED', 'HIDDEN', 'REMOVED', 'UNDER_REVIEW'], authorId: req.user.id, limit: 100 });
    res.json({ posts: rows });
  })
);

// GET /api/me/follows
router.get(
  '/follows',
  authRequired,
  asyncHandler((req, res) => {
    const rows = db
      .prepare(
        `SELECT m.*, f.createdAt AS followedAt,
           (SELECT COUNT(*) FROM price_report pr WHERE pr.medicineId = m.id AND pr.status='ACTIVE') AS reportCount
         FROM medicine_follow f JOIN medicine m ON m.id = f.medicineId
         WHERE f.userId = ? ORDER BY f.createdAt DESC`
      )
      .all(req.user.id);
    res.json({ follows: rows });
  })
);

// GET /api/me/saved
router.get(
  '/saved',
  authRequired,
  asyncHandler((req, res) => {
    const rows = db
      .prepare(
        `SELECT po.*, sp.createdAt AS savedAt, u.username AS authorUsername
         FROM saved_post sp JOIN post po ON po.id = sp.postId JOIN users u ON u.id = po.authorId
         WHERE sp.userId = ? ORDER BY sp.createdAt DESC LIMIT 100`
      )
      .all(req.user.id);
    res.json({ saved: rows });
  })
);

// PUT /api/me — mise à jour du profil
router.put(
  '/',
  authRequired,
  asyncHandler((req, res) => {
    const username = clean(req.body.username, 40);
    const bio = clean(req.body.bio, 500);
    const avatarUrl = clean(req.body.avatarUrl, 300);
    const phone = clean(req.body.phone, 20);
    if (username && username.length < 3) return badRequest(res, "Le nom d'utilisateur doit contenir au moins 3 caractères.");
    if (username) {
      const taken = db.prepare('SELECT id FROM users WHERE username = ? AND id != ?').get(username, req.user.id);
      if (taken) return badRequest(res, "Ce nom d'utilisateur est déjà utilisé.");
    }
    db.prepare('UPDATE users SET username=?, bio=?, avatarUrl=?, phone=?, updatedAt=? WHERE id=?').run(
      username || req.user.username,
      bio,
      avatarUrl || null,
      phone || null,
      now(),
      req.user.id
    );
    logAudit(req.user.id, 'PROFILE_UPDATED', 'USER', req.user.id, null, req);
    res.json({ ok: true });
  })
);

// GET /api/me/security
router.get(
  '/security',
  authRequired,
  asyncHandler((req, res) => {
    const signals = db
      .prepare('SELECT signalType, detail, score, createdAt FROM abuse_signal WHERE userId=? ORDER BY id DESC LIMIT 20')
      .all(req.user.id);
    res.json({
      emailVerified: req.user.emailVerified,
      phoneVerified: req.user.phoneVerified,
      lastLoginAt: req.user.lastLoginAt,
      createdAt: req.user.createdAt,
      // Les signaux anti-fraude ne sont jamais exposés publiquement (y compris à l'utilisateur)
      signals: []
    });
  })
);

// DELETE /api/me — suppression de compte (confirmation explicite + mot de passe)
router.delete(
  '/',
  authRequired,
  asyncHandler((req, res) => {
    const password = String(req.body.password || '');
    const confirmation = clean(req.body.confirm, 10);
    if (confirmation !== 'DELETE') return badRequest(res, 'Confirmation requise : tapez DELETE.');
    if (!verifyPassword(password, req.user.passwordHash)) return badRequest(res, 'Mot de passe incorrect.');

    const id = req.user.id;
    db.prepare(
      `UPDATE users SET username=?, email=?, phone=NULL, passwordHash=?, avatarUrl=NULL, bio=NULL,
        status='DELETED', reputationScore=0, emailVerified=0, phoneVerified=0, updatedAt=? WHERE id=?`
    ).run(`utilisateur-supprime-${id}`, `deleted+${id}@invalid.local`, 'deleted', now(), id);
    // Ne pas casser les contraintes d'unicité ni l'intégrité référentielle :
    // les contributions restent, attribuées à un « Utilisateur supprimé ».
    db.prepare('DELETE FROM saved_post WHERE userId=?').run(id);
    db.prepare('DELETE FROM medicine_follow WHERE userId=?').run(id);
    db.prepare('DELETE FROM notification WHERE userId=?').run(id);
    logAudit(id, 'USER_DELETED', 'USER', id, null, req);
    clearAuthCookies(res);
    res.json({ ok: true, message: 'Compte supprimé. Les contributions sont conservées de façon anonyme.' });
  })
);

export default router;
