// Service des fichiers de preuve (images)
import { Router } from 'express';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { db } from '../db.js';
import { asyncHandler, notFound, intOrNull } from './helpers.js';
import { UPLOAD_DIR } from '../uploads.js';

const router = Router();

router.get(
  '/:id/file',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const proof = db
      .prepare("SELECT * FROM price_report_proof WHERE id = ? AND status IN ('PENDING','ACCEPTED','REJECTED')")
      .get(id);
    if (!proof) return notFound(res);
    const file = join(UPLOAD_DIR, proof.storageKey);
    if (!existsSync(file)) return notFound(res, 'Fichier absent.');
    res.setHeader('Content-Type', proof.mimeType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(readFileSync(file));
  })
);

export default router;
