// Import des pharmacies réelles de l'annuaire public Ubipharm (voir pharmacies_data.js,
// généré depuis les 39 pages de l'annuaire, dédoublonné et rapproché des localités).
// Fiches PENDING non vérifiées (isDemo = 0) : le pharmacien peut revendiquer sa fiche
// pour la vérifier et la compléter. Idempotent : une fiche de même nom + même ville
// (hors démos) n'est pas réinsérée. À appeler dans une transaction (migration douce
// de db.js pour les bases existantes, transaction du seed pour les bases fraîches).
import { IMPORTED_PHARMACIES } from './pharmacies_data.js';

function descriptionFor(p) {
  const parts = [
    "Officine pharmaceutique — fiche importée de l'annuaire public Ubipharm, non vérifiée par MediList."
  ];
  if (p.manager) parts.push(`Pharmacien·ne responsable déclaré·e : ${p.manager}.`);
  parts.push('Merci de confirmer les informations avant déplacement.');
  parts.push('Vous gérez cette pharmacie ? Revendiquez cette fiche pour la vérifier et la compléter.');
  return parts.join(' ');
}

export function ensureImportedPharmacies(db, slugifyFn) {
  const normKey = (s) =>
    s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const cities = db.prepare('SELECT id, regionId, name FROM city').all();
  if (!cities.length) return 0; // base fraîche : le seed insérera les localités puis les pharmacies
  const cityByNorm = new Map(cities.map((c) => [normKey(c.name), c]));
  const existsByNameCity = db.prepare(
    'SELECT id FROM pharmacy WHERE name = ? AND cityId = ? AND isDemo = 0'
  );
  const slugTaken = db.prepare('SELECT id FROM pharmacy WHERE slug = ?');
  const insPharm = db.prepare(
    `INSERT INTO pharmacy (name, slug, regionId, cityId, phone, verificationStatus, description, isDemo)
     VALUES (?,?,?,?,?,'PENDING',?,0)`
  );
  const insVerif = db.prepare(
    "INSERT INTO pharmacy_verification (pharmacyId, status, verifiedAt) VALUES (?, 'PENDING', NULL)"
  );

  let added = 0;
  for (const p of IMPORTED_PHARMACIES) {
    const city = cityByNorm.get(normKey(p.city));
    if (!city) continue;
    if (existsByNameCity.get(p.name, city.id)) continue;
    const base = slugifyFn(p.name) || 'pharmacie';
    let slug = base;
    if (slugTaken.get(slug)) {
      const citySlug = slugifyFn(city.name);
      slug = `${base}-${citySlug}`;
      let n = 2;
      while (slugTaken.get(slug)) slug = `${base}-${citySlug}-${n++}`;
    }
    const id = Number(
      insPharm.run(p.name, slug, city.regionId, city.id, p.phone, descriptionFor(p)).lastInsertRowid
    );
    insVerif.run(id);
    added++;
  }
  return added;
}
