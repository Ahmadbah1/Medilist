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

function ClaimWidget({ pharmacyId }) {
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
      showToast('Revendication envoyée. Un administrateur va l’examiner.', 'success');
    } catch (err) {
      showToast(err.message || 'Envoi impossible.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function cancelClaim() {
    try {
      await api.del(`/pharmacies/${pharmacyId}/my-claim`);
      setTick((t) => t + 1);
      showToast('Revendication retirée.', 'info');
    } catch (err) {
      showToast(err.message || 'Action impossible.', 'error');
    }
  }

  if (!user) {
    return (
      <div className="card">
        <p><strong>🏪 Vous êtes le responsable de cette pharmacie ?</strong></p>
        <p className="muted mt">Connectez-vous puis revendiquez cette fiche : vous pourrez publier vos prix, vos photos et vos horaires. Un administrateur vérifie chaque demande.</p>
        <div className="mt"><Link className="btn outline small" to="/connexion">Se connecter pour revendiquer</Link></div>
      </div>
    );
  }
  if (loading) return <Loading />;
  const { canManage, claim } = data || {};
  if (canManage) {
    return (
      <div className="card">
        <p><strong>🏪 Vous gérez cette pharmacie.</strong></p>
        <p className="muted mt">Publiez vos prix, vos photos et vos horaires depuis l’espace pharmacie.</p>
        <div className="mt"><Link className="btn primary small" to="/espace-pharmacie">Ouvrir l’espace pharmacie</Link></div>
      </div>
    );
  }
  if (claim?.status === 'PENDING') {
    return (
      <div className="card">
        <p><strong>⏳ Revendication en cours d’examen</strong></p>
        <p className="muted mt">Envoyée le {new Date(claim.createdAt.replace(' ', 'T')).toLocaleDateString('fr-FR')}. Un administrateur vérifie chaque demande — vous serez notifié de la décision.</p>
        <div className="mt"><button type="button" className="btn ghost small" onClick={cancelClaim}>Retirer ma revendication</button></div>
      </div>
    );
  }
  return (
    <div className="card">
      <p><strong>🏪 Vous êtes le responsable de cette pharmacie ?</strong></p>
      <p className="muted mt">Revendiquez cette fiche pour publier vos prix, vos photos et vos horaires. Un administrateur vérifie chaque demande.</p>
      {claim?.status === 'REJECTED' && (
        <p className="error-text">Votre précédente demande a été refusée{claim.reviewNote ? ` : ${claim.reviewNote}` : ''}. Vous pouvez en présenter une nouvelle avec davantage d’informations.</p>
      )}
      <form onSubmit={submitClaim}>
        <label htmlFor="claim-message">Présentez-vous (fonction, justificatif disponible…)</label>
        <textarea
          id="claim-message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Ex. : Je suis le pharmacien titulaire de cette officine ; registre de commerce et pièce d’identité disponibles sur demande."
        />
        <div className="mt">
          <button type="submit" className="btn primary small" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer ma revendication'}</button>
        </div>
      </form>
    </div>
  );
}

