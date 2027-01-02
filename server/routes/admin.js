// Administration : tableau de bord, utilisateurs, rôles, contenu, configuration
import { Router } from 'express';
import { db, now, setConfig, allConfig, logAudit } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound, clean, intOrNull, paginate } from './helpers.js';
import { priceReportRows, postRows, searchMedicines } from '../queries.js';
import { recalculateReputation, recalculateTrustScore } from '../trust.js';
import { createNotification } from '../notify.js';
import { sendPushToUser } from '../push.js';

const router = Router();
const ADMIN = ['ADMIN', 'SUPER_ADMIN'];
router.use(requireRole(...ADMIN));

// GET /api/admin/dashboard — uniquement des chiffres réels
router.get(
  '/dashboard',
  asyncHandler((req, res) => {
    const n = (sql, ...p) => db.prepare(sql).get(...p).n;
    const contributionsByDay = db
      .prepare(
        `SELECT date(createdAt) d, COUNT(*) n FROM price_report
         WHERE createdAt >= datetime('now','-30 days') GROUP BY date(createdAt) ORDER BY d`
      )
      .all();
    const pricesByCity = db
      .prepare(
        `SELECT c.name, COUNT(pr.id) n FROM city c JOIN pharmacy p ON p.cityId=c.id
         JOIN price_report pr ON pr.pharmacyId=p.id AND pr.status='ACTIVE' GROUP BY c.id ORDER BY n DESC LIMIT 10`
      )
      .all();
    const topSearches = db
      .prepare(
        `SELECT m.commercialName, COUNT(pr.id) n FROM medicine m JOIN price_report pr ON pr.medicineId=m.id
         GROUP BY m.id ORDER BY n DESC LIMIT 8`
      )
      .all();
    res.json({
      counts: {
        medicines: n("SELECT COUNT(*) n FROM medicine WHERE status='ACTIVE'"),
        priceReports: n("SELECT COUNT(*) n FROM price_report"),
        activePrices: n("SELECT COUNT(*) n FROM price_report WHERE status='ACTIVE'"),
        pharmacies: n('SELECT COUNT(*) n FROM pharmacy'),
        verifiedPharmacies: n("SELECT COUNT(*) n FROM pharmacy WHERE verificationStatus='VERIFIED'"),
        users: n("SELECT COUNT(*) n FROM users WHERE status='ACTIVE'"),
        contributors: n('SELECT COUNT(DISTINCT authorId) n FROM price_report'),
        cities: n('SELECT COUNT(*) n FROM city'),
        neighborhoods: n('SELECT COUNT(*) n FROM neighborhood'),
        posts: n("SELECT COUNT(*) n FROM post WHERE status='PUBLISHED'"),
        pendingReports: n("SELECT COUNT(*) n FROM report WHERE status='PENDING'"),
        confirmations: n('SELECT COUNT(*) n FROM price_confirmation'),
        promotions: n("SELECT COUNT(*) n FROM price_report WHERE status='ACTIVE' AND priceType='PROMOTIONAL'"),
        proofs: n("SELECT COUNT(*) n FROM price_report_proof WHERE status='PENDING'")
      },
      contributionsByDay,
      pricesByCity,
      topSearches,
      recentPrices: priceReportRows({ status: ['ACTIVE', 'UNDER_REVIEW', 'OUTDATED'], sort: 'recent', limit: 10 }),
      pricesToVerify: priceReportRows({ status: ['UNDER_REVIEW', 'DISPUTED'], limit: 10 })
    });
  })
);

