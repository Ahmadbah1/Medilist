// Authentification JWT (cookie httpOnly) + contrôle des rôles + CSRF
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { db, now } from '../db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'medilist-dev-secret-change-me';
const COOKIE = 'ml_token';
const CSRF_COOKIE = 'ml_csrf';

export function hashPassword(pw) {
  return bcrypt.hashSync(pw, 10);
}
export function verifyPassword(pw, hash) {
  return bcrypt.compareSync(pw, hash);
}

export function signToken(user) {
  // tv (tokenVersion) : changer de mot de passe ou « tout déconnecter » invalide les anciens jetons
  return jwt.sign({ id: user.id, role: user.role, tv: user.tokenVersion || 0 }, JWT_SECRET, { expiresIn: '7d' });
}

export function newCsrf() {
  return bcrypt.hashSync(String(Date.now()) + Math.random(), 4).replace(/[^a-zA-Z0-9]/g, '').slice(0, 32);
}

export function setAuthCookies(res, user) {
  const token = signToken(user);
  const csrf = newCsrf();
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader('Set-Cookie', [
    `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}${secure}`,
    `${CSRF_COOKIE}=${csrf}; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 3600}${secure}`
  ]);
  return csrf;
}

export function clearAuthCookies(res) {
  res.setHeader('Set-Cookie', [
    `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    `${CSRF_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`
  ]);
}

function readToken(req) {
  const auth = req.headers['authorization'];
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7);
  const cookies = req.cookies || {};
  return cookies[COOKIE] || null;
}

export function loadUser(req) {
  const token = readToken(req);
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payload.id);
    if (!user || user.status === 'DELETED') return null;
    // Session invalidée (mot de passe changé / déconnexion globale) : tv ne correspond plus
    if ((payload.tv || 0) !== (user.tokenVersion || 0)) return null;
    return user;
  } catch {
    return null;
  }
}

// Authentification requise
export function authRequired(req, res, next) {
  const user = loadUser(req);
  if (!user) return res.status(401).json({ error: 'Authentification requise' });
  if (user.status === 'SUSPENDED') {
    return res.status(403).json({ error: 'Compte suspendu. Contactez la modération.' });
  }
  if (user.status === 'BANNED') return res.status(403).json({ error: 'Compte banni.' });
  req.user = user;
  next();
}

// Authentification optionnelle
export function optionalAuth(req, res, next) {
  req.user = loadUser(req);
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentification requise' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Permission insuffisante' });
    }
    next();
  };
}

function csrfCookieValue(csrf) {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${CSRF_COOKIE}=${csrf}; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 3600}${secure}`;
}

function ensureCsrfCookie(req, res) {
  const cookies = req.cookies || {};
  if (!cookies[CSRF_COOKIE]) {
    res.append('Set-Cookie', csrfCookieValue(newCsrf()));
  }
}

// Protection CSRF pour les mutations (cookie). Les clients Bearer en sont exemptés.
// Sur les lectures sûres, un jeton CSRF est émis (cookie non httpOnly, double-submit)
// pour que le premier POST d'un visiteur (inscription, connexion) soit possible.
export function csrfProtection(req, res, next) {
  // Réponses API jamais mises en cache : un cache intermédiaire (CDN/navigateur) ne doit
  // jamais avaler ni resservir un Set-Cookie CSRF (sinon le jeton du client diverge).
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    ensureCsrfCookie(req, res);
    return next();
  }
  const auth = req.headers['authorization'];
  if (auth && auth.startsWith('Bearer ')) return next();
  const cookies = req.cookies || {};
  const cookieToken = cookies[CSRF_COOKIE];
  const headerToken = req.headers['x-csrf-token'];
  if (!cookieToken || !headerToken || cookieToken !== headerToken) {
    // Rotation : on émet un jeton frais dans la réponse 403 pour que le client
    // puisse relire le cookie, renvoyer l'en-tête correspondant et réussir au réessai.
    res.append('Set-Cookie', csrfCookieValue(newCsrf()));
    return res.status(403).json({ error: 'Jeton CSRF invalide' });
  }
  next();
}

export function touchLastLogin(userId) {
  db.prepare('UPDATE users SET lastLoginAt = ? WHERE id = ?').run(now(), userId);
}
