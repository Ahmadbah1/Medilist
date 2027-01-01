// Authentification : inscription, connexion, déconnexion, réinitialisation
import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { db, now, logAudit, getConfig, avatarDisplayUrl } from '../db.js';
import {
  hashPassword,
  verifyPassword,
  setAuthCookies,
  clearAuthCookies,
  authRequired,
  touchLastLogin
} from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, badRequest, clean, isValidEmail, isValidPassword, isValidPhone } from './helpers.js';
import { recalculateReputation } from '../trust.js';
import { sendPasswordResetEmail, resetUrlFor, isMailConfigured, sendVerificationEmail, verifyUrlFor } from '../mail.js';
import {
  googleConfigured,
  buildGoogleAuthUrl,
  newGoogleState,
  exchangeGoogleCode,
  findOrCreateGoogleUser,
  GOOGLE_STATE_COOKIE
} from '../google.js';

const router = Router();
const RL = () => getConfig('rateLimit');

function makeToken() {
  return randomUUID() + randomUUID().replace(/-/g, '');
}

// Jeton de vérification d'e-mail (valide 24 h) + envoi via mail.js
const VERIFY_TTL_MS = 24 * 3600 * 1000;
function issueVerificationToken(userId) {
  const token = makeToken();
  db.prepare('INSERT INTO token (userId, token, purpose, expiresAt) VALUES (?,?,?,?)').run(
    userId,
    token,
    'VERIFY_EMAIL',
    new Date(Date.now() + VERIFY_TTL_MS).toISOString().slice(0, 19).replace('T', ' ')
  );
  return token;
}
// Envoie le lien de vérification. Retourne le jeton uniquement en mode
// démonstration sans SMTP (même règle que le devToken de récupération).
async function sendVerification(req, user) {
  const token = issueVerificationToken(user.id);
  await sendVerificationEmail(user.email, verifyUrlFor(req, token));
  const demo = getConfig('demo_mode') === '1' || getConfig('demo_mode') === 1;
  return demo && !isMailConfigured() ? token : null;
}


// Envoi du lien de réinitialisation : voir server/mail.js (SMTP configurable,
// repli « stub » en logs si aucun SMTP n'est défini).

// POST /api/auth/register
router.post(
  '/register',
  rateLimit('register', 20),
  asyncHandler(async (req, res) => {
    const username = clean(req.body.username, 40);
    const email = clean(req.body.email, 120).toLowerCase();
    const phone = clean(req.body.phone, 20);
    const password = String(req.body.password || '');
    const bio = clean(req.body.bio, 500);

    if (!username || username.length < 3) return badRequest(res, "Le nom d'utilisateur doit contenir au moins 3 caractères.");
    if (!isValidEmail(email)) return badRequest(res, 'Adresse e-mail invalide.');
    if (!isValidPassword(password)) return badRequest(res, 'Le mot de passe doit contenir au moins 8 caractères.');
    if (!isValidPhone(phone)) return badRequest(res, 'Numéro de téléphone invalide.');
    if (req.body.consent !== true) return badRequest(res, "Vous devez accepter les conditions d'utilisation pour créer un compte.");

    const exists = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(username, email);
    if (exists) return badRequest(res, "Ce nom d'utilisateur ou cet e-mail est déjà utilisé.");

    const cfg = RL();
    const created = db.prepare(
      `INSERT INTO users (username, email, phone, passwordHash, bio, consentAt, role, status, createdAt, updatedAt)
       VALUES (?,?,?,?,?,?,'MEMBER','ACTIVE',?,?)`
    ).run(username, email, phone || null, hashPassword(password), bio || null, now(), now(), now());
    const userId = Number(created.lastInsertRowid);
    db.prepare('INSERT INTO user_reputation (userId) VALUES (?)').run(userId);
    recalculateReputation(userId);
    logAudit(userId, 'USER_REGISTERED', 'USER', userId, { username, email }, req);

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    setAuthCookies(res, user);
    const devToken = await sendVerification(req, user);
    const payload = { user: publicSafe(user) };
    if (devToken) payload.devToken = devToken;
    res.status(201).json(payload);
  })
);

