// Pharmacies : annuaire, fiche, gestion, vérification, revendication
import { Router } from 'express';
import { existsSync, mkdirSync, renameSync, unlinkSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { db, now, slugify, normalizeText, logAudit, haversineKm } from '../db.js';
import { authRequired, requireRole } from '../middleware/auth.js';
import { asyncHandler, paginate, badRequest, notFound, forbidden, clean, intOrNull } from './helpers.js';
import { pharmacyDetail, priceReportRows } from '../queries.js';
import { upload } from '../uploads.js';
import { PHARMACY_PHOTO_DIR } from './pharmacyPhotos.js';

mkdirSync(PHARMACY_PHOTO_DIR, { recursive: true });

const router = Router();
const PHOTO_MIME_EXT = { '.jpg': '.jpg', '.png': '.png', '.webp': '.webp' };

function pharmacyPhotoRow(r) {
  return {
    id: r.id,
    type: r.type,
    caption: r.caption || null,
    url: r.storageKey ? `/api/pharmacy-photos/${r.id}/file` : r.externalUrl,
    source: r.storageKey ? 'upload' : 'url',
    uploadedById: r.uploadedById,
    createdAt: r.createdAt
  };
}

function canManagePhotos(req, res, next) {
  const id = intOrNull(req.params.id);
  if (!id || !canManagePharmacy(req.user, id)) {
    return forbidden(res, 'Seuls les membres de cette pharmacie ou un administrateur peuvent gérer ses photos.');
  }
  next();
}

// GET /api/pharmacies — annuaire paginé et filtrable
router.get(
  '/',
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 20, 60);
    const where = [];
    const params = [];
    const q = normalizeText(req.query.q);
    if (q) {
      where.push('(LOWER(name) LIKE ? OR LOWER(address) LIKE ?)');
      params.push(`%${q.toLowerCase()}%`, `%${q.toLowerCase()}%`);
    }
    if (req.query.cityId) { where.push('cityId = ?'); params.push(intOrNull(req.query.cityId)); }
    if (req.query.regionId) { where.push('regionId = ?'); params.push(intOrNull(req.query.regionId)); }
    if (req.query.verified === '1') where.push("verificationStatus = 'VERIFIED'");

    // Géolocalisation facultative (?lat=&lng=&maxKm=) : distanceKm calculée, tri par distance
    // croissante et rayon maximal optionnel. Les coordonnées de l'utilisateur ne sont jamais
    // enregistrées : elles servent uniquement à ce calcul, le temps de la requête.
    const userLat = numOrNull(req.query.lat);
    const userLng = numOrNull(req.query.lng);
    const hasCoords =
      userLat != null && userLng != null && Math.abs(userLat) <= 90 && Math.abs(userLng) <= 180;
    const maxKmRaw = numOrNull(req.query.maxKm);
    const maxKm = maxKmRaw != null && maxKmRaw > 0 ? maxKmRaw : null;

    const toRow = (p) => {
      const raw = hasCoords ? haversineKm(userLat, userLng, p.latitude, p.longitude) : null;
      return {
        id: p.id,
        name: p.name,
        slug: p.slug,
        address: p.address,
        regionId: p.regionId,
        cityId: p.cityId,
        neighborhoodId: p.neighborhoodId,
        verificationStatus: p.verificationStatus,
        latitude: p.latitude,
        longitude: p.longitude,
        openingHours: p.openingHours,
        isDemo: p.isDemo,
        distanceKm: raw == null ? null : Math.round(raw * 10) / 10,
        stats: db
          .prepare(`SELECT COUNT(*) n, COALESCE(MIN(price),0) min FROM price_report WHERE pharmacyId=? AND status='ACTIVE'`)
          .get(p.id)
      };
    };

    let rows;
    let total;
    if (hasCoords) {
      let all = db
        .prepare(`SELECT * FROM pharmacy ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`)
        .all(...params)
        .map(toRow);
      if (maxKm != null) {
        // Avec un rayon, seules les pharmacies géolocalisées dans le périmètre sont retenues
        all = all.filter((p) => p.distanceKm != null && p.distanceKm <= maxKm);
      }
      // Tri par distance croissante ; les pharmacies sans coordonnées passent en fin de liste
      all.sort(
        (a, b) =>
          (a.distanceKm == null ? Infinity : a.distanceKm) - (b.distanceKm == null ? Infinity : b.distanceKm) ||
          a.name.localeCompare(b.name)
      );
      total = all.length;
      rows = all.slice(offset, offset + limit);
    } else {
      const sql = `SELECT * FROM pharmacy ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY CASE verificationStatus WHEN 'VERIFIED' THEN 0 ELSE 1 END, name LIMIT ? OFFSET ?`;
      rows = db.prepare(sql).all(...params, limit, offset).map(toRow);
      total = db
        .prepare(`SELECT COUNT(*) n FROM pharmacy ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`)
        .get(...params).n;
    }
    res.json({ pharmacies: rows, total, page, limit });
  })
);

