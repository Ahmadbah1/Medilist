// Espace pharmacie : fiche officielle, statistiques, prix associés, membres, signalements
// Une pharmacie ne peut jamais payer pour améliorer son classement ni confirmer ses propres relevés.
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatPrice, formatNumber } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Field, VerifiedBadge } from '../components/ui.jsx';
import { GeoFields, usePharmacies } from '../components/fields.jsx';
import PriceCard from '../components/PriceCard.jsx';

export default function PharmacySpace() {
  const { user, pharmacy: myPharmacy, refresh } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (myPharmacy?.pharmacyId) setSelectedId(Number(myPharmacy.pharmacyId));
  }, [myPharmacy]);

  if (!user) {
    return <div className="container"><div className="card center mt"><p>Connectez-vous pour accéder à l'espace pharmacie.</p><Link className="btn primary" to="/connexion">Se connecter</Link></div></div>;
  }

  const isPharmacyAccount = user.role === 'PHARMACY' || !!myPharmacy;
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(user.role);

  return (
    <div className="container">
      <div className="page-head">
        <h1>🏪 Espace pharmacie</h1>
        <p className="muted">Gérez votre fiche officielle et consultez vos statistiques publiques. Aucune option payante ne peut améliorer votre classement, votre Trust Score ou supprimer les prix d'autres contributeurs.</p>
      </div>

      {!isPharmacyAccount && !isAdmin && (
        <div className="card mb">
          <h3>Vous ne gérez pas encore de pharmacie</h3>
          <p className="muted">Créez une fiche (statut « vérification en cours », jamais automatique) ou partagez directement un prix : la pharmacie pourra être créée depuis ce formulaire.</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link className="btn primary small" to="/publier">Partager un prix</Link>
            <button className="btn outline small" onClick={() => document.getElementById('create-pharmacy')?.scrollIntoView({ behavior: 'smooth' })}>Créer une fiche pharmacie</button>
          </div>
          <CreatePharmacy onCreated={async (id) => { await refresh(); setSelectedId(id); setTick((t) => t + 1); showToast('Fiche créée en attente de vérification.', 'success'); }} />
        </div>
      )}

      {(isPharmacyAccount || isAdmin) && (
        <>
          <PharmacyPicker selectedId={selectedId} onSelect={setSelectedId} myPharmacy={myPharmacy} isAdmin={isAdmin} />
          {selectedId ? <PharmacyManage key={`${selectedId}-${tick}`} pharmacyId={selectedId} onChanged={() => setTick((t) => t + 1)} /> : <EmptyState title="Aucune pharmacie sélectionnée" />}
          <div id="create-pharmacy">
            <CreatePharmacy onCreated={async (id) => { await refresh(); setSelectedId(id); setTick((t) => t + 1); }} />
          </div>
        </>
      )}
    </div>
  );
}

function PharmacyPicker({ selectedId, onSelect, myPharmacy, isAdmin }) {
  const pharmacies = usePharmacies(null);
  const [adminPharmacies, setAdminPharmacies] = useState([]);
  const { showToast } = useToast();

  useEffect(() => {
    if (isAdmin) {
      api.get('/admin/pharmacies').then((d) => setAdminPharmacies(d.pharmacies || [])).catch(() => {});
    }
  }, [isAdmin]);

  const options = isAdmin && adminPharmacies.length ? adminPharmacies : pharmacies;

  async function verify(status) {
    if (!selectedId) return;
    try {
      const notes = prompt('Motif / notes de vérification (facultatif) :') || '';
      await api.post(`/pharmacies/${selectedId}/verification`, { status, notes });
      showToast(`Vérification mise à jour : ${status}`);
      onSelect(selectedId);
    } catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div className="card mb">
      <Field label="Pharmacie gérée">
        <select value={selectedId || ''} onChange={(e) => onSelect(e.target.value ? Number(e.target.value) : null)}>
          <option value="">— Choisir —</option>
          {options.map((p) => <option key={p.id} value={p.id}>{p.name} {myPharmacy && Number(myPharmacy.pharmacyId) === Number(p.id) ? '(la vôtre)' : ''}</option>)}
        </select>
      </Field>
      {isAdmin && selectedId && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <span className="muted small">Vérification (admin) :</span>
          <button className="btn ghost small" onClick={() => verify('VERIFIED')}>Valider</button>
          <button className="btn ghost small" onClick={() => verify('REJECTED')}>Rejeter</button>
          <button className="btn ghost small" onClick={() => verify('SUSPENDED')}>Suspendre</button>
          <button className="btn ghost small" onClick={() => verify('PENDING')}>En attente</button>
        </div>
      )}
    </div>
  );
}

