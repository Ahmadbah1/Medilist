// Point d'entrée serverless Vercel : vercel.json réécrit /api/* vers ce fichier.
// L'application Express est identique à celle servie en local/Docker.
import app from '../server/app.js';

export default app;