export default function PharmacyDetail() {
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
    if (!navigator.geolocation) { showToast('Géolocalisation non disponible sur cet appareil.'); return; }
    navigator.geolocation.getCurrentPosition(
      (pos) => { setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }); showToast('Position utilisée uniquement pour calculer la distance affichée.'); },
      () => showToast('Position refusée : nous affichons la ville et le quartier.')
    );
  }

  if (loading && !data) return <div className="container"><Loading /></div>;
  if (!data?.pharmacy) return <div className="container"><EmptyState title="Pharmacie introuvable" /></div>;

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
        <div className="breadcrumb"><Link to="/pharmacies">Pharmacies</Link> › {p.name}</div>
        <h1>🏪 {p.name}</h1>
        <div className="meta">
          <VerifiedBadge status={p.verificationStatus} />
          {p.isDemo === 1 && <DemoBadge />}
        </div>
        <p className="muted mt">
          Une pharmacie vérifiée ne garantit pas la fraîcheur d'un prix : vérifiez la date et le Trust Score de chaque relevé.
        </p>
      </div>

      <div className="card">
        <div className="meta" style={{ fontSize: '.92rem' }}>
          <span className="m">📍 {data.neighborhood ? `${data.neighborhood.name} · ` : ''}{data.city?.name || ''}{data.region ? ` · ${data.region.name}` : ''}</span>
          {data.distance != null && <span className="m">À environ {Number(data.distance).toFixed(1).replace('.', ',')} km</span>}
          {p.address && <span className="m">Adresse : {p.address}</span>}
          {p.phone && <span className="m">Téléphone : {p.phone}</span>}
          {p.openingHours && <span className="m">🕐 Horaires : {p.openingHours}</span>}
        </div>
        {p.openingHoursSpecial && (
          <p className="mt" style={{ marginBottom: 0 }}>🎉 <strong>Jours fériés & horaires spéciaux :</strong> {p.openingHoursSpecial}</p>
        )}
        {p.description && <p className="mt">{p.description}</p>}
        <div className="meta mt">
          <span className="m">{formatNumber(data.stats?.n || 0)} relevés actifs</span>
          <span className="m">{formatNumber(prices.length)} prix affichés</span>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <button className="btn outline small" onClick={locate}>📍 Distance depuis ma position (facultatif)</button>
          <a className="btn outline small" href={directionsUrl} target="_blank" rel="noreferrer">🧭 Itinéraire</a>
          <Link className="btn primary small" to={`/publier?pharmacyId=${id}`}>+ Partager un prix ici</Link>
          {isMine && <Link className="btn ghost small" to="/espace-pharmacie">Gérer ma fiche</Link>}
          <button className="btn ghost small" onClick={() => setShowReport(true)}>⚠ Signaler</button>
          <button className="btn ghost small" onClick={() => navigate('/pharmacies')}>← Retour à l'annuaire</button>
        </div>
      </div>

      {(data.photos || []).length > 0 && (
        <section className="section">
          <h2>📸 Photos de la pharmacie</h2>
          <div className="pharmacy-gallery">
            {(data.photos || []).map((ph) => (
              <figure key={ph.id}>
                <a href={ph.url} target="_blank" rel="noreferrer">
                  <img src={ph.url} alt={ph.caption || 'Photo de la pharmacie'} loading="lazy" />
                </a>
                <figcaption>
                  {ph.type === 'FRONT' ? '🏪 Devanture' : ph.type === 'INTERIOR' ? '🧴 Intérieur' : '📷 Photo'}
                  {ph.caption ? ` — ${ph.caption}` : ''}
                  {ph.source === 'url' ? ' · source : web (Google Maps)' : ''}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="section">
        <h2>🗺️ Localisation</h2>
        {p.latitude != null && p.longitude != null ? (
          <>
            <PharmacyMap
              pharmacies={[{ ...p, distanceKm: data.distance ?? undefined, _ville: data.city?.name || '', _quartier: data.neighborhood?.name || '', _region: data.region?.name || '', stats: data.stats }]}
              userCoords={coords}
              height="340px"
              onOpenPharmacy={(pid) => navigate(`/pharmacies/${pid}`)}
            />
            <p className="help mt">Position de la pharmacie sur la carte. Utilisez le bouton « Itinéraire » ci-dessus pour vous y rendre — avec les coordonnées GPS, le trajet part de votre position si vous l'avez autorisée.</p>
          </>
        ) : (
          <EmptyState title="Position GPS non renseignée">
            Cette pharmacie n'a pas encore de coordonnées connues : elle n'apparaît donc pas sur la carte. Le bouton « Itinéraire » ci-dessus utilise son adresse.
          </EmptyState>
        )}
      </section>

      <section className="section">
        <h2>📱 QR code de la fiche</h2>
        <div className="card qr-card">
          <img src={`/api/pharmacies/${id}/qr.png`} alt={`QR code vers la fiche ${p.name}`} width="150" height="150" />
          <div>
            <p><strong>À imprimer et afficher en officine.</strong> En scannant ce code, vos clients ouvrent directement la fiche publique de la pharmacie et comparent les prix relevés par la communauté.</p>
            <a className="btn outline small" href={`/api/pharmacies/${id}/qr.png`} download={`pharmacie-${id}-qr.png`}>⬇ Télécharger le QR code (PNG)</a>
          </div>
        </div>
      </section>

      <section className="section">
        <h2>Gestion de la pharmacie</h2>
        <ClaimWidget pharmacyId={id} />
      </section>

      <section className="section">
        <h2>Prix associés à cette pharmacie</h2>
        <p className="help">Classement par défaut : prix croissant pour chaque médicament. Le Trust Score ne modifie pas cet ordre.</p>
        {prices.length === 0 ? (
          <EmptyState title="Aucun prix publié">Aucun relevé actif pour cette pharmacie pour le moment.</EmptyState>
        ) : (
          <div className="grid">
            {prices.map((r) => (
              <div key={r.id}>
                <div className="help" style={{ marginBottom: 4 }}>
                  💊 <Link to={`/medicaments/${r.medicineId}`}>{r.medicineName || medicineTitle({ commercialName: 'Médicament', dosage: r.dosage })}</Link>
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
