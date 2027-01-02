// Client API — appelle le backend MediList (cookie httpOnly + CSRF)
const BASE = '/api';

export function getCookie(name) {
  const m = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/[.$*|{}()[\]\\/+^]/g, '\\$&') + '=([^;]*)'));
  return m ? decodeURIComponent(m[1]) : '';
}

async function primeCsrf(force = false) {
  if (!force && getCookie('ml_csrf')) return;
  // Deux tentatives : tolère un premier échec (ex. fonction serverless en démarrage à froid)
  for (let i = 0; i < 2; i++) {
    try { await fetch(BASE + '/meta', { credentials: 'same-origin' }); } catch { /* on réessaie */ }
    if (getCookie('ml_csrf')) break;
  }
}

async function parseJson(res) {
  const text = await res.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return { error: text }; }
}

async function request(path, { method = 'GET', body, formData } = {}) {
  const doFetch = () => {
    const headers = {};
    const csrf = getCookie('ml_csrf');
    if (csrf) headers['x-csrf-token'] = csrf;
    let payload;
    if (formData) {
      payload = formData;
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    return fetch(BASE + path, { method, headers, body: payload, credentials: 'same-origin' });
  };

  if (method !== 'GET') await primeCsrf();
  let res = await doFetch();
  let data = await parseJson(res);

  // Récupération CSRF : si le serveur rejette le jeton (cookie absent, périmé ou divergent —
  // ex. premier chargement sur un hébergement serverless), on ré-amorce un jeton frais
  // et on réessaie la requête une seule fois, de façon transparente pour l'utilisateur.
  if (!res.ok && res.status === 403 && method !== 'GET' && String(data?.error || '').includes('CSRF')) {
    document.cookie = 'ml_csrf=; Path=/; Max-Age=0';
    await primeCsrf(true);
    res = await doFetch();
    data = await parseJson(res);
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || `Erreur ${res.status}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  get: (p) => request(p),
  post: (p, body) => request(p, { method: 'POST', body }),
  postForm: (p, formData) => request(p, { method: 'POST', formData }),
  put: (p, body) => request(p, { method: 'PUT', body }),
  del: (p, body) => request(p, { method: 'DELETE', body })
};

// --- Helpers d'affichage -----------------------------------------------------
// Langue courante (mémorisée par le fournisseur i18n sous 'ml-lang') :
// les libellés et formats suivent le choix FR/EN sans rechargement.
export function currentLang() {
  try {
    return localStorage.getItem('ml-lang') === 'en' ? 'en' : 'fr';
  } catch {
    return 'fr';
  }
}
function loc() {
  return currentLang() === 'en' ? 'en-GB' : 'fr-FR';
}
export function formatPrice(value) {
  if (value === null || value === undefined || isNaN(Number(value))) return '—';
  return Number(value).toLocaleString(loc()) + ' FCFA';
}

export function formatNumber(value) {
  return Number(value || 0).toLocaleString(loc());
}

export function timeAgo(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const min = Math.floor(diff / 60000);
  const en = currentLang() === 'en';
  if (min < 1) return en ? 'just now' : "à l'instant";
  if (min < 60) return en ? `${min} min ago` : `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return en ? `${h} h ago` : `il y a ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 30) return en ? `${d} d ago` : `il y a ${d} j`;
  const m = Math.floor(d / 30);
  if (m < 12) return en ? `${m} months ago` : `il y a ${m} mois`;
  return en ? `${Math.floor(m / 12)} year(s) ago` : `il y a ${Math.floor(m / 12)} an(s)`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return iso;
  }
}

export function freshnessInfo(key) {
  const en = currentLang() === 'en';
  return {
    recent: { label: en ? '● recent' : '● récent', cls: 'recent' },
    ancien: { label: en ? '● old' : '● ancien', cls: 'ancien' },
    verification: { label: en ? '● needs verification' : '● nécessite une vérification', cls: 'verification' }
  }[key] || { label: '—', cls: '' };
}

export function trustInfo(key) {
  const en = currentLang() === 'en';
  return {
    FORTE: { label: en ? 'High trust' : 'Forte confiance', cls: 'FORTE' },
    BONNE: { label: en ? 'Good trust' : 'Bonne confiance', cls: 'BONNE' },
    MODEREE: { label: en ? 'Moderate trust' : 'Confiance modérée', cls: 'MODEREE' },
    FAIBLE: { label: en ? 'Low trust' : 'Faible confiance', cls: 'FAIBLE' }
  }[key] || { label: en ? 'Not rated' : 'Non évalué', cls: 'FAIBLE' };
}

const ROLE_LABELS_FR = {
  MEMBER: 'Membre',
  TRUSTED_CONTRIBUTOR: 'Contributeur de confiance',
  HEALTH_PROFESSIONAL: 'Professionnel de santé vérifié',
  PHARMACY: 'Pharmacie',
  MODERATOR: 'Modérateur',
  ADMIN: 'Administrateur',
  SUPER_ADMIN: 'Super-admin'
};
const ROLE_LABELS_EN = {
  MEMBER: 'Member',
  TRUSTED_CONTRIBUTOR: 'Trusted contributor',
  HEALTH_PROFESSIONAL: 'Verified health professional',
  PHARMACY: 'Pharmacy',
  MODERATOR: 'Moderator',
  ADMIN: 'Administrator',
  SUPER_ADMIN: 'Super-admin'
};
export function roleLabels() {
  return currentLang() === 'en' ? ROLE_LABELS_EN : ROLE_LABELS_FR;
}
export function roleLabel(role) {
  return roleLabels()[role] || role;
}

const REASON_LABELS_FR = {
  FALSE_PRICE: 'Prix faux',
  OUTDATED_INFORMATION: 'Information obsolète',
  WRONG_MEDICINE: 'Mauvais médicament',
  WRONG_PHARMACY: 'Mauvaise pharmacie',
  SPAM: 'Spam',
  FRAUD: 'Fraude',
  HARASSMENT: 'Harcèlement',
  DANGEROUS_MEDICAL_CONTENT: 'Contenu médical dangereux',
  DUPLICATE: 'Doublon',
  OTHER: 'Autre'
};
const REASON_LABELS_EN = {
  FALSE_PRICE: 'False price',
  OUTDATED_INFORMATION: 'Outdated information',
  WRONG_MEDICINE: 'Wrong medicine',
  WRONG_PHARMACY: 'Wrong pharmacy',
  SPAM: 'Spam',
  FRAUD: 'Fraud',
  HARASSMENT: 'Harassment',
  DANGEROUS_MEDICAL_CONTENT: 'Dangerous medical content',
  DUPLICATE: 'Duplicate',
  OTHER: 'Other'
};
export function reasonLabels() {
  return currentLang() === 'en' ? REASON_LABELS_EN : REASON_LABELS_FR;
}
export function reasonLabel(key) {
  return reasonLabels()[key] || key;
}
export function reasonEntries() {
  return Object.entries(reasonLabels());
}
