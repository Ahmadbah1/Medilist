// Détail d'une publication : votes, sauvegardes, commentaires imbriqués, signalement
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, timeAgo, formatNumber } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Avatar, RoleBadge, ContributorBadge } from '../components/ui.jsx';
import ReportModal from '../components/ReportModal.jsx';
import { useLang } from '../i18n.jsx';

export default function PostDetail() {
  const { t } = useLang();
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [newComment, setNewComment] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [showReport, setShowReport] = useState(false);
  const [tick, setTick] = useState(0);

  const { data, loading, reload } = useAsync(() => api.get(`/posts/${id}`), [id, tick]);
  const post = data?.post;
  const comments = data?.comments || [];

  async function vote(voteType) {
    if (!user) { navigate('/connexion'); return; }
    try {
      if (post.myVote === voteType) await api.del(`/posts/${id}/vote`);
      else await api.post(`/posts/${id}/vote`, { type: voteType });
      setTick((t) => t + 1);
    } catch (e) { showToast(e.message, 'error'); }
  }

  async function save() {
    if (!user) { navigate('/connexion'); return; }
    try {
      if (post.saved) await api.del(`/posts/${id}/save`);
      else await api.post(`/posts/${id}/save`, {});
      setTick((t) => t + 1);
    } catch (e) { showToast(e.message, 'error'); }
  }

  async function submitComment(parentId, text) {
    if (!text.trim()) return;
    try {
      await api.post('/comments', { postId: Number(id), parentCommentId: parentId || null, content: text.trim() });
      setNewComment(''); setReplyText(''); setReplyTo(null);
      setTick((t) => t + 1);
    } catch (e) { showToast(e.message, 'error'); }
  }

  async function deletePost() {
    if (!confirm(t('deletePostConfirm'))) return;
    try { await api.del(`/posts/${id}`); showToast(t('postDeletedToast')); navigate('/communaute'); }
    catch (e) { showToast(e.message, 'error'); }
  }

  if (loading && !data) return <div className="container"><Loading /></div>;
  if (!post) return <div className="container"><EmptyState title={t('postNotFoundTitle')} /></div>;

  const isMine = user && user.id === post.authorId;

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/communaute">{t('community')}</Link> › {post.type}</div>
      </div>

      <article className="card">
        <div style={{ display: 'flex', gap: 12 }}>
          <div className="center" style={{ minWidth: 52 }}>
            <button className={`btn small ghost ${post.myVote === 'UPVOTE' ? 'primary' : ''}`} onClick={() => vote('UPVOTE')}>▲</button>
            <div style={{ fontWeight: 750, margin: '4px 0' }}>{formatNumber((post.upvotes || 0) - (post.downvotes || 0))}</div>
            <button className={`btn small ghost ${post.myVote === 'DOWNVOTE' ? 'primary' : ''}`} onClick={() => vote('DOWNVOTE')}>▼</button>
          </div>
          <div style={{ flex: 1 }}>
            <h1 style={{ fontSize: '1.35rem' }}>{post.title}</h1>
            <div className="meta">
              <span className="m"><Avatar user={post.author} size={22} /> <Link to={`/utilisateurs/${post.authorId}`}>{post.author?.username}</Link> <RoleBadge role={post.author?.role} /></span>
              <span className="m">{timeAgo(post.createdAt)}</span>
              <span className="badge">{post.type}</span>
              {post.medicine && <span className="m">💊 <Link to={`/medicaments/${post.medicine.id}`}>{post.medicine.commercialName}</Link></span>}
              {post.priceReportId && <span className="m"><Link to={`/prix/${post.priceReportId}`}>{t('viewLinkedReport')}</Link></span>}
            </div>
            <p style={{ whiteSpace: 'pre-wrap', marginTop: 12 }}>{post.content}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              <button className="btn ghost small" onClick={save}>{post.saved ? t('savedBtn') : t('saveBtn')}</button>
              <button className="btn ghost small" onClick={() => setShowReport(true)}>{t('reportBtn')}</button>
              {isMine && <button className="btn danger small" onClick={deletePost}>{t('deleteBtn')}</button>}
            </div>
          </div>
        </div>
      </article>

      <section className="section">
        <h2>{t('commentsTitle')} ({comments.length})</h2>
        {user ? (
          <div className="card mb">
            <label>{t('addCommentLbl')}</label>
            <textarea value={newComment} onChange={(e) => setNewComment(e.target.value)} placeholder={t('commentPlaceholder')} maxLength={3000} />
            <button className="btn primary small mt" onClick={() => submitComment(null, newComment)}>{t('commentBtn')}</button>
          </div>
        ) : (
          <div className="card mb center"><Link to="/connexion">{t('signInToComment')}</Link></div>
        )}

        {comments.length === 0 ? <EmptyState title={t('noCommentsTitle')}>{t('noCommentsText')}</EmptyState> : (
          <CommentTree comments={comments} user={user} replyTo={replyTo} setReplyTo={setReplyTo} replyText={replyText} setReplyText={setReplyText}
            onSubmit={(parentId, text) => submitComment(parentId, text)} onChanged={() => setTick((t) => t + 1)} showToast={showToast} navigate={navigate} />
        )}
      </section>

      {showReport && <ReportModal targetType="POST" targetId={post.id} onClose={() => setShowReport(false)} />}
    </div>
  );
}

