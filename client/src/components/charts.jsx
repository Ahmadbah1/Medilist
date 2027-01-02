// Graphiques SVG légers (aucune librairie) : courbe + points, axes min/max,
// infobulle native au survol de chaque point. Réutilisé prix (fiche médicament)
// et statistiques d'administration.
import { useId } from 'react';

function fmtDate(ms) {
  return new Date(ms).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

// points : [{ t: timestamp ms, y: number, label: string (infobulle) }]
export function LineChart({ points = [], formatY = (v) => v, height = 240, ariaLabel = 'Graphique' }) {
  const gid = useId().replace(/[:]/g, '');
  if (!points.length) return null;
  const W = 720, H = height, padL = 64, padR = 14, padT = 14, padB = 34;
  const iw = W - padL - padR, ih = H - padT - padB;

  let tMin = Math.min(...points.map((p) => p.t)), tMax = Math.max(...points.map((p) => p.t));
  if (tMax === tMin) { tMin -= 86400000; tMax += 86400000; }
  const yVals = points.map((p) => p.y);
  let yMin = Math.min(...yVals), yMax = Math.max(...yVals);
  const yPad = (yMax - yMin) * 0.12 || Math.max(1, Math.abs(yMax) * 0.08);
  yMin -= yPad; yMax += yPad; if (yMin < 0) yMin = 0;

  const x = (t) => padL + ((t - tMin) / (tMax - tMin)) * iw;
  const y = (v) => padT + (1 - (v - yMin) / (yMax - yMin)) * ih;

  const sorted = [...points].sort((a, b) => a.t - b.t);
  const line = sorted.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.t).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
  const area = `${line} L${x(tMax).toFixed(1)},${(padT + ih).toFixed(1)} L${x(tMin).toFixed(1)},${(padT + ih).toFixed(1)} Z`;
  const minPoint = sorted.reduce((a, b) => (b.y < a.y ? b : a), sorted[0]);

  const gridVals = [yMin + (yMax - yMin) * 0.25, yMin + (yMax - yMin) * 0.5, yMin + (yMax - yMin) * 0.75];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="line-chart" role="img" aria-label={ariaLabel} preserveAspectRatio="none" style={{ width: '100%', height }}>
      <defs>
        <linearGradient id={`fill-${gid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--green)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--green)" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {gridVals.map((v, i) => (
        <g key={i}>
          <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} className="chart-grid" />
          <text x={padL - 8} y={y(v) + 4} textAnchor="end" className="chart-label">{formatY(Math.round(v))}</text>
        </g>
      ))}
      <path d={area} fill={`url(#fill-${gid})`} stroke="none" />
      {points.length > 1 && <path d={line} className="chart-line-path" />}
      {sorted.map((p, i) => (
        <g key={i}>
          <circle cx={x(p.t)} cy={y(p.y)} r={p === minPoint ? 6 : 4} className={p === minPoint ? 'chart-dot chart-dot-min' : 'chart-dot'}>
            <title>{p.label}</title>
          </circle>
          {p === minPoint && points.length > 1 && (
            <text x={x(p.t)} y={y(p.y) - 12} textAnchor="middle" className="chart-min-label">{formatY(p.y)}</text>
          )}
        </g>
      ))}
      <text x={padL} y={H - 10} className="chart-label">{fmtDate(tMin)}</text>
      <text x={W - padR} y={H - 10} textAnchor="end" className="chart-label">{fmtDate(tMax)}</text>
    </svg>
  );
}
