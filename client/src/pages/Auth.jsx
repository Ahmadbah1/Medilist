// Connexion, inscription, récupération et réinitialisation du mot de passe
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { Field, DemoBadge } from '../components/ui.jsx';
import { PasswordInput, PasswordStrength } from '../components/fields.jsx';
import { useLang } from '../i18n.jsx';

// Bouton « Continuer avec Google » — affiché uniquement si le serveur a
// GOOGLE_CLIENT_ID/SECRET configurés (voir /api/meta -> googleAuth).
function GoogleButton({ label }) {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    api.get('/meta').then((m) => setEnabled(Boolean(m.googleAuth))).catch(() => {});
  }, []);
  if (!enabled) return null;
  return (
    <>
      <div className="divider" />
      <a className="btn outline block google-btn" href="/api/auth/google">
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
        </svg>
        <span>{label}</span>
      </a>
    </>
  );
}

export function Login() {
  const { t } = useLang();
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const oauthError = searchParams.get('error');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await login(identifier.trim(), password);
      showToast('Bienvenue sur MediList', 'success');
      navigate('/profil');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="container" style={{ maxWidth: 480 }}>
      <div className="page-head center"><img className="auth-logo" src="/logo-full.png" alt="Logo MediList" width="92" height="89" /><h1>{t('loginTitle')}</h1><p className="muted">{t('loginSubtitle')}</p></div>
      <form className="card" onSubmit={submit}>
        <Field label={t('identifier')} required>
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required />
        </Field>
        <Field label={t('password')} required>
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        {oauthError && (
          <div className="error-text" role="alert">
            {oauthError === 'google_not_configured'
              ? 'La connexion Google n’est pas encore activée sur ce site.'
              : 'La connexion Google a échoué. Réessayez ou connectez-vous avec votre mot de passe.'}
          </div>
        )}
        {error && <div className="error-text" role="alert">{error}</div>}
        <button className="btn primary block mt" disabled={busy}>{busy ? t('signingIn') : t('signInBtn')}</button>
        <GoogleButton label="Continuer avec Google" />
        <p className="help center mt">
          <Link to="/mot-de-passe-oublie">{t('forgotPasswordLink')}</Link><br />
          {t('noAccountYet')} <Link to="/inscription">{t('createFreeAccount')}</Link>
        </p>
        <div className="divider" />
        <p className="help center"><DemoBadge /> Comptes de démonstration (mot de passe <code>demo12345</code>) : <code>member</code>, <code>trustedcontributor</code>, <code>pharmacienne</code>, <code>moderator</code>, <code>admin</code>, <code>superadmin</code>.</p>
      </form>
    </div>
  );
}