// --- Utilisateurs et rôles ---------------------------------------------------
router.get(
  '/users',
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 30, 100);
    const where = [];
    const params = [];
    if (req.query.status) { where.push('status = ?'); params.push(clean(req.query.status, 20)); }
    if (req.query.role) { where.push('role = ?'); params.push(clean(req.query.role, 30)); }
    const rows = db
      .prepare(
        `SELECT id, username, email, role, status, reputationScore, emailVerified, lastLoginAt, createdAt
         FROM users ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);
    const total = db.prepare(`SELECT COUNT(*) n FROM users ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`).get(...params).n;
    res.json({ users: rows, total, page, limit });
  })
);

router.put(
  '/users/:id/role',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const role = clean(req.body.role, 30);
    const roles = ['MEMBER', 'TRUSTED_CONTRIBUTOR', 'HEALTH_PROFESSIONAL', 'PHARMACY', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'];
    if (!roles.includes(role)) return badRequest(res, 'Rôle invalide.');
    // Seul un SUPER_ADMIN peut attribuer SUPER_ADMIN ou ADMIN
    if (['ADMIN', 'SUPER_ADMIN'].includes(role) && req.user.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ error: 'Seul un super-admin peut attribuer ce rôle.' });
    }
    if (!db.prepare('SELECT id FROM users WHERE id=?').get(id)) return notFound(res);
    const old = db.prepare('SELECT role FROM users WHERE id=?').get(id).role;
    db.prepare('UPDATE users SET role=?, updatedAt=? WHERE id=?').run(role, now(), id);
    logAudit(req.user.id, 'ROLE_CHANGED', 'USER', id, { from: old, to: role }, req);
    recalculateReputation(id);
    res.json({ ok: true });
  })
);

router.put(
  '/users/:id/status',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const status = clean(req.body.status, 20);
    if (!['ACTIVE', 'SUSPENDED', 'BANNED'].includes(status)) return badRequest(res, 'Statut invalide.');
    if (id === req.user.id) return badRequest(res, 'Vous ne pouvez pas modifier votre propre statut.');
    db.prepare('UPDATE users SET status=?, updatedAt=? WHERE id=?').run(status, now(), id);
    logAudit(req.user.id, 'USER_STATUS_CHANGED', 'USER', id, { status }, req);
    if (status === 'ACTIVE') recalculateReputation(id);
    res.json({ ok: true });
  })
);

// --- Catégories --------------------------------------------------------------
router.get(
  '/categories',
  asyncHandler((req, res) => {
    res.json({ categories: db.prepare('SELECT * FROM medicine_category ORDER BY name').all() });
  })
);

router.post(
  '/categories',
  asyncHandler((req, res) => {
    const name = clean(req.body.name, 100);
    if (!name) return badRequest(res, 'Nom requis.');
    const slug = clean(req.body.slug, 120) || name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const created = db.prepare('INSERT INTO medicine_category (name, slug, description) VALUES (?,?,?)')
      .run(name, slug, clean(req.body.description, 500) || null);
    logAudit(req.user.id, 'CATEGORY_CREATED', 'CATEGORY', Number(created.lastInsertRowid), { name }, req);
    res.status(201).json({ id: Number(created.lastInsertRowid) });
  })
);

router.put(
  '/categories/:id',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    db.prepare('UPDATE medicine_category SET name=?, description=?, updatedAt=? WHERE id=?')
      .run(clean(req.body.name, 100), clean(req.body.description, 500) || null, now(), id);
    res.json({ ok: true });
  })
);

// --- Contenu -----------------------------------------------------------------
router.get(
  '/medicines',
  asyncHandler((req, res) => {
    const { rows, total } = searchMedicines(clean(req.query.q, 100), { limit: 100, offset: 0, includeInactive: true });
    res.json({ medicines: rows, total });
  })
);

router.get(
  '/pharmacies',
  asyncHandler((req, res) => {
    const rows = db.prepare('SELECT * FROM pharmacy ORDER BY id DESC LIMIT 500').all();
    res.json({ pharmacies: rows });
  })
);

router.get(
  '/prices',
  asyncHandler((req, res) => {
    const rows = priceReportRows({ status: ['ACTIVE', 'UNDER_REVIEW', 'DISPUTED', 'OUTDATED', 'REMOVED'], limit: 200 });
    res.json({ prices: rows });
  })
);

router.get(
  '/regions',
  asyncHandler((req, res) => {
    res.json({
      regions: db.prepare('SELECT * FROM region ORDER BY name').all(),
      cities: db.prepare('SELECT * FROM city ORDER BY name').all(),
      neighborhoods: db.prepare('SELECT * FROM neighborhood ORDER BY name').all()
    });
  })
);

router.get(
  '/reports',
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 30, 100);
    const rows = db.prepare('SELECT * FROM report ORDER BY id DESC LIMIT ? OFFSET ?').all(limit, offset);
    const total = db.prepare('SELECT COUNT(*) n FROM report').get().n;
    res.json({ reports: rows, total, page, limit });
  })
);

router.get(
  '/moderators',
  asyncHandler((req, res) => {
    const rows = db
      .prepare("SELECT id, username, email, role, status, createdAt FROM users WHERE role IN ('MODERATOR','ADMIN','SUPER_ADMIN') ORDER BY id")
      .all();
    res.json({ moderators: rows });
  })
);

router.get(
  '/audit',
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 50, 200);
    const rows = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ? OFFSET ?').all(limit, offset);
    const total = db.prepare('SELECT COUNT(*) n FROM audit_log').get().n;
    res.json({ audit: rows, total, page, limit });
  })
);

// --- Configuration (super-admin uniquement) ---------------------------------
router.get(
  '/config',
  asyncHandler((req, res) => {
    const cfg = Object.fromEntries(allConfig().map((c) => [c.key, c.value]));
    res.json({ config: cfg });
  })
);

router.put(
  '/config',
  requireRole('SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const entries = req.body.config || {};
    for (const [k, v] of Object.entries(entries)) {
      if (typeof v === 'object') setConfig(k, v);
      else setConfig(k, String(v));
    }
    logAudit(req.user.id, 'CONFIG_UPDATED', 'CONFIG', null, { keys: Object.keys(entries) }, req);
    res.json({ ok: true });
  })
);


// GET /api/admin/analytics — séries 30 jours + top médicaments (graphiques dashboard)
router.get(
  '/analytics',
  asyncHandler((req, res) => {
    const seriesFor = (table) => {
      const rows = db
        .prepare(`SELECT date(createdAt) AS d, COUNT(*) AS n FROM ${table}
                   WHERE createdAt >= date('now', '-29 days') GROUP BY d ORDER BY d`)
        .all();
      const byDay = new Map(rows.map((r) => [r.d, r.n]));
      const out = [];
      for (let i = 29; i >= 0; i--) {
        const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
        out.push({ d, n: byDay.get(d) || 0 });
      }
      return out;
    };
    const topMedicines = db
      .prepare(
        `SELECT m.id, m.commercialName, COUNT(*) AS n
           FROM price_report pr JOIN medicine m ON m.id = pr.medicineId
          WHERE pr.status = 'ACTIVE'
          GROUP BY m.id ORDER BY n DESC LIMIT 8`
      )
      .all();
    res.json({
      series: {
        reports: seriesFor('price_report'),
        registrations: seriesFor('users'),
        comments: seriesFor('comment'),
        posts: seriesFor('post')
      },
      topMedicines
    });
  })
);

function csvEscape(v) {
  const s = String(v ?? '');
  return /[";\n]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s;
}
function sendCsv(res, filename, header, rows) {
  const body = '\ufeff' + [header.join(';'), ...rows.map((r) => r.map(csvEscape).join(';'))].join('\r\n') + '\r\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.send(body);
}

// GET /api/admin/export/prices.csv — export des relevés actifs (tableur)
router.get(
  '/export/prices.csv',
  asyncHandler((req, res) => {
    const rows = db
      .prepare(
        `SELECT pr.id, m.commercialName, m.activeIngredient, m.dosage, m.dosageUnit,
                p.name AS pharmacyName, c.name AS cityName, r.name AS regionName,
                pr.price, pr.currency, pr.priceType, pr.availability, pr.observedAt,
                pr.status, pr.trustScore, u.username AS author, pr.createdAt
           FROM price_report pr
           JOIN medicine m ON m.id = pr.medicineId
           JOIN pharmacy p ON p.id = pr.pharmacyId
           LEFT JOIN city c ON c.id = p.cityId
           LEFT JOIN region r ON r.id = p.regionId
           JOIN users u ON u.id = pr.authorId
          ORDER BY pr.observedAt DESC`
      )
      .all();
    const stamp = new Date().toISOString().slice(0, 10);
    sendCsv(res, `medilist-prix-${stamp}.csv`,
      ['id', 'medicament', 'principe_actif', 'dosage', 'unite', 'pharmacie', 'localite', 'region', 'prix', 'devise', 'type_prix', 'disponibilite', 'date_observation', 'statut', 'trust_score', 'auteur', 'cree_le'],
      rows.map((r) => [r.id, r.commercialName, r.activeIngredient, r.dosage, r.dosageUnit, r.pharmacyName, r.cityName, r.regionName, r.price, r.currency, r.priceType, r.availability, r.observedAt, r.status, r.trustScore, r.author, r.createdAt]));
  })
);

// GET /api/admin/export/users.csv — export des comptes (ADMIN uniquement)
router.get(
  '/export/users.csv',
  asyncHandler((req, res) => {
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.role, u.status, u.reputationScore, u.emailVerified,
                c.name AS cityName, u.createdAt, u.lastLoginAt
           FROM users u LEFT JOIN city c ON c.id = u.cityId
          ORDER BY u.createdAt DESC`
      )
      .all();
    const stamp = new Date().toISOString().slice(0, 10);
    sendCsv(res, `medilist-utilisateurs-${stamp}.csv`,
      ['id', 'pseudo', 'email', 'role', 'statut', 'reputation', 'email_verifie', 'localite', 'cree_le', 'derniere_connexion'],
      rows.map((r) => [r.id, r.username, r.email, r.role, r.status, r.reputationScore, r.emailVerified ? 'oui' : 'non', r.cityName, r.createdAt, r.lastLoginAt]));
  })
);

