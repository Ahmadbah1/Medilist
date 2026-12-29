// Commentaires : création, réponses imbriquées, votes, modération
import { Router } from 'express';
import { db, now, logAudit } from '../db.js';
import { authRequired } from '../middleware/auth.js';
import { rateLimit } from '../middleware/rateLimit.js';
import { asyncHandler, badRequest, notFound, forbidden, clean, intOrNull } from './helpers.js';
import { commentTree, userCommentVote } from '../queries.js';
import { createNotification } from '../notify.js';
import { getConfig } from '../db.js';

const router = Router();
const RL = () => getConfig('rateLimit');

// GET /api/comments?postId=
router.get(
  '/',
  asyncHandler((req, res) => {
    const postId = intOrNull(req.query.postId);
    if (!postId) return badRequest(res, 'postId requis.');
    res.json({ comments: commentTree(postId) });
  })
);

// POST /api/comments
router.post(
  '/',
  authRequired,
  rateLimit('comment', RL().commentsPerHour || 30),
  asyncHandler((req, res) => {
    const postId = intOrNull(req.body.postId);
    const parentCommentId = intOrNull(req.body.parentCommentId);
    const content = clean(req.body.content, 3000);
    if (!postId) return badRequest(res, 'postId requis.');
    if (!content) return badRequest(res, 'Le commentaire ne peut pas être vide.');
    const post = db.prepare('SELECT * FROM post WHERE id = ?').get(postId);
    if (!post) return notFound(res, 'Publication introuvable.');
    if (post.status === 'REMOVED') return badRequest(res, 'Cette publication a été retirée.');
    if (parentCommentId) {
      const parent = db.prepare('SELECT * FROM comment WHERE id = ? AND postId = ?').get(parentCommentId, postId);
      if (!parent) return badRequest(res, 'Commentaire parent introuvable.');
    }
    const created = db.prepare(
      `INSERT INTO comment (postId, authorId, parentCommentId, content, status, createdAt, updatedAt)
       VALUES (?,?,?,?, 'PUBLISHED', ?, ?)`
    ).run(postId, req.user.id, parentCommentId, content, now(), now());
    const id = Number(created.lastInsertRowid);
    logAudit(req.user.id, 'COMMENT_CREATED', 'COMMENT', id, { postId }, req);

    // Notifications : auteur du post + auteur du commentaire parent (sans spam)
    if (post.authorId !== req.user.id) {
      createNotification(post.authorId, 'COMMENT_REPLY', 'Nouveau commentaire', `${req.user.username} a commenté votre publication.`, 'POST', postId);
    }
    if (parentCommentId) {
      const parent = db.prepare('SELECT authorId FROM comment WHERE id = ?').get(parentCommentId);
      if (parent && parent.authorId !== req.user.id && parent.authorId !== post.authorId) {
        createNotification(parent.authorId, 'COMMENT_REPLY', 'Nouvelle réponse', `${req.user.username} a répondu à votre commentaire.`, 'COMMENT', parentCommentId);
      }
    }
    res.status(201).json({ id, comments: commentTree(postId) });
  })
);

// PUT /api/comments/:id
router.put(
  '/:id',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const comment = db.prepare('SELECT * FROM comment WHERE id = ?').get(id);
    if (!comment) return notFound(res);
    if (comment.authorId !== req.user.id && !['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role)) {
      return forbidden(res);
    }
    const content = clean(req.body.content, 3000);
    if (!content) return badRequest(res, 'Le commentaire ne peut pas être vide.');
    db.prepare('UPDATE comment SET content=?, updatedAt=? WHERE id=?').run(content, now(), id);
    res.json({ ok: true, comments: commentTree(comment.postId) });
  })
);

// DELETE /api/comments/:id
router.delete(
  '/:id',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const comment = db.prepare('SELECT * FROM comment WHERE id = ?').get(id);
    if (!comment) return notFound(res);
    const isStaff = ['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(req.user.role);
    if (comment.authorId !== req.user.id && !isStaff) return forbidden(res);
    db.prepare("UPDATE comment SET status='REMOVED', updatedAt=? WHERE id=?").run(now(), id);
    logAudit(req.user.id, 'COMMENT_REMOVED', 'COMMENT', id, { by: isStaff ? 'staff' : 'author' }, req);
    res.json({ ok: true, comments: commentTree(comment.postId) });
  })
);

// POST /api/comments/:id/vote
router.post(
  '/:id/vote',
  authRequired,
  rateLimit('vote', RL().votesPerHour || 60),
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    const type = req.body.type === 'DOWNVOTE' ? 'DOWNVOTE' : 'UPVOTE';
    if (!db.prepare('SELECT id FROM comment WHERE id = ?').get(id)) return notFound(res);
    db.prepare('DELETE FROM comment_vote WHERE commentId=? AND userId=?').run(id, req.user.id);
    db.prepare('INSERT INTO comment_vote (commentId, userId, type) VALUES (?,?,?)').run(id, req.user.id, type);
    res.json({ ok: true, myVote: type });
  })
);

router.delete(
  '/:id/vote',
  authRequired,
  asyncHandler((req, res) => {
    const id = intOrNull(req.params.id);
    db.prepare('DELETE FROM comment_vote WHERE commentId=? AND userId=?').run(id, req.user.id);
    res.json({ ok: true, myVote: null });
  })
);

export default router;
