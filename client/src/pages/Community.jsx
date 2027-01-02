// Communauté : publications, questions, alertes, votes, sauvegardes
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, timeAgo, formatNumber } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Pagination, Avatar, RoleBadge, ContributorBadge } from '../components/ui.jsx';
import { MedicinePicker } from '../components/fields.jsx';
import { useLang } from '../i18n.jsx';

export default function Community() {
  const { t } = useLang();
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [type, setType] = useState('');
  const [sort, setSort] = useState('recent');
  const [page, setPage] = useState(1);
  const [showForm, setShowForm] = useState(false);
  const medicineId = params.get('medicineId') ? Number(params.get('medicineId')) : null;

  const { data, loading, reload } = useAsync(() => {
    const qs = new URLSearchParams({ page: String(page), limit: '15', sort });
    if (type) qs.set('type', type);
    if (medicineId) qs.set('medicineId', String(medicineId));
    return api.get(`/posts?${qs}`);
  }, [type, sort, page, medicineId]);

  async function vote(post, voteType) {
    if (!user) { navigate('/connexion'); return; }
    try {
      if (post.myVote === voteType) await api.del(`/posts/${post.id}/vote`);
      else await api.post(`/posts/${post.id}/vote`, { type: voteType });
      reload();
    } catch (e) { showToast(e.message, 'error'); }
  }

  async function save(post) {
    if (!user) { navigate('/connexion'); return; }
    try {
      if (post.saved) await api.del(`/posts/${post.id}/save`);
      else await api.post(`/posts/${post.id}/save`, {});
      reload();
    } catch (e) { showToast(e.message, 'error'); }
  }

  const TYPES = [
    { value: '', label: t('typeAll') },
    { value: 'DISCUSSION', label: t('typeDiscussions') },
    { value: 'QUESTION', label: t('typeQuestions') },
    { value: 'ALERT', label: t('typePriceAlerts') },
    { value: 'PRICE_REPORT', label: t('typeLinkedReports') }
  ];
  const posts = data?.posts || [];

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">{t('home')}</Link> › {t('community')}</div>
        <h1>{t('communityTitle')}</h1>
        <p className="muted">{t('communityIntro')}</p>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <div className="tabs" style={{ marginBottom: 0 }}>
          {TYPES.map((t) => (
            <button key={t.value || 'ALL'} className={type === t.value ? 'active' : ''} onClick={() => { setType(t.value); setPage(1); }}>{t.label}</button>
          ))}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)} style={{ width: 'auto' }} aria-label={t('sortAria')}>
          <option value="recent">{t('sortMostRecent')}</option>
          <option value="votes">{t('sortBestVotes')}</option>
        </select>
        {user && <button className="btn primary small" onClick={() => setShowForm(!showForm)}>{t('newPostBtn')}</button>}
        {!user && <Link className="btn outline small" to="/connexion">{t('signInToPublish')}</Link>}
      </div>

      {medicineId && <p className="badge info">{t('linkedToMedicinePrefix')} {medicineId} · <Link to="/communaute">{t('showAllLink')}</Link></p>}

      {showForm && user && <CreatePostForm onDone={() => { setShowForm(false); reload(); }} initialMedicineId={medicineId} />}

      {loading && !data ? <Loading /> : (
        <>
          {posts.length === 0 ? <EmptyState title={t('noPostsTitle')}>{t('noPostsText')}</EmptyState> : posts.map((p) => (
            <article key={p.id} className="card">
              <div style={{ display: 'flex', gap: 12 }}>
                <div className="center" style={{ minWidth: 52 }}>
                  <button className={`btn small ghost ${p.myVote === 'UPVOTE' ? 'primary' : ''}`} onClick={() => vote(p, 'UPVOTE')} aria-label={t('upvoteAria')}>▲</button>
                  <div style={{ fontWeight: 750, margin: '4px 0' }}>{formatNumber((p.upvotes || 0) - (p.downvotes || 0))}</div>
                  <button className={`btn small ghost ${p.myVote === 'DOWNVOTE' ? 'primary' : ''}`} onClick={() => vote(p, 'DOWNVOTE')} aria-label={t('downvoteAria')}>▼</button>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="meta">
                    <span className="badge">{p.type}</span>
                    <span className="m"><Avatar user={{ username: p.authorUsername }} size={20} /> <Link to={`/utilisateurs/${p.authorId}`}>{p.authorUsername}</Link> <RoleBadge role={p.authorRole} /> <ContributorBadge level={p.authorLevel} /></span>
                    <span className="m">{timeAgo(p.createdAt)}</span>
                    <span className="m">💬 {formatNumber(p.commentCount)} {t('commentsWord')}</span>
                    {p.medicineName && <span className="m">💊 <Link to={`/medicaments/${p.medicineId}`}>{p.medicineName}</Link></span>}
                  </div>
                  <h3 style={{ marginTop: 6 }}><Link to={`/publications/${p.id}`}>{p.title}</Link></h3>
                  <p className="muted" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.content}</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Link className="btn ghost small" to={`/publications/${p.id}`}>{t('readCommentBtn')}</Link>
                    <button className="btn ghost small" onClick={() => save(p)}>{p.saved ? t('savedBtn') : t('saveBtn')}</button>
                  </div>
                </div>
              </div>
            </article>
          ))}
          <Pagination page={data?.page || page} limit={data?.limit || 15} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}

function CreatePostForm({ onDone, initialMedicineId }) {
  const { t } = useLang();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [type, setType] = useState('DISCUSSION');
  const [medicineId, setMedicineId] = useState(initialMedicineId || null);
  const [priceReportId, setPriceReportId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const body = { title: title.trim(), content: content.trim(), type };
      if (medicineId) body.medicineId = medicineId;
      if (priceReportId.trim()) body.priceReportId = Number(priceReportId.trim());
      const r = await api.post('/posts', body);
      showToast(t('postCreatedToast'), 'success');
      onDone?.();
      navigate(`/publications/${r.id}`);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <form className="card mb" onSubmit={submit}>
      <h3>{t('newPostBtn')}</h3>
      <label>{t('titleRequiredLbl')}</label>
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
      <label>{t('typeLbl')}</label>
      <select value={type} onChange={(e) => setType(e.target.value)}>
        <option value="DISCUSSION">{t('optDiscussion')}</option>
        <option value="QUESTION">{t('optQuestion')}</option>
        <option value="ALERT">{t('optPriceAlert')}</option>
        <option value="PRICE_REPORT">{t('optLinkedReport')}</option>
      </select>
      <MedicinePicker value={medicineId} onChange={setMedicineId} label={t('linkedMedicineOptional')} />
      {type === 'PRICE_REPORT' && (
        <>
          <label>{t('priceReportIdLbl')}</label>
          <input type="number" value={priceReportId} onChange={(e) => setPriceReportId(e.target.value)} placeholder="Ex. 12" />
        </>
      )}
      <label>{t('contentRequiredLbl')}</label>
      <textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={8000} required />
      <p className="help">{t('noMedicalAdviceHelp')}</p>
      {error && <div className="error-text">{error}</div>}
      <button className="btn primary mt" disabled={busy}>{busy ? t('publishingWord') : t('publishBtn')}</button>
    </form>
  );
}
