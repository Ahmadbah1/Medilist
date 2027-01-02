// Connexion Google (OAuth 2.0) — même patron que mail.js : activée uniquement
// si GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET sont définis.
//
// Activation (console Google Cloud → APIs & services → Identifiants →
// « ID client OAuth » de type Application Web), URI de redirection à déclarer :
//   https://<votre-domaine>/api/auth/google/callback
//   http://localhost:3000/api/auth/google/callback   (développement local)
import { randomBytes, randomUUID } from 'node:crypto';
import { db, now, logAudit } from './db.js';
import { hashPassword } from './middleware/auth.js';
import { recalculateReputation } from './trust.js';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_STATE_COOKIE = 'ml_oauth_state';

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

// Points d'accès surchargeables (tests avec un stub local, sans appeler Google)
function tokenUrl() {
  return process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
}
function userinfoUrl() {
  return process.env.GOOGLE_USERINFO_URL || 'https://openidconnect.googleapis.com/v1/userinfo';
}

export function googleRedirectUri(req) {
  const base = (process.env.APP_URL || '').replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
  return `${base}/api/auth/google/callback`;
}

export function newGoogleState() {
  return randomBytes(24).toString('hex');
}

export function buildGoogleAuthUrl(req, state) {
  const u = new URL(AUTH_URL);
  u.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID);
  u.searchParams.set('redirect_uri', googleRedirectUri(req));
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', 'openid email profile');
  u.searchParams.set('state', state);
  u.searchParams.set('access_type', 'online');
  u.searchParams.set('prompt', 'select_account');
  return u.toString();
}

// Échange du code contre un jeton d'accès, puis lecture du profil utilisateur
export async function exchangeGoogleCode(req, code) {
  const res = await fetch(tokenUrl(), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: googleRedirectUri(req),
      grant_type: 'authorization_code'
    })
  });
  if (!res.ok) throw new Error(`Google token endpoint -> ${res.status}`);
  const data = await res.json();
  if (!data.access_token) throw new Error('Google: access_token absent de la réponse');
  const ures = await fetch(userinfoUrl(), { headers: { authorization: `Bearer ${data.access_token}` } });
  if (!ures.ok) throw new Error(`Google userinfo -> ${ures.status}`);
  return ures.json();
}

function cleanGoogleName(s) {
  return String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
}

function uniqueGoogleUsername(profile, email) {
  const base = cleanGoogleName(profile.name) || email.split('@')[0] || 'utilisateur';
  let candidate = base.length >= 3 ? base : `${base}...`.slice(0, 40);
  if (candidate.length < 3) candidate = `${candidate}medilist`.slice(0, 40);
  let i = 1;
  while (db.prepare('SELECT id FROM users WHERE lower(username) = lower(?)').get(candidate)) {
    candidate = `${base.slice(0, 34)}.${++i}`;
  }
  return candidate;
}

// Retrouve (par sujet Google, puis par e-mail vérifié) ou crée le compte MediList.
export function findOrCreateGoogleUser(profile, req) {
  const sub = String(profile.sub || '');
  const email = String(profile.email || '').toLowerCase().trim();
  if (!sub || !email) throw new Error('Profil Google incomplet');
  const emailVerified = profile.email_verified === true || profile.email_verified === 'true';

  // 1) Compte déjà lié à ce sujet Google
  let user = db.prepare('SELECT * FROM users WHERE googleSub = ?').get(sub);
  if (user) return { user, created: false, linked: false };

  // Photo Google éventuelle (utilisée seulement si l'utilisateur n'a pas encore de photo)
  const picture = /^https:\/\/[^\s]+$/.test(String(profile.picture || '')) ? String(profile.picture).slice(0, 500) : null;

  // 2) Compte existant avec le même e-mail (vérifié par Google) -> liaison des deux
  user = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(email);
  if (user) {
    if (!emailVerified) throw new Error('E-mail Google non vérifié');
    if (picture && !user.avatarUrl && !user.avatarFile) {
      db.prepare('UPDATE users SET googleSub = ?, avatarUrl = ?, updatedAt = ? WHERE id = ?').run(sub, picture, now(), user.id);
    } else {
      db.prepare('UPDATE users SET googleSub = ?, updatedAt = ? WHERE id = ?').run(sub, now(), user.id);
    }
    return { user: db.prepare('SELECT * FROM users WHERE id = ?').get(user.id), created: false, linked: true };
  }

  // 3) Nouveau compte
  if (!emailVerified) throw new Error('E-mail Google non vérifié');
  const username = uniqueGoogleUsername(profile, email);
  // Mot de passe inutilisable (secret aléatoire inconnu) : la connexion se fait
  // par Google ; un vrai mot de passe peut être défini ensuite via
  // « Mot de passe oublié » (lien envoyé à l'e-mail du compte).
  const passwordHash = hashPassword(randomUUID() + randomUUID());
  const created = db.prepare(
    `INSERT INTO users (username, email, passwordHash, googleSub, avatarUrl, role, status, emailVerified, createdAt, updatedAt)
     VALUES (?, ?, ?, ?, ?, 'MEMBER', 'ACTIVE', 1, ?, ?)`
  ).run(username, email, passwordHash, sub, picture, now(), now());
  const id = Number(created.lastInsertRowid);
  db.prepare('INSERT INTO user_reputation (userId) VALUES (?)').run(id);
  recalculateReputation(id);
  logAudit(req?.user?.id ?? id, 'USER_REGISTERED_GOOGLE', 'USER', id, { username, email }, req);
  return { user: db.prepare('SELECT * FROM users WHERE id = ?').get(id), created: true, linked: false };
}
