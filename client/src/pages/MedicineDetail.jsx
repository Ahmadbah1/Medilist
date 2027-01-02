// Page médicament : comparaison des prix (prix croissant par défaut), stats, suivi, signaux
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatPrice, formatNumber, timeAgo } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, DemoBadge, TrustBadge } from '../components/ui.jsx';
import PriceCard from '../components/PriceCard.jsx';
import { LineChart } from '../components/charts.jsx';
import { medicineTitle } from '../components/fields.jsx';

export default function MedicineDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { showToast } = useToast();
  const [sort, setSort] = useState('price_asc');
  const [priceType, setPriceType] = useState('ALL');
  const [cityId, setCityId] = useState('');
  const [tick, setTick] = useState(0);

  const { data, loading, reload } = useAsync(
    () => api.get(`/medicines/${id}?sort=${sort}&priceType=${priceType}${cityId ? `&cityId=${cityId}` : ''}`),
    [id, sort, priceType, cityId, tick]
  );

  async function toggleFollow() {
    if (!user) { navigate('/connexion'); return; }
    try {
      if (data.followed) await api.del(`/medicines/${id}/follow`);
      else await api.post(`/medicines/${id}/follow`, {});
      showToast(data.followed ? 'Médicament retiré de vos suivis.' : 'Vous suivrez les nouveaux prix de ce médicament.');
      setTick((t) => t + 1);
    } catch (e) { showToast(e.message, 'error'); }
  }

  if (loading && !data) return <div className="container"><Loading /></div>;
  if (!loading && !data) return <div className="container"><EmptyState title="Médicament introuvable" /></div>;

  const med = data.medicine;
  const prices = data.prices || [];
  const stats = data.stats || {};
  // Évolution des prix : relevés actifs (historique complet, hors filtres d'affichage)
  const chartPoints = (data.priceHistory || [])
    .filter((h) => h.status === 'ACTIVE' && h.observedAt)
    .map((h) => ({
      t: new Date(h.observedAt).getTime(),
      y: Number(h.price),
      label: `${formatPrice(h.price)} — ${h.pharmacyName || 'Pharmacie'} · ${new Date(h.observedAt).toLocaleDateString('fr-FR')}`
    }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.y));

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">Accueil</Link> › <Link to="/rechercher">Recherche</Link> › {med.commercialName}</div>
        <h1>{medicineTitle(med)}</h1>
        <div className="meta">
          {med.isDemo === 1 && <DemoBadge />}
          {med.activeIngredient && <span className="m">Principe actif : {med.activeIngredient}</span>}
          {data.category && <span className="m">Catégorie : {data.category.name}</span>}
          {med.manufacturer && <span className="m">Fabricant : {med.manufacturer}</span>}
          {med.isGeneric === 1 && <span className="badge green">Générique</span>}
        </div>
        {med.description && <p className="mt">{med.description}</p>}
        {data.aliases?.length > 0 && <p className="help">Alias reconnus : {data.aliases.join(', ')}</p>}

        <div className="card mt">
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <span>À partir de <span className="price-value">{stats.min != null ? formatPrice(stats.min) : '—'}</span></span>
            <span className="muted">{formatNumber(stats.count)} relevé(s) actif(s)</span>
            {stats.count > 0 && stats.count < 3 && <span className="badge warn">Quelques observations seulement — statistique peu représentative</span>}
          </div>
          {stats.count > 0 && (
            <div className="meta mt">
              <span className="m">Minimum : {formatPrice(stats.min)}</span>
              <span className="m">Médiane : {formatPrice(stats.median)}</span>
              <span className="m">Moyenne : {formatPrice(stats.avg)}</span>
              <span className="m">Maximum : {formatPrice(stats.max)}</span>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <Link className="btn primary small" to={`/publier?medicineId=${id}`}>+ Partager un prix</Link>
            <button className="btn outline small" onClick={toggleFollow}>{data.followed ? '✓ Suivi' : 'Suivre ce médicament'}</button>
            <button className="btn ghost small" onClick={() => navigate(`/communaute?medicineId=${id}`)}>💬 Discussions</button>
            <span className="help">Signalez un relevé précis via « ⚠ Signaler » sur sa carte.</span>
          </div>
        </div>
      </div>

      <section className="section">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <h2>Comparaison des prix</h2>
          <span className="badge info">Classement par défaut : prix croissant</span>
        </div>
        <div className="card mb">
          <div className="field-row">
            <div>
              <label>Type de prix</label>
              <select value={priceType} onChange={(e) => setPriceType(e.target.value)}>
                <option value="ALL">Tous</option>
                <option value="REGULAR">Prix normaux</option>
                <option value="PROMOTIONAL">Promotions uniquement</option>
              </select>
            </div>
            <div>
              <label>Trier par</label>
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="price_asc">Du moins cher au plus cher (défaut)</option>
                <option value="recent">Plus récent</option>
                <option value="trust">Meilleure confiance</option>
                <option value="confirmations">Plus confirmé</option>
                <option value="price_desc">Plus cher d'abord</option>
              </select>
            </div>
          </div>
          <p className="help">Le Trust Score mesure la confiance dans l'observation : il ne modifie jamais l'ordre par prix. Les prix promotionnels restent identifiés.</p>
        </div>

        <div className="grid">
          {prices.length === 0 ? (
            <EmptyState title="Aucun prix pour le moment">
              Soyez le premier à <Link to={`/publier?medicineId=${id}`}>partager un prix</Link> observé en pharmacie.
            </EmptyState>
          ) : prices.map((r) => <PriceCard key={r.id} report={r} onChanged={() => setTick((t) => t + 1)} />)}
        </div>
      </section>

      {chartPoints.length >= 2 && (
        <section className="section">
          <h2>📈 Évolution des prix relevés</h2>
          <div className="card">
            <LineChart
              points={chartPoints}
              formatY={(v) => formatPrice(v)}
              ariaLabel={`Évolution du prix de ${med.commercialName} : meilleur prix ${formatPrice(stats.min)}`}
            />
            <p className="help">
              Chaque point est un relevé actif de la communauté (survolez-le pour le détail) ; le gros point vert
              est le meilleur prix observé. Les prix sont indicatifs et à confirmer en officine.
            </p>
          </div>
        </section>
      )}

      {data.priceHistory?.length > 0 && (
        <section className="section">
          <h2>Historique des observations</h2>
          <div className="card table-wrap">
            <table className="table">
              <thead><tr><th>Date d'observation</th><th>Prix</th><th>Pharmacie</th><th>Statut</th><th>Trust</th></tr></thead>
              <tbody>
                {data.priceHistory.slice(0, 30).map((h) => (
                  <tr key={h.id}>
                    <td>{h.observedAt ? new Date(h.observedAt).toLocaleDateString('fr-FR') : '—'}</td>
                    <td>{formatPrice(h.price)} {h.priceType === 'PROMOTIONAL' && <span className="badge warn">Promo</span>}</td>
                    <td>{h.pharmacyName || h.pharmacyId}</td>
                    <td>{h.status}</td>
                    <td>{h.trustScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="help">Les anciens prix sont conservés dans l'historique, jamais supprimés automatiquement. {timeAgo(data.priceHistory[0]?.createdAt)}</p>
          </div>
        </section>
      )}

    </div>
  );
}
