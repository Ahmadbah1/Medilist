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
import { useLang } from '../i18n.jsx';

export default function PharmacySpace() {
  const { t } = useLang();
  const { user, pharmacy: myPharmacy, refresh } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [selectedId, setSelectedId] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (myPharmacy?.pharmacyId) setSelectedId(Number(myPharmacy.pharmacyId));
  }, [myPharmacy]);

  if (!user) {
    return <div className="container"><div className="card center mt"><p>{t('spaceLoginRequired')}</p><Link className="btn primary" to="/connexion">{t('signInBtn')}</Link></div></div>;
  }

  const isPharmacyAccount = user.role === 'PHARMACY' || !!myPharmacy;
  const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(user.role);

  return (
    <div className="container">
      <div className="page-head">
        <h1>{t('pharmacySpaceTitle')}</h1>
        <p className="muted">{t('pharmacySpaceIntro')}</p>
      </div>

      {!isPharmacyAccount && !isAdmin && (
        <div className="card mb">
          <h3>{t('notManagingTitle')}</h3>
          <p className="muted">{t('notManagingText')}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link className="btn primary small" to="/publier">{t('sharePrice')}</Link>
            <button className="btn outline small" onClick={() => document.getElementById('create-pharmacy')?.scrollIntoView({ behavior: 'smooth' })}>{t('createPharmacyListingBtn')}</button>
          </div>
          <CreatePharmacy onCreated={async (id) => { await refresh(); setSelectedId(id); setTick((t) => t + 1); showToast(t('listingCreatedPendingToast'), 'success'); }} />
        </div>
      )}

      {(isPharmacyAccount || isAdmin) && (
        <>
          <PharmacyPicker selectedId={selectedId} onSelect={setSelectedId} myPharmacy={myPharmacy} isAdmin={isAdmin} />
          {selectedId ? <PharmacyManage key={`${selectedId}-${tick}`} pharmacyId={selectedId} onChanged={() => setTick((t) => t + 1)} /> : <EmptyState title={t('noPharmacySelected')} />}
          <div id="create-pharmacy">
            <CreatePharmacy onCreated={async (id) => { await refresh(); setSelectedId(id); setTick((t) => t + 1); }} />
          </div>
        </>
      )}
    </div>
  );
}

function PharmacyPicker({ selectedId, onSelect, myPharmacy, isAdmin }) {
  const { t, lang } = useLang();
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
      const notes = prompt(t('verificationNotesPrompt')) || '';
      await api.post(`/pharmacies/${selectedId}/verification`, { status, notes });
      showToast(lang === 'en' ? `Verification updated: ${status}` : `Vérification mise à jour : ${status}`);
      onSelect(selectedId);
    } catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div className="card mb">
      <Field label={t('managedPharmacyLbl')}>
        <select value={selectedId || ''} onChange={(e) => onSelect(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{t('choose')}</option>
          {options.map((p) => <option key={p.id} value={p.id}>{p.name} {myPharmacy && Number(myPharmacy.pharmacyId) === Number(p.id) ? t('yourPharmacySuffix') : ''}</option>)}
        </select>
      </Field>
      {isAdmin && selectedId && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
          <span className="muted small">{t('adminVerificationLbl')}</span>
          <button className="btn ghost small" onClick={() => verify('VERIFIED')}>{t('validateBtn')}</button>
          <button className="btn ghost small" onClick={() => verify('REJECTED')}>{t('rejectBtn')}</button>
          <button className="btn ghost small" onClick={() => verify('SUSPENDED')}>{t('suspendBtn')}</button>
          <button className="btn ghost small" onClick={() => verify('PENDING')}>{t('statusPending')}</button>
        </div>
      )}
    </div>
  );
}

