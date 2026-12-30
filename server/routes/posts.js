// Publications : liste, détail, création, votes, sauvegardes
import { Router } from 'express';
import { db, now, logAudit } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, paginate, badRequest, notFound, forbidden, clean, intOrNull } from './helpers.js';
import { postRows, commentTree, userVote } from '../queries.js';
import { getConfig } from '../db.js';

const router = Router();
const RL = () => getConfig('rateLimit');

// GET /api/posts
router.get(
  '/',
  asyncHandler((req, res) => {
    const { page, limit, offset } = paginate(req, 15, 50);
    const { rows, total } = postRows({
      status: ['PUBLISHED'],
      type: clean(req.query.type, 20) || null,
      medicineId: intOrNull(req.query.medicineId),
      limit,
      offset,
      sort: clean(req.query.sort, 20) === 'votes' ? 'votes' : 'recent'
    });
    const userId = req.user?.id;
    const decorated = rows.map((r) => ({
      ...r,
      myVote: userId ? userVote(r.id, userId) : null,
      saved: userId ? !!db.prepare('SELECT id FROM saved_post WHERE userId=? AND postId=?').get(userId, r.id) : false
    }));
    res.json({ posts: decorated, total, page, limit });
  })
);

// GET /api/posts/:id
router.get(
  '/:id',
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const post = db.prepare('SELECT * FROM post WHERE id = ?').get(id);
    if (!post) return notFound(res);
    if (post.status !== 'PUBLISHED' && post.authorId !== req.user?.id && !['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user?.role)) {
      return notFound(res);
    }
    const author = db.prepare('SELECT id, username, avatarUrl, role, reputationScore FROM users WHERE id = ?').get(post.authorId);
    const medicine = post.medicineId ? db.prepare('SELECT id, commercialName, dosage, dosageUnit, pharmaceuticalForm FROM medicine WHERE id = ?').get(post.medicineId) : null;
    const comments = commentTree(id);
    const votes = db
      .prepare("SELECT type, COUNT(*) n FROM post_vote WHERE postId = ? GROUP BY type").all(id);
    const up = votes.find((v) => v.type === 'UPVOTE')?.n || 0;
    const down = votes.find((v) => v.type === 'DOWNVOTE')?.n || 0;
    res.json({
      post: { ...post, author, medicine, upvotes: up, downvotes: down, myVote: req.user ? userVote(id, req.user.id) : null,
        saved: req.user ? !!db.prepare('SELECT id FROM saved_post WHERE userId=? AND postId=?').get(req.user.id, id) : false },
      comments
    });
  })
);

// POST /api/posts
router.post(
  '/',
  authRequired,
  rateLimit('post', RL().postsPerHour || 10),
  asyncHandler((req, res) => {
    const title = clean(req.body.title, 200);
    const content = clean(req.body.content, 8000, 8000);
    const type = ['PRICE_REPORT', 'DISCUSSION', 'QUESTION', 'ALERT'].includes(req.body.type) ? req.body.type : 'DISCUSSION';
    if (!title) return badRequest(res, 'Le titre est requis.');
    if (!content) return badRequest(res, 'Le contenu est requis.');
    const medicineId = intOrNull(req.body.medicineId);
    const priceReportId = intOrNull(req.body.priceReportId);
    const created = db.prepare(
      `INSERT INTO post (authorId, title, content, medicineId, priceReportId, type, status, createdAt, updatedAt)
       VALUES (?,?,?,?,?,?, 'PUBLISHED', ?, ?)`
    ).run(req.user.id, title, content, medicineId, priceReportId, type, now(), now());
    const id = Number(created.lastInsertRowid);
    logAudit(req.user.id, 'POST_CREATED', 'POST', id, { type }, req);
    res.status(201).json({ id });
  })
);

// PUT /api/posts/:id
router.put(
  '/:id',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const post = db.prepare('SELECT * FROM post WHERE id = ?').get(id);
    if (!post) return notFound(res);
    if (post.authorId !== req.user.id && !['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role)) {
      return forbidden(res, 'Vous ne pouvez modifier que vos propres publications.');
    }
    const title = clean(req.body.title, 200) || post.title;
    const content = clean(req.body.content, 8000, 8000) || post.content;
    db.prepare('UPDATE post SET title=?, content=?, updatedAt=? WHERE id=?').run(title, content, now(), id);
    logAudit(req.user.id, 'POST_UPDATED', 'POST', id, null, req);
    res.json({ ok: true });
  })
);

// DELETE /api/posts/:id
router.delete(
  '/:id',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const post = db.prepare('SELECT * FROM post WHERE id = ?').get(id);
    if (!post) return notFound(res);
    const isStaff = ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
    if (post.authorId !== req.user.id && !isStaff) return forbidden(res);
    db.prepare("UPDATE post SET status='REMOVED', updatedAt=? WHERE id=?").run(now(), id);
    logAudit(req.user.id, 'POST_REMOVED', 'POST', id, { by: isStaff ? 'staff' : 'author' }, req);
    res.json({ ok: true });
  })
);

// POST /api/posts/:id/vote
router.post(
  '/:id/vote',
  authRequired,
  rateLimit('vote', RL().votesPerHour || 60),
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const type = req.body.type === 'DOWNVOTE' ? 'DOWNVOTE' : 'UPVOTE';
    const post = db.prepare('SELECT id FROM post WHERE id = ?').get(id);
    if (!post) return notFound(res);
    db.prepare('DELETE FROM post_vote WHERE postId=? AND userId=?').run(id, req.user.id);
    db.prepare('INSERT INTO post_vote (postId, userId, type) VALUES (?,?,?)').run(id, req.user.id, type);
    res.json({ ok: true, myVote: type });
  })
);

router.delete(
  '/:id/vote',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    db.prepare('DELETE FROM post_vote WHERE postId=? AND userId=?').run(id, req.user.id);
    res.json({ ok: true, myVote: null });
  })
);

// POST /api/posts/:id/save
router.post(
  '/:id/save',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    if (!db.prepare('SELECT id FROM post WHERE id = ?').get(id)) return notFound(res);
    db.prepare('INSERT OR IGNORE INTO saved_post (userId, postId) VALUES (?,?)').run(req.user.id, id);
    res.json({ saved: true });
  })
);

router.delete(
  '/:id/save',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    db.prepare('DELETE FROM saved_post WHERE userId=? AND postId=?').run(req.user.id, id);
    res.json({ saved: false });
  })
);

export default router;
