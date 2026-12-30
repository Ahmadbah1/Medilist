// Recherche globale : médicaments, publications, pharmacies, utilisateurs
import { Router } from 'express';
import { db } from '../db.js';
import { asyncHandler, clean } from './helpers.js';
import { searchMedicines } from '../queries.js';

const router = Router();

router.get(
  '/',
  asyncHandler((req, res) => {
    const q = clean(req.query.q, 100);
    if (!q) return res.json({ medicines: [], posts: [], pharmacies: [], users: [] });
    const like = `%${q.toLowerCase()}%`;
    const med = searchMedicines(q, { limit: 10 }).rows.map((m) => ({
      id: m.id, label: m.commercialName, sub: [m.activeIngredient, m.dosage, m.dosageUnit].filter(Boolean).join(' ')
    }));
    const posts = db
      .prepare(
        `SELECT id, title, type, createdAt FROM post WHERE status='PUBLISHED' AND (LOWER(title) LIKE ? OR LOWER(content) LIKE ?)
         ORDER BY createdAt DESC LIMIT 10`
      )
      .all(like, like);
    const pharmacies = db
      .prepare(
        `SELECT id, name, address, verificationStatus FROM pharmacy WHERE LOWER(name) LIKE ? OR LOWER(address) LIKE ? ORDER BY name LIMIT 10`
      )
      .all(like, like);
    const users = db
      .prepare(
        `SELECT id, username, role, reputationScore FROM users WHERE status != 'DELETED' AND LOWER(username) LIKE ? ORDER BY username LIMIT 5`
      )
      .all(like);
    res.json({ medicines: med, posts, pharmacies, users });
  })
);

export default router;
