// MediList — couche base de données (node:sqlite, intégré à Node 22)
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdirSync } from 'node:fs';
import { ensureLocalities } from './localities.js';
import { ensureImportedPharmacies } from './import_pharmacies.js';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(__dirname, '..', 'data');
// Sur Vercel, le système de fichiers du projet est en lecture seule sauf /tmp :
// la base y est alors éphémère (mode démonstration, re-seedée à froid).
const ON_VERCEL = Boolean(process.env.VERCEL);
if (!ON_VERCEL) mkdirSync(DATA_DIR, { recursive: true });

// MEDILIST_DB prioritaire ; PHARMASHARE_DB accepté pour compatibilité des anciens déploiements
export const DB_PATH =
  process.env.MEDILIST_DB || process.env.PHARMASHARE_DB ||
  (ON_VERCEL ? '/tmp/medilist.db' : join(DATA_DIR, 'medilist.db'));

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

// Exécution du schéma
const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// Migration douce (bases existantes) : liaison de compte Google (OAuth)
const userColumns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userColumns.includes('googleSub')) {
  db.exec('ALTER TABLE users ADD COLUMN googleSub TEXT');
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_googleSub ON users(googleSub) WHERE googleSub IS NOT NULL');
if (!userColumns.includes('consentAt')) {
  db.exec('ALTER TABLE users ADD COLUMN consentAt TEXT');
}

// Migration douce : édition professionnelle du profil (photo, infos, préférences)
const PROFILE_COLUMNS = {
  displayName: 'TEXT',
  cityId: 'INTEGER REFERENCES city(id) ON DELETE SET NULL',
  birthDate: 'TEXT',
  occupation: 'TEXT',
  websiteUrl: 'TEXT',
  pendingEmail: 'TEXT',
  avatarFile: 'TEXT',
  profilePublic: 'INTEGER NOT NULL DEFAULT 1',
  notifyPrices: 'INTEGER NOT NULL DEFAULT 1',
  notifyComments: 'INTEGER NOT NULL DEFAULT 1',
  notifyModeration: 'INTEGER NOT NULL DEFAULT 1',
  tokenVersion: 'INTEGER NOT NULL DEFAULT 0'
};
for (const [col, def] of Object.entries(PROFILE_COLUMNS)) {
  if (!userColumns.includes(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} ${def}`);
}

// Migration douce : toutes les localités du Cameroun dans les menus déroulants
try { ensureLocalities(db, slugify); } catch { /* les régions/forage existent au seed */ }

// Migration douce : pharmacies réelles de l'annuaire Ubipharm (fiches PENDING non vérifiées).
// Sur une base fraîche il n'y a encore aucune localité : le seed insérera les fiches.
try { transaction(() => ensureImportedPharmacies(db, slugify)); } catch { /* idem ci-dessus */ }

// Migration douce : horaires spéciaux/fériés des pharmacies
if (!db.prepare('PRAGMA table_info(pharmacy)').all().some((c) => c.name === 'openingHoursSpecial')) {
  db.exec('ALTER TABLE pharmacy ADD COLUMN openingHoursSpecial TEXT');
}

// ---------------------------------------------------------------------------
// Configuration par défaut (seuils configurables)
// ---------------------------------------------------------------------------
const DEFAULT_CONFIG = {
  site_name: 'MediList',
  slogan: 'Initiative citoyenne pour un avenir radieux',
  country: 'Cameroun',
  currency: 'XAF',
  language: 'fr',
  demo_mode: '1',
  // Trust Score — fraîcheur (30 pts)
  freshness: JSON.stringify([
    { maxDays: 3, points: 30 },
    { maxDays: 7, points: 25 },
    { maxDays: 14, points: 20 },
    { maxDays: 30, points: 12 },
    { maxDays: 60, points: 5 },
    { maxDays: 99999, points: 0 }
  ]),
  // Confirmations (25 pts) — rendements décroissants
  confirmationCurve: JSON.stringify([
    { count: 0, points: 0 },
    { count: 1, points: 5 },
    { count: 2, points: 10 },
    { count: 3, points: 15 },
    { count: 5, points: 20 },
    { count: 10, points: 25 }
  ]),
  // Poids des confirmations selon le niveau de confiance de l'utilisateur
  confirmationWeights: JSON.stringify({
    NEW: 0.5,
    ESTABLISHED: 1,
    RELIABLE: 1.4,
    TRUSTED: 1.8,
    HEALTH_PROFESSIONAL: 1.8,
    PHARMACY: 1.2,
    MODERATOR: 1.5,
    ADMIN: 1.5,
    SUPER_ADMIN: 1.5
  }),
  // Plafond d'influence d'un individu sur un relevé
  maxIndividualInfluence: '0.5',
  proofPoints: JSON.stringify({ none: 0, product: 10, receipt: 20 }),
  authorPoints: JSON.stringify({ NEW: 3, ESTABLISHED: 7, RELIABLE: 11, TRUSTED: 15 }),
  // Limites anti-spam
  rateLimit: JSON.stringify({
    priceReportsPerHour: 10,
    confirmationsPerHour: 30,
    commentsPerHour: 30,
    reportsPerHour: 10,
    votesPerHour: 60,
    postsPerHour: 10,
    loginsPerHour: 20,
    uploadsPerHour: 20
  }),
  // Pondération réputation
  reputation: JSON.stringify({
    newAccountDays: 7,
    minContributionsEstablished: 3,
    minContributionsReliable: 15,
    trustedScore: 70
  })
};

const insertConfig = db.prepare('INSERT OR IGNORE INTO config (key, value) VALUES (?, ?)');
for (const [k, v] of Object.entries(DEFAULT_CONFIG)) insertConfig.run(k, v);
// Renommage du produit : mettre à jour les bases créées sous l'ancien nom
db.prepare("UPDATE config SET value = 'MediList' WHERE key = 'site_name' AND value = 'PharmaShare'").run();

export function getConfig(key, fallback = null) {
  const row = db.prepare('SELECT value FROM config WHERE key = ?').get(key);
  if (!row) return fallback;
  const v = row.value;
  if (typeof v === 'string' && (v.startsWith('{') || v.startsWith('['))) {
    try { return JSON.parse(v); } catch { return v; }
  }
  return v;
}

export function setConfig(key, value) {
  const v = typeof value === 'object' ? JSON.stringify(value) : String(value);
  db.prepare('INSERT INTO config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, v);
}

export function allConfig() {
  return db.prepare('SELECT key, value FROM config ORDER BY key').all();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export function transaction(fn) {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function now() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

export function daysBetween(a, b) {
  const da = new Date(a);
  const db_ = new Date(b);
  return Math.floor((db_ - da) / 86400000);
}

export function normalizeText(s) {
  if (!s) return '';
  return String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function slugify(s) {
  return normalizeText(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
}

export function haversineKm(lat1, lon1, lat2, lon2) {
  if ([lat1, lon1, lat2, lon2].some((x) => x == null || isNaN(x))) return null;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatPrice(value) {
  const n = Number(value);
  if (isNaN(n)) return String(value);
  return n.toLocaleString('fr-FR').replace(/\u202f/g, ' ').replace(/,/g, ' ') + ' FCFA';
}

// URL d'avatar affichable : photo téléversée prioritaire, sinon URL externe (Google/manuelle)
export function avatarDisplayUrl(u) {
  if (!u) return null;
  if (u.avatarFile) return `/api/avatars/${u.id}`;
  return u.avatarUrl || null;
}

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName || null,
    avatarUrl: avatarDisplayUrl(u),
    bio: u.bio,
    role: u.role,
    status: u.status,
    reputationScore: u.reputationScore,
    createdAt: u.createdAt,
    isDemo: u.isDemo
  };
}

export function logAudit(actorId, action, entityType, entityId, metadata = null, req = null) {
  db.prepare(
    'INSERT INTO audit_log (actorId, action, entityType, entityId, metadata, ipAddress, userAgent) VALUES (?,?,?,?,?,?,?)'
  ).run(
    actorId ?? null,
    action,
    entityType ?? null,
    entityId ?? null,
    metadata ? JSON.stringify(metadata) : null,
    req?.ip ?? null,
    req?.headers?.['user-agent'] ?? null
  );
}
