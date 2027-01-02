// Ressources de l'utilisateur connecté : profil complet (photo, infos personnelles,
// changement d'e-mail, préférences), contributions, suivis, sauvegardes, suppression
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, renameSync, unlinkSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { db, now, logAudit, getConfig, avatarDisplayUrl } from '../db.js';
import { authRequired, verifyPassword, clearAuthCookies } from '../middleware/auth.js';
import { asyncHandler, badRequest, notFound, clean, intOrNull, isValidEmail, isValidPhone } from './helpers.js';
import { priceReportRows, postRows } from '../queries.js';
import { recalculateReputation } from '../trust.js';
import { UPLOAD_DIR, upload } from '../uploads.js';
import { isMailConfigured, sendEmailChangeEmail, verifyUrlFor } from '../mail.js';
import { sendWeeklyDigestToUser } from '../digest.js';

const router = Router();
const AVATAR_DIR = join(UPLOAD_DIR, 'avatars');
mkdirSync(AVATAR_DIR, { recursive: true });

const EXT_MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

function deleteAvatarFile(user) {
  if (!user?.avatarFile) return;
  try {
    const p = join(AVATAR_DIR, basename(user.avatarFile));
    if (existsSync(p)) unlinkSync(p);
  } catch { /* nettoyage best-effort */ }
}

function freshUser(id) {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id);
}

// Réponse « mon compte » : champs publics + champs privés du propriétaire uniquement
function ownUser(u) {
  const city = u.cityId ? db.prepare('SELECT name FROM city WHERE id = ?').get(u.cityId) : null;
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName || '',
    avatarUrl: avatarDisplayUrl(u),
    bio: u.bio || '',
    phone: u.phone || '',
    email: u.email,
    emailVerified: u.emailVerified,
    pendingEmail: u.pendingEmail || null,
    cityId: u.cityId || null,
    cityName: city?.name || null,
    birthDate: u.birthDate || '',
    occupation: u.occupation || '',
    websiteUrl: u.websiteUrl || '',
    profilePublic: u.profilePublic ?? 1,
    notifyPrices: u.notifyPrices ?? 1,
    notifyComments: u.notifyComments ?? 1,
    notifyModeration: u.notifyModeration ?? 1,
    hasGoogle: Boolean(u.googleSub),
    role: u.role,
    status: u.status,
    reputationScore: u.reputationScore,
    phoneVerified: u.phoneVerified,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    isDemo: u.isDemo
  };
}

// GET /api/me/contributions
router.get(
  '/contributions',
  authRequired,
  asyncHandler((req, res) => {
    const rows = priceReportRows({ authorId: req.user.id, status: ['ACTIVE', 'DISPUTED', 'OUTDATED', 'UNDER_REVIEW', 'REMOVED'], limit: 100 });
    res.json({ contributions: rows });
  })
);

// GET /api/me/posts
router.get(
  '/posts',
  authRequired,
  asyncHandler((req, res) => {
    const { rows } = postRows({ status: ['PUBLISHED', 'HIDDEN', 'REMOVED', 'UNDER_REVIEW'], authorId: req.user.id, limit: 100 });
    res.json({ posts: rows });
  })
);

// GET /api/me/follows
router.get(
  '/follows',
  authRequired,
  asyncHandler((req, res) => {
    const rows = db
      .prepare(
        `SELECT m.*, f.createdAt AS followedAt,
           (SELECT COUNT(*) FROM price_report pr WHERE pr.medicineId = m.id AND pr.status='ACTIVE') AS reportCount
         FROM medicine_follow f JOIN medicine m ON m.id = f.medicineId
         WHERE f.userId = ? ORDER BY f.createdAt DESC`
      )
      .all(req.user.id);
    res.json({ follows: rows });
  })
);

// GET /api/me/saved
router.get(
  '/saved',
  authRequired,
  asyncHandler((req, res) => {
    const rows = db
      .prepare(
        `SELECT po.*, sp.createdAt AS savedAt, u.username AS authorUsername
         FROM saved_post sp JOIN post po ON po.id = sp.postId JOIN users u ON u.id = po.authorId
         WHERE sp.userId = ? ORDER BY sp.createdAt DESC LIMIT 100`
      )
      .all(req.user.id);
    res.json({ saved: rows });
  })
);

