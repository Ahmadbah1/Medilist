// Détail d'un relevé de prix : historique complet + historique Trust Score (jamais écrasé)
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, formatDate, formatPrice } from '../api.js';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState } from '../components/ui.jsx';
import PriceCard from '../components/PriceCard.jsx';
import { useLang } from '../i18n.jsx';

export default function PriceDetail() {
  const { t } = useLang();
  const { id } = useParams();
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get(`/prices/${id}`), [id, tick]);

  if (loading && !data) return <div className="container"><Loading /></div>;
  if (!data?.priceReport) return <div className="container"><EmptyState title={t('priceReportNotFound')} /></div>;

  const r = data.priceReport;
  const trustHist = [...(data.trustHistory || [])].reverse();

  return (
    <div className="container">
      <div className="page-head">
        <div className="breadcrumb"><Link to="/">{t('home')}</Link> › <Link to={`/medicaments/${r.medicineId}`}>{t('medicineLbl')}</Link> › {t('priceReportOf')} #{r.id}</div>
        <h1>{t('priceReportOf')} — {formatPrice(r.price)}</h1>
        <p className="muted">{t('priceDetailIntro')}</p>
      </div>

      <PriceCard report={r} onChanged={() => setTick((t) => t + 1)} />

      <section className="section">
        <h2>{t('trustBreakdownTitle')}</h2>
        {trustHist[0] ? (
          <div className="card">
            <div className="stat-grid">
              <div className="kpi"><div className="n">{trustHist[0].score}</div><div className="l">{t('totalScore100')}</div></div>
              <div className="kpi"><div className="n">{trustHist[0].freshnessScore}</div><div className="l">{t('freshness30')}</div></div>
              <div className="kpi"><div className="n">{trustHist[0].confirmationScore}</div><div className="l">{t('confirmations25')}</div></div>
              <div className="kpi"><div className="n">{trustHist[0].proofScore}</div><div className="l">{t('proof20')}</div></div>
              <div className="kpi"><div className="n">{trustHist[0].authorScore}</div><div className="l">{t('authorReliability15')}</div></div>
              <div className="kpi"><div className="n">{trustHist[0].consistencyScore}</div><div className="l">{t('consistency10')}</div></div>
            </div>
            <p className="help mt">{t('calculatedOn')} {formatDate(trustHist[0].calculatedAt)}. {t('trustCalcHelp')}</p>
          </div>
        ) : <EmptyState>{t('noCalculation')}</EmptyState>}
      </section>

      <section className="section">
        <h2>{t('trustHistoryTitle')}</h2>
        <div className="card table-wrap">
          {trustHist.length === 0 ? <p className="muted">{t('noHistory')}</p> : (
            <table className="table">
              <thead><tr><th>{t('thDate')}</th><th>{t('thScore')}</th><th>{t('thFreshness')}</th><th>{t('thConfirmShort')}</th><th>{t('thProof')}</th><th>{t('thAuthor')}</th><th>{t('thConsistency')}</th></tr></thead>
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
        <h2>{t('historyTitle')}</h2>
        <div className="card table-wrap">
          {(data.history || []).length === 0 ? <p className="muted">{t('noModifications')}</p> : (
            <table className="table">
              <thead><tr><th>{t('thDate')}</th><th>{t('thField')}</th><th>{t('thOldValue')}</th><th>{t('thNewValue')}</th><th>{t('reasonLbl')}</th></tr></thead>
              <tbody>
                {(data.history || []).map((h) => (
                  <tr key={h.id}><td>{formatDate(h.createdAt)}</td><td>{h.field}</td><td>{h.oldValue}</td><td>{h.newValue}</td><td>{h.reason || '—'}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="help mt">{t('historyHelp')}</p>
        </div>
      </section>
    </div>
  );
}
