// Composants d'interface réutilisables
import { Link } from 'react-router-dom';
import { formatPrice, trustInfo, freshnessInfo, roleLabel } from '../api.js';
import { useLang } from '../i18n.jsx';

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function Loading({ label }) {
  const { t } = useLang();
  return <div className="loading" role="status"><Spinner /> <div>{label || t('loading')}</div></div>;
}

export function EmptyState({ title, children }) {
  const { t } = useLang();
  const heading = title || t('noResults');
  return (
    <div className="empty card">
      <div style={{ fontSize: '2rem' }}>🗒️</div>
      <strong>{heading}</strong>
      {children && <div className="muted">{children}</div>}
    </div>
  );
}

export function TrustBadge({ score, trust }) {
  const info = trustInfo(trust?.key);
  const pct = Math.max(0, Math.min(100, Number(score) || 0));
  return (
    <div className={`trust-pill ${info.cls}`} title={`Trust Score : ${pct}/100 — ${info.label}`}>
      <span>Trust Score {pct}</span>
      <span style={{ opacity: 0.8 }}>· {info.label}</span>
    </div>
  );
}

export function TrustBar({ score }) {
  const { t } = useLang();
  const pct = Math.max(0, Math.min(100, Number(score) || 0));
  return (
    <div className="trust-bar" aria-label={`Trust Score ${pct} ${t('trustScoreOf')}`}>
      <span style={{ width: pct + '%' }} />
    </div>
  );
}

export function FreshBadge({ freshness }) {
  const info = freshnessInfo(freshness);
  return <span className={`fresh ${info.cls}`}>{info.label}</span>;
}

export function PriceTag({ priceType }) {
  const { t } = useLang();
  if (priceType === 'PROMOTIONAL') return <span className="price-tag PROMOTIONAL">{t('promoPrice')}</span>;
  if (priceType === 'REGULAR') return <span className="price-tag REGULAR">{t('regularPrice')}</span>;
  return <span className="price-tag UNKNOWN">{t('priceTypeUnknown')}</span>;
}

export function ProofBadge({ proof }) {
  const { t } = useLang();
  if (!proof) return <span className="badge">{t('noProof')}</span>;
  const label = { RECEIPT: t('proofReceipt'), PRICE_TAG: t('proofPriceTag'), PRODUCT_PACKAGE: t('proofPhoto'), OTHER: t('proofOther') }[proof.type] || t('proofOther');
  return (
    <a className="badge green" href={proof.url} target="_blank" rel="noreferrer" title={t('proofPhotoTitle')}>
      {label}
    </a>
  );
}

// Badge public du niveau de contributeur (réputation communautaire)
export function ContributorBadge({ level, showNew = false }) {
  const { t } = useLang();
  const CONTRIB_LEVELS = {
    TRUSTED: { label: t('contribTrusted'), icon: '🏆' },
    RELIABLE: { label: t('contribReliable'), icon: '⭐' },
    ESTABLISHED: { label: t('contribEstablished'), icon: '✅' }
  };
  const info = CONTRIB_LEVELS[level];
  if (!info) {
    return showNew ? <span className="badge contrib-badge NEW" title={t('newMember')}>🌱 {t('newMember')}</span> : null;
  }
  return (
    <span className={`badge contrib-badge ${level}`} title={`${t('communityReputation')} : ${info.label}`}>
      {info.icon} {info.label}
    </span>
  );
}

export function RoleBadge({ role }) {
  if (!role || role === 'MEMBER') return null;
  return <span className={`role-badge ${role}`}>{roleLabel(role)}</span>;
}

export function VerifiedBadge({ status }) {
  const { t } = useLang();
  if (status === 'VERIFIED') return <span className="badge green">{t('pharmacyVerified')}</span>;
  if (status === 'PENDING') return <span className="badge warn">{t('verificationInProgress')}</span>;
  if (status === 'SUSPENDED') return <span className="badge danger">{t('pharmacySuspended')}</span>;
  return <span className="badge">{t('notVerified')}</span>;
}

export function Pagination({ page, limit, total, onPage }) {
  const { t } = useLang();
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  const nums = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 2) nums.push(i);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  return (
    <div className="pagination">
      <button onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label={t('previousPage')}>‹</button>
      {nums.map((n, i) =>
        n === '…' ? <span key={i}>…</span> : (
          <button key={i} className={n === page ? 'active' : ''} onClick={() => onPage(n)}>{n}</button>
        )
      )}
      <button onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label={t('nextPage')}>›</button>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }) {
  const { t } = useLang();
  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={wide ? { maxWidth: 720 } : undefined}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label={t('close')}>✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, help, required }) {
  return (
    <div>
      <label>{label}{required ? ' *' : ''}</label>
      {children}
      {help && <div className="help">{help}</div>}
    </div>
  );
}

export function PriceRow({ report, showMedicine = false }) {
  const { t, lang } = useLang();
  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className="price-line">
            <span className="price-value">{formatPrice(report.price)}</span>
            <PriceTag priceType={report.priceType} />
          </div>
          {report.priceType === 'PROMOTIONAL' && <small className="muted">{t('promoPrice')}</small>}
          <div className="meta mt">
            <span className="m">🏪 {report.pharmacyName}</span>
            <span className="m">📍 {report.neighborhoodName || report.cityName || '—'}{report.cityName ? ` · ${report.cityName}` : ''}</span>
            <span className="m">📅 {report.observedAt ? new Date(report.observedAt).toLocaleDateString('fr-FR') : '—'}</span>
            <FreshBadge freshness={report.freshness} />
          </div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <TrustBadge score={report.trustScore} trust={report.trust} />
          <div className="meta" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
            <span className="m">✓ {report.confirmations} {t('confirmations')}</span>
            <ProofBadge proof={report.proof} />
          </div>
        </div>
      </div>
      {report.distanceKm != null && <div className="help mt">{lang === 'en' ? `About ${report.distanceKm} km away` : `À environ ${report.distanceKm} km`}</div>}
      {showMedicine && <div className="help"><Link to={`/medicaments/${report.medicineId}`}>{report.medicineName}</Link></div>}
    </div>
  );
}

export function Avatar({ user, size = 34 }) {
  if (user?.avatarUrl) {
    return <span className="avatar" style={{ width: size, height: size }}><img src={user.avatarUrl} alt={user.username} /></span>;
  }
  const initial = (user?.username || '?').slice(0, 1).toUpperCase();
  return <span className="avatar" style={{ width: size, height: size }}>{initial}</span>;
}

export function DemoBadge() {
  const { t } = useLang();
  return <span className="badge demo">{t('demoData')}</span>;
}
