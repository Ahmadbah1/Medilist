// Page pharmacie : fiche officielle, prix associés, distance si autorisée, signalement
import { useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { api, formatPrice, formatNumber } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, VerifiedBadge, DemoBadge } from '../components/ui.jsx';
import PriceCard from '../components/PriceCard.jsx';
import ReportModal from '../components/ReportModal.jsx';
import { medicineTitle } from '../components/fields.jsx';
import PharmacyMap from '../components/PharmacyMap.jsx';
import ShareButtons from '../components/share.jsx';
import { useLang } from '../i18n.jsx';

function ClaimWidget({ pharmacyId }) {
  const { t, lang } = useLang();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [tick, setTick] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { data, loading } = useAsync(
    () => (user ? api.get(`/pharmacies/${pharmacyId}/my-claim`) : Promise.resolve(null)),
    [pharmacyId, user, tick]
  );

  async function submitClaim(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/pharmacies/${pharmacyId}/claims`, { message: message.trim() || undefined });
      setMessage('');
      setTick((t) => t + 1);
      showToast(t('claimSentToast'), 'success');
    } catch (err) {
      showToast(err.message || t('sendImpossible'), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function cancelClaim() {
    try {
      await api.del(`/pharmacies/${pharmacyId}/my-claim`);
      setTick((t) => t + 1);
      showToast(t('claimWithdrawnToast'), 'info');
    } catch (err) {
      showToast(err.message || 'Action impossible.', 'error');
    }
  }

  if (!user) {
    return (
      <div className="card">
        <p><strong>{t('claimIntroTitle')}</strong></p>
        <p className="muted mt">{t('claimLoginText')}</p>
        <div className="mt"><Link className="btn outline small" to="/connexion">{t('signInToClaim')}</Link></div>
      </div>
    );
  }
  if (loading) return <Loading />;
  const { canManage, claim } = data || {};
  if (canManage) {
    return (
      <div className="card">
        <p><strong>{t('youManagePharmacy')}</strong></p>
        <p className="muted mt">{t('managePharmacyText')}</p>
        <div className="mt"><Link className="btn primary small" to="/espace-pharmacie">{t('openPharmacySpace')}</Link></div>
      </div>
    );
  }
  if (claim?.status === 'PENDING') {
    return (
      <div className="card">
        <p><strong>{t('claimPendingTitle')}</strong></p>
        <p className="muted mt">{t('claimPendingText1')} {new Date(claim.createdAt.replace(' ', 'T')).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR')}{t('claimPendingText2')}</p>
        <div className="mt"><button type="button" className="btn ghost small" onClick={cancelClaim}>{t('withdrawClaimBtn')}</button></div>
      </div>
    );
  }
  return (
    <div className="card">
      <p><strong>{t('claimIntroTitle')}</strong></p>
      <p className="muted mt">{t('claimText')}</p>
      {claim?.status === 'REJECTED' && (
        <p className="error-text">{t('claimRejectedPrefix')}{claim.reviewNote ? ` : ${claim.reviewNote}` : ''}. {lang === 'en' ? 'You may submit a new one with more information.' : 'Vous pouvez en présenter une nouvelle avec davantage d’informations.'}</p>
      )}
      <form onSubmit={submitClaim}>
        <label htmlFor="claim-message">{t('presentYourselfLbl')}</label>
        <textarea
          id="claim-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={t('claimPlaceholder')}
        />
        <div className="mt">
          <button type="submit" className="btn primary small" disabled={busy}>{busy ? t('sendingWord') : t('sendClaimBtn')}</button>
        </div>
      </form>
    </div>
  );
}

export default function PharmacyDetail() {
  const { t, lang } = useLang();
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, pharmacy: myPharmacy } = useAuth();
  const { showToast } = useToast();
  const [coords, setCoords] = useState(null);
  const [showReport, setShowReport] = useState(false);
  const [tick, setTick] = useState(0);

  const { data, loading } = useAsync(() => {
    const qs = coords ? `?lat=${coords.lat}&lng=${coords.lng}` : '';
    return api.get(`/pharmacies/${id}${qs}`);
  }, [id, coords, tick]);

  function locate() {
    if (!navigator.geolocation) { showToast(t('geoUnavailableToast')); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }); showToast(t('geoUsedToast')); },
      () => showToast(t('geoRefusedToast'))
    );
  }

  if (loading && !data) return <div className="container"><Loading /></div>;
  if (!data?.pharmacy) return <div className="container"><EmptyState title={t('pharmacyNotFound')} /></div>;

  const p = data.pharmacy;
  const isMine = myPharmacy && Number(myPharmacy.pharmacyId) === Number(id);
  const prices = data.prices || [];
  // Lien itinéraire Google Maps (gratuit, sans clé API) ; origine = position si autorisée
  const dest =
    p.latitude != null && p.longitude != null
      ? `${p.latitude},${p.longitude}`
      : encodeURIComponent([p.address, p.name, data.city?.name].filter(Boolean).join(' '));
  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${dest}${coords ? `&origin=${coords.lat},${coords.lng}` : ''}`;
  // Regroupement des prix par médicament pour un aperçu
  const byMed = new Map();
  for (const r of prices) {
    if (!byMed.has(r.medicineId)) byMed.set(r.medicineId, r);
  }

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/pharmacies">{t('pharmaciesTitle')}</Link> › {p.name}</div>
        <h1>🏪 {p.name}</h1>
        <div className="meta">
          <VerifiedBadge status={p.verificationStatus} />
          {p.isDemo === 1 && <DemoBadge />}
        </div>
        <p className="muted mt">{t('verifiedNoFreshness')}</p>
      </div>

      <div className="card">
        <div className="meta" style={{ fontSize: '.92rem' }}>
          <span className="m">📍 {data.neighborhood ? `${data.neighborhood.name} · ` : ''}{data.city?.name || ''}{data.region ? ` · ${data.region.name}` : ''}</span>
          {data.distance != null && <span className="m">{t('aboutKm')} {Number(data.distance).toFixed(1).replace('.', lang === 'en' ? '.' : ',')} km</span>}
          {p.address && <span className="m">{t('addressLbl')} : {p.address}</span>}
          {p.phone && <span className="m">{t('phoneLbl')} : {p.phone}</span>}
          {p.openingHours && <span className="m">{t('hoursLbl')} : {p.openingHours}</span>}
        </div>
        {p.openingHoursSpecial && (
          <p className="mt" style={{ marginBottom: 0 }}><strong>{t('holidaysSpecialLbl')}</strong> {p.openingHoursSpecial}</p>
        )}
        {p.description && <p className="mt">{p.description}</p>}
        <div className="meta mt">
          <span className="m">{formatNumber(data.stats?.n || 0)} {t('activeReportsCountSuffix')}</span>
          <span className="m">{formatNumber(prices.length)} {t('displayedPricesSuffix')}</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button className="btn outline small" onClick={locate}>{t('distanceFromMeBtn')}</button>
          <a className="btn outline small" href={directionsUrl} target="_blank" rel="noreferrer">{t('directionsBtn')}</a>
          <Link className="btn primary small" to={`/publier?pharmacyId=${id}`}>{t('sharePriceHereBtn')}</Link>
          {isMine && <Link className="btn ghost small" to="/espace-pharmacie">{t('manageListingBtn')}</Link>}
          <button className="btn ghost small" onClick={() => setShowReport(true)}>{t('reportBtn')}</button>
          <button className="btn ghost small" onClick={() => navigate('/pharmacies')}>{t('backToDirectoryBtn')}</button>
        </div>
        <div className="mt"><ShareButtons text={`🏪 ${p.name}${data.city?.name ? ` — ${data.city.name}` : ''} | MediList`} /></div>
      </div>

      {(data.photos || []).length > 0 && (
        <section className="section">
          <h2>{t('pharmacyPhotosTitle')}</h2>
          <div className="pharmacy-gallery">
            {(data.photos || []).map((ph) => (
              <figure key={ph.id}>
                <a href={ph.url} target="_blank" rel="noreferrer">
                  <img src={ph.url} alt={ph.caption || t('pharmacyPhotoAlt')} loading="lazy" />
                </a>
                <figcaption>
                  {ph.type === 'FRONT' ? t('photoFrontLbl') : ph.type === 'INTERIOR' ? t('photoInteriorLbl') : t('photoGenericLbl')}
                  {ph.caption ? ` — ${ph.caption}` : ''}
                  {ph.source === 'url' ? ` · ${t('webSourceLbl')}` : ''}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <h2>{t('locationSectionTitle')}</h2>
        {p.latitude != null && p.longitude != null ? (
          <>
            <PharmacyMap
              pharmacies={[{ ...p, distanceKm: data.distance ?? undefined, _ville: data.city?.name || '', _quartier: data.neighborhood?.name || '', _region: data.region?.name || '', stats: data.stats }]}
              userCoords={coords}
              height="340px"
              onOpenPharmacy={(pid) => navigate(`/pharmacies/${pid}`)}
            />
            <p className="help mt">{t('mapPositionHelp')}</p>
          </>
        ) : (
          <EmptyState title={t('gpsNotSetTitle')}>{t('gpsNotSetText')}</EmptyState>
        )}
      </section>

      <section className="section">
        <h2>{t('qrSectionTitle')}</h2>
        <div className="card qr-card">
          <img src={`/api/pharmacies/${id}/qr.png`} alt={`${t('qrAltPrefix')} ${p.name}`} width="150" height="150" />
          <div>
            <p><strong>{t('qrPrintBold')}</strong> {t('qrText')}</p>
            <a className="btn outline small" href={`/api/pharmacies/${id}/qr.png`} download={`pharmacie-${id}-qr.png`}>{t('qrDownloadBtn')}</a>
          </div>
        </div>
      </section>

      <section className="section">
        <h2>{t('managePharmacySectionTitle')}</h2>
        <ClaimWidget pharmacyId={id} />
      </section>

      <section className="section">
        <h2>{t('pricesOfPharmacyTitle')}</h2>
        <p className="help">{t('pricesOfPharmacyHelp')}</p>
        {prices.length === 0 ? (
          <EmptyState title={t('noPublishedPriceTitle')}>{t('noPublishedPriceText')}</EmptyState>
        ) : (
          <div className="grid">
            {prices.map((r) => (
              <div key={r.id}>
                <div className="help" style={{ marginBottom: 4 }}>
                  💊 <Link to={`/medicaments/${r.medicineId}`}>{r.medicineName || medicineTitle({ commercialName: t('medicineLbl'), dosage: r.dosage })}</Link>
                </div>
                <PriceCard report={r} onChanged={() => setTick((t) => t + 1)} />
              </div>
            ))}
          </div>
        )}
      </section>

      {showReport && <ReportModal targetType="PHARMACY" targetId={p.id} onClose={() => setShowReport(false)} />}
    </div>
  );
}
