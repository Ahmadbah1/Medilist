// Aperçus sociaux (Open Graph) : les crawlers WhatsApp/Facebook n'exécutent
// pas le JavaScript — on injecte les balises og:* dans le HTML servi pour les
// fiches médicament/pharmacie/prix, avec le meilleur prix relevé en base.
// Repli silencieux vers la page SPA classique en cas d'erreur ou d'absence
// de build (développement) : l'application reste navigable quoi qu'il arrive.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { db } from './db.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST_INDEX = join(__dirname, '..', 'client', 'dist', 'index.html');

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function baseUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.get('host');
  return `${proto}://${host}`;
}

function medicineOg(id) {
  const med = db
    .prepare('SELECT commercialName, dosage, dosageUnit, activeIngredient FROM medicine WHERE id = ?')
    .get(id);
  if (!med) return null;
  const dose = med.dosage ? ` ${med.dosage}${med.dosageUnit || ''}` : '';
  const title = `${med.commercialName}${dose} — prix au Cameroun | MediList`;
  const best = db
    .prepare(
      `SELECT pr.price, p.name AS pharmacyName, c.name AS cityName
         FROM price_report pr
         LEFT JOIN pharmacy p ON p.id = pr.pharmacyId
         LEFT JOIN city c ON c.id = p.cityId
        WHERE pr.medicineId = ? AND pr.status = 'ACTIVE'
        ORDER BY pr.price ASC LIMIT 1`
    )
    .get(id);
  const desc = best
    ? `Meilleur prix relevé : ${Number(best.price).toLocaleString('fr-FR')} FCFA${best.pharmacyName ? ` chez ${best.pharmacyName}` : ''}${best.cityName ? ` (${best.cityName})` : ''}. Comparez les pharmacies et partagez vos relevés sur MediList.`
    : `${med.commercialName} : comparez les prix relevés par la communauté dans les pharmacies du Cameroun.`;
  return { title, desc };
}

function pharmacyOg(id) {
  const ph = db
    .prepare(
      `SELECT p.name, c.name AS cityName, r.name AS regionName
         FROM pharmacy p
         LEFT JOIN city c ON c.id = p.cityId
         LEFT JOIN region r ON r.id = p.regionId
        WHERE p.id = ?`
    )
    .get(id);
  if (!ph) return null;
  const place = ph.cityName ? ` à ${ph.cityName}` : ph.regionName ? ` (${ph.regionName})` : '';
  return {
    title: `${ph.name}${place} — MediList`,
    desc: `Fiche de la pharmacie ${ph.name}${place} : prix relevés par la communauté, horaires, photos et QR code sur MediList.`
  };
}

function priceOg(id) {
  const pr = db
    .prepare(
      `SELECT pr.price, pr.priceType, pr.availability, m.commercialName, p.name AS pharmacyName, c.name AS cityName
         FROM price_report pr
         JOIN medicine m ON m.id = pr.medicineId
         LEFT JOIN pharmacy p ON p.id = pr.pharmacyId
         LEFT JOIN city c ON c.id = p.cityId
        WHERE pr.id = ?`
    )
    .get(id);
  if (!pr) return null;
  return {
    title: `${pr.commercialName} à ${Number(pr.price).toLocaleString('fr-FR')} FCFA chez ${pr.pharmacyName || 'une pharmacie'} | MediList`,
    desc: `Relevé communautaire : ${pr.commercialName} à ${Number(pr.price).toLocaleString('fr-FR')} FCFA${pr.pharmacyName ? ` chez ${pr.pharmacyName}` : ''}${pr.cityName ? ` (${pr.cityName})` : ''} — ${pr.availability === 'AVAILABLE' ? 'en disponibilité' : 'disponibilité à vérifier'}. Détail et historique sur MediList.`
  };
}

export function seoMiddleware(req, res, next) {
  if (req.method !== 'GET') return next();
  const path = req.path || '';
  let kind = null;
  let id = null;
  let m = path.match(/^\/medicaments\/(\d+)$/);
  if (m) { kind = 'medicine'; id = m[1]; }
  if (!kind && (m = path.match(/^\/pharmacies\/(\d+)$/))) { kind = 'pharmacy'; id = m[1]; }
  if (!kind && (m = path.match(/^\/prix\/(\d+)$/))) { kind = 'price'; id = m[1]; }
  // Secours Vercel : la réécriture peut arriver avec ?_seo=...&id=...
  if (!kind && req.query && ['medicine', 'pharmacy', 'price'].includes(req.query._seo)) {
    kind = req.query._seo;
    id = String(req.query.id || '');
  }
  if (!kind || !/^\d+$/.test(String(id))) return next();
  try {
    if (!existsSync(DIST_INDEX)) return next();
    const og = kind === 'medicine' ? medicineOg(id) : kind === 'pharmacy' ? pharmacyOg(id) : priceOg(id);
    if (!og) return next();
    const base = baseUrl(req);
    const prefix = kind === 'medicine' ? '/medicaments/' : kind === 'pharmacy' ? '/pharmacies/' : '/prix/';
    const html = readFileSync(DIST_INDEX, 'utf8')
      .replace(/<meta property="og:title" content="[^"]*" ?\/?>/, `<meta property="og:title" content="${esc(og.title)}" />`)
      .replace(/<meta property="og:description" content="[^"]*" ?\/?>/, `<meta property="og:description" content="${esc(og.desc)}" />`)
      .replace(/<meta property="og:url" content="[^"]*" ?\/?>/, `<meta property="og:url" content="${esc(base + prefix + id)}" />`)
      .replace(/<meta property="og:image" content="[^"]*" ?\/?>/, `<meta property="og:image" content="${esc(base + '/icon-512.png')}" />`)
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(og.title)}</title>`);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=120');
    return res.send(html);
  } catch {
    return next();
  }
}