// POST /api/auth/login
router.post(
  '/login',
  rateLimit('login', 20),
  asyncHandler((req, res) => {
    const identifier = clean(req.body.identifier || req.body.email || req.body.username, 120).toLowerCase();
    const password = String(req.body.password || '');
    if (!identifier || !password) return badRequest(res, 'Identifiant et mot de passe requis.');

    const user = db
      .prepare('SELECT * FROM users WHERE lower(email) = ? OR lower(username) = ?')
      .get(identifier, identifier);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Identifiants incorrects.' });
    }
    if (user.status === 'BANNED') return res.status(403).json({ error: 'Compte banni.' });
    if (user.status === 'SUSPENDED') return res.status(403).json({ error: 'Compte suspendu temporairement.' });
    if (user.status === 'DELETED') return res.status(403).json({ error: 'Ce compte a été supprimé.' });

    touchLastLogin(user.id);
    logAudit(user.id, 'USER_LOGIN', 'USER', user.id, null, req);
    setAuthCookies(res, user);
    res.json({ user: publicSafe(user) });
  })
);

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  if (req.user) logAudit(req.user.id, 'USER_LOGOUT', 'USER', req.user.id, null, req);
  clearAuthCookies(res);
  res.json({ ok: true });
});

// GET /api/auth/me
router.get(
  '/me',
  authRequired,
  asyncHandler((req, res) => {
    const rep = db.prepare('SELECT * FROM user_reputation WHERE userId = ?').get(req.user.id);
    const pharmacy = db
      .prepare(
        `SELECT pm.pharmacyId, pm.role, p.name, p.slug FROM pharmacy_member pm
         JOIN pharmacy p ON p.id = pm.pharmacyId WHERE pm.userId = ? AND pm.status = 'ACTIVE'`
      )
      .get(req.user.id);
    res.json({ user: { ...publicSafe(req.user), email: req.user.email, phone: req.user.phone }, reputation: rep, pharmacy: pharmacy || null });
  })
);

// POST /api/auth/forgot-password
router.post(
  '/forgot-password',
  rateLimit('forgot', 10),
  asyncHandler(async (req, res) => {
    const email = clean(req.body.email, 120).toLowerCase();
    const user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email);
    if (user) {
      const token = makeToken();
      db.prepare('INSERT INTO token (userId, token, purpose, expiresAt) VALUES (?,?,?,?)').run(
        user.id,
        token,
        'RESET_PASSWORD',
        new Date(Date.now() + 3600000).toISOString().slice(0, 19).replace('T', ' ')
      );
      await sendPasswordResetEmail(email, resetUrlFor(req, token));
    }
    // Ne jamais révéler si l'e-mail existe.
    // Le jeton n'est exposé dans la réponse qu'en mode démonstration ET sans
    // SMTP configuré : sinon, toute personne connaissant l'e-mail pourrait
    // réinitialiser le compte. ('0' doit rester désactivé : contrôle strict.)
    const demo = getConfig('demo_mode') === '1' || getConfig('demo_mode') === 1;
    const payload = { ok: true, message: 'Si un compte existe, un lien a été envoyé.' };
    if (demo && user && !isMailConfigured()) {
      const row = db.prepare('SELECT token FROM token WHERE userId = ? ORDER BY id DESC LIMIT 1').get(user.id);
      if (row) payload.devToken = row.token;
    }
    res.json(payload);
  })
);

// POST /api/auth/reset-password
router.post(
  '/reset-password',
  asyncHandler((req, res) => {
    const token = clean(req.body.token, 100);
    const password = String(req.body.password || '');
    if (!isValidPassword(password)) return badRequest(res, 'Le mot de passe doit contenir au moins 8 caractères.');
    const row = db.prepare(`SELECT * FROM token WHERE token = ? AND purpose = 'RESET_PASSWORD' AND usedAt IS NULL`).get(token);
    if (!row || new Date(row.expiresAt) < new Date()) return badRequest(res, 'Lien invalide ou expiré.');
    db.prepare('UPDATE users SET passwordHash = ?, updatedAt = ? WHERE id = ?').run(hashPassword(password), now(), row.userId);
    db.prepare('UPDATE token SET usedAt = ? WHERE id = ?').run(now(), row.id);
    logAudit(row.userId, 'PASSWORD_RESET', 'USER', row.userId, null, req);
    res.json({ ok: true, message: 'Mot de passe mis à jour.' });
  })
);

