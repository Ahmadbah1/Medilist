#!/usr/bin/env python3
"""Génère server/pharmacies_data.js à partir des batches Ubipharm (import_tmp/batch1..7.json).

Nettoyage : noms (variantes PHIE/PHCIE/PHARNACIE, annotations de gestion retirées,
parenthèse-ville redondante retirée), téléphones (seuls les numéros au format actuel
9 chiffres commençant par 6 ou 2 sont conservés), villes (rapprochement explicite
vers les localités MediList), exclusions des « relais » grossistes Ubipharm,
dédoublonnage en 3 clés : A) même nom+ville ; B) même responsable+téléphone
(ou même signature brute)+ville avec mot commun ; C) même responsable+ville
avec inclusion des mots significatifs des noms.
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

# --- Localités MediList (server/localities.js) + ajouts décidés pour l'import ---
EXISTING = [
    'Ngaoundéré', 'Garoua-Boulaï', 'Meiganga', 'Tibati', 'Tignère', 'Banyo', 'Mbé', 'Béka',
    'Kontcha', 'Dir', 'Galim-Tignère', 'Bankim', 'Nyambaka', 'Martap', 'Ngaoundal', 'Somié',
    'Yaoundé', 'Bafia', 'Mbalmayo', 'Obala', 'Okola', 'Mfou', 'Esse', 'Akonolinga', 'Ayos',
    'Nanga-Eboko', 'Monatele', "Sa'a", 'Ombessa', 'Ntui', 'Yoko', 'Mbandjock', 'Batchenga',
    'Evodoula', 'Ngoro', 'Minta', 'Bikok', 'Nkolafamba',
    'Bertoua', 'Batouri', 'Yokadouma', 'Lomié', 'Abong-Mbang', 'Doumé', 'Ngoyla', 'Bétaré-Oya',
    'Gari-Gombo', 'Mbang', 'Bélabo', 'Dimako', 'Mandjou', 'Messamena', 'Mindourou',
    'Nguelemendouka', 'Atok', 'Ketté', 'Angossas', 'Yès',
    'Maroua', 'Kaélé', 'Mora', 'Mokolo', 'Kousséri', 'Fotokol', 'Hilé-Alifa', 'Blangoua',
    'Makary', 'Waza', 'Tokombéré', 'Bourrha', 'Mindif', 'Moulvoudaye', 'Guidiguis', 'Maga',
    'Pouss', 'Limani', 'Doukoula', 'Bogo', 'Gazawa', 'Petté', 'Yagoua', 'Zandam',
    'Douala', 'Édéa', 'Nkongsamba', 'Yabassi', 'Manjo', 'Loum', 'Penja', 'Njombe-Penja',
    'Mouanko', 'Dizangué', 'Mbanga', 'Melong', 'Nkondjock', 'Baré-Bakem', 'Ébone', 'Yingui',
    'Udja', 'Somadép',
    'Garoua', 'Rey-Bouba', 'Lagdo', 'Figuil', 'Touboro', 'Tcholliré', 'Guider', 'Golombé',
    'Pitoa', 'Poli', 'Ngong', 'Touroua', 'Baschéo', 'Bibémi', 'Biou',
    'Bamenda', 'Kumbo', 'Wum', 'Nkambe', 'Mbengwi', 'Ndop', 'Bali', 'Santa', 'Bafut',
    'Fundong', 'Njinikom', 'Misaje', 'Belo', 'Ndu', 'Babessi', 'Batibo', 'Oku', 'Mbiyame',
    'Balikumbat', 'Bum',
    'Bafoussam', 'Bangangté', 'Dschang', 'Mbouda', 'Foumban', 'Foumbot', 'Bafang', 'Bandjoun',
    'Baham', 'Batcham', 'Bangou', 'Tonga', 'Kékem', 'Penka-Michel', 'Batié', 'Kouoptamo',
    'Galim', 'Baleng',
    'Ebolowa', 'Sangmélima', 'Djoum', 'Ambam', "Ma'an", 'Mengong', 'Oveng', 'Biwong-Bane',
    'Meyomessala', 'Zoétélé', 'Mvangan', 'Nkolmetet', 'Kribi', 'Campo', 'Bengbis', 'Ngoulemakong',
    'Buéa', 'Limbé', 'Kumba', 'Tiko', 'Muyuka', 'Mamfe', 'Ekondo-Titi', 'Isangele', 'Tombel',
    'Mbongé', 'Dikomé', 'Bamusso', 'Mundemba', 'Menji', 'Bangem', 'Konye', 'Owe', 'Bakassi',
]
# Localités réelles absentes des 188, ajoutées via server/localities.js pour rattacher les fiches
ADDED = {
    'CE': ['Boumnyebel', 'Ebebda', 'Éséka', 'Ngoumou', 'Nkoteng', 'Soa'],
    'OU': ['Babadjou', 'Bamendjou', 'Koutaba', 'Malentouen', 'Santchou'],
    'LT': ['Pouma'],
    'SU': ['Kyossi'],
    'SW': ['Mutengene'],
}
ALL_CITIES = EXISTING + [c for cs in ADDED.values() for c in cs]

# Fiches « relais » Ubipharm (dépôts de distribution, pas des officines de détail)
EXCLUDE_NAMES = {
    'RELAI BAFOUSSAM OUEST / YDE',
    'RELAIS SALVIA YDE/BAF',
    'TOURNEE RELAI2 PHCIE CENTRE GA',
}


def norm(s):
    s = unicodedata.normalize('NFD', (s or '').upper())
    s = ''.join(ch for ch in s if unicodedata.category(ch) != 'Mn')
    return re.sub(r'[\s-]+', ' ', s).strip()


CITY_BY_NORM = {norm(c): c for c in ALL_CITIES}

# Rapprochement explicite : ville brute normalisée -> nom canonique de localité
CITY_MAP = {
    'BALI NORD OUEST': 'Bali',
    'BALESSING': 'Penka-Michel',
    'BANSOA': 'Penka-Michel',
    'BITENG': 'Okola',
    'AWAE': 'Nkolafamba',
    'NKOABANG': 'Nkolafamba',
    'NKAPA SOUZA': 'Nkongsamba',
    'YASSA': 'Douala',
    'ODJA': 'Udja',
    'KOMETOU': 'Galim-Tignère',
    'GOUMOU': 'Ngoumou',
    'NGOUMOU': 'Ngoumou',
    'MUTENGUENE': 'Mutengene',
    'DJOMBE PENDJA': 'Njombe-Penja',
}

GESTION_RE = (r'\s+(NOUVELLE GESTION|NVLLE GESTION|NVELLE GESTION|NVLE GESTION|NO GESTION|'
              r'NLLE GESTIO|NOUVEL GEST|NOUVELLE GEST\.?)\s*$')


def clean_name(raw, city_norm=''):
    s = re.sub(r'\s+', ' ', (raw or '').upper()).strip()
    s = re.sub(r'\bPHARNACIE\b', 'PHARMACIE', s)
    s = re.sub(r'\bPHCIE\b', 'PHARMACIE', s)
    s = re.sub(r'\bPHIE\b', 'PHARMACIE', s)
    s = re.sub(r'\bSTE PHARMACIE\b', 'PHARMACIE STE', s)
    # annotations Ubipharm de changement de gestion (pas le nom public)
    s = re.sub(GESTION_RE, '', s)
    s = re.sub(r'\s+(NOUVELLE GESTION|NVLLE GESTION|NVELLE GESTION|NVLE GESTION|NO GESTION)\s+', ' ', s)
    # parenthèse finale : annotation de gestion ou ville redondante (« Standard Pharmacy (Limbe) »)
    m = re.search(r'\s*\(([^)]*)\)\s*$', s)
    if m:
        inside = norm(m.group(1))
        if 'GESTI' in inside or (city_norm and inside == city_norm):
            s = s[:m.start()].strip()
    s = re.sub(r"\bL ([AEIOUÉ])", r"L'\1", s)
    s = re.sub(r"\bD ([AEIOUÉ])", r"D'\1", s)
    s = s.replace('DSHANG', 'DSCHANG').replace('J0YEUSE', 'JOYEUSE').replace('PHARNACIE', 'PHARMACIE')
    acronyms = {'SARL', 'SARLU', 'LTD', 'RX', 'M&M'}
    out = []
    for w in s.split(' '):
        out.append(w if w in acronyms else w.title())
    return ' '.join(out).strip()


def clean_phone(raw):
    """Conserve uniquement les numéros mobiles (9 chiffres, commence par 6) et les
    fixes actuels (9 chiffres, commence par 2). Tout le reste = null (non fiable)."""
    if not raw:
        return None
    for seg in re.split(r'/', raw):
        d = re.sub(r'\D', '', seg)
        if len(d) == 9 and d[0] in '62':
            return f"+237 {d[:3]} {d[3:5]} {d[5:7]} {d[7:9]}"
    return None


def phone_signature(raw):
    """Signature brute du dernier segment chiffré (pour le dédoublonnage clé B)."""
    if not raw:
        return ''
    segs = [re.sub(r'\D', '', seg) for seg in re.split(r'/', raw)]
    segs = [s for s in segs if len(s) >= 7]
    return segs[-1] if segs else ''


STOPWORDS = {
    'PHARMACIE', 'PHARMACY', 'PHCIE', 'PHIE', 'DE', 'LA', 'LE', 'DU', 'DES', 'L', 'D',
    'STE', 'SAINT', 'SAINTE', 'SARL', 'SARLU', 'LTD', 'ET', 'AU', 'AUX', 'EN',
    'NVLLE', 'NVLE', 'NVELLE', 'NLLE', 'GESTION', 'GEST', 'NOUVELLE', 'NOUVEL', 'NO',
}


def key_words(name):
    return {w for w in re.findall(r'[A-Z0-9]+', norm(name)) if w not in STOPWORDS}


def name_key(name):
    n = norm(name)
    n = re.sub(r'\b(SARL|SARLU|LTD)\b', '', n)
    return re.sub(r'\s+', ' ', n).strip()


def main():
    rows = []
    for i in range(1, 8):
        p = ROOT / 'import_tmp' / f'batch{i}.json'
        data = json.loads(p.read_text(encoding='utf-8'))
        for r in data:
            rows.append((r + ['', '', '', ''])[:4])
    print(f"Fiches brutes : {len(rows)}")

    excluded = []
    unresolved = {}
    clean = []
    for raw_name, raw_manager, raw_city, raw_phone in rows:
        name_norm = norm(raw_name)
        if name_norm in EXCLUDE_NAMES or 'UBIPHARM' in norm(raw_manager) \
                or name_norm.startswith('TOURNEE RELAI'):
            excluded.append(raw_name)
            continue
        city_norm = norm(raw_city)
        city = CITY_MAP.get(city_norm) or CITY_BY_NORM.get(city_norm)
        if not city:
            unresolved[raw_city] = unresolved.get(raw_city, 0) + 1
            continue
        manager = re.sub(r'\s+', ' ', (raw_manager or '')).strip()
        phone_raw = raw_phone or ''
        # cas « PHIE MERVEILLES SARL MBALMAYO » : un numéro a été transcrit dans le champ responsable
        if manager and re.fullmatch(r'[\d\s/+-]+', manager) and re.sub(r'\D', '', manager):
            if not phone_raw:
                phone_raw = manager
            manager = ''
        phone = clean_phone(phone_raw)
        clean.append({
            'name': clean_name(raw_name, norm(city)),
            'city': city,
            'phone': phone,
            'manager': manager.title() if manager else '',
            '_telkey': phone or phone_signature(phone_raw),
        })
    if unresolved:
        print("VILLES NON RÉSOLUES :", unresolved)
        sys.exit(1)
    print(f"Exclues (relais Ubipharm) : {len(excluded)} {excluded}")
    print(f"Après nettoyage : {len(clean)}")

    def better(a, b):
        if bool(a['phone']) != bool(b['phone']):
            return a if a['phone'] else b
        if bool(a['manager']) != bool(b['manager']):
            return a if a['manager'] else b
        return a if len(a['name']) <= len(b['name']) else b

    def merge_into(dst, src):
        if not dst['phone'] and src['phone']:
            dst['phone'] = src['phone']
        if not dst['manager'] and src['manager']:
            dst['manager'] = src['manager']
        if not dst['_telkey']:
            dst['_telkey'] = src['_telkey']

    def find_match(rec):
        nk = name_key(rec['name'])
        for k in kept:
            if k['city'] == rec['city'] and name_key(k['name']) == nk:
                return k, 'A'
        rm = norm(rec['manager'])
        if rec['_telkey'] and rm:
            rw = key_words(rec['name'])
            for k in kept:
                if k['city'] == rec['city'] and k['_telkey'] == rec['_telkey'] \
                        and norm(k['manager']) == rm and (rw & key_words(k['name'])):
                    return k, 'B'
        if rm:
            rw = key_words(rec['name'])
            for k in kept:
                if k['city'] == rec['city'] and norm(k['manager']) == rm:
                    kw = key_words(k['name'])
                    if rw and kw and (rw <= kw or kw <= rw):
                        return k, 'C'
        return None, None

    kept = []
    fusions = []
    for rec in clean:
        existing, via = find_match(rec)
        if existing is None:
            kept.append(rec)
            continue
        win = better(existing, rec)
        loser = rec if win is existing else existing
        merge_into(win, loser)
        fusions.append((via, loser['name'], win['name'], win['city']))
        if win is rec:
            kept[kept.index(existing)] = rec

    print(f"Fusions (doublons retirés) : {len(fusions)}")
    for via, loser_name, win_name, city in fusions:
        print(f"  [{via}] {loser_name} → {win_name} ({city})")
    print(f"Fiches finales : {len(kept)}")
    nophone = sum(1 for r in kept if not r['phone'])
    print(f"Sans téléphone fiable : {nophone} / {len(kept)}")

    kept.sort(key=lambda r: (norm(r['city']), norm(r['name'])))
    lines = [
        '// Pharmacies réelles importées de l\'annuaire public Ubipharm (39 pages, fiches collectées',
        '// en décembre 2026, dédoublonnées et rapprochées des localités MediList).',
        '// Généré par import_tmp/gen_import.py — ne pas éditer à la main, régénérer depuis les batches.',
        '// Fiches PENDING non vérifiées (isDemo = 0) : le pharmacien peut revendiquer sa fiche.',
        '// phone : uniquement les numéros au format actuel (9 chiffres) — null sinon (à compléter).',
        'export const IMPORTED_PHARMACIES = [',
    ]
    for r in kept:
        lines.append('  ' + json.dumps(
            {'name': r['name'], 'city': r['city'], 'phone': r['phone'], 'manager': r['manager']},
            ensure_ascii=False) + ',')
    lines.append('];')
    out = ROOT / 'server' / 'pharmacies_data.js'
    out.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    print(f"Écrit : {out}")


if __name__ == '__main__':
    main()
