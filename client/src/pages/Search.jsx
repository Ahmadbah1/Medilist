// Recherche : médicaments (insensible casse/accents, partielle, paginée) + recherche globale
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, formatPrice, formatNumber } from '../api.js';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Pagination, DemoBadge } from '../components/ui.jsx';
import { medicineTitle } from '../components/fields.jsx';

export default function Search() {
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
        <div className="breadcrumb"><Link to="/">Accueil</Link> › Recherche</div>
        <h1>Rechercher un médicament</h1>
        <p className="muted">Nom commercial, principe actif, alias, dosage, forme ou conditionnement. Recherche insensible à la casse et aux accents, partielle et paginée. Deux conditionnements différents sont des produits différents.</p>
      </div>

      <form className="card mb" onSubmit={submit} role="search">
        <div style={{ display: 'flex', gap: 8 }}>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Quel médicament recherchez-vous ?" aria-label="Recherche" />
          <button className="btn primary" type="submit">RECHERCHER</button>
        </div>
      </form>

      {loading ? <Loading /> : (
        <>
          <p className="muted">{formatNumber(total)} médicament(s) — page {page}</p>
          {medicines.length === 0 ? (
            <EmptyState title="Aucun médicament trouvé">
              Essayez le principe actif (ex. paracétamol) ou un alias. Vous pouvez aussi <Link to="/publier">partager un prix</Link> si le médicament est référencé.
            </EmptyState>
          ) : medicines.map((m) => (
            <Link key={m.id} to={`/medicaments/${m.id}`} className="card" style={{ display: 'block', color: 'inherit' }}>
              <strong>{medicineTitle(m)}</strong>
              {m.isDemo === 1 && <span className="ml"> <DemoBadge /></span>}
              <div className="meta mt">
                <span className="m">💊 {m.activeIngredient || '—'}</span>
                {m.isGeneric === 1 && <span className="badge green">Générique</span>}
                <span className="m">{formatNumber(m.reportCount)} relevé(s)</span>
                {m.minPrice != null && <span className="m">À partir de <span className="price-value" style={{ fontSize: '1rem' }}>{formatPrice(m.minPrice)}</span></span>}
              </div>
            </Link>
          ))}
          <Pagination page={data?.meds?.page || page} limit={data?.meds?.limit || 20} total={total} onPage={setPage} />

          {(global.posts?.length > 0 || global.pharmacies?.length > 0 || global.users?.length > 0) && (
            <section className="section">
              <h2>Autres résultats</h2>
              {global.pharmacies?.length > 0 && (
                <div className="card">
                  <strong>Pharmacies</strong>
                  {global.pharmacies.map((p) => <div key={p.id} className="notif-item">🏪 <Link to={`/pharmacies/${p.id}`}>{p.name}</Link></div>)}
                </div>
              )}
              {global.posts?.length > 0 && (
                <div className="card">
                  <strong>Publications</strong>
                  {global.posts.map((p) => <div key={p.id} className="notif-item">💬 <Link to={`/publications/${p.id}`}>{p.title}</Link></div>)}
                </div>
              )}
              {global.users?.length > 0 && (
                <div className="card">
                  <strong>Utilisateurs</strong>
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
