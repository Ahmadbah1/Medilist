// Connexion, inscription, récupération et réinitialisation du mot de passe
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { Field, DemoBadge } from '../components/ui.jsx';

export function Login() {
  const { login } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await login(identifier.trim(), password);
      showToast('Bienvenue sur MediList 🇨🇲', 'success');
      navigate('/profil');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="container" style={{ maxWidth: 480 }}>
      <div className="page-head center"><img className="auth-logo" src="/logo-full.png" alt="Logo MediList" width="92" height="89" /><h1>Connexion</h1><p className="muted">Retrouvez vos prix, contributions et notifications.</p></div>
      <form className="card" onSubmit={submit}>
        <Field label="E-mail ou nom d'utilisateur" required>
          <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} autoComplete="username" required />
        </Field>
        <Field label="Mot de passe" required>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </Field>
        {error && <div className="error-text" role="alert">{error}</div>}
        <button className="btn primary block mt" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
        <p className="help center mt">
          <Link to="/mot-de-passe-oublie">Mot de passe oublié ?</Link><br />
          Pas encore de compte ? <Link to="/inscription">Créer un compte gratuit</Link>
        </p>
        <div className="divider" />
        <p className="help center"><DemoBadge /> Comptes de démonstration (mot de passe <code>demo12345</code>) : <code>member</code>, <code>trustedcontributor</code>, <code>pharmacienne</code>, <code>moderator</code>, <code>admin</code>, <code>superadmin</code>.</p>
      </form>
    </div>
  );
}

export function Register() {
  const { register } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState({ username: '', email: '', phone: '', password: '', confirm: '', bio: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function set(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  async function submit(e) {
    e.preventDefault(); setError('');
    if (form.password !== form.confirm) return setError('Les mots de passe ne correspondent pas.');
    if (form.password.length < 8) return setError('Le mot de passe doit contenir au moins 8 caractères.');
    setBusy(true);
    try {
      await register({ username: form.username.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined, password: form.password, bio: form.bio.trim() || undefined });
      showToast('Compte créé. Bienvenue dans la communauté !', 'success');
      navigate('/profil');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <div className="container" style={{ maxWidth: 520 }}>
      <div className="page-head center"><img className="auth-logo" src="/logo-full.png" alt="Logo MediList" width="92" height="89" /><h1>Créer un compte</h1><p className="muted">Gratuit. Publiez des prix, confirmez ceux des autres, suivez des médicaments et recevez des notifications.</p></div>
      <form className="card" onSubmit={submit}>
        <Field label="Nom d'utilisateur" required help="Au moins 3 caractères, affiché publiquement.">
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
            <input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" required minLength={8} />
          </Field>
          <Field label="Confirmer" required>
            <input type="password" value={form.confirm} onChange={(e) => set('confirm', e.target.value)} autoComplete="new-password" required minLength={8} />
          </Field>
        </div>
        <Field label="Bio (facultatif)">
          <textarea value={form.bio} onChange={(e) => set('bio', e.target.value)} maxLength={500} style={{ minHeight: 70 }} />
        </Field>
        {error && <div className="error-text" role="alert">{error}</div>}
        <button className="btn primary block mt" disabled={busy}>{busy ? 'Création…' : 'Créer mon compte'}</button>
        <p className="help center mt">Déjà membre ? <Link to="/connexion">Se connecter</Link></p>
      </form>
    </div>
  );
}

export function ForgotPassword() {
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
      <div className="page-head center"><img className="auth-logo" src="/logo-full.png" alt="Logo MediList" width="92" height="89" /><h1>Mot de passe oublié</h1></div>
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
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required minLength={8} />
        </Field>
        <Field label="Confirmer" required>
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required minLength={8} />
        </Field>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary block mt" disabled={busy}>{busy ? '…' : 'Mettre à jour'}</button>
      </form>
    </div>
  );
}
