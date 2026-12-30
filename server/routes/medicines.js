// Médicaments : recherche, fiche, aliases, suivi, administration
import { Router } from 'express';
import { db, now, normalizeText, slugify, logAudit, getConfig } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, paginate, badRequest, notFound, clean, intOrNull } from './helpers.js';
import { searchMedicines, medicineWithPrices, similarReports } from '../queries.js';
import { createNotification } from '../notify.js';

const router = Router();

// GET /api/medicines — recherche insensible à la casse, aux accents, partielle, paginée
router.get(
  '/',
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 20, 50);
    const q = clean(req.query.q, 100);
    const { rows, total } = searchMedicines(q, { limit, offset });
    const decorated = rows.map((m) => {
      const stats = db
        .prepare(
          `SELECT COUNT(*) n, MIN(price) min, MAX(price) max FROM price_report WHERE medicineId = ? AND status='ACTIVE'`
        )
        .get(m.id);
      return {
        id: m.id,
        commercialName: m.commercialName,
        activeIngredient: m.activeIngredient,
        dosage: m.dosage,
        dosageUnit: m.dosageUnit,
        pharmaceuticalForm: m.pharmaceuticalForm,
        packageQuantity: m.packageQuantity,
        packageUnit: m.packageUnit,
        isGeneric: m.isGeneric,
        status: m.status,
        isDemo: m.isDemo,
        minPrice: stats.min,
        reportCount: stats.n
      };
    });
    res.json({ medicines: decorated, total, page, limit });
  })
);

// GET /api/medicines/autocomplete
router.get(
  '/autocomplete',
  asyncHandler((req, res) => {
    const { rows } = searchMedicines(clean(req.query.q, 100), { limit: 8 });
    res.json({ suggestions: rows.map((m) => ({ id: m.id, label: medicineLabel(m) })) });
  })
);

// GET /api/medicines/:id — fiche complète
router.get(
  '/:id',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    if (!id) return badRequest(res, 'Identifiant invalide.');
    const data = medicineWithPrices(id, {
      user: req.user || null,
      sort: clean(req.query.sort, 20) || 'price_asc',
      priceType: clean(req.query.priceType, 20) || 'ALL',
      cityId: intOrNull(req.query.cityId)
    });
    if (!data) return notFound(res, 'Médicament introuvable.');
    res.json(data);
  })
);

// GET /api/medicines/:id/similar — détection de doublons avant publication
router.get(
  '/:id/similar',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const pharmacyId = intOrNull(req.query.pharmacyId);
    const observedAt = clean(req.query.observedAt, 30) || now();
    if (!id || !pharmacyId) return badRequest(res, 'medicineId et pharmacyId requis.');
    const rows = similarReports({ medicineId: id, pharmacyId, observedAt });
    res.json({ similar: rows, hint: rows.length ? 'Un relevé similaire existe déjà. Voulez-vous ajouter une nouvelle observation ?' : null });
  })
);

// POST /api/medicines/:id/follow — suivre un médicament
router.post(
  '/:id/follow',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const med = db.prepare('SELECT id FROM medicine WHERE id = ?').get(id);
    if (!med) return notFound(res);
    db.prepare('INSERT OR IGNORE INTO medicine_follow (userId, medicineId) VALUES (?,?)').run(req.user.id, id);
    res.json({ followed: true });
  })
);

router.delete(
  '/:id/follow',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    db.prepare('DELETE FROM medicine_follow WHERE userId = ? AND medicineId = ?').run(req.user.id, id);
    res.json({ followed: false });
  })
);

// --- Administration (ADMIN / SUPER_ADMIN) -----------------------------------

