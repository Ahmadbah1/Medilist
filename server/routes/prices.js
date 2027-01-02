// Relevés de prix : publication, modification, confirmation, preuves, historique
// Règle absolue : l'auteur ne peut jamais confirmer son propre relevé (vérifié côté serveur).
import { Router } from 'express';
import { readFileSync, unlinkSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { db, now, logAudit, getConfig } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, badRequest, notFound, forbidden, clean, intOrNull } from './helpers.js';
import { priceReportRows, decoratePrice, similarReports } from '../queries.js';
import { recalculateTrustScore, confirmationWeight, authorLevel } from '../trust.js';
import { createNotification, notifyPricePublished } from '../notify.js';
import { upload, UPLOAD_DIR } from '../uploads.js';

const router = Router();
const RL = () => getConfig('rateLimit');

// POST /api/prices — publier un relevé
router.post(
  '/',
  authRequired,
  rateLimit('price_report', RL().priceReportsPerHour || 10),
  upload.single('proof'),
  asyncHandler(async (req, res) => {
    const medicineId = intOrNull(req.body.medicineId);
    const pharmacyId = intOrNull(req.body.pharmacyId);
    const price = Number(req.body.price);
    const availability = clean(req.body.availability, 20);
    const priceType = clean(req.body.priceType, 20);
    const observedAt = clean(req.body.observedAt, 30);

    if (!medicineId || !db.prepare('SELECT id FROM medicine WHERE id = ?').get(medicineId)) {
      return badRequest(res, 'Médicament invalide.');
    }
    if (!pharmacyId || !db.prepare('SELECT id FROM pharmacy WHERE id = ?').get(pharmacyId)) {
      return badRequest(res, 'Pharmacie invalide.');
    }
    if (!Number.isFinite(price) || price <= 0) return badRequest(res, 'Le prix doit être supérieur à 0.');
    if (!observedAt) return badRequest(res, "La date d'observation est obligatoire.");
    if (!['AVAILABLE', 'UNAVAILABLE', 'UNKNOWN'].includes(availability)) return badRequest(res, 'Disponibilité invalide.');
    if (!['REGULAR', 'PROMOTIONAL', 'UNKNOWN'].includes(priceType)) return badRequest(res, 'Type de prix invalide.');

    const similar = similarReports({ medicineId, pharmacyId, observedAt });

    const created = db.prepare(
      `INSERT INTO price_report (medicineId, pharmacyId, authorId, price, currency, packageQuantity, availability, priceType,
        observedAt, proofId, status, trustScore, createdAt, updatedAt)
       VALUES (?,?,?,?, 'XAF', ?,?,?,?,NULL,'ACTIVE',0,?,?)`
    ).run(medicineId, pharmacyId, req.user.id, price, intOrNull(req.body.packageQuantity), availability, priceType, observedAt, now(), now());
    const id = Number(created.lastInsertRowid);

    // Preuve rattachée ensuite (contrainte de clé étrangère : le relevé doit exister)
    if (req.file) {
      const type = ['RECEIPT', 'PRICE_TAG', 'PRODUCT_PACKAGE', 'OTHER'].includes(req.body.proofType)
        ? req.body.proofType : 'OTHER';
      const p = db.prepare(
        `INSERT INTO price_report_proof (priceReportId, type, storageKey, thumbnailKey, mimeType, fileSize, uploadedById, status, createdAt)
         VALUES (?,?,?,?,?,?,?,'PENDING',?)`
      ).run(id, type, req.file.filename, req.file.filename, req.file.mimetype, req.file.size, req.user.id, now());
      db.prepare('UPDATE price_report SET proofId = ? WHERE id = ?').run(Number(p.lastInsertRowid), id);
    }

    recalculateTrustScore(id, { actorId: req.user.id, trigger: 'NEW_REPORT' });
    logAudit(req.user.id, 'PRICE_CREATED', 'PRICE_REPORT', id, { medicineId, pharmacyId, price, priceType }, req);
    // Suiveurs : alerte « baisse de prix » (e-mail inclus) si le nouveau prix bat le meilleur prix actif, sinon notification générique
    await notifyPricePublished({ medicineId, pharmacyId, price, reportId: id, excludeUserId: req.user.id, req });

    const row = decoratePrice(db.prepare('SELECT * FROM price_report WHERE id = ?').get(id));
    res.status(201).json({
      priceReport: row,
      duplicateWarning: similar.length
        ? 'Un relevé similaire existe déjà. Voulez-vous ajouter une nouvelle observation ?'
        : null,
      similarCount: similar.length
    });
  })
);

