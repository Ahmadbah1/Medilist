// MediList — application Express (API + SPA)
// Utilisée telle quelle en local/Docker (server/index.js écoute le port) et
// comme fonction serverless sur Vercel (api/index.js exporte cette app).
import express from 'express';
import cookieParser from 'cookie-parser';
import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { getConfig } from './db.js';
import { seed } from './seed.js';
import { csrfProtection, optionalAuth } from './middleware/auth.js';
import { googleConfigured } from './google.js';
import { isMailConfigured } from './mail.js';

import authRoutes from './routes/auth.js';
import medicinesRoutes from './routes/medicines.js';
import pharmaciesRoutes from './routes/pharmacies.js';
import pricesRoutes from './routes/prices.js';
import proofsRoutes from './routes/proofs.js';
import postsRoutes from './routes/posts.js';
import commentsRoutes from './routes/comments.js';
import notificationsRoutes from './routes/notifications.js';
import reportsRoutes from './routes/reports.js';
import usersRoutes from './routes/users.js';
import meRoutes from './routes/me.js';
import avatarsRoutes from './routes/avatars.js';
import pharmacyPhotosRoutes from './routes/pharmacyPhotos.js';
import geographyRoutes from './routes/geography.js';
import searchRoutes from './routes/search.js';
import statsRoutes from './routes/stats.js';
import moderationRoutes from './routes/moderation.js';
import adminRoutes from './routes/admin.js';
import pushRoutes from './routes/push.js';
import { pushConfigured, pushPublicKey } from './push.js';
import { seoMiddleware } from './seo.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = join(__dirname, '..', 'client', 'dist');
// Données de démonstration au premier démarrage
try {
  const seeded = seed();
  if (seeded) console.log('[medilist] Données de démonstration initialisées (identifiées comme fictives).');
} catch (e) {
  console.error('[medilist] Échec de l\'initialisation des données :', e);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(cookieParser());

// En-têtes de sécurité de base
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Chargement optionnel de l'utilisateur connecté (rôles vérifiés côté serveur ensuite)
app.use(optionalAuth);

// CSRF pour les mutations basées sur les cookies
app.use('/api', csrfProtection);

// Journal minimal
app.use((req, res, next) => {
  if (req.path.startsWith('/api')) {
    res.on('finish', () => {
      if (res.statusCode >= 500) console.error(`[${req.method}] ${req.originalUrl} -> ${res.statusCode}`);
    });
  }
  next();
});

app.get('/api/health', (req, res) => res.json({ ok: true, app: 'MediList', time: new Date().toISOString() }));

// Métadonnées publiques (identité, mode démonstration)
app.get('/api/meta', (req, res) => {
  res.json({
    siteName: getConfig('site_name'),
    slogan: getConfig('slogan'),
    country: getConfig('country'),
    currency: getConfig('currency'),
    language: getConfig('language'),
    demoMode: getConfig('demo_mode') === '1' || getConfig('demo_mode') === 1,
    googleAuth: googleConfigured(),
    mailConfigured: isMailConfigured(),
    pushConfigured: pushConfigured(),
    pushPublicKey: pushPublicKey()
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/medicines', medicinesRoutes);
app.use('/api/pharmacies', pharmaciesRoutes);
app.use('/api/prices', pricesRoutes);
app.use('/api/proofs', proofsRoutes);
app.use('/api/posts', postsRoutes);
app.use('/api/comments', commentsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/me', meRoutes);
app.use('/api/push', pushRoutes);
app.use('/api/avatars', avatarsRoutes);
app.use('/api/pharmacy-photos', pharmacyPhotosRoutes);
app.use('/api/geography', geographyRoutes);
app.use('/api/search', searchRoutes);
app.use('/api/stats', statsRoutes);
app.use('/api/moderation', moderationRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'Route API introuvable' }));

// Aperçus sociaux injectés pour les crawlers (WhatsApp/Facebook) sur les fiches
app.use(seoMiddleware);

// --- Frontend (SPA) ---------------------------------------------------------
if (existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST, { maxAge: '1h', index: false }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    res.sendFile(join(CLIENT_DIST, 'index.html'));
  });
} else {
  app.get('*', (req, res) => {
    res.status(200).send(
      '<!doctype html><meta charset="utf-8"><title>MediList</title>' +
        '<body style="font-family:system-ui;padding:2rem">' +
        '<h1>MediList 🇨🇲</h1><p>API prête. Le frontend n\'est pas encore construit (<code>npm run build</code>).</p>' +
        '<p><a href="/api/health">/api/health</a></p></body>'
    );
  });
}

// --- Gestion des erreurs -----------------------------------------------------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.name === 'MulterError') {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop volumineux (5 Mo maximum).' : 'Erreur de téléversement.';
    return res.status(400).json({ error: msg });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Corps de requête JSON invalide.' });
  }
  console.error('[medilist] Erreur :', err);
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

export default app;
