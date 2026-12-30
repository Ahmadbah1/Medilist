// Rate limiting en mémoire (simple, sans infrastructure externe)
const buckets = new Map();

function key(req, name, id) {
  return `${name}:${id || req.ip || 'anon'}`;
}

export function rateLimit(name, maxPerHour) {
  return (req, res, next) => {
    const id = req.user ? `u${req.user.id}` : null;
    const k = key(req, name, id);
    const nowMs = Date.now();
    let b = buckets.get(k);
    if (!b || nowMs > b.resetAt) {
      b = { count: 0, resetAt: nowMs + 3600000 };
      buckets.set(k, b);
    }
    b.count += 1;
    if (b.count > maxPerHour) {
      return res.status(429).json({
        error: 'Trop de requêtes. Réessayez plus tard.',
        retryAfterSeconds: Math.ceil((b.resetAt - nowMs) / 1000)
      });
    }
    next();
  };
}

