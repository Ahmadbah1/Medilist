// MediList — tests bout-en-bout (auth, prix, confirmation, communauté, modération, permissions)
// Démarre un serveur isolé sur une base SQLite temporaire, exécute les assertions, puis l'arrête.
// Usage : npm test   (ou : node tests/e2e.js)   — variables : E2E_PORT (défaut 3199)

import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';
import { createServer as createHttpsServer } from 'node:https';
import selfsigned from 'selfsigned';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PORT = Number(process.env.E2E_PORT || 3199);
const BASE = `http://127.0.0.1:${PORT}/api`;
const tmp = mkdtempSync(join(tmpdir(), 'medilist-test-'));
const dbPath = join(tmp, 'test.db');
// Stub local des endpoints Google OAuth (token + userinfo) pour les tests :
// aucun appel réseau externe, le serveur de test est configuré pour l'utiliser.
const GOOGLE_STUB_PORT = PORT + 77;
const googleStub = createServer((req, res) => {
  res.setHeader('content-type', 'application/json');
  if (req.method === 'POST' && req.url === '/token') {
    res.end(JSON.stringify({ access_token: 'jeton-test-google', token_type: 'Bearer', expires_in: 3600 }));
    return;
  }
  if (req.method === 'GET' && req.url === '/userinfo') {
    res.end(JSON.stringify({ sub: 'google-sub-test-1', email: 'oauth.personne@gmail.com', name: 'OAuth Personne', email_verified: true }));
    return;
  }
  res.statusCode = 404;
  res.end('{}');
});
await new Promise((r) => googleStub.listen(GOOGLE_STUB_PORT, '127.0.0.1', r));

// Clés VAPID éphémères générées à chaque exécution (aucun secret commité) :
// le serveur de test reçoit la clé publique/privée pour les tests push.
const vapidTest = createRequire(import.meta.url)('web-push').generateVAPIDKeys();


let passed = 0;
let failed = 0;
function check(name, cond, detail = '') {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name} ${detail ? '— ' + detail : ''}`); }
}

// Petit client HTTP avec cookies (double-submit CSRF comme le navigateur)
class Client {
  constructor(base = BASE) { this.cookies = new Map(); this.base = base; }
  cookieHeader() { return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; '); }
  storeCookies(res) {
    const set = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [res.headers.get('set-cookie') || ''];
    for (const c of set) {
      if (!c) continue;
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (i > 0) {
        const name = pair.slice(0, i).trim();
        const value = pair.slice(i + 1).trim();
        if (value === '' || /Max-Age=0/i.test(c)) this.cookies.delete(name);
        else this.cookies.set(name, value);
      }
    }
  }
  async raw(method, path, { body, form } = {}) {
    if (method !== 'GET' && !this.cookies.get('ml_csrf')) await this.raw('GET', '/meta');
    const headers = {};
    const csrf = this.cookies.get('ml_csrf');
    if (csrf && method !== 'GET') headers['x-csrf-token'] = csrf;
    const cookie = this.cookieHeader();
    if (cookie) headers.cookie = cookie;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(this.base + path, { method, headers, body: payload });
    this.storeCookies(res);
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { json = { raw: text }; }
    return { status: res.status, json, headers: res.headers, text };
  }
  get(p) { return this.raw('GET', p); }
  post(p, body = {}) { return this.raw('POST', p, { body }); }
  put(p, body = {}) { return this.raw('PUT', p, { body }); }
  del(p, body) { return this.raw('DELETE', p, body !== undefined ? { body } : {}); }
  postForm(p, form) { return this.raw('POST', p, { form }); }
}

const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001e221b7460000000049454e44ae426082',
  'hex'
);

async function loginAs(username, password = 'demo12345') {
  const c = new Client();
  const r = await c.post('/auth/login', { identifier: username, password });
  if (r.status !== 200) throw new Error(`login ${username} -> ${r.status} ${JSON.stringify(r.json)}`);
  return { client: c, user: r.json.user };
}

async function waitHealth(proc, port = PORT) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (r.ok) return true;
    } catch { /* pas encore prêt */ }
    if (proc.exitCode !== null) return false;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

const proc = spawn(process.execPath, ['server/index.js'], {
  cwd: join(process.cwd()),
  env: { ...process.env, PORT: String(PORT), MEDILIST_DB: dbPath, NODE_ENV: 'test', SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '', GOOGLE_CLIENT_ID: 'test-client-id', GOOGLE_CLIENT_SECRET: 'test-client-secret', GOOGLE_TOKEN_URL: `http://127.0.0.1:${GOOGLE_STUB_PORT}/token`, GOOGLE_USERINFO_URL: `http://127.0.0.1:${GOOGLE_STUB_PORT}/userinfo`, APP_URL: '', VAPID_PUBLIC_KEY: vapidTest.publicKey, VAPID_PRIVATE_KEY: vapidTest.privateKey, VAPID_SUBJECT: 'mailto:test@medilist.test', NODE_TLS_REJECT_UNAUTHORIZED: '0' },
  stdio: ['ignore', 'pipe', 'pipe']
});
let serverLog = '';
proc.stdout.on('data', (d) => { serverLog += d; });
proc.stderr.on('data', (d) => { serverLog += d; });

