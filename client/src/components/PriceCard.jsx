// Carte d'un relevé de prix : confirmation (serveur), preuve, historique, signalement
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatPrice, formatDate } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { TrustBadge, PriceTag, FreshBadge, ProofBadge, VerifiedBadge, ContributorBadge } from './ui.jsx';
import ReportModal from './ReportModal.jsx';
import { useLang } from '../i18n.jsx';
import ShareButtons from './share.jsx';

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
  const { t, lang } = useLang();
  const AVAIL = { AVAILABLE: t('availYes'), UNAVAILABLE: t('availNo'), UNKNOWN: t('availUnknown') };

  const isMine = user && user.id === report.authorId;

  async function confirm() {
    if (!user) { navigate('/connexion'); return; }
    setBusy(true);
    try {
      const r = await api.post(`/prices/${report.id}/confirm`, {});
      setConfirmed(true);
      showToast(lang === 'en' ? `Confirmation recorded. Trust Score: ${r.trustScore}/100` : `Confirmation enregistrée. Trust Score : ${r.trustScore}/100`, 'success');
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
      showToast(t('confirmationRemoved'));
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
      showToast(t('proofAdded'), 'success');
      setShowProof(false);
      onChanged?.();
    } catch (e) { showToast(e.message, 'error'); }
    finally { setBusy(false); }
  }

  return (
    <article className="card" aria-label={`${t('priceReportOf')} ${formatPrice(report.price)}`}>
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
            <span className="m">📅 {t('observedOn')} {formatDate(report.observedAt)}</span>
            <FreshBadge freshness={report.freshness} />
            <span className="m">{AVAIL[report.availability] || report.availability}</span>
            <span className="m">✓ {report.confirmations} {t('confirmations')}</span>
            <ProofBadge proof={report.proof} />
            <span className="m">{t('byUser')} <Link to={`/utilisateurs/${report.authorId}`}>{report.authorUsername || t('deletedUser')}</Link> <ContributorBadge level={report.authorLevel} /></span>
          </div>
          {report.distanceKm != null && <div className="help">{lang === 'en' ? `About ${report.distanceKm} km away` : `À environ ${report.distanceKm} km`}</div>}
          {report.status && report.status !== 'ACTIVE' && <div className="mt"><span className="badge warn">{t('statusLabel')} {report.status}</span></div>}
        </div>
        <div style={{ textAlign: 'right' }}>
          <TrustBadge score={report.trustScore} trust={report.trust} />
          <div className="help">{t('trustScoreNote')}</div>
        </div>
      </div>

      {!compact && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          {!isMine && !confirmed && (
            <button className="btn outline small" onClick={confirm} disabled={busy}>{t('confirmPriceBtn')}</button>
          )}
          {!isMine && confirmed && (
            <button className="btn ghost small" onClick={unconfirm} disabled={busy}>{t('confirmedRemoveBtn')}</button>
          )}
          {isMine && <span className="badge info">{t('yourReportBadge')}</span>}
          {isMine && <button className="btn ghost small" onClick={() => setShowProof(!showProof)}>{t('addProofBtn')}</button>}
          <Link className="btn ghost small" to={`/prix/${report.id}`}>{t('historyDetail')}</Link>
          <ShareButtons compact text={`${report.medicineName ? `${report.medicineName} : ` : ''}${formatPrice(report.price)} ${lang === 'en' ? 'at' : 'chez'} ${report.pharmacyName}${report.cityName ? ` (${report.cityName})` : ''} — ${lang === 'en' ? 'reported via MediList' : 'relevé via MediList'}`} />
          <button className="btn ghost small" onClick={() => setShowReport(true)}>{t('reportBtn')}</button>
        </div>
      )}

      {showProof && (
        <div className="card" style={{ marginTop: 10, background: 'var(--green-soft)' }}>
          <label>{t('proofTypeLbl')}</label>
          <select value={proofType} onChange={(e) => setProofType(e.target.value)}>
            <option value="RECEIPT">{t('proofOptReceipt')}</option>
            <option value="PRICE_TAG">{t('proofOptTag')}</option>
            <option value="PRODUCT_PACKAGE">{t('proofOptPackage')}</option>
            <option value="OTHER">{t('proofOptOther')}</option>
          </select>
          <label>{t('proofFileLbl')}</label>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setProofFile(e.target.files?.[0] || null)} />
          <div className="help">{t('proofPhotoTitle')}</div>
          <button className="btn primary small mt" onClick={uploadProof} disabled={busy || !proofFile}>{t('sendProofBtn')}</button>
        </div>
      )}

      {showReport && <ReportModal targetType="PRICE_REPORT" targetId={report.id} onClose={() => setShowReport(false)} />}
    </article>
  );
}
