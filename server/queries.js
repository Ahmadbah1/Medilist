// Requêtes réutilisables (prix, publications, commentaires, recherche)
import { db, normalizeText, haversineKm } from './db.js';
import { authorLevel, freshnessLabel, trustLevel } from './trust.js';

const PRICE_SELECT = `
  SELECT pr.*,
         p.name AS pharmacyName, p.slug AS pharmacySlug, p.verificationStatus AS pharmacyVerificationStatus,
         p.latitude AS pharmacyLat, p.longitude AS pharmacyLng, p.cityId AS pharmacyCityId,
         r.name AS regionName, c.name AS cityName, n.name AS neighborhoodName,
         u.username AS authorUsername, u.reputationScore AS authorReputation, u.role AS authorRole
  FROM price_report pr
  JOIN pharmacy p ON p.id = pr.pharmacyId
  LEFT JOIN region r ON r.id = p.regionId
  LEFT JOIN city c ON c.id = p.cityId
  LEFT JOIN neighborhood n ON n.id = p.neighborhoodId
  JOIN users u ON u.id = pr.authorId
`;

export function priceReportRows(filters = {}) {
  const where = [];
  const params = [];
  if (filters.medicineId) { where.push('pr.medicineId = ?'); params.push(filters.medicineId); }
  if (filters.pharmacyId) { where.push('pr.pharmacyId = ?'); params.push(filters.pharmacyId); }
  if (filters.authorId) { where.push('pr.authorId = ?'); params.push(filters.authorId); }
  if (filters.cityId) { where.push('p.cityId = ?'); params.push(filters.cityId); }
  if (filters.priceType && filters.priceType !== 'ALL') { where.push('pr.priceType = ?'); params.push(filters.priceType); }
  if (filters.availability && filters.availability !== 'ALL') { where.push('pr.availability = ?'); params.push(filters.availability); }
  if (filters.status) {
    if (Array.isArray(filters.status)) {
      where.push(`pr.status IN (${filters.status.map(() => '?').join(',')})`);
      params.push(...filters.status);
    } else {
      where.push('pr.status = ?'); params.push(filters.status);
    }
  }
  if (filters.excludeId) { where.push('pr.id != ?'); params.push(filters.excludeId); }
  if (filters.pharmacyVerified === true) { where.push("p.verificationStatus = 'VERIFIED'"); }

  let sql = PRICE_SELECT;
  if (where.length) sql += ' WHERE ' + where.join(' AND ');

  const sort = filters.sort || 'price_asc';
  const orderMap = {
    price_asc: 'pr.price ASC',
    price_desc: 'pr.price DESC',
    recent: 'pr.observedAt DESC',
    trust: 'pr.trustScore DESC',
    confirmations: 'confirmations DESC',
    freshness: "CASE WHEN pr.observedAt >= datetime('now','-14 days') THEN 0 ELSE 1 END, pr.observedAt DESC"
  };
  sql += ' ORDER BY ' + (orderMap[sort] || orderMap.price_asc);

  if (filters.limit) { sql += ' LIMIT ?'; params.push(filters.limit); }
  if (filters.offset) { sql += ' OFFSET ?'; params.push(filters.offset); }

  const rows = db.prepare(sql).all(...params).map(decoratePrice);
  return rows;
}

export function decoratePrice(row) {
  const confirmations = db
    .prepare('SELECT COUNT(*) n, COALESCE(SUM(weight),0) w FROM price_confirmation WHERE priceReportId = ?')
    .get(row.id);
  const proof = db
    .prepare("SELECT * FROM price_report_proof WHERE priceReportId = ? AND status IN ('PENDING','ACCEPTED') ORDER BY id DESC LIMIT 1")
    .get(row.id);
  const level = authorLevel({ id: row.authorId, role: row.authorRole, createdAt: row.createdAt, reputationScore: row.authorReputation });
  const med = db.prepare('SELECT commercialName, dosage, dosageUnit, pharmaceuticalForm, packageQuantity, packageUnit FROM medicine WHERE id = ?').get(row.medicineId);
  return {
    ...row,
    medicineName: med?.commercialName || null,
    medicineDosage: med?.dosage ?? null,
    medicineDosageUnit: med?.dosageUnit || null,
    medicineForm: med?.pharmaceuticalForm || null,
    confirmations: confirmations.n,
    confirmationWeight: Number(confirmations.w) || 0,
    proof: proof
      ? { id: proof.id, type: proof.type, status: proof.status, url: `/api/proofs/${proof.id}/file` }
      : null,
    authorLevel: level,
    freshness: freshnessLabel(row.observedAt),
    trust: trustLevel(row.trustScore)
  };
}