try {
  const up = await waitHealth(proc);
  check('serveur démarré (base temporaire, seed démo)', up, serverLog.slice(-500));
  if (!up) throw new Error('Serveur indisponible');

  const visitor = new Client();

  console.log('\n[Auth]');
  let r = await visitor.get('/meta');
  check('GET /api/meta -> demoMode', r.status === 200 && r.json.demoMode === true, JSON.stringify(r.json));
  check('cookie CSRF émis sur lecture sûre', visitor.cookies.has('ml_csrf'));

  const suffix = String(Date.now()).slice(-6);
  const testUserClient = new Client();
  r = await testUserClient.post('/auth/register', {
    username: `testeur${suffix}`, email: `testeur${suffix}@example.com`, phone: '+237612345678', password: 'testpass123', consent: true
  });
  check('inscription -> 201 MEMBER', r.status === 201 && r.json.user?.role === 'MEMBER', JSON.stringify(r.json));
  const testUserId = r.json.user?.id;

  const bad = new Client();
  r = await bad.post('/auth/login', { identifier: 'member', password: 'mauvais' });
  check('mauvais mot de passe -> 401', r.status === 401);

  const { client: member, user: memberUser } = await loginAs('member');
  const { client: member2 } = await loginAs('member2');
  const { client: pharmacienne } = await loginAs('pharmacienne');
  const { client: moderator } = await loginAs('moderator');
  const { client: admin } = await loginAs('admin');
  const { client: superadmin } = await loginAs('superadmin');
  check('connexions démo (member, pharmacienne, modérateur, admin, super-admin)', !!memberUser);

  r = await visitor.post('/auth/forgot-password', { email: 'member@medilist-demo.cm' });
  check('mot de passe oublié -> jeton démo renvoyé (mode démo)', r.status === 200 && !!r.json.devToken);
  if (r.json.devToken) {
    const resetClient = new Client();
    const rr = await resetClient.post('/auth/reset-password', { token: r.json.devToken, password: 'newpass12345' });
    check('réinitialisation -> 200', rr.status === 200);
    const relogin = new Client();
    const rl = await relogin.post('/auth/login', { identifier: 'member', password: 'newpass12345' });
    check('connexion avec le nouveau mot de passe -> 200', rl.status === 200);
    await relogin.post('/auth/change-password', { current: 'newpass12345', next: 'demo12345' });
    // Le changement de mot de passe invalide les autres sessions (tokenVersion) :
    // la session `member` principale est réalignée sur la session fraîche réémise.
    member.cookies = new Map(relogin.cookies);
  }
  await new Promise((r) => setTimeout(r, 200));
  check('sans SMTP : lien de réinitialisation journalisé ([mail:stub])', serverLog.includes('[mail:stub]'));

  console.log('\n[Médicaments / recherche]');
  r = await visitor.get('/medicines?q=parac%C3%A9tamol');
  check('recherche accentuée « paracétamol »', r.status === 200 && r.json.medicines.some((m) => m.id === 1), JSON.stringify(r.json).slice(0, 200));
  r = await visitor.get('/medicines?q=DOLIPRANE');
  check('recherche par alias (DOLIPRANE)', r.status === 200 && r.json.total >= 1);
  r = await visitor.get('/medicines/1');
  const prices = r.json.prices || [];
  check('fiche médicament : prix triés croissants par défaut', prices.every((p, i) => i === 0 || prices[i - 1].price <= p.price), prices.map((p) => p.price).join(','));
  check('fiche médicament : statistiques réelles (min/médiane/max)', r.json.stats?.min === 500);

  r = await visitor.get('/geography/regions');
  check('10 régions du Cameroun', r.json.regions?.length === 10, String(r.json.regions?.length));
  r = await visitor.get('/stats');
  check('statistiques publiques (régions=10, pharmacies>0)', r.json.stats?.regions === 10 && r.json.stats?.pharmacies > 0);

  // --- GPS : pharmacies « autour de moi » (coords de Bastos, Yaoundé) ---
  r = await visitor.get('/pharmacies?lat=3.880&lng=11.510&limit=60');
  const near = r.json.pharmacies || [];
  check('GPS : distanceKm numérique présent', r.status === 200 && near.length > 0 && near.every((p) => p.distanceKm == null || typeof p.distanceKm === 'number'), near.map((p) => p.distanceKm).join(','));
  check('GPS : tri par distance croissante', near.every((p, i) => i === 0 || (near[i - 1].distanceKm ?? Infinity) <= (p.distanceKm ?? Infinity)));
  check('GPS : la pharmacie de Bastos est la plus proche', near[0]?.name?.includes('Bastos') && near[0].distanceKm === 0, `${near[0]?.name} (${near[0]?.distanceKm})`);
  r = await visitor.get('/pharmacies?lat=3.880&lng=11.510&maxKm=5&limit=60');
  const inRadius = r.json.pharmacies || [];
  check('GPS : rayon 5 km = pharmacies proches uniquement (Douala exclue)', inRadius.length > 0 && inRadius.every((p) => p.distanceKm != null && p.distanceKm <= 5) && !inRadius.some((p) => p.name.includes('Bonanjo') || p.name.includes('Akwa')), inRadius.map((p) => p.name).join(','));
  r = await visitor.get('/pharmacies?lat=999&lng=11.510');
  check('GPS : coordonnées invalides ignorées (200, distanceKm null)', r.status === 200 && (r.json.pharmacies || []).every((p) => p.distanceKm == null));

  // --- CSRF : rotation du jeton et récupération (cas serverless / premier chargement) ---
  {
    const wrongCreds = JSON.stringify({ identifier: 'member@medilist-demo.cm', password: 'mauvais-mdp' });
    const r1 = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: wrongCreds });
    const j1 = await r1.json().catch(() => ({}));
    const setCookie = typeof r1.headers.getSetCookie === 'function' ? r1.headers.getSetCookie().join(';') : (r1.headers.get('set-cookie') || '');
    const m = setCookie.match(/ml_csrf=([^;]+)/);
    check('CSRF : POST sans jeton -> 403 + jeton frais émis dans la réponse', r1.status === 403 && String(j1.error || '').includes('CSRF') && !!m, `${r1.status} ${JSON.stringify(j1)}`);
    check('CSRF : réponses API en Cache-Control no-store', (r1.headers.get('cache-control') || '').includes('no-store'));
    if (m) {
      const val = m[1];
      const r2 = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: `ml_csrf=${val}`, 'x-csrf-token': val }, body: wrongCreds });
      check('CSRF : réessai avec le jeton frais franchit la protection (401 identifiants)', r2.status === 401, String(r2.status));
      const r3 = await fetch(`${BASE}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: `ml_csrf=${val}`, 'x-csrf-token': 'jeton-divergent' }, body: wrongCreds });
      check('CSRF : cookie != en-tête -> 403', r3.status === 403, String(r3.status));
    }
  }
  // --- Google OAuth (stub local des endpoints Google, aucun appel externe) ---
  {
    const start = await fetch(`${BASE}/auth/google`, { redirect: 'manual' });
    const loc = start.headers.get('location') || '';
    const sc = typeof start.headers.getSetCookie === 'function' ? start.headers.getSetCookie().join(';') : (start.headers.get('set-cookie') || '');
    const stateM = sc.match(/ml_oauth_state=([^;]+)/);
    let stateParam = null;
    try { stateParam = new URL(loc).searchParams.get('state'); } catch { /* location invalide */ }
    check('Google : /auth/google -> redirection Google avec state + cookie', start.status === 302 && loc.includes('accounts.google.com') && !!stateParam && !!stateM, `${start.status} ${loc.slice(0, 90)}`);
    if (stateM && stateParam) {
      const cb = await fetch(`${BASE}/auth/google/callback?code=code-test&state=${stateParam}`, { redirect: 'manual', headers: { cookie: `ml_oauth_state=${stateM[1]}` } });
      const cbLoc = cb.headers.get('location') || '';
      const cbSc = typeof cb.headers.getSetCookie === 'function' ? cb.headers.getSetCookie().join(';') : (cb.headers.get('set-cookie') || '');
      check('Google : callback -> accueil + cookie de session émis', cb.status === 302 && cbLoc === '/' && /ml_token=/.test(cbSc), `${cb.status} ${cbLoc}`);
      const tokenM = cbSc.match(/ml_token=([^;]+)/);
      let firstUser = null;
      if (tokenM) {
        const me = await fetch(`${BASE}/auth/me`, { headers: { cookie: `ml_token=${tokenM[1]}` } });
        const meJ = await me.json();
        firstUser = meJ.user || null;
        check('Google : compte créé et connecté (MEMBER, e-mail Google)', me.status === 200 && firstUser?.email === 'oauth.personne@gmail.com' && firstUser?.role === 'MEMBER', JSON.stringify(firstUser || {}).slice(0, 160));
      }
      // Second passage complet : même compte, aucun doublon
      const start2 = await fetch(`${BASE}/auth/google`, { redirect: 'manual' });
      const sc2 = start2.headers.getSetCookie().join(';');
      const st2 = sc2.match(/ml_oauth_state=([^;]+)/)?.[1];
      const sp2 = new URL(start2.headers.get('location')).searchParams.get('state');
      const cb2 = await fetch(`${BASE}/auth/google/callback?code=code-test&state=${sp2}`, { redirect: 'manual', headers: { cookie: `ml_oauth_state=${st2}` } });
      const tk2 = cb2.headers.getSetCookie().join(';').match(/ml_token=([^;]+)/)?.[1];
      const me2 = tk2 ? await (await fetch(`${BASE}/auth/me`, { headers: { cookie: `ml_token=${tk2}` } })).json() : {};
      check('Google : 2e connexion = même compte (aucun doublon)', cb2.status === 302 && firstUser && me2.user?.id === firstUser.id, `id1=${firstUser?.id} id2=${me2.user?.id}`);
    }
    const bad = await fetch(`${BASE}/auth/google/callback?code=x&state=wrong`, { redirect: 'manual', headers: { cookie: 'ml_oauth_state=autre-valeur' } });
    check('Google : state invalide -> retour /connexion avec erreur', bad.status === 302 && (bad.headers.get('location') || '').includes('/connexion?error=google'), bad.headers.get('location') || '');
  }
  // --- Inscription « pro » : pseudo libre, consentement, vérification e-mail ---
  {
    let rr = await fetch(`${BASE}/auth/check-username?username=pseudo-libre-xyz`);
    let jj = await rr.json();
    check('Pseudo : nom libre détecté', rr.status === 200 && jj.available === true);
    rr = await fetch(`${BASE}/auth/check-username?username=member`);
    jj = await rr.json();
    check('Pseudo : nom pris détecté', jj.available === false);
    rr = await fetch(`${BASE}/auth/check-username?username=ab`);
    jj = await rr.json();
    check('Pseudo : trop court signalé', jj.available === false && jj.reason === 'too-short');
    const fresh = new Client();
    rr = await fresh.post('/auth/register', { username: 'pro.testeur', email: 'pro.testeur@exemple.cm', password: 'motdepasse42', consent: false });
    check('Inscription : consentement requis (400)', rr.status === 400, JSON.stringify(rr.json));
    rr = await fresh.post('/auth/register', { username: 'pro.testeur', email: 'pro.testeur@exemple.cm', password: 'motdepasse42', consent: true });
    check('Inscription : 201 + e-mail non vérifié + jeton démo émis', rr.status === 201 && rr.json.user?.emailVerified === 0 && !!rr.json.devToken, JSON.stringify(rr.json).slice(0, 200));
    rr = await fresh.post('/auth/resend-verification', {});
    check('Renvoi vérification : 200 + nouveau jeton démo', rr.status === 200 && !!rr.json.devToken);
    const vToken2 = rr.json.devToken;
    const verifyClient = new Client();
    rr = await verifyClient.post('/auth/verify-email', { token: 'jeton-invalide' });
    check('Vérification : jeton invalide -> 400', rr.status === 400);
    rr = await verifyClient.post('/auth/verify-email', { token: vToken2 });
    check('Vérification : bon jeton -> 200', rr.status === 200 && rr.json.ok === true);
    rr = await fresh.get('/auth/me');
    check('Vérification : profil marque l’e-mail vérifié', rr.json.user?.emailVerified === 1, String(rr.json.user?.emailVerified));
    rr = await fresh.post('/auth/resend-verification', {});
    check('Renvoi vérification : déjà vérifié -> déjà confirmé', rr.status === 200 && rr.json.alreadyVerified === true);
  }

  console.log('\n[Publication de prix + preuve]');
  const formBad = new FormData();
  formBad.append('medicineId', '1'); formBad.append('pharmacyId', '2'); formBad.append('price', '0');
  formBad.append('availability', 'AVAILABLE'); formBad.append('priceType', 'REGULAR'); formBad.append('observedAt', '2026-12-29 10:00:00');
  r = await member.postForm('/prices', formBad);
  check('prix = 0 refusé (400)', r.status === 400, JSON.stringify(r.json));

  const form = new FormData();
  form.append('medicineId', '1'); form.append('pharmacyId', '2'); form.append('price', '615');
  form.append('availability', 'AVAILABLE'); form.append('priceType', 'PROMOTIONAL'); form.append('observedAt', '2026-12-29 10:00:00');
  form.append('proofType', 'RECEIPT');
  form.append('proof', new Blob([PNG], { type: 'image/png' }), 'recu.png');
  r = await member.postForm('/prices', form);
  check('publication avec preuve -> 201', r.status === 201, JSON.stringify(r.json));
  const newPrice = r.json.priceReport;
  check('type PROMOTIONAL conservé (distingué)', newPrice?.priceType === 'PROMOTIONAL');
  check('preuve rattachée', !!newPrice?.proof?.url);
  if (newPrice?.proof) {
    const pf = await fetch(`http://127.0.0.1:${PORT}` + newPrice.proof.url);
    const buf = Buffer.from(await pf.arrayBuffer());
    check('fichier de preuve servi (PNG)', pf.status === 200 && buf[0] === 0x89 && buf[1] === 0x50);
  }
  const newPriceId = newPrice?.id;

  console.log('\n[Confirmations — règles anti-manipulation]');
  r = await member.post(`/prices/${newPriceId}/confirm`, {});
  check('auto-confirmation de l\'auteur -> 403', r.status === 403, JSON.stringify(r.json));

  r = await testUserClient.post(`/prices/${newPriceId}/confirm`, { userId: moderatorUserIdSafe(r) });
  check('confirmation par un autre utilisateur -> 201 (faux userId ignoré)', r.status === 201, JSON.stringify(r.json));
  const trustAfter = r.json.trustScore;

  r = await testUserClient.post(`/prices/${newPriceId}/confirm`, {});
  check('double confirmation -> 400', r.status === 400);

  // Le faux userId (modérateur) ne doit pas avoir consommé la confirmation du modérateur :
  // ici member a publié, testeur a confirmé avec userId forgé = id du modérateur.
  // Le modérateur peut donc encore confirmer légitimement.
  r = await moderator.post(`/prices/${newPriceId}/confirm`, {});
  check('confirmation du modérateur toujours possible (forgery ignorée) -> 201', r.status === 201, JSON.stringify(r.json));
  check('Trust Score recalculé après confirmation', typeof r.json.trustScore === 'number' && r.json.trustScore >= trustAfter);

  // Relevé seed #1 : auteur = member, pharmacie #1 dont pharmacienne est membre
  r = await pharmacienne.post('/prices/1/confirm', {});
  check('pharmacie -> relevé de sa propre pharmacie -> 403', r.status === 403, JSON.stringify(r.json));

  r = await visitor.get(`/prices/${newPriceId}/history`);
  check('historique Trust Score conservé (snapshots)', (r.json.trustHistory || []).length >= 2, String((r.json.trustHistory || []).length));

  console.log('\n[Communauté]');
  r = await member.post('/posts', { title: `Test E2E ${suffix}`, content: 'Contenu de test', type: 'DISCUSSION', medicineId: 1 });
  check('création de publication -> 201', r.status === 201, JSON.stringify(r.json));
  const postId = r.json.id;
  r = await member2.post('/comments', { postId, content: 'Commentaire de test' });
  check('commentaire -> 201', r.status === 201);
  const commentId = r.json.id;
  r = await member2.post(`/posts/${postId}/vote`, { type: 'UPVOTE' });
  check('vote publication -> 200', r.status === 200);
  r = await member2.post(`/posts/${postId}/save`, {});
  check('sauvegarde -> 200', r.status === 200);
  r = await member2.post(`/comments/${commentId}/vote`, { type: 'UPVOTE' });
  check('vote commentaire -> 200', r.status === 200);
  r = await member2.post(`/medicines/1/follow`, {});
  check('suivi de médicament -> 200', r.status === 200);

  console.log('\n[Signalement + modération]');
  r = await member2.post('/reports', { targetType: 'POST', targetId: postId, reason: 'SPAM', description: 'test e2e' });
  check('signalement déposé -> 201', r.status === 201, JSON.stringify(r.json));
  const reportId = r.json.id;
  r = await member.post('/reports', { targetType: 'PRICE_REPORT', targetId: newPriceId, reason: 'FALSE_PRICE', description: 'test' });
  const priceReportId2 = r.json.id;
  check('signalement de prix déposé (sans effet auto sur le Trust)', r.status === 201);
  r = await visitor.get(`/prices/${newPriceId}`);
  check('Trust Score inchangé par le seul signalement', r.json.priceReport?.trustScore >= trustAfter);

  r = await member.get('/moderation/dashboard');
  check('MEMBER -> dashboard modération -> 403', r.status === 403);
  r = await moderator.get('/moderation/dashboard');
  check('MODERATOR -> dashboard modération -> 200', r.status === 200);
  r = await moderator.post(`/reports/${reportId}/review`, { decision: 'APPROVED', resolution: 'test e2e' });
  check('modérateur approuve le signalement -> 200', r.status === 200);
  r = await visitor.get(`/posts/${postId}`);
  check('publication approuvée masquée pour les visiteurs (404)', r.status === 404);
  r = await moderator.post(`/reports/${priceReportId2}/review`, { decision: 'APPROVED', resolution: 'test e2e prix' });
  check('signalement de prix approuvé -> relevé en revue', r.status === 200);
  r = await moderator.get('/moderation/actions');
  check('historique des actions de modération (audit)', r.status === 200 && (r.json.actions || []).length >= 1);
  r = await moderator.get('/moderation/audit');
  check('journal d\'audit accessible (staff)', r.status === 200);

  console.log('\n[Permissions / administration]');
  r = await member.get('/admin/dashboard');
  check('MEMBER -> admin -> 403', r.status === 403);
  r = await member.put(`/admin/users/${testUserId}/role`, { role: 'ADMIN' });
  check('MEMBER tentant de se promouvoir ADMIN -> 403', r.status === 403);
  r = await admin.get('/admin/dashboard');
  check('ADMIN -> dashboard -> 200 (chiffres réels)', r.status === 200 && r.json.counts?.regions !== undefined || r.json.counts?.medicines >= 10);
  r = await admin.put('/admin/config', { config: { demo_mode: '1' } });
  check('ADMIN (non super) -> modification config -> 403', r.status === 403, JSON.stringify(r.json));
  r = await superadmin.put('/admin/config', { config: { demo_mode: '1' } });
  check('SUPER_ADMIN -> modification config -> 200', r.status === 200, JSON.stringify(r.json));

  console.log('\n[Confidentialité]');
  r = await visitor.get(`/users/${memberUser.id}`);
  check('profil public sans e-mail/téléphone',
    r.status === 200 && !('email' in (r.json.user || {})) && !('phone' in (r.json.user || {})), JSON.stringify(r.json.user || {}));
  r = await visitor.get('/users/search?q=mem');
  check('recherche d\'utilisateurs requiert une session (401/403)', [401, 403].includes(r.status), String(r.status));
  r = await member.get('/users/search?q=mem');
  check('recherche d\'utilisateurs (connecté) -> 200', r.status === 200 && Array.isArray(r.json.users));

  console.log('\n[Notifications / déconnexion]');
  r = await member.get('/notifications/unread-count');
  check('compteur de notifications', r.status === 200 && typeof r.json.unread === 'number');
  const out = new Client();
  await out.post('/auth/login', { identifier: 'member2', password: 'demo12345' });
  r = await out.post('/auth/logout', {});
  check('déconnexion -> 200', r.status === 200);
  r = await out.get('/auth/me');
  check('/auth/me après déconnexion -> 401', r.status === 401);

  console.log('\n[E-mail SMTP (Brevo) — échec géré, aucun jeton exposé]');
  const PORT2 = PORT + 1;
  const proc2 = spawn(process.execPath, ['server/index.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(PORT2), MEDILIST_DB: join(tmp, 'test-mail.db'), NODE_ENV: 'test',
      SMTP_HOST: '127.0.0.1', SMTP_PORT: '9', SMTP_USER: 'test', SMTP_PASS: 'test',
      SMTP_FROM: 'MediList <no-reply@medilist.test>', APP_URL: `http://127.0.0.1:${PORT2}` },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  proc2.stdout.on('data', (d) => { serverLog += d; });
  proc2.stderr.on('data', (d) => { serverLog += d; });
  try {
    const up2 = await waitHealth(proc2, PORT2);
    check('2e instance (SMTP configuré, injoignable) démarrée', up2);
    const mailClient = new Client(`http://127.0.0.1:${PORT2}/api`);
    const rf = await mailClient.post('/auth/forgot-password', { email: 'member@medilist-demo.cm' });
    check('SMTP injoignable -> réponse générique 200 (pas de 500)', rf.status === 200 && !!rf.json.message, JSON.stringify(rf.json));
    check('SMTP configuré -> devToken JAMAIS exposé, même en mode démo', !rf.json.devToken, JSON.stringify(rf.json));
    const rh = await mailClient.get('/health');
    check('serveur toujours vivant après l\'échec d\'envoi', rh.status === 200);
    await new Promise((r) => setTimeout(r, 200));
    check("échec d'envoi journalisé côté serveur ([mail])", serverLog.includes('[mail] Échec'));
  } finally {
    proc2.kill('SIGTERM');
    await new Promise((r) => setTimeout(r, 300));
  }

  // --- Compte professionnel : profil étendu, photo, e-mail, préférences, sessions ---
  {
    const pro = new Client();
    let rr = await pro.post('/auth/register', { username: 'profil.pro', email: 'profil.pro@exemple.cm', password: 'motdepasse42', consent: true });
    check('Profil pro : inscription -> 201', rr.status === 201, JSON.stringify(rr.json).slice(0, 150));
    const proId = rr.json.user?.id;

    const geo = await fetch(`${BASE}/geography/regions`).then((r) => r.json());
    const firstCity = geo.regions?.[0]?.cities?.[0];
    check('Profil pro : géographie disponible pour la ville', !!firstCity);

    rr = await pro.put('/me', { displayName: 'Profil Pro', occupation: 'Pharmacien', websiteUrl: 'www.mon-site.cm', birthDate: '1990-05-12', cityId: firstCity.id, bio: 'Membre actif de la communauté.' });
    check('Profil pro : mise à jour infos -> 200 + nom affiché', rr.status === 200 && rr.json.user?.displayName === 'Profil Pro', JSON.stringify(rr.json).slice(0, 200));
    rr = await pro.get('/auth/me');
    check('Profil pro : ville + site web (https ajouté) persistés', rr.json.user?.cityName === firstCity.name && rr.json.user?.websiteUrl === 'https://www.mon-site.cm', JSON.stringify(rr.json.user).slice(0, 250));
    rr = await pro.put('/me', { websiteUrl: 'pas une url' });
    check('Profil pro : site web invalide -> 400', rr.status === 400);
    rr = await pro.put('/me', { birthDate: '2999-01-01' });
    check('Profil pro : date de naissance future -> 400', rr.status === 400);
    rr = await pro.put('/me', { cityId: 999999 });
    check('Profil pro : ville inconnue -> 400', rr.status === 400);

    const visitor = new Client();
    rr = await visitor.get(`/users/${proId}`);
    check('Profil public : nom affiché, ville, métier visibles', rr.json.user?.displayName === 'Profil Pro' && rr.json.user?.cityName === firstCity.name && rr.json.user?.occupation === 'Pharmacien' && !rr.json.private, JSON.stringify(rr.json.user).slice(0, 250));

    rr = await pro.put('/me/preferences', { profilePublic: false });
    check('Préférences : profil passé en privé', rr.status === 200 && rr.json.user?.profilePublic === 0);
    rr = await visitor.get(`/users/${proId}`);
    check('Préférences : profil privé masque bio/contributions aux visiteurs', rr.json.private === true && !rr.json.user?.bio && Array.isArray(rr.json.recentContributions) && rr.json.recentContributions.length === 0);
    rr = await pro.get(`/users/${proId}`);
    check('Préférences : le propriétaire voit toujours son profil complet', !rr.json.private && rr.json.user?.displayName === 'Profil Pro');
    rr = await pro.put('/me/preferences', { profilePublic: true, notifyPrices: false });
    check('Préférences : notifications prix désactivées persistées', rr.json.user?.notifyPrices === 0);
    rr = await pro.put('/me/preferences', { notifyPrices: true });

    const fd = new FormData();
    fd.append('avatar', new Blob([PNG], { type: 'image/png' }), 'avatar.png');
    rr = await pro.postForm('/me/avatar', fd);
    check('Photo : téléversement -> 200 avatarUrl /api/avatars/:id', rr.status === 200 && rr.json.avatarUrl === `/api/avatars/${proId}`, JSON.stringify(rr.json));
    const av = await fetch(`${BASE}/avatars/${proId}`);
    check('Photo : servie publiquement (image/png)', av.status === 200 && (av.headers.get('content-type') || '').includes('image/png'));
    rr = await visitor.get(`/users/${proId}`);
    check('Photo : présente sur le profil public', rr.json.user?.avatarUrl === `/api/avatars/${proId}`);
    rr = await pro.del('/me/avatar');
    const av2 = await fetch(`${BASE}/avatars/${proId}`);
    check('Photo : retrait -> 404 ensuite', rr.status === 200 && av2.status === 404);

    rr = await pro.post('/me/email', { email: 'nouveau.profil@exemple.cm', password: 'mauvais' });
    check('E-mail : mauvais mot de passe -> 400', rr.status === 400);
    rr = await pro.post('/me/email', { email: 'nouveau.profil@exemple.cm', password: 'motdepasse42' });
    check('E-mail : demande acceptée + jeton démo', rr.status === 200 && !!rr.json.devToken, JSON.stringify(rr.json));
    const changeToken = rr.json.devToken;
    rr = await pro.get('/auth/me');
    check('E-mail : ancienne adresse toujours active (pendingEmail)', rr.json.user?.email === 'profil.pro@exemple.cm' && rr.json.user?.pendingEmail === 'nouveau.profil@exemple.cm');
    rr = await new Client().post('/auth/verify-email', { token: changeToken });
    check('E-mail : confirmation -> changed:true', rr.status === 200 && rr.json.changed === true, JSON.stringify(rr.json));
    rr = await pro.get('/auth/me');
    check('E-mail : nouvelle adresse appliquée', rr.json.user?.email === 'nouveau.profil@exemple.cm' && !rr.json.user?.pendingEmail);
    const relog = new Client();
    rr = await relog.post('/auth/login', { identifier: 'nouveau.profil@exemple.cm', password: 'motdepasse42' });
    check('E-mail : connexion avec la nouvelle adresse', rr.status === 200);
    rr = await pro.post('/me/email', { email: 'encore.un@exemple.cm', password: 'motdepasse42' });
    rr = await pro.post('/me/cancel-email-change', {});
    const me2 = await pro.get('/auth/me');
    check('E-mail : annulation du changement en attente', rr.status === 200 && !me2.json.user?.pendingEmail);

    rr = await relog.post('/auth/logout-all', {});
    check('Sessions : logout-all -> 200', rr.status === 200);
    rr = await relog.get('/auth/me');
    check('Sessions : anciennes sessions invalidées (401)', rr.status === 401);

    const sess = new Client();
    const l1 = await sess.post('/auth/login', { identifier: 'profil.pro', password: 'motdepasse42' });
    const bearerOld = sess.cookies.get('ml_token');
    check('Sessions : connexion pour test Bearer', l1.status === 200 && !!bearerOld);
    rr = await sess.post('/auth/change-password', { current: 'motdepasse42', next: 'nouveau-mdp-456' });
    check('Sessions : changement de mot de passe -> 200', rr.status === 200);
    const bearerCheck = await fetch(`${BASE}/auth/me`, { headers: { authorization: `Bearer ${bearerOld}` } });
    check('Sessions : ancien jeton rejeté après changement de mdp', bearerCheck.status === 401);
    rr = await sess.get('/auth/me');
    check('Sessions : session actuelle réémise (toujours connectée)', rr.status === 200);
    rr = await sess.post('/auth/change-password', { current: 'nouveau-mdp-456', next: 'motdepasse42' });
    check('Sessions : mot de passe restauré', rr.status === 200);
  }


  // --- Localités : toutes celles du Cameroun dans les menus déroulants ---
  {
    const rr = await fetch(`${BASE}/geography/regions`).then((r) => r.json());
    const all = (rr.regions || []).flatMap((r) => (r.cities || []).map((c) => ({ ...c, region: r.code, regionName: r.name })));
    check('Localités : au moins 150 localités réparties dans les 10 régions', all.length >= 150 && (rr.regions || []).every((r) => (r.cities || []).length >= 10), String(all.length));
    const names = new Set(all.map((c) => c.name));
    check('Localités : Kribi, Kumbo, Yagoua, Buéa présentes', ['Kribi', 'Kumbo', 'Yagoua', 'Buéa'].every((n) => names.has(n)));
    const kribi = all.find((c) => c.name === 'Kribi');
    check('Localités : Kribi rattachée au Sud', kribi?.region === 'SU', kribi?.region || '?');
    const { client: mbr } = await loginAs('member');
    const upd = await mbr.put('/me', { cityId: kribi.id });
    check('Localités : choix d’une localité dans le profil -> 200', upd.status === 200 && upd.json.user?.cityName === 'Kribi', JSON.stringify(upd.json).slice(0, 160));
  }


  // --- Alertes baisse de prix, digest localité, photos/QR pharmacie, badges, admin CSV ---
  {
    const dropLogCount = () => (serverLog.match(/PRICE_DROP/g) || []).length;
    async function publishMed1(client, price) {
      const f = new FormData();
      f.append('medicineId', '1'); f.append('pharmacyId', '1'); f.append('price', String(price));
      f.append('availability', 'AVAILABLE'); f.append('priceType', 'REGULAR');
      f.append('observedAt', '2026-12-29 10:00:00');
      return client.postForm('/prices', f);
    }
    const { client: pharmo } = await loginAs('pharmacienne');

    // Suiveur vérifié du médicament 1 (meilleur prix seedé = 500)
    const watcher = new Client();
    let rr = await watcher.post('/auth/register', { username: 'veille.prix', email: 'veille.prix@exemple.cm', password: 'motdepasse42', consent: true });
    if (rr.json.devToken) await watcher.post('/auth/verify-email', { token: rr.json.devToken });
    rr = await watcher.post('/medicines/1/follow', {});
    check('Alerte prix : suivi du médicament -> 200', rr.status === 200);

    rr = await publishMed1(pharmo, 450);
    check('Alerte prix : baisse publiée (450 < 500) -> 201', rr.status === 201, JSON.stringify(rr.json).slice(0, 150));
    await new Promise((r) => setTimeout(r, 300));
    rr = await watcher.get('/notifications?limit=100');
    check('Alerte prix : notification « Baisse de prix » reçue', (rr.json.notifications || []).some((n) => n.type === 'FOLLOWED_MEDICINE_UPDATE' && (n.title || '').includes('Baisse de prix')));
    check('Alerte prix : e-mail journalisé ([mail:stub] PRICE_DROP)', dropLogCount() >= 1, String(dropLogCount()));

    const before = dropLogCount();
    rr = await publishMed1(pharmo, 480);
    await new Promise((r) => setTimeout(r, 300));
    check('Alerte prix : prix non baissé -> pas de nouvel e-mail', rr.status === 201 && dropLogCount() === before, `${dropLogCount()} vs ${before}`);

    // Digest hebdomadaire de localité
    const geo2 = await fetch(`${BASE}/geography/regions`).then((r) => r.json());
    const yaounde = geo2.regions.flatMap((r) => r.cities).find((c) => c.name === 'Yaoundé');
    const dig = new Client();
    rr = await dig.post('/auth/register', { username: 'digest.hebdo', email: 'digest.hebdo@exemple.cm', password: 'motdepasse42', consent: true });
    if (rr.json.devToken) await dig.post('/auth/verify-email', { token: rr.json.devToken });
    rr = await dig.post('/me/digest', {});
    check('Digest : sans localité -> 400', rr.status === 400);
    await dig.put('/me', { cityId: yaounde.id });
    rr = await publishMed1(pharmo, 399);
    check('Digest : nouvelle baisse publiée (399) -> 201', rr.status === 201);
    rr = await dig.post('/me/digest', {});
    check('Digest : récapitulatif envoyé avec baisses de Yaoundé', rr.status === 200 && rr.json.sent === true && (rr.json.drops || []).length >= 1, JSON.stringify(rr.json).slice(0, 220));
    rr = await dig.post('/me/digest', {});
    check('Digest : 2e envoi dans la même semaine refusé (déjà reçu)', rr.json.alreadySent === true);

    // Photos de pharmacie + horaires fériés + QR code
    const { client: adm } = await loginAs('admin');
    const { client: memB, user: memUser } = await loginAs('member');
    rr = await memB.post('/pharmacies/1/photos', { externalUrl: 'https://images.example.com/devanture.jpg' });
    check('Photos pharmacie : membre non gestionnaire -> 403', rr.status === 403);
    rr = await adm.post('/pharmacies/1/photos', { externalUrl: 'https://images.example.com/devanture.jpg', type: 'FRONT', caption: 'Devanture' });
    check('Photos pharmacie : admin ajoute via URL (Google Maps/web) -> 201', rr.status === 201 && rr.json.photo?.source === 'url', JSON.stringify(rr.json).slice(0, 160));
    const fd2 = new FormData();
    fd2.append('photo', new Blob([PNG], { type: 'image/png' }), 'devanture.png');
    fd2.append('type', 'FRONT');
    rr = await adm.postForm('/pharmacies/1/photos', fd2);
    check('Photos pharmacie : admin téléverse un fichier -> 201', rr.status === 201 && rr.json.photo?.source === 'upload', JSON.stringify(rr.json).slice(0, 160));
    const uploadedPhotoId = rr.json.photo?.id;
    const pf = await fetch(`${BASE}/pharmacy-photos/${uploadedPhotoId}/file`);
    check('Photos pharmacie : fichier servi publiquement (png)', pf.status === 200 && (pf.headers.get('content-type') || '').includes('image/png'));
    rr = await adm.put('/pharmacies/1', { openingHoursSpecial: 'Jours fériés : 09h–13h' });
    check('Horaires fériés : mise à jour admin -> 200', rr.status === 200);
    const det = await fetch(`${BASE}/pharmacies/1`).then((r) => r.json());
    check('Fiche pharmacie : photos + horaires fériés exposés', (det.photos || []).some((p) => p.source === 'url') && det.pharmacy?.openingHoursSpecial?.includes('09h'));
    rr = await adm.del(`/pharmacies/1/photos/${uploadedPhotoId}`);
    const pf2 = await fetch(`${BASE}/pharmacy-photos/${uploadedPhotoId}/file`);
    check('Photos pharmacie : retrait -> fichier 404', rr.status === 200 && pf2.status === 404);
    const qr = await fetch(`${BASE}/pharmacies/1/qr.png`);
    const qrBuf = await qr.arrayBuffer();
    check('QR code pharmacie : PNG généré', qr.status === 200 && (qr.headers.get('content-type') || '').includes('image/png') && qrBuf.byteLength > 100);

    // Badges contributeurs : niveau exposé sur les prix et le profil public
    const med1 = await fetch(`${BASE}/medicines/1`).then((r) => r.json());
    check('Badges : authorLevel présent sur les relevés', typeof med1.prices?.[0]?.authorLevel === 'string');
    const pub = await fetch(`${BASE}/users/${memUser.id}`).then((r) => r.json());
    check('Badges : niveau de réputation sur le profil public', typeof pub.reputation?.level === 'string', String(pub.reputation?.level));

    // Admin : analytics + exports CSV
    rr = await adm.get('/admin/analytics');
    check('Admin analytics : séries 30 jours + top médicaments', rr.status === 200 && rr.json.series?.reports?.length === 30 && Array.isArray(rr.json.topMedicines));
    rr = await memB.get('/admin/analytics');
    check('Admin analytics : MEMBER -> 403', rr.status === 403);
    rr = await adm.get('/admin/export/prices.csv');
    check('Export CSV prix : en-têtes + lignes', rr.status === 200 && String(rr.text || '').includes('medicament') && String(rr.text || '').includes('trust_score'));
    rr = await adm.get('/admin/export/users.csv');
    check('Export CSV utilisateurs : en-têtes', rr.status === 200 && String(rr.text || '').includes('pseudo'));
  }


  // --- Notifications push (PWA) + revendication de pharmacie ---
  {
    // Puits local simulant un service push : capture les requêtes (chiffrées)
    const pushHits = [];
    const sinkCert = await selfsigned.generate([{ name: 'commonName', value: '127.0.0.1' }], { days: 1 });
    const pushSink = createHttpsServer({ key: sinkCert.private, cert: sinkCert.cert }, (req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        pushHits.push({ url: req.url, headers: req.headers, body });
        res.statusCode = 201;
        res.end();
      });
    });
    await new Promise((r) => pushSink.listen(0, '127.0.0.1', r));
    const sinkPort = pushSink.address().port;
    const watcherHits = () => pushHits.filter((h) => h.url.includes('/push/watcher')).length;

    function fakeSubscriptionKeys() {
      const pair = generateKeyPairSync('ec', { namedCurve: 'P-256' });
      const der = pair.publicKey.export({ type: 'spki', format: 'der' });
      const raw = der.subarray(der.length - 65);
      return {
        p256dh: raw.toString('base64url'),
        auth: Buffer.from('0123456789abcdef').toString('base64url')
      };
    }

    let r = await visitor.get('/meta');
    check('Push : meta expose la configuration', r.json.pushConfigured === true && typeof r.json.pushPublicKey === 'string' && r.json.pushPublicKey.length > 40);
    r = await visitor.get('/push/status');
    check('Push : statut public', r.status === 200 && r.json.configured === true);

    const { client: memP } = await loginAs('member');
    const endpoint = `https://127.0.0.1:${sinkPort}/push/appareil-test`;
    r = await visitor.post('/push/subscribe', { endpoint, keys: fakeSubscriptionKeys() });
    check('Push : abonnement anonyme refusé (401)', r.status === 401);
    r = await memP.post('/push/subscribe', { endpoint, keys: fakeSubscriptionKeys() });
    check('Push : abonnement enregistré -> 200', r.status === 200, JSON.stringify(r.json));
    r = await memP.post('/push/subscribe', { endpoint, keys: fakeSubscriptionKeys() });
    check('Push : ré-abonnement même endpoint -> 200 (upsert)', r.status === 200);
    r = await memP.post('/push/subscribe', { endpoint: 'http://evil.example.com/x', keys: fakeSubscriptionKeys() });
    check('Push : endpoint distant en clair refusé (400)', r.status === 400);

    // Suiveur abonné au push : une baisse de prix doit déclencher un envoi réel
    const pushWatcher = new Client();
    r = await pushWatcher.post('/auth/register', { username: 'push.watch', email: 'push.watch@exemple.cm', password: 'motdepasse42', consent: true });
    if (r.json.devToken) await pushWatcher.post('/auth/verify-email', { token: r.json.devToken });
    await pushWatcher.post('/medicines/1/follow', {});
    const wpEndpoint = `https://127.0.0.1:${sinkPort}/push/watcher`;
    r = await pushWatcher.post('/push/subscribe', { endpoint: wpEndpoint, keys: fakeSubscriptionKeys() });
    check('Push : watcher abonné -> 200', r.status === 200);

    const { client: pharmo2 } = await loginAs('pharmacienne');
    async function publishMed1b(client, price) {
      const f = new FormData();
      f.append('medicineId', '1'); f.append('pharmacyId', '1'); f.append('price', String(price));
      f.append('availability', 'AVAILABLE'); f.append('priceType', 'REGULAR');
      f.append('observedAt', '2026-12-29 10:00:00');
      return client.postForm('/prices', f);
    }
    // Meilleur prix actif après les tests précédents : 399 — on publie 350
    r = await publishMed1b(pharmo2, 350);
    check('Push : baisse publiée (350 < 399) -> 201', r.status === 201, JSON.stringify(r.json).slice(0, 150));
    for (let i = 0; i < 25 && watcherHits() === 0; i++) await new Promise((res) => setTimeout(res, 200));
    const hit = pushHits.find((h) => h.url.includes('/push/watcher'));
    check('Push : requête envoyée au service de l’appareil du watcher', Boolean(hit));
    check('Push : en-tête VAPID présent + corps chiffré', Boolean(hit) && Boolean(hit.headers.authorization) && hit.body.length > 0);

    r = await pushWatcher.post('/push/unsubscribe', { endpoint: wpEndpoint });
    check('Push : désabonnement -> 200', r.status === 200);
    const hitsBefore = watcherHits();
    r = await publishMed1b(pharmo2, 320);
    check('Push : nouvelle baisse publiée (320) -> 201', r.status === 201);
    await new Promise((res) => setTimeout(res, 800));
    check('Push : aucun envoi au watcher après désabonnement', watcherHits() === hitsBefore, `${watcherHits()} vs ${hitsBefore}`);

    pushSink.close();

    // --- Revendication de pharmacie ---
    const { client: claimer, user: claimerUser } = await loginAs('member2');
    r = await visitor.post('/pharmacies/2/claims', { message: 'Je suis le pharmacien.' });
    check('Revendication : anonyme refusé (401)', r.status === 401);
    r = await claimer.post('/pharmacies/99999/claims', { message: 'Test' });
    check('Revendication : pharmacie inexistante -> 404', r.status === 404);
    r = await claimer.post('/pharmacies/2/claims', { message: 'Pharmacien titulaire, registre disponible.' });
    check('Revendication : demande créée -> 201 PENDING', r.status === 201 && r.json.claim?.status === 'PENDING', JSON.stringify(r.json).slice(0, 150));
    const claimId = r.json.claim?.id;
    r = await claimer.post('/pharmacies/2/claims', { message: 'Doublon' });
    check('Revendication : doublon en attente -> 409', r.status === 409);
    r = await claimer.get('/pharmacies/2/my-claim');
    check('Revendication : my-claim PENDING, pas encore gestionnaire', r.json.claim?.status === 'PENDING' && r.json.canManage === false);
    r = await claimer.get('/me/pharmacy-claims');
    check('Revendication : listée dans « mes demandes »', (r.json.claims || []).some((c) => c.id === claimId));

    const { client: adm2 } = await loginAs('admin');
    r = await claimer.get('/admin/pharmacy-claims');
    check('Revendication : membre sans accès admin (403)', r.status === 403);
    r = await adm2.get('/admin/pharmacy-claims?status=PENDING');
    check('Revendication : admin voit la demande en attente', (r.json.claims || []).some((c) => c.id === claimId && Boolean(c.pharmacyName)));

    r = await adm2.post(`/admin/pharmacy-claims/${claimId}/approve`, {});
    check('Revendication : approbation admin -> 200', r.status === 200, JSON.stringify(r.json));
    r = await claimer.get('/pharmacies/2/my-claim');
    check('Revendication : claimant devient OWNER gestionnaire', r.json.memberRole === 'OWNER' && r.json.canManage === true);
    r = await claimer.post('/pharmacies/2/claims', { message: 'Encore' });
    check('Revendication : déjà membre -> 409', r.status === 409);
    r = await adm2.get('/admin/users?limit=100');
    const claimerRow = (r.json.users || r.json.items || []).find((u) => u.id === claimerUser.id);
    check('Revendication : rôle global promu PHARMACY', claimerRow?.role === 'PHARMACY', JSON.stringify(claimerRow?.role));
    r = await claimer.get('/notifications?limit=100');
    check('Revendication : notification d’approbation reçue', (r.json.notifications || []).some((n) => (n.title || '').includes('Revendication approuvée')));

    // Rejet motivé, nouvelle demande, puis retrait
    const claimer3 = new Client();
    r = await claimer3.post('/auth/register', { username: 'membre.refuse', email: 'membre.refuse@exemple.cm', password: 'motdepasse42', consent: true });
    if (r.json.devToken) await claimer3.post('/auth/verify-email', { token: r.json.devToken });
    r = await claimer3.post('/pharmacies/3/claims', { message: 'Gérant de cette pharmacie depuis 2019.' });
    const claimId3 = r.json.claim?.id;
    check('Revendication : 2e demande créée -> 201', r.status === 201);
    r = await adm2.post(`/admin/pharmacy-claims/${claimId3}/reject`, { note: 'Justificatif insuffisant, joignez le registre de commerce.' });
    check('Revendication : rejet admin -> 200', r.status === 200);
    r = await claimer3.get('/pharmacies/3/my-claim');
    check('Revendication : REJECTED + motif visible', r.json.claim?.status === 'REJECTED' && (r.json.claim?.reviewNote || '').includes('registre'));
    r = await claimer3.post('/pharmacies/3/claims', { message: 'Cette fois avec justificatif complet.' });
    check('Revendication : nouvelle demande après refus -> 201', r.status === 201);
    r = await claimer3.del('/pharmacies/3/my-claim');
    check('Revendication : retrait de la demande -> 200', r.status === 200);
    r = await claimer3.get('/pharmacies/3/my-claim');
    check('Revendication : WITHDRAWN après retrait', r.json.claim?.status === 'WITHDRAWN');
  }

} catch (e) {
  failed++;
  console.error('Erreur pendant les tests :', e);
  console.error('--- log serveur (fin) ---\n' + serverLog.slice(-2000));
} finally {
  googleStub.close();
  proc.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 400));
  try { rmSync(tmp, { recursive: true, force: true }); } catch { /* ignore */ }
}

console.log(`\nRésultat : ${passed} réussis, ${failed} échec(s).`);
process.exit(failed ? 1 : 0);

function moderatorUserIdSafe(r) {
  // id quelconque forgé (le serveur doit l'ignorer) — 3 = moderator en seed
  return 3;
}