router.post(
  '/',
  requireRole('ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const m = validateMedicineBody(req.body);
    if (m.error) return badRequest(res, m.error);
    const created = db.prepare(
      `INSERT INTO medicine (commercialName, activeIngredient, dosage, dosageUnit, pharmaceuticalForm, packageQuantity, packageUnit,
        manufacturer, categoryId, isGeneric, description, status, createdAt, updatedAt)
       VALUES (?,?,?,?,?,?,?,?,?,?,?, 'ACTIVE', ?, ?)`
    ).run(m.data.commercialName, m.data.activeIngredient, m.data.dosage, m.data.dosageUnit, m.data.pharmaceuticalForm,
      m.data.packageQuantity, m.data.packageUnit, m.data.manufacturer, m.data.categoryId, m.data.isGeneric ? 1 : 0,
      m.data.description, now(), now());
    const id = Number(created.lastInsertRowid);
    insertAliases(id, m.data.aliases);
    logAudit(req.user.id, 'MEDICINE_CREATED', 'MEDICINE', id, m.data, req);
    res.status(201).json({ id });
  })
);

router.put(
  '/:id',
  requireRole('ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const med = db.prepare('SELECT * FROM medicine WHERE id = ?').get(id);
    if (!med) return notFound(res);
    const m = validateMedicineBody(req.body);
    if (m.error) return badRequest(res, m.error);
    db.prepare(
      `UPDATE medicine SET commercialName=?, activeIngredient=?, dosage=?, dosageUnit=?, pharmaceuticalForm=?, packageQuantity=?,
        packageUnit=?, manufacturer=?, categoryId=?, isGeneric=?, description=?, updatedAt=? WHERE id=?`
    ).run(m.data.commercialName, m.data.activeIngredient, m.data.dosage, m.data.dosageUnit, m.data.pharmaceuticalForm,
      m.data.packageQuantity, m.data.packageUnit, m.data.manufacturer, m.data.categoryId, m.data.isGeneric ? 1 : 0,
      m.data.description, now(), id);
    db.prepare('DELETE FROM medicine_alias WHERE medicineId = ?').run(id);
    insertAliases(id, m.data.aliases);
    logAudit(req.user.id, 'MEDICINE_UPDATED', 'MEDICINE', id, m.data, req);
    res.json({ ok: true });
  })
);

router.delete(
  '/:id',
  requireRole('ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    db.prepare("UPDATE medicine SET status='DELETED', updatedAt=? WHERE id=?").run(now(), id);
    logAudit(req.user.id, 'MEDICINE_DELETED', 'MEDICINE', id, null, req);
    res.json({ ok: true });
  })
);

function validateMedicineBody(body) {
  const commercialName = clean(body.commercialName, 200);
  if (!commercialName) return { error: 'Le nom commercial est requis.' };
  const dosage = body.dosage === '' || body.dosage == null ? null : Number(body.dosage);
  const packageQuantity = body.packageQuantity === '' || body.packageQuantity == null ? null : intOrNull(body.packageQuantity);
  const data = {
    commercialName,
    activeIngredient: clean(body.activeIngredient, 200) || null,
    dosage: dosage != null && !isNaN(dosage) ? dosage : null,
    dosageUnit: clean(body.dosageUnit, 20) || null,
    pharmaceuticalForm: clean(body.pharmaceuticalForm, 60) || null,
    packageQuantity,
    packageUnit: clean(body.packageUnit, 20) || null,
    manufacturer: clean(body.manufacturer, 120) || null,
    categoryId: intOrNull(body.categoryId),
    isGeneric: !!body.isGeneric,
    description: clean(body.description, 2000) || null,
    aliases: Array.isArray(body.aliases) ? body.aliases.map((a) => clean(a, 200)).filter(Boolean).slice(0, 20) : []
  };
  return { data };
}

function insertAliases(medicineId, aliases) {
  const stmt = db.prepare('INSERT INTO medicine_alias (medicineId, alias, normalizedAlias) VALUES (?,?,?)');
  for (const a of aliases) stmt.run(medicineId, a, normalizeText(a));
}

export function medicineLabel(m) {
  const parts = [m.commercialName];
  if (m.activeIngredient) parts.push(m.activeIngredient);
  if (m.dosage != null) parts.push(`${m.dosage} ${m.dosageUnit || ''}`.trim());
  if (m.pharmaceuticalForm) parts.push(m.pharmaceuticalForm);
  if (m.packageQuantity) parts.push(`${m.packageQuantity} ${m.packageUnit || ''}`.trim());
  return parts.join(' — ');
}

export default router;