function PharmacyManage({ pharmacyId, onChanged }) {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState('fiche');
  const { data, loading } = useAsync(async () => {
    const [detail, stats, members] = await Promise.all([
      api.get(`/pharmacies/${pharmacyId}`),
      api.get(`/pharmacies/${pharmacyId}/stats`).catch(() => null),
      api.get(`/pharmacies/${pharmacyId}/members`).catch(() => ({ members: [] }))
    ]);
    return { detail, stats, members: members.members || [] };
  }, [pharmacyId]);

  if (loading && !data) return <Loading />;
  if (!data?.detail?.pharmacy) return <EmptyState title="Pharmacie introuvable ou accès refusé" />;

  const p = data.detail.pharmacy;
  const stats = data.stats;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0 }}><Link to={`/pharmacies/${p.id}`}>{p.name}</Link> <VerifiedBadge status={p.verificationStatus} /></h2>
        <Link className="btn ghost small" to={`/pharmacies/${p.id}`}>Page publique</Link>
      </div>
      <div className="tabs mt">
        {['fiche', 'photos', 'stats', 'prix', 'membres', 'signalements'].map((t) => (
          <button key={t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{t[0].toUpperCase() + t.slice(1)}</button>
        ))}
      </div>

      {tab === 'fiche' && <EditPharmacy pharmacy={p} city={data.detail.city} region={data.detail.region} neighborhood={data.detail.neighborhood} onSaved={onChanged} />}
      {tab === 'stats' && (
        stats ? (
          <div className="card">
            <div className="stat-grid">
              <div className="kpi"><div className="n">{formatNumber(stats.activePrices)}</div><div className="l">Prix actifs associés</div></div>
              <div className="kpi"><div className="n">{formatNumber(stats.confirmations)}</div><div className="l">Confirmations reçues</div></div>
              <div className="kpi"><div className="n">{stats.avgTrust}</div><div className="l">Trust moyen indicatif</div></div>
              <div className="kpi"><div className="n">{formatNumber(stats.totalReports)}</div><div className="l">Total relevés</div></div>
            </div>
            <p className="help mt">Ces statistiques ne modifient ni le classement ni les Trust Scores. Une pharmacie ne peut pas confirmer ses propres relevés.</p>
          </div>
        ) : <EmptyState title="Statistiques indisponibles">Seuls les membres autorisés peuvent voir le détail privé.</EmptyState>
      )}
      {tab === 'prix' && (
        <div className="grid">
          {(data.detail.prices || []).length === 0 ? <EmptyState>Aucun prix associé</EmptyState> : (data.detail.prices || []).map((r) => <PriceCard key={r.id} report={r} compact />)}
          <Link className="btn primary" to={`/publier?pharmacyId=${p.id}`}>+ Partager un prix pour cette pharmacie</Link>
        </div>
      )}
      {tab === 'photos' && <PharmacyPhotos pharmacyId={p.id} onChanged={onChanged} />}
      {tab === 'membres' && <Members pharmacyId={p.id} members={data.members} onChanged={onChanged} />}
      {tab === 'signalements' && <PharmacyReports pharmacyId={p.id} />}
    </>
  );
}

