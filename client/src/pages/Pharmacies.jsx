// Annuaire des pharmacies (filtrable par ville / recherche / vérifiées)
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatNumber } from '../api.js';
import { Loading, EmptyState, Pagination, VerifiedBadge, DemoBadge } from '../components/ui.jsx';
import { GeoFields } from '../components/fields.jsx';

export default function Pharmacies() {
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
    api.get(`/pharmacies?${params}`).then(setData).catch(() => setData({ pharmacies: [], total: 0 })).finally(() => setLoading(false));
  }, [q, page, cityId, regionId, verifiedOnly]);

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

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">Accueil</Link> › Pharmacies</div>
        <h1>Pharmacies au Cameroun 🇨🇲</h1>
        <p className="muted">Annuaire communautaire : Région → Ville → Quartier → Pharmacie. La vérification d'une pharmacie est indépendante du Trust Score de ses prix. Aucun classement payant.</p>
      </div>

      <div className="card mb">
        <input type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Nom de la pharmacie ou adresse…" aria-label="Rechercher une pharmacie" style={{ marginBottom: 8 }} />
        <GeoFields regionId={regionId} cityId={cityId} neighborhoodId={neighborhoodId} onChange={(v) => { if (v.regionId !== undefined) setRegionId(v.regionId); if (v.cityId !== undefined) setCityId(v.cityId); if (v.neighborhoodId !== undefined) setNeighborhoodId(v.neighborhoodId); setPage(1); }} />
        <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" style={{ width: 'auto' }} checked={verifiedOnly} onChange={(e) => { setVerifiedOnly(e.target.checked); setPage(1); }} /> Pharmacies vérifiées uniquement
        </label>
        <p className="help">Géolocalisation facultative : sans position autorisée, nous affichons « Ville · Quartier ».</p>
      </div>

      {loading ? <Loading /> : (
        <>
          <p className="muted">{formatNumber(data?.total || 0)} pharmacie(s)</p>
          {(data?.pharmacies || []).length === 0 ? <EmptyState title="Aucune pharmacie trouvée">Élargissez les filtres ou proposez une nouvelle pharmacie depuis « Partager un prix ».</EmptyState> : (
            (data?.pharmacies || []).map((p) => (
              <Link key={p.id} to={`/pharmacies/${p.id}`} className="card" style={{ display: 'block', color: 'inherit' }}>
                <strong>🏪 {p.name}</strong> {p.isDemo === 1 && <DemoBadge />} <VerifiedBadge status={p.verificationStatus} />
                <div className="meta mt">
                  <span className="m">📍 {hoodName(p) ? `${hoodName(p)} · ` : ''}{cityName(p.cityId)}{regionName(p.regionId) ? ` · ${regionName(p.regionId)}` : ''}</span>
                  {p.address && <span className="m">{p.address}</span>}
                  {p.openingHours && <span className="m">🕐 {p.openingHours}</span>}
                  <span className="m">{formatNumber(p.stats?.n || 0)} relevés</span>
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
