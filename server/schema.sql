-- MediList — Schéma de base de données (SQLite)
-- Principe : simplicité, fiabilité, intégrité, coût minimal.

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------------------
-- Configuration (seuils configurables : Trust Score, limites anti-spam, etc.)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS config (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ---------------------------------------------------------------------------
-- Utilisateurs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  username       TEXT NOT NULL UNIQUE,
  email          TEXT NOT NULL UNIQUE,
  phone          TEXT,
  passwordHash   TEXT NOT NULL,
  googleSub      TEXT UNIQUE,
  consentAt      TEXT,
  avatarUrl      TEXT,
  avatarFile     TEXT, -- fichier téléversé (UPLOAD_DIR/avatars/), prioritaire sur avatarUrl
  displayName    TEXT, -- nom affiché publiquement (à défaut : username)
  bio            TEXT,
  cityId         INTEGER REFERENCES city(id) ON DELETE SET NULL,
  birthDate      TEXT, -- YYYY-MM-DD, jamais affiché publiquement
  occupation     TEXT, -- profession/activité affichée si profil public
  websiteUrl     TEXT,
  pendingEmail   TEXT, -- changement d'e-mail en attente de confirmation (jeton CHANGE_EMAIL)
  profilePublic  INTEGER NOT NULL DEFAULT 1,
  notifyPrices   INTEGER NOT NULL DEFAULT 1,
  notifyComments INTEGER NOT NULL DEFAULT 1,
  notifyModeration INTEGER NOT NULL DEFAULT 1,
  tokenVersion   INTEGER NOT NULL DEFAULT 0, -- invalider toutes les sessions (mot de passe changé, etc.)
  role           TEXT NOT NULL DEFAULT 'MEMBER'
                 CHECK (role IN ('MEMBER','TRUSTED_CONTRIBUTOR','HEALTH_PROFESSIONAL','PHARMACY','MODERATOR','ADMIN','SUPER_ADMIN')),
  status         TEXT NOT NULL DEFAULT 'ACTIVE'
                 CHECK (status IN ('ACTIVE','SUSPENDED','BANNED','DELETED','PENDING_VERIFICATION')),
  reputationScore INTEGER NOT NULL DEFAULT 0,
  emailVerified  INTEGER NOT NULL DEFAULT 0,
  phoneVerified  INTEGER NOT NULL DEFAULT 0,
  lastLoginAt    TEXT,
  isDemo         INTEGER NOT NULL DEFAULT 0,
  createdAt      TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Réputation utilisateur (indépendante du Trust Score d'un prix)
CREATE TABLE IF NOT EXISTS user_reputation (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  userId                INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  score                 INTEGER NOT NULL DEFAULT 0,
  level                 TEXT NOT NULL DEFAULT 'NEW',
  contributionsCount    INTEGER NOT NULL DEFAULT 0,
  confirmedContributions INTEGER NOT NULL DEFAULT 0,
  rejectedContributions INTEGER NOT NULL DEFAULT 0,
  validReports          INTEGER NOT NULL DEFAULT 0,
  invalidReports        INTEGER NOT NULL DEFAULT 0,
  accountAgeScore       INTEGER NOT NULL DEFAULT 0,
  updatedAt             TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Jetons de réinitialisation / vérification
CREATE TABLE IF NOT EXISTS token (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  userId     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token      TEXT NOT NULL UNIQUE,
  purpose    TEXT NOT NULL, -- RESET_PASSWORD | VERIFY_EMAIL | VERIFY_PHONE
  expiresAt  TEXT NOT NULL,
  usedAt     TEXT,
  createdAt  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- Géographie du Cameroun : REGION -> CITY -> NEIGHBORHOOD
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS region (
  id   INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS city (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  regionId INTEGER NOT NULL REFERENCES region(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  slug     TEXT NOT NULL,
  latitude  REAL,
  longitude REAL,
  UNIQUE (regionId, name)
);

CREATE TABLE IF NOT EXISTS neighborhood (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  cityId   INTEGER NOT NULL REFERENCES city(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  slug     TEXT NOT NULL,
  latitude REAL,
  longitude REAL,
  UNIQUE (cityId, name)
);

-- ---------------------------------------------------------------------------
-- Catégories et médicaments
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS medicine_category (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  description TEXT,
  createdAt   TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS medicine (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  commercialName    TEXT NOT NULL,
  activeIngredient  TEXT,
  dosage            REAL,
  dosageUnit        TEXT,
  pharmaceuticalForm TEXT,
  packageQuantity   INTEGER,
  packageUnit       TEXT,
  manufacturer      TEXT,
  categoryId        INTEGER REFERENCES medicine_category(id) ON DELETE SET NULL,
  isGeneric         INTEGER NOT NULL DEFAULT 0,
  description       TEXT,
  status            TEXT NOT NULL DEFAULT 'ACTIVE'
                    CHECK (status IN ('ACTIVE','INACTIVE','DELETED')),
  isDemo            INTEGER NOT NULL DEFAULT 0,
  createdAt         TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt         TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS medicine_alias (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  medicineId     INTEGER NOT NULL REFERENCES medicine(id) ON DELETE CASCADE,
  alias          TEXT NOT NULL,
  normalizedAlias TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_alias_norm ON medicine_alias(normalizedAlias);

-- Identité d'un médicament = nom + principe actif + dosage + forme + conditionnement
CREATE UNIQUE INDEX IF NOT EXISTS idx_medicine_identity
  ON medicine(commercialName, activeIngredient, dosage, dosageUnit, pharmaceuticalForm, packageQuantity, packageUnit);

-- ---------------------------------------------------------------------------
-- Pharmacies
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS pharmacy (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  name              TEXT NOT NULL,
  slug              TEXT NOT NULL UNIQUE,
  address           TEXT,
  regionId          INTEGER REFERENCES region(id) ON DELETE SET NULL,
  cityId            INTEGER REFERENCES city(id) ON DELETE SET NULL,
  neighborhoodId    INTEGER REFERENCES neighborhood(id) ON DELETE SET NULL,
  phone             TEXT,
  email             TEXT,
  latitude          REAL,
  longitude         REAL,
  openingHours      TEXT,
  openingHoursSpecial TEXT, -- jours fériés & horaires spéciaux (texte libre affiché)
  verificationStatus TEXT NOT NULL DEFAULT 'PENDING'
                     CHECK (verificationStatus IN ('PENDING','VERIFIED','REJECTED','SUSPENDED')),
  description       TEXT,
  isDemo            INTEGER NOT NULL DEFAULT 0,
  createdAt         TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Photos d'une pharmacie (devanture, intérieur…) : fichier téléversé OU URL
-- externe (ex. photo reprise de la fiche Google Maps par l'équipe/admin).
-- Ajout réservé aux membres actifs de la pharmacie et aux ADMIN/SUPER_ADMIN.
CREATE TABLE IF NOT EXISTS pharmacy_photo (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  pharmacyId  INTEGER NOT NULL REFERENCES pharmacy(id) ON DELETE CASCADE,
  type        TEXT NOT NULL DEFAULT 'FRONT' CHECK (type IN ('FRONT','INTERIOR','OTHER')),
  caption     TEXT,
  storageKey  TEXT,
  externalUrl TEXT,
  uploadedById INTEGER REFERENCES users(id) ON DELETE SET NULL,
  createdAt   TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (storageKey IS NOT NULL OR externalUrl IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_pharm_photo ON pharmacy_photo(pharmacyId, id);

CREATE TABLE IF NOT EXISTS pharmacy_member (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  pharmacyId INTEGER NOT NULL REFERENCES pharmacy(id) ON DELETE CASCADE,
  userId     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role       TEXT NOT NULL DEFAULT 'STAFF' CHECK (role IN ('OWNER','MANAGER','STAFF')),
  status     TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','REMOVED')),
  createdAt  TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (pharmacyId, userId)
);

CREATE TABLE IF NOT EXISTS pharmacy_verification (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  pharmacyId        INTEGER NOT NULL REFERENCES pharmacy(id) ON DELETE CASCADE,
  reviewedByUserId  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status            TEXT NOT NULL CHECK (status IN ('PENDING','VERIFIED','REJECTED','SUSPENDED')),
  documentsUrl      TEXT,
  notes             TEXT,
  verifiedAt        TEXT,
  createdAt         TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- Relevés de prix (cœur de MediList)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS price_report (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  medicineId      INTEGER NOT NULL REFERENCES medicine(id) ON DELETE CASCADE,
  pharmacyId      INTEGER NOT NULL REFERENCES pharmacy(id) ON DELETE CASCADE,
  authorId        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  price           REAL NOT NULL CHECK (price > 0),
  currency        TEXT NOT NULL DEFAULT 'XAF' CHECK (currency = 'XAF'),
  packageQuantity INTEGER,
  availability    TEXT NOT NULL DEFAULT 'UNKNOWN'
                  CHECK (availability IN ('AVAILABLE','UNAVAILABLE','UNKNOWN')),
  priceType       TEXT NOT NULL DEFAULT 'UNKNOWN'
                  CHECK (priceType IN ('REGULAR','PROMOTIONAL','UNKNOWN')),
  observedAt      TEXT NOT NULL,
  proofId         INTEGER,
  status          TEXT NOT NULL DEFAULT 'ACTIVE'
                  CHECK (status IN ('ACTIVE','DISPUTED','OUTDATED','REMOVED','UNDER_REVIEW')),
  trustScore      INTEGER NOT NULL DEFAULT 0,
  isDemo          INTEGER NOT NULL DEFAULT 0,
  createdAt       TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_pr_med ON price_report(medicineId, status);
CREATE INDEX IF NOT EXISTS idx_pr_pharm ON price_report(pharmacyId, status);
CREATE INDEX IF NOT EXISTS idx_pr_author ON price_report(authorId);

CREATE TABLE IF NOT EXISTS price_report_proof (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  priceReportId INTEGER NOT NULL REFERENCES price_report(id) ON DELETE CASCADE,
  type          TEXT NOT NULL CHECK (type IN ('RECEIPT','PRICE_TAG','PRODUCT_PACKAGE','OTHER')),
  storageKey    TEXT NOT NULL,
  thumbnailKey  TEXT,
  mimeType      TEXT,
  fileSize      INTEGER,
  uploadedById  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'PENDING'
                CHECK (status IN ('PENDING','ACCEPTED','REJECTED','REMOVED')),
  createdAt     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Confirmation : UNIQUE(priceReportId, userId)
CREATE TABLE IF NOT EXISTS price_confirmation (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  priceReportId INTEGER NOT NULL REFERENCES price_report(id) ON DELETE CASCADE,
  userId        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weight        REAL NOT NULL DEFAULT 1,
  createdAt     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (priceReportId, userId)
);

-- Historique du Trust Score (jamais écrasé)
CREATE TABLE IF NOT EXISTS trust_score_history (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  priceReportId    INTEGER NOT NULL REFERENCES price_report(id) ON DELETE CASCADE,
  score            INTEGER NOT NULL,
  freshnessScore   INTEGER NOT NULL,
  confirmationScore INTEGER NOT NULL,
  proofScore       INTEGER NOT NULL,
  authorScore      INTEGER NOT NULL,
  consistencyScore INTEGER NOT NULL,
  calculatedAt     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Historique des modifications d'un relevé (jamais écrasé silencieusement)
CREATE TABLE IF NOT EXISTS price_report_history (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  priceReportId   INTEGER NOT NULL REFERENCES price_report(id) ON DELETE CASCADE,
  changedByUserId INTEGER REFERENCES users(id) ON DELETE SET NULL,
  field           TEXT NOT NULL,
  oldValue        TEXT,
  newValue        TEXT,
  reason          TEXT,
  createdAt       TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- Communauté : publications, commentaires, votes
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS post (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  authorId     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  content      TEXT NOT NULL,
  medicineId   INTEGER REFERENCES medicine(id) ON DELETE SET NULL,
  priceReportId INTEGER REFERENCES price_report(id) ON DELETE SET NULL,
  type         TEXT NOT NULL DEFAULT 'DISCUSSION'
               CHECK (type IN ('PRICE_REPORT','DISCUSSION','QUESTION','ALERT')),
  status       TEXT NOT NULL DEFAULT 'PUBLISHED'
               CHECK (status IN ('PUBLISHED','HIDDEN','REMOVED','UNDER_REVIEW')),
  isDemo       INTEGER NOT NULL DEFAULT 0,
  createdAt    TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_post_status ON post(status, createdAt);

CREATE TABLE IF NOT EXISTS comment (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  postId          INTEGER NOT NULL REFERENCES post(id) ON DELETE CASCADE,
  authorId        INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parentCommentId INTEGER REFERENCES comment(id) ON DELETE CASCADE,
  content         TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'PUBLISHED'
                  CHECK (status IN ('PUBLISHED','HIDDEN','REMOVED')),
  createdAt       TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_comment_post ON comment(postId, status);

CREATE TABLE IF NOT EXISTS post_vote (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  postId    INTEGER NOT NULL REFERENCES post(id) ON DELETE CASCADE,
  userId    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type      TEXT NOT NULL CHECK (type IN ('UPVOTE','DOWNVOTE')),
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (postId, userId)
);

CREATE TABLE IF NOT EXISTS comment_vote (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  commentId INTEGER NOT NULL REFERENCES comment(id) ON DELETE CASCADE,
  userId    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type      TEXT NOT NULL CHECK (type IN ('UPVOTE','DOWNVOTE')),
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (commentId, userId)
);

CREATE TABLE IF NOT EXISTS medicine_follow (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  userId     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  medicineId INTEGER NOT NULL REFERENCES medicine(id) ON DELETE CASCADE,
  createdAt  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (userId, medicineId)
);

CREATE TABLE IF NOT EXISTS saved_post (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  userId    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  postId    INTEGER NOT NULL REFERENCES post(id) ON DELETE CASCADE,
  createdAt TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (userId, postId)
);

-- ---------------------------------------------------------------------------
-- Signalements, modération, audit
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS report (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  reporterId  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  targetType  TEXT NOT NULL CHECK (targetType IN ('POST','COMMENT','PRICE_REPORT','USER','PHARMACY')),
  targetId    INTEGER NOT NULL,
  reason      TEXT NOT NULL CHECK (reason IN ('FALSE_PRICE','OUTDATED_INFORMATION','WRONG_MEDICINE','WRONG_PHARMACY','SPAM','FRAUD','HARASSMENT','DANGEROUS_MEDICAL_CONTENT','DUPLICATE','OTHER')),
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'PENDING'
              CHECK (status IN ('PENDING','APPROVED','REJECTED','DISMISSED')),
  reviewedById INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewedAt  TEXT,
  resolution  TEXT,
  createdAt   TEXT NOT NULL DEFAULT (datetime('now')),
  updatedAt   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_report_status ON report(status);

CREATE TABLE IF NOT EXISTS moderation_action (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  moderatorId INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  targetType  TEXT NOT NULL,
  targetId    INTEGER NOT NULL,
  action      TEXT NOT NULL CHECK (action IN ('WARNING','HIDE','REMOVE','SUSPEND','BAN','RESTORE','MARK_OUTDATED')),
  reason      TEXT,
  duration    INTEGER,
  createdAt   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actorId     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entityType  TEXT,
  entityId    INTEGER,
  metadata    TEXT,
  ipAddress   TEXT,
  userAgent   TEXT,
  createdAt   TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(createdAt);

-- Signaux anti-abuse / comptes possiblement liés (jamais une preuve automatique)
CREATE TABLE IF NOT EXISTS abuse_signal (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  userId     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  signalType TEXT NOT NULL, -- IP, DEVICE, RAPID_CREATION, COORDINATED_CONFIRMATION, MASS_VOTES, REPETITIVE_POSTS
  detail     TEXT,
  score      INTEGER NOT NULL DEFAULT 1,
  createdAt  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notification (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  userId     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('PRICE_CONFIRMED','PRICE_REPORTED','COMMENT_REPLY','FOLLOWED_MEDICINE_UPDATE','MODERATION_ACTION','SYSTEM')),
  title      TEXT NOT NULL,
  message    TEXT,
  entityType TEXT,
  entityId   INTEGER,
  isRead     INTEGER NOT NULL DEFAULT 0,
  createdAt  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notification(userId, isRead);

-- Journal des alertes e-mail de baisse de prix (anti-spam : une alerte par
-- médicament suivi et par baisse) et des digests hebdomadaires envoyés
CREATE TABLE IF NOT EXISTS price_alert_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  userId     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  medicineId INTEGER NOT NULL REFERENCES medicine(id) ON DELETE CASCADE,
  price      REAL NOT NULL,
  sentAt     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_alert_log_user_med ON price_alert_log(userId, medicineId, sentAt);

CREATE TABLE IF NOT EXISTS digest_log (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  userId    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weekStart TEXT NOT NULL,
  sentAt    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (userId, weekStart)
);

-- Notifications push (PWA) : abonnements par appareil
CREATE TABLE IF NOT EXISTS push_subscription (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  userId      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint    TEXT NOT NULL UNIQUE,
  p256dh      TEXT NOT NULL,
  auth        TEXT NOT NULL,
  userAgent   TEXT,
  createdAt   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updatedAt   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_push_sub_user ON push_subscription(userId);

-- Revendication de pharmacie : un utilisateur demande la gestion d'une fiche
CREATE TABLE IF NOT EXISTS pharmacy_claim (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  pharmacyId  INTEGER NOT NULL REFERENCES pharmacy(id) ON DELETE CASCADE,
  userId      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message     TEXT,
  status      TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED','WITHDRAWN')),
  reviewedBy  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  reviewNote  TEXT,
  createdAt   TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decidedAt   TEXT
);
CREATE INDEX IF NOT EXISTS idx_claim_pharmacy ON pharmacy_claim(pharmacyId, status);
CREATE INDEX IF NOT EXISTS idx_claim_user ON pharmacy_claim(userId, status);
