// Fichiers photo des pharmacies téléversés (les photos par URL externe sont
// servies directement par leur adresse d'origine, ex. Google Maps).
import { Router } from 'express';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { db } from '../db.js';
import { asyncHandler, notFound, intOrNull } from './helpers.js';
import { UPLOAD_DIR } from '../uploads.js';

export const PHARMACY_PHOTO_DIR = join(UPLOAD_DIR, 'pharmacy-photos');

const router = Router();
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

router.get(
  '/:id/file',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const photo = db.prepare('SELECT * FROM pharmacy_photo WHERE id = ? AND storageKey IS NOT NULL').get(id);
    if (!photo) return notFound(res, 'Photo introuvable.');
    const file = join(PHARMACY_PHOTO_DIR, basename(photo.storageKey));
    if (!existsSync(file)) return notFound(res, 'Fichier absent.');
    res.setHeader('Content-Type', MIME[extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Last-Modified', statSync(file).mtime.toUTCString());
    res.send(readFileSync(file));
  })
);

export default router;