// GET /api/pharmacies/:id
router.get(
  '/:id',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const lat = req.query.lat ? Number(req.query.lat) : null;
    const lng = req.query.lng ? Number(req.query.lng) : null;
    const data = pharmacyDetail(id, { userLat: lat, userLng: lng });
    if (!data) return notFound(res, 'Pharmacie introuvable.');
    res.json(data);
  })
);

// GET /api/pharmacies/:id/stats — statistiques (membres uniquement pour le détail privé)
router.get(
  '/:id/stats',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    if (!canManagePharmacy(req.user, id)) return forbidden(res);
    const prices = priceReportRows({ pharmacyId: id, status: 'ACTIVE', limit: 1000 });
    const byMedicine = new Map();
    for (const p of prices) {
      const key = p.medicineId;
      if (!byMedicine.has(key)) byMedicine.set(key, { medicineId: key, count: 0, min: p.price, max: p.price });
      const s = byMedicine.get(key);
      s.count++;
      s.min = Math.min(s.min, p.price);
      s.max = Math.max(s.max, p.price);
    }
    const reports = db
      .prepare(`SELECT COUNT(*) n FROM price_report WHERE pharmacyId = ?`).get(id).n;
    const confirmations = db
      .prepare(`SELECT COUNT(*) n FROM price_confirmation c JOIN price_report pr ON pr.id = c.priceReportId WHERE pr.pharmacyId = ?`).get(id).n;
    res.json({
      activePrices: prices.length,
      totalReports: reports,
      confirmations,
      byMedicine: [...byMedicine.values()],
      avgTrust: prices.length ? Math.round(prices.reduce((a, p) => a + p.trustScore, 0) / prices.length) : 0
    });
  })
);

// POST /api/pharmacies — création (ADMIN) ou revendication par un citoyen
router.post(
  '/',
  authRequired,
  asyncHandler((req, res) => {
    const name = clean(req.body.name, 150);
    if (!name) return badRequest(res, 'Le nom de la pharmacie est requis.');
    const cityId = intOrNull(req.body.cityId);
    if (!cityId) return badRequest(res, 'La ville est requise.');
    const slug = uniqueSlug('pharmacy', name);
    const created = db.prepare(
      `INSERT INTO pharmacy (name, slug, address, regionId, cityId, neighborhoodId, phone, email, latitude, longitude,
        openingHours, openingHoursSpecial, verificationStatus, description, createdAt, updatedAt)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'PENDING', ?, ?, ?)`
    ).run(
      name, slug, clean(req.body.address, 300) || null,
      db.prepare('SELECT regionId FROM city WHERE id = ?').get(cityId)?.regionId || null,
      cityId, intOrNull(req.body.neighborhoodId), clean(req.body.phone, 30) || null,
      clean(req.body.email, 120) || null, numOrNull(req.body.latitude), numOrNull(req.body.longitude),
      clean(req.body.openingHours, 200) || null, clean(req.body.openingHoursSpecial, 500) || null,
      clean(req.body.description, 2000) || null, now(), now()
    );
    const id = Number(created.lastInsertRowid);
    if (req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN') {
      db.prepare("UPDATE pharmacy SET verificationStatus='VERIFIED', updatedAt=? WHERE id=?").run(now(), id);
      db.prepare('INSERT INTO pharmacy_verification (pharmacyId, reviewedByUserId, status, verifiedAt, createdAt) VALUES (?,?,?,?,?)')
        .run(id, req.user.id, 'VERIFIED', now(), now());
    }
    db.prepare("INSERT INTO pharmacy_member (pharmacyId, userId, role, status) VALUES (?,?,?,'ACTIVE')")
      .run(id, req.user.id, req.user.role === 'ADMIN' || req.user.role === 'SUPER_ADMIN' ? 'MANAGER' : 'OWNER');
    if (!['ADMIN', 'SUPER_ADMIN', 'MODERATOR'].includes(req.user.role)) {
      db.prepare("UPDATE users SET role='PHARMACY', updatedAt=? WHERE id=?").run(now(), req.user.id);
    }
    logAudit(req.user.id, 'PHARMACY_CREATED', 'PHARMACY', id, { name }, req);
    res.status(201).json({ id, slug });
  })
);

