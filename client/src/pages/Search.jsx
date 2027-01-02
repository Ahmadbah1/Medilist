// Recherche : médicaments (insensible casse/accents, partielle, paginée) + recherche globale
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, formatPrice, formatNumber } from '../api.js';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Pagination, DemoBadge } from '../components/ui.jsx';
import { medicineTitle } from '../components/fields.jsx';
import { useLang } from '../i18n.jsx';

export default function Search() {
  const { t, lang } = useLang();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [page, setPage] = useState(1);

  useEffect(() => { setQ(params.get('q') || ''); setPage(1); }, [params.get('q')]);

  const { data, loading } = useAsync(async () => {
    const [meds, global] = await Promise.all([
      api.get(`/medicines?q=${encodeURIComponent(q)}&page=${page}&limit=20`),
      q ? api.get(`/search?q=${encodeURIComponent(q)}`).catch(() => ({ posts: [], pharmacies: [], users: [] })) : Promise.resolve({ posts: [], pharmacies: [], users: [] })
    ]);
    return { meds, global };
  }, [q, page]);

  const medicines = data?.meds?.medicines || [];
  const total = data?.meds?.total || 0;
  const global = data?.global || {};

  function submit(e) {
    e.preventDefault();
    setParams(q.trim() ? { q: q.trim() } : {});
    setPage(1);
  }

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">{t('home')}</Link> › {t('searchAria')}</div>
        <h1>{t('searchPageTitle')}</h1>
        <p className="muted">{t('searchPageIntro')}</p>
      </div>

      <form className="card mb" onSubmit={submit} role="search">
        <div style={{ display: 'flex', gap: 8 }}>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('searchMedicine')} aria-label={t('searchAria')} />
          <button className="btn primary" type="submit">{t('search')}</button>
        </div>
      </form>

      {loading ? <Loading /> : (
        <>
          <p className="muted">{formatNumber(total)} {lang === 'en' ? 'medicine(s)' : 'médicament(s)'} — page {page}</p>
          {medicines.length === 0 ? (
            <EmptyState title={t('noMedicineFound')}>
              {t('noMedicineFoundText1')} <Link to="/publier">{t('sharePriceInline')}</Link> {t('noMedicineFoundText2')}
            </EmptyState>
          ) : medicines.map((m) => (
            <Link key={m.id} to={`/medicaments/${m.id}`} className="card" style={{ display: 'block', color: 'inherit' }}>
              <strong>{medicineTitle(m)}</strong>
              {m.isDemo === 1 && <span className="ml"> <DemoBadge /></span>}
              <div className="meta mt">
                <span className="m">💊 {m.activeIngredient || '—'}</span>
                {m.isGeneric === 1 && <span className="badge green">{t('genericBadge')}</span>}
                <span className="m">{formatNumber(m.reportCount)} {t('reportsWord')}</span>
                {m.minPrice != null && <span className="m">{t('fromPrice')} <span className="price-value" style={{ fontSize: '1rem' }}>{formatPrice(m.minPrice)}</span></span>}
              </div>
            </Link>
          ))}
          <Pagination page={data?.meds?.page || page} limit={data?.meds?.limit || 20} total={total} onPage={setPage} />

          {(global.posts?.length > 0 || global.pharmacies?.length > 0 || global.users?.length > 0) && (
            <section className="section">
              <h2>{t('otherResults')}</h2>
              {global.pharmacies?.length > 0 && (
                <div className="card">
                  <strong>{t('pharmaciesTitle')}</strong>
                  {global.pharmacies.map((p) => <div key={p.id} className="notif-item">🏪 <Link to={`/pharmacies/${p.id}`}>{p.name}</Link></div>)}
                </div>
              )}
              {global.posts?.length > 0 && (
                <div className="card">
                  <strong>{t('postsLbl')}</strong>
                  {global.posts.map((p) => <div key={p.id} className="notif-item">💬 <Link to={`/publications/${p.id}`}>{p.title}</Link></div>)}
                </div>
              )}
              {global.users?.length > 0 && (
                <div className="card">
                  <strong>{t('usersLbl')}</strong>
                  {global.users.map((u) => <div key={u.id} className="notif-item">👤 <Link to={`/utilisateurs/${u.id}`}>{u.username}</Link></div>)}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
