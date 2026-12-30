// Stockage des preuves (images). Validation MIME + taille côté serveur.
import multer from 'multer';
import { mkdirSync } from 'node:fs';
import { join, extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
// Vercel : FS projet en lecture seule → /tmp (éphémère). UPLOAD_DIR peut forcer un chemin.
export const UPLOAD_DIR =
  process.env.UPLOAD_DIR ||
  (process.env.VERCEL ? '/tmp/medilist-uploads' : join(__dirname, '..', 'data', 'uploads'));
mkdirSync(UPLOAD_DIR, { recursive: true });

const ALLOWED = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};

const storage = multer.diskStorage({
  destination: UPLOAD_DIR,
  filename: (req, file, cb) => {
    cb(null, `${randomUUID()}${ALLOWED[file.mimetype] || '.bin'}`);
  }
});

export const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 Mo max
  fileFilter: (req, file, cb) => {
    if (!ALLOWED[file.mimetype]) {
      return cb(new Error('Format non autorisé. Utilisez JPG, PNG ou WebP.'));
    }
    cb(null, true);
  }
});
