// Administration : dashboard réel, utilisateurs/rôles, médicaments, catégories, pharmacies, prix, géo, signalements, modérateurs, statistiques, configuration
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatPrice, formatNumber, timeAgo, ROLE_LABELS } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Pagination, Field, TrustBadge, VerifiedBadge, Modal } from '../components/ui.jsx';
import { GeoFields } from '../components/fields.jsx';
import { LineChart } from '../components/charts.jsx';

const ROLES = ['MEMBER', 'TRUSTED_CONTRIBUTOR', 'HEALTH_PROFESSIONAL', 'PHARMACY', 'MODERATOR', 'ADMIN', 'SUPER_ADMIN'];

export default function Admin() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [tab, setTab] = useState('dashboard');
  const [tick, setTick] = useState(0);
  const changed = () => setTick((t) => t + 1);

  if (!user) return <div className="container"><div className="card center mt"><p>Connectez-vous avec un compte administrateur.</p><Link className="btn primary" to="/connexion">Se connecter</Link></div></div>;
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role)) {
    return <div className="container"><EmptyState title="Accès réservé aux administrateurs">Un MEMBER ne peut pas devenir ADMIN via le frontend : les rôles sont attribués uniquement côté serveur, par un admin (et SUPER_ADMIN pour les rôles sensibles).</EmptyState></div>;
  }

  return (
    <div className="container">
      <div className="page-head">
        <h1>⚙ Administration</h1>
        <p className="muted">Uniquement des chiffres réels issus de la base — jamais de faux nombres en production. Rôle actuel : {ROLE_LABELS[user.role] || user.role}</p>
      </div>
      <div className="tabs">
        {[
          ['dashboard', 'Dashboard'], ['users', 'Utilisateurs'], ['medicines', 'Médicaments'], ['categories', 'Catégories'],
          ['pharmacies', 'Pharmacies'], ['claims', 'Revendications'], ['prices', 'Prix'], ['geo', 'Régions / Villes / Quartiers'], ['reports', 'Signalements'],
          ['moderators', 'Modérateurs'], ['stats', 'Statistiques'], ['config', 'Configuration']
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
  const { data, loading } = useAsync(() => api.get('/admin/dashboard'), [tick]);
  const { data: analytics } = useAsync(() => api.get('/admin/analytics'), [tick]);
  const { showToast } = useToast();

  async function downloadCsv(type) {
    try {
      const res = await fetch(`/api/admin/export/${type}.csv`, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`Export impossible (${res.status}).`);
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
    ['Médicaments', c.medicines], ['Relevés (tous)', c.priceReports], ['Prix actifs', c.activePrices],
    ['Pharmacies', c.pharmacies], ['Pharmacies vérifiées', c.verifiedPharmacies], ['Utilisateurs actifs', c.users],
    ['Contributeurs', c.contributors], ['Villes', c.cities], ['Quartiers', c.neighborhoods],
    ['Publications', c.posts], ['Signalements en attente', c.pendingReports], ['Confirmations', c.confirmations],
    ['Promotions actives', c.promotions], ['Preuves en attente', c.proofs]
  ];
  return (
    <>
      <div className="stat-grid mb">
        {items.map(([l, n]) => <div key={l} className="card kpi"><div className="n">{formatNumber(n)}</div><div className="l">{l}</div></div>)}
      </div>
      <div className="card mb">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <h3 style={{ margin: 0 }}>📊 Graphiques & exports</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn outline small" onClick={() => downloadCsv('prices')}>⬇ Exporter les prix (CSV)</button>
            <button type="button" className="btn ghost small" onClick={() => downloadCsv('users')}>⬇ Exporter les utilisateurs (CSV)</button>
          </div>
        </div>
        {analytics ? (
          <>
            <p className="help mt">Relevés de prix par jour — 30 derniers jours</p>
            <LineChart
              points={(analytics.series?.reports || []).map((p) => ({ t: new Date(p.d + 'T12:00:00').getTime(), y: p.n, label: `${p.d} : ${p.n} relevé(s)` }))}
              formatY={(v) => String(v)}
              height={210}
              ariaLabel="Relevés de prix par jour sur 30 jours"
            />
            <div className="grid cols-2 mt">
              <div>
                <p className="help">Inscriptions par jour</p>
                <LineChart
                  points={(analytics.series?.registrations || []).map((p) => ({ t: new Date(p.d + 'T12:00:00').getTime(), y: p.n, label: `${p.d} : ${p.n} inscription(s)` }))}
                  formatY={(v) => String(v)}
                  height={160}
                  ariaLabel="Inscriptions par jour sur 30 jours"
                />
              </div>
              <div>
                <p className="help">Commentaires par jour</p>
                <LineChart
                  points={(analytics.series?.comments || []).map((p) => ({ t: new Date(p.d + 'T12:00:00').getTime(), y: p.n, label: `${p.d} : ${p.n} commentaire(s)` }))}
                  formatY={(v) => String(v)}
                  height={160}
                  ariaLabel="Commentaires par jour sur 30 jours"
                />
              </div>
            </div>
            {(analytics.topMedicines || []).length > 0 && (
              <div className="mt">
                <p className="help">Médicaments les plus relevés (relevés actifs)</p>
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
        ) : <p className="help mt">Chargement des graphiques…</p>}
      </div>
      <div className="grid cols-2">
        <div className="card">
          <h3>Évolution des contributions (30 jours)</h3>
          {(data.contributionsByDay || []).length === 0 ? <p className="muted">Aucune contribution récente.</p> : (
            <table className="table"><tbody>{data.contributionsByDay.map((d) => <tr key={d.d}><td>{d.d}</td><td>{d.n}</td></tr>)}</tbody></table>
          )}
        </div>
        <div className="card">
          <h3>Prix par ville / médicaments les plus relevés</h3>
          <p className="help">Villes actives</p>
          {(data.pricesByCity || []).map((c) => <div key={c.name} className="notif-item"><span style={{ flex: 1 }}>{c.name}</span><span className="badge green">{c.n}</span></div>)}
          <p className="help mt">Médicaments les plus relevés</p>
          {(data.topSearches || []).map((m) => <div key={m.commercialName} className="notif-item"><span style={{ flex: 1 }}>{m.commercialName}</span><span className="badge">{m.n}</span></div>)}
        </div>
      </div>
      <div className="card mt">
        <h3>Prix à vérifier</h3>
        {(data.pricesToVerify || []).length === 0 ? <p className="muted">Aucun prix en revue ou contesté.</p> : (data.pricesToVerify || []).map((r) => (
          <div key={r.id} className="notif-item"><span className="price-value" style={{ fontSize: '1rem' }}>{formatPrice(r.price)}</span><Link to={`/prix/${r.id}`}>Relevé #{r.id}</Link><span className="badge warn">{r.status}</span><TrustBadge score={r.trustScore} trust={r.trust} /></div>
        ))}
      </div>
    </>
  );
}

function Users({ onChanged }) {
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/admin/users?page=${page}&limit=30`), [page, tick]);
  const rows = data?.users || [];

  async function setRole(id, role) {
    try { await api.put(`/admin/users/${id}/role`, { role }); showToast('Rôle mis à jour (audité).'); setTick((t) => t + 1); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }
  async function setStatus(id, status) {
    try { await api.put(`/admin/users/${id}/status`, { status }); showToast('Statut mis à jour.'); setTick((t) => t + 1); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <>
      {loading ? <Loading /> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Utilisateur</th><th>Rôle</th><th>Statut</th><th>Réputation</th><th>Depuis</th><th>Actions</th></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td><Link to={`/utilisateurs/${u.id}`}>{u.username}</Link><div className="muted small">{u.email}</div></td>
                  <td>
                    <select value={u.role} onChange={(e) => setRole(u.id, e.target.value)} style={{ width: 'auto', padding: 6 }} aria-label={`Rôle de ${u.username}`}>
                      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                    </select>
                  </td>
                  <td>{u.status}</td>
                  <td>{u.reputationScore}</td>
                  <td>{timeAgo(u.createdAt)}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <button className="btn ghost small" onClick={() => setStatus(u.id, 'ACTIVE')}>Activer</button>
                      <button className="btn ghost small" onClick={() => setStatus(u.id, 'SUSPENDED')}>Suspendre</button>
                      <button className="btn danger small" onClick={() => setStatus(u.id, 'BANNED')}>Bannir</button>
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
  const { showToast } = useToast();
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get('/admin/medicines?q=&limit=100').catch(() => api.get('/medicines?limit=100')), [tick]);
  const rows = data?.medicines || [];

  async function remove(m) {
    if (!confirm(`Désactiver ${m.commercialName} ? (statut DELETED, historique conservé)`)) return;
    try { await api.del(`/medicines/${m.id}`); showToast('Médicament désactivé.'); setTick((t) => t + 1); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <>
      <button className="btn primary small mb" onClick={() => { setEditing(null); setShowForm(true); }}>Nouveau médicament</button>
      {loading ? <Loading /> : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Produit</th><th>Principe actif</th><th>Statut</th><th>Actions</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id}>
                  <td><Link to={`/medicaments/${m.id}`}>{m.commercialName} {m.dosage} {m.dosageUnit} — {m.pharmaceuticalForm} {m.packageQuantity ? `boîte de ${m.packageQuantity}` : ''}</Link></td>
                  <td>{m.activeIngredient || '—'}</td>
                  <td>{m.status}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button className="btn ghost small" onClick={() => { setEditing(m); setShowForm(true); }}>Modifier</button>
                      <button className="btn danger small" onClick={() => remove(m)}>Désactiver</button>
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
      showToast('Médicament enregistré (audité).', 'success');
      onDone?.();
    } catch (err) { setError(err.message); }
  }

  return (
    <Modal title={med ? 'Modifier le médicament' : 'Nouveau médicament'} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label="Nom commercial" required><input value={f.commercialName} onChange={(e) => set('commercialName', e.target.value)} required /></Field>
        <Field label="Principe actif"><input value={f.activeIngredient} onChange={(e) => set('activeIngredient', e.target.value)} /></Field>
        <div className="field-row">
          <Field label="Dosage"><input value={f.dosage} onChange={(e) => set('dosage', e.target.value)} /></Field>
          <Field label="Unité de dosage"><input value={f.dosageUnit} onChange={(e) => set('dosageUnit', e.target.value)} placeholder="mg, ml…" /></Field>
        </div>
        <div className="field-row">
          <Field label="Forme pharmaceutique"><input value={f.pharmaceuticalForm} onChange={(e) => set('pharmaceuticalForm', e.target.value)} placeholder="comprimé, sirop…" /></Field>
          <Field label="Fabricant"><input value={f.manufacturer} onChange={(e) => set('manufacturer', e.target.value)} /></Field>
        </div>
        <div className="field-row">
          <Field label="Quantité conditionnement"><input type="number" value={f.packageQuantity} onChange={(e) => set('packageQuantity', e.target.value)} /></Field>
          <Field label="Unité conditionnement"><input value={f.packageUnit} onChange={(e) => set('packageUnit', e.target.value)} placeholder="comprimés, sachets…" /></Field>
        </div>
        <Field label="Description"><textarea value={f.description} onChange={(e) => set('description', e.target.value)} /></Field>
        <Field label="Alias (séparés par des virgules)" help="Utilisés pour la recherche insensible aux accents/variantes."><input value={f.aliasesText} onChange={(e) => set('aliasesText', e.target.value)} placeholder="doliprane, paracetamol" /></Field>
        <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}><input type="checkbox" style={{ width: 'auto' }} checked={f.isGeneric} onChange={(e) => set('isGeneric', e.target.checked)} /> Générique</label>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary block mt">Enregistrer</button>
      </form>
    </Modal>
  );
}

function Categories({ onChanged }) {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const { data, loading } = useAsync(() => api.get('/admin/categories'), []);
  const rows = data?.categories || [];

  async function create(e) {
    e.preventDefault();
    try { await api.post('/admin/categories', { name: name.trim(), description: description.trim() || null }); showToast('Catégorie créée.', 'success'); setName(''); setDescription(''); onChanged?.(); }
    catch (err) { showToast(err.message, 'error'); }
  }

  return (
    <>
      <form className="card mb" onSubmit={create}>
        <h3>Nouvelle catégorie</h3>
        <Field label="Nom" required><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
        <Field label="Description"><input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        <button className="btn primary small mt">Créer</button>
      </form>
      {loading ? <Loading /> : rows.map((c) => <div key={c.id} className="card"><strong>{c.name}</strong> <span className="badge">{c.slug}</span><div className="muted small">{c.description}</div></div>)}
    </>
  );
}

function PharmaciesAdmin({ onChanged }) {
  const { showToast } = useToast();
  const { data, loading } = useAsync(() => api.get('/admin/pharmacies'), []);
  const rows = data?.pharmacies || [];
  async function verify(p, status) {
    try { await api.post(`/pharmacies/${p.id}/verification`, { status }); showToast(`Pharmacie ${p.name} : ${status}`); onChanged?.(); }
    catch (e) { showToast(e.message, 'error'); }
  }
  return loading ? <Loading /> : (
    <div className="card table-wrap">
      <table className="table">
        <thead><tr><th>Pharmacie</th><th>Vérification</th><th>Actions</th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id}>
            <td><Link to={`/pharmacies/${p.id}`}>{p.name}</Link></td>
            <td><VerifiedBadge status={p.verificationStatus} /></td>
            <td>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button className="btn ghost small" onClick={() => verify(p, 'VERIFIED')}>Vérifier</button>
                <button className="btn ghost small" onClick={() => verify(p, 'REJECTED')}>Rejeter</button>
                <button className="btn ghost small" onClick={() => verify(p, 'SUSPENDED')}>Suspendre</button>
                <button className="btn ghost small" onClick={() => verify(p, 'PENDING')}>En attente</button>
              </div>
            </td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function PharmacyClaims({ onChanged }) {
  const { showToast } = useToast();
  const [status, setStatus] = useState('PENDING');
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/admin/pharmacy-claims?status=${status}`), [status, tick]);

  async function act(claim, action) {
    let note = null;
    if (action === 'reject') {
      note = window.prompt('Motif du refus (visible par le demandeur) :', '');
      if (note === null) return;
    } else if (!window.confirm(`Approuver la revendication de ${claim.username} pour « ${claim.pharmacyName} » ? Cette personne deviendra gestionnaire de la fiche.`)) {
      return;
    }
    try {
      await api.post(`/admin/pharmacy-claims/${claim.id}/${action}`, note ? { note } : {});
      showToast(action === 'approve' ? 'Revendication approuvée : la personne gère désormais la fiche.' : 'Revendication refusée.', 'success');
      setTick((t) => t + 1);
      if (onChanged) onChanged();
    } catch (e) {
      showToast(e.message || 'Action impossible.', 'error');
    }
  }

  if (loading) return <Loading />;
  const claims = data?.claims || [];
  return (
    <div>
      <div className="tabs">
        {[['PENDING', 'En attente'], ['APPROVED', 'Approuvées'], ['REJECTED', 'Refusées'], ['WITHDRAWN', 'Retirées']].map(([k, l]) => (
          <button key={k} className={status === k ? 'active' : ''} onClick={() => setStatus(k)}>{l}</button>
        ))}
      </div>
      {claims.length === 0 ? (
        <EmptyState title="Aucune revendication">Aucune demande dans cette catégorie.</EmptyState>
      ) : (
        <div className="grid">
          {claims.map((c) => (
            <div key={c.id} className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <strong>🏪 {c.pharmacyName}</strong>
                <span className="badge">{c.status}</span>
              </div>
              <p className="help mt">
                Demande de <strong>{c.username}</strong> ({c.email}) — rôle actuel : {c.userRole} — compte créé le{' '}
                {new Date(c.userCreatedAt.replace(' ', 'T')).toLocaleDateString('fr-FR')}
              </p>
              {c.message && <p className="muted mt">« {c.message} »</p>}
              {c.reviewNote && <p className="mt">Motif du refus : {c.reviewNote}</p>}
              {c.status === 'PENDING' && (
                <div className="mt" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn primary small" onClick={() => act(c, 'approve')}>✅ Approuver</button>
                  <button type="button" className="btn danger small" onClick={() => act(c, 'reject')}>⛔ Refuser</button>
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
  const { data, loading } = useAsync(() => api.get('/admin/prices'), []);
  const rows = data?.prices || [];
  return loading ? <Loading /> : (
    <div className="card table-wrap">
      <table className="table">
        <thead><tr><th>Prix</th><th>Pharmacie</th><th>Auteur</th><th>Statut</th><th>Trust</th><th></th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}>
            <td>{formatPrice(r.price)}</td><td>{r.pharmacyName}</td><td>{r.authorUsername}</td><td>{r.status}</td>
            <td><TrustBadge score={r.trustScore} trust={r.trust} /></td>
            <td><Link to={`/prix/${r.id}`}>Détail</Link></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function GeoAdmin({ onChanged }) {
  const { data, loading } = useAsync(() => api.get('/admin/regions'), []);
  const { showToast } = useToast();
  const [region, setRegion] = useState({ name: '', code: '' });
  const [city, setCity] = useState({ name: '', regionId: '' });
  const [hood, setHood] = useState({ name: '', cityId: '' });

  async function createRegion(e) {
    e.preventDefault();
    try { await api.post('/geography/regions', region); showToast('Région créée.'); onChanged?.(); } catch (err) { showToast(err.message, 'error'); }
  }
  async function createCity(e) {
    e.preventDefault();
    try { await api.post('/geography/cities', { name: city.name, regionId: Number(city.regionId) }); showToast('Ville créée.'); onChanged?.(); } catch (err) { showToast(err.message, 'error'); }
  }
  async function createHood(e) {
    e.preventDefault();
    try { await api.post('/geography/neighborhoods', { name: hood.name, cityId: Number(hood.cityId) }); showToast('Quartier créé.'); onChanged?.(); } catch (err) { showToast(err.message, 'error'); }
  }

  if (loading) return <Loading />;
  return (
    <div className="grid cols-2">
      <div className="card">
        <h3>10 régions du Cameroun + ajouts</h3>
        {(data?.regions || []).map((r) => <div key={r.id} className="notif-item"><span style={{ flex: 1 }}>📍 {r.name}</span><span className="badge">{r.code}</span></div>)}
        <form onSubmit={createRegion} className="mt">
          <Field label="Nom"><input value={region.name} onChange={(e) => setRegion({ ...region, name: e.target.value })} required /></Field>
          <Field label="Code"><input value={region.code} onChange={(e) => setRegion({ ...region, code: e.target.value })} required /></Field>
          <button className="btn outline small mt">Ajouter une région</button>
        </form>
      </div>
      <div className="card">
        <h3>Villes</h3>
        {(data?.cities || []).map((c) => <div key={c.id} className="notif-item"><span style={{ flex: 1 }}>🏙 {c.name}</span></div>)}
        <form onSubmit={createCity} className="mt">
          <Field label="Nom de la ville"><input value={city.name} onChange={(e) => setCity({ ...city, name: e.target.value })} required /></Field>
          <Field label="Région"><select value={city.regionId} onChange={(e) => setCity({ ...city, regionId: e.target.value })} required><option value="">—</option>{(data?.regions || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Field>
          <button className="btn outline small mt">Ajouter une ville</button>
        </form>
      </div>
      <div className="card">
        <h3>Quartiers</h3>
        {(data?.neighborhoods || []).slice(0, 30).map((n) => <div key={n.id} className="notif-item"><span style={{ flex: 1 }}>🏘 {n.name}</span></div>)}
        <form onSubmit={createHood} className="mt">
          <Field label="Nom du quartier"><input value={hood.name} onChange={(e) => setHood({ ...hood, name: e.target.value })} required /></Field>
          <Field label="Localité"><select value={hood.cityId} onChange={(e) => setHood({ ...hood, cityId: e.target.value })} required><option value="">—</option>{(data?.cities || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          <button className="btn outline small mt">Ajouter un quartier</button>
        </form>
      </div>
    </div>
  );
}

function ReportsAdmin() {
  const [page, setPage] = useState(1);
  const { data, loading } = useAsync(() => api.get(`/admin/reports?page=${page}&limit=30`), [page]);
  const rows = data?.reports || [];
  return (
    <>
      <p className="help mb">Traitez la file dans l'espace <Link to="/moderation">Modération</Link> (décisions auditées, jamais automatiques).</p>
      {loading ? <Loading /> : rows.length === 0 ? <EmptyState>Aucun signalement</EmptyState> : (
        <div className="card table-wrap"><table className="table"><thead><tr><th>Cible</th><th>Motif</th><th>Statut</th><th>Date</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{r.targetType} #{r.targetId}</td><td>{r.reason}</td><td>{r.status}</td><td>{timeAgo(r.createdAt)}</td></tr>)}</tbody></table></div>
      )}
      <Pagination page={data?.page || page} limit={data?.limit || 30} total={data?.total || 0} onPage={setPage} />
    </>
  );
}

function Moderators() {
  const { data, loading } = useAsync(() => api.get('/admin/moderators'), []);
  const rows = data?.moderators || [];
  return loading ? <Loading /> : (
    <div className="card table-wrap">
      <table className="table"><thead><tr><th>Utilisateur</th><th>Rôle</th><th>Statut</th><th>Depuis</th></tr></thead>
        <tbody>{rows.map((m) => <tr key={m.id}><td><Link to={`/utilisateurs/${m.id}`}>{m.username}</Link><div className="muted small">{m.email}</div></td><td>{ROLE_LABELS[m.role] || m.role}</td><td>{m.status}</td><td>{timeAgo(m.createdAt)}</td></tr>)}</tbody></table>
    </div>
  );
}

function StatsAdmin() {
  const { data, loading } = useAsync(() => api.get('/stats'), []);
  if (loading || !data) return <Loading />;
  const s = data.stats;
  const items = Object.entries(s).map(([k, v]) => [k, v]);
  return (
    <>
      <div className="stat-grid mb">{items.map(([k, v]) => <div key={k} className="card kpi"><div className="n">{formatNumber(v)}</div><div className="l">{k}</div></div>)}</div>
      <div className="card"><h3>Villes actives</h3>{(data.activeCities || []).map((c) => <div key={c.id} className="notif-item"><span style={{ flex: 1 }}>{c.name} · {c.region}</span><span className="badge green">{c.n} prix</span></div>)}</div>
    </>
  );
}

function ConfigAdmin({ isSuper, showToast }) {
  const { data, loading } = useAsync(() => api.get('/admin/config'), []);
  const [vals, setVals] = useState({});
  const config = data?.config || {};

  function get(k) { return vals[k] !== undefined ? vals[k] : (typeof config[k] === 'object' ? JSON.stringify(config[k]) : String(config[k] ?? '')); }

  async function save(key) {
    let value = get(key);
    try { value = JSON.parse(value); } catch { /* chaîne */ }
    try {
      await api.put('/admin/config', { config: { [key]: value } });
      showToast(`Configuration ${key} mise à jour.`);
    } catch (e) { showToast(e.message, 'error'); }
  }

  if (loading) return <Loading />;
  const keys = Object.keys(config);
  return (
    <div>
      {!isSuper && <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn)', borderRadius: 10, textAlign: 'left', marginBottom: 12 }}>Seul un SUPER_ADMIN peut modifier les paramètres critiques (seuils Trust Score, pondérations, limites). La lecture est réservée aux admins.</div>}
      {keys.map((k) => (
        <div key={k} className="card mb">
          <Field label={k} help={k === 'freshness' ? 'Tranches de fraîcheur (jours → points).' : k === 'confirmationCurve' ? 'Courbe confirmations → points (rendements décroissants).' : k === 'confirmationWeights' ? 'Pondération par niveau d\'auteur.' : undefined}>
            <textarea value={get(k)} onChange={(e) => setVals((v) => ({ ...v, [k]: e.target.value }))} style={{ minHeight: 64, fontFamily: 'ui-monospace, monospace', fontSize: '.82rem' }} disabled={!isSuper} />
          </Field>
          {isSuper && <button className="btn outline small" onClick={() => save(k)}>Enregistrer {k}</button>}
        </div>
      ))}
    </div>
  );
}