// POST /api/auth/change-password
router.post(
  '/change-password',
  authRequired,
  asyncHandler((req, res) => {
    const current = String(req.body.current || '');
    const next = String(req.body.next || '');
    if (!verifyPassword(current, req.user.passwordHash)) return badRequest(res, 'Mot de passe actuel incorrect.');
    if (!isValidPassword(next)) return badRequest(res, 'Le nouveau mot de passe doit contenir au moins 8 caractères.');
    // tokenVersion +1 : toutes les autres sessions (volées ou oubliées) sont invalidées ;
    // la session actuelle est réémise avec la nouvelle version.
    db.prepare('UPDATE users SET passwordHash = ?, tokenVersion = coalesce(tokenVersion, 0) + 1, updatedAt = ? WHERE id = ?')
      .run(hashPassword(next), now(), req.user.id);
    logAudit(req.user.id, 'PASSWORD_CHANGED', 'USER', req.user.id, null, req);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    setAuthCookies(res, user);
    res.json({ ok: true, message: 'Mot de passe modifié. Les autres appareils ont été déconnectés.' });
  })
);

// POST /api/auth/logout-all — « Déconnecter tous les appareils »
router.post(
  '/logout-all',
  authRequired,
  asyncHandler((req, res) => {
    db.prepare('UPDATE users SET tokenVersion = coalesce(tokenVersion, 0) + 1, updatedAt = ? WHERE id = ?').run(now(), req.user.id);
    logAudit(req.user.id, 'LOGOUT_ALL', 'USER', req.user.id, null, req);
    clearAuthCookies(res);
    res.json({ ok: true, message: 'Tous les appareils ont été déconnectés.' });
  })
);

// POST /api/auth/verify-email — confirmation par jeton reçu par e-mail.
// Gère l'inscription (VERIFY_EMAIL) et le changement d'adresse (CHANGE_EMAIL :
// l'adresse en attente devient l'adresse du compte, uniquement après ce clic).
router.post(
  '/verify-email',
  rateLimit('verify-email', 20),
  asyncHandler((req, res) => {
    const token = clean(req.body.token, 100);
    const row = db.prepare(`SELECT * FROM token WHERE token = ? AND purpose IN ('VERIFY_EMAIL', 'CHANGE_EMAIL') AND usedAt IS NULL`).get(token);
    if (!row || new Date(row.expiresAt) < new Date()) return badRequest(res, 'Lien de vérification invalide ou expiré.');
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(row.userId);
    if (!user) return badRequest(res, 'Lien de vérification invalide ou expiré.');

    if (row.purpose === 'CHANGE_EMAIL') {
      if (!user.pendingEmail) return badRequest(res, 'Ce changement d’e-mail a été annulé ou déjà appliqué.');
      const taken = db.prepare('SELECT id FROM users WHERE lower(email) = ? AND id != ?').get(user.pendingEmail, user.id);
      if (taken) return badRequest(res, 'Cette adresse est entre-temps utilisée par un autre compte.');
      db.prepare('UPDATE users SET email = ?, pendingEmail = NULL, emailVerified = 1, updatedAt = ? WHERE id = ?')
        .run(user.pendingEmail, now(), user.id);
      db.prepare('UPDATE token SET usedAt = ? WHERE id = ?').run(now(), row.id);
      logAudit(user.id, 'EMAIL_CHANGED', 'USER', user.id, null, req);
      return res.json({ ok: true, changed: true, message: 'Nouvelle adresse e-mail confirmée. C’est désormais l’adresse de votre compte.' });
    }

    db.prepare('UPDATE users SET emailVerified = 1, updatedAt = ? WHERE id = ?').run(now(), row.userId);
    db.prepare('UPDATE token SET usedAt = ? WHERE id = ?').run(now(), row.id);
    logAudit(row.userId, 'EMAIL_VERIFIED', 'USER', row.userId, null, req);
    res.json({ ok: true, message: 'Adresse e-mail vérifiée. Merci !' });
  })
);

