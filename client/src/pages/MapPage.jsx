// Carte plein écran des pharmacies géolocalisées (type Google Maps) :
// liste latérale filtrable + carte synchrone. Cliquer une carte de la liste
// fait voler la carte vers le marqueur et ouvrir sa fiche (itinéraire…).
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatNumber, timeAgo } from '../api.js';
import { useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, VerifiedBadge, DemoBadge } from '../components/ui.jsx';
import PharmacyMap from '../components/PharmacyMap.jsx';

export default function MapPage() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [q, setQ] = useState('');
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [focusId, setFocusId] = useState(null);
  const [neighborhoodsMap, setNeighborhoodsMap] = useState({});

  const { data } = useAsync(async () => {
    const [ph, geo] = await Promise.all([
      api.get('/pharmacies?limit=100'),
      api.get('/geography/regions').catch(() => ({ regions: [] }))
    ]);
    return { pharmacies: ph.pharmacies || [], total: ph.total || 0, regions: geo.regions || [] };
  }, []);

  const pharmacies = data?.pharmacies || [];
  const regions = data?.regions || [];
  const cityById = useMemo(() => {
    const m = new Map();
    for (const r of regions) for (const c of r.cities || []) m.set(c.id, c.name);
    return m;
  }, [regions]);
  const regionName = (id) => regions.find((r) => r.id === id)?.name || '';

  // Quartiers des localités présentes (pour l'étiquette « Quartier · Localité · Région »)
  useEffect(() => {
    const ids = [...new Set(pharmacies.map((p) => p.cityId).filter(Boolean))];
    for (const id of ids) {
      if (neighborhoodsMap[id]) continue;
      api.get(`/geography/neighborhoods?cityId=${id}`)
        .then((d) => setNeighborhoodsMap((m) => ({ ...m, [id]: d.neighborhoods })))
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pharmacies.length]);

  const enriched = useMemo(() => pharmacies.map((p) => {
    let distanceKm = p.distanceKm ?? null;
    if (coords && p.latitude != null && p.longitude != null) {
      const R = 6371, rad = Math.PI / 180;
      const dLat = (p.latitude - coords.lat) * rad, dLng = (p.longitude - coords.lng) * rad;
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(coords.lat * rad) * Math.cos(p.latitude * rad) * Math.sin(dLng / 2) ** 2;
      distanceKm = Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
    }
    return {
      ...p,
      distanceKm,
      _ville: cityById.get(p.cityId) || '',
      _region: regionName(p.regionId),
      _quartier: (neighborhoodsMap[p.cityId] || []).find((n) => n.id === p.neighborhoodId)?.name || ''
    };
  }), [pharmacies, cityById, neighborhoodsMap, coords]); // eslint-disable-line react-hooks/exhaustive-deps

  const localisees = useMemo(() => enriched.filter((p) => p.latitude != null && p.longitude != null), [enriched]);
  const visibles = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return localisees;
    return localisees.filter((p) =>
      `${p.name} ${p.address || ''} ${p._ville} ${p._quartier} ${p._region}`.toLowerCase().includes(needle));
  }, [localisees, q]);

  function locate() {
    if (!navigator.geolocation) return showToast('Géolocalisation non disponible sur cet appareil.', 'error');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => { setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setLocating(false); },
      () => { setLocating(false); showToast('Position refusée : activez la géolocalisation pour vous voir sur la carte.', 'error'); },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">Accueil</Link> › <Link to="/pharmacies">Pharmacies</Link> › Carte</div>
        <h1>🗺 Carte des pharmacies</h1>
        <p className="muted">
          Toutes les pharmacies géolocalisées du Cameroun sur une seule carte. Cliquez un marqueur ou une
          pharmacie de la liste pour ouvrir sa fiche et lancer l’itinéraire.
        </p>
      </div>

      <div className="card mb" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher une pharmacie, une localité, un quartier…"
          aria-label="Rechercher sur la carte"
          style={{ flex: '1 1 260px', width: 'auto' }}
        />
        {!coords ? (
          <button type="button" className="btn primary small" onClick={locate} disabled={locating}>
            {locating ? 'Localisation…' : '📍 Me géolocaliser'}
          </button>
        ) : (
          <>
            <span className="badge">📍 Vous êtes sur la carte</span>
            <button type="button" className="btn ghost small" onClick={() => setCoords(null)}>✕ Masquer ma position</button>
          </>
        )}
        <Link className="btn outline small" to="/pharmacies">📋 Voir la liste</Link>
      </div>

      {!data ? <Loading /> : localisees.length === 0 ? (
        <EmptyState title="Aucune pharmacie géolocalisée pour le moment">
          Les pharmacies sans coordonnées GPS n’apparaissent pas sur la carte. Revenez bientôt, ou
          <Link to="/pharmacies"> parcourez l’annuaire complet</Link>.
        </EmptyState>
      ) : (
        <>
          <p className="muted">
            {formatNumber(visibles.length)} pharmacie(s) affichée(s) sur la carte
            {coords ? ' · triées par proximité' : ''}
            {pharmacies.length - localisees.length > 0 && <> — {formatNumber(pharmacies.length - localisees.length)} sans position GPS</>}
          </p>
          <div className="map-page-layout">
            <div style={{ order: 1 }}>
              <PharmacyMap
                pharmacies={coords
                  ? [...visibles].sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
                  : visibles}
                userCoords={coords}
                height="72vh"
                focusId={focusId}
                onOpenPharmacy={(id) => navigate(`/pharmacies/${id}`)}
              />
            </div>
            <div className="map-page-list" style={{ order: 2 }}>
              {visibles.length === 0 && <EmptyState title="Aucun résultat">Essayez un autre nom ou une autre localité.</EmptyState>}
              {(coords
                ? [...visibles].sort((a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
                : visibles).map((p) => (
                <button
                  type="button"
                  key={p.id}
                  className={`card map-page-item ${String(focusId) === String(p.id) ? 'selected' : ''}`}
                  onClick={() => setFocusId(p.id)}
                >
                  <strong>🏪 {p.name}</strong> {p.isDemo === 1 && <DemoBadge />} <VerifiedBadge status={p.verificationStatus} />
                  <div className="meta mt">
                    <span className="m">📍 {[p._quartier, p._ville, p._region].filter(Boolean).join(' · ') || '—'}</span>
                    {p.distanceKm != null && <span className="m">🧭 {String(p.distanceKm).replace('.', ',')} km</span>}
                    {p.openingHours && <span className="m">🕐 {p.openingHours}</span>}
                    {p.stats?.n > 0 && <span className="m">💰 dès {formatNumber(p.stats.min)} FCFA ({formatNumber(p.stats.n)} relevé(s))</span>}
                  </div>
                  <div className="mt" style={{ display: 'flex', gap: 12 }}>
                    <span className="btn primary small" onClick={(e) => { e.stopPropagation(); setFocusId(p.id); }}>🗺 Voir sur la carte</span>
                    <Link className="btn ghost small" to={`/pharmacies/${p.id}`} onClick={(e) => e.stopPropagation()}>Fiche →</Link>
                  </div>
                </button>
              ))}
            </div>
          </div>
          <p className="help mt">
            💊 verte = pharmacie vérifiée, grise = vérification en cours. Les tuiles cartographiques
            s’adaptent au thème clair/sombre du site (bouton 🌙 en haut). Dernière mise à jour de la carte : {timeAgo(new Date().toISOString())}.
          </p>
        </>
      )}
    </div>
  );
}