// PUT /api/me — mise à jour partielle du profil (seuls les champs présents sont modifiés)
router.put(
  '/',
  authRequired,
  asyncHandler((req, res) => {
    const body = req.body || {};
    const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
    const sets = [];
    const vals = [];

    if (has('username')) {
      const username = clean(body.username, 40);
      if (username.length < 3) return badRequest(res, "Le nom d'utilisateur doit contenir au moins 3 caractères.");
      const taken = db.prepare('SELECT id FROM users WHERE lower(username) = lower(?) AND id != ?').get(username, req.user.id);
      if (taken) return badRequest(res, "Ce nom d'utilisateur est déjà utilisé.");
      sets.push('username = ?'); vals.push(username);
    }
    if (has('displayName')) { sets.push('displayName = ?'); vals.push(clean(body.displayName, 60) || null); }
    if (has('bio')) { sets.push('bio = ?'); vals.push(clean(body.bio, 500) || null); }
    if (has('phone')) {
      const phone = clean(body.phone, 20);
      if (!isValidPhone(phone)) return badRequest(res, 'Numéro de téléphone invalide.');
      sets.push('phone = ?'); vals.push(phone || null);
    }
    if (has('cityId')) {
      const cityId = intOrNull(body.cityId);
      if (cityId !== null && !db.prepare('SELECT id FROM city WHERE id = ?').get(cityId)) {
        return badRequest(res, 'Ville inconnue.');
      }
      sets.push('cityId = ?'); vals.push(cityId);
    }
    if (has('birthDate')) {
      const birthDate = clean(body.birthDate, 10);
      if (birthDate) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return badRequest(res, 'Date de naissance invalide.');
        const d = new Date(birthDate + 'T00:00:00');
        if (Number.isNaN(d.getTime()) || d > new Date() || d.getFullYear() < 1900) {
          return badRequest(res, 'Date de naissance invalide.');
        }
      }
      sets.push('birthDate = ?'); vals.push(birthDate || null);
    }
    if (has('occupation')) { sets.push('occupation = ?'); vals.push(clean(body.occupation, 80) || null); }
    if (has('websiteUrl')) {
      let websiteUrl = clean(body.websiteUrl, 200);
      if (websiteUrl && !/^https?:\/\//i.test(websiteUrl)) websiteUrl = 'https://' + websiteUrl;
      if (websiteUrl && !/^https?:\/\/[^\s]+\.[^\s]+$/.test(websiteUrl)) {
        return badRequest(res, 'Adresse de site web invalide (ex. https://… ou www.…).');
      }
      sets.push('websiteUrl = ?'); vals.push(websiteUrl || null);
    }

    if (sets.length) {
      sets.push('updatedAt = ?'); vals.push(now());
      vals.push(req.user.id);
      db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    }
    logAudit(req.user.id, 'PROFILE_UPDATED', 'USER', req.user.id, null, req);
    res.json({ ok: true, user: ownUser(freshUser(req.user.id)) });
  })
);

// POST /api/me/avatar — téléversement de la photo de profil (multipart, champ « avatar »)
router.post(
  '/avatar',
  authRequired,
  upload.single('avatar'),
  asyncHandler(async (req, res) => {
    if (!req.file) return badRequest(res, 'Aucune image reçue. Choisissez un fichier JPG, PNG ou WebP.');
    const ext = EXT_MIME[extname(req.file.filename)] ? extname(req.file.filename) : '.jpg';
    const stored = `${randomUUID()}${ext}`;
    renameSync(req.file.path, join(AVATAR_DIR, stored));
    deleteAvatarFile(req.user);
    db.prepare('UPDATE users SET avatarFile = ?, avatarUrl = NULL, updatedAt = ? WHERE id = ?').run(stored, now(), req.user.id);
    logAudit(req.user.id, 'AVATAR_UPDATED', 'USER', req.user.id, null, req);
    res.json({ ok: true, avatarUrl: `/api/avatars/${req.user.id}` });
  })
);

// PUT /api/me/avatar — photo via URL externe (utilisée seulement si aucune photo téléversée)
router.put(
  '/avatar',
  authRequired,
  asyncHandler((req, res) => {
    const url = clean(req.body.avatarUrl, 300);
    if (url && !/^https?:\/\/[^\s]+$/.test(url)) return badRequest(res, 'URL d’image invalide (http/https requis).');
    if (url) deleteAvatarFile(req.user);
    db.prepare('UPDATE users SET avatarUrl = ?, avatarFile = NULL, updatedAt = ? WHERE id = ?').run(url || null, now(), req.user.id);
    logAudit(req.user.id, 'AVATAR_UPDATED', 'USER', req.user.id, null, req);
    res.json({ ok: true, avatarUrl: url || null });
  })
);

