// Moteur de confiance PharmaShare
// - Réputation utilisateur (qualité générale des contributions)
// - Trust Score (fiabilité d'un relevé de prix précis)
// Les deux sont indépendants, ainsi que la vérification de la pharmacie.
import { db, getConfig, daysBetween, now } from './db.js';

export function getReputation(userId) {
  return db.prepare('SELECT * FROM user_reputation WHERE userId = ?').get(userId) || null;
}

export function authorLevel(user) {
  const cfg = getConfig('reputation');
  const rep = getReputation(user.id);
  const accountDays = user.createdAt ? daysBetween(user.createdAt, now()) : 0;
  if (user.role === 'TRUSTED_CONTRIBUTOR') return 'TRUSTED';
  if (user.role === 'HEALTH_PROFESSIONAL') return 'TRUSTED';
  if (!rep) return 'NEW';
  const contrib = rep.contributionsCount || 0;
  if (rep.score >= cfg.trustedScore && contrib >= cfg.minContributionsReliable) return 'TRUSTED';
  if (contrib >= cfg.minContributionsReliable) return 'RELIABLE';
  if (accountDays >= cfg.newAccountDays && contrib >= cfg.minContributionsEstablished) return 'ESTABLISHED';
  return 'NEW';
}

export function confirmationWeight(user) {
  const weights = getConfig('confirmationWeights');
  const level = authorLevel(user);
  if (user.role === 'PHARMACY') return weights.PHARMACY ?? 1.2;
  if (user.role === 'MODERATOR') return weights.MODERATOR ?? 1.5;
  if (user.role === 'ADMIN' || user.role === 'SUPER_ADMIN') return weights.ADMIN ?? 1.5;
  return weights[level] ?? 1;
}

export function freshnessScore(observedAt) {
  const buckets = getConfig('freshness');
  const age = observedAt ? daysBetween(observedAt, now()) : 99999;
  for (const b of buckets) if (age <= b.maxDays) return b.points;
  return 0;
}

export function freshnessLabel(observedAt) {
  const age = observedAt ? daysBetween(observedAt, now()) : 99999;
  if (age <= 14) return 'recent';
  if (age <= 60) return 'ancien';
  return 'verification';
}

export function confirmationScore(reportId) {
  const curve = getConfig('confirmationCurve');
  const rows = db
    .prepare(
      `SELECT c.weight FROM price_confirmation c WHERE c.priceReportId = ?`
    )
    .all(reportId);
  let effective = 0;
  for (const r of rows) effective += Number(r.weight) || 1;
  // Rendements décroissants : interpolation sur la courbe
  const pts = curve.map((c) => c.count);
  let points = curve[curve.length - 1].points;
  for (let i = 0; i < curve.length - 1; i++) {
    const a = curve[i], b = curve[i + 1];
    if (effective >= a.count && effective <= b.count) {
      const t = b.count === a.count ? 0 : (effective - a.count) / (b.count - a.count);
      points = Math.round(a.points + t * (b.points - a.points));
      break;
    }
  }
  if (effective > curve[curve.length - 1].count) points = curve[curve.length - 1].points;
  return Math.min(25, Math.max(0, points));
}

export function proofScoreForReport(reportId) {
  const cfg = getConfig('proofPoints');
  const proof = db
    .prepare(
      `SELECT * FROM price_report_proof WHERE priceReportId = ? AND status IN ('PENDING','ACCEPTED') ORDER BY id DESC LIMIT 1`
    )
    .get(reportId);
  if (!proof) return 0;
  if (proof.type === 'RECEIPT') return cfg.receipt ?? 20;
  if (proof.type === 'PRICE_TAG' || proof.type === 'PRODUCT_PACKAGE') return cfg.product ?? 10;
  return 5;
}

export function authorScoreForReport(reportId) {
  const cfg = getConfig('authorPoints');
  const rep = db.prepare('SELECT authorId FROM price_report WHERE id = ?').get(reportId);
  if (!rep) return 0;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(rep.authorId);
  if (!user) return 0;
  const level = authorLevel(user);
  return cfg[level] ?? 3;
}