// GET /api/prices/:id
router.get(
  '/:id',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const row = priceReportRows({ }).find((r) => r.id === id);
    if (!row) return notFound(res);
    const history = db
      .prepare('SELECT * FROM price_report_history WHERE priceReportId = ? ORDER BY id DESC LIMIT 100')
      .all(id);
    const trustHistory = db
      .prepare('SELECT * FROM trust_score_history WHERE priceReportId = ? ORDER BY id DESC LIMIT 100')
      .all(id);
    res.json({ priceReport: row, history, trustHistory });
  })
);

// PUT /api/prices/:id — modification (auteur ou modération/admin)
router.put(
  '/:id',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const report = db.prepare('SELECT * FROM price_report WHERE id = ?').get(id);
    if (!report) return notFound(res);
    const isAuthor = report.authorId === req.user.id;
    const isStaff = ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
    if (!isAuthor && !isStaff) return forbidden(res, 'Vous ne pouvez pas modifier ce relevé.');

    const fields = {};
    const changes = [];
    const consider = (field, value, allowed) => {
      if (value === undefined || value === null || value === '') return;
      const old = report[field];
      if (String(old) !== String(value)) {
        if (allowed) fields[field] = value;
        changes.push({ field, oldValue: old, newValue: value });
      }
    };
    consider('price', Number(req.body.price), isStaff || isAuthor);
    consider('availability', clean(req.body.availability, 20), true);
    consider('priceType', clean(req.body.priceType, 20), true);
    consider('observedAt', clean(req.body.observedAt, 30), isStaff);
    consider('status', clean(req.body.status, 20), isStaff);

    if (fields.price !== undefined && (!Number.isFinite(fields.price) || fields.price <= 0)) {
      return badRequest(res, 'Le prix doit être supérieur à 0.');
    }

    const keys = Object.keys(fields);
    if (keys.length) {
      const setSql = keys.map((k) => `${k} = ?`).join(', ');
      db.prepare(`UPDATE price_report SET ${setSql}, updatedAt = ? WHERE id = ?`).run(...keys.map((k) => fields[k]), now(), id);
      for (const c of changes) {
        db.prepare(
          'INSERT INTO price_report_history (priceReportId, changedByUserId, field, oldValue, newValue, reason, createdAt) VALUES (?,?,?,?,?,?,?)'
        ).run(id, req.user.id, c.field, String(c.oldValue), String(c.newValue), clean(req.body.reason, 500) || null, now());
      }
      logAudit(req.user.id, 'PRICE_UPDATED', 'PRICE_REPORT', id, { changes }, req);
      recalculateTrustScore(id, { actorId: req.user.id, trigger: 'EDIT' });
    }
    res.json({ ok: true });
  })
);

// DELETE /api/prices/:id — suppression logique (jamais automatique)
router.delete(
  '/:id',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const report = db.prepare('SELECT * FROM price_report WHERE id = ?').get(id);
    if (!report) return notFound(res);
    const isAuthor = report.authorId === req.user.id;
    const isStaff = ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
    if (!isAuthor && !isStaff) return forbidden(res);
    db.prepare("UPDATE price_report SET status='REMOVED', updatedAt=? WHERE id=?").run(now(), id);
    db.prepare(
      'INSERT INTO price_report_history (priceReportId, changedByUserId, field, oldValue, newValue, reason, createdAt) VALUES (?,?,?,?,?,?,?)'
    ).run(id, req.user.id, 'status', report.status, 'REMOVED', clean(req.body.reason, 500) || null, now());
    logAudit(req.user.id, 'PRICE_REMOVED', 'PRICE_REPORT', id, { by: isStaff ? 'staff' : 'author' }, req);
    recalculateTrustScore(id, { actorId: req.user.id, trigger: 'REMOVED' });
    res.json({ ok: true });
  })
);