// DELETE /api/me/avatar — retirer la photo de profil (retour à l'initiale)
router.delete(
  '/avatar',
  authRequired,
  asyncHandler((req, res) => {
    deleteAvatarFile(req.user);
    db.prepare('UPDATE users SET avatarFile = NULL, avatarUrl = NULL, updatedAt = ? WHERE id = ?').run(now(), req.user.id);
    logAudit(req.user.id, 'AVATAR_REMOVED', 'USER', req.user.id, null, req);
    res.json({ ok: true });
  })
);

// POST /api/me/email — demande de changement d'adresse e-mail.
// L'adresse ne bascule qu'après clic du lien envoyé à la NOUVELLE adresse
// (jeton CHANGE_EMAIL consommé par POST /auth/verify-email). Mot de passe
// requis, sauf compte lié à Google sans mot de passe connu (session + CSRF).
router.post(
  '/email',
  authRequired,
  asyncHandler(async (req, res) => {
    const newEmail = clean(req.body.email, 120).toLowerCase();
    const password = String(req.body.password || '');
    if (!isValidEmail(newEmail)) return badRequest(res, 'Adresse e-mail invalide.');
    if (newEmail === String(req.user.email).toLowerCase()) return badRequest(res, 'C’est déjà l’adresse de votre compte.');
    if (password) {
      if (!verifyPassword(password, req.user.passwordHash)) return badRequest(res, 'Mot de passe incorrect.');
    } else if (!req.user.googleSub) {
      return badRequest(res, 'Confirmez avec votre mot de passe actuel.');
    }
    const taken = db.prepare('SELECT id FROM users WHERE lower(email) = ? AND id != ?').get(newEmail, req.user.id);
    if (taken) return badRequest(res, 'Cette adresse e-mail est déjà utilisée par un autre compte.');

    db.prepare('UPDATE users SET pendingEmail = ?, updatedAt = ? WHERE id = ?').run(newEmail, now(), req.user.id);
    db.prepare("UPDATE token SET usedAt = ? WHERE userId = ? AND purpose = 'CHANGE_EMAIL' AND usedAt IS NULL").run(now(), req.user.id);
    const token = randomUUID() + randomUUID().replace(/-/g, '');
    db.prepare('INSERT INTO token (userId, token, purpose, expiresAt) VALUES (?,?,?,?)').run(
      req.user.id, token, 'CHANGE_EMAIL',
      new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ')
    );
    await sendEmailChangeEmail(newEmail, verifyUrlFor(req, token));
    logAudit(req.user.id, 'EMAIL_CHANGE_REQUESTED', 'USER', req.user.id, null, req);
    const demo = getConfig('demo_mode') === '1' || getConfig('demo_mode') === 1;
    const payload = { ok: true, message: 'Lien de confirmation envoyé à la nouvelle adresse.' };
    if (demo && !isMailConfigured()) payload.devToken = token;
    res.json(payload);
  })
);

// POST /api/me/cancel-email-change — annuler un changement d'e-mail en attente
router.post(
  '/cancel-email-change',
  authRequired,
  asyncHandler((req, res) => {
    db.prepare('UPDATE users SET pendingEmail = NULL, updatedAt = ? WHERE id = ?').run(now(), req.user.id);
    db.prepare("UPDATE token SET usedAt = ? WHERE userId = ? AND purpose = 'CHANGE_EMAIL' AND usedAt IS NULL").run(now(), req.user.id);
    logAudit(req.user.id, 'EMAIL_CHANGE_CANCELLED', 'USER', req.user.id, null, req);
    res.json({ ok: true });
  })
);

// PUT /api/me/preferences — confidentialité + notifications
router.put(
  '/preferences',
  authRequired,
  asyncHandler((req, res) => {
    const body = req.body || {};
    const mapping = {
      profilePublic: 'profilePublic',
      notifyPrices: 'notifyPrices',
      notifyComments: 'notifyComments',
      notifyModeration: 'notifyModeration'
    };
    const sets = [];
    const vals = [];
    for (const [key, col] of Object.entries(mapping)) {
      if (typeof body[key] === 'boolean') { sets.push(`${col} = ?`); vals.push(body[key] ? 1 : 0); }
    }
    if (sets.length) {
      sets.push('updatedAt = ?'); vals.push(now()); vals.push(req.user.id);
      db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
    }
    logAudit(req.user.id, 'PREFERENCES_UPDATED', 'USER', req.user.id, null, req);
    res.json({ ok: true, user: ownUser(freshUser(req.user.id)) });
  })
);

