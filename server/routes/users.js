// Profils publics et recherche d'utilisateurs
import { Router } from 'express';
import { db, avatarDisplayUrl } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { asyncHandler, notFound, badRequest, clean, intOrNull } from './helpers.js';
import { priceReportRows } from '../queries.js';

const router = Router();

// GET /api/users/search?q= — recherche de nom d'utilisateur (authentifié)
router.get(
  '/search',
  authRequired,
  asyncHandler((req, res) => {
    const q = clean(req.query.q, 60);
    if (!q) return badRequest(res, 'q requis.');
    const rows = db
      .prepare(
        `SELECT id, username, displayName, avatarUrl, avatarFile, role, reputationScore FROM users
         WHERE username LIKE ? AND status != 'DELETED' AND (profilePublic = 1 OR id = ?) ORDER BY username LIMIT 10`
      )
      .all(`%${q.toLowerCase()}%`, req.user.id);
    res.json({ users: rows.map((r) => ({ ...r, avatarFile: undefined, avatarUrl: avatarDisplayUrl(r) })) });
  })
);

// GET /api/users/:id — profil public (jamais d'e-mail, téléphone, IP ou signaux)
router.get(
  '/:id',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!user || user.status === 'DELETED') return notFound(res, 'Utilisateur introuvable.');
    // Profil privé : seuls le propriétaire et l'équipe de modération voient le détail
    const isOwner = req.user && req.user.id === user.id;
    const isStaff = req.user && ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
    if (user.profilePublic === 0 && !isOwner && !isStaff) {
      return res.json({
        user: {
          id: user.id, username: user.username, displayName: user.displayName || null,
          avatarUrl: avatarDisplayUrl(user), role: user.role, status: user.status,
          reputationScore: user.reputationScore, createdAt: user.createdAt, isDemo: user.isDemo
        },
        private: true,
        reputation: null, stats: null, recentContributions: [], pharmacy: null
      });
    }
    const city = user.cityId ? db.prepare('SELECT name FROM city WHERE id = ?').get(user.cityId) : null;
    const rep = db.prepare('SELECT * FROM user_reputation WHERE userId = ?').get(id);
    const contributions = priceReportRows({ authorId: id, status: ['ACTIVE'], limit: 5 });
    const totalReports = db.prepare("SELECT COUNT(*) n FROM price_report WHERE authorId=? AND status='ACTIVE'").get(id).n;
    const totalConfirmations = db.prepare('SELECT COUNT(*) n FROM price_confirmation WHERE userId=?').get(id).n;
    const pharmacy = db
      .prepare(
        `SELECT pm.pharmacyId, p.name, p.slug FROM pharmacy_member pm JOIN pharmacy p ON p.id=pm.pharmacyId
         WHERE pm.userId=? AND pm.status='ACTIVE' LIMIT 1`
      )
      .get(id);
    res.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName || null,
        avatarUrl: avatarDisplayUrl(user),
        bio: user.bio,
        cityName: city?.name || null,
        occupation: user.occupation || null,
        websiteUrl: user.websiteUrl || null,
        role: user.role,
        status: user.status,
        reputationScore: user.reputationScore,
        createdAt: user.createdAt,
        isDemo: user.isDemo
      },
      reputation: rep,
      stats: { totalReports, totalConfirmations },
      recentContributions: contributions,
      pharmacy
    });
  })
);

export default router;