// PUT /api/pharmacies/:id — gestion de la fiche (ADMIN ou membre OWNER/MANAGER)
router.put(
  '/:id',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    if (!canManagePharmacy(req.user, id)) return forbidden(res, 'Seuls le propriétaire, un manager ou un admin peuvent modifier cette fiche.');
    const p = db.prepare('SELECT * FROM pharmacy WHERE id = ?').get(id);
    if (!p) return notFound(res);
    const cityId = intOrNull(req.body.cityId) || p.cityId;
    db.prepare(
      `UPDATE pharmacy SET name=?, address=?, cityId=?, regionId=?, neighborhoodId=?, phone=?, email=?,
        latitude=?, longitude=?, openingHours=?, openingHoursSpecial=?, description=?, updatedAt=? WHERE id=?`
    ).run(
      clean(req.body.name, 150) || p.name,
      clean(req.body.address, 300) || p.address,
      cityId,
      db.prepare('SELECT regionId FROM city WHERE id = ?').get(cityId)?.regionId || p.regionId,
      intOrNull(req.body.neighborhoodId) ?? p.neighborhoodId,
      clean(req.body.phone, 30) || p.phone,
      clean(req.body.email, 120) || p.email,
      req.body.latitude === '' || req.body.latitude == null ? p.latitude : Number(req.body.latitude),
      req.body.longitude === '' || req.body.longitude == null ? p.longitude : Number(req.body.longitude),
      clean(req.body.openingHours, 200) || p.openingHours,
      Object.prototype.hasOwnProperty.call(req.body, 'openingHoursSpecial')
        ? (clean(req.body.openingHoursSpecial, 500) || null)
        : p.openingHoursSpecial,
      clean(req.body.description, 2000) || p.description,
      now(), id
    );
    logAudit(req.user.id, 'PHARMACY_UPDATED', 'PHARMACY', id, null, req);
    res.json({ ok: true });
  })
);

// POST /api/pharmacies/:id/verification — décision de vérification (ADMIN)
router.post(
  '/:id/verification',
  requireRole('ADMIN', 'SUPER_ADMIN'),
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const status = clean(req.body.status, 20);
    if (!['VERIFIED', 'REJECTED', 'SUSPENDED', 'PENDING'].includes(status)) return badRequest(res, 'Statut invalide.');
    db.prepare('UPDATE pharmacy SET verificationStatus=?, updatedAt=? WHERE id=?').run(status, now(), id);
    db.prepare(
      'INSERT INTO pharmacy_verification (pharmacyId, reviewedByUserId, status, notes, verifiedAt, createdAt) VALUES (?,?,?,?,?,?)'
    ).run(id, req.user.id, status, clean(req.body.notes, 1000) || null, status === 'VERIFIED' ? now() : null, now());
    logAudit(req.user.id, 'PHARMACY_VERIFIED', 'PHARMACY', id, { status }, req);
    res.json({ ok: true });
  })
);

// GET /api/pharmacies/:id/members
router.get(
  '/:id/members',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const members = db
      .prepare(
        `SELECT pm.id, pm.role, pm.status, pm.createdAt, u.id AS userId, u.username, u.avatarUrl
         FROM pharmacy_member pm JOIN users u ON u.id = pm.userId WHERE pm.pharmacyId = ?`
      )
      .all(id);
    res.json({ members, canManage: canManagePharmacy(req.user, id) });
  })
);

