// Géographie du Cameroun : régions, villes, quartiers
import { Router } from 'express';
import { db, now, slugify, logAudit } from '../db.js';
import { requireRole } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound, clean, intOrNull } from './helpers.js';

const router = Router();

// GET /api/regions — liste des régions avec leurs villes
router.get(
  '/regions',
  asyncHandler((req, res) => {
    const regions = db.prepare('SELECT * FROM region ORDER BY name').all();
    const cities = db.prepare('SELECT * FROM city ORDER BY name').all();
    res.json({
      regions: regions.map((r) => ({ ...r, cities: cities.filter((c) => c.regionId === r.id) }))
    });
  })
);

// GET /api/cities?regionId=
router.get(
  '/cities',
  asyncHandler((req, res) => {
    const regionId = intOrNull(req.query.regionId);
    const rows = regionId
      ? db.prepare('SELECT * FROM city WHERE regionId=? ORDER BY name').all(regionId)
      : db.prepare('SELECT * FROM city ORDER BY name').all();
    res.json({ cities: rows });
  })
);

// GET /api/neighborhoods?cityId=
router.get(
  '/neighborhoods',
  asyncHandler((req, res) => {
    const cityId = intOrNull(req.query.cityId);
    if (!cityId) return badRequest(res, 'cityId requis.');
    const rows = db.prepare('SELECT * FROM neighborhood WHERE cityId=? ORDER BY name').all(cityId);
    res.json({ neighborhoods: rows });
  })
);

// --- Administration ----------------------------------------------------------

router.post(
  '/regions',
  requireRole('ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const name = clean(req.body.name, 100);
    const code = clean(req.body.code, 20).toUpperCase();
    if (!name || !code) return badRequest(res, 'Nom et code requis.');
    const created = db.prepare('INSERT INTO region (name, code) VALUES (?,?)').run(name, code);
    logAudit(req.user.id, 'REGION_CREATED', 'REGION', Number(created.lastInsertRowid), { name, code }, req);
    res.status(201).json({ id: Number(created.lastInsertRowid) });
  })
);

router.post(
  '/cities',
  requireRole('ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const name = clean(req.body.name, 100);
    const regionId = intOrNull(req.body.regionId);
    if (!name || !regionId) return badRequest(res, 'Nom et région requis.');
    const created = db.prepare('INSERT INTO city (regionId, name, slug, latitude, longitude) VALUES (?,?,?,?,?)')
      .run(regionId, name, slugify(name), numOrNull(req.body.latitude), numOrNull(req.body.longitude));
    logAudit(req.user.id, 'CITY_CREATED', 'CITY', Number(created.lastInsertRowid), { name, regionId }, req);
    res.status(201).json({ id: Number(created.lastInsertRowid) });
  })
);

router.post(
  '/neighborhoods',
  requireRole('ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const name = clean(req.body.name, 100);
    const cityId = intOrNull(req.body.cityId);
    if (!name || !cityId) return badRequest(res, 'Nom et ville requis.');
    const created = db.prepare('INSERT INTO neighborhood (cityId, name, slug, latitude, longitude) VALUES (?,?,?,?,?)')
      .run(cityId, name, slugify(name), numOrNull(req.body.latitude), numOrNull(req.body.longitude));
    logAudit(req.user.id, 'NEIGHBORHOOD_CREATED', 'NEIGHBORHOOD', Number(created.lastInsertRowid), { name, cityId }, req);
    res.status(201).json({ id: Number(created.lastInsertRowid) });
  })
);

function numOrNull(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export default router;