export function Register() {
  const { t } = useLang();
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', email: '', phone: '', password: '', confirm: '', bio: '' });
  const [consent, setConsent] = useState(false);
  const [usernameState, setUsernameState] = useState('idle'); // idle | checking | available | taken | short
  const [done, setDone] = useState(null); // { email, devToken } après inscription réussie (mode démo sans SMTP)

  // Disponibilité du nom d'utilisateur en direct (debounce 400 ms)
  useEffect(() => {
    const u = form.username.trim();
    if (u.length < 3) { setUsernameState(u ? 'short' : 'idle'); return; }
    setUsernameState('checking');
    const t = setTimeout(() => {
      api.get(`/auth/check-username?username=${encodeURIComponent(u)}`)
        .then((d) => setUsernameState(d.available ? 'available' : 'taken'))
        .catch(() => setUsernameState('idle'));
    }, 400);
    return () => clearTimeout(t);
  }, [form.username]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function set(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  async function submit(e) {
    e.preventDefault(); setError('');
    if (form.password !== form.confirm) return setError('Les mots de passe ne correspondent pas.');
    if (form.password.length < 8) return setError('Le mot de passe doit contenir au moins 8 caractères.');
    if (!consent) return setError('Veuillez accepter les conditions d’utilisation pour continuer.');
    if (usernameState === 'taken') return setError('Ce nom d’utilisateur est déjà pris.');
    setBusy(true);
    try {
      const r = await register({ username: form.username.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined, password: form.password, bio: form.bio.trim() || undefined, consent: true });
      showToast('Compte créé. Bienvenue dans la communauté !', 'success');
      if (r?.devToken) { setDone({ email: form.email.trim(), devToken: r.devToken }); return; }
      showToast('📧 Un e-mail de confirmation vient d’être envoyé — cliquez le lien pour vérifier votre adresse.', 'info');
      navigate('/profil');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="container" style={{ maxWidth: 520 }}>
      <div className="page-head center"><img className="auth-logo" src="/logo-full.png" alt="Logo MediList" width="92" height="89" /><h1>{t('registerTitle')}</h1><p className="muted">{t('registerSubtitle')}</p></div>
      {done ? (
        <div className="card center">
          <h2>Compte créé 🎉</h2>
          <p>Un e-mail de confirmation a été envoyé à <strong>{done.email}</strong>.<br />Cliquez sur le lien reçu pour vérifier votre adresse (valide 24 heures).</p>
          {done.devToken && (
            <p className="help mt">
              Démonstration sans e-mail réel :{' '}
              <Link className="btn outline small" to={`/verifier-email?token=${done.devToken}`}>✅ Vérifier mon e-mail (démo)</Link>
            </p>
          )}
          <p className="mt"><Link className="btn primary" to="/profil">Aller à mon profil</Link></p>
        </div>
      ) : (
      <form className="card" onSubmit={submit}>
        <Field label="Nom d'utilisateur" required help={usernameState === 'available' ? '✅ Ce nom d’utilisateur est disponible' : usernameState === 'taken' ? '❌ Ce nom d’utilisateur est déjà pris' : usernameState === 'checking' ? 'Vérification de la disponibilité…' : usernameState === 'short' ? 'Au moins 3 caractères requis.' : 'Au moins 3 caractères, affiché publiquement.'}>
          <input value={form.username} onChange={(e) => set('username', e.target.value)} autoComplete="username" required minLength={3} />
        </Field>
        <Field label="E-mail" required help="Jamais affiché publiquement.">
          <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} autoComplete="email" required />
        </Field>
        <Field label="Téléphone (facultatif)" help="Format international recommandé, ex. +2376XXXXXXXX. Jamais affiché publiquement.">
          <input type="tel" value={form.phone} onChange={(e) => set('phone', e.target.value)} autoComplete="tel" placeholder="+2376 XX XX XX XX" />
        </Field>
        <div className="field-row">
          <Field label="Mot de passe" required help="8 caractères minimum.">
            <PasswordInput value={form.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" required minLength={8} />
          </Field>
          <Field label="Confirmer" required>
            <PasswordInput value={form.confirm} onChange={(e) => set('confirm', e.target.value)} autoComplete="new-password" required minLength={8} />
          </Field>
        </div>
        <PasswordStrength password={form.password} />
        <Field label="Bio (facultatif)">
          <textarea value={form.bio} onChange={(e) => set('bio', e.target.value)} maxLength={500} style={{ minHeight: 70 }} />
        </Field>
        {error && <div className="error-text" role="alert">{error}</div>}
        <label className="consent-row">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
          <span>J’accepte les <Link to="/conditions" target="_blank" rel="noreferrer">conditions d’utilisation</Link> de MediList.</span>
        </label>
        <button className="btn primary block mt" disabled={busy}>{busy ? t('creatingAccount') : t('createAccount')}</button>
        <GoogleButton label={t('googleRegister')} />
        <p className="help center mt">{t('alreadyMember')} <Link to="/connexion">{t('signInBtn')}</Link></p>
      </form>
      )}
    </div>
  );
}

export function ForgotPassword() {
  const { t } = useLang();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [devToken, setDevToken] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault(); setError('');
    try {
      const r = await api.post('/auth/forgot-password', { email: email.trim() });
      setMessage(r.message || 'Si un compte existe, un lien a été envoyé.');
      if (r.devToken) setDevToken(r.devToken);
    } catch (err) { setError(err.message); }
  }

  return (
    <div className="container" style={{ maxWidth: 480 }}>
      <div className="page-head center"><img className="auth-logo" src="/logo-full.png" alt="Logo MediList" width="92" height="89" /><h1>{t('forgotTitle')}</h1></div>
      <form className="card" onSubmit={submit}>
        <Field label="E-mail" required>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        {message && <div className="notice" style={{ background: 'var(--ok-bg)', color: 'var(--ok)', borderRadius: 10, textAlign: 'left', marginTop: 10 }}>{message}</div>}
        {devToken && (
          <div className="notice demo mt" style={{ textAlign: 'left', borderRadius: 10 }}>
            <strong>Mode démonstration</strong> — aucun e-mail réel n'est envoyé. Votre jeton de réinitialisation :
            <div style={{ wordBreak: 'break-all', margin: '8px 0' }}><code>{devToken}</code></div>
            <Link className="btn primary small" to={`/reinitialiser?token=${encodeURIComponent(devToken)}`}>Réinitialiser mon mot de passe</Link>
          </div>
        )}
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary block mt">Recevoir un lien</button>
        <p className="help center mt"><Link to="/connexion">Retour à la connexion</Link></p>
      </form>
    </div>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [token, setToken] = useState(params.get('token') || '');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setError('');
    if (password !== confirm) return setError('Les mots de passe ne correspondent pas.');
    setBusy(true);
    try {
      await api.post('/auth/reset-password', { token: token.trim(), password });
      showToast('Mot de passe mis à jour. Connectez-vous.', 'success');
      navigate('/connexion');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="container" style={{ maxWidth: 480 }}>
      <div className="page-head center"><img className="auth-logo" src="/logo-full.png" alt="Logo MediList" width="92" height="89" /><h1>Nouveau mot de passe</h1></div>
      <form className="card" onSubmit={submit}>
        <Field label="Jeton reçu" required>
          <textarea value={token} onChange={(e) => setToken(e.target.value)} style={{ minHeight: 60 }} />
        </Field>
        <Field label="Nouveau mot de passe" required help="8 caractères minimum.">
          <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={8} />
        </Field>
        <PasswordStrength password={password} />
        <Field label="Confirmer" required>
          <PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required minLength={8} />
        </Field>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary block mt" disabled={busy}>{busy ? '…' : 'Mettre à jour'}</button>
      </form>
    </div>
  );
}

// Page d'arrivée du lien de vérification d'e-mail (/verifier-email?token=…)
export function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const { refresh } = useAuth();
  const [state, setState] = useState('loading'); // loading | ok | error
  const [message, setMessage] = useState('');
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    const token = searchParams.get('token');
    if (!token) {
      setState('error');
      setMessage('Lien de vérification absent.');
      return;
    }
    api.post('/auth/verify-email', { token })
      .then(async (r) => {
        setState('ok');
        setChanged(!!r.changed);
        setMessage(r.message || 'Adresse e-mail vérifiée.');
        await refresh().catch(() => {});
      })
      .catch((e) => {
        setState('error');
        setMessage(e.message || 'Lien invalide ou expiré.');
      });
  }, [searchParams, refresh]);

  return (
    <div className="container" style={{ maxWidth: 480 }}>
      <div className="card center mt">
        {state === 'loading' && (
          <>
            <h1>📧 Vérification…</h1>
            <p className="muted">Confirmation de votre adresse e-mail en cours.</p>
          </>
        )}
        {state === 'ok' && (
          <>
            <h1>{changed ? '✅ Adresse e-mail mise à jour' : '✅ E-mail vérifié'}</h1>
            <p>{message}</p>
            <p className="mt"><Link className="btn primary" to="/profil">Aller à mon profil</Link></p>
          </>
        )}
        {state === 'error' && (
          <>
            <h1>⚠️ Lien invalide ou expiré</h1>
            <p className="muted">{message}</p>
            <p className="help mt">Connectez-vous, puis demandez un renvoi depuis votre profil (section Sécurité).</p>
            <p className="mt"><Link className="btn primary" to="/connexion">Se connecter</Link></p>
          </>
        )}
      </div>
    </div>
  );
}
