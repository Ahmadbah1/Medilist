// Photos de profil téléversées (publiques : affichées sur les profils publics)
import { Router } from 'express';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { db } from '../db.js';
import { asyncHandler, notFound, intOrNull } from './helpers.js';
import { UPLOAD_DIR } from '../uploads.js';

const router = Router();
const AVATAR_DIR = join(UPLOAD_DIR, 'avatars');
const MIME = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

router.get(
  '/:id',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const user = db.prepare('SELECT id, avatarFile, status FROM users WHERE id = ?').get(id);
    if (!user || user.status === 'DELETED' || !user.avatarFile) return notFound(res, 'Aucune photo.');
    const file = join(AVATAR_DIR, basename(user.avatarFile));
    if (!existsSync(file)) return notFound(res, 'Photo absente.');
    res.setHeader('Content-Type', MIME[extname(file)] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Last-Modified', statSync(file).mtime.toUTCString());
    res.send(readFileSync(file));
  })
);

export default router;
