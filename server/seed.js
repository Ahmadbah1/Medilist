// Données de démonstration — CLAIREMENT IDENTIFIÉES comme fictives.
// Aucun prix réel n'est inventé : toutes les entités portent isDemo = 1.
import { db, now, transaction, normalizeText, slugify } from './db.js';
import { hashPassword } from './middleware/auth.js';
import { LOCALITIES } from './localities.js';
import { ensureImportedPharmacies } from './import_pharmacies.js';
import { recalculateTrustScore, recalculateReputation } from './trust.js';

export function isSeeded() {
  const row = db.prepare("SELECT value FROM config WHERE key = 'seed_version'").get();
  return !!row;
}

export function seed() {
  if (isSeeded()) return false;
  transaction(() => {
    db.prepare("INSERT INTO config (key, value) VALUES ('seed_version','1')").run();

    // --- Régions (10) ---
    const regions = [
      ['Adamaoua', 'AD'], ['Centre', 'CE'], ['Est', 'ES'], ['Extrême-Nord', 'EN'],
      ['Littoral', 'LT'], ['Nord', 'NO'], ['Nord-Ouest', 'NW'], ['Ouest', 'OU'],
      ['Sud', 'SU'], ['Sud-Ouest', 'SW']
    ];
    const insRegion = db.prepare('INSERT INTO region (name, code) VALUES (?,?)');
    const regionId = {};
    for (const [name, code] of regions) regionId[code] = Number(insRegion.run(name, code).lastInsertRowid);

    // --- Villes ---
    const cities = [
      ['Yaoundé', 'CE', 3.848, 11.502], ['Douala', 'LT', 4.051, 9.704],
      ['Garoua', 'NO', 9.302, 13.394], ['Bamenda', 'NW', 5.963, 10.159],
      ['Bafoussam', 'OU', 5.478, 10.417], ['Maroua', 'EN', 10.591, 14.321],
      ['Ngaoundéré', 'AD', 7.321, 13.581], ['Bertoua', 'ES', 4.577, 13.684],
      ['Buea', 'SW', 4.146, 9.242], ['Ebolowa', 'SU', 2.900, 11.150]
    ];
    const insCity = db.prepare('INSERT INTO city (regionId, name, slug, latitude, longitude) VALUES (?,?,?,?,?)');
    const cityId = {};
    for (const [name, code, lat, lng] of cities) cityId[name] = Number(insCity.run(regionId[code], name, slugify(name), lat, lng).lastInsertRowid);

    // Toutes les localités du Cameroun (menus déroulants : profil, pharmacies…)
    const insertedNames = new Set(cities.map(([n]) => n));
    for (const [code, names] of Object.entries(LOCALITIES)) {
      for (const name of names) {
        if (insertedNames.has(name)) continue;
        insertedNames.add(name);
        cityId[name] = Number(insCity.run(regionId[code], name, slugify(name), null, null).lastInsertRowid);
      }
    }

    // --- Quartiers ---
    const neighborhoods = [
      ['Bastos', 'Yaoundé', 3.880, 11.510], ['Biyem-Assi', 'Yaoundé', 3.860, 11.510],
      ['Nlongkak', 'Yaoundé', 3.870, 11.500], ['Bonanjo', 'Douala', 4.055, 9.690],
      ['Akwa', 'Douala', 4.060, 9.700], ['Deïdo', 'Douala', 4.070, 9.710],
      ['Centre-Ville', 'Garoua', 9.300, 13.390], ['Commercial', 'Bamenda', 5.960, 10.160],
      ['Fouda', 'Bafoussam', 5.480, 10.420], ['Domayo', 'Maroua', 10.590, 14.320],
      ['Ville', 'Ngaoundéré', 7.320, 13.580], ['Ville', 'Bertoua', 4.580, 13.680],
      ['Muea', 'Buea', 4.150, 9.240], ['Mvog-Betsi', 'Ebolowa', 2.900, 11.150]
    ];
    const insNb = db.prepare('INSERT INTO neighborhood (cityId, name, slug, latitude, longitude) VALUES (?,?,?,?,?)');
    const nbId = {};
    for (const [name, city, lat, lng] of neighborhoods) {
      nbId[`${city}|${name}`] = Number(insNb.run(cityId[city], name, slugify(name), lat, lng).lastInsertRowid);
    }

    // --- Catégories ---
    const categories = ['Antalgiques', 'Antibiotiques', 'Anti-inflammatoires', 'Digestif', 'Diabète', 'Antipaludiques', 'Vitamines', 'Respiratoire'];
    const insCat = db.prepare('INSERT INTO medicine_category (name, slug) VALUES (?,?)');
    const catId = {};
    for (const c of categories) catId[c] = Number(insCat.run(c, slugify(c)).lastInsertRowid);

    // --- Médicaments ---
    const medicines = [
      ['Paracétamol', 'Paracétamol', 500, 'mg', 'comprimé', 10, 'boîte', 'Démopharm', catId['Antalgiques'], 1, ['doliprane', 'dalagan']],
      ['Paracétamol', 'Paracétamol', 500, 'mg', 'comprimé', 100, 'boîte', 'Démopharm', catId['Antalgiques'], 1, ['doliprane 100']],
      ['Amoxicilline', 'Amoxicilline', 500, 'mg', 'gélule', 12, 'boîte', 'Démopharm', catId['Antibiotiques'], 1, ['amoxil']],
      ['Ibuprofène', 'Ibuprofène', 400, 'mg', 'comprimé', 20, 'boîte', 'Démopharm', catId['Anti-inflammatoires'], 1, ['advil', 'nurofen']],
      ['Oméprazole', 'Oméprazole', 20, 'mg', 'gélule', 14, 'boîte', 'Démopharm', catId['Digestif'], 1, ['lorsoprazole']],
      ['Metformine', 'Metformine', 500, 'mg', 'comprimé', 30, 'boîte', 'Démopharm', catId['Diabète'], 1, ['glucophage']],
      ['Ciprofloxacine', 'Ciprofloxacine', 500, 'mg', 'comprimé', 10, 'boîte', 'Démopharm', catId['Antibiotiques'], 1, ['ciflox']],
      ['Artésunate-Amodiaquine', 'Artésunate + Amodiaquine', 60, 'mg', 'comprimé', 6, 'boîte', 'Démopharm', catId['Antipaludiques'], 1, ['coartem']],
      ['Vitamine C', 'Acide ascorbique', 1000, 'mg', 'comprimé effervescent', 20, 'tube', 'Démopharm', catId['Vitamines'], 0, ['vitamine c']],
      ['Salbutamol', 'Salbutamol', 100, 'µg/dose', 'spray', 200, 'doses', 'Démopharm', catId['Respiratoire'], 0, ['ventoline']]
    ];
    const insMed = db.prepare(
      `INSERT INTO medicine (commercialName, activeIngredient, dosage, dosageUnit, pharmaceuticalForm, packageQuantity, packageUnit,
        manufacturer, categoryId, isGeneric, description, status, isDemo, createdAt, updatedAt)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,'ACTIVE',1,?,?)`
    );
    const insAlias = db.prepare('INSERT INTO medicine_alias (medicineId, alias, normalizedAlias) VALUES (?,?,?)');
    const medId = [];
    for (const m of medicines) {
      const [name, ingredient, dosage, unit, form, qty, pkgUnit, manufacturer, cat, generic, aliases] = m;
      const id = Number(insMed.run(name, ingredient, dosage, unit, form, qty, pkgUnit, manufacturer, cat, generic,
        `${name} ${dosage}${unit} ${form} — DONNÉE DE DÉMONSTRATION`, now(), now()).lastInsertRowid);
      medId.push(id);
      for (const a of aliases) insAlias.run(id, a, normalizeText(a));
    }

    // --- Pharmacies de démonstration ---
    const pharmacies = [
      ['Pharmacie Démo Bastos', 'Bastos, face ambassade', 'Yaoundé', 'Bastos', 'VERIFIED', '+237 699 000 001'],
      ['Pharmacie Démo Bonanjo', 'Avenue de la République', 'Douala', 'Bonanjo', 'VERIFIED', '+237 699 000 002'],
      ['Pharmacie Démo Biyem-Assi', 'Carrefour Villa', 'Yaoundé', 'Biyem-Assi', 'PENDING', '+237 699 000 003'],
      ['Pharmacie Démo Akwa', 'Rue Lucien Mermo', 'Douala', 'Akwa', 'VERIFIED', '+237 699 000 004'],
      ['Pharmacie Démo Ngaoundéré', 'Avenue de la Liberté', 'Ngaoundéré', 'Ville', 'PENDING', '+237 699 000 005']
    ];
    const insPharm = db.prepare(
      `INSERT INTO pharmacy (name, slug, address, regionId, cityId, neighborhoodId, phone, latitude, longitude,
        openingHours, verificationStatus, description, isDemo, createdAt, updatedAt)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`
    );
    const pharmId = [];
    for (const [name, address, city, nb, status, phone] of pharmacies) {
      const cityRow = db.prepare('SELECT * FROM city WHERE name = ?').get(city);
      const nbRow = db.prepare('SELECT * FROM neighborhood WHERE cityId = ? AND name = ?').get(cityRow.id, nb);
      const id = Number(insPharm.run(
        name, slugify(name) + '-demo', address, cityRow.regionId, cityRow.id, nbRow?.id || null, phone,
        nbRow?.latitude || cityRow.latitude, nbRow?.longitude || cityRow.longitude,
        'Lun-Sam 08:00-20:00', status, 'Pharmacie fictive — DONNÉE DE DÉMONSTRATION', now(), now()
      ).lastInsertRowid);
      pharmId.push(id);
      db.prepare('INSERT INTO pharmacy_verification (pharmacyId, status, verifiedAt, createdAt) VALUES (?,?,?,?)')
        .run(id, status, status === 'VERIFIED' ? now() : null, now());
    }

    // --- Pharmacies réelles importées (annuaire Ubipharm, PENDING non vérifiées, isDemo = 0) ---
    ensureImportedPharmacies(db, slugify);

    // --- Utilisateurs de démonstration (mot de passe identique, documenté) ---
    const demoPassword = 'demo12345';
    const users = [
      ['superadmin', 'superadmin@medilist-demo.cm', 'SUPER_ADMIN'],
      ['admin', 'admin@medilist-demo.cm', 'ADMIN'],
      ['moderator', 'moderator@medilist-demo.cm', 'MODERATOR'],
      ['pharmacienne', 'pharmacienne@medilist-demo.cm', 'PHARMACY'],
      ['drkamga', 'drkamga@medilist-demo.cm', 'HEALTH_PROFESSIONAL'],
      ['trustedcontributor', 'trusted@medilist-demo.cm', 'TRUSTED_CONTRIBUTOR'],
      ['member', 'member@medilist-demo.cm', 'MEMBER'],
      ['member2', 'member2@medilist-demo.cm', 'MEMBER'],
      ['member3', 'member3@medilist-demo.cm', 'MEMBER']
    ];
    const insUser = db.prepare(
      `INSERT INTO users (username, email, passwordHash, role, status, reputationScore, emailVerified, bio, isDemo, createdAt, updatedAt)
       VALUES (?,?,?,?, 'ACTIVE', 0, 1, ?, 1, ?, ?)`
    );
    const userId = {};
    for (const [username, email, role] of users) {
      userId[username] = Number(insUser.run(username, email, hashPassword(demoPassword), role,
        `Compte de démonstration (${role}) — DONNÉE DE DÉMONSTRATION`, now(), now()).lastInsertRowid);
      db.prepare('INSERT INTO user_reputation (userId) VALUES (?)').run(userId[username]);
    }
    // Lien pharmacie <-> pharmacienne
    db.prepare("INSERT INTO pharmacy_member (pharmacyId, userId, role, status) VALUES (?,?,'OWNER','ACTIVE')")
      .run(pharmId[0], userId['pharmacienne']);
    for (const u of Object.keys(userId)) recalculateReputation(userId[u]);

    // --- Relevés de prix fictifs ---
    const pricePlans = [
      // [medicineIndex, pharmacyIndex, author, price, daysAgo, priceType, availability]
      [0, 0, 'member', 500, 2, 'REGULAR', 'AVAILABLE'],
      [0, 1, 'member2', 650, 5, 'REGULAR', 'AVAILABLE'],
      [0, 2, 'trustedcontributor', 750, 1, 'PROMOTIONAL', 'AVAILABLE'],
      [0, 3, 'member', 800, 20, 'REGULAR', 'AVAILABLE'],
      [0, 4, 'member3', 900, 45, 'REGULAR', 'UNAVAILABLE'],
      [1, 0, 'trustedcontributor', 2500, 3, 'REGULAR', 'AVAILABLE'],
      [1, 1, 'member2', 3000, 10, 'REGULAR', 'AVAILABLE'],
      [2, 0, 'drkamga', 2000, 4, 'REGULAR', 'AVAILABLE'],
      [2, 3, 'member', 2400, 15, 'REGULAR', 'AVAILABLE'],
      [3, 1, 'member2', 1200, 6, 'PROMOTIONAL', 'AVAILABLE'],
      [3, 4, 'member3', 1500, 30, 'REGULAR', 'UNKNOWN'],
      [4, 0, 'member', 1800, 8, 'REGULAR', 'AVAILABLE'],
      [4, 2, 'trustedcontributor', 2200, 12, 'REGULAR', 'AVAILABLE'],
      [5, 0, 'member2', 1600, 7, 'REGULAR', 'AVAILABLE'],
      [5, 3, 'member', 1750, 25, 'REGULAR', 'AVAILABLE'],
      [6, 1, 'drkamga', 2800, 9, 'REGULAR', 'AVAILABLE'],
      [7, 0, 'member3', 2500, 5, 'PROMOTIONAL', 'AVAILABLE'],
      [7, 4, 'member', 3200, 40, 'REGULAR', 'AVAILABLE'],
      [8, 2, 'member2', 1500, 11, 'REGULAR', 'AVAILABLE'],
      [9, 1, 'trustedcontributor', 3500, 6, 'REGULAR', 'AVAILABLE']
    ];
    const insPrice = db.prepare(
      `INSERT INTO price_report (medicineId, pharmacyId, authorId, price, currency, packageQuantity, availability, priceType,
        observedAt, proofId, status, trustScore, isDemo, createdAt, updatedAt)
       VALUES (?,?,?,?, 'XAF', ?,?,?,?, NULL,'ACTIVE',0,1,?,?)`
    );
    const priceIds = [];
    for (const [mi, pi, author, price, daysAgo, priceType, availability] of pricePlans) {
      const observed = new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 19).replace('T', ' ');
      const pkg = db.prepare('SELECT packageQuantity FROM medicine WHERE id = ?').get(medId[mi])?.packageQuantity ?? null;
      const id = Number(insPrice.run(medId[mi], pharmId[pi], userId[author], price, pkg, availability, priceType, observed, observed, observed).lastInsertRowid);
      priceIds.push(id);
    }

    // --- Confirmations (jamais par l'auteur du relevé) ---
    const insConfirm = db.prepare('INSERT OR IGNORE INTO price_confirmation (priceReportId, userId, weight, createdAt) VALUES (?,?,?,?)');
    const weights = { member: 1, member2: 1, member3: 1, trustedcontributor: 1.8, drkamga: 1.8, moderator: 1.5, admin: 1.5, pharmacienne: 1.2 };
    for (let i = 0; i < priceIds.length; i++) {
      const report = db.prepare('SELECT * FROM price_report WHERE id = ?').get(priceIds[i]);
      const confirmerPool = ['member', 'member2', 'member3', 'trustedcontributor', 'drkamga', 'moderator']
        .filter((u) => userId[u] !== report.authorId);
      const count = 1 + (i % 5); // 1 à 5 confirmations
      for (let j = 0; j < count; j++) {
        const u = confirmerPool[(i + j) % confirmerPool.length];
        if (userId[u] === report.authorId) continue;
        insConfirm.run(priceIds[i], userId[u], weights[u] || 1, now());
      }
    }
    for (const id of priceIds) recalculateTrustScore(id, { actorId: userId['admin'], trigger: 'SEED' });

    // --- Publications de démonstration ---
    const insPost = db.prepare(
      `INSERT INTO post (authorId, title, content, medicineId, priceReportId, type, status, isDemo, createdAt, updatedAt)
       VALUES (?,?,?,?,?,?, 'PUBLISHED',1,?,?)`
    );
    const posts = [
      ['member', 'Prix du Paracétamol à Bastos', 'J\'ai relevé 500 FCFA en boîte de 10 à la Pharmacie Démo Bastos. Quelqu\'un pour confirmer ? DONNÉE DE DÉMONSTRATION.', medId[0], priceIds[0], 'PRICE_REPORT'],
      ['trustedcontributor', 'Question : disponibilité de l\'Amoxicilline', 'Des pharmacies de Yaoundé ont-elles encore l\'Amoxicilline 500 mg ? DONNÉE DE DÉMONSTRATION.', medId[2], null, 'QUESTION'],
      ['drkamga', 'Rappel sur l\'automédication', 'Les prix partagés ici sont informatifs. Toute prescription doit passer par un professionnel de santé. DONNÉE DE DÉMONSTRATION.', null, null, 'DISCUSSION'],
      ['member2', 'Promotion Vitamine C à Biyem-Assi', 'Promotion repérée : 1500 FCFA le tube de 20. DONNÉE DE DÉMONSTRATION.', medId[8], null, 'ALERT']
    ];
    const postIds = [];
    for (const p of posts) {
      postIds.push(Number(insPost.run(userId[p[0]], p[1], p[2], p[3], p[4], p[5], now(), now()).lastInsertRowid));
    }
    const insComment = db.prepare(
      "INSERT INTO comment (postId, authorId, parentCommentId, content, status, createdAt, updatedAt) VALUES (?,?,?,?,'PUBLISHED',?,?)"
    );
    insComment.run(postIds[0], userId['member2'], null, 'Confirmé, je l\'ai vu au même prix cette semaine. DONNÉE DE DÉMONSTRATION.', now(), now());
    insComment.run(postIds[0], userId['trustedcontributor'], null, 'Prix cohérent avec les autres pharmacies du quartier. DONNÉE DE DÉMONSTRATION.', now(), now());
    insComment.run(postIds[1], userId['member'], null, 'Disponible à Bonanjo la semaine dernière. DONNÉE DE DÉMONSTRATION.', now(), now());

    // --- Votes de démonstration ---
    const insVote = db.prepare('INSERT OR IGNORE INTO post_vote (postId, userId, type) VALUES (?,?,\'UPVOTE\')');
    for (const pid of postIds) {
      for (const u of ['member', 'member2', 'trustedcontributor', 'drkamga']) {
        if (db.prepare('SELECT authorId FROM post WHERE id=?').get(pid).authorId !== userId[u]) insVote.run(pid, userId[u]);
      }
    }
  });
  return true;
}

// Exécution directe : node server/seed.js
if (import.meta.url === `file://${process.argv[1]}`) {
  const result = seed();
  console.log(result ? 'Données de démonstration créées.' : 'Données déjà présentes.');
}