// --- Revendication de pharmacie : le responsable demande la gestion de sa fiche ---
router.post(
  '/:id/claims',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const pharmacy = db.prepare('SELECT id, name FROM pharmacy WHERE id = ?').get(id);
    if (!pharmacy) return notFound(res, 'Pharmacie introuvable.');
    const member = db
      .prepare(`SELECT id FROM pharmacy_member WHERE pharmacyId = ? AND userId = ? AND status = 'ACTIVE'`)
      .get(id, req.user.id);
    if (member) return res.status(409).json({ error: 'Vous gérez déjà cette pharmacie.' });
    const pending = db
      .prepare(`SELECT id FROM pharmacy_claim WHERE pharmacyId = ? AND userId = ? AND status = 'PENDING'`)
      .get(id, req.user.id);
    if (pending) return res.status(409).json({ error: 'Une revendication est déjà en cours d’examen pour cette pharmacie.' });
    const message = clean(req.body.message, 500) || null;
    const created = db
      .prepare(`INSERT INTO pharmacy_claim (pharmacyId, userId, message, status, createdAt) VALUES (?,?,?,'PENDING',?)`)
      .run(id, req.user.id, message, now());
    logAudit(req.user.id, 'PHARMACY_CLAIM_CREATED', 'PHARMACY', id, { claimId: Number(created.lastInsertRowid) }, req);
    res.status(201).json({ claim: { id: Number(created.lastInsertRowid), pharmacyId: id, status: 'PENDING', message } });
  })
);

router.get(
  '/:id/my-claim',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const member = db
      .prepare(`SELECT role FROM pharmacy_member WHERE pharmacyId = ? AND userId = ? AND status = 'ACTIVE'`)
      .get(id, req.user.id);
    const claim = db
      .prepare('SELECT * FROM pharmacy_claim WHERE pharmacyId = ? AND userId = ? ORDER BY id DESC LIMIT 1')
      .get(id, req.user.id);
    res.json({ memberRole: member?.role || null, canManage: canManagePharmacy(req.user, id), claim: claim || null });
  })
);

router.delete(
  '/:id/my-claim',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    db.prepare(`UPDATE pharmacy_claim SET status = 'WITHDRAWN', decidedAt = ? WHERE pharmacyId = ? AND userId = ? AND status = 'PENDING'`)
      .run(now(), id, req.user.id);
    res.json({ ok: true });
  })
);

// POST /api/pharmacies/:id/members — ajouter un membre
router.post(
  '/:id/members',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    if (!canManagePharmacy(req.user, id)) return forbidden(res);
    const username = clean(req.body.username, 60).toLowerCase();
    const role = ['OWNER', 'MANAGER', 'STAFF'].includes(req.body.role) ? req.body.role : 'STAFF';
    const user = db.prepare('SELECT * FROM users WHERE lower(username) = ?').get(username);
    if (!user) return notFound(res, 'Utilisateur introuvable.');
    db.prepare('INSERT OR IGNORE INTO pharmacy_member (pharmacyId, userId, role, status) VALUES (?,?,?,"ACTIVE")').run(id, user.id, role);
    logAudit(req.user.id, 'PHARMACY_MEMBER_ADDED', 'PHARMACY', id, { userId: user.id, role }, req);
    res.json({ ok: true });
  })
);

router.delete(
  '/:id/members/:memberId',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const memberId = intOrNull(req.params.memberId);
    if (!canManagePharmacy(req.user, id)) return forbidden(res);
    db.prepare('UPDATE pharmacy_member SET status="REMOVED", updatedAt=? WHERE id=? AND pharmacyId=?').run(now(), memberId, id);
    res.json({ ok: true });
  })
);

function canManagePharmacy(user, pharmacyId) {
  if (!user) return false;
  if (['ADMIN', 'SUPER_ADMIN'].includes(user.role)) return true;
  const member = db
    .prepare(`SELECT role FROM pharmacy_member WHERE pharmacyId=? AND userId=? AND status='ACTIVE'`)
    .get(pharmacyId, user.id);
  return !!member && ['OWNER', 'MANAGER'].includes(member.role);
}