function EditPharmacy({ pharmacy, city, region, neighborhood, onSaved }) {
  const { showToast } = useToast();
  const [form, setForm] = useState({
    name: pharmacy.name || '', address: pharmacy.address || '', phone: pharmacy.phone || '', email: pharmacy.email || '',
    openingHours: pharmacy.openingHours || '', openingHoursSpecial: pharmacy.openingHoursSpecial || '', description: pharmacy.description || '',
    latitude: pharmacy.latitude ?? '', longitude: pharmacy.longitude ?? ''
  });
  const [regionId, setRegionId] = useState(region?.id || null);
  const [cityId, setCityId] = useState(city?.id || null);
  const [neighborhoodId, setNeighborhoodId] = useState(neighborhood?.id || null);
  const [error, setError] = useState('');

  function set(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  // Position exacte de la pharmacie en un clic (personnel sur place) : remplit les champs ci-dessous
  function fillMyPosition() {
    if (!navigator.geolocation) { showToast('Géolocalisation non disponible sur cet appareil.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        set('latitude', pos.coords.latitude.toFixed(6));
        set('longitude', pos.coords.longitude.toFixed(6));
        showToast('Position récupérée — cliquez sur « Enregistrer la fiche » pour la conserver.', 'success');
      },
      () => showToast('Position refusée : saisissez les coordonnées manuellement.')
    );
  }

  async function submit(e) {
    e.preventDefault(); setError('');
    try {
      await api.put(`/pharmacies/${pharmacy.id}`, { ...form, latitude: form.latitude === '' ? null : Number(form.latitude), longitude: form.longitude === '' ? null : Number(form.longitude), cityId, neighborhoodId, regionId });
      showToast('Fiche mise à jour.', 'success');
      onSaved?.();
    } catch (err) { setError(err.message); }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>Informations officielles</h3>
      <Field label="Nom"><input value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
      <GeoFields regionId={regionId} cityId={cityId} neighborhoodId={neighborhoodId} onChange={(v) => { if (v.regionId !== undefined) setRegionId(v.regionId); if (v.cityId !== undefined) setCityId(v.cityId); if (v.neighborhoodId !== undefined) setNeighborhoodId(v.neighborhoodId); }} />
      <Field label="Adresse"><input value={form.address} onChange={(e) => set('address', e.target.value)} /></Field>
      <div className="field-row">
        <Field label="Téléphone"><input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="E-mail"><input value={form.email} onChange={(e) => set('email', e.target.value)} /></Field>
      </div>
      <div className="field-row">
        <Field label="Latitude (facultatif)" help="Permet aux citoyens de trouver la pharmacie « autour d'eux » (GPS)."><input value={form.latitude} onChange={(e) => set('latitude', e.target.value)} inputMode="decimal" /></Field>
        <Field label="Longitude (facultatif)"><input value={form.longitude} onChange={(e) => set('longitude', e.target.value)} inputMode="decimal" /></Field>
      </div>
      <button type="button" className="btn outline small" onClick={fillMyPosition}>📍 Utiliser ma position actuelle</button>
      <Field label="Horaires d'ouverture"><input value={form.openingHours} onChange={(e) => set('openingHours', e.target.value)} placeholder="Ex. Lun–Sam 08h–20h" /></Field>
      <Field label="Jours fériés & horaires spéciaux" help="Affiché sur la fiche publique (ex. « Fériés : 09h–13h », « Fermé le 1er janvier »)."><textarea rows={2} value={form.openingHoursSpecial} onChange={(e) => set('openingHoursSpecial', e.target.value)} placeholder="Ex. Jours fériés : 09h–13h · 25 décembre : fermé" /></Field>
      <Field label="Description"><textarea value={form.description} onChange={(e) => set('description', e.target.value)} /></Field>
      {error && <div className="error-text">{error}</div>}
      <button className="btn primary mt">Enregistrer la fiche</button>
    </form>
  );
}


function PharmacyPhotos({ pharmacyId, onChanged }) {
  const { showToast } = useToast();
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/pharmacies/${pharmacyId}/photos`), [pharmacyId, tick]);
  const [type, setType] = useState('FRONT');
  const [caption, setCaption] = useState('');
  const [externalUrl, setExternalUrl] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const photos = data?.photos || [];

  async function add(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      if (file) {
        const fd = new FormData();
        fd.append('photo', file);
        fd.append('type', type);
        if (caption.trim()) fd.append('caption', caption.trim());
        await api.postForm(`/pharmacies/${pharmacyId}/photos`, fd);
      } else {
        await api.post(`/pharmacies/${pharmacyId}/photos`, { type, externalUrl: externalUrl.trim(), caption: caption.trim() || undefined });
      }
      showToast('Photo ajoutée à la fiche publique.', 'success');
      setExternalUrl(''); setCaption(''); setFile(null);
      setTick((t) => t + 1);
      onChanged?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function remove(photoId) {
    try {
      await api.del(`/pharmacies/${pharmacyId}/photos/${photoId}`);
      showToast('Photo retirée.');
      setTick((t) => t + 1);
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div>
      <div className="card mb">
        <h3>📸 Photos visibles sur la fiche publique</h3>
        {loading ? <Loading /> : photos.length === 0 ? (
          <p className="muted">Aucune photo pour le moment — ajoutez la devanture de la pharmacie ci-dessous.</p>
        ) : (
          <div className="pharmacy-gallery">
            {photos.map((ph) => (
              <figure key={ph.id}>
                <img src={ph.url} alt={ph.caption || 'Photo de la pharmacie'} loading="lazy" />
                <figcaption>{ph.type === 'FRONT' ? '🏪 Devanture' : ph.type === 'INTERIOR' ? '🧴 Intérieur' : '📷 Photo'}{ph.caption ? ` — ${ph.caption}` : ''}{ph.source === 'url' ? ' · web (Google Maps)' : ''}</figcaption>
                <button type="button" className="btn ghost small mt" onClick={() => remove(ph.id)}>Retirer</button>
              </figure>
            ))}
          </div>
        )}
      </div>
      <form className="card" onSubmit={add}>
        <h3>Ajouter une photo</h3>
        <p className="help">
          Deux possibilités : <strong>téléverser un fichier</strong> (JPG/PNG/WebP), ou <strong>coller l’URL d’une photo
          existante</strong> — par exemple la photo de la fiche Google Maps de la pharmacie (clic droit sur la photo →
          « Copier l’adresse de l’image »). Les administrateurs peuvent aussi ajouter ces visuels.
        </p>
        <div className="field-row">
          <Field label="Type de photo">
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="FRONT">🏪 Devanture</option>
              <option value="INTERIOR">🧴 Intérieur / rayon</option>
              <option value="OTHER">📷 Autre</option>
            </select>
          </Field>
          <Field label="Légende (optionnel)"><input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} placeholder="Ex. Entrée principale" /></Field>
        </div>
        <Field label="Fichier photo (téléversement)"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field>
        <Field label="… ou URL d’une photo (Google Maps / web)"><input value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} placeholder="https://…" /></Field>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary small mt" disabled={busy || (!file && !externalUrl.trim())}>
          {busy ? 'Envoi…' : '📷 Ajouter la photo'}
        </button>
      </form>
    </div>
  );
}

function Members({ pharmacyId, members, onChanged }) {
  const { showToast } = useToast();
  const [username, setUsername] = useState('');
  const [role, setRole] = useState('STAFF');

  async function add() {
    try {
      await api.post(`/pharmacies/${pharmacyId}/members`, { username: username.trim(), role });
      showToast('Membre ajouté.', 'success');
      setUsername('');
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div className="card">
      <h3>Membres de la pharmacie</h3>
      {members.map((m) => (
        <div key={m.id} className="notif-item">
          <span style={{ flex: 1 }}><Link to={`/utilisateurs/${m.userId}`}>{m.username}</Link> <span className="badge">{m.role}</span> <span className="badge">{m.status}</span></span>
          <button className="btn ghost small" onClick={async () => { try { await api.del(`/pharmacies/${pharmacyId}/members/${m.id}`); onChanged?.(); } catch (e) { showToast(e.message, 'error'); } }}>Retirer</button>
        </div>
      ))}
      <div className="divider" />
      <div className="field-row">
        <Field label="Nom d'utilisateur"><input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="ex. pharmacienne" /></Field>
        <Field label="Rôle">
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="OWNER">OWNER</option><option value="MANAGER">MANAGER</option><option value="STAFF">STAFF</option>
          </select>
        </Field>
      </div>
      <button className="btn outline small mt" onClick={add}>Ajouter un membre</button>
    </div>
  );
}

function PharmacyReports({ pharmacyId }) {
  const { data, loading } = useAsync(() => api.get(`/moderation/dashboard`).catch(() => null), []);
  // Les signalements sont traités dans l'espace modération ; ici on renvoie vers la file filtrée.
  return (
    <div className="card">
      <h3>Signalements concernant cette pharmacie</h3>
      <p className="muted">Les signalements sont examinés par la modération (aucune sanction automatique). Consultez la file de modération — un signalement ne diminue jamais automatiquement un Trust Score.</p>
      <Link className="btn outline small" to="/moderation">Ouvrir la modération</Link>
      <p className="help mt">Pharmacie #{pharmacyId}</p>
    </div>
  );
}

function CreatePharmacy({ onCreated }) {
  const { showToast } = useToast();
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [regionId, setRegionId] = useState(null);
  const [cityId, setCityId] = useState(null);
  const [neighborhoodId, setNeighborhoodId] = useState(null);
  const [phone, setPhone] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [error, setError] = useState('');

  function fillMyPosition() {
    if (!navigator.geolocation) { showToast('Géolocalisation non disponible sur cet appareil.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        showToast('Position récupérée dans le formulaire.', 'success');
      },
      () => showToast('Position refusée : saisissez les coordonnées manuellement.')
    );
  }

  async function submit(e) {
    e.preventDefault(); setError('');
    try {
      const r = await api.post('/pharmacies', { name: name.trim(), address: address.trim() || null, cityId, neighborhoodId, phone: phone.trim() || null, openingHours: openingHours.trim() || null, latitude: latitude === '' ? null : Number(latitude), longitude: longitude === '' ? null : Number(longitude) });
      showToast('Fiche créée en attente de vérification. Aucun classement préférentiel ne peut être acheté.', 'success');
      onCreated?.(r.id);
    } catch (err) { setError(err.message); }
  }

  return (
    <form className="card mt" onSubmit={submit} id="create-pharmacy-form">
      <h3>Créer une fiche pharmacie</h3>
      <p className="help">La vérification est indépendante du Trust Score des prix. Statut initial : en attente de vérification.</p>
      <Field label="Nom de la pharmacie" required><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
      <GeoFields regionId={regionId} cityId={cityId} neighborhoodId={neighborhoodId} onChange={(v) => { if (v.regionId !== undefined) setRegionId(v.regionId); if (v.cityId !== undefined) setCityId(v.cityId); if (v.neighborhoodId !== undefined) setNeighborhoodId(v.neighborhoodId); }} />
      <Field label="Adresse"><input value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
      <div className="field-row">
        <Field label="Téléphone"><input value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Field label="Horaires"><input value={openingHours} onChange={(e) => setOpeningHours(e.target.value)} /></Field>
      </div>
      <div className="field-row">
        <Field label="Latitude (facultatif)" help="Pour apparaître dans « Autour de moi » (GPS)."><input value={latitude} onChange={(e) => setLatitude(e.target.value)} inputMode="decimal" /></Field>
        <Field label="Longitude (facultatif)"><input value={longitude} onChange={(e) => setLongitude(e.target.value)} inputMode="decimal" /></Field>
      </div>
      <button type="button" className="btn outline small" onClick={fillMyPosition}>📍 Utiliser ma position actuelle</button>
      {error && <div className="error-text">{error}</div>}
      <button className="btn primary mt">Créer la fiche</button>
      <span className="help" style={{ marginLeft: 8 }}>Prix indicatifs seulement — aucun prix n'est créé ici.</span>
      <span className="hidden">{formatPrice(0)}</span>
    </form>
  );
}