// POST /api/prices/:id/confirm — confirmation avec anti-auto-confirmation serveur
router.post(
  '/:id/confirm',
  authRequired,
  rateLimit('confirm', RL().confirmationsPerHour || 30),
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const report = db.prepare('SELECT * FROM price_report WHERE id = ?').get(id);
    // 1-2. Authentifié + relevé existant
    if (!report) return notFound(res, 'Relevé introuvable.');
    // 3. Confirmable
    if (report.status === 'REMOVED') return badRequest(res, 'Ce relevé a été retiré.');
    // 4. Auto-confirmation interdite
    if (report.authorId === req.user.id) {
      logAudit(req.user.id, 'SELF_CONFIRMATION_BLOCKED', 'PRICE_REPORT', id, null, req);
      return forbidden(res, "Vous ne pouvez pas confirmer votre propre relevé.");
    }
    // 5. Conflit d'intérêt : une pharmacie ne peut pas confirmer ses propres relevés
    const membership = db
      .prepare(`SELECT role FROM pharmacy_member WHERE pharmacyId = ? AND userId = ? AND status='ACTIVE'`)
      .get(report.pharmacyId, req.user.id);
    if (membership) {
      logAudit(req.user.id, 'PHARMACY_SELF_CONFIRM_BLOCKED', 'PRICE_REPORT', id, null, req);
      return forbidden(res, 'Un compte pharmacie ne peut pas confirmer un relevé de sa propre pharmacie.');
    }
    // 6. Double confirmation
    const existing = db
      .prepare('SELECT id FROM price_confirmation WHERE priceReportId = ? AND userId = ?')
      .get(id, req.user.id);
    if (existing) return badRequest(res, 'Vous avez déjà confirmé ce relevé.');

    // 7. Signaux anti-abuse : pondération réduite, jamais de bannissement automatique
    let factor = 1;
    const ip = req.ip || '';
    const sameIp = db
      .prepare(
        `SELECT COUNT(DISTINCT c.userId) n FROM price_confirmation c
         JOIN users u ON u.id = c.userId WHERE c.createdAt >= datetime('now','-1 day')`
      ).get().n;
    const priorSignals = db
      .prepare(`SELECT COUNT(*) n FROM abuse_signal WHERE userId = ? AND signalType = 'COORDINATED_CONFIRMATION' AND createdAt >= datetime('now','-7 days')`)
      .get(req.user.id).n;
    if (priorSignals > 0) factor = 0.25;
    else if (sameIp > 3) {
      factor = 0.5;
      db.prepare('INSERT INTO abuse_signal (userId, signalType, detail, score) VALUES (?,?,?,?)')
        .run(req.user.id, 'COORDINATED_CONFIRMATION', `IP partagée: ${sameIp} comptes`, 2);
    }

    const weight = confirmationWeight(req.user) * factor;
    db.prepare('INSERT INTO price_confirmation (priceReportId, userId, weight, createdAt) VALUES (?,?,?,?)')
      .run(id, req.user.id, weight, now());
    logAudit(req.user.id, 'PRICE_CONFIRMED', 'PRICE_REPORT', id, { weight, factor }, req);

    // 8-9. Enregistrer + recalculer le Trust Score
    const trust = recalculateTrustScore(id, { actorId: req.user.id, trigger: 'CONFIRMATION' });
    // 10. Notification à l'auteur
    createNotification(
      report.authorId,
      'PRICE_CONFIRMED',
      'Votre relevé a été confirmé',
      `Un utilisateur a confirmé votre relevé (Trust Score : ${trust.score}/100).`,
      'PRICE_REPORT',
      id
    );
    res.status(201).json({ ok: true, weight, trustScore: trust.score, factor });
  })
);

