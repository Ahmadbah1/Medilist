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
import { useLang } from '../i18n.jsx';
import ShareButtons from '../components/share.jsx';

export default function MedicineDetail() {
  const { t, lang } = useLang();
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
      showToast(data.followed ? t('unfollowedToast') : t('followedToast'));
      setTick((t) => t + 1);
    } catch (e) { showToast(e.message, 'error'); }
  }

  if (loading && !data) return <div className="container"><Loading /></div>;
  if (!loading && !data) return <div className="container"><EmptyState title={t('medNotFound')} /></div>;

  const med = data.medicine;
  const prices = data.prices || [];
  const stats = data.stats || {};
  // Évolution des prix : relevés actifs (historique complet, hors filtres d'affichage)
  const chartPoints = (data.priceHistory || [])
    .filter((h) => h.status === 'ACTIVE' && h.observedAt)
    .map((h) => ({
      t: new Date(h.observedAt).getTime(),
      y: Number(h.price),
      label: `${formatPrice(h.price)} — ${h.pharmacyName || t('pharmacyWord')} · ${new Date(h.observedAt).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR')}`
    }))
    .filter((p) => Number.isFinite(p.t) && Number.isFinite(p.y));

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">{t('home')}</Link> › <Link to="/rechercher">{t('searchAria')}</Link> › {med.commercialName}</div>
        <h1>{medicineTitle(med)}</h1>
        <div className="meta">
          {med.isDemo === 1 && <DemoBadge />}
          {med.activeIngredient && <span className="m">{t('activeIngredientLbl')} : {med.activeIngredient}</span>}
          {data.category && <span className="m">{t('categoryLbl')} : {data.category.name}</span>}
          {med.manufacturer && <span className="m">{t('manufacturerLbl')} : {med.manufacturer}</span>}
          {med.isGeneric === 1 && <span className="badge green">{t('genericBadge')}</span>}
        </div>
        {med.description && <p className="mt">{med.description}</p>}
        {data.aliases?.length > 0 && <p className="help">{t('recognizedAliases')} : {data.aliases.join(', ')}</p>}

        <div className="card mt">
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <span>{t('fromPrice')} <span className="price-value">{stats.min != null ? formatPrice(stats.min) : '—'}</span></span>
            <span className="muted">{formatNumber(stats.count)} {t('activeReportsWord')}</span>
            {stats.count > 0 && stats.count < 3 && <span className="badge warn">{t('fewObservations')}</span>}
          </div>
          {stats.count > 0 && (
            <div className="meta mt">
              <span className="m">{t('statMin')} : {formatPrice(stats.min)}</span>
              <span className="m">{t('statMedian')} : {formatPrice(stats.median)}</span>
              <span className="m">{t('statAvg')} : {formatPrice(stats.avg)}</span>
              <span className="m">{t('statMax')} : {formatPrice(stats.max)}</span>
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
            <Link className="btn primary small" to={`/publier?medicineId=${id}`}>{t('sharePricePlus')}</Link>
            <button className="btn outline small" onClick={toggleFollow}>{data.followed ? t('followingThis') : t('followThisMedicine')}</button>
            <button className="btn ghost small" onClick={() => navigate(`/communaute?medicineId=${id}`)}>{t('discussionsBtn')}</button>
            <span className="help">{t('reportOnCardHelp')}</span>
          </div>
          <div className="mt"><ShareButtons text={lang === 'en' ? `💊 ${medicineTitle(med)}${stats.min != null ? ` — from ${formatPrice(stats.min)}` : ''} on MediList` : `💊 ${medicineTitle(med)}${stats.min != null ? ` — dès ${formatPrice(stats.min)}` : ''} sur MediList`} /></div>
        </div>
      </div>

      <section className="section">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <h2>{t('priceComparisonTitle')}</h2>
          <span className="badge info">{t('defaultSortBadge')}</span>
        </div>
        <div className="card mb">
          <div className="field-row">
            <div>
              <label>{t('priceTypeLbl')}</label>
              <select value={priceType} onChange={(e) => setPriceType(e.target.value)}>
                <option value="ALL">{t('allTypesOpt')}</option>
                <option value="REGULAR">{t('regularPricesOpt')}</option>
                <option value="PROMOTIONAL">{t('promoOnlyOpt')}</option>
              </select>
            </div>
            <div>
              <label>{t('sortByLbl')}</label>
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="price_asc">{t('sortCheapestFirst')}</option>
                <option value="recent">{t('sortMostRecent')}</option>
                <option value="trust">{t('sortBestTrust')}</option>
                <option value="confirmations">{t('sortMostConfirmed')}</option>
                <option value="price_desc">{t('sortExpensiveFirst')}</option>
              </select>
            </div>
          </div>
          <p className="help">{t('trustOrderHelp')}</p>
        </div>

        <div className="grid">
          {prices.length === 0 ? (
            <EmptyState title={t('noPricesYetTitle')}>
              {t('noPricesYetText1')} <Link to={`/publier?medicineId=${id}`}>{t('sharePriceInline')}</Link> {t('noPricesYetText2')}
            </EmptyState>
          ) : prices.map((r) => <PriceCard key={r.id} report={r} onChanged={() => setTick((t) => t + 1)} />)}
        </div>
      </section>

      {chartPoints.length >= 2 && (
        <section className="section">
          <h2>{t('pricesEvolutionTitle')}</h2>
          <div className="card">
            <LineChart
              points={chartPoints}
              formatY={(v) => formatPrice(v)}
              ariaLabel={lang === 'en' ? `Price evolution for ${med.commercialName}: best price ${formatPrice(stats.min)}` : `Évolution du prix de ${med.commercialName} : meilleur prix ${formatPrice(stats.min)}`}
            />
            <p className="help">{t('chartHelp')}</p>
          </div>
        </section>
      )}

      {data.priceHistory?.length > 0 && (
        <section className="section">
          <h2>{t('observationHistoryTitle')}</h2>
          <div className="card table-wrap">
            <table className="table">
              <thead><tr><th>{t('thObservationDate')}</th><th>{t('thPrice')}</th><th>{t('thPharmacy')}</th><th>{t('thStatus')}</th><th>{t('thTrust')}</th></tr></thead>
              <tbody>
                {data.priceHistory.slice(0, 30).map((h) => (
                  <tr key={h.id}>
                    <td>{h.observedAt ? new Date(h.observedAt).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR') : '—'}</td>
                    <td>{formatPrice(h.price)} {h.priceType === 'PROMOTIONAL' && <span className="badge warn">{t('promoShort')}</span>}</td>
                    <td>{h.pharmacyName || h.pharmacyId}</td>
                    <td>{h.status}</td>
                    <td>{h.trustScore}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="help">{t('historyKeptHelp')} {timeAgo(data.priceHistory[0]?.createdAt)}</p>
          </div>
        </section>
      )}

    </div>
  );
}
