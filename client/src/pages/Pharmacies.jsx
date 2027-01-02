// Annuaire des pharmacies (filtrable par ville / recherche / vérifiées)
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatNumber } from '../api.js';
import { useToast } from '../AuthContext.jsx';
import { Loading, EmptyState, Pagination, VerifiedBadge, DemoBadge } from '../components/ui.jsx';
import { GeoFields } from '../components/fields.jsx';
import PharmacyMap from '../components/PharmacyMap.jsx';
import { useLang } from '../i18n.jsx';

export default function Pharmacies() {
  const { t, lang } = useLang();
  const [q, setQ] = useState('');
  const [regionId, setRegionId] = useState(null);
  const [cityId, setCityId] = useState(null);
  const [neighborhoodId, setNeighborhoodId] = useState(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [cities, setCities] = useState([]);
  const [regions, setRegions] = useState([]);
  const [neighborhoodsMap, setNeighborhoodsMap] = useState({});
  const { showToast } = useToast();
  // Mode « Autour de moi » : position utilisée uniquement pour trier/filtrer, jamais enregistrée
  const [coords, setCoords] = useState(null);
  const [radiusKm, setRadiusKm] = useState(0); // 0 = tous les rayons
  const [locating, setLocating] = useState(false);
  const [view, setView] = useState('liste'); // 'liste' | 'carte'
  const navigate = useNavigate();

  function locate() {
    if (!navigator.geolocation) { showToast(t('geoUnavailableToast')); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setPage(1);
        showToast(t('sortedByDistanceToast'), 'success');
      },
      () => { setLocating(false); showToast(t('geoRefusedFiltersToast')); },
      { timeout: 10000, maximumAge: 300000 }
    );
  }

  function clearGeo() {
    setCoords(null);
    setRadiusKm(0);
    setPage(1);
  }

  const formatKm = (v) => `${Number(v).toFixed(1).replace('.', lang === 'en' ? '.' : ',')} km`;

  // Lien itinéraire Google Maps (gratuit, sans clé API) ; origine = position si autorisée
  const directionsUrl = (p) => {
    const dest =
      p.latitude != null && p.longitude != null
        ? `${p.latitude},${p.longitude}`
        : encodeURIComponent([p.address, p.name, cityName(p.cityId)].filter(Boolean).join(' '));
    const origin = coords ? `&origin=${coords.lat},${coords.lng}` : '';
    return `https://www.google.com/maps/dir/?api=1&destination=${dest}${origin}`;
  };

  useEffect(() => {
    api.get('/geography/regions').then((d) => {
      setRegions(d.regions);
      const allCities = d.regions.flatMap((r) => (r.cities || []).map((c) => ({ ...c, regionName: r.name })));
      setCities(allCities);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (q.trim()) params.set('q', q.trim());
    if (cityId) params.set('cityId', String(cityId));
    if (regionId) params.set('regionId', String(regionId));
    if (verifiedOnly) params.set('verified', '1');
    if (coords) {
      params.set('lat', String(coords.lat));
      params.set('lng', String(coords.lng));
      if (radiusKm > 0) params.set('maxKm', String(radiusKm));
    }
    api.get(`/pharmacies?${params}`).then(setData).catch(() => setData({ pharmacies: [], total: 0 })).finally(() => setLoading(false));
  }, [q, page, cityId, regionId, verifiedOnly, coords, radiusKm]);

  // Noms de quartiers pour affichage structuré
  useEffect(() => {
    if (!cityId) return;
    api.get(`/geography/neighborhoods?cityId=${cityId}`).then((d) => {
      setNeighborhoodsMap((m) => ({ ...m, [cityId]: d.neighborhoods }));
    }).catch(() => {});
  }, [cityId]);

  const cityName = (id) => cities.find((c) => c.id === id)?.name || '';
  const regionName = (id) => regions.find((r) => r.id === id)?.name || '';
  const hoodName = (p) => {
    const list = neighborhoodsMap[p.cityId] || [];
    return list.find((n) => n.id === p.neighborhoodId)?.name || '';
  };

  // Vue carte : pharmacies enrichies (ville/quartier/région) + celles géolocalisées
  const enriched = (data?.pharmacies || []).map((p) => ({
    ...p,
    _ville: cityName(p.cityId),
    _quartier: hoodName(p),
    _region: regionName(p.regionId)
  }));
  const localisees = enriched.filter((p) => p.latitude != null && p.longitude != null);
  const sansPosition = enriched.length - localisees.length;

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">{t('home')}</Link> › {t('pharmaciesTitle')}</div>
        <h1>{t('pharmaciesTitle')}</h1>
        <p className="muted">{t('pharmaciesSubtitle')}</p>
        <div className="view-toggle mt">
          <button type="button" className={`btn small ${view === 'liste' ? 'primary' : 'outline'}`} onClick={() => setView('liste')}>{t('listView')}</button>
          <button type="button" className={`btn small ${view === 'carte' ? 'primary' : 'outline'}`} onClick={() => setView('carte')}>{t('mapView')}</button>
        </div>
      </div>

      <div className="card mb">
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder={t('pharmaSearchPlaceholder')} aria-label={t('searchPharmacyAria')} style={{ marginBottom: 8 }} />
        <GeoFields regionId={regionId} cityId={cityId} neighborhoodId={neighborhoodId} onChange={(v) => { if (v.regionId !== undefined) setRegionId(v.regionId); if (v.cityId !== undefined) setCityId(v.cityId); if (v.neighborhoodId !== undefined) setNeighborhoodId(v.neighborhoodId); setPage(1); }} />
        <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={verifiedOnly} onChange={(e) => { setVerifiedOnly(e.target.checked); setPage(1); }} /> {t('verifiedOnly')}
        </label>
        <div className="meta mt" style={{ alignItems: 'center' }}>
          {!coords ? (
            <button type="button" className="btn primary small" onClick={locate} disabled={locating}>
              {locating ? t('locatingWord') : t('aroundMeBtn')}
            </button>
          ) : (
            <>
              <span className="badge">{t('positionOnSorting')}</span>
              <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                {t('radiusLbl')}
                <select value={radiusKm} onChange={(e) => { setRadiusKm(Number(e.target.value)); setPage(1); }} style={{ width: 'auto' }}>
                  <option value={0}>{t('allTypesOpt')}</option>
                  <option value={2}>2 km</option>
                  <option value={5}>5 km</option>
                  <option value={10}>10 km</option>
                  <option value={25}>25 km</option>
                </select>
              </label>
              <button type="button" className="btn ghost small" onClick={clearGeo}>{t('disableBtn')}</button>
            </>
          )}
        </div>
        <p className="help">{t('geoHelpPharmacies')}</p>
      </div>

      {loading ? <Loading /> : view === 'carte' ? (
        <>
          <p className="muted">
            {formatNumber(localisees.length)} {t('pharmaciesOnMapCount')}
            {sansPosition > 0 && <> — {formatNumber(sansPosition)} {t('withoutGpsSuffix')} ({lang === 'en' ? 'not displayed' : sansPosition > 1 ? 'non affichées' : 'non affichée'})</>}
            {coords && <> · {t('sortedByDistanceSuffix')}</>}
          </p>
          {localisees.length === 0 ? (
            <EmptyState title={t('noPharmacyOnMapTitle')}>{t('noPharmacyOnMapText')}</EmptyState>
          ) : (
            <PharmacyMap pharmacies={enriched} userCoords={coords} height="72vh" onOpenPharmacy={(id) => navigate(`/pharmacies/${id}`)} />
          )}
          <p className="help mt">{t('markerHelp')}</p>
        </>
      ) : (
        <>
          <p className="muted">{formatNumber(data?.total || 0)} {lang === 'en' ? 'pharmacy(ies)' : 'pharmacie(s)'}</p>
          {(data?.pharmacies || []).length === 0 ? <EmptyState title={t('noPharmacyFoundTitle')}>{t('noPharmacyFoundText')}</EmptyState> : (
            (data?.pharmacies || []).map((p) => (
              <Link key={p.id} to={`/pharmacies/${p.id}`} className="card" style={{ display: 'block', color: 'inherit' }}>
                <strong>🏪 {p.name}</strong> {p.isDemo === 1 && <DemoBadge />} <VerifiedBadge status={p.verificationStatus} />
                <div className="meta mt">
                  <span className="m">📍 {hoodName(p) ? `${hoodName(p)} · ` : ''}{cityName(p.cityId)}{regionName(p.regionId) ? ` · ${regionName(p.regionId)}` : ''}</span>
                  {p.distanceKm != null && <span className="m">🧭 {t('aboutKm')} {formatKm(p.distanceKm)}</span>}
                  {p.address && <span className="m">{p.address}</span>}
                  {p.openingHours && <span className="m">🕐 {p.openingHours}</span>}
                  <span className="m">{formatNumber(p.stats?.n || 0)} {t('reportsWord')}</span>
                </div>
                <div className="mt">
                  <span
                    className="btn outline small"
                    role="button"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      window.open(directionsUrl(p), '_blank', 'noopener,noreferrer');
                    }}
                  >
                    {t('directionsBtn')}
                  </span>
                </div>
              </Link>
            ))
          )}
          <Pagination page={data?.page || page} limit={data?.limit || 20} total={data?.total || 0} onPage={setPage} />
        </>
      )}
    </div>
  );
}