export function priceStats(medicineId, cityId = null) {
  const rows = priceReportRows({ medicineId, cityId, status: 'ACTIVE', limit: 5000 });
  if (!rows.length) return { count: 0, min: null, max: null, avg: null, median: null };
  const prices = rows.map((r) => r.price).sort((a, b) => a - b);
  const sum = prices.reduce((a, b) => a + b, 0);
  const median =
    prices.length % 2 ? prices[(prices.length - 1) / 2] : (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2;
  return {
    count: prices.length,
    min: prices[0],
    max: prices[prices.length - 1],
    avg: Math.round(sum / prices.length),
    median: Math.round(median)
  };
}

export function searchMedicines(q, { limit = 20, offset = 0, includeInactive = false } = {}) {
  const query = normalizeText(q);
  if (!query) {
    const rows = db
      .prepare(`SELECT * FROM medicine ${includeInactive ? '' : "WHERE status = 'ACTIVE'"} ORDER BY commercialName LIMIT ? OFFSET ?`)
      .all(limit, offset);
    return { rows, total: db.prepare(`SELECT COUNT(*) n FROM medicine ${includeInactive ? '' : "WHERE status = 'ACTIVE'"}`).get().n };
  }
  const all = db
    .prepare(`SELECT * FROM medicine ${includeInactive ? '' : "WHERE status = 'ACTIVE'"}`)
    .all();
  const aliases = db.prepare('SELECT medicineId, normalizedAlias FROM medicine_alias').all();
  const aliasMap = new Map();
  for (const a of aliases) {
    if (!aliasMap.has(a.medicineId)) aliasMap.set(a.medicineId, []);
    aliasMap.get(a.medicineId).push(a.normalizedAlias);
  }
  const scored = [];
  for (const m of all) {
    const hay = [
      normalizeText(m.commercialName),
      normalizeText(m.activeIngredient),
      normalizeText(m.manufacturer),
      ...(aliasMap.get(m.id) || [])
    ];
    let score = 0;
    for (const h of hay) {
      if (!h) continue;
      if (h === query) { score = Math.max(score, 100); }
      else if (h.startsWith(query)) { score = Math.max(score, 80); }
      else if (h.includes(query)) { score = Math.max(score, 60); }
      else {
        // correspondance par mots (tolérante à l'ordre)
        const words = query.split(' ').filter(Boolean);
        if (words.length > 1 && words.every((w) => h.includes(w))) score = Math.max(score, 50);
      }
    }
    if (score > 0) scored.push({ m, score });
  }
  scored.sort((a, b) => b.score - a.score || a.m.commercialName.localeCompare(b.m.commercialName));
  const total = scored.length;
  const rows = scored.slice(offset, offset + limit).map((s) => s.m);
  return { rows, total };
}

export function medicineWithPrices(id, { user = null, sort = 'price_asc', priceType = 'ALL', cityId = null } = {}) {
  const medicine = db.prepare('SELECT * FROM medicine WHERE id = ?').get(id);
  if (!medicine) return null;
  const prices = priceReportRows({
    medicineId: id,
    status: 'ACTIVE',
    sort,
    priceType,
    cityId,
    limit: 1000
  });
  const stats = priceStats(id, cityId);
  const category = medicine.categoryId
    ? db.prepare('SELECT * FROM medicine_category WHERE id = ?').get(medicine.categoryId)
    : null;
  const aliases = db.prepare('SELECT alias FROM medicine_alias WHERE medicineId = ?').all(id);
  const followed = user
    ? !!db.prepare('SELECT id FROM medicine_follow WHERE userId = ? AND medicineId = ?').get(user.id, id)
    : false;
  const priceHistory = db
    .prepare("SELECT pr.*, p.name AS pharmacyName FROM price_report pr JOIN pharmacy p ON p.id = pr.pharmacyId WHERE pr.medicineId = ? ORDER BY pr.observedAt DESC LIMIT 200")
    .all(id);
  return { medicine, category, aliases: aliases.map((a) => a.alias), prices, stats, followed, priceHistory };
}

export function postRows({ status = 'PUBLISHED', authorId = null, type = null, medicineId = null, limit = 20, offset = 0, sort = 'recent' } = {}) {
  const where = [];
  const params = [];
  if (status) {
    if (Array.isArray(status)) {
      where.push(`po.status IN (${status.map(() => '?').join(',')})`);
      params.push(...status);
    } else {
      where.push('po.status = ?'); params.push(status);
    }
  }
  if (authorId) { where.push('po.authorId = ?'); params.push(authorId); }
  if (type) { where.push('po.type = ?'); params.push(type); }
  if (medicineId) { where.push('po.medicineId = ?'); params.push(medicineId); }
  const sql = `
    SELECT po.*, u.username AS authorUsername, u.reputationScore AS authorReputation, u.role AS authorRole, u.createdAt AS authorCreatedAt,
           m.commercialName AS medicineName, m.dosage AS medicineDosage, m.dosageUnit AS medicineDosageUnit,
           m.pharmaceuticalForm AS medicineForm, m.packageQuantity AS medicineQty, m.packageUnit AS medicineUnit,
           (SELECT COUNT(*) FROM post_vote v WHERE v.postId = po.id AND v.type = 'UPVOTE') AS upvotes,
           (SELECT COUNT(*) FROM post_vote v WHERE v.postId = po.id AND v.type = 'DOWNVOTE') AS downvotes,
           (SELECT COUNT(*) FROM comment cm WHERE cm.postId = po.id AND cm.status = 'PUBLISHED') AS commentCount,
           (SELECT COUNT(*) FROM saved_post sp WHERE sp.postId = po.id) AS saveCount
    FROM post po
    JOIN users u ON u.id = po.authorId
    LEFT JOIN medicine m ON m.id = po.medicineId
    ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
    ORDER BY ${sort === 'votes' ? '(upvotes - downvotes) DESC' : 'po.createdAt DESC'}
    LIMIT ? OFFSET ?
  `;
  params.push(limit, offset);
  const rows = db.prepare(sql).all(...params).map((r) => ({ ...r, authorLevel: authorLevel({ id: r.authorId, role: r.authorRole, createdAt: r.authorCreatedAt }) }));
  const total = db
    .prepare(`SELECT COUNT(*) n FROM post po ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`)
    .get(...params.slice(0, params.length - 2)).n;
  return { rows, total };
}

export function commentTree(postId) {
  const rows = db
    .prepare(
      `SELECT cm.*, u.username AS authorUsername, u.reputationScore AS authorReputation, u.role AS authorRole, u.createdAt AS authorCreatedAt,
              (SELECT COUNT(*) FROM comment_vote v WHERE v.commentId = cm.id AND v.type = 'UPVOTE') AS upvotes,
              (SELECT COUNT(*) FROM comment_vote v WHERE v.commentId = cm.id AND v.type = 'DOWNVOTE') AS downvotes
       FROM comment cm JOIN users u ON u.id = cm.authorId
       WHERE cm.postId = ? AND cm.status = 'PUBLISHED'
       ORDER BY cm.createdAt ASC`
    )
    .all(postId);
  const byId = new Map();
  for (const r of rows) {
    r.authorLevel = authorLevel({ id: r.authorId, role: r.authorRole, createdAt: r.authorCreatedAt });
    r.replies = [];
    byId.set(r.id, r);
  }
  const roots = [];
  for (const r of rows) {
    if (r.parentCommentId && byId.has(r.parentCommentId) && depth(r, byId) < 5) {
      byId.get(r.parentCommentId).replies.push(r);
    } else {
      roots.push(r);
    }
  }
  return roots;
}

function depth(r, byId) {
  let d = 0;
  let cur = r;
  while (cur.parentCommentId && byId.has(cur.parentCommentId)) {
    d++;
    cur = byId.get(cur.parentCommentId);
    if (d > 20) break;
  }
  return d;
}

export function userVote(postId, userId) {
  return db.prepare('SELECT type FROM post_vote WHERE postId = ? AND userId = ?').get(postId, userId)?.type || null;
}
export function userCommentVote(commentId, userId) {
  return db.prepare('SELECT type FROM comment_vote WHERE commentId = ? AND userId = ?').get(commentId, userId)?.type || null;
}

export function pharmacyDetail(id, { userLat = null, userLng = null } = {}) {
  const pharmacy = db.prepare('SELECT * FROM pharmacy WHERE id = ?').get(id);
  if (!pharmacy) return null;
  const region = pharmacy.regionId ? db.prepare('SELECT * FROM region WHERE id = ?').get(pharmacy.regionId) : null;
  const city = pharmacy.cityId ? db.prepare('SELECT * FROM city WHERE id = ?').get(pharmacy.cityId) : null;
  const neighborhood = pharmacy.neighborhoodId ? db.prepare('SELECT * FROM neighborhood WHERE id = ?').get(pharmacy.neighborhoodId) : null;
  const distance = haversineKm(userLat, userLng, pharmacy.latitude, pharmacy.longitude);
  const prices = priceReportRows({ pharmacyId: id, status: 'ACTIVE', limit: 100 });
  const stats = db
    .prepare(`SELECT COUNT(*) n, COALESCE(AVG(price),0) avg FROM price_report WHERE pharmacyId = ? AND status='ACTIVE'`)
    .get(id);
  const photos = db.prepare('SELECT * FROM pharmacy_photo WHERE pharmacyId = ? ORDER BY id').all(id)
    .map((r) => ({
      id: r.id, type: r.type, caption: r.caption || null,
      url: r.storageKey ? `/api/pharmacy-photos/${r.id}/file` : r.externalUrl,
      source: r.storageKey ? 'upload' : 'url', createdAt: r.createdAt
    }));
  return { pharmacy, region, city, neighborhood, distance, prices, stats, photos };
}

export function similarReports({ medicineId, pharmacyId, observedAt, excludeId = null, windowDays = 30 }) {
  const rows = db
    .prepare(
      `SELECT pr.*, p.name AS pharmacyName FROM price_report pr JOIN pharmacy p ON p.id = pr.pharmacyId
       WHERE pr.medicineId = ? AND pr.pharmacyId = ? AND pr.id != ?
         AND pr.observedAt >= datetime(?, '-${windowDays} days')
       ORDER BY pr.observedAt DESC LIMIT 10`
    )
    .all(medicineId, pharmacyId, excludeId || -1, observedAt || new Date().toISOString().slice(0, 19).replace('T', ' '));
  return rows;
}
