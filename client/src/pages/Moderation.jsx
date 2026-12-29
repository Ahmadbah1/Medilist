// Modération : signalements, publications/prix signalés, utilisateurs, historique, audit
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice, timeAgo, REASON_LABELS } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Pagination, TrustBadge } from '../components/ui.jsx';

const ACTIONS = ['WARNING', 'HIDE', 'REMOVE', 'RESTORE', 'MARK_OUTDATED', 'SUSPEND', 'BAN'];
const ACTION_LABELS = { WARNING: 'Avertir', HIDE: 'Masquer / mettre en revue', REMOVE: 'Supprimer', RESTORE: 'Restaurer', MARK_OUTDATED: 'Marquer obsolète', SUSPEND: 'Suspendre', BAN: 'Bannir' };

export default function Moderation() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState('reports');
  const [tick, setTick] = useState(0);
  const changed = () => setTick((t) => t + 1);

  if (!user) return <div className="container"><div className="card center mt"><p>Connectez-vous avec un compte modérateur.</p><Link className="btn primary" to="/connexion">Se connecter</Link></div></div>;
  if (!['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    return <div className="container"><EmptyState title="Accès réservé à la modération">Votre rôle ({user.role}) ne donne pas accès à cet espace. Les permissions sont vérifiées côté serveur.</EmptyState></div>;
  }

  return (
    <div className="container">
      <div className="page-head">
        <h1>🛡 Modération</h1>
        <p className="muted">Toutes les actions sensibles sont auditées. Un signalement n'est pas une preuve automatique et ne diminue jamais automatiquement un Trust Score avant examen humain.</p>
      </div>
      <Dashboard tick={tick} />
      <div className="tabs">
        {[
          ['reports', 'Signalements'],
          ['posts', 'Publications signalées / masquées'],
          ['prices', 'Prix en revue / obsolètes'],
          ['users', 'Utilisateurs suspendus'],
          ['history', 'Historique des actions'],
          ['audit', 'Journal d\'audit']
        ].map(([k, label]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {tab === 'reports' && <Reports onChanged={changed} />}
      {tab === 'posts' && <ModeratedPosts onChanged={changed} />}
      {tab === 'prices' && <ModeratedPrices onChanged={changed} />}
      {tab === 'users' && <ModeratedUsers onChanged={changed} />}
      {tab === 'history' && <ActionHistory tick={tick} />}
      {tab === 'audit' && <AuditLog tick={tick} />}
    </div>
  );
}

function Dashboard({ tick }) {
  const { data, loading } = useAsync(() => api.get('/moderation/dashboard'), [tick]);
  if (loading || !data) return <Loading />;
  const items = [
    ['Signalements en attente', data.pendingReports],
    ['Publications masquées', data.hiddenPosts],
    ['Prix en revue', data.underReviewPrices],
    ['Prix obsolètes', data.outdatedPrices],
    ['Utilisateurs suspendus', data.suspendedUsers],
    ['Utilisateurs bannis', data.bannedUsers],
    ['Pharmacies en attente', data.pendingVerifications],
    ['Signaux anti-abus (7 j)', data.abuseSignals]
  ];
  return (
    <div className="stat-grid mb">
      {items.map(([label, n]) => <div key={label} className="card kpi"><div className="n">{n}</div><div className="l">{label}</div></div>)}
    </div>
  );
}

function ActionBar({ targetType, targetId, onChanged, showToast }) {
  const [reason, setReason] = useState('');
  const [resolution, setResolution] = useState('');
  async function act(action) {
    const r = resolution || reason;
    if (!confirm(`Confirmer l'action ${ACTION_LABELS[action]} sur ${targetType} #${targetId} ?`)) return;
    try {
      await api.post('/moderation/actions', { targetType, targetId, action, reason: r || 'Action de modération', duration: null });
      showToast(`Action ${ACTION_LABELS[action]} enregistrée et auditée.`, 'success');
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
  }
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
      <input placeholder="Motif (obligatoire recommandé)" value={reason} onChange={(e) => setReason(e.target.value)} style={{ maxWidth: 260 }} aria-label="Motif de l'action" />
      {ACTIONS.filter((a) => !(targetType !== 'USER' && ['SUSPEND', 'BAN'].includes(a))).map((a) => (
        <button key={a} className={`btn small ${a === 'REMOVE' || a === 'BAN' ? 'danger' : a === 'RESTORE' ? 'primary' : 'ghost'}`} onClick={() => act(a)}>{ACTION_LABELS[a]}</button>
      ))}
    </div>
  );
}

function Reports({ onChanged }) {
  const { showToast } = useToast();
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/reports?status=${status}&page=${page}&limit=20`), [status, page, tick]);
  const reports = data?.reports || [];

  async function review(report, decision) {
    const resolution = prompt('Résolution / motif (enregistré dans l\'audit) :') || '';
    try {
      await api.post(`/reports/${report.id}/review`, { decision, resolution });
      showToast(`Signalement ${decision} traité.`);
      setTick((t) => t + 1);
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} style={{ width: 'auto' }}>
          <option value="PENDING">En attente</option>
          <option value="APPROVED">Approuvés</option>
          <option value="REJECTED">Rejetés</option>
          <option value="DISMISSED">Classés sans suite</option>
        </select>
      </div>
      {loading ? <Loading /> : reports.length === 0 ? <EmptyState title="Aucun signalement">Aucun signalement dans ce statut.</EmptyState> : reports.map((r) => (
        <div key={r.id} className="card">
          <div className="meta">
            <span className="badge warn">{REASON_LABELS[r.reason] || r.reason}</span>
            <span className="m">{r.targetType} #{r.targetId}</span>
            <span className="m">par {r.reporterUsername}</span>
            <span className="m">{timeAgo(r.createdAt)}</span>
            <span className="badge">{r.status}</span>
          </div>
          {r.description && <p className="mt">{r.description}</p>}
          {r.resolution && <p className="help">Résolution : {r.resolution}</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <TargetLink report={r} />
            {r.status === 'PENDING' && (
              <>
                <button className="btn primary small" onClick={() => review(r, 'APPROVED')}>Approuver (met en revue / masque)</button>
                <button className="btn ghost small" onClick={() => review(r, 'REJECTED')}>Rejeter le signalement</button>
                <button className="btn ghost small" onClick={() => review(r, 'DISMISSED')}>Classer sans suite</button>
              </>
            )}
          </div>
        </div>
      ))}
      <Pagination page={data?.page || page} limit={data?.limit || 20} total={data?.total || 0} onPage={setPage} />
    </div>
  );
}

function TargetLink({ report }) {
  if (report.targetType === 'PRICE_REPORT') return <Link className="btn ghost small" to={`/prix/${report.targetId}`}>Voir le relevé</Link>;
  if (report.targetType === 'POST') return <Link className="btn ghost small" to={`/publications/${report.targetId}`}>Voir la publication</Link>;
  if (report.targetType === 'USER') return <Link className="btn ghost small" to={`/utilisateurs/${report.targetId}`}>Voir le profil</Link>;
  if (report.targetType === 'PHARMACY') return <Link className="btn ghost small" to={`/pharmacies/${report.targetId}`}>Voir la pharmacie</Link>;
  return <span className="badge">{report.targetType} #{report.targetId}</span>;
}

function ModeratedPosts({ onChanged }) {
  const { showToast } = useToast();
  const [status, setStatus] = useState('HIDDEN');
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => api.get(`/moderation/posts?status=${status}&page=${page}&limit=20`), [status, page]);
  const posts = data?.posts || [];
  return (
    <div>
      <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} style={{ width: 'auto', marginBottom: 12 }}>
        <option value="HIDDEN">Masquées</option><option value="REMOVED">Supprimées</option><option value="UNDER_REVIEW">En revue</option><option value="PUBLISHED">Publiées</option>
      </select>
      {loading ? <Loading /> : posts.length === 0 ? <EmptyState>Aucune publication dans ce statut</EmptyState> : posts.map((p) => (
        <div key={p.id} className="card">
          <strong><Link to={`/publications/${p.id}`}>{p.title}</Link></strong>
          <div className="meta mt"><span className="m">par {p.authorUsername}</span><span className="badge">{p.status}</span><span className="m">{timeAgo(p.createdAt)}</span></div>
          <p className="muted">{p.content}</p>
          <ActionBar targetType="POST" targetId={p.id} onChanged={onChanged} showToast={showToast} />
        </div>
      ))}
      <Pagination page={data?.page || page} limit={data?.limit || 20} total={data?.total || 0} onPage={setPage} />
    </div>
  );
}

function ModeratedPrices({ onChanged }) {
  const { showToast } = useToast();
  const [status, setStatus] = useState('UNDER_REVIEW');
  const { data, loading } = useAsync(() => api.get(`/moderation/prices?status=${status}`), [status]);
  const prices = data?.prices || [];
  return (
    <div>
      <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto', marginBottom: 12 }}>
        <option value="UNDER_REVIEW">En revue</option><option value="DISPUTED">Contestés</option><option value="OUTDATED">Obsolètes</option><option value="REMOVED">Retirés</option><option value="ACTIVE">Actifs</option>
      </select>
      {loading ? <Loading /> : prices.length === 0 ? <EmptyState>Aucun relevé dans ce statut</EmptyState> : prices.map((r) => (
        <div key={r.id} className="card">
          <div className="price-line"><span className="price-value">{formatPrice(r.price)}</span><TrustBadge score={r.trustScore} trust={r.trust} /></div>
          <div className="meta mt">
            <span className="m">🏪 {r.pharmacyName}</span><span className="m">💊 <Link to={`/medicaments/${r.medicineId}`}>Médicament #{r.medicineId}</Link></span>
            <span className="badge">{r.status}</span><span className="m">par {r.authorUsername}</span>
          </div>
          <ActionBar targetType="PRICE_REPORT" targetId={r.id} onChanged={onChanged} showToast={showToast} />
        </div>
      ))}
    </div>
  );
}

function ModeratedUsers({ onChanged }) {
  const { showToast } = useToast();
  const [status, setStatus] = useState('SUSPENDED');
  const { data, loading } = useAsync(() => api.get(`/moderation/users?status=${status}`), [status]);
  const users = data?.users || [];

  async function restore(id) {
    try { await api.post(`/moderation/users/${id}/restore`, { reason: 'Réintégration après examen' }); showToast('Utilisateur réintégré.'); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }
  async function suspend(id) {
    const reason = prompt('Motif de suspension :') || 'Violation des règles';
    try { await api.post(`/moderation/users/${id}/suspend`, { reason }); showToast('Utilisateur suspendu.'); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div>
      <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto', marginBottom: 12 }}>
        <option value="SUSPENDED">Suspendus</option><option value="BANNED">Bannis</option><option value="ACTIVE">Actifs</option>
      </select>
      {loading ? <Loading /> : users.length === 0 ? <EmptyState>Aucun utilisateur dans ce statut</EmptyState> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Utilisateur</th><th>Rôle</th><th>Statut</th><th>Réputation</th><th>Actions</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><Link to={`/utilisateurs/${u.id}`}>{u.username}</Link><div className="muted small">{u.email}</div></td>
                  <td>{u.role}</td><td>{u.status}</td><td>{u.reputationScore}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn ghost small" onClick={() => restore(u.id)}>Restaurer</button>
                      <button className="btn ghost small" onClick={() => suspend(u.id)}>Suspendre</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ActionHistory({ tick }) {
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => api.get(`/moderation/actions?page=${page}&limit=30`), [page, tick]);
  if (loading) return <Loading />;
  const rows = data?.actions || [];
  if (!rows.length) return <EmptyState>Aucune action enregistrée</EmptyState>;
  return (
    <>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Date</th><th>Modérateur</th><th>Cible</th><th>Action</th><th>Motif</th></tr></thead>
          <tbody>{rows.map((a) => <tr key={a.id}><td>{timeAgo(a.createdAt)}</td><td>{a.moderatorUsername}</td><td>{a.targetType} #{a.targetId}</td><td><span className="badge warn">{a.action}</span></td><td>{a.reason || '—'}</td></tr>)}</tbody>
        </table>
      </div>
      <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
    </>
  );
}

function AuditLog({ tick }) {
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => api.get(`/moderation/audit?page=${page}&limit=50`), [page, tick]);
  if (loading) return <Loading />;
  const rows = data?.audit || [];
  if (!rows.length) return <EmptyState>Aucun journal</EmptyState>;
  return (
    <>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Date</th><th>Acteur</th><th>Action</th><th>Entité</th></tr></thead>
          <tbody>{rows.map((a) => <tr key={a.id}><td>{timeAgo(a.createdAt)}</td><td>{a.actorUsername || a.actorId}</td><td>{a.action}</td><td>{a.entityType} #{a.entityId}</td></tr>)}</tbody>
        </table>
        <p className="help mt">Les utilisateurs ordinaires ne peuvent pas modifier ces logs. Les adresses IP et données de session ne sont jamais affichées ici.</p>
      </div>
      <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
    </>
  );
}
