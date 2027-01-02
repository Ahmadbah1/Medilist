// Accueil : recherche, prix récents, médicaments populaires, villes couvertes
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatPrice, formatNumber, timeAgo } from '../api.js';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, PriceRow, TrustBadge, PriceTag, FreshBadge } from '../components/ui.jsx';
import { useLang } from '../i18n.jsx';

export default function Home() {
  const { t } = useLang();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const { data, loading } = useAsync(() => api.get('/stats'), []);

  function submit(e) {
    e.preventDefault();
    navigate(`/rechercher?q=${encodeURIComponent(q.trim())}`);
  }

  const stats = data?.stats || {};
  const recent = data?.recentPrices || [];
  const popular = data?.popularMedicines || [];
  const cities = data?.activeCities || [];
  const contributions = data?.recentContributions || [];

  return (
    <>
      <section className="hero">
        <img className="hero-logo" src="/logo-full.png" alt="Logo MediList — capsule rouge et blanche sur fond vert" width="128" height="124" />
        <h1>MEDILIST</h1>
        <div className="slogan">{t('tagline')}</div>
        <form className="search-box" onSubmit={submit} role="search">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t('searchMedicine')}
            aria-label={t('searchMedicine')}
          />
          <button type="submit">{t('search')}</button>
        </form>
        <div className="mt">
          <Link to="/publier" className="btn outline" style={{ background: '#fff' }}>{t('sharePrice')}</Link>
        </div>
      </section>

      <div className="container">
        {loading ? <Loading /> : (
          <>
            <section className="section">
              <div className="stat-grid">
                <div className="card kpi"><div className="n">{formatNumber(stats.medicines)}</div><div className="l">{t('statMedicines')}</div></div>
                <div className="card kpi"><div className="n">{formatNumber(stats.priceReports)}</div><div className="l">{t('statReports')}</div></div>
                <div className="card kpi"><div className="n">{formatNumber(stats.pharmacies)}</div><div className="l">{t('statPharmacies')}</div></div>
                <div className="card kpi"><div className="n">{formatNumber(stats.users)}</div><div className="l">{t('statUsers')}</div></div>
              </div>
            </section>

            <section className="section">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <h2>{t('recentPrices')}</h2>
                <Link to="/rechercher">{t('searchEverything')}</Link>
              </div>
              {recent.length === 0 ? <EmptyState>{t('noRecentPrices')}</EmptyState> : (
                <div className="grid" style={{ gap: 10 }}>
                  {recent.map((r) => (
                    <div key={r.id}>
                      <Link to={`/medicaments/${r.medicineId}`} className="card" style={{ display: 'block', color: 'inherit' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                          <div>
                            <strong>{r.medicineName}</strong>
                            <div className="price-line mt"><span className="price-value">{formatPrice(r.price)}</span> <PriceTag priceType={r.priceType} /></div>
                            <div className="meta">
                              <span className="m">🏪 {r.pharmacyName}</span>
                              <span className="m">📍 {r.neighborhoodName ? `${r.neighborhoodName} · ` : ''}{r.cityName}</span>
                              <span className="m">{timeAgo(r.createdAt)}</span>
                              <FreshBadge freshness={r.freshness} />
                            </div>
                          </div>
                          <TrustBadge score={r.trustScore} trust={r.trust} />
                        </div>
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="section">
              <h2>{t('popularMedicines')}</h2>
              <div className="grid cols-2">
                {popular.map((m) => (
                  <Link key={m.id} to={`/medicaments/${m.id}`} className="card" style={{ color: 'inherit' }}>
                    <strong>{m.commercialName}</strong>
                    <div className="muted small">{m.dosage} {m.dosageUnit}</div>
                    <div className="mt"><span className="badge green">{formatNumber(m.n)} {t('reportsWord')}</span></div>
                  </Link>
                ))}
              </div>
            </section>

            <section className="section">
              <h2>{t('recentContributions')}</h2>
              <div className="card">
                {contributions.length === 0 && <div className="muted">{t('noContributions')}</div>}
                {contributions.map((c) => (
                  <div key={c.id} className="notif-item">
                    <div style={{ flex: 1 }}>
                      <div>
                        <Link to={`/medicaments/${c.medicineId}`}><strong>{c.commercialName}</strong></Link>
                        {' '}<span className="price-value">{formatPrice(c.price)}</span>
                      </div>
                      <small className="muted">{c.pharmacyName} · {t('by')} {c.username} · {timeAgo(c.createdAt)}</small>
                    </div>
                    <TrustBadge score={c.trustScore} trust={{ key: trustKey(c.trustScore) }} />
                  </div>
                ))}
              </div>
            </section>

            <section className="section">
              <h2>{t('coveredLocalities')}</h2>
              <div className="grid cols-2">
                {cities.map((c) => (
                  <div key={c.id} className="card" style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span><strong>{c.name}</strong> <span className="muted small">· {c.region}</span></span>
                    <span className="badge green">{formatNumber(c.n)} {t('pricesWord')}</span>
                  </div>
                ))}
              </div>
              <div className="mt"><Link to="/pharmacies">{t('seeAllPharmacies')}</Link></div>
            </section>
          </>
        )}
      </div>
    </>
  );
}

function trustKey(score) {
  if (score >= 85) return 'FORTE';
  if (score >= 70) return 'BONNE';
  if (score >= 40) return 'MODEREE';
  return 'FAIBLE';
}