// POST /api/auth/resend-verification — renvoie le lien de vérification (utilisateur connecté)
router.post(
  '/resend-verification',
  authRequired,
  rateLimit('resend-verification', 5),
  asyncHandler(async (req, res) => {
    if (req.user.emailVerified) return res.json({ ok: true, alreadyVerified: true });
    const devToken = await sendVerification(req, req.user);
    const payload = { ok: true, message: 'E-mail de vérification envoyé.' };
    if (devToken) payload.devToken = devToken;
    res.json(payload);
  })
);

// GET /api/auth/check-username?username= — disponibilité du pseudo en direct (inscription)
router.get(
  '/check-username',
  rateLimit('check-username', 30),
  asyncHandler((req, res) => {
    const username = clean(req.query.username, 40);
    if (!username || username.length < 3) return res.json({ available: false, reason: 'too-short' });
    const taken = db.prepare('SELECT id FROM users WHERE lower(username) = lower(?)').get(username);
    res.json({ available: !taken });
  })
);

// --- Connexion Google (OAuth 2.0) -------------------------------------------
// GET /api/auth/google : redirige vers l'écran de connexion Google (si configuré).
// GET /api/auth/google/callback : retour de Google -> session MediList créée ou
// retrouvée par sujet Google / e-mail vérifié, puis redirection vers l'accueil.
router.get(
  '/google',
  asyncHandler((req, res) => {
    if (!googleConfigured()) return res.redirect('/connexion?error=google_not_configured');
    const state = newGoogleState();
    const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
    res.append('Set-Cookie', `${GOOGLE_STATE_COOKIE}=${state}; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=600${secure}`);
    res.redirect(buildGoogleAuthUrl(req, state));
  })
);

router.get(
  '/google/callback',
  asyncHandler(async (req, res) => {
    const fail = () => res.redirect('/connexion?error=google');
    if (!googleConfigured()) return res.redirect('/connexion?error=google_not_configured');
    const clearState = `${GOOGLE_STATE_COOKIE}=; Path=/api/auth; HttpOnly; SameSite=Lax; Max-Age=0`;
    const stateCookie = req.cookies?.[GOOGLE_STATE_COOKIE];
    const { code, state } = req.query;
    if (!code || !state || !stateCookie || String(state) !== stateCookie) {
      res.append('Set-Cookie', clearState);
      return fail();
    }
    let profile;
    try {
      profile = await exchangeGoogleCode(req, String(code));
    } catch (e) {
      console.error('[google] Échange du code impossible :', e.message);
      res.append('Set-Cookie', clearState);
      return fail();
    }
    let result;
    try {
      result = findOrCreateGoogleUser(profile, req);
    } catch (e) {
      console.error('[google] Compte impossible à créer/retrouver :', e.message);
      res.append('Set-Cookie', clearState);
      return fail();
    }
    const { user } = result;
    if (user.status === 'BANNED' || user.status === 'SUSPENDED' || user.status === 'DELETED') {
      res.append('Set-Cookie', clearState);
      return fail();
    }
    touchLastLogin(user.id);
    setAuthCookies(res, user);
    res.append('Set-Cookie', clearState);
    logAudit(user.id, 'USER_LOGIN_GOOGLE', 'USER', user.id, { created: result.created, linked: result.linked }, req);
    res.redirect('/');
  })
);

function publicSafe(u) {
  const city = u.cityId ? db.prepare('SELECT name FROM city WHERE id = ?').get(u.cityId) : null;
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName || null,
    avatarUrl: avatarDisplayUrl(u),
    bio: u.bio,
    role: u.role,
    status: u.status,
    reputationScore: u.reputationScore,
    emailVerified: u.emailVerified,
    phoneVerified: u.phoneVerified,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    isDemo: u.isDemo,
    // Champs du compte connecté (session propre uniquement)
    cityId: u.cityId || null,
    cityName: city?.name || null,
    birthDate: u.birthDate || null,
    occupation: u.occupation || null,
    websiteUrl: u.websiteUrl || null,
    pendingEmail: u.pendingEmail || null,
    profilePublic: u.profilePublic ?? 1,
    notifyPrices: u.notifyPrices ?? 1,
    notifyComments: u.notifyComments ?? 1,
    notifyModeration: u.notifyModeration ?? 1,
    hasGoogle: Boolean(u.googleSub)
  };
}

export default router;