// POST /api/me/digest — récapitulatif hebdomadaire des baisses de prix de
// la localité de l'utilisateur (envoi à la demande ; voir aussi le cron
// hebdomadaire server/digest.js). Anti-doublon : 1 envoi par semaine.
router.post(
  '/digest',
  authRequired,
  asyncHandler(async (req, res) => {
    const user = freshUser(req.user.id);
    const r = await sendWeeklyDigestToUser(user, req);
    if (r.reason === 'no-city') {
      return badRequest(res, 'Renseignez d’abord votre localité dans « Modifier profil » pour recevoir le récapitulatif de votre ville.');
    }
    if (r.reason === 'notifications-disabled') {
      return badRequest(res, 'Vos « Alertes prix » sont désactivées (onglet Préférences) : réactivez-les pour recevoir le digest.');
    }
    if (r.reason === 'email-not-verified') {
      return badRequest(res, 'Vérifiez d’abord votre adresse e-mail (bannière sur votre profil) pour recevoir le digest.');
    }
    if (r.reason === 'already-sent') {
      return res.json({ ok: true, alreadySent: true, weekStart: r.weekStart, message: 'Vous avez déjà reçu le récapitulatif de cette semaine.' });
    }
    if (r.reason === 'no-drops') {
      return res.json({ ok: true, noDrops: true, message: 'Aucune baisse de prix relevée cette semaine dans votre localité.' });
    }
    if (!r.ok) return badRequest(res, 'L’envoi du récapitulatif a échoué, réessayez plus tard.');
    logAudit(user.id, 'WEEKLY_DIGEST_SENT', 'USER', user.id, { drops: r.drops.length }, req);
    res.json({ ok: true, sent: true, weekStart: r.weekStart, drops: r.drops, message: `Récapitulatif envoyé : ${r.drops.length} baisse(s) de prix dans votre localité.` });
  })
);

// GET /api/me/security
router.get(
  '/security',
  authRequired,
  asyncHandler((req, res) => {
    res.json({
      emailVerified: req.user.emailVerified,
      phoneVerified: req.user.phoneVerified,
      lastLoginAt: req.user.lastLoginAt,
      createdAt: req.user.createdAt,
      hasGoogle: Boolean(req.user.googleSub),
      pendingEmail: req.user.pendingEmail || null,
      consentAt: req.user.consentAt || null
      // Les signaux anti-fraude ne sont jamais exposés publiquement (y compris à l'utilisateur)
    });
  })
);

// DELETE /api/me — suppression de compte (confirmation explicite + mot de passe)
router.delete(
  '/',
  authRequired,
  asyncHandler((req, res) => {
    const password = String(req.body.password || '');
    const confirmation = clean(req.body.confirm, 10);
    if (confirmation !== 'DELETE') return badRequest(res, 'Confirmation requise : tapez DELETE.');
    // Compte Google sans mot de passe connu : la suppression exige un mot de passe défini via « mot de passe oublié »
    if (!verifyPassword(password, req.user.passwordHash)) return badRequest(res, 'Mot de passe incorrect.');

    const id = req.user.id;
    deleteAvatarFile(req.user);
    db.prepare(
      `UPDATE users SET username=?, email=?, phone=NULL, passwordHash=?, avatarUrl=NULL, avatarFile=NULL, bio=NULL,
        displayName=NULL, cityId=NULL, birthDate=NULL, occupation=NULL, websiteUrl=NULL, pendingEmail=NULL,
        status='DELETED', reputationScore=0, emailVerified=0, phoneVerified=0, updatedAt=? WHERE id=?`
    ).run(`utilisateur-supprime-${id}`, `deleted+${id}@invalid.local`, 'deleted', now(), id);
    // Ne pas casser les contraintes d'unicité ni l'intégrité référentielle :
    // les contributions restent, attribuées à un « Utilisateur supprimé ».
    db.prepare('DELETE FROM saved_post WHERE userId=?').run(id);
    db.prepare('DELETE FROM medicine_follow WHERE userId=?').run(id);
    db.prepare('DELETE FROM notification WHERE userId=?').run(id);
    logAudit(id, 'USER_DELETED', 'USER', id, null, req);
    clearAuthCookies(res);
    res.json({ ok: true, message: 'Compte supprimé. Les contributions sont conservées de façon anonyme.' });
  })
);

router.get(
  '/pharmacy-claims',
  authRequired,
  asyncHandler((req, res) => {
    const claims = db
      .prepare(
        `SELECT c.id, c.pharmacyId, c.status, c.message, c.reviewNote, c.createdAt, c.decidedAt,
                p.name AS pharmacyName, p.slug AS pharmacySlug
           FROM pharmacy_claim c
           JOIN pharmacy p ON p.id = c.pharmacyId
          WHERE c.userId = ?
          ORDER BY c.id DESC`
      )
      .all(req.user.id);
    res.json({ claims });
  })
);

export default router;
