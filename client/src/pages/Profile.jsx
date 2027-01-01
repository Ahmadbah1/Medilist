// Mon profil : contributions, publications, suivis, sauvegardes, paramètres, sécurité, suppression
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatNumber, timeAgo, formatPrice } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState, Avatar, RoleBadge, Field, TrustBadge, DemoBadge } from '../components/ui.jsx';
import { PasswordInput, PasswordStrength } from '../components/fields.jsx';
import PriceCard from '../components/PriceCard.jsx';
import ReportModal from '../components/ReportModal.jsx';

const TABS = [
  { key: 'contributions', label: 'Mes contributions' },
  { key: 'posts', label: 'Mes publications' },
  { key: 'follows', label: 'Médicaments suivis' },
  { key: 'saved', label: 'Sauvegardées' },
  { key: 'settings', label: 'Modifier profil' },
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
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <Avatar user={user} size={56} />
          <div>
            <h1 style={{ marginBottom: 2 }}>{user.username} <RoleBadge role={user.role} /></h1>
            <div className="meta">
              <span className="m">Réputation communautaire : {user.reputationScore}</span>
              <span className="m">Membre depuis {timeAgo(user.createdAt)}</span>
              {user.isDemo === 1 && <DemoBadge />}
              {user.status !== 'ACTIVE' && <span className="badge warn">{user.status}</span>}
            </div>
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
      {tab === 'settings' && <EditProfile user={user} onDone={async () => { await refresh(); showToast('Profil mis à jour.', 'success'); }} />}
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

function EditProfile({ user, onDone }) {
  const { showToast } = useToast();
  const [form, setForm] = useState({ username: user.username || '', bio: user.bio || '', avatarUrl: user.avatarUrl || '', phone: user.phone || '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function set(k, v) { setForm((f) => ({ ...f, [k]: v })); }

  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try {
      await api.put('/me', form);
      showToast('Profil mis à jour.', 'success');
      onDone?.();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <form className="card" onSubmit={submit} style={{ maxWidth: 560 }}>
      <h3>Modifier mon profil</h3>
      <Field label="Nom d'utilisateur"><input value={form.username} onChange={(e) => set('username', e.target.value)} /></Field>
      <Field label="E-mail (compte)" help="Non modifiable ici, jamais affiché publiquement."><input value={user.email || ''} disabled /></Field>
      <Field label="Téléphone" help="Jamais affiché publiquement."><input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
      <Field label="URL de l'avatar"><input value={form.avatarUrl} onChange={(e) => set('avatarUrl', e.target.value)} placeholder="https://…" /></Field>
      <Field label="Bio"><textarea value={form.bio} onChange={(e) => set('bio', e.target.value)} maxLength={500} /></Field>
      {error && <div className="error-text">{error}</div>}
      <button className="btn primary mt" disabled={busy}>{busy ? '…' : 'Enregistrer'}</button>
    </form>
  );
}

function Security({ user }) {
  const { showToast } = useToast();
  const { data, loading } = useAsync(() => api.get('/me/security'), []);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');

  async function change(e) {
    e.preventDefault(); setError('');
    if (next !== confirm) return setError('Les mots de passe ne correspondent pas.');
    try {
      await api.post('/auth/change-password', { current, next });
      showToast('Mot de passe mis à jour.', 'success');
      setCurrent(''); setNext(''); setConfirm('');
    } catch (err) { setError(err.message); }
  }

  return (
    <div style={{ maxWidth: 560 }}>
      <div className="card mb">
        <h3>Sécurité du compte</h3>
        {loading ? <Loading /> : data && (
          <div className="meta">
            <span className="m">E-mail vérifié : {data.emailVerified ? 'oui' : 'non'}</span>
            <span className="m">Téléphone vérifié : {data.phoneVerified ? 'oui' : 'non'}</span>
            <span className="m">Dernière connexion : {data.lastLoginAt ? timeAgo(data.lastLoginAt) : '—'}</span>
            <span className="m">Compte créé : {data.createdAt ? timeAgo(data.createdAt) : '—'}</span>
          </div>
        )}
        <p className="help mt">Confidentialité : e-mail, téléphone, IP et signaux anti-fraude ne sont jamais exposés publiquement.</p>
      </div>
      <form className="card" onSubmit={change}>
        <h3>Changer le mot de passe</h3>
        <Field label="Mot de passe actuel" required><PasswordInput value={current} onChange={(e) => setCurrent(e.target.value)} required /></Field>
        <Field label="Nouveau mot de passe" required><PasswordInput value={next} onChange={(e) => setNext(e.target.value)} required minLength={8} /></Field>
        <PasswordStrength password={next} />
        <Field label="Confirmer" required><PasswordInput value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} /></Field>
        {error && <div className="error-text">{error}</div>}
        <button className="btn primary mt">Mettre à jour</button>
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
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <Avatar user={u} size={56} />
          <div>
            <h1 style={{ marginBottom: 2 }}>{u.username} <RoleBadge role={u.role} /></h1>
            <div className="meta">
              <span className="m">Réputation : {u.reputationScore}</span>
              <span className="m">Membre depuis {timeAgo(u.createdAt)}</span>
              {u.isDemo === 1 && <DemoBadge />}
              {u.role === 'HEALTH_PROFESSIONAL' && <span className="badge info">Professionnel de santé vérifié</span>}
            </div>
            {u.bio && <p className="muted mt">{u.bio}</p>}
          </div>
        </div>
        <div className="stat-grid mt">
          <div className="card kpi"><div className="n">{formatNumber(data.stats?.totalReports)}</div><div className="l">Relevés publiés</div></div>
          <div className="card kpi"><div className="n">{formatNumber(data.stats?.totalConfirmations)}</div><div className="l">Confirmations données</div></div>
          <div className="card kpi"><div className="n">{data.reputation?.score ?? u.reputationScore}</div><div className="l">Réputation</div></div>
        </div>
        {data.pharmacy && <p className="mt">🏪 Lié à : <Link to={`/pharmacies/${data.pharmacy.pharmacyId}`}>{data.pharmacy.name}</Link></p>}
        {!isMe && <button className="btn ghost small mt" onClick={() => setShowReport(true)}>⚠ Signaler cet utilisateur</button>}
        <p className="help mt">La réputation est indépendante du Trust Score de chaque prix. Aucune donnée personnelle (e-mail, téléphone) n'est affichée.</p>
      </div>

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
