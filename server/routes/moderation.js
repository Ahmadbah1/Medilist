// Modération : tableau de bord, file de signalements, actions, historique, audit
import { Router } from 'express';
import { db, now, logAudit } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound, forbidden, clean, intOrNull, paginate } from './helpers.js';
import { priceReportRows, postRows } from '../queries.js';
import { recalculateTrustScore, recalculateReputation } from '../trust.js';
import { createNotification } from '../notify.js';

const router = Router();
const STAFF = ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'];

router.use(requireRole(...STAFF));

// GET /api/moderation/dashboard
router.get(
  '/dashboard',
  asyncHandler((req, res) => {
    const n = (sql, ...p) => db.prepare(sql).get(...p).n;
    res.json({
      pendingReports: n("SELECT COUNT(*) n FROM report WHERE status='PENDING'"),
      hiddenPosts: n("SELECT COUNT(*) n FROM post WHERE status='HIDDEN'"),
      removedPosts: n("SELECT COUNT(*) n FROM post WHERE status='REMOVED'"),
      underReviewPrices: n("SELECT COUNT(*) n FROM price_report WHERE status='UNDER_REVIEW'"),
      outdatedPrices: n("SELECT COUNT(*) n FROM price_report WHERE status='OUTDATED'"),
      suspendedUsers: n("SELECT COUNT(*) n FROM users WHERE status='SUSPENDED'"),
      bannedUsers: n("SELECT COUNT(*) n FROM users WHERE status='BANNED'"),
      pendingVerifications: n("SELECT COUNT(*) n FROM pharmacy WHERE verificationStatus='PENDING'"),
      abuseSignals: n("SELECT COUNT(*) n FROM abuse_signal WHERE createdAt >= datetime('now','-7 days')")
    });
  })
);

// GET /api/moderation/posts
router.get(
  '/posts',
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 20, 60);
    const status = clean(req.query.status, 20) || 'HIDDEN';
    const { rows, total } = postRows({ status: [status], limit, offset });
    res.json({ posts: rows, total, page, limit });
  })
);

// GET /api/moderation/prices
router.get(
  '/prices',
  asyncHandler((req, res) => {
    const status = clean(req.query.status, 20) || 'UNDER_REVIEW';
    const rows = priceReportRows({ status: [status], limit: 200 });
    res.json({ prices: rows });
  })
);

// GET /api/moderation/users
router.get(
  '/users',
  asyncHandler((req, res) => {
    const status = clean(req.query.status, 20) || 'SUSPENDED';
    const rows = db
      .prepare('SELECT id, username, email, role, status, reputationScore, createdAt FROM users WHERE status = ? ORDER BY id DESC LIMIT 200')
      .all(status);
    res.json({ users: rows });
  })
);

// GET /api/moderation/actions — historique des actions de modération
router.get(
  '/actions',
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 30, 100);
    const rows = db
      .prepare(
        `SELECT ma.*, u.username AS moderatorUsername FROM moderation_action ma
         JOIN users u ON u.id = ma.moderatorId ORDER BY ma.id DESC LIMIT ? OFFSET ?`
      )
      .all(limit, offset);
    const total = db.prepare('SELECT COUNT(*) n FROM moderation_action').get().n;
    res.json({ actions: rows, total, page, limit });
  })
);

// GET /api/moderation/audit
router.get(
  '/audit',
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 50, 200);
    const rows = db
      .prepare(
        `SELECT a.*, u.username AS actorUsername FROM audit_log a LEFT JOIN users u ON u.id = a.actorId
         ORDER BY a.id DESC LIMIT ? OFFSET ?`
      )
      .all(limit, offset);
    const total = db.prepare('SELECT COUNT(*) n FROM audit_log').get().n;
    res.json({ audit: rows, total, page, limit });
  })
);

// POST /api/moderation/actions — action de modération (auditée, notifiée)
router.post(
  '/actions',
  asyncHandler((req, res) => {
    const targetType = clean(req.body.targetType, 20);
    const targetId = intOrNull(req.body.targetId);
    const action = clean(req.body.action, 20);
    const reason = clean(req.body.reason, 1000);
    const duration = intOrNull(req.body.duration);
    if (!targetType || !targetId) return badRequest(res, 'targetType et targetId requis.');
    if (!['WARNING', 'HIDE', 'REMOVE', 'SUSPEND', 'BAN', 'RESTORE', 'MARK_OUTDATED'].includes(action)) {
      return badRequest(res, 'Action invalide.');
    }
    const result = applyAction(req.user, targetType, targetId, action, reason, duration);
    if (!result.ok) return badRequest(res, result.error);

    db.prepare(
      'INSERT INTO moderation_action (moderatorId, targetType, targetId, action, reason, duration, createdAt) VALUES (?,?,?,?,?,?,?)'
    ).run(req.user.id, targetType, targetId, action, reason || null, duration || null, now());
    logAudit(req.user.id, `MODERATION_${action}`, targetType, targetId, { reason, duration }, req);

    const targetUser = resolveTargetUser(targetType, targetId);
    if (targetUser) {
      createNotification(targetUser, 'MODERATION_ACTION', `Action de modération : ${action}`, reason || 'Une action de modération concerne votre compte ou vos contenus.', targetType, targetId);
    }
    res.json({ ok: true });
  })
);

