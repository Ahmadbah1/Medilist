// Carte d'un relevé de prix : confirmation (serveur), preuve, historique, signalement
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatPrice, formatDate } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { TrustBadge, PriceTag, FreshBadge, ProofBadge, VerifiedBadge, ContributorBadge } from './ui.jsx';
import ReportModal from './ReportModal.jsx';

const AVAIL = { AVAILABLE: 'Disponible', UNAVAILABLE: 'Indisponible', UNKNOWN: 'Disponibilité inconnue' };

export default function PriceCard({ report, onChanged, compact = false }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [showProof, setShowProof] = useState(false);
  const [proofFile, setProofFile] = useState(null);
  const [proofType, setProofType] = useState('RECEIPT');
  const [confirmed, setConfirmed] = useState(!!report.myConfirmation);

  const isMine = user && user.id === report.authorId;

  async function confirm() {
    if (!user) { navigate('/connexion'); return; }
    setBusy(true);
    try {
      const r = await api.post(`/prices/${report.id}/confirm`, {});
      setConfirmed(true);
      showToast(`Confirmation enregistrée. Trust Score : ${r.trustScore}/100`, 'success');
      onChanged?.();
    } catch (e) {
      showToast(e.message, 'error');
    } finally { setBusy(false); }
  }

  async function unconfirm() {
    setBusy(true);
    try {
      await api.del(`/prices/${report.id}/confirm`);
      setConfirmed(false);
      showToast('Confirmation retirée.');
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
    finally { setBusy(false); }
  }

  async function uploadProof() {
    if (!proofFile) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('proof', proofFile);
      fd.append('proofType', proofType);
      await api.postForm(`/prices/${report.id}/proof`, fd);
      showToast('Preuve ajoutée. Le Trust Score a été recalculé.', 'success');
      setShowProof(false);
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
    finally { setBusy(false); }
  }

  return (
    <article className="card" aria-label={`Relevé de prix ${formatPrice(report.price)}`}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className="price-line">
            <span className="price-value">{formatPrice(report.price)}</span>
            <PriceTag priceType={report.priceType} />
          </div>
          <div className="meta mt">
            <span className="m">🏪 <Link to={`/pharmacies/${report.pharmacyId}`}>{report.pharmacyName}</Link></span>
            <VerifiedBadge status={report.pharmacyVerificationStatus} />
            <span className="m">📍 {report.neighborhoodName ? `${report.neighborhoodName} · ` : ''}{report.cityName || ''}{report.regionName ? ` (${report.regionName})` : ''}</span>
            <span className="m">📅 Observé le {formatDate(report.observedAt)}</span>
            <FreshBadge freshness={report.freshness} />
            <span className="m">{AVAIL[report.availability] || report.availability}</span>
            <span className="m">✓ {report.confirmations} confirmation(s)</span>
            <ProofBadge proof={report.proof} />
            <span className="m">par <Link to={`/utilisateurs/${report.authorId}`}>{report.authorUsername || 'Utilisateur supprimé'}</Link> <ContributorBadge level={report.authorLevel} /></span>
          </div>
          {report.distanceKm != null && <div className="help">À environ {report.distanceKm} km</div>}
          {report.status && report.status !== 'ACTIVE' && <div className="mt"><span className="badge warn">Statut : {report.status}</span></div>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <TrustBadge score={report.trustScore} trust={report.trust} />
          <div className="help">Le classement reste le prix croissant, indépendamment du Trust Score.</div>
        </div>
      </div>

      {!compact && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {!isMine && !confirmed && (
            <button className="btn outline small" onClick={confirm} disabled={busy}>✓ Je confirme ce prix</button>
          )}
          {!isMine && confirmed && (
            <button className="btn ghost small" onClick={unconfirm} disabled={busy}>✓ Confirmé — retirer</button>
          )}
          {isMine && <span className="badge info">Votre relevé — vous ne pouvez pas le confirmer vous-même</span>}
          {isMine && <button className="btn ghost small" onClick={() => setShowProof(!showProof)}>＋ Ajouter une preuve</button>}
          <Link className="btn ghost small" to={`/prix/${report.id}`}>Historique &amp; détail</Link>
          <button className="btn ghost small" onClick={() => setShowReport(true)}>⚠ Signaler</button>
        </div>
      )}

      {showProof && (
        <div className="card" style={{ marginTop: 10, background: 'var(--green-soft)' }}>
          <label>Type de preuve</label>
          <select value={proofType} onChange={(e) => setProofType(e.target.value)}>
            <option value="RECEIPT">Reçu clair</option>
            <option value="PRICE_TAG">Photo étiquette de prix</option>
            <option value="PRODUCT_PACKAGE">Photo du produit / emballage</option>
            <option value="OTHER">Autre</option>
          </select>
          <label>Fichier (JPG, PNG, WebP — 5 Mo max)</label>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] || null)} />
          <div className="help">La présence d'une photo ne garantit pas son authenticité.</div>
          <button className="btn primary small mt" onClick={uploadProof} disabled={busy || !proofFile}>Envoyer la preuve</button>
        </div>
      )}

      {showReport && <ReportModal targetType="PRICE_REPORT" targetId={report.id} onClose={() => setShowReport(false)} />}
    </article>
  );
}