// --- Revendications de pharmacie (examen par un administrateur) ---
const ROLE_RANK_CLAIM = { MEMBER: 0, TRUSTED_CONTRIBUTOR: 1, HEALTH_PROFESSIONAL: 2, PHARMACY: 3, MODERATOR: 4, ADMIN: 5, SUPER_ADMIN: 6 };

router.get(
  '/pharmacy-claims',
  asyncHandler((req, res) => {
    const status = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN'].includes(req.query.status) ? req.query.status : 'PENDING';
    const claims = db
      .prepare(
        `SELECT c.id, c.pharmacyId, c.userId, c.message, c.status, c.reviewNote, c.createdAt, c.decidedAt,
                p.name AS pharmacyName, u.username, u.email, u.role AS userRole, u.createdAt AS userCreatedAt
           FROM pharmacy_claim c
           JOIN pharmacy p ON p.id = c.pharmacyId
           JOIN users u ON u.id = c.userId
          WHERE c.status = ?
          ORDER BY c.createdAt ASC`
      )
      .all(status);
    res.json({ claims });
  })
);

router.post(
  '/pharmacy-claims/:id/approve',
  asyncHandler(async (req, res) => {
    const id = intOrNull(req.params.id);
    const claim = db.prepare('SELECT * FROM pharmacy_claim WHERE id = ?').get(id);
    if (!claim || claim.status !== 'PENDING') return notFound(res, 'Revendication introuvable ou déjà traitée.');
    const pharmacy = db.prepare('SELECT id, name FROM pharmacy WHERE id = ?').get(claim.pharmacyId);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(claim.userId);
    // Membre actif avec rôle OWNER dans la pharmacie
    const existing = db
      .prepare('SELECT id FROM pharmacy_member WHERE pharmacyId = ? AND userId = ?')
      .get(claim.pharmacyId, claim.userId);
    if (existing) {
      db.prepare(`UPDATE pharmacy_member SET role = 'OWNER', status = 'ACTIVE', updatedAt = ? WHERE id = ?`).run(now(), existing.id);
    } else {
      db.prepare(`INSERT INTO pharmacy_member (pharmacyId, userId, role, status) VALUES (?,?, 'OWNER', 'ACTIVE')`)
        .run(claim.pharmacyId, claim.userId);
    }
    // Promotion du rôle global en PHARMACY s'il est inférieur (relu en base à chaque requête)
    if (user && (ROLE_RANK_CLAIM[user.role] ?? 0) < ROLE_RANK_CLAIM.PHARMACY) {
      db.prepare('UPDATE users SET role = ? WHERE id = ?').run('PHARMACY', user.id);
    }
    db.prepare(`UPDATE pharmacy_claim SET status = 'APPROVED', reviewedBy = ?, decidedAt = ? WHERE id = ?`)
      .run(req.user.id, now(), id);
    logAudit(req.user.id, 'PHARMACY_CLAIM_APPROVED', 'PHARMACY', claim.pharmacyId, { claimId: id, userId: claim.userId }, req);
    const nom = pharmacy?.name || 'votre pharmacie';
    createNotification(claim.userId, 'SYSTEM', '🏪 Revendication approuvée', `Vous gérez désormais la fiche « ${nom} ». Bienvenue dans l’espace pharmacie !`, 'PHARMACY', claim.pharmacyId);
    sendPushToUser(claim.userId, {
      title: '🏪 Revendication approuvée',
      body: `Vous gérez désormais la fiche « ${nom} ».`,
      url: '/espace-pharmacie'
    }).catch(() => {});
    res.json({ ok: true });
  })
);

