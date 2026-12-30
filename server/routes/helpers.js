// Helpers partagés des routes
export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}

export function paginate(req, defaultLimit = 20, maxLimit = 100) {
  let page = parseInt(req.query.page, 10);
  let limit = parseInt(req.query.limit, 10);
  if (!Number.isFinite(page) || page < 1) page = 1;
  if (!Number.isFinite(limit) || limit < 1) limit = defaultLimit;
  limit = Math.min(limit, maxLimit);
  return { page, limit, offset: (page - 1) * limit };
}

export function intOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
}

export function badRequest(res, message) {
  return res.status(400).json({ error: message });
}
export function notFound(res, message = 'Ressource introuvable') {
  return res.status(404).json({ error: message });
}
export function forbidden(res, message = 'Action non autorisée') {
  return res.status(403).json({ error: message });
}

// Nettoyage basique des entrées texte (le rendu React échappe de toute façon)
const CTRL = new RegExp('[' + String.fromCharCode(92) + 'u0000-' + String.fromCharCode(92) + 'u001F' + String.fromCharCode(92) + 'u007F]', 'g');
export function clean(v, max = 5000) {
  if (v === null || v === undefined) return '';
  return String(v).replace(CTRL, '').trim().slice(0, max);
}

export function isValidEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || ''));
}

export function isValidPassword(v) {
  return String(v || '').length >= 8;
}

export function isValidPhone(v) {
  if (!v) return true;
  return /^\+?[0-9]{8,15}$/.test(String(v).replace(/[\s-]/g, ''));
}
