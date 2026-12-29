// Signalements : dépôt par les citoyens, traitement par la modération
import { Router } from 'express';
import { db, now, logAudit } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, badRequest, notFound, clean, intOrNull, paginate } from './helpers.js';
import { getConfig } from '../db.js';
import { createNotification } from '../notify.js';

const router = Router();
const RL = () => getConfig('rateLimit');

const TARGET_TYPES = ['POST', 'COMMENT', 'PRICE_REPORT', 'USER', 'PHARMACY'];
const REASONS = ['FALSE_PRICE', 'OUTDATED_INFORMATION', 'WRONG_MEDICINE', 'WRONG_PHARMACY', 'SPAM', 'FRAUD', 'HARASSMENT', 'DANGEROUS_MEDICAL_CONTENT', 'DUPLICATE', 'OTHER'];

// POST /api/reports — un signalement ne diminue jamais automatiquement le Trust Score
router.post(
  '/',
  authRequired,
  rateLimit('report', RL().reportsPerHour || 10),
  asyncHandler((req, res) => {
    const targetType = clean(req.body.targetType, 20);
    const targetId = intOrNull(req.body.targetId);
    const reason = clean(req.body.reason, 40);
    const description = clean(req.body.description, 2000);
    if (!TARGET_TYPES.includes(targetType)) return badRequest(res, 'Type de cible invalide.');
    if (!targetId) return badRequest(res, 'Cible invalide.');
    if (!REASONS.includes(reason)) return badRequest(res, 'Motif invalide.');
    if (!targetExists(targetType, targetId)) return notFound(res, 'Élément signalé introuvable.');

    // Pas de doublon de signalement pending identique
    const dup = db
      .prepare(`SELECT id FROM report WHERE reporterId=? AND targetType=? AND targetId=? AND status='PENDING'`)
      .get(req.user.id, targetType, targetId);
    if (dup) return badRequest(res, 'Vous avez déjà signalé cet élément.');

    const created = db.prepare(
      `INSERT INTO report (reporterId, targetType, targetId, reason, description, status, createdAt, updatedAt)
       VALUES (?,?,?,?,?, 'PENDING', ?, ?)`
    ).run(req.user.id, targetType, targetId, reason, description || null, now(), now());
    const id = Number(created.lastInsertRowid);
    logAudit(req.user.id, 'REPORT_CREATED', targetType, targetId, { reason }, req);

    // Notifier les modérateurs
    const mods = db.prepare("SELECT id FROM users WHERE role IN ('MODERATOR','ADMIN','SUPER_ADMIN') AND status='ACTIVE'").all();
    for (const m of mods) {
      createNotification(m.id, 'MODERATION_ACTION', 'Nouveau signalement', `Un ${targetType} a été signalé pour ${reason}.`, targetType, targetId);
    }
    res.status(201).json({ id });
  })
);

// GET /api/reports — file de modération
router.get(
  '/',
  requireRole('MODERATOR', 'ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 20, 60);
    const status = clean(req.query.status, 20) || 'PENDING';
    const rows = db
      .prepare(
        `SELECT r.*, u.username AS reporterUsername FROM report r JOIN users u ON u.id = r.reporterId
         WHERE r.status = ? ORDER BY r.createdAt DESC LIMIT ? OFFSET ?`
      )
      .all(status, limit, offset);
    const total = db.prepare('SELECT COUNT(*) n FROM report WHERE status = ?').get(status).n;
    res.json({ reports: rows, total, page, limit });
  })
);

// GET /api/reports/:id
router.get(
  '/:id',
  requireRole('MODERATOR', 'ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const report = db.prepare('SELECT * FROM report WHERE id = ?').get(id);
    if (!report) return notFound(res);
    res.json({ report });
  })
);

// POST /api/reports/:id/review — décision de modération (auditée)
router.post(
  '/:id/review',
  requireRole('MODERATOR', 'ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const report = db.prepare('SELECT * FROM report WHERE id = ?').get(id);
    if (!report) return notFound(res);
    const decision = clean(req.body.decision, 20); // APPROVED | REJECTED | DISMISSED
    if (!['APPROVED', 'REJECTED', 'DISMISSED'].includes(decision)) return badRequest(res, 'Décision invalide.');
    const resolution = clean(req.body.resolution, 1000);
    db.prepare('UPDATE report SET status=?, reviewedById=?, reviewedAt=?, resolution=?, updatedAt=? WHERE id=?')
      .run(decision, req.user.id, now(), resolution || null, now(), id);
    logAudit(req.user.id, 'REPORT_REVIEWED', report.targetType, report.targetId, { decision, reason: report.reason }, req);

    if (decision === 'APPROVED') {
      applyApprovedReport(report, req.user);
    }
    res.json({ ok: true });
  })
);

// Lors d'un signalement approuvé : actions automatiques minimales, le reste reste humain.
function applyApprovedReport(report, moderator) {
  if (report.targetType === 'PRICE_REPORT') {
    db.prepare("UPDATE price_report SET status='UNDER_REVIEW', updatedAt=? WHERE id=?").run(now(), report.targetId);
    db.prepare(
      'INSERT INTO moderation_action (moderatorId, targetType, targetId, action, reason, createdAt) VALUES (?,?,?,?,?,?)'
    ).run(moderator.id, 'PRICE_REPORT', report.targetId, 'HIDE', `Signalement approuvé: ${report.reason}`, now());
  } else if (report.targetType === 'POST') {
    db.prepare("UPDATE post SET status='HIDDEN', updatedAt=? WHERE id=?").run(now(), report.targetId);
    db.prepare(
      'INSERT INTO moderation_action (moderatorId, targetType, targetId, action, reason, createdAt) VALUES (?,?,?,?,?,?)'
    ).run(moderator.id, 'POST', report.targetId, 'HIDE', `Signalement approuvé: ${report.reason}`, now());
  }
}

function targetExists(type, id) {
  const map = {
    POST: 'post',
    COMMENT: 'comment',
    PRICE_REPORT: 'price_report',
    USER: 'users',
    PHARMACY: 'pharmacy'
  };
  const table = map[type];
  if (!table) return false;
  return !!db.prepare(`SELECT id FROM ${table} WHERE id = ?`).get(id);
}

export default router;