// Cohérence : compare avec les relevés récents du même médicament/conditionnement/ville.
// Les valeurs extrêmes sont signalées, jamais supprimées automatiquement.
export function consistencyScore(reportId) {
  const rep = db.prepare('SELECT * FROM price_report WHERE id = ?').get(reportId);
  if (!rep) return 0;
  const rows = db
    .prepare(
      `SELECT price FROM price_report
       WHERE medicineId = ? AND status = 'ACTIVE' AND id != ?
         AND packageQuantity IS ?
         AND pharmacyId IN (SELECT id FROM pharmacy WHERE cityId = (SELECT cityId FROM pharmacy WHERE id = ?))
         AND observedAt >= datetime('now', '-90 days')
       ORDER BY observedAt DESC LIMIT 20`
    )
    .all(rep.medicineId, reportId, rep.packageQuantity, rep.pharmacyId);
  if (!rows.length) return 5; // pas de relevé comparable -> neutre
  const prices = rows.map((r) => r.price).sort((a, b) => a - b);
  const median = prices.length % 2 ? prices[(prices.length - 1) / 2] : (prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2;
  if (!median) return 5;
  const deviation = Math.abs(rep.price - median) / median;
  if (deviation <= 0.2) return 10;
  if (deviation <= 0.4) return 6;
  return 3;
}

export function computeTrustScore(reportId) {
  const freshness = freshnessScore(db.prepare('SELECT observedAt FROM price_report WHERE id = ?').get(reportId)?.observedAt);
  const confirmation = confirmationScore(reportId);
  const proof = proofScoreForReport(reportId);
  const author = authorScoreForReport(reportId);
  const consistency = consistencyScore(reportId);
  const total = Math.max(0, Math.min(100, freshness + confirmation + proof + author + consistency));
  return { score: total, freshness, confirmation, proof, author, consistency };
}

export function trustLevel(score) {
  if (score >= 85) return { key: 'FORTE', label: 'Forte confiance' };
  if (score >= 70) return { key: 'BONNE', label: 'Bonne confiance' };
  if (score >= 40) return { key: 'MODEREE', label: 'Confiance modérée' };
  return { key: 'FAIBLE', label: 'Faible confiance' };
}

// Recalcul + snapshot obligatoire dans TRUST_SCORE_HISTORY (jamais écrasé)
export function recalculateTrustScore(reportId, { actorId = null, trigger = 'MANUAL', reason = null } = {}) {
  const rep = db.prepare('SELECT * FROM price_report WHERE id = ?').get(reportId);
  if (!rep) return null;
  const t = computeTrustScore(reportId);
  db.prepare(
    `INSERT INTO trust_score_history (priceReportId, score, freshnessScore, confirmationScore, proofScore, authorScore, consistencyScore, calculatedAt)
     VALUES (?,?,?,?,?,?,?,?)`
  ).run(reportId, t.score, t.freshness, t.confirmation, t.proof, t.author, t.consistency, now());
  db.prepare('UPDATE price_report SET trustScore = ?, updatedAt = ? WHERE id = ?').run(t.score, now(), reportId);
  if (reason || trigger) {
    db.prepare(
      `INSERT INTO price_report_history (priceReportId, changedByUserId, field, oldValue, newValue, reason, createdAt)
       VALUES (?,?,?,?,?,?,?)`
    ).run(reportId, actorId, 'trustScore', String(rep.trustScore), String(t.score), reason || `Recalcul: ${trigger}`, now());
  }
  return t;
}

// ---------------------------------------------------------------------------
// Réputation utilisateur
// ---------------------------------------------------------------------------
export function recalculateReputation(userId) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) return null;
  const cfg = getConfig('reputation');
  const rep = db.prepare('SELECT * FROM user_reputation WHERE userId = ?').get(userId);

  const contributions = db
    .prepare(`SELECT COUNT(*) n FROM price_report WHERE authorId = ?`).get(userId).n;
  const confirmedContribs = db
    .prepare(`SELECT COUNT(*) n FROM price_confirmation WHERE userId = ?`).get(userId).n;
  const validReports = db
    .prepare(`SELECT COUNT(*) n FROM report WHERE reporterId = ? AND status = 'APPROVED'`).get(userId).n;
  const invalidReports = db
    .prepare(`SELECT COUNT(*) n FROM report WHERE reporterId = ? AND status IN ('REJECTED','DISMISSED')`).get(userId).n;
  const rejected = db
    .prepare(`SELECT COUNT(*) n FROM price_report WHERE authorId = ? AND status = 'REMOVED'`).get(userId).n;
  const accountDays = user.createdAt ? daysBetween(user.createdAt, now()) : 0;
  const accountAgeScore = Math.min(20, Math.round(accountDays / 30));

  let score =
    contributions * 2 +
    confirmedContribs * 3 +
    validReports * 5 +
    accountAgeScore -
    rejected * 3 -
    invalidReports * 2;
  score = Math.max(0, Math.min(100, score));

  let level = 'NEW';
  if (user.role === 'TRUSTED_CONTRIBUTOR') level = 'TRUSTED';
  else if (score >= cfg.trustedScore && contributions >= cfg.minContributionsReliable) level = 'TRUSTED';
  else if (contributions >= cfg.minContributionsReliable) level = 'RELIABLE';
  else if (accountDays >= cfg.newAccountDays && contributions >= cfg.minContributionsEstablished) level = 'ESTABLISHED';

  db.prepare(
    `INSERT INTO user_reputation (userId, score, level, contributionsCount, confirmedContributions, rejectedContributions, validReports, invalidReports, accountAgeScore, updatedAt)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON CONFLICT(userId) DO UPDATE SET score=excluded.score, level=excluded.level,
       contributionsCount=excluded.contributionsCount, confirmedContributions=excluded.confirmedContributions,
       rejectedContributions=excluded.rejectedContributions, validReports=excluded.validReports,
       invalidReports=excluded.invalidReports, accountAgeScore=excluded.accountAgeScore, updatedAt=excluded.updatedAt`
  ).run(userId, score, level, contributions, confirmedContribs, rejected, validReports, invalidReports, accountAgeScore, now());
  db.prepare('UPDATE users SET reputationScore = ?, updatedAt = ? WHERE id = ?').run(score, now(), userId);
  return { score, level };
}

export function getUserTrustLevel(userId) {
  const rep = getReputation(userId);
  return rep?.level || 'NEW';
}
