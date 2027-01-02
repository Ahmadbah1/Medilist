// Composants d'interface réutilisables
import { Link } from 'react-router-dom';
import { formatPrice, trustInfo, freshnessInfo, ROLE_LABELS } from '../api.js';

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function Loading({ label = 'Chargement…' }) {
  return <div className="loading" role="status"><Spinner /> <div>{label}</div></div>;
}

export function EmptyState({ title = 'Aucun résultat', children }) {
  return (
    <div className="empty card">
      <div style={{ fontSize: '2rem' }}>🗒️</div>
      <strong>{title}</strong>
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
  const pct = Math.max(0, Math.min(100, Number(score) || 0));
  return (
    <div className="trust-bar" aria-label={`Trust Score ${pct} sur 100`}>
      <span style={{ width: pct + '%' }} />
    </div>
  );
}

export function FreshBadge({ freshness }) {
  const info = freshnessInfo(freshness);
  return <span className={`fresh ${info.cls}`}>{info.label}</span>;
}

export function PriceTag({ priceType }) {
  if (priceType === 'PROMOTIONAL') return <span className="price-tag PROMOTIONAL">Prix promotionnel</span>;
  if (priceType === 'REGULAR') return <span className="price-tag REGULAR">Prix normal</span>;
  return <span className="price-tag UNKNOWN">Type inconnu</span>;
}

export function ProofBadge({ proof }) {
  if (!proof) return <span className="badge">Sans preuve</span>;
  const label = { RECEIPT: 'Reçu fourni', PRICE_TAG: 'Étiquette fournie', PRODUCT_PACKAGE: 'Photo produit', OTHER: 'Preuve fournie' }[proof.type] || 'Preuve fournie';
  return (
    <a className="badge green" href={proof.url} target="_blank" rel="noreferrer" title="La présence d'une photo ne garantit pas son authenticité">
      {label}
    </a>
  );
}

// Badge public du niveau de contributeur (réputation communautaire)
const CONTRIB_LEVELS = {
  TRUSTED: { label: 'Contributeur de confiance', icon: '🏆' },
  RELIABLE: { label: 'Contributeur fiable', icon: '⭐' },
  ESTABLISHED: { label: 'Membre confirmé', icon: '✅' }
};

export function ContributorBadge({ level, showNew = false }) {
  const info = CONTRIB_LEVELS[level];
  if (!info) {
    return showNew ? <span className="badge contrib-badge NEW" title="Nouveau membre">🌱 Nouveau membre</span> : null;
  }
  return (
    <span className={`badge contrib-badge ${level}`} title={`Réputation communautaire : ${info.label}`}>
      {info.icon} {info.label}
    </span>
  );
}

export function RoleBadge({ role }) {
  if (!role || role === 'MEMBER') return null;
  return <span className={`role-badge ${role}`}>{ROLE_LABELS[role] || role}</span>;
}

export function VerifiedBadge({ status }) {
  if (status === 'VERIFIED') return <span className="badge green">✓ Pharmacie vérifiée</span>;
  if (status === 'PENDING') return <span className="badge warn">Vérification en cours</span>;
  if (status === 'SUSPENDED') return <span className="badge danger">Pharmacie suspendue</span>;
  return <span className="badge">Non vérifiée</span>;
}

export function Pagination({ page, limit, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  if (pages <= 1) return null;
  const nums = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 2) nums.push(i);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  return (
    <div className="pagination">
      <button onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label="Page précédente">‹</button>
      {nums.map((n, i) =>
        n === '…' ? <span key={i}>…</span> : (
          <button key={i} className={n === page ? 'active' : ''} onClick={() => onPage(n)}>{n}</button>
        )
      )}
      <button onClick={() => onPage(page + 1)} disabled={page >= pages} aria-label="Page suivante">›</button>
    </div>
  );
}

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={title}>
      <div className="modal" onClick={(e) => e.stopPropagation()} style={wide ? { maxWidth: 720 } : undefined}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">✕</button>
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
  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <div className="price-line">
            <span className="price-value">{formatPrice(report.price)}</span>
            <PriceTag priceType={report.priceType} />
          </div>
          {report.priceType === 'PROMOTIONAL' && <small className="muted">Prix promotionnel</small>}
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
            <span className="m">✓ {report.confirmations} confirmation(s)</span>
            <ProofBadge proof={report.proof} />
          </div>
        </div>
      </div>
      {report.distanceKm != null && <div className="help mt">À environ {report.distanceKm} km</div>}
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
  return <span className="badge demo">DONNÉE DE DÉMONSTRATION</span>;
}
