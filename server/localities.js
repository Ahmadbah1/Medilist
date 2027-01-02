// Localités du Cameroun par région (chefs-lieux de départements et principales communes).
// Source unique utilisée par le seed (nouvelles bases) ET par la migration douce de
// db.js (bases existantes : les localités manquantes sont ajoutées au démarrage).
// Les 10 capitales régionales du seed sont incluses : l'insertion est « si absent ».

export const LOCALITIES = {
  AD: [
    'Ngaoundéré', 'Garoua-Boulaï', 'Meiganga', 'Tibati', 'Tignère', 'Banyo', 'Mbé', 'Béka',
    'Kontcha', 'Dir', 'Galim-Tignère', 'Bankim', 'Nyambaka', 'Martap', 'Ngaoundal', 'Somié'
  ],
  CE: [
    'Yaoundé', 'Bafia', 'Mbalmayo', 'Obala', 'Okola', 'Mfou', 'Esse', 'Akonolinga', 'Ayos',
    'Nanga-Eboko', 'Monatele', "Sa'a", 'Ombessa', 'Ntui', 'Yoko', 'Mbandjock', 'Batchenga',
    'Evodoula', 'Ngoro', 'Minta', 'Bikok', 'Nkolafamba', 'Boumnyebel', 'Ebebda', 'Éséka', 'Ngoumou', 'Nkoteng', 'Soa'
  ],
  ES: [
    'Bertoua', 'Batouri', 'Yokadouma', 'Lomié', 'Abong-Mbang', 'Doumé', 'Ngoyla', 'Bétaré-Oya',
    'Gari-Gombo', 'Mbang', 'Bélabo', 'Dimako', 'Mandjou', 'Messamena', 'Mindourou',
    'Nguelemendouka', 'Atok', 'Ketté', 'Angossas', 'Yès'
  ],
  EN: [
    'Maroua', 'Kaélé', 'Mora', 'Mokolo', 'Kousséri', 'Fotokol', 'Hilé-Alifa', 'Blangoua',
    'Makary', 'Waza', 'Tokombéré', 'Bourrha', 'Mindif', 'Moulvoudaye', 'Guidiguis', 'Maga',
    'Pouss', 'Limani', 'Doukoula', 'Bogo', 'Gazawa', 'Petté', 'Yagoua', 'Zandam'
  ],
  LT: [
    'Douala', 'Édéa', 'Nkongsamba', 'Yabassi', 'Manjo', 'Loum', 'Penja', 'Njombe-Penja',
    'Mouanko', 'Dizangué', 'Mbanga', 'Melong', 'Nkondjock', 'Baré-Bakem', 'Ébone', 'Yingui',
    'Udja', 'Somadép', 'Pouma'
  ],
  NO: [
    'Garoua', 'Rey-Bouba', 'Lagdo', 'Figuil', 'Touboro', 'Tcholliré', 'Guider', 'Golombé',
    'Pitoa', 'Poli', 'Ngong', 'Touroua', 'Baschéo', 'Bibémi', 'Biou'
  ],
  NW: [
    'Bamenda', 'Kumbo', 'Wum', 'Nkambe', 'Mbengwi', 'Ndop', 'Bali', 'Santa', 'Bafut',
    'Fundong', 'Njinikom', 'Misaje', 'Belo', 'Ndu', 'Babessi', 'Batibo', 'Oku', 'Mbiyame',
    'Balikumbat', 'Bum'
  ],
  OU: [
    'Bafoussam', 'Bangangté', 'Dschang', 'Mbouda', 'Foumban', 'Foumbot', 'Bafang', 'Bandjoun',
    'Baham', 'Batcham', 'Bangou', 'Tonga', 'Kékem', 'Penka-Michel', 'Batié', 'Kouoptamo',
    'Galim', 'Baleng', 'Babadjou', 'Bamendjou', 'Koutaba', 'Malentouen', 'Santchou'
  ],
  SU: [
    'Ebolowa', 'Sangmélima', 'Djoum', 'Ambam', 'Ma\'an', 'Mengong', 'Oveng', 'Biwong-Bane',
    'Meyomessala', 'Zoétélé', 'Mvangan', 'Nkolmetet', 'Kribi', 'Campo', 'Bengbis', 'Ngoulemakong', 'Kyossi'
  ],
  SW: [
    'Buéa', 'Limbé', 'Kumba', 'Tiko', 'Muyuka', 'Mamfe', 'Ekondo-Titi', 'Isangele', 'Tombel',
    'Mbongé', 'Dikomé', 'Bamusso', 'Mundemba', 'Menji', 'Bangem', 'Konye', 'Owe', 'Bakassi', 'Mutengene'
  ]
};

// Insère les localités manquantes (par code région) — utilisé par la migration douce.
// Retourne le nombre de localités ajoutées.
export function ensureLocalities(db, slugifyFn) {
  const regionByCode = new Map(db.prepare('SELECT id, code FROM region').all().map((r) => [r.code, r.id]));
  if (!regionByCode.size) return 0; // base fraîche : le seed insérera tout
  const exists = db.prepare('SELECT id FROM city WHERE regionId = ? AND name = ?');
  const ins = db.prepare('INSERT INTO city (regionId, name, slug, latitude, longitude) VALUES (?,?,?,?,?)');
  let added = 0;
  for (const [code, names] of Object.entries(LOCALITIES)) {
    const regionId = regionByCode.get(code);
    if (!regionId) continue;
    for (const name of names) {
      if (!exists.get(regionId, name)) {
        ins.run(regionId, name, slugifyFn(name), null, null);
        added++;
      }
    }
  }
  return added;
}
