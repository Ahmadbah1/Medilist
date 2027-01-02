// Administration : dashboard réel, utilisateurs/rôles, médicaments, catégories, pharmacies, prix, géo, signalements, modérateurs, statistiques, configuration
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice, formatNumber, timeAgo, roleLabel } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Pagination, Field, TrustBadge, VerifiedBadge, Modal } from '../components/ui.jsx';
import { GeoFields } from '../components/fields.jsx';
import { LineChart } from '../components/charts.jsx';
import { useLang } from '../i18n.jsx';

const ROLES = ['MEMBER', 'TRUSTED_CONTRIBUTOR', 'HEALTH_PROFESSIONAL', 'PHARMACY', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'];

export default function Admin() {
  const { t } = useLang();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState('dashboard');
  const [tick, setTick] = useState(0);
  const changed = () => setTick((t) => t + 1);

  if (!user) return <div className="container"><div className="card center mt"><p>{t('adminLoginRequired')}</p><Link className="btn primary" to="/connexion">{t('signInBtn')}</Link></div></div>;
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    return <div className="container"><EmptyState title={t('adminOnlyTitle')}>{t('adminOnlyText')}</EmptyState></div>;
  }

  return (
    <div className="container">
      <div className="page-head">
        <h1>{t('adminTitle')}</h1>
        <p className="muted">{t('adminIntro1')} {roleLabel(user.role)}</p>
      </div>
      <div className="tabs">
        {[
          ['dashboard', 'Dashboard'], ['users', t('adminTabUsers')], ['medicines', t('adminTabMedicines')], ['categories', t('adminTabCategories')],
          ['pharmacies', t('adminTabPharmacies')], ['claims', t('adminTabClaims')], ['prices', t('adminTabPrices')], ['geo', t('adminTabGeo')], ['reports', t('adminTabReports')],
          ['moderators', t('adminTabModerators')], ['stats', t('adminTabStats')], ['config', t('adminTabConfig')]
        ].map(([k, label]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>)}
      </div>

      {tab === 'dashboard' && <Dashboard tick={tick} />}
      {tab === 'users' && <Users onChanged={changed} />}
      {tab === 'medicines' && <Medicines onChanged={changed} />}
      {tab === 'categories' && <Categories onChanged={changed} />}
      {tab === 'pharmacies' && <PharmaciesAdmin onChanged={changed} />}
      {tab === 'claims' && <PharmacyClaims onChanged={changed} />}
      {tab === 'prices' && <PricesAdmin />}
      {tab === 'geo' && <GeoAdmin onChanged={changed} />}
      {tab === 'reports' && <ReportsAdmin />}
      {tab === 'moderators' && <Moderators />}
      {tab === 'stats' && <StatsAdmin />}
      {tab === 'config' && <ConfigAdmin isSuper={user.role === 'SUPER_ADMIN'} showToast={showToast} />}
    </div>
  );
}

function Dashboard({ tick }) {
  const { t, lang } = useLang();
  const { data, loading } = useAsync(() => api.get('/admin/dashboard'), [tick]);
  const { data: analytics } = useAsync(() => api.get('/admin/analytics'), [tick]);
  const { showToast } = useToast();

  async function downloadCsv(type) {
    try {
      const res = await fetch(`/api/admin/export/${type}.csv`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(lang === 'en' ? `Export failed (${res.status}).` : `Export impossible (${res.status}).`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `medilist-${type === 'prices' ? 'prix' : 'utilisateurs'}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) { showToast(e.message, 'error'); }
  }

  if (loading || !data) return <Loading />;
  const c = data.counts;
  const items = [
    [t('statMedicines'), c.medicines], [t('dashKpiAllReports'), c.priceReports], [t('dashKpiActivePrices'), c.activePrices],
    [t('pharmaciesTitle'), c.pharmacies], [t('dashKpiVerifiedPharmacies'), c.verifiedPharmacies], [t('dashKpiActiveUsers'), c.users],
    [t('dashKpiContributors'), c.contributors], [t('dashKpiCities'), c.cities], [t('dashKpiNeighborhoods'), c.neighborhoods],
    [t('dashKpiPosts'), c.posts], [t('pendingReportsLbl'), c.pendingReports], [t('dashKpiConfirmations'), c.confirmations],
    [t('dashKpiActivePromotions'), c.promotions], [t('dashKpiPendingProofs'), c.proofs]
  ];
  return (
    <>
      <div className="stat-grid mb">
        {items.map(([l, n]) => <div key={l} className="card kpi"><div className="n">{formatNumber(n)}</div><div className="l">{l}</div></div>)}
      </div>
      <div className="card mb">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>{t('chartsExportsTitle')}</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn outline small" onClick={() => downloadCsv('prices')}>{t('exportPricesCsv')}</button>
            <button type="button" className="btn ghost small" onClick={() => downloadCsv('users')}>{t('exportUsersCsv')}</button>
          </div>
        </div>
        {analytics ? (
          <>
            <p className="help mt">{t('reportsByDayHelp')}</p>
            <LineChart
              points={(analytics.series?.reports || []).map((p) => ({ t: new Date(p.d + 'T12:00:00').getTime(), y: p.n, label: lang === 'en' ? `${p.d}: ${p.n} report(s)` : `${p.d} : ${p.n} relevé(s)` }))}
              formatY={(v) => String(v)}
              height={210}
              ariaLabel={lang === 'en' ? 'Price reports per day over 30 days' : 'Relevés de prix par jour sur 30 jours'}
            />
            <div className="grid cols-2 mt">
              <div>
                <p className="help">{t('registrationsByDay')}</p>
                <LineChart
                  points={(analytics.series?.registrations || []).map((p) => ({ t: new Date(p.d + 'T12:00:00').getTime(), y: p.n, label: lang === 'en' ? `${p.d}: ${p.n} registration(s)` : `${p.d} : ${p.n} inscription(s)` }))}
                  formatY={(v) => String(v)}
                  height={160}
                  ariaLabel={lang === 'en' ? 'Registrations per day over 30 days' : 'Inscriptions par jour sur 30 jours'}
                />
              </div>
              <div>
                <p className="help">{t('commentsByDay')}</p>
                <LineChart
                  points={(analytics.series?.comments || []).map((p) => ({ t: new Date(p.d + 'T12:00:00').getTime(), y: p.n, label: lang === 'en' ? `${p.d}: ${p.n} comment(s)` : `${p.d} : ${p.n} commentaire(s)` }))}
                  formatY={(v) => String(v)}
                  height={160}
                  ariaLabel={lang === 'en' ? 'Comments per day over 30 days' : 'Commentaires par jour sur 30 jours'}
                />
              </div>
            </div>
            {(analytics.topMedicines || []).length > 0 && (
              <div className="mt">
                <p className="help">{t('topMedicinesHelp')}</p>
                {analytics.topMedicines.map((m) => (
                  <div key={m.id} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
                    <span style={{ flex: '0 0 180px', fontSize: '.85rem' }}>{m.commercialName}</span>
                    <span style={{ flex: 1, height: 14, background: 'var(--green-soft)', borderRadius: 999, overflow: 'hidden' }}>
                      <span style={{ display: 'block', height: '100%', width: `${Math.max(4, Math.round((m.n / analytics.topMedicines[0].n) * 100))}%`, background: 'var(--green)' }} />
                    </span>
                    <span className="badge">{formatNumber(m.n)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        ) : <p className="help mt">{t('chartsLoading')}</p>}
      </div>
      <div className="grid cols-2">
        <div className="card">
          <h3>{t('contributionsEvolutionTitle')}</h3>
          {(data.contributionsByDay || []).length === 0 ? <p className="muted">{t('noRecentContribution')}</p> : (
            <table className="table"><tbody>{data.contributionsByDay.map((d) => <tr key={d.d}><td>{d.d}</td><td>{d.n}</td></tr>)}</tbody></table>
          )}
        </div>
        <div className="card">
          <h3>{t('pricesByCityTopTitle')}</h3>
          <p className="help">{t('adminActiveCities')}</p>
          {(data.pricesByCity || []).map((c) => <div key={c.name} className="notif-item"><span style={{ flex: 1 }}>{c.name}</span><span className="badge green">{c.n}</span></div>)}
          <p className="help mt">{t('topMedicinesLbl')}</p>
          {(data.topSearches || []).map((m) => <div key={m.commercialName} className="notif-item"><span style={{ flex: 1 }}>{m.commercialName}</span><span className="badge">{m.n}</span></div>)}
        </div>
      </div>
      <div className="card mt">
        <h3>{t('pricesToVerifyTitle')}</h3>
        {(data.pricesToVerify || []).length === 0 ? <p className="muted">{t('noPricesToVerify')}</p> : (data.pricesToVerify || []).map((r) => (
          <div key={r.id} className="notif-item"><span className="price-value" style={{ fontSize: '1rem' }}>{formatPrice(r.price)}</span><Link to={`/prix/${r.id}`}>{t('priceReportOf')} #{r.id}</Link><span className="badge warn">{r.status}</span><TrustBadge score={r.trustScore} trust={r.trust} /></div>
        ))}
      </div>
    </>
  );
}

function Users({ onChanged }) {
  const { t, lang } = useLang();
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/admin/users?page=${page}&limit=30`), [page, tick]);
  const rows = data?.users || [];

  async function setRole(id, role) {
    try { await api.put(`/admin/users/${id}/role`, { role }); showToast(t('roleUpdatedToast')); setTick((t) => t + 1); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }
  async function setStatus(id, status) {
    try { await api.put(`/admin/users/${id}/status`, { status }); showToast(t('statusUpdatedToast')); setTick((t) => t + 1); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <>
      {loading ? <Loading /> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>{t('thUser')}</th><th>{t('thRole')}</th><th>{t('thStatus')}</th><th>{t('thReputation')}</th><th>{t('thSince')}</th><th>{t('thActions')}</th></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td><Link to={`/utilisateurs/${u.id}`}>{u.username}</Link><div className="muted small">{u.email}</div></td>
                  <td>
                    <select value={u.role} onChange={(e) => setRole(u.id, e.target.value)} style={{ width: 'auto', padding: 6 }} aria-label={lang === 'en' ? `Role of ${u.username}` : `Rôle de ${u.username}`}>
                      {ROLES.map((r) => <option key={r} value={r}>{roleLabel(r)}</option>)}
                    </select>
                  </td>
                  <td>{u.status}</td>
                  <td>{u.reputationScore}</td>
                  <td>{timeAgo(u.createdAt)}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn ghost small" onClick={() => setStatus(u.id, 'ACTIVE')}>{t('activateBtn')}</button>
                      <button className="btn ghost small" onClick={() => setStatus(u.id, 'SUSPENDED')}>{t('suspendBtn')}</button>
                      <button className="btn danger small" onClick={() => setStatus(u.id, 'BANNED')}>{t('actBan')}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={data?.page || page} limit={data?.limit || 30} total={data?.total || 0} onPage={setPage} />
    </>
  );
}

function Medicines({ onChanged }) {
  const { t, lang } = useLang();
  const { showToast } = useToast();
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get('/admin/medicines?q=&limit=100').catch(() => api.get('/medicines?limit=100')), [tick]);
  const rows = data?.medicines || [];

  async function remove(m) {
    if (!confirm(lang === 'en' ? `Deactivate ${m.commercialName}? (DELETED status, history kept)` : `Désactiver ${m.commercialName} ? (statut DELETED, historique conservé)`)) return;
    try { await api.del(`/medicines/${m.id}`); showToast(t('medicineDeactivatedToast')); setTick((t) => t + 1); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <>
      <button className="btn primary small mb" onClick={() => { setEditing(null); setShowForm(true); }}>{t('newMedicineBtn')}</button>
      {loading ? <Loading /> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>{t('thProduct')}</th><th>{t('activeIngredientLbl')}</th><th>{t('thStatus')}</th><th>{t('thActions')}</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td><Link to={`/medicaments/${m.id}`}>{m.commercialName} {m.dosage} {m.dosageUnit} — {m.pharmaceuticalForm} {m.packageQuantity ? `${lang === 'en' ? 'box of' : 'boîte de'} ${m.packageQuantity}` : ''}</Link></td>
                  <td>{m.activeIngredient || '—'}</td>
                  <td>{m.status}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn ghost small" onClick={() => { setEditing(m); setShowForm(true); }}>{t('editBtn')}</button>
                      <button className="btn danger small" onClick={() => remove(m)}>{t('deactivateBtn')}</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {showForm && <MedicineForm med={editing} onClose={() => setShowForm(false)} onDone={() => { setShowForm(false); setTick((t) => t + 1); onChanged?.(); }} />}
    </>
  );
}

function MedicineForm({ med, onClose, onDone }) {
  const { t } = useLang();
  const { showToast } = useToast();
  const [f, setF] = useState({
    commercialName: med?.commercialName || '', activeIngredient: med?.activeIngredient || '', dosage: med?.dosage ?? '',
    dosageUnit: med?.dosageUnit || '', pharmaceuticalForm: med?.pharmaceuticalForm || '', packageQuantity: med?.packageQuantity ?? '',
    packageUnit: med?.packageUnit || '', manufacturer: med?.manufacturer || '', categoryId: med?.categoryId || '',
    isGeneric: !!med?.isGeneric, description: med?.description || '', aliasesText: ''
  });
  const [error, setError] = useState('');
  function set(k, v) { setF((x) => ({ ...x, [k]: v })); }

  async function submit(e) {
    e.preventDefault(); setError('');
    const body = { ...f, dosage: f.dosage === '' ? null : Number(f.dosage), packageQuantity: f.packageQuantity === '' ? null : Number(f.packageQuantity), categoryId: f.categoryId ? Number(f.categoryId) : null, aliases: f.aliasesText ? f.aliasesText.split(',').map((s) => s.trim()).filter(Boolean) : [] };
    try {
      if (med?.id) await api.put(`/medicines/${med.id}`, body);
      else await api.post('/medicines', body);
      showToast(t('medicineSavedToast'), 'success');
      onDone?.();
    } catch (err) { setError(err.message); }
  }

  return (
    <Modal title={med ? t('editMedicineTitle') : t('newMedicineBtn')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={t('commercialNameLbl')} required><input value={f.commercialName} onChange={(e) => set('commercialName', e.target.value)} required /></Field>
        <Field label={t('activeIngredientLbl')}><input value={f.activeIngredient} onChange={(e) => set('activeIngredient', e.target.value)} /></Field>
        <div className="field-row">
          <Field label={t('dosageLbl')}><input value={f.dosage} onChange={(e) => set('dosage', e.target.value)} /></Field>
          <Field label={t('dosageUnitLbl')}><input value={f.dosageUnit} onChange={(e) => set('dosageUnit', e.target.value)} placeholder="mg, ml…" /></Field>
        </div>
        <div className="field-row">
          <Field label={t('pharmFormLbl')}><input value={f.pharmaceuticalForm} onChange={(e) => set('pharmaceuticalForm', e.target.value)} placeholder={t('pharmFormPlaceholder')} /></Field>
          <Field label={t('manufacturerLbl')}><input value={f.manufacturer} onChange={(e) => set('manufacturer', e.target.value)} /></Field>
        </div>
        <div className="field-row">
          <Field label={t('packageQtyLbl')}><input type="number" value={f.packageQuantity} onChange={(e) => set('packageQuantity', e.target.value)} /></Field>
          <Field label={t('packageUnitLbl')}><input value={f.packageUnit} onChange={(e) => set('packageUnit', e.target.value)} placeholder={t('packageUnitPlaceholder')} /></Field>
        </div>
        <Field label={t('descriptionLbl')}><textarea value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label={t('aliasesLbl')} help={t('aliasesHelp')}><input value={f.aliasesText} onChange={(e) => set('aliasesText', e.target.value)} placeholder={t('aliasesPlaceholder')} /></Field>
        <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={f.isGeneric} onChange={(e) => set('isGeneric', e.target.checked)} /> {t('genericBadge')}</label>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary block mt">{t('saveGenericBtn')}</button>
      </form>
    </Modal>
  );
}

function Categories({ onChanged }) {
  const { t } = useLang();
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const { data, loading } = useAsync(() => api.get('/admin/categories'), []);
  const rows = data?.categories || [];

  async function create(e) {
    e.preventDefault();
    try { await api.post('/admin/categories', { name: name.trim(), description: description.trim() || null }); showToast(t('categoryCreatedToast'), 'success'); setName(''); setDescription(''); onChanged?.(); }
    catch (err) { showToast(err.message, 'error'); }
  }

  return (
    <>
      <form className="card mb" onSubmit={create}>
        <h3>{t('newCategoryTitle')}</h3>
        <Field label={t('nameFieldLbl')} required><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label={t('descriptionLbl')}><input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <button className="btn primary small mt">{t('createBtn')}</button>
      </form>
      {loading ? <Loading /> : rows.map((c) => <div key={c.id} className="card"><strong>{c.name}</strong> <span className="badge">{c.slug}</span><div className="muted small">{c.description}</div></div>)}
    </>
  );
}

function PharmaciesAdmin({ onChanged }) {
  const { t, lang } = useLang();
  const { showToast } = useToast();
  const { data, loading } = useAsync(() => api.get('/admin/pharmacies'), []);
  const rows = data?.pharmacies || [];
  async function verify(p, status) {
    try { await api.post(`/pharmacies/${p.id}/verification`, { status }); showToast(lang === 'en' ? `Pharmacy ${p.name}: ${status}` : `Pharmacie ${p.name} : ${status}`); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }
  return loading ? <Loading /> : (
    <div className="card table-wrap">
      <table className="table">
        <thead><tr><th>{t('thPharmacy')}</th><th>{t('thVerification')}</th><th>{t('thActions')}</th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id}>
            <td><Link to={`/pharmacies/${p.id}`}>{p.name}</Link></td>
            <td><VerifiedBadge status={p.verificationStatus} /></td>
            <td>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn ghost small" onClick={() => verify(p, 'VERIFIED')}>{t('verifyBtn')}</button>
                <button className="btn ghost small" onClick={() => verify(p, 'REJECTED')}>{t('rejectBtn')}</button>
                <button className="btn ghost small" onClick={() => verify(p, 'SUSPENDED')}>{t('suspendBtn')}</button>
                <button className="btn ghost small" onClick={() => verify(p, 'PENDING')}>{t('statusPending')}</button>
              </div>
            </td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function PharmacyClaims({ onChanged }) {
  const { t, lang } = useLang();
  const { showToast } = useToast();
  const [status, setStatus] = useState('PENDING');
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/admin/pharmacy-claims?status=${status}`), [status, tick]);

  async function act(claim, action) {
    let note = null;
    if (action === 'reject') {
      note = window.prompt(t('claimRejectPrompt'), '');
      if (note === null) return;
    } else if (!window.confirm(lang === 'en' ? `Approve ${claim.username}’s claim for “${claim.pharmacyName}”? This person will become the listing manager.` : `Approuver la revendication de ${claim.username} pour « ${claim.pharmacyName} » ? Cette personne deviendra gestionnaire de la fiche.`)) {
      return;
    }
    try {
      await api.post(`/admin/pharmacy-claims/${claim.id}/${action}`, note ? { note } : {});
      showToast(action === 'approve' ? t('claimApprovedToast') : t('claimRejectedToast'), 'success');
      setTick((t) => t + 1);
      if (onChanged) onChanged();
    } catch (e) {
      showToast(e.message || t('actionImpossible'), 'error');
    }
  }

  if (loading) return <Loading />;
  const claims = data?.claims || [];
  return (
    <div>
      <div className="tabs">
        {[['PENDING', t('statusPending')], ['APPROVED', t('claimsApprovedTab')], ['REJECTED', t('claimsRejectedTab')], ['WITHDRAWN', t('claimsWithdrawnTab')]].map(([k, l]) => (
          <button key={k} className={status === k ? 'active' : ''} onClick={() => setStatus(k)}>{l}</button>
        ))}
      </div>
      {claims.length === 0 ? (
        <EmptyState title={t('noClaimsTitle')}>{t('noClaimsText')}</EmptyState>
      ) : (
        <div className="grid">
          {claims.map((c) => (
            <div key={c.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <strong>🏪 {c.pharmacyName}</strong>
                <span className="badge">{c.status}</span>
              </div>
              <p className="help mt">
                {t('claimRequestOf')} <strong>{c.username}</strong> ({c.email}) — {t('currentRoleLbl')} {roleLabel(c.userRole)} — {t('accountCreatedOn')}{' '}
                {new Date(c.userCreatedAt.replace(' ', 'T')).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR')}
              </p>
              {c.message && <p className="muted mt">« {c.message} »</p>}
              {c.reviewNote && <p className="mt">{t('refusalReasonLbl')} {c.reviewNote}</p>}
              {c.status === 'PENDING' && (
                <div className="mt" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn primary small" onClick={() => act(c, 'approve')}>{t('approveClaimBtn')}</button>
                  <button type="button" className="btn danger small" onClick={() => act(c, 'reject')}>{t('rejectClaimBtn')}</button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PricesAdmin() {
  const { t } = useLang();
  const { data, loading } = useAsync(() => api.get('/admin/prices'), []);
  const rows = data?.prices || [];
  return loading ? <Loading /> : (
    <div className="card table-wrap">
      <table className="table">
        <thead><tr><th>{t('thPrice')}</th><th>{t('thPharmacy')}</th><th>{t('thAuthor')}</th><th>{t('thStatus')}</th><th>{t('thTrust')}</th><th></th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}>
            <td>{formatPrice(r.price)}</td><td>{r.pharmacyName}</td><td>{r.authorUsername}</td><td>{r.status}</td>
            <td><TrustBadge score={r.trustScore} trust={r.trust} /></td>
            <td><Link to={`/prix/${r.id}`}>{t('detailLink')}</Link></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function GeoAdmin({ onChanged }) {
  const { t } = useLang();
  const { data, loading } = useAsync(() => api.get('/admin/regions'), []);
  const { showToast } = useToast();
  const [region, setRegion] = useState({ name: '', code: '' });
  const [city, setCity] = useState({ name: '', regionId: '' });
  const [hood, setHood] = useState({ name: '', cityId: '' });

  async function createRegion(e) {
    e.preventDefault();
    try { await api.post('/geography/regions', region); showToast(t('regionCreatedToast')); onChanged?.(); } catch (err) { showToast(err.message, 'error'); }
  }
  async function createCity(e) {
    e.preventDefault();
    try { await api.post('/geography/cities', { name: city.name, regionId: Number(city.regionId) }); showToast(t('cityCreatedToast')); onChanged?.(); } catch (err) { showToast(err.message, 'error'); }
  }
  async function createHood(e) {
    e.preventDefault();
    try { await api.post('/geography/neighborhoods', { name: hood.name, cityId: Number(hood.cityId) }); showToast(t('hoodCreatedToast')); onChanged?.(); } catch (err) { showToast(err.message, 'error'); }
  }

  if (loading) return <Loading />;
  return (
    <div className="grid cols-2">
      <div className="card">
        <h3>{t('geoRegionsTitle')}</h3>
        {(data?.regions || []).map((r) => <div key={r.id} className="notif-item"><span style={{ flex: 1 }}>📍 {r.name}</span><span className="badge">{r.code}</span></div>)}
        <form onSubmit={createRegion} className="mt">
          <Field label={t('nameFieldLbl')}><input value={region.name} onChange={(e) => setRegion({ ...region, name: e.target.value })} required /></Field>
          <Field label={t('codeLbl')}><input value={region.code} onChange={(e) => setRegion({ ...region, code: e.target.value })} required /></Field>
          <button className="btn outline small mt">{t('addRegionBtn')}</button>
        </form>
      </div>
      <div className="card">
        <h3>{t('dashKpiCities')}</h3>
        {(data?.cities || []).map((c) => <div key={c.id} className="notif-item"><span style={{ flex: 1 }}>🏙 {c.name}</span></div>)}
        <form onSubmit={createCity} className="mt">
          <Field label={t('cityNameLbl')}><input value={city.name} onChange={(e) => setCity({ ...city, name: e.target.value })} required /></Field>
          <Field label={t('region')}><select value={city.regionId} onChange={(e) => setCity({ ...city, regionId: e.target.value })} required><option value="">—</option>{(data?.regions || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          <button className="btn outline small mt">{t('addCityBtn')}</button>
        </form>
      </div>
      <div className="card">
        <h3>{t('dashKpiNeighborhoods')}</h3>
        {(data?.neighborhoods || []).slice(0, 30).map((n) => <div key={n.id} className="notif-item"><span style={{ flex: 1 }}>🏘 {n.name}</span></div>)}
        <form onSubmit={createHood} className="mt">
          <Field label={t('hoodNameLbl')}><input value={hood.name} onChange={(e) => setHood({ ...hood, name: e.target.value })} required /></Field>
          <Field label={t('locality')}><select value={hood.cityId} onChange={(e) => setHood({ ...hood, cityId: e.target.value })} required><option value="">—</option>{(data?.cities || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <button className="btn outline small mt">{t('addHoodBtn')}</button>
        </form>
      </div>
    </div>
  );
}

function ReportsAdmin() {
  const { t } = useLang();
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => api.get(`/admin/reports?page=${page}&limit=30`), [page]);
  const rows = data?.reports || [];
  return (
    <>
      <p className="help mb">{t('reportsAdminHelp1')} <Link to="/moderation">{t('moderationWord')}</Link> {t('reportsAdminHelp2')}</p>
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState>{t('noReportsTitle')}</EmptyState> : (
        <div className="card table-wrap"><table className="table"><thead><tr><th>{t('thTarget')}</th><th>{t('reasonLbl')}</th><th>{t('thStatus')}</th><th>{t('thDate')}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{r.targetType} #{r.targetId}</td><td>{r.reason}</td><td>{r.status}</td><td>{timeAgo(r.createdAt)}</td></tr>)}</tbody></table></div>
      )}
      <Pagination page={data?.page || page} limit={data?.limit || 30} total={data?.total || 0} onPage={setPage} />
    </>
  );
}

function Moderators() {
  const { t } = useLang();
  const { data, loading } = useAsync(() => api.get('/admin/moderators'), []);
  const rows = data?.moderators || [];
  return loading ? <Loading /> : (
    <div className="card table-wrap">
      <table className="table"><thead><tr><th>{t('thUser')}</th><th>{t('thRole')}</th><th>{t('thStatus')}</th><th>{t('thSince')}</th></tr></thead>
        <tbody>{rows.map((m) => <tr key={m.id}><td><Link to={`/utilisateurs/${m.id}`}>{m.username}</Link><div className="muted small">{m.email}</div></td><td>{roleLabel(m.role)}</td><td>{m.status}</td><td>{timeAgo(m.createdAt)}</td></tr>)}</tbody></table>
    </div>
  );
}

function StatsAdmin() {
  const { t } = useLang();
  const { data, loading } = useAsync(() => api.get('/stats'), []);
  if (loading || !data) return <Loading />;
  const s = data.stats;
  const items = Object.entries(s).map(([k, v]) => [k, v]);
  return (
    <>
      <div className="stat-grid mb">{items.map(([k, v]) => <div key={k} className="card kpi"><div className="n">{formatNumber(v)}</div><div className="l">{k}</div></div>)}</div>
      <div className="card"><h3>{t('adminActiveCities')}</h3>{(data.activeCities || []).map((c) => <div key={c.id} className="notif-item"><span style={{ flex: 1 }}>{c.name} · {c.region}</span><span className="badge green">{c.n} {t('pricesWord')}</span></div>)}</div>
    </>
  );
}

function ConfigAdmin({ isSuper, showToast }) {
  const { t, lang } = useLang();
  const { data, loading } = useAsync(() => api.get('/admin/config'), []);
  const [vals, setVals] = useState({});
  const config = data?.config || {};

  function get(k) { return vals[k] !== undefined ? vals[k] : (typeof config[k] === 'object' ? JSON.stringify(config[k]) : String(config[k] ?? '')); }

  async function save(key) {
    let value = get(key);
    try { value = JSON.parse(value); } catch { /* chaîne */ }
    try {
      await api.put('/admin/config', { config: { [key]: value } });
      showToast(lang === 'en' ? `Configuration ${key} updated.` : `Configuration ${key} mise à jour.`);
    } catch (e) { showToast(e.message, 'error'); }
  }

  if (loading) return <Loading />;
  const keys = Object.keys(config);
  return (
    <div>
      {!isSuper && <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn)', borderRadius: 10, textAlign: 'left', marginBottom: 12 }}>{t('configSuperNotice')}</div>}
      {keys.map((k) => (
        <div key={k} className="card mb">
          <Field label={k} help={k === 'freshness' ? t('configFreshnessHelp') : k === 'confirmationCurve' ? t('configConfirmCurveHelp') : k === 'confirmationWeights' ? t('configConfirmWeightsHelp') : undefined}>
            <textarea value={get(k)} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} style={{ minHeight: 64, fontFamily: 'ui-monospace, monospace', fontSize: '.82rem' }} disabled={!isSuper} />
          </Field>
          {isSuper && <button className="btn outline small" onClick={() => save(k)}>{t('saveGenericBtn')} {k}</button>}
        </div>
      ))}
    </div>
  );
}
