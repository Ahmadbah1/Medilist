// MediList — démarrage du serveur (local / Docker / VPS)
// Sur Vercel, l'application est servie par la fonction serverless api/index.js.
import app from './app.js';

const PORT = process.env.PORT || 3000;
if (process.env.NODE_ENV === 'production' && !process.env.JWT_SECRET) {
  console.warn("[medilist] ATTENTION : JWT_SECRET non defini en production — definissez un secret fort et stable dans l’environnement.");
}

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[medilist] Serveur démarré sur http://0.0.0.0:${PORT}`);
});