function numOrNull(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function uniqueSlug(table, name) {
  let base = slugify(name);
  let slug = base;
  let i = 1;
  while (db.prepare(`SELECT id FROM ${table} WHERE slug = ?`).get(slug)) {
    slug = `${base}-${++i}`;
  }
  return slug;
}


// GET /api/pharmacies/:id/photos — galerie publique (devanture, intérieur…)
router.get(
  '/:id/photos',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const pharm = db.prepare('SELECT id FROM pharmacy WHERE id = ?').get(id);
    if (!pharm) return notFound(res, 'Pharmacie introuvable.');
    const rows = db.prepare('SELECT * FROM pharmacy_photo WHERE pharmacyId = ? ORDER BY id').all(id);
    res.json({ photos: rows.map(pharmacyPhotoRow) });
  })
);

// POST /api/pharmacies/:id/photos — ajout d'une photo : fichier téléversé OU
// URL externe (p. ex. photo reprise de la fiche Google Maps de la pharmacie).
// Réservé aux membres actifs de la pharmacie et aux ADMIN/SUPER_ADMIN.
router.post(
  '/:id/photos',
  authRequired,
  canManagePhotos,
  upload.single('photo'),
  asyncHandler(async (req, res) => {
    const id = intOrNull(req.params.id);
    const type = ['FRONT', 'INTERIOR', 'OTHER'].includes(req.body.type) ? req.body.type : 'FRONT';
    const caption = clean(req.body.caption, 200) || null;
    const externalUrl = clean(req.body.externalUrl, 500);
    let storageKey = null;
    let extUrl = null;

    if (req.file) {
      const ext = PHOTO_MIME_EXT[extname(req.file.filename)] || '.jpg';
      storageKey = `${randomUUID()}${ext}`;
      renameSync(req.file.path, join(PHARMACY_PHOTO_DIR, storageKey));
    } else if (externalUrl) {
      if (!/^https?:\/\/[^\s]+$/.test(externalUrl)) {
        return badRequest(res, 'URL de photo invalide (http/https requis).');
      }
      extUrl = externalUrl;
    } else {
      return badRequest(res, 'Ajoutez un fichier photo ou l’URL d’une photo (ex. depuis Google Maps).');
    }

    const created = db.prepare(
      'INSERT INTO pharmacy_photo (pharmacyId, type, caption, storageKey, externalUrl, uploadedById, createdAt) VALUES (?,?,?,?,?,?,?)'
    ).run(id, type, caption, storageKey, extUrl, req.user.id, now());
    const row = db.prepare('SELECT * FROM pharmacy_photo WHERE id = ?').get(Number(created.lastInsertRowid));
    logAudit(req.user.id, 'PHARMACY_PHOTO_ADDED', 'PHARMACY', id, { type, source: storageKey ? 'upload' : 'url' }, req);
    res.status(201).json({ photo: pharmacyPhotoRow(row) });
  })
);

// DELETE /api/pharmacies/:id/photos/:photoId — retrait d'une photo
router.delete(
  '/:id/photos/:photoId',
  authRequired,
  canManagePhotos,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const photoId = intOrNull(req.params.photoId);
    const photo = db.prepare('SELECT * FROM pharmacy_photo WHERE id = ? AND pharmacyId = ?').get(photoId, id);
    if (!photo) return notFound(res, 'Photo introuvable.');
    if (photo.storageKey) {
      try {
        const p = join(PHARMACY_PHOTO_DIR, basename(photo.storageKey));
        if (existsSync(p)) unlinkSync(p);
      } catch { /* nettoyage best-effort */ }
    }
    db.prepare('DELETE FROM pharmacy_photo WHERE id = ?').run(photoId);
    logAudit(req.user.id, 'PHARMACY_PHOTO_REMOVED', 'PHARMACY', id, { photoId }, req);
    res.json({ ok: true });
  })
);

// GET /api/pharmacies/:id/qr.png — QR code à imprimer menant à la fiche publique
router.get(
  '/:id/qr.png',
  asyncHandler(async (req, res) => {
    const id = intOrNull(req.params.id);
    const pharm = db.prepare('SELECT id FROM pharmacy WHERE id = ?').get(id);
    if (!pharm) return notFound(res, 'Pharmacie introuvable.');
    const base = (process.env.APP_URL || '').replace(/\/+$/, '') || `${req.protocol}://${req.get('host')}`;
    const png = await QRCode.toBuffer(`${base}/pharmacies/${id}`, { width: 512, margin: 2 });
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(png);
  })
);

export default router;
