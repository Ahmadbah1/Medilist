// Modération : signalements, publications/prix signalés, utilisateurs, historique, audit
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice, timeAgo, reasonLabel, roleLabel } from '../api.js';
import { useLang } from '../i18n.jsx';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Pagination, TrustBadge } from '../components/ui.jsx';

const ACTIONS = ['WARNING', 'HIDE', 'REMOVE', 'RESTORE', 'MARK_OUTDATED', 'SUSPEND', 'BAN'];

export default function Moderation() {
  const { t, lang } = useLang();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState('reports');
  const [tick, setTick] = useState(0);
  const changed = () => setTick((t) => t + 1);

  if (!user) return <div className="container"><div className="card center mt"><p>{t('modLoginRequired')}</p><Link className="btn primary" to="/connexion">Se connecter</Link></div></div>;
  if (!['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    return <div className="container"><EmptyState title={t('moderatorOnlyTitle')}>{lang === 'en' ? `Your role (${user.role}) does not grant access to this area. Permissions are verified server-side.` : `Votre rôle (${user.role}) ne donne pas accès à cet espace. Les permissions sont vérifiées côté serveur.`}</EmptyState></div>;
  }

  return (
    <div className="container">
      <div className="page-head">
        <h1>{t('moderationTitle')}</h1>
        <p className="muted">{t('moderationIntro')}</p>
      </div>
      <Dashboard tick={tick} />
      <div className="tabs">
        {[
          ['reports', t('modTabReports')],
          ['posts', t('moderationPostsTab')],
          ['prices', t('moderationPricesTab')],
          ['users', t('moderationUsersTab')],
          ['history', t('actionHistoryTab')],
          ['audit', t('auditLogTab')]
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
  const { t } = useLang();
  const { data, loading } = useAsync(() => api.get('/moderation/dashboard'), [tick]);
  if (loading || !data) return <Loading />;
  const items = [
    [t('pendingReportsLbl'), data.pendingReports],
    [t('hiddenPostsLbl'), data.hiddenPosts],
    [t('underReviewPricesLbl'), data.underReviewPrices],
    [t('outdatedPricesLbl'), data.outdatedPrices],
    [t('suspendedUsersLbl'), data.suspendedUsers],
    [t('bannedUsersLbl'), data.bannedUsers],
    [t('pendingPharmaciesLbl'), data.pendingVerifications],
    [t('abuseSignalsLbl'), data.abuseSignals]
  ];
  return (
    <div className="stat-grid mb">
      {items.map(([label, n]) => <div key={label} className="card kpi"><div className="n">{n}</div><div className="l">{label}</div></div>)}
    </div>
  );
}

function ActionBar({ targetType, targetId, onChanged, showToast }) {
  const { t, lang } = useLang();
  const ACTION_LABELS = { WARNING: t('actWarn'), HIDE: t('actHide'), REMOVE: t('actRemove'), RESTORE: t('actRestore'), MARK_OUTDATED: t('actOutdated'), SUSPEND: t('actSuspend'), BAN: t('actBan') };
  const [reason, setReason] = useState('');
  const [resolution, setResolution] = useState('');
  async function act(action) {
    const r = resolution || reason;
    if (!confirm(lang === 'en' ? `Confirm the “${ACTION_LABELS[action]}” action on ${targetType} #${targetId}?` : `Confirmer l’action ${ACTION_LABELS[action]} sur ${targetType} #${targetId} ?`)) return;
    try {
      await api.post('/moderation/actions', { targetType, targetId, action, reason: r || t('moderationAction'), duration: null });
      showToast(lang === 'en' ? `“${ACTION_LABELS[action]}” action recorded and audited.` : `Action ${ACTION_LABELS[action]} enregistrée et auditée.`, 'success');
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
  }
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
      <input placeholder={t('actionReasonPlaceholder')} value={reason} onChange={(e) => setReason(e.target.value)} style={{ maxWidth: 260 }} aria-label={t('actionReason')} />
      {ACTIONS.filter((a) => !(targetType !== 'USER' && ['SUSPEND', 'BAN'].includes(a))).map((a) => (
        <button key={a} className={`btn small ${a === 'REMOVE' || a === 'BAN' ? 'danger' : a === 'RESTORE' ? 'primary' : 'ghost'}`} onClick={() => act(a)}>{ACTION_LABELS[a]}</button>
      ))}
    </div>
  );
}

function Reports({ onChanged }) {
  const { t, lang } = useLang();
  const { showToast } = useToast();
  const [status, setStatus] = useState('PENDING');
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/reports?status=${status}&page=${page}&limit=20`), [status, page, tick]);
  const reports = data?.reports || [];

  async function review(report, decision) {
    const resolution = prompt(t('resolutionPrompt')) || '';
    try {
      await api.post(`/reports/${report.id}/review`, { decision, resolution });
      showToast(lang === 'en' ? `Report ${decision} processed.` : `Signalement ${decision} traité.`);
      setTick((t) => t + 1);
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} style={{ width: 'auto' }}>
          <option value="PENDING">{t('statusPending')}</option>
          <option value="APPROVED">{t('statusApproved')}</option>
          <option value="REJECTED">{t('statusRejected')}</option>
          <option value="DISMISSED">{t('statusDismissed')}</option>
        </select>
      </div>
      {loading ? <Loading /> : reports.length === 0 ? <EmptyState title={t('noReportsTitle')}>{t('noReportsInStatus')}</EmptyState> : reports.map((r) => (
        <div key={r.id} className="card">
          <div className="meta">
            <span className="badge warn">{reasonLabel(r.reason)}</span>
            <span className="m">{r.targetType} #{r.targetId}</span>
            <span className="m">{t('byUser')} {r.reporterUsername}</span>
            <span className="m">{timeAgo(r.createdAt)}</span>
            <span className="badge">{r.status}</span>
          </div>
          {r.description && <p className="mt">{r.description}</p>}
          {r.resolution && <p className="help">{t('resolutionLbl')} : {r.resolution}</p>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <TargetLink report={r} />
            {r.status === 'PENDING' && (
              <>
                <button className="btn primary small" onClick={() => review(r, 'APPROVED')}>{t('approveReportBtn')}</button>
                <button className="btn ghost small" onClick={() => review(r, 'REJECTED')}>{t('rejectReportBtn')}</button>
                <button className="btn ghost small" onClick={() => review(r, 'DISMISSED')}>{t('dismissReportBtn')}</button>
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
  const { t } = useLang();
  if (report.targetType === 'PRICE_REPORT') return <Link className="btn ghost small" to={`/prix/${report.targetId}`}>{t('viewReport')}</Link>;
  if (report.targetType === 'POST') return <Link className="btn ghost small" to={`/publications/${report.targetId}`}>{t('viewPost')}</Link>;
  if (report.targetType === 'USER') return <Link className="btn ghost small" to={`/utilisateurs/${report.targetId}`}>{t('viewProfile')}</Link>;
  if (report.targetType === 'PHARMACY') return <Link className="btn ghost small" to={`/pharmacies/${report.targetId}`}>{t('viewPharmacy')}</Link>;
  return <span className="badge">{report.targetType} #{report.targetId}</span>;
}

function ModeratedPosts({ onChanged }) {
  const { t } = useLang();
  const { showToast } = useToast();
  const [status, setStatus] = useState('HIDDEN');
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => api.get(`/moderation/posts?status=${status}&page=${page}&limit=20`), [status, page]);
  const posts = data?.posts || [];
  return (
    <div>
      <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} style={{ width: 'auto', marginBottom: 12 }}>
        <option value="HIDDEN">{t('stHidden')}</option><option value="REMOVED">{t('stRemoved')}</option><option value="UNDER_REVIEW">{t('stUnderReview')}</option><option value="PUBLISHED">{t('stPublished')}</option>
      </select>
      {loading ? <Loading /> : posts.length === 0 ? <EmptyState>{t('noPostsInStatus')}</EmptyState> : posts.map((p) => (
        <div key={p.id} className="card">
          <strong><Link to={`/publications/${p.id}`}>{p.title}</Link></strong>
          <div className="meta mt"><span className="m">{t('byUser')} {p.authorUsername}</span><span className="badge">{p.status}</span><span className="m">{timeAgo(p.createdAt)}</span></div>
          <p className="muted">{p.content}</p>
          <ActionBar targetType="POST" targetId={p.id} onChanged={onChanged} showToast={showToast} />
        </div>
      ))}
      <Pagination page={data?.page || page} limit={data?.limit || 20} total={data?.total || 0} onPage={setPage} />
    </div>
  );
}

function ModeratedPrices({ onChanged }) {
  const { t } = useLang();
  const { showToast } = useToast();
  const [status, setStatus] = useState('UNDER_REVIEW');
  const { data, loading } = useAsync(() => api.get(`/moderation/prices?status=${status}`), [status]);
  const prices = data?.prices || [];
  return (
    <div>
      <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto', marginBottom: 12 }}>
        <option value="UNDER_REVIEW">{t('stUnderReview')}</option><option value="DISPUTED">{t('stDisputed')}</option><option value="OUTDATED">{t('stOutdated')}</option><option value="REMOVED">{t('stRemoved')}</option><option value="ACTIVE">{t('stActive')}</option>
      </select>
      {loading ? <Loading /> : prices.length === 0 ? <EmptyState>{t('noPricesInStatus')}</EmptyState> : prices.map((r) => (
        <div key={r.id} className="card">
          <div className="price-line"><span className="price-value">{formatPrice(r.price)}</span><TrustBadge score={r.trustScore} trust={r.trust} /></div>
          <div className="meta mt">
            <span className="m">🏪 {r.pharmacyName}</span><span className="m">💊 <Link to={`/medicaments/${r.medicineId}`}>{t('medicineLbl')} #{r.medicineId}</Link></span>
            <span className="badge">{r.status}</span><span className="m">{t('byUser')} {r.authorUsername}</span>
          </div>
          <ActionBar targetType="PRICE_REPORT" targetId={r.id} onChanged={onChanged} showToast={showToast} />
        </div>
      ))}
    </div>
  );
}

function ModeratedUsers({ onChanged }) {
  const { t } = useLang();
  const { showToast } = useToast();
  const [status, setStatus] = useState('SUSPENDED');
  const { data, loading } = useAsync(() => api.get(`/moderation/users?status=${status}`), [status]);
  const users = data?.users || [];

  async function restore(id) {
    try { await api.post(`/moderation/users/${id}/restore`, { reason: t('restoredAfterReview') }); showToast(t('userRestored')); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }
  async function suspend(id) {
    const reason = prompt(t('suspensionReasonPrompt')) || t('rulesViolation');
    try { await api.post(`/moderation/users/${id}/suspend`, { reason }); showToast(t('userSuspended')); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div>
      <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 'auto', marginBottom: 12 }}>
        <option value="SUSPENDED">{t('stSuspended')}</option><option value="BANNED">{t('stBanned')}</option><option value="ACTIVE">{t('stActive')}</option>
      </select>
      {loading ? <Loading /> : users.length === 0 ? <EmptyState>{t('noUsersInStatus')}</EmptyState> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>{t('thUser')}</th><th>{t('thRole')}</th><th>{t('thStatus')}</th><th>{t('thReputation')}</th><th>{t('thActions')}</th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><Link to={`/utilisateurs/${u.id}`}>{u.username}</Link><div className="muted small">{u.email}</div></td>
                  <td>{roleLabel(u.role)}</td><td>{u.status}</td><td>{u.reputationScore}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn ghost small" onClick={() => restore(u.id)}>{t('actRestore')}</button>
                      <button className="btn ghost small" onClick={() => suspend(u.id)}>{t('actSuspend')}</button>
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
  const { t } = useLang();
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => api.get(`/moderation/actions?page=${page}&limit=30`), [page, tick]);
  if (loading) return <Loading />;
  const rows = data?.actions || [];
  if (!rows.length) return <EmptyState>{t('noActionsRecorded')}</EmptyState>;
  return (
    <>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>{t('thDate')}</th><th>{t('thModerator')}</th><th>{t('thTarget')}</th><th>{t('thAction')}</th><th>{t('reasonLbl')}</th></tr></thead>
          <tbody>{rows.map((a) => <tr key={a.id}><td>{timeAgo(a.createdAt)}</td><td>{a.moderatorUsername}</td><td>{a.targetType} #{a.targetId}</td><td><span className="badge warn">{a.action}</span></td><td>{a.reason || '—'}</td></tr>)}</tbody>
        </table>
      </div>
      <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
    </>
  );
}

function AuditLog({ tick }) {
  const { t } = useLang();
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => api.get(`/moderation/audit?page=${page}&limit=50`), [page, tick]);
  if (loading) return <Loading />;
  const rows = data?.audit || [];
  if (!rows.length) return <EmptyState>{t('noAuditLog')}</EmptyState>;
  return (
    <>
      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>{t('thDate')}</th><th>{t('thActor')}</th><th>{t('thAction')}</th><th>{t('thEntity')}</th></tr></thead>
          <tbody>{rows.map((a) => <tr key={a.id}><td>{timeAgo(a.createdAt)}</td><td>{a.actorUsername || a.actorId}</td><td>{a.action}</td><td>{a.entityType} #{a.entityId}</td></tr>)}</tbody>
        </table>
        <p className="help mt">{t('auditHelp')}</p>
      </div>
      <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
    </>
  );
}