function PharmacyManage({ pharmacyId, onChanged }) {
  const { t } = useLang();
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
  if (!data?.detail?.pharmacy) return <EmptyState title={t('pharmacyAccessDeniedTitle')} />;

  const p = data.detail.pharmacy;
  const stats = data.stats;

  return (
    <>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <h2 style={{ margin: 0 }}><Link to={`/pharmacies/${p.id}`}>{p.name}</Link> <VerifiedBadge status={p.verificationStatus} /></h2>
        <Link className="btn ghost small" to={`/pharmacies/${p.id}`}>{t('publicPageBtn')}</Link>
      </div>
      <div className="tabs mt">
        {[['fiche', t('tabListing')], ['photos', t('tabPhotos')], ['stats', t('tabStats')], ['prix', t('tabPrices')], ['membres', t('tabMembers')], ['signalements', t('tabReports')]].map(([k, label]) => (
          <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>

      {tab === 'fiche' && <EditPharmacy pharmacy={p} city={data.detail.city} region={data.detail.region} neighborhood={data.detail.neighborhood} onSaved={onChanged} />}
      {tab === 'stats' && (
        stats ? (
          <div className="card">
            <div className="stat-grid">
              <div className="kpi"><div className="n">{formatNumber(stats.activePrices)}</div><div className="l">{t('statActivePrices')}</div></div>
              <div className="kpi"><div className="n">{formatNumber(stats.confirmations)}</div><div className="l">{t('statConfirmationsReceived')}</div></div>
              <div className="kpi"><div className="n">{stats.avgTrust}</div><div className="l">{t('statAvgTrust')}</div></div>
              <div className="kpi"><div className="n">{formatNumber(stats.totalReports)}</div><div className="l">{t('statTotalReports')}</div></div>
            </div>
            <p className="help mt">{t('statsNoEffectHelp')}</p>
          </div>
        ) : <EmptyState title={t('statsUnavailableTitle')}>{t('statsUnavailableText')}</EmptyState>
      )}
      {tab === 'prix' && (
        <div className="grid">
          {(data.detail.prices || []).length === 0 ? <EmptyState>{t('noAssociatedPrice')}</EmptyState> : (data.detail.prices || []).map((r) => <PriceCard key={r.id} report={r} compact />)}
          <Link className="btn primary" to={`/publier?pharmacyId=${p.id}`}>{t('sharePriceForPharmacyBtn')}</Link>
        </div>
      )}
      {tab === 'photos' && <PharmacyPhotos pharmacyId={p.id} onChanged={onChanged} />}
      {tab === 'membres' && <Members pharmacyId={p.id} members={data.members} onChanged={onChanged} />}
      {tab === 'signalements' && <PharmacyReports pharmacyId={p.id} />}
    </>
  );
}

function EditPharmacy({ pharmacy, city, region, neighborhood, onSaved }) {
  const { t } = useLang();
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
    if (!navigator.geolocation) { showToast(t('geoUnavailableToast')); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        set('latitude', pos.coords.latitude.toFixed(6));
        set('longitude', pos.coords.longitude.toFixed(6));
        showToast(t('positionRetrievedSaveToast'), 'success');
      },
      () => showToast(t('geoRefusedManualToast'))
    );
  }

  async function submit(e) {
    e.preventDefault(); setError('');
    try {
      await api.put(`/pharmacies/${pharmacy.id}`, { ...form, latitude: form.latitude === '' ? null : Number(form.latitude), longitude: form.longitude === '' ? null : Number(form.longitude), cityId, neighborhoodId, regionId });
      showToast(t('listingUpdatedToast'), 'success');
      onSaved?.();
    } catch (err) { setError(err.message); }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>{t('officialInfoTitle')}</h3>
      <Field label={t('nameFieldLbl')}><input value={form.name} onChange={(e) => set('name', e.target.value)} /></Field>
      <GeoFields regionId={regionId} cityId={cityId} neighborhoodId={neighborhoodId} onChange={(v) => { if (v.regionId !== undefined) setRegionId(v.regionId); if (v.cityId !== undefined) setCityId(v.cityId); if (v.neighborhoodId !== undefined) setNeighborhoodId(v.neighborhoodId); }} />
      <Field label={t('addressLbl')}><input value={form.address} onChange={(e) => set('address', e.target.value)} /></Field>
      <div className="field-row">
        <Field label={t('phoneLbl')}><input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label={t('emailLbl')}><input value={form.email} onChange={(e) => set('email', e.target.value)} /></Field>
      </div>
      <div className="field-row">
        <Field label={t('latitudeOptionalLbl')} help={t('latitudeHelp')}><input value={form.latitude} onChange={(e) => set('latitude', e.target.value)} inputMode="decimal" /></Field>
        <Field label={t('longitudeOptionalLbl')}><input value={form.longitude} onChange={(e) => set('longitude', e.target.value)} inputMode="decimal" /></Field>
      </div>
      <button type="button" className="btn outline small" onClick={fillMyPosition}>{t('useMyPositionBtn')}</button>
      <Field label={t('openingHoursLbl')}><input value={form.openingHours} onChange={(e) => set('openingHours', e.target.value)} placeholder={t('openingHoursPlaceholder')} /></Field>
      <Field label={t('holidaysHoursLbl')} help={t('holidaysHoursHelp')}><textarea rows={2} value={form.openingHoursSpecial} onChange={(e) => set('openingHoursSpecial', e.target.value)} placeholder={t('holidaysHoursPlaceholder')} /></Field>
      <Field label={t('descriptionLbl')}><textarea value={form.description} onChange={(e) => set('description', e.target.value)} /></Field>
      {error && <div className="error-text">{error}</div>}
      <button className="btn primary mt">{t('saveListingBtn')}</button>
    </form>
  );
}


function PharmacyPhotos({ pharmacyId, onChanged }) {
  const { t } = useLang();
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
      showToast(t('photoAddedToast'), 'success');
      setExternalUrl(''); setCaption(''); setFile(null);
      setTick((t) => t + 1);
      onChanged?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function remove(photoId) {
    try {
      await api.del(`/pharmacies/${pharmacyId}/photos/${photoId}`);
      showToast(t('photoRemovedToast'));
      setTick((t) => t + 1);
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div>
      <div className="card mb">
        <h3>{t('floorPhotosTitle')}</h3>
        {loading ? <Loading /> : photos.length === 0 ? (
          <p className="muted">{t('noPhotoYetText')}</p>
        ) : (
          <div className="pharmacy-gallery">
            {photos.map((ph) => (
              <figure key={ph.id}>
                <img src={ph.url} alt={ph.caption || t('pharmacyPhotoAlt')} loading="lazy" />
                <figcaption>{ph.type === 'FRONT' ? t('photoFrontLbl') : ph.type === 'INTERIOR' ? t('photoInteriorLbl') : t('photoGenericLbl')}{ph.caption ? ` — ${ph.caption}` : ''}{ph.source === 'url' ? ' · web (Google Maps)' : ''}</figcaption>
                <button type="button" className="btn ghost small mt" onClick={() => remove(ph.id)}>{t('removeBtn')}</button>
              </figure>
            ))}
          </div>
        )}
      </div>
      <form className="card" onSubmit={add}>
        <h3>{t('addPhotoTitle')}</h3>
        <p className="help">{t('addPhotoHelp1')} <strong>{t('addPhotoHelpBold1')}</strong> {t('addPhotoHelp2')} <strong>{t('addPhotoHelpBold2')}</strong> {t('addPhotoHelp3')}</p>
        <div className="field-row">
          <Field label={t('photoTypeLbl')}>
            <select value={type} onChange={(e) => setType(e.target.value)}>
              <option value="FRONT">{t('photoFrontLbl')}</option>
              <option value="INTERIOR">{t('photoInteriorOpt')}</option>
              <option value="OTHER">{t('photoOtherOpt')}</option>
            </select>
          </Field>
          <Field label={t('captionOptionalLbl')}><input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} placeholder={t('captionPlaceholder')} /></Field>
        </div>
        <Field label={t('photoFileLbl')}><input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field>
        <Field label={t('photoUrlLbl')}><input value={externalUrl} onChange={(e) => setExternalUrl(e.target.value)} placeholder="https://…" /></Field>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary small mt" disabled={busy || (!file && !externalUrl.trim())}>
          {busy ? t('sendingWord') : t('addPhotoBtn')}
        </button>
      </form>
    </div>
  );
}

function Members({ pharmacyId, members, onChanged }) {
  const { t } = useLang();
  const { showToast } = useToast();
  const [username, setUsername] = useState('');
  const [role, setRole] = useState('STAFF');

  async function add() {
    try {
      await api.post(`/pharmacies/${pharmacyId}/members`, { username: username.trim(), role });
      showToast(t('memberAddedToast'), 'success');
      setUsername('');
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
  }

  return (
    <div className="card">
      <h3>{t('membersTitle')}</h3>
      {members.map((m) => (
        <div key={m.id} className="notif-item">
          <span style={{ flex: 1 }}><Link to={`/utilisateurs/${m.userId}`}>{m.username}</Link> <span className="badge">{m.role}</span> <span className="badge">{m.status}</span></span>
          <button className="btn ghost small" onClick={async () => { try { await api.del(`/pharmacies/${pharmacyId}/members/${m.id}`); onChanged?.(); } catch (e) { showToast(e.message, 'error'); } }}>{t('removeBtn')}</button>
        </div>
      ))}
      <div className="divider" />
      <div className="field-row">
        <Field label={t('usernameLbl')}><input value={username} onChange={(e) => setUsername(e.target.value)} placeholder={t('usernamePharmacyPlaceholder')} /></Field>
        <Field label={t('thRole')}>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="OWNER">OWNER</option><option value="MANAGER">MANAGER</option><option value="STAFF">STAFF</option>
          </select>
        </Field>
      </div>
      <button className="btn outline small mt" onClick={add}>{t('addMemberBtn')}</button>
    </div>
  );
}

function PharmacyReports({ pharmacyId }) {
  const { t } = useLang();
  const { data, loading } = useAsync(() => api.get(`/moderation/dashboard`).catch(() => null), []);
  // Les signalements sont traités dans l'espace modération ; ici on renvoie vers la file filtrée.
  return (
    <div className="card">
      <h3>{t('reportsAboutPharmacyTitle')}</h3>
      <p className="muted">{t('reportsAboutPharmacyText')}</p>
      <Link className="btn outline small" to="/moderation">{t('openModerationBtn')}</Link>
      <p className="help mt">{t('pharmacyWord')} #{pharmacyId}</p>
    </div>
  );
}

function CreatePharmacy({ onCreated }) {
  const { t } = useLang();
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
    if (!navigator.geolocation) { showToast(t('geoUnavailableToast')); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        showToast(t('positionRetrievedFormToast'), 'success');
      },
      () => showToast(t('geoRefusedManualToast'))
    );
  }

  async function submit(e) {
    e.preventDefault(); setError('');
    try {
      const r = await api.post('/pharmacies', { name: name.trim(), address: address.trim() || null, cityId, neighborhoodId, phone: phone.trim() || null, openingHours: openingHours.trim() || null, latitude: latitude === '' ? null : Number(latitude), longitude: longitude === '' ? null : Number(longitude) });
      showToast(t('createListingCreatedToast'), 'success');
      onCreated?.(r.id);
    } catch (err) { setError(err.message); }
  }

  return (
    <form className="card mt" onSubmit={submit} id="create-pharmacy-form">
      <h3>{t('createPharmacyListingBtn')}</h3>
      <p className="help">{t('createListingHelp')}</p>
      <Field label={t('pharmacyNameLbl')} required><input value={name} onChange={(e) => setName(e.target.value)} required /></Field>
      <GeoFields regionId={regionId} cityId={cityId} neighborhoodId={neighborhoodId} onChange={(v) => { if (v.regionId !== undefined) setRegionId(v.regionId); if (v.cityId !== undefined) setCityId(v.cityId); if (v.neighborhoodId !== undefined) setNeighborhoodId(v.neighborhoodId); }} />
      <Field label={t('addressLbl')}><input value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
      <div className="field-row">
        <Field label={t('phoneLbl')}><input value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        <Field label={t('hoursShortLbl')}><input value={openingHours} onChange={(e) => setOpeningHours(e.target.value)} /></Field>
      </div>
      <div className="field-row">
        <Field label={t('latitudeOptionalLbl')} help={t('latitudeHelpCreate')}><input value={latitude} onChange={(e) => setLatitude(e.target.value)} inputMode="decimal" /></Field>
        <Field label={t('longitudeOptionalLbl')}><input value={longitude} onChange={(e) => setLongitude(e.target.value)} inputMode="decimal" /></Field>
      </div>
      <button type="button" className="btn outline small" onClick={fillMyPosition}>{t('useMyPositionBtn')}</button>
      {error && <div className="error-text">{error}</div>}
      <button className="btn primary mt">{t('createListingBtn')}</button>
      <span className="help" style={{ marginLeft: 8 }}>{t('indicativePricesOnly')}</span>
      <span className="hidden">{formatPrice(0)}</span>
    </form>
  );
}
