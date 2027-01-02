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