function CommentTree({ comments, user, replyTo, setReplyTo, replyText, setReplyText, onSubmit, onChanged, showToast, navigate }) {
  const { t } = useLang();
  return comments.map((c) => (
    <div key={c.id} className="comment">
      <div className="meta">
        <span className="m"><Avatar user={{ username: c.authorUsername, avatarUrl: c.avatarUrl }} size={20} /> <Link to={`/utilisateurs/${c.authorId}`}>{c.authorUsername}</Link> <RoleBadge role={c.authorRole} /> <ContributorBadge level={c.authorLevel} /></span>
        <span className="m">{timeAgo(c.createdAt)}</span>
        <span className="m">↑ {c.upvotes || 0} ↓ {c.downvotes || 0}</span>
      </div>
      <p style={{ margin: '6px 0', whiteSpace: 'pre-wrap' }}>{c.content}</p>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button className="btn ghost small" onClick={async () => {
          if (!user) { navigate('/connexion'); return; }
          try { await api.post(`/comments/${c.id}/vote`, { type: 'UPVOTE' }); onChanged?.(); } catch (e) { showToast(e.message, 'error'); }
        }}>{t('helpfulBtn')}</button>
        <button className="btn ghost small" onClick={async () => {
          if (!user) { navigate('/connexion'); return; }
          try { await api.post(`/comments/${c.id}/vote`, { type: 'DOWNVOTE' }); onChanged?.(); } catch (e) { showToast(e.message, 'error'); }
        }}>▼</button>
        {user && <button className="btn ghost small" onClick={() => setReplyTo(replyTo === c.id ? null : c.id)}>{t('replyBtn')}</button>}
        {user && user.id === c.authorId && (
          <button className="btn ghost small" onClick={async () => {
            if (!confirm(t('deleteCommentConfirm'))) return;
            try { await api.del(`/comments/${c.id}`); onChanged?.(); } catch (e) { showToast(e.message, 'error'); }
          }}>{t('deleteBtn')}</button>
        )}
      </div>
      {replyTo === c.id && (
        <div className="card" style={{ marginTop: 8 }}>
          <textarea value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder={t('replyPlaceholder')} />
          <button className="btn primary small mt" onClick={() => onSubmit(c.id, replyText)}>{t('replyBtn')}</button>{' '}
          <button className="btn ghost small" onClick={() => setReplyTo(null)}>{t('cancelBtn')}</button>
        </div>
      )}
      {c.replies?.length > 0 && (
        <div className="replies">
          <CommentTree comments={c.replies} user={user} replyTo={replyTo} setReplyTo={setReplyTo} replyText={replyText} setReplyText={setReplyText} onSubmit={onSubmit} onChanged={onChanged} showToast={showToast} navigate={navigate} />
        </div>
      )}
    </div>
  ));
}
