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
import { useLang } from '../i18n.jsx';

export default function Profile() {
  const { t } = useLang();
  const { user, reputation, pharmacy, loading: authLoading, refresh, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState('contributions');
  const TABS = [
    { key: 'contributions', label: t('profileTabContributions') },
    { key: 'posts', label: t('profileTabPosts') },
    { key: 'follows', label: t('profileTabFollows') },
    { key: 'saved', label: t('profileTabSaved') },
    { key: 'claims', label: t('profileTabClaims') },
    { key: 'settings', label: t('profileTabSettings') },
    { key: 'preferences', label: t('profileTabPreferences') },
    { key: 'security', label: t('profileTabSecurity') },
    { key: 'delete', label: t('profileTabDelete') }
  ];

  if (authLoading) return <div className="container"><Loading /></div>;
  if (!user) {
    return (
      <div className="container">
        <div className="card center mt">
          <p>{t('notConnectedText')}</p>
          <Link className="btn primary" to="/connexion">{t('signInBtn')}</Link>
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
            <button type="button" className="avatar-cam-btn" title={t('changePhotoTitle')} aria-label={t('changePhotoTitle')} onClick={() => setTab('settings')}>📷</button>
          </span>
          <div>
            <h1 style={{ marginBottom: 2 }}>{user.displayName || user.username} <RoleBadge role={user.role} /> <ContributorBadge level={reputation?.level} showNew /></h1>
            <p className="muted" style={{ marginTop: 0 }}>@{user.username}</p>
            <div className="meta">
              <span className="m">{t('reputationLbl')} {user.reputationScore}</span>
              <span className="m">{t('memberSince')} {timeAgo(user.createdAt)}</span>
              {user.cityName && <span className="m">📍 {user.cityName}</span>}
              {user.occupation && <span className="m">💼 {user.occupation}</span>}
              {user.emailVerified === 1 && <span className="badge green">{t('emailVerifiedBadge')}</span>}
              {user.hasGoogle && <span className="badge info">{t('googleLinkedBadge')}</span>}
              {user.isDemo === 1 && <DemoBadge />}
              {user.status !== 'ACTIVE' && <span className="badge warn">{user.status}</span>}
            </div>
            {user.websiteUrl && (
              <p className="mt" style={{ marginBottom: 0 }}>
                <a href={user.websiteUrl} target="_blank" rel="noreferrer noopener">🌐 {user.websiteUrl.replace(/^https?:\/\//, '')}</a>
              </p>
            )}
            {user.bio && <p className="muted mt">{user.bio}</p>}
            <p className="help">{t('reputationHelp')}</p>
          </div>
        </div>

        {reputation && (
          <div className="stat-grid mt">
            <div className="card kpi"><div className="n">{reputation.score}</div><div className="l">{t('repScoreLbl')}</div></div>
            <div className="card kpi"><div className="n">{formatNumber(reputation.contributionsCount)}</div><div className="l">{t('repContribLbl')}</div></div>
            <div className="card kpi"><div className="n">{formatNumber(reputation.confirmedContributions)}</div><div className="l">{t('repConfirmedLbl')}</div></div>
            <div className="card kpi"><div className="n">{reputation.level || '—'}</div><div className="l">{t('levelLbl')}</div></div>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
          <Link className="btn primary small" to="/publier">{t('sharePricePlus')}</Link>
          <Link className="btn outline small" to="/notifications">🔔 {t('notifications')}</Link>
          {pharmacy && <Link className="btn outline small" to="/espace-pharmacie">{t('pharmacySpaceTitle')}</Link>}
          {['MODERATOR', 'ADMIN', 'SUPER_ADMIN'].includes(user.role) && <Link className="btn outline small" to="/moderation">{t('moderationTitle')}</Link>}
          {['ADMIN', 'SUPER_ADMIN'].includes(user.role) && <Link className="btn outline small" to="/admin">{t('adminTitle')}</Link>}
          <button className="btn ghost small" onClick={async () => { await logout(); navigate('/'); }}>{t('logoutBtn')}</button>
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
      {tab === 'settings' && <EditProfile user={user} onDone={async () => { await refresh(); showToast(t('profileUpdatedToast'), 'success'); }} />}
      {tab === 'preferences' && <Preferences user={user} />}
      {tab === 'security' && <Security user={user} />}
      {tab === 'delete' && <DeleteAccount />}
    </div>
  );
}

function Contributions() {
  const { t } = useLang();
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
  if (!rows.length) return <EmptyState title={t('noContributionTitle')}>{t('noContributionText')}</EmptyState>;
  return <div className="grid">{rows.map((r) => <PriceCard key={r.id} report={r} onChanged={() => setTick((t) => t + 1)} />)}</div>;
}

function MyPosts() {
  const { t } = useLang();
  const { data, loading } = useAsync(async () => {
    const d = await api.get('/me/posts');
    return d.posts || [];
  }, []);
  if (loading) return <Loading />;
  if (!data?.length) return <EmptyState title={t('noPostsTitle')}>{t('noMyPostsText')}</EmptyState>;
  return data.map((p) => (
    <Link key={p.id} to={`/publications/${p.id}`} className="card" style={{ display: 'block', color: 'inherit' }}>
      <strong>{p.title}</strong>
      <div className="meta mt"><span className="badge">{p.status}</span><span className="m">{timeAgo(p.createdAt)}</span></div>
      <p className="muted">{p.content}</p>
    </Link>
  ));
}

function Follows() {
  const { t } = useLang();
  const { data, loading } = useAsync(async () => {
    const d = await api.get('/me/follows');
    return d.follows || [];
  }, []);
  if (loading) return <Loading />;
  if (!data?.length) return <EmptyState title={t('noFollowedMedicineTitle')}>{t('noFollowedMedicineText')}</EmptyState>;
  return (
    <div className="grid cols-2">
      {data.map((m) => (
        <Link key={m.id} to={`/medicaments/${m.id}`} className="card" style={{ color: 'inherit' }}>
          <strong>{m.commercialName}</strong>
          <div className="muted small">{m.activeIngredient} {m.dosage} {m.dosageUnit}</div>
          <div className="badge green mt">{formatNumber(m.reportCount)} {t('followedReportsWord')}</div>
        </Link>
      ))}
    </div>
  );
}

function MyClaims() {
  const { t, lang } = useLang();
  const { showToast } = useToast();
  const [tick, setTick] = useState(0);
  const { data, loading } = useAsync(() => api.get('/me/pharmacy-claims'), [tick]);
  if (loading) return <Loading />;
  const claims = data?.claims || [];

  async function cancel(pharmacyId) {
    try {
      await api.del(`/pharmacies/${pharmacyId}/my-claim`);
      setTick((t) => t + 1);
      showToast(t('claimWithdrawnToast'), 'info');
    } catch (e) {
      showToast(e.message || t('actionImpossible'), 'error');
    }
  }

  if (claims.length === 0) {
    return (
      <EmptyState title={t('noClaimsTitle')}>{t('noClaimsProfileText')}</EmptyState>
    );
  }
  const STATUS_LABEL = {
    PENDING: [t('claimStatusPending'), 'warn'],
    APPROVED: [t('claimStatusApproved'), 'green'],
    REJECTED: [t('claimStatusRejected'), 'danger'],
    WITHDRAWN: [t('claimStatusWithdrawn'), '']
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
            <p className="help mt">{t('claimRequestDate1')} {new Date(c.createdAt.replace(' ', 'T')).toLocaleDateString(lang === 'en' ? 'en-GB' : 'fr-FR')}</p>
            {c.message && <p className="muted mt">« {c.message} »</p>}
            {c.reviewNote && <p className="mt"><strong>{t('adminReasonLbl')}</strong> {c.reviewNote}</p>}
            {c.status === 'APPROVED' && (
              <div className="mt"><Link className="btn primary small" to="/espace-pharmacie">{t('openPharmacySpace')}</Link></div>
            )}
            {c.status === 'PENDING' && (
              <div className="mt"><button type="button" className="btn ghost small" onClick={() => cancel(c.pharmacyId)}>{t('withdrawMyRequestBtn')}</button></div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Saved() {
  const { t } = useLang();
  const { data, loading } = useAsync(async () => {
    const d = await api.get('/me/saved');
    return d.saved || [];
  }, []);
  if (loading) return <Loading />;
  if (!data?.length) return <EmptyState title={t('noSavedPostsTitle')}>{t('noSavedPostsText')}</EmptyState>;
  return data.map((p) => (
    <Link key={p.id} to={`/publications/${p.id}`} className="card" style={{ display: 'block', color: 'inherit' }}>
      <strong>{p.title}</strong>
      <div className="meta mt"><span className="m">{t('byUser')} {p.authorUsername}</span><span className="m">{t('savedWord')} {timeAgo(p.savedAt)}</span></div>
    </Link>
  ));
}

// --- Recadrage interactif avant envoi : glisser pour repositionner, curseur pour zoomer ---
function AvatarCropper({ url, onCancel, onConfirm }) {
  const { t } = useLang();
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
      if (!blob) throw new Error(t('cropImpossible'));
      await onConfirm(new File([blob], 'avatar.jpg', { type: 'image/jpeg' }));
    } catch (e) {
      setBusy(false);
      if (e?.message) alert(e.message);
    }
  }

  return (
    <Modal title={t('cropTitle')} onClose={onCancel}>
      <div
        ref={boxRef}
        className="avatar-crop-box"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        role="application"
        aria-label={t('cropAria')}
      >
        <img
          ref={imgRef}
          src={url}
          alt={t('cropPreviewAlt')}
          onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          style={nat ? { width: nat.w * scale, height: nat.h * scale, left: offset.x, top: offset.y } : { display: 'none' }}
          draggable={false}
        />
        <div className="avatar-crop-frame" />
      </div>
      <p className="help center mt">{t('cropHelp')}</p>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
        <span aria-hidden="true">🔍−</span>
        <input type="range" min="1" max="3" step="0.01" value={zoom} onChange={(e) => changeZoom(Number(e.target.value))} aria-label={t('zoomAria')} style={{ flex: 1 }} />
        <span aria-hidden="true">🔍+</span>
      </label>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end', marginTop: 14 }}>
        <button type="button" className="btn ghost small" onClick={onCancel} disabled={busy}>{t('cancelBtn')}</button>
        <button type="button" className="btn outline small" onClick={reset} disabled={busy || !nat}>{t('recenterBtn')}</button>
        <button type="button" className="btn primary small" onClick={confirm} disabled={busy || !nat}>
          {busy ? t('sendingWord') : t('validatePhotoBtn')}
        </button>
      </div>
    </Modal>
  );
}


function AvatarEditor({ user, onDone }) {
  const { t } = useLang();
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
      return setError(t('unsupportedFormatErr'));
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
      showToast(t('profilePhotoUpdatedToast'), 'success');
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
      showToast(t('profilePhotoRemovedToast'));
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function saveUrl() {
    const clean = url.trim();
    if (clean && !/^https?:\/\//i.test(clean)) return setError(t('invalidUrlErr'));
    setBusy(true); setError('');
    try {
      await api.put('/me/avatar', { avatarUrl: clean });
      showToast(clean ? t('photoViaUrlToast') : t('profilePhotoRemovedToast'), 'success');
      setUrl('');
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="card mb" style={{ maxWidth: 640 }}>
      <h3>{t('profilePhotoTitle')}</h3>
      <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
        <Avatar user={user} size={96} />
        <div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn primary small" disabled={busy} onClick={() => inputRef.current?.click()}>
              {busy ? '…' : t('uploadPhotoBtn')}
            </button>
            {user.avatarUrl && <button type="button" className="btn ghost small" disabled={busy} onClick={remove}>{t('removePhotoBtn')}</button>}
          </div>
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onFile} />
          <p className="help mt">{t('avatarHelp1')} <strong>{t('avatarHelpBold')}</strong> {t('avatarHelp2')}</p>
        </div>
      </div>
      <Field label={t('avatarUrlLbl')} help={t('avatarUrlHelp')}>
        <div style={{ display: 'flex', gap: 8 }}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" style={{ flex: 1 }} />
          <button type="button" className="btn outline small" disabled={busy} onClick={saveUrl}>{t('useBtn')}</button>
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
  const { t } = useLang();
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
      showToast(t('emailChangeSentToast'), 'success');
      setEmail(''); setPassword(''); setOpen(false);
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  async function cancel() {
    setBusy(true); setError('');
    try {
      await api.post('/me/cancel-email-change', {});
      showToast(t('emailChangeCancelledToast'));
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div>
      <Field label={t('accountEmailLbl')} help={t('emailNeverShownHelp')}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input value={user.email || ''} disabled style={{ flex: 1 }} />
          {user.emailVerified === 1
            ? <span className="badge green">{t('verifiedShort')}</span>
            : <span className="badge warn">{t('notVerifiedShort')}</span>}
        </div>
      </Field>
      {user.pendingEmail && (
        <div className="card verify-banner" style={{ marginBottom: 12 }}>
          <strong>{t('pendingChangeTitle')}</strong>
          <p className="mt">{t('pendingChangeText1')} <strong>{user.pendingEmail}</strong>. {t('pendingChangeText2')}</p>
          <button type="button" className="btn ghost small" disabled={busy} onClick={cancel}>{t('cancelChangeBtn')}</button>
        </div>
      )}
      {!open ? (
        <button type="button" className="btn outline small" onClick={() => setOpen(true)}>{t('changeEmailBtn')}</button>
      ) : (
        <form onSubmit={submit} className="card" style={{ background: 'var(--bg, #f7faf9)' }}>
          <Field label={t('newEmailLbl')} required>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="nouvelle@adresse.cm" />
          </Field>
          <Field
            label={user.hasGoogle ? t('currentPasswordGoogleLbl') : t('currentPasswordLbl')}
            required={!user.hasGoogle}
            help={user.hasGoogle ? t('googleNoPasswordHelp') : undefined}
          >
            <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required={!user.hasGoogle} />
          </Field>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn primary small" disabled={busy}>{busy ? t('sendingWord') : t('sendConfirmLinkBtn')}</button>
            <button type="button" className="btn ghost small" onClick={() => setOpen(false)}>{t('cancelBtn')}</button>
          </div>
          {error && <div className="error-text">{error}</div>}
        </form>
      )}
      {devToken && (
        <p className="mt">
          <Link className="btn outline small" to={`/verifier-email?token=${devToken}`}>{t('confirmEmailChangeDemo')}</Link>
        </p>
      )}
    </div>
  );
}

function EditProfile({ user, onDone }) {
  const { t } = useLang();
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
      showToast(t('profileUpdatedToast'), 'success');
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  const usernameHint = {
    checking: t('usernameCheckingShort'),
    free: t('usernameFreeShort'),
    taken: t('usernameTakenShort'),
    short: t('usernameShortHint'),
    current: t('usernameCurrentHelp')
  }[usernameState];

  return (
    <div className="narrow-col" style={{ maxWidth: 640 }}>
      <AvatarEditor user={user} onDone={onDone} />
      <form className="card" onSubmit={submit}>
        <h3>{t('personalInfoTitle')}</h3>
        <Field label={t('displayNameLbl')} help={t('displayNameHelp')}>
          <input value={form.displayName} onChange={(e) => set('displayName', e.target.value)} maxLength={60} placeholder={t('displayNamePlaceholder')} />
        </Field>
        <Field
          label={t('usernameLbl')}
          required
          help={usernameHint || t('usernameDefaultHelp')}
        >
          <input value={form.username} onChange={(e) => set('username', e.target.value)} required minLength={3} />
          {usernameState === 'free' && <div className="ok-text">{t('usernameFreeShort')}</div>}
          {usernameState === 'taken' && <div className="error-text">{t('usernameTakenShort')}</div>}
        </Field>

        <EmailChange user={user} onDone={onDone} />

        <div className="grid cols-2" style={{ gap: 12 }}>
          <Field label={t('phoneLbl')} help={t('emailNeverShownHelp')}>
            <input value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+237 6XX XX XX XX" />
          </Field>
          <Field label={t('birthDateLbl')} help={t('birthDateHelp')}>
            <input type="date" value={form.birthDate} onChange={(e) => set('birthDate', e.target.value)} max={new Date().toISOString().slice(0, 10)} />
          </Field>
        </div>

        <Field label={t('locality')} help={t('localityProfileHelp')}>
          <select value={form.cityId} onChange={(e) => set('cityId', e.target.value)}>
            <option value="">{t('notSetOpt')}</option>
            {(geo?.regions || []).map((r) => (
              <optgroup key={r.id} label={r.name}>
                {(r.cities || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </optgroup>
            ))}
          </select>
        </Field>

        <div className="grid cols-2" style={{ gap: 12 }}>
          <Field label={t('occupationLbl')} help={t('occupationHelp')}>
            <input value={form.occupation} onChange={(e) => set('occupation', e.target.value)} maxLength={80} placeholder={t('occupationPlaceholder')} />
          </Field>
          <Field label={t('websiteLbl')} help={t('occupationHelp')}>
            <input value={form.websiteUrl} onChange={(e) => set('websiteUrl', e.target.value)} placeholder={t('websitePlaceholder')} />
          </Field>
        </div>

        <Field label={t('bioOptionalLbl')} help={`${form.bio.length}/500 ${t('bioHelpSuffix')}`}>
          <textarea value={form.bio} onChange={(e) => set('bio', e.target.value)} maxLength={500} rows={4} placeholder={t('bioPlaceholder')} />
        </Field>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary mt" disabled={busy || usernameState === 'taken'}>
          {busy ? '…' : t('saveChangesBtn')}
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
  const { t } = useLang();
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
      showToast(t('prefsSavedToast'), 'success');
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
        <h3>{t('privacyTitle')}</h3>
        <ToggleRow
          label={t('publicProfileLbl')}
          help={t('publicProfileHelp')}
          value={prefs.profilePublic}
          disabled={busyKey === 'profilePublic'}
          onChange={(v) => toggle('profilePublic', v)}
        />
        <p className="help mt">{t('privacyAlwaysText1')} <strong>{t('privacyNeverWord')}</strong> {t('privacyAlwaysText2')}</p>
      </div>
      <div className="card">
        <h3>🔔 {t('notifications')}</h3>
        <ToggleRow
          label={t('typePriceAlerts')}
          help={t('priceAlertsHelp')}
          value={prefs.notifyPrices}
          disabled={busyKey === 'notifyPrices'}
          onChange={(v) => toggle('notifyPrices', v)}
        />
        <ToggleRow
          label={t('communityActivityLbl')}
          help={t('communityActivityHelp')}
          value={prefs.notifyComments}
          disabled={busyKey === 'notifyComments'}
          onChange={(v) => toggle('notifyComments', v)}
        />
        <ToggleRow
          label={t('moderationActionsLbl')}
          help={t('moderationActionsHelp')}
          value={prefs.notifyModeration}
          disabled={busyKey === 'notifyModeration'}
          onChange={(v) => toggle('notifyModeration', v)}
        />
        <p className="help mt">{t('importantNoticesHelp')}</p>
      </div>
    </div>
  );
}

function Security({ user }) {
  const { t } = useLang();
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
    if (next !== confirm) return setError(t('passwordsNoMatch'));
    try {
      await api.post('/auth/change-password', { current, next });
      showToast(t('passwordUpdatedDisconnectedToast'), 'success');
      setCurrent(''); setNext(''); setConfirm('');
    } catch (err) { setError(err.message); }
  }

  async function logoutAll() {
    setBusyAll(true);
    try {
      await api.post('/auth/logout-all', {});
      showToast(t('logoutAllDoneToast'));
      await logout();
      navigate('/');
    } catch (err) {
      showToast(err.message, 'error');
    } finally { setBusyAll(false); }
  }

  return (
    <div className="narrow-col" style={{ maxWidth: 640 }}>
      <div className="card mb">
        <h3>{t('accountSecurityTitle')}</h3>
        {loading ? <Loading /> : data && (
          <>
            <div className="meta">
              <span className="m">{t('emailVerifiedLbl')} {data.emailVerified ? t('yesWord') : t('noWord')}</span>
              <span className="m">{t('phoneVerifiedLbl')} {data.phoneVerified ? t('yesWord') : t('noWord')}</span>
              <span className="m">{t('lastLoginLbl')} {data.lastLoginAt ? timeAgo(data.lastLoginAt) : '—'}</span>
              <span className="m">{t('accountCreatedLbl')} {data.createdAt ? timeAgo(data.createdAt) : '—'}</span>
            </div>
            <div className="meta mt">
              <span className="m">
                {t('signInMethodLbl')} {user.hasGoogle ? 'Google ✓' : ''}{user.hasGoogle ? ` + ${t('password')}` : t('password')}
              </span>
              <span className="m">{t('consentGivenLbl')} {data.consentAt ? t('consentGivenWord') : '—'}</span>
            </div>
            {data.pendingEmail && (
              <p className="mt">
                <span className="badge warn">{t('pendingEmailBadge1')} {data.pendingEmail}</span>{' '}
                <span className="help">{t('pendingEmailHelp')}</span>
              </p>
            )}
          </>
        )}
        <p className="help mt">{t('securityPrivacyHelp')}</p>
      </div>

      <div className="card mb">
        <h3>{t('activeSessionsTitle')}</h3>
        <p className="muted">{t('sessionsHelp')}</p>
        {!confirmLogoutAll ? (
          <button type="button" className="btn outline small mt" onClick={() => setConfirmLogoutAll(true)}>
            {t('logoutAllDevicesBtn')}
          </button>
        ) : (
          <div className="verify-banner mt" style={{ padding: 12 }}>
            <strong>{t('confirmQ')}</strong>
            <p className="muted mt">{t('logoutAllConfirmText')}</p>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="btn danger small" disabled={busyAll} onClick={logoutAll}>
                {busyAll ? '…' : t('yesLogoutAllBtn')}
              </button>
              <button type="button" className="btn ghost small" onClick={() => setConfirmLogoutAll(false)}>{t('cancelBtn')}</button>
            </div>
          </div>
        )}
      </div>

      <form className="card" onSubmit={change}>
        <h3>{t('changePasswordTitle')}</h3>
        <Field label={t('currentPasswordLbl')} required><PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} required /></Field>
        <Field label={t('newPasswordLbl')} required><PasswordInput value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} /></Field>
        <PasswordStrength password={next} />
        <Field label={t('confirmLbl')} required><PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} /></Field>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary mt">{t('updateBtn')}</button>
        <p className="help mt">{t('passwordChangeHelp')}</p>
      </form>
    </div>
  );
}

function DeleteAccount() {
  const { t } = useLang();
  const { logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault(); setError('');
    if (confirm !== 'DELETE') return setError(t('typeDeleteErr'));
    try {
      await api.del('/me', { password, confirm: 'DELETE' });
      await logout();
      showToast(t('deleteAccountDoneToast'));
      navigate('/');
    } catch (err) { setError(err.message); }
  }

  return (
    <form className="card" onSubmit={submit} style={{ maxWidth: 560, borderColor: 'var(--danger-bg)' }}>
      <h3 style={{ color: 'var(--danger)' }}>{t('deleteAccountTitle')}</h3>
      <p className="muted">{t('deleteAccountText')}</p>
      <Field label={t('password')} required><PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
      <Field label={t('typeDeleteLbl')} required><input value={confirm} onChange={(e) => setConfirm(e.target.value)} required /></Field>
      {error && <div className="error-text">{error}</div>}
      <button className="btn danger mt">{t('deleteDefinitiveBtn')}</button>
    </form>
  );
}

// Profil public d'un autre utilisateur (sans e-mail, téléphone, IP ni signaux)
export function PublicProfile() {
  const { t } = useLang();
  const { id } = useParams();
  const { user } = useAuth();
  const [showReport, setShowReport] = useState(false);
  const { data, loading } = useAsync(() => api.get(`/users/${id}`), [id]);
  if (loading) return <div className="container"><Loading /></div>;
  if (!data?.user) return <div className="container"><EmptyState title={t('userNotFoundTitle')} /></div>;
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
              <span className="m">{t('reputationLbl')} {u.reputationScore}</span>
              <span className="m">{t('memberSince')} {timeAgo(u.createdAt)}</span>
              {u.cityName && <span className="m">📍 {u.cityName}</span>}
              {u.occupation && <span className="m">💼 {u.occupation}</span>}
              {u.isDemo === 1 && <DemoBadge />}
              {u.role === 'HEALTH_PROFESSIONAL' && <span className="badge info">{t('healthProVerifiedBadge')}</span>}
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
            <strong>{t('privateProfileTitle')}</strong>
            <p className="mt">{t('privateProfileText')}</p>
          </div>
        ) : (
        <div className="stat-grid mt">
          <div className="card kpi"><div className="n">{formatNumber(data.stats?.totalReports)}</div><div className="l">{t('statPublishedReports')}</div></div>
          <div className="card kpi"><div className="n">{formatNumber(data.stats?.totalConfirmations)}</div><div className="l">{t('statGivenConfirmations')}</div></div>
          <div className="card kpi"><div className="n">{data.reputation?.score ?? u.reputationScore}</div><div className="l">{t('statReputationShort')}</div></div>
        </div>
        )}
        {data.pharmacy && <p className="mt">{t('linkedToLbl')} <Link to={`/pharmacies/${data.pharmacy.pharmacyId}`}>{data.pharmacy.name}</Link></p>}
        {!isMe && <button className="btn ghost small mt" onClick={() => setShowReport(true)}>{t('reportUserBtn')}</button>}
        <p className="help mt">{t('reputationIndependenceHelp')}</p>
      </div>

      {!data.private && (
      <section className="section">
        <h2>{t('recentContributionsTitle')}</h2>
        {(data.recentContributions || []).length === 0 ? <EmptyState>{t('noPublicContribution')}</EmptyState> : (
          <div className="grid">
            {data.recentContributions.map((r) => (
              <div key={r.id} className="card">
                <div className="price-line"><span className="price-value">{formatPrice(r.price)}</span><TrustBadge score={r.trustScore} trust={r.trust} /></div>
                <div className="meta mt"><span className="m">🏪 {r.pharmacyName}</span><span className="m">✓ {r.confirmations} {t('confirmationsWord')}</span></div>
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
  const { t } = useLang();
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [devToken, setDevToken] = useState(null);
  async function resend() {
    setBusy(true);
    try {
      const r = await api.post('/auth/resend-verification', {});
      if (r.devToken) setDevToken(r.devToken);
      showToast(r.alreadyVerified ? t('alreadyVerifiedToast') : t('verificationEmailSentToast'), 'success');
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card verify-banner">
      <strong>{t('verifyEmailBannerTitle')}</strong>
      <p className="mt">{t('verifyEmailBannerText')}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn primary small" onClick={resend} disabled={busy}>
          {busy ? t('sendingWord') : t('resendVerifyBtn')}
        </button>
        {devToken && (
          <Link className="btn outline small" to={`/verifier-email?token=${devToken}`}>
            {t('verifyMyEmailDemo')}
          </Link>
        )}
      </div>
    </div>
  );
}
