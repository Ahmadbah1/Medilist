// Détail d'un relevé de prix : historique complet + historique Trust Score (jamais écrasé)
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatDate, formatPrice } from '../api.js';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState } from '../components/ui.jsx';
import PriceCard from '../components/PriceCard.jsx';

export default function PriceDetail() {
  const { id } = useParams();
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/prices/${id}`), [id, tick]);

  if (loading && !data) return <div className="container"><Loading /></div>;
  if (!data?.priceReport) return <div className="container"><EmptyState title="Relevé introuvable" /></div>;

  const r = data.priceReport;
  const trustHist = [...(data.trustHistory || [])].reverse();

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">Accueil</Link> › <Link to={`/medicaments/${r.medicineId}`}>Médicament</Link> › Relevé #{r.id}</div>
        <h1>Relevé de prix — {formatPrice(r.price)}</h1>
        <p className="muted">Le prix indique ce qui a été observé. Le Trust Score indique le niveau de confiance dans cette observation. Son historique n'est jamais écrasé.</p>
      </div>

      <PriceCard report={r} onChanged={() => setTick((t) => t + 1)} />

      <section className="section">
        <h2>Décomposition du Trust Score (dernier calcul)</h2>
        {trustHist[0] ? (
          <div className="card">
            <div className="stat-grid">
              <div className="kpi"><div className="n">{trustHist[0].score}</div><div className="l">Score total / 100</div></div>
              <div className="kpi"><div className="n">{trustHist[0].freshnessScore}</div><div className="l">Fraîcheur / 30</div></div>
              <div className="kpi"><div className="n">{trustHist[0].confirmationScore}</div><div className="l">Confirmations / 25</div></div>
              <div className="kpi"><div className="n">{trustHist[0].proofScore}</div><div className="l">Preuve / 20</div></div>
              <div className="kpi"><div className="n">{trustHist[0].authorScore}</div><div className="l">Fiabilité auteur / 15</div></div>
              <div className="kpi"><div className="n">{trustHist[0].consistencyScore}</div><div className="l">Cohérence / 10</div></div>
            </div>
            <p className="help mt">Calculé le {formatDate(trustHist[0].calculatedAt)}. Niveaux : 0–39 faible, 40–69 modérée, 70–84 bonne, 85–100 forte. Ce score n'est ni une certification médicale, ni la qualité du prix ou de la pharmacie.</p>
          </div>
        ) : <EmptyState>Aucun calcul disponible</EmptyState>}
      </section>

      <section className="section">
        <h2>Historique du Trust Score</h2>
        <div className="card table-wrap">
          {trustHist.length === 0 ? <p className="muted">Aucun historique.</p> : (
            <table className="table">
              <thead><tr><th>Date</th><th>Score</th><th>Fraîcheur</th><th>Confirm.</th><th>Preuve</th><th>Auteur</th><th>Cohérence</th></tr></thead>
              <tbody>
                {trustHist.map((t) => (
                  <tr key={t.id}><td>{formatDate(t.calculatedAt)}</td><td><strong>{t.score}</strong></td><td>{t.freshnessScore}</td><td>{t.confirmationScore}</td><td>{t.proofScore}</td><td>{t.authorScore}</td><td>{t.consistencyScore}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section className="section">
        <h2>Historique des modifications</h2>
        <div className="card table-wrap">
          {(data.history || []).length === 0 ? <p className="muted">Aucune modification enregistrée.</p> : (
            <table className="table">
              <thead><tr><th>Date</th><th>Champ</th><th>Ancienne valeur</th><th>Nouvelle valeur</th><th>Motif</th></tr></thead>
              <tbody>
                {(data.history || []).map((h) => (
                  <tr key={h.id}><td>{formatDate(h.createdAt)}</td><td>{h.field}</td><td>{h.oldValue}</td><td>{h.newValue}</td><td>{h.reason || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="help mt">Aucune donnée historique importante n'est modifiée silencieusement.</p>
        </div>
      </section>
    </div>
  );
}
