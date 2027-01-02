// Communauté : publications, questions, alertes, votes, sauvegardes
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, timeAgo, formatNumber } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Pagination, Avatar, RoleBadge, ContributorBadge } from '../components/ui.jsx';
import { MedicinePicker } from '../components/fields.jsx';

const TYPES = [
  { value: '', label: 'Tout' },
  { value: 'DISCUSSION', label: 'Discussions' },
  { value: 'QUESTION', label: 'Questions' },
  { value: 'ALERT', label: 'Alertes prix' },
  { value: 'PRICE_REPORT', label: 'Relevés liés' }
];

export default function Community() {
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

  const posts = data?.posts || [];

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">Accueil</Link> › Communauté</div>
        <h1>Communauté MediList</h1>
        <p className="muted">Discussions, questions et alertes de prix entre citoyens. Aucun avis médical personnalisé : orientez-vous vers un professionnel de santé pour toute question de santé.</p>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <div className="tabs" style={{ marginBottom: 0 }}>
          {TYPES.map((t) => (
            <button key={t.value || 'ALL'} className={type === t.value ? 'active' : ''} onClick={() => { setType(t.value); setPage(1); }}>{t.label}</button>
          ))}
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)} style={{ width: 'auto' }} aria-label="Trier">
          <option value="recent">Plus récent</option>
          <option value="votes">Meilleurs votes</option>
        </select>
        {user && <button className="btn primary small" onClick={() => setShowForm(!showForm)}>Nouvelle publication</button>}
        {!user && <Link className="btn outline small" to="/connexion">Se connecter pour publier</Link>}
      </div>

      {medicineId && <p className="badge info">Publications liées au médicament {medicineId} · <Link to="/communaute">tout afficher</Link></p>}

      {showForm && user && <CreatePostForm onDone={() => { setShowForm(false); reload(); }} initialMedicineId={medicineId} />}

      {loading && !data ? <Loading /> : (
        <>
          {posts.length === 0 ? <EmptyState title="Aucune publication">Lancez la première discussion vérifiée par la communauté.</EmptyState> : posts.map((p) => (
            <article key={p.id} className="card">
              <div style={{ display: 'flex', gap: 12 }}>
                <div className="center" style={{ minWidth: 52 }}>
                  <button className={`btn small ghost ${p.myVote === 'UPVOTE' ? 'primary' : ''}`} onClick={() => vote(p, 'UPVOTE')} aria-label="Vote positif">▲</button>
                  <div style={{ fontWeight: 750, margin: '4px 0' }}>{formatNumber((p.upvotes || 0) - (p.downvotes || 0))}</div>
                  <button className={`btn small ghost ${p.myVote === 'DOWNVOTE' ? 'primary' : ''}`} onClick={() => vote(p, 'DOWNVOTE')} aria-label="Vote négatif">▼</button>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="meta">
                    <span className="badge">{p.type}</span>
                    <span className="m"><Avatar user={{ username: p.authorUsername }} size={20} /> <Link to={`/utilisateurs/${p.authorId}`}>{p.authorUsername}</Link> <RoleBadge role={p.authorRole} /> <ContributorBadge level={p.authorLevel} /></span>
                    <span className="m">{timeAgo(p.createdAt)}</span>
                    <span className="m">💬 {formatNumber(p.commentCount)} commentaire(s)</span>
                    {p.medicineName && <span className="m">💊 <Link to={`/medicaments/${p.medicineId}`}>{p.medicineName}</Link></span>}
                  </div>
                  <h3 style={{ marginTop: 6 }}><Link to={`/publications/${p.id}`}>{p.title}</Link></h3>
                  <p className="muted" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.content}</p>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <Link className="btn ghost small" to={`/publications/${p.id}`}>Lire &amp; commenter</Link>
                    <button className="btn ghost small" onClick={() => save(p)}>{p.saved ? '🔖 Enregistré' : '🔖 Sauvegarder'}</button>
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
      showToast('Publication créée.', 'success');
      onDone?.();
      navigate(`/publications/${r.id}`);
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <form className="card mb" onSubmit={submit}>
      <h3>Nouvelle publication</h3>
      <label>Titre *</label>
      <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
      <label>Type</label>
      <select value={type} onChange={(e) => setType(e.target.value)}>
        <option value="DISCUSSION">Discussion</option>
        <option value="QUESTION">Question</option>
        <option value="ALERT">Alerte prix</option>
        <option value="PRICE_REPORT">Liée à un relevé</option>
      </select>
      <MedicinePicker value={medicineId} onChange={setMedicineId} label="Médicament lié (facultatif)" />
      {type === 'PRICE_REPORT' && (
        <>
          <label>ID du relevé de prix (facultatif)</label>
          <input type="number" value={priceReportId} onChange={(e) => setPriceReportId(e.target.value)} placeholder="Ex. 12" />
        </>
      )}
      <label>Contenu *</label>
      <textarea value={content} onChange={(e) => setContent(e.target.value)} maxLength={8000} required />
      <p className="help">Pas de diagnostic, prescription ni recommandation médicale personnalisée.</p>
      {error && <div className="error-text">{error}</div>}
      <button className="btn primary mt" disabled={busy}>{busy ? 'Publication…' : 'Publier'}</button>
    </form>
  );
}