router.post(
  '/pharmacy-claims/:id/reject',
  asyncHandler(async (req, res) => {
    const id = intOrNull(req.params.id);
    const claim = db.prepare('SELECT * FROM pharmacy_claim WHERE id = ?').get(id);
    if (!claim || claim.status !== 'PENDING') return notFound(res, 'Revendication introuvable ou déjà traitée.');
    const pharmacy = db.prepare('SELECT id, name FROM pharmacy WHERE id = ?').get(claim.pharmacyId);
    const note = clean(req.body.note, 500) || null;
    db.prepare(`UPDATE pharmacy_claim SET status = 'REJECTED', reviewedBy = ?, reviewNote = ?, decidedAt = ? WHERE id = ?`)
      .run(req.user.id, note, now(), id);
    logAudit(req.user.id, 'PHARMACY_CLAIM_REJECTED', 'PHARMACY', claim.pharmacyId, { claimId: id, userId: claim.userId, note }, req);
    const nom = pharmacy?.name || 'la pharmacie';
    createNotification(claim.userId, 'SYSTEM', '🏪 Revendication non retenue', `Votre demande pour « ${nom} » n’a pas été acceptée.${note ? ` Motif : ${note}` : ''} Vous pouvez présenter une nouvelle demande avec davantage d’informations.`, 'PHARMACY', claim.pharmacyId);
    sendPushToUser(claim.userId, {
      title: '🏪 Revendication non retenue',
      body: `Votre demande pour « ${nom} » n’a pas été acceptée.${note ? ` Motif : ${note}` : ''}`,
      url: `/pharmacies/${claim.pharmacyId}`
    }).catch(() => {});
    res.json({ ok: true });
  })
);

export default router;
