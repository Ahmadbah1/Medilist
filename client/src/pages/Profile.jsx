// Mon profil : contributions, publications, suivis, sauvegardes, paramètres, sécurité, suppression
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatNumber, timeAgo, formatPrice } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Avatar, RoleBadge, Field, TrustBadge, DemoBadge, Modal, ContributorBadge } from '../components/ui.jsx';
import { PasswordInput, PasswordStrength } from '../components/fields.jsx';
import PriceCard from '../components/PriceCard.jsx';
import ReportModal from '../components/ReportModal.jsx';

const TABS = [
  { key: 'contributions', label: 'Mes contributions' },
  { key: 'posts', label: 'Mes publications' },
  { key: 'follows', label: 'Médicaments suivis' },
  { key: 'saved', label: 'Sauvegardées' },
  { key: 'claims', label: 'Mes pharmacies' },
  { key: 'settings', label: 'Modifier profil' },
  { key: 'preferences', label: 'Préférences' },
  { key: 'security', label: 'Sécurité' },
  { key: 'delete', label: 'Suppression' }
];

export default function Profile() {
  const { user, reputation, pharmacy, loading: authLoading, refresh, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState('contributions');

  if (authLoading) return <div className="container"><Loading /></div>;
  if (!user) {
    return (
      <div className="container">
        <div className="card center mt">
          <p>Vous n'êtes pas connecté.</p>
          <Link className="btn primary" to="/connexion">Se connecter</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      {!user.emailVerified && <VerifyEmailBanner />}
      <div className="page-head">
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="avatar-edit-wrap">
            <Avatar user={user} size={76} />
            <button type="button" className="avatar-cam-btn" title="Changer ma photo de profil" aria-label="Changer ma photo de profil" onClick={() => setTab('settings')}>📷</button>
          </span>
          <div>
            <h1 style={{ marginBottom: 2 }}>{user.displayName || user.username} <RoleBadge role={user.role} /> <ContributorBadge level={reputation?.level} showNew /></h1>
            <p className="muted" style={{ marginTop: 0 }}>@{user.username}</p>
            <div className="meta">
              <span className="m">⭐ Réputation : {user.reputationScore}</span>
              <span className="m">Membre depuis {timeAgo(user.createdAt)}</span>
              {user.cityName && <span className="m">📍 {user.cityName}</span>}
              {user.occupation && <span className="m">💼 {user.occupation}</span>}
              {user.emailVerified === 1 && <span className="badge green">✓ E-mail vérifié</span>}
              {user.hasGoogle && <span className="badge info">Google lié</span>}
              {user.isDemo === 1 && <DemoBadge />}
              {user.status !== 'ACTIVE' && <span className="badge warn">{user.status}</span>}
            </div>
            {user.websiteUrl && (
              <p className="mt" style={{ marginBottom: 0 }}>
                <a href={user.websiteUrl} target="_blank" rel="noreferrer noopener">🌐 {user.websiteUrl.replace(/^https?:\/\//, '')}</a>
              </p>
            )}
            {user.bio && <p className="muted mt">{user.bio}</p>}
            <p className="help">La réputation mesure vos contributions générales — elle est indépendante du Trust Score de chaque prix.</p>
          </div>
        </div>

        {reputation && (
          <div className="stat-grid mt">
            <div className="card kpi"><div className="n">{reputation.score}</div><div className="l">Score de réputation</div></div>
            <div className="card kpi"><div className="n">{formatNumber(reputation.contributionsCount)}</div><div className="l">Contributions</div></div>
            <div className="card kpi"><div className="n">{formatNumber(reputation.confirmedContributions)}</div><div className="l">Confirmées</div></div>
            <div className="card kpi"><div className="n">{reputation.level || '—'}</div><div className="l">Niveau</div></div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <Link className="btn primary small" to="/publier">+ Partager un prix</Link>
          <Link className="btn outline small" to="/notifications">🔔 Notifications</Link>
          {pharmacy && <Link className="btn outline small" to="/espace-pharmacie">🏪 Espace pharmacie</Link>}
          {['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role) && <Link className="btn outline small" to="/moderation">🛡 Modération</Link>}
          {['ADMIN', 'SUPER_ADMIN'].includes(user.role) && <Link className="btn outline small" to="/admin">⚙ Administration</Link>}
          <button className="btn ghost small" onClick={async () => { await logout(); navigate('/'); }}>Déconnexion</button>
        </div>
      </div>

      <div className="tabs">
        {TABS.map((t) => <button key={t.key} className={tab === t.key ? 'active' : ''} onClick={() => setTab(t.key)}>{t.label}</button>)}
      </div>

      {tab === 'contributions' && <Contributions />}
      {tab === 'posts' && <MyPosts />}
      {tab === 'follows' && <Follows />}
      {tab === 'saved' && <Saved />}
      {tab === 'claims' && <MyClaims />}
      {tab === 'settings' && <EditProfile user={user} onDone={async () => { await refresh(); showToast('Profil mis à jour.', 'success'); }} />}
      {tab === 'preferences' && <Preferences user={user} />}
      {tab === 'security' && <Security user={user} />}
      {tab === 'delete' && <DeleteAccount />}
    </div>
  );
}

function Contributions() {
  const { data, loading } = useAsync(async () => {
    const d = await api.get('/me/contributions');
    return d.contributions || [];
  }, []);
  const [tick, setTick] = useState(0);
  const { data: data2, loading: l2 } = useAsync(async () => {
    const d = await api.get('/me/contributions');
    return d.contributions || [];
  }, [tick]);
  const rows = data2 || data || [];
  if (loading || l2 && !rows.length) return <Loading />;
  if (!rows.length) return <EmptyState title="Aucune contribution">Publiez votre premier relevé de prix.</EmptyState>;
  return <div className="grid">{rows.map((r) => <PriceCard key={r.id} report={r} onChanged={() => setTick((t) => t + 1)} />)}</div>;
}

function MyPosts() {
  const { data, loading } = useAsync(async () => {
    const d = await api.get('/me/posts');
    return d.posts || [];
  }, []);
  if (loading) return <Loading />;
  if (!data?.length) return <EmptyState title="Aucune publication">Créez votre première publication dans la communauté.</EmptyState>;
  return data.map((p) => (
    <Link key={p.id} to={`/publications/${p.id}`} className="card" style={{ display: 'block', color: 'inherit' }}>
      <strong>{p.title}</strong>
      <div className="meta mt"><span className="badge">{p.status}</span><span className="m">{timeAgo(p.createdAt)}</span></div>
      <p className="muted">{p.content}</p>
    </Link>
  ));
}

function Follows() {
  const { data, loading } = useAsync(async () => {
    const d = await api.get('/me/follows');
    return d.follows || [];
  }, []);
  if (loading) return <Loading />;
  if (!data?.length) return <EmptyState title="Aucun médicament suivi">Suivez un médicament depuis sa page pour être notifié des nouveaux prix.</EmptyState>;
  return (
    <div className="grid cols-2">
      {data.map((m) => (
        <Link key={m.id} to={`/medicaments/${m.id}`} className="card" style={{ color: 'inherit' }}>
          <strong>{m.commercialName}</strong>
          <div className="muted small">{m.activeIngredient} {m.dosage} {m.dosageUnit}</div>
          <div className="badge green mt">{formatNumber(m.reportCount)} relevés</div>
        </Link>
      ))}
    </div>
  );
}

function MyClaims() {
  const { showToast } = useToast();
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get('/me/pharmacy-claims'), [tick]);
  if (loading) return <Loading />;
  const claims = data?.claims || [];

  async function cancel(pharmacyId) {
    try {
      await api.del(`/pharmacies/${pharmacyId}/my-claim`);
      setTick((t) => t + 1);
      showToast('Revendication retirée.', 'info');
    } catch (e) {
      showToast(e.message || 'Action impossible.', 'error');
    }
  }

  if (claims.length === 0) {
    return (
      <EmptyState title="Aucune revendication">
        Si vous êtes responsable d’une pharmacie, ouvrez sa fiche publique puis « Envoyer ma revendication » dans la section Gestion de la pharmacie.
      </EmptyState>
    );
  }
  const STATUS_LABEL = {
    PENDING: ['⏳ En cours d’examen', 'warn'],
    APPROVED: ['✅ Approuvée', 'green'],
    REJECTED: ['⛔ Refusée', 'danger'],
    WITHDRAWN: ['↩ Retirée', '']
  };
  return (
    <div className="grid">
      {claims.map((c) => {
        const [label, cls] = STATUS_LABEL[c.status] || [c.status, ''];
        return (
          <div key={c.id} className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <strong><Link to={`/pharmacies/${c.pharmacyId}`}>{c.pharmacyName}</Link></strong>
              <span className={`badge ${cls}`}>{label}</span>
            </div>
            <p className="help mt">Demande du {new Date(c.createdAt.replace(' ', 'T')).toLocaleDateString('fr-FR')}</p>
            {c.message && <p className="muted mt">« {c.message} »</p>}
            {c.reviewNote && <p className="mt"><strong>Motif de l’administration :</strong> {c.reviewNote}</p>}
            {c.status === 'APPROVED' && (
              <div className="mt"><Link className="btn primary small" to="/espace-pharmacie">Ouvrir l’espace pharmacie</Link></div>
            )}
            {c.status === 'PENDING' && (
              <div className="mt"><button type="button" className="btn ghost small" onClick={() => cancel(c.pharmacyId)}>Retirer ma demande</button></div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Saved() {
  const { data, loading } = useAsync(async () => {
    const d = await api.get('/me/saved');
    return d.saved || [];
  }, []);
  if (loading) return <Loading />;
  if (!data?.length) return <EmptyState title="Aucune publication sauvegardée">Cliquez sur « Sauvegarder » sur une publication.</EmptyState>;
  return data.map((p) => (
    <Link key={p.id} to={`/publications/${p.id}`} className="card" style={{ display: 'block', color: 'inherit' }}>
      <strong>{p.title}</strong>
      <div className="meta mt"><span className="m">par {p.authorUsername}</span><span className="m">sauvegardée {timeAgo(p.savedAt)}</span></div>
    </Link>
  ));
}

// --- Recadrage interactif avant envoi : glisser pour repositionner, curseur pour zoomer ---
function AvatarCropper({ url, onCancel, onConfirm }) {
  const boxRef = useRef(null);
  const imgRef = useRef(null);
  const dragRef = useRef(null);
  const [nat, setNat] = useState(null);
  const [box, setBox] = useState(300);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const measure = () => { if (boxRef.current) setBox(boxRef.current.clientWidth || 300); };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const coverScale = nat ? Math.max(box / nat.w, box / nat.h) : 1;
  const scale = coverScale * zoom;

  function clamp(o, z = zoom) {
    if (!nat) return o;
    const sc = coverScale * z;
    const dw = nat.w * sc, dh = nat.h * sc;
    return {
      x: Math.min(0, Math.max(box - dw, o.x)),
      y: Math.min(0, Math.max(box - dh, o.y))
    };
  }
  function centerFor(z) {
    if (!nat) return { x: 0, y: 0 };
    const sc = coverScale * z;
    return { x: (box - nat.w * sc) / 2, y: (box - nat.h * sc) / 2 };
  }

  useEffect(() => { if (nat) setOffset(centerFor(1)); }, [nat, box]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setOffset((o) => clamp(o)); }, [nat, box]); // eslint-disable-line react-hooks/exhaustive-deps

  function changeZoom(z) { setZoom(z); setOffset((o) => clamp(o, z)); }
  function reset() { setZoom(1); setOffset(centerFor(1)); }

  function onPointerDown(e) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { sx: e.clientX, sy: e.clientY, ox: offset.x, oy: offset.y };
  }
  function onPointerMove(e) {
    const d = dragRef.current;
    if (!d) return;
    setOffset(clamp({ x: d.ox + (e.clientX - d.sx), y: d.oy + (e.clientY - d.sy) }));
  }
  function onPointerUp() { dragRef.current = null; }

  async function confirm() {
    const img = imgRef.current;
    if (!img || !nat) return;
    setBusy(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 512;
      const ctx = canvas.getContext('2d');
      const sw = box / scale;
      ctx.drawImage(img, -offset.x / scale, -offset.y / scale, sw, sw, 0, 0, 512, 512);
      const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.88));
      if (!blob) throw new Error('Recadrage impossible sur cette image.');
      await onConfirm(new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
    } catch (e) {
      setBusy(false);
      if (e?.message) alert(e.message);
    }
  }

  return (
    <Modal title="🖼 Recadrer votre photo" onClose={onCancel}>
      <div
        ref={boxRef}
        className="avatar-crop-box"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="application"
        aria-label="Zone de recadrage : glissez l’image pour la repositionner"
      >
        <img
          ref={imgRef}
          src={url}
          alt="Aperçu à recadrer"
          onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          style={nat ? { width: nat.w * scale, height: nat.h * scale, left: offset.x, top: offset.y } : { display: 'none' }}
          draggable={false}
        />
        <div className="avatar-crop-frame" />
      </div>
      <p className="help center mt">👆 Glissez l’image pour la repositionner, puis zoomez avec le curseur.</p>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
        <span aria-hidden="true">🔍−</span>
        <input type="range" min="1" max="3" step="0.01" value={zoom} onChange={(e) => changeZoom(Number(e.target.value))} aria-label="Zoom" style={{ flex: 1 }} />
        <span aria-hidden="true">🔍+</span>
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', marginTop: 14 }}>
        <button type="button" className="btn ghost small" onClick={onCancel} disabled={busy}>Annuler</button>
        <button type="button" className="btn outline small" onClick={reset} disabled={busy || !nat}>Recentrer</button>
        <button type="button" className="btn primary small" onClick={confirm} disabled={busy || !nat}>
          {busy ? 'Envoi…' : '✓ Valider la photo'}
        </button>
      </div>
    </Modal>
  );
}


function AvatarEditor({ user, onDone }) {
  const { showToast } = useToast();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const [cropUrl, setCropUrl] = useState(null);

  useEffect(() => () => { if (cropUrl) URL.revokeObjectURL(cropUrl); }, [cropUrl]);

  function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      return setError('Format non pris en charge : utilisez une image JPG, PNG ou WebP.');
    }
    setError('');
    setCropUrl(URL.createObjectURL(file)); // aperçu -> recadrage avant envoi
  }

  async function confirmCrop(file) {
    setBusy(true); setError('');
    try {
      const fd = new FormData();
      fd.append('avatar', file);
      await api.postForm('/me/avatar', fd);
      setCropUrl(null);
      showToast('Photo de profil mise à jour.', 'success');
      onDone?.();
    } catch (err) {
      setCropUrl(null);
      setError(err.message);
    } finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true); setError('');
    try {
      await api.del('/me/avatar');
      showToast('Photo de profil retirée.');
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function saveUrl() {
    const clean = url.trim();
    if (clean && !/^https?:\/\//i.test(clean)) return setError('Adresse invalide : elle doit commencer par http:// ou https://');
    setBusy(true); setError('');
    try {
      await api.put('/me/avatar', { avatarUrl: clean });
      showToast(clean ? 'Photo mise à jour via l’URL.' : 'Photo retirée.', 'success');
      setUrl('');
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="card mb" style={{ maxWidth: 640 }}>
      <h3>📷 Photo de profil</h3>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <Avatar user={user} size={96} />
        <div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn primary small" disabled={busy} onClick={() => inputRef.current?.click()}>
              {busy ? '…' : 'Téléverser une photo'}
            </button>
            {user.avatarUrl && <button type="button" className="btn ghost small" disabled={busy} onClick={remove}>Retirer la photo</button>}
          </div>
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onFile} />
          <p className="help mt">
            JPG, PNG ou WebP. Après le choix du fichier, un écran de recadrage vous permet de
            <strong> repositionner et zoomer votre image</strong> avant l’envoi — elle sera ensuite
            optimisée automatiquement. Votre photo sera visible sur vos contributions et votre profil public.
          </p>
        </div>
      </div>
      <Field label="… ou l’adresse (URL) d’une image" help="Prioritaire : une photo téléversée remplace l’URL.">
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" style={{ flex: 1 }} />
          <button type="button" className="btn outline small" disabled={busy} onClick={saveUrl}>Utiliser</button>
        </div>
      </Field>
      {error && <div className="error-text">{error}</div>}
      {cropUrl && (
        <AvatarCropper
          url={cropUrl}
          onCancel={() => setCropUrl(null)}
          onConfirm={confirmCrop}
        />
      )}
    </div>
  );
}

// --- Changement d'adresse e-mail (confirmation par lien envoyé à la nouvelle adresse) ---
function EmailChange({ user, onDone }) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [devToken, setDevToken] = useState(null);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError(''); setDevToken(null);
    try {
      const r = await api.post('/me/email', { email, password });
      if (r.devToken) setDevToken(r.devToken);
      showToast('Lien de confirmation envoyé à la nouvelle adresse.', 'success');
      setEmail(''); setPassword(''); setOpen(false);
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function cancel() {
    setBusy(true); setError('');
    try {
      await api.post('/me/cancel-email-change', {});
      showToast('Changement d’e-mail annulé.');
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div>
      <Field label="Adresse e-mail du compte" help="Jamais affichée publiquement.">
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input value={user.email || ''} disabled style={{ flex: 1 }} />
          {user.emailVerified === 1
            ? <span className="badge green">✓ Vérifié</span>
            : <span className="badge warn">Non vérifié</span>}
        </div>
      </Field>
      {user.pendingEmail && (
        <div className="card verify-banner" style={{ marginBottom: 12 }}>
          <strong>📧 Changement en attente</strong>
          <p className="mt">
            Un lien de confirmation a été envoyé à <strong>{user.pendingEmail}</strong>. Votre adresse actuelle
            reste active tant que le lien n’est pas cliqué. Pensez à vérifier aussi les courriers indésirables (spams).
          </p>
          <button type="button" className="btn ghost small" disabled={busy} onClick={cancel}>Annuler le changement</button>
        </div>
      )}
      {!open ? (
        <button type="button" className="btn outline small" onClick={() => setOpen(true)}>Changer d’adresse e-mail</button>
      ) : (
        <form onSubmit={submit} className="card" style={{ background: 'var(--bg, #f7faf9)' }}>
          <Field label="Nouvelle adresse e-mail" required>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="nouvelle@adresse.cm" />
          </Field>
          <Field
            label={user.hasGoogle ? 'Mot de passe actuel (si vous en avez un)' : 'Mot de passe actuel'}
            required={!user.hasGoogle}
            help={user.hasGoogle ? 'Compte lié à Google : vous pouvez laisser vide si vous ne connaissez pas de mot de passe MediList.' : undefined}
          >
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required={!user.hasGoogle} />
          </Field>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn primary small" disabled={busy}>{busy ? 'Envoi…' : 'Envoyer le lien de confirmation'}</button>
            <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>Annuler</button>
          </div>
          {error && <div className="error-text">{error}</div>}
        </form>
      )}
      {devToken && (
        <p className="mt">
          <Link className="btn outline small" to={`/verifier-email?token=${devToken}`}>✅ Confirmer le changement (démo, sans SMTP)</Link>
        </p>
      )}
    </div>
  );
}

function EditProfile({ user, onDone }) {
  const { showToast } = useToast();
  const [form, setForm] = useState({
    username: user.username || '',
    displayName: user.displayName || '',
    bio: user.bio || '',
    phone: user.phone || '',
    cityId: user.cityId || '',
    birthDate: user.birthDate || '',
    occupation: user.occupation || '',
    websiteUrl: user.websiteUrl || ''
  });
  const [usernameState, setUsernameState] = useState(''); // '', 'checking', 'free', 'taken', 'short', 'current'
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: geo } = useAsync(() => api.get('/regions'), []);
  function set(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  useEffect(() => {
    const name = form.username.trim();
    if (!name || name === user.username) { setUsernameState(name === user.username ? 'current' : ''); return; }
    if (name.length < 3) { setUsernameState('short'); return; }
    setUsernameState('checking');
    const t = setTimeout(async () => {
      try {
        const r = await api.get(`/auth/check-username?username=${encodeURIComponent(name)}`);
        setUsernameState(r.available ? 'free' : 'taken');
      } catch { setUsernameState(''); }
    }, 400);
    return () => clearTimeout(t);
  }, [form.username, user.username]);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api.put('/me', { ...form, cityId: form.cityId === '' ? null : Number(form.cityId) });
      showToast('Profil mis à jour.', 'success');
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const usernameHint = {
    checking: 'Vérification…',
    free: '✅ Ce nom est disponible',
    taken: '❌ Ce nom est déjà pris',
    short: 'Au moins 3 caractères',
    current: 'Votre nom d’utilisateur actuel'
  }[usernameState];

  return (
    <div className="narrow-col" style={{ maxWidth: 640 }}>
      <AvatarEditor user={user} onDone={onDone} />
      <form className="card" onSubmit={submit}>
        <h3>👤 Informations personnelles</h3>
        <Field label="Nom affiché" help="Nom public sur vos contributions (par défaut : votre nom d’utilisateur). Ex. « Dr Amina N. » ou « Jean-Martin F. »">
          <input value={form.displayName} onChange={(e) => set('displayName', e.target.value)} maxLength={60} placeholder="Votre nom affiché" />
        </Field>
        <Field
          label="Nom d'utilisateur"
          required
          help={usernameHint || "Utilisé pour vous connecter et dans l’adresse de votre profil public."}
        >
          <input value={form.username} onChange={(e) => set('username', e.target.value)} required minLength={3} />
          {usernameState === 'free' && <div className="ok-text">✅ Ce nom est disponible</div>}
          {usernameState === 'taken' && <div className="error-text">❌ Ce nom est déjà pris</div>}
        </Field>

        <EmailChange user={user} onDone={onDone} />

        <div className="grid cols-2" style={{ gap: 12 }}>
          <Field label="Téléphone" help="Jamais affiché publiquement.">
            <input value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+237 6XX XX XX XX" />
          </Field>
          <Field label="Date de naissance" help="Privé : jamais affiché publiquement.">
            <input type="date" value={form.birthDate} onChange={(e) => set('birthDate', e.target.value)} max={new Date().toISOString().slice(0, 10)} />
          </Field>
        </div>

        <Field label="Localité" help="Affichée sur votre profil public si le profil est public. Toutes les localités du Cameroun sont disponibles.">
          <select value={form.cityId} onChange={(e) => set('cityId', e.target.value)}>
            <option value="">— Non renseigné —</option>
            {(geo?.regions || []).map((r) => (
              <optgroup key={r.id} label={r.name}>
                {(r.cities || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>

        <div className="grid cols-2" style={{ gap: 12 }}>
          <Field label="Profession / activité" help="Affichée publiquement si le profil est public.">
            <input value={form.occupation} onChange={(e) => set('occupation', e.target.value)} maxLength={80} placeholder="Ex. Pharmacien, Enseignant…" />
          </Field>
          <Field label="Site web" help="Affiché publiquement si le profil est public.">
            <input value={form.websiteUrl} onChange={(e) => set('websiteUrl', e.target.value)} placeholder="www.votresite.cm" />
          </Field>
        </div>

        <Field label="Bio" help={`${form.bio.length}/500 caractères — affichée sur votre profil public.`}>
          <textarea value={form.bio} onChange={(e) => set('bio', e.target.value)} maxLength={500} rows={4} placeholder="Quelques mots sur vous et votre contribution à la communauté…" />
        </Field>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary mt" disabled={busy || usernameState === 'taken'}>
          {busy ? '…' : '💾 Enregistrer les modifications'}
        </button>
      </form>
    </div>
  );
}

// --- Préférences : confidentialité + notifications (enregistrées immédiatement) ---
function ToggleRow({ label, help, value, disabled, onChange }) {
  return (
    <label className="pref-row">
      <span>
        <strong>{label}</strong>
        {help && <span className="help" style={{ display: 'block' }}>{help}</span>}
      </span>
      <span className={`switch ${value ? 'on' : ''} ${disabled ? 'disabled' : ''}`} role="switch" aria-checked={value} tabIndex={0}
        onClick={(e) => { e.preventDefault(); if (!disabled) onChange(!value); }}
        onKeyDown={(e) => { if (!disabled && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); onChange(!value); } }}>
        <span className="knob" />
      </span>
    </label>
  );
}

function Preferences({ user }) {
  const { refresh } = useAuth();
  const { showToast } = useToast();
  const [prefs, setPrefs] = useState(null);
  const [busyKey, setBusyKey] = useState('');

  useEffect(() => {
    setPrefs({
      profilePublic: user.profilePublic !== 0,
      notifyPrices: user.notifyPrices !== 0,
      notifyComments: user.notifyComments !== 0,
      notifyModeration: user.notifyModeration !== 0
    });
  }, [user]);

  async function toggle(key, value) {
    setPrefs((p) => ({ ...p, [key]: value }));
    setBusyKey(key);
    try {
      await api.put('/me/preferences', { [key]: value });
      showToast('Préférences enregistrées.', 'success');
      await refresh();
    } catch (e) {
      showToast(e.message, 'error');
      await refresh().catch(() => {});
    } finally { setBusyKey(''); }
  }

  if (!prefs) return <Loading />;
  return (
    <div className="narrow-col" style={{ maxWidth: 640 }}>
      <div className="card mb">
        <h3>🔒 Confidentialité</h3>
        <ToggleRow
          label="Profil public"
          help="Si désactivé, les visiteurs ne voient que votre nom, votre photo et votre rôle. Bio, localité, métier, site web et contributions récentes restent masqués."
          value={prefs.profilePublic}
          disabled={busyKey === 'profilePublic'}
          onChange={(v) => toggle('profilePublic', v)}
        />
        <p className="help mt">
          Dans tous les cas, votre e-mail, votre téléphone et votre date de naissance ne sont <strong>jamais</strong> affichés publiquement.
        </p>
      </div>
      <div className="card">
        <h3>🔔 Notifications</h3>
        <ToggleRow
          label="Alertes prix"
          help="Nouveaux prix publiés sur les médicaments que vous suivez, et confirmations de vos propres relevés."
          value={prefs.notifyPrices}
          disabled={busyKey === 'notifyPrices'}
          onChange={(v) => toggle('notifyPrices', v)}
        />
        <ToggleRow
          label="Activité de la communauté"
          help="Réponses à vos commentaires et signalements concernant vos contenus."
          value={prefs.notifyComments}
          disabled={busyKey === 'notifyComments'}
          onChange={(v) => toggle('notifyComments', v)}
        />
        <ToggleRow
          label="Actions de modération"
          help="Décisions de modération concernant vos publications, commentaires ou relevés."
          value={prefs.notifyModeration}
          disabled={busyKey === 'notifyModeration'}
          onChange={(v) => toggle('notifyModeration', v)}
        />
        <p className="help mt">Les annonces importantes du service (sécurité du compte) sont toujours envoyées.</p>
      </div>
    </div>
  );
}

function Security({ user }) {
  const { showToast } = useToast();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { data, loading } = useAsync(() => api.get('/me/security'), []);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [confirmLogoutAll, setConfirmLogoutAll] = useState(false);
  const [busyAll, setBusyAll] = useState(false);

  async function change(e) {
    e.preventDefault(); setError('');
    if (next !== confirm) return setError('Les mots de passe ne correspondent pas.');
    try {
      await api.post('/auth/change-password', { current, next });
      showToast('Mot de passe mis à jour. Les autres appareils ont été déconnectés.', 'success');
      setCurrent(''); setNext(''); setConfirm('');
    } catch (err) { setError(err.message); }
  }

  async function logoutAll() {
    setBusyAll(true);
    try {
      await api.post('/auth/logout-all', {});
      showToast('Tous les appareils ont été déconnectés. Reconnectez-vous pour continuer.');
      await logout();
      navigate('/');
    } catch (err) {
      showToast(err.message, 'error');
    } finally { setBusyAll(false); }
  }

  return (
    <div className="narrow-col" style={{ maxWidth: 640 }}>
      <div className="card mb">
        <h3>🛡 Sécurité du compte</h3>
        {loading ? <Loading /> : data && (
          <>
            <div className="meta">
              <span className="m">📧 E-mail vérifié : {data.emailVerified ? 'oui ✓' : 'non'}</span>
              <span className="m">📱 Téléphone vérifié : {data.phoneVerified ? 'oui ✓' : 'non'}</span>
              <span className="m">Dernière connexion : {data.lastLoginAt ? timeAgo(data.lastLoginAt) : '—'}</span>
              <span className="m">Compte créé : {data.createdAt ? timeAgo(data.createdAt) : '—'}</span>
            </div>
            <div className="meta mt">
              <span className="m">
                🔑 Méthode de connexion : {user.hasGoogle ? 'Google'+' ✓' : ''}{user.hasGoogle ? ' + mot de passe' : 'Mot de passe'}
              </span>
              <span className="m">Consentement (conditions) : {data.consentAt ? 'donné ✓' : '—'}</span>
            </div>
            {data.pendingEmail && (
              <p className="mt">
                <span className="badge warn">📧 Changement d’e-mail en attente vers {data.pendingEmail}</span>{' '}
                <span className="help">— finalisez-le via l’onglet « Modifier profil ».</span>
              </p>
            )}
          </>
        )}
        <p className="help mt">Confidentialité : e-mail, téléphone, IP et signaux anti-fraude ne sont jamais exposés publiquement.</p>
      </div>

      <div className="card mb">
        <h3>📱 Sessions actives</h3>
        <p className="muted">
          Si vous pensez que votre compte est compromis, ou après avoir prêté votre appareil, déconnectez
          immédiatement toutes les sessions ouvertes sur tous les appareils (téléphone, ordinateur…).
          Vous devrez vous reconnecter partout.
        </p>
        {!confirmLogoutAll ? (
          <button type="button" className="btn outline small mt" onClick={() => setConfirmLogoutAll(true)}>
            Déconnecter tous les appareils
          </button>
        ) : (
          <div className="verify-banner mt" style={{ padding: 12 }}>
            <strong>Confirmer ?</strong>
            <p className="muted mt">Toutes les sessions seront fermées, y compris celle-ci.</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn danger small" disabled={busyAll} onClick={logoutAll}>
                {busyAll ? '…' : 'Oui, tout déconnecter'}
              </button>
              <button type="button" className="btn ghost small" onClick={() => setConfirmLogoutAll(false)}>Annuler</button>
            </div>
          </div>
        )}
      </div>

      <form className="card" onSubmit={change}>
        <h3>🔐 Changer le mot de passe</h3>
        <Field label="Mot de passe actuel" required><PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} required /></Field>
        <Field label="Nouveau mot de passe" required><PasswordInput value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} /></Field>
        <PasswordStrength password={next} />
        <Field label="Confirmer" required><PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} /></Field>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary mt">Mettre à jour</button>
        <p className="help mt">Après un changement, les autres appareils sont automatiquement déconnectés.</p>
      </form>
    </div>
  );
}

function DeleteAccount() {
  const { logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault(); setError('');
    if (confirm !== 'DELETE') return setError('Tapez DELETE pour confirmer.');
    try {
      await api.del('/me', { password, confirm: 'DELETE' });
      await logout();
      showToast('Compte supprimé. Vos contributions sont conservées de façon anonyme (« Utilisateur supprimé »).');
      navigate('/');
    } catch (err) { setError(err.message); }
  }

  return (
    <form className="card" onSubmit={submit} style={{ maxWidth: 560, borderColor: 'var(--danger-bg)' }}>
      <h3 style={{ color: 'var(--danger)' }}>Supprimer mon compte</h3>
      <p className="muted">Le compte sera désactivé et vos données personnelles supprimées. Vos contributions resteront dans l'historique communautaire, attribuées à « Utilisateur supprimé ». Les données nécessaires à la sécurité et à la prévention de fraude peuvent être conservées conformément aux règles applicables.</p>
      <Field label="Mot de passe" required><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
      <Field label="Tapez DELETE pour confirmer" required><input value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></Field>
      {error && <div className="error-text">{error}</div>}
      <button className="btn danger mt">Supprimer définitivement mon compte</button>
    </form>
  );
}

// Profil public d'un autre utilisateur (sans e-mail, téléphone, IP ni signaux)
export function PublicProfile() {
  const { id } = useParams();
  const { user } = useAuth();
  const [showReport, setShowReport] = useState(false);
  const { data, loading } = useAsync(() => api.get(`/users/${id}`), [id]);
  if (loading) return <div className="container"><Loading /></div>;
  if (!data?.user) return <div className="container"><EmptyState title="Utilisateur introuvable" /></div>;
  const u = data.user;
  const isMe = user && user.id === u.id;

  return (
    <div className="container">
      <div className="page-head">
        <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <Avatar user={u} size={76} />
          <div>
            <h1 style={{ marginBottom: 2 }}>{u.displayName || u.username} <RoleBadge role={u.role} /> <ContributorBadge level={data.reputation?.level} showNew /></h1>
            <p className="muted" style={{ marginTop: 0 }}>@{u.username}</p>
            <div className="meta">
              <span className="m">⭐ Réputation : {u.reputationScore}</span>
              <span className="m">Membre depuis {timeAgo(u.createdAt)}</span>
              {u.cityName && <span className="m">📍 {u.cityName}</span>}
              {u.occupation && <span className="m">💼 {u.occupation}</span>}
              {u.isDemo === 1 && <DemoBadge />}
              {u.role === 'HEALTH_PROFESSIONAL' && <span className="badge info">Professionnel de santé vérifié</span>}
            </div>
            {u.websiteUrl && (
              <p className="mt" style={{ marginBottom: 0 }}>
                <a href={u.websiteUrl} target="_blank" rel="noreferrer noopener">🌐 {u.websiteUrl.replace(/^https?:\/\//, '')}</a>
              </p>
            )}
            {u.bio && <p className="muted mt">{u.bio}</p>}
          </div>
        </div>
        {data.private ? (
          <div className="card verify-banner mt">
            <strong>🔒 Profil privé</strong>
            <p className="mt">Cet utilisateur a choisi de limiter la visibilité de son profil. Seules les informations de base ci-dessus sont publiques.</p>
          </div>
        ) : (
        <div className="stat-grid mt">
          <div className="card kpi"><div className="n">{formatNumber(data.stats?.totalReports)}</div><div className="l">Relevés publiés</div></div>
          <div className="card kpi"><div className="n">{formatNumber(data.stats?.totalConfirmations)}</div><div className="l">Confirmations données</div></div>
          <div className="card kpi"><div className="n">{data.reputation?.score ?? u.reputationScore}</div><div className="l">Réputation</div></div>
        </div>
        )}
        {data.pharmacy && <p className="mt">🏪 Lié à : <Link to={`/pharmacies/${data.pharmacy.pharmacyId}`}>{data.pharmacy.name}</Link></p>}
        {!isMe && <button className="btn ghost small mt" onClick={() => setShowReport(true)}>⚠ Signaler cet utilisateur</button>}
        <p className="help mt">La réputation est indépendante du Trust Score de chaque prix. Aucune donnée personnelle (e-mail, téléphone) n'est affichée.</p>
      </div>

      {!data.private && (
      <section className="section">
        <h2>Contributions récentes</h2>
        {(data.recentContributions || []).length === 0 ? <EmptyState>Aucune contribution publique</EmptyState> : (
          <div className="grid">
            {data.recentContributions.map((r) => (
              <div key={r.id} className="card">
                <div className="price-line"><span className="price-value">{formatPrice(r.price)}</span><TrustBadge score={r.trustScore} trust={r.trust} /></div>
                <div className="meta mt"><span className="m">🏪 {r.pharmacyName}</span><span className="m">✓ {r.confirmations} confirmation(s)</span></div>
              </div>
            ))}
          </div>
        )}
      </section>
      )}
      {showReport && <ReportModal targetType="USER" targetId={u.id} onClose={() => setShowReport(false)} />}
    </div>
  );
}

// Bannière « e-mail non vérifié » avec renvoi du lien de confirmation
function VerifyEmailBanner() {
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [devToken, setDevToken] = useState(null);
  async function resend() {
    setBusy(true);
    try {
      const r = await api.post('/auth/resend-verification', {});
      if (r.devToken) setDevToken(r.devToken);
      showToast(r.alreadyVerified ? 'Votre e-mail est déjà vérifié.' : 'E-mail de vérification envoyé.', 'success');
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card verify-banner">
      <strong>📧 Vérifiez votre adresse e-mail</strong>
      <p className="mt">Confirmez votre e-mail pour sécuriser votre compte et être sûr de recevoir les liens de récupération de mot de passe.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn primary small" onClick={resend} disabled={busy}>
          {busy ? 'Envoi…' : 'Renvoyer l’e-mail de vérification'}
        </button>
        {devToken && (
          <Link className="btn outline small" to={`/verifier-email?token=${devToken}`}>
            ✅ Vérifier mon e-mail (démo)
          </Link>
        )}
      </div>
    </div>
  );
}