// DELETE /api/prices/:id/confirm — retirer sa confirmation
router.delete(
  '/:id/confirm',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const existing = db
      .prepare('SELECT * FROM price_confirmation WHERE priceReportId = ? AND userId = ?')
      .get(id, req.user.id);
    if (!existing) return notFound(res, 'Confirmation introuvable.');
    db.prepare('DELETE FROM price_confirmation WHERE id = ?').run(existing.id);
    logAudit(req.user.id, 'CONFIRMATION_REMOVED', 'PRICE_REPORT', id, null, req);
    const trust = recalculateTrustScore(id, { actorId: req.user.id, trigger: 'CONFIRMATION_REMOVED' });
    res.json({ ok: true, trustScore: trust.score });
  })
);

// POST /api/prices/:id/proof — ajout d'une preuve
router.post(
  '/:id/proof',
  authRequired,
  rateLimit('upload', RL().uploadsPerHour || 20),
  upload.single('proof'),
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const report = db.prepare('SELECT * FROM price_report WHERE id = ?').get(id);
    if (!report) return notFound(res);
    if (report.authorId !== req.user.id && !['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role)) {
      return forbidden(res);
    }
    if (!req.file) return badRequest(res, 'Aucun fichier reçu.');
    const type = ['RECEIPT', 'PRICE_TAG', 'PRODUCT_PACKAGE', 'OTHER'].includes(req.body.proofType)
      ? req.body.proofType : 'OTHER';
    const p = db.prepare(
      `INSERT INTO price_report_proof (priceReportId, type, storageKey, thumbnailKey, mimeType, fileSize, uploadedById, status, createdAt)
       VALUES (?,?,?,?,?,?,?,'PENDING',?)`
    ).run(id, type, req.file.filename, req.file.filename, req.file.mimetype, req.file.size, req.user.id, now());
    db.prepare('UPDATE price_report SET proofId = ?, updatedAt = ? WHERE id = ?').run(Number(p.lastInsertRowid), now(), id);
    logAudit(req.user.id, 'PROOF_ADDED', 'PRICE_REPORT', id, { type }, req);
    recalculateTrustScore(id, { actorId: req.user.id, trigger: 'PROOF' });
    res.status(201).json({ ok: true, proofId: Number(p.lastInsertRowid) });
  })
);

// DELETE /api/prices/:id/proof/:proofId
router.delete(
  '/:id/proof/:proofId',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const proofId = intOrNull(req.params.proofId);
    const report = db.prepare('SELECT * FROM price_report WHERE id = ?').get(id);
    const proof = db.prepare('SELECT * FROM price_report_proof WHERE id = ? AND priceReportId = ?').get(proofId, id);
    if (!report || !proof) return notFound(res);
    if (report.authorId !== req.user.id && !['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role)) {
      return forbidden(res);
    }
    db.prepare("UPDATE price_report_proof SET status='REMOVED' WHERE id=?").run(proofId);
    const still = db.prepare("SELECT id FROM price_report_proof WHERE priceReportId=? AND status IN ('PENDING','ACCEPTED') ORDER BY id DESC LIMIT 1").get(id);
    db.prepare('UPDATE price_report SET proofId = ?, updatedAt = ? WHERE id = ?').run(still?.id || null, now(), id);
    logAudit(req.user.id, 'PROOF_REMOVED', 'PRICE_REPORT', id, null, req);
    recalculateTrustScore(id, { actorId: req.user.id, trigger: 'PROOF_REMOVED' });
    res.json({ ok: true });
  })
);

// GET /api/prices/:id/history
router.get(
  '/:id/history',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const history = db.prepare('SELECT * FROM price_report_history WHERE priceReportId=? ORDER BY id DESC').all(id);
    const trust = db.prepare('SELECT * FROM trust_score_history WHERE priceReportId=? ORDER BY id ASC').all(id);
    res.json({ history, trustHistory: trust });
  })
);

export default router;