// POST /api/moderation/users/:id/suspend
router.post(
  '/users/:id/suspend',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const duration = intOrNull(req.body.duration);
    const reason = clean(req.body.reason, 1000) || 'Violation des règles de la communauté.';
    if (!db.prepare('SELECT id FROM users WHERE id=?').get(id)) return notFound(res);
    if (['ADMIN', 'SUPER_ADMIN'].includes(req.user.role) === false && req.user.role !== 'MODERATOR') return forbidden(res);
    db.prepare("UPDATE users SET status='SUSPENDED', updatedAt=? WHERE id=?").run(now(), id);
    db.prepare(
      'INSERT INTO moderation_action (moderatorId, targetType, targetId, action, reason, duration, createdAt) VALUES (?,?,?,?,?,?,?)'
    ).run(req.user.id, 'USER', id, 'SUSPEND', reason, duration || null, now());
    logAudit(req.user.id, 'USER_SUSPENDED', 'USER', id, { reason, duration }, req);
    createNotification(id, 'MODERATION_ACTION', 'Compte suspendu', reason, 'USER', id);
    res.json({ ok: true });
  })
);

// POST /api/moderation/users/:id/restore
router.post(
  '/users/:id/restore',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    db.prepare("UPDATE users SET status='ACTIVE', updatedAt=? WHERE id=?").run(now(), id);
    db.prepare(
      'INSERT INTO moderation_action (moderatorId, targetType, targetId, action, reason, createdAt) VALUES (?,?,?,?,?,?)'
    ).run(req.user.id, 'USER', id, 'RESTORE', clean(req.body.reason, 1000) || 'Réintégration', now());
    logAudit(req.user.id, 'USER_RESTORED', 'USER', id, null, req);
    recalculateReputation(id);
    res.json({ ok: true });
  })
);

function applyAction(user, targetType, targetId, action, reason, duration) {
  if (action === 'SUSPEND' || action === 'BAN') {
    if (targetType !== 'USER') return { ok: false, error: 'SUSPEND/BAN ne s\'applique qu\'aux utilisateurs.' };
    const status = action === 'BAN' ? 'BANNED' : 'SUSPENDED';
    db.prepare('UPDATE users SET status=?, updatedAt=? WHERE id=?').run(status, now(), targetId);
    return { ok: true };
  }
  if (action === 'WARNING') return { ok: true };
  if (targetType === 'POST') {
    if (action === 'RESTORE') db.prepare("UPDATE post SET status='PUBLISHED', updatedAt=? WHERE id=?").run(now(), targetId);
    else if (action === 'HIDE') db.prepare("UPDATE post SET status='HIDDEN', updatedAt=? WHERE id=?").run(now(), targetId);
    else if (action === 'REMOVE') db.prepare("UPDATE post SET status='REMOVED', updatedAt=? WHERE id=?").run(now(), targetId);
    else return { ok: false, error: 'Action non applicable à une publication.' };
    return { ok: true };
  }
  if (targetType === 'PRICE_REPORT') {
    if (action === 'RESTORE') {
      db.prepare("UPDATE price_report SET status='ACTIVE', updatedAt=? WHERE id=?").run(now(), targetId);
      recalculateTrustScore(targetId, { actorId: user.id, trigger: 'RESTORE' });
    } else if (action === 'HIDE') {
      db.prepare("UPDATE price_report SET status='UNDER_REVIEW', updatedAt=? WHERE id=?").run(now(), targetId);
      recalculateTrustScore(targetId, { actorId: user.id, trigger: 'HIDE' });
    } else if (action === 'REMOVE') {
      db.prepare("UPDATE price_report SET status='REMOVED', updatedAt=? WHERE id=?").run(now(), targetId);
      recalculateTrustScore(targetId, { actorId: user.id, trigger: 'REMOVE' });
    } else if (action === 'MARK_OUTDATED') {
      db.prepare("UPDATE price_report SET status='OUTDATED', updatedAt=? WHERE id=?").run(now(), targetId);
      recalculateTrustScore(targetId, { actorId: user.id, trigger: 'OUTDATED' });
    } else return { ok: false, error: 'Action non applicable à un relevé.' };
    return { ok: true };
  }
  if (targetType === 'COMMENT') {
    if (action === 'RESTORE') db.prepare("UPDATE comment SET status='PUBLISHED', updatedAt=? WHERE id=?").run(now(), targetId);
    else if (action === 'REMOVE') db.prepare("UPDATE comment SET status='REMOVED', updatedAt=? WHERE id=?").run(now(), targetId);
    else if (action === 'HIDE') db.prepare("UPDATE comment SET status='HIDDEN', updatedAt=? WHERE id=?").run(now(), targetId);
    else return { ok: false, error: 'Action non applicable à un commentaire.' };
    return { ok: true };
  }
  if (targetType === 'PHARMACY') {
    if (action === 'SUSPEND') db.prepare("UPDATE pharmacy SET verificationStatus='SUSPENDED', updatedAt=? WHERE id=?").run(now(), targetId);
    else if (action === 'RESTORE') db.prepare("UPDATE pharmacy SET verificationStatus='PENDING', updatedAt=? WHERE id=?").run(now(), targetId);
    else return { ok: false, error: 'Action non applicable à une pharmacie.' };
    return { ok: true };
  }
  return { ok: false, error: 'Type de cible non pris en charge.' };
}

function resolveTargetUser(targetType, targetId) {
  if (targetType === 'USER') return targetId;
  if (targetType === 'POST') return db.prepare('SELECT authorId FROM post WHERE id=?').get(targetId)?.authorId;
  if (targetType === 'COMMENT') return db.prepare('SELECT authorId FROM comment WHERE id=?').get(targetId)?.authorId;
  if (targetType === 'PRICE_REPORT') return db.prepare('SELECT authorId FROM price_report WHERE id=?').get(targetId)?.authorId;
  return null;
}

export default router;
