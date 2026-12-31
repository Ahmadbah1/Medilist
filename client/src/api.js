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
export function formatPrice(value) {
  if (value === null || value === undefined || isNaN(Number(value))) return '—';
  return Number(value).toLocaleString('fr-FR') + ' FCFA';
}

export function formatNumber(value) {
  return Number(value || 0).toLocaleString('fr-FR');
}

export function timeAgo(iso) {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const min = Math.floor(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const d = Math.floor(h / 24);
  if (d < 30) return `il y a ${d} j`;
  const m = Math.floor(d / 30);
  if (m < 12) return `il y a ${m} mois`;
  return `il y a ${Math.floor(m / 12)} an(s)`;
}

export function formatDate(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return iso;
  }
}

export function freshnessInfo(key) {
  return {
    recent: { label: '● récent', cls: 'recent' },
    ancien: { label: '● ancien', cls: 'ancien' },
    verification: { label: '● nécessite une vérification', cls: 'verification' }
  }[key] || { label: '—', cls: '' };
}

export function trustInfo(key) {
  return {
    FORTE: { label: 'Forte confiance', cls: 'FORTE' },
    BONNE: { label: 'Bonne confiance', cls: 'BONNE' },
    MODEREE: { label: 'Confiance modérée', cls: 'MODEREE' },
    FAIBLE: { label: 'Faible confiance', cls: 'FAIBLE' }
  }[key] || { label: 'Non évalué', cls: 'FAIBLE' };
}

export const ROLE_LABELS = {
  MEMBER: 'Membre',
  TRUSTED_CONTRIBUTOR: 'Contributeur de confiance',
  HEALTH_PROFESSIONAL: 'Professionnel de santé vérifié',
  PHARMACY: 'Pharmacie',
  MODERATOR: 'Modérateur',
  ADMIN: 'Administrateur',
  SUPER_ADMIN: 'Super-admin'
};

export const REASON_LABELS = {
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
