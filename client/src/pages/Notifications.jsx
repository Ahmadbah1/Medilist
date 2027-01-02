// Notifications : nouveau prix suivi, confirmations, commentaires, modération, re-vérification
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, timeAgo } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState } from '../components/ui.jsx';
import { getPushState, subscribePush, unsubscribePush } from '../push.js';

const ICONS = {
  PRICE_CONFIRMED: '✓',
  PRICE_REPORTED: '⚠',
  COMMENT_REPLY: '💬',
  FOLLOWED_MEDICINE_UPDATE: '💊',
  MODERATION_ACTION: '🛡',
  SYSTEM: 'ℹ'
};

export default function Notifications() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [tick, setTick] = useState(0);
  const [digestBusy, setDigestBusy] = useState(false);
  const { data, loading } = useAsync(() => api.get('/notifications?limit=100'), [tick]);

  async function sendDigest() {
    setDigestBusy(true);
    try {
      const r = await api.post('/me/digest', {});
      showToast(r.message || 'Récapitulatif envoyé.', r.noDrops ? 'info' : 'success');
      if (r.drops?.length) setTick((t) => t + 1);
    } catch (e) { showToast(e.message, 'error'); }
    finally { setDigestBusy(false); }
  }

  const [pushState, setPushState] = useState(null);
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    getPushState().then(setPushState).catch(() => setPushState({ supported: false, permission: 'unsupported', subscribed: false, configured: false }));
  }, []);

  async function togglePush() {
    setPushBusy(true);
    try {
      if (pushState?.subscribed) {
        await unsubscribePush();
        showToast('Notifications push désactivées sur cet appareil.', 'info');
      } else {
        await subscribePush();
        showToast('Notifications push activées sur cet appareil.', 'success');
      }
    } catch (e) {
      showToast(e.message || 'Action impossible.', 'error');
    } finally {
      setPushBusy(false);
      getPushState().then(setPushState).catch(() => {});
    }
  }

  async function markAllRead() {
    try { await api.post('/notifications/read', {}); setTick((t) => t + 1); }
    catch (e) { showToast(e.message, 'error'); }
  }

  async function open(n) {
    try { await api.post('/notifications/read', { ids: [n.id] }); } catch {}
    if (n.entityType === 'PRICE_REPORT') navigate(`/prix/${n.entityId}`);
    else if (n.entityType === 'POST') navigate(`/publications/${n.entityId}`);
    else if (n.entityType === 'COMMENT') navigate(`/publications/${n.entityId}`);
    else if (n.entityType === 'USER') navigate(`/utilisateurs/${n.entityId}`);
    else if (n.entityType === 'PHARMACY') navigate(`/pharmacies/${n.entityId}`);
  }

  if (!user) {
    return <div className="container"><div className="card center mt"><p>Connectez-vous pour voir vos notifications.</p><Link className="btn primary" to="/connexion">Se connecter</Link></div></div>;
  }
  if (loading && !data) return <div className="container"><Loading /></div>;
  const items = data?.notifications || [];

  return (
    <div className="container">
      <div className="page-head">
        <h1>Notifications</h1>
        <p className="muted">{data?.unread || 0} non lue(s) — limitées pour éviter le spam.</p>
      </div>
      <div className="card mb">
        <strong>📬 Récapitulatif hebdomadaire de votre localité</strong>
        <p className="muted mt">
          Les baisses de prix relevées cette semaine dans votre ville, envoyées à votre e-mail.
          {user.cityName ? <> Votre localité : <strong>{user.cityName}</strong> — <Link to="/profil">modifier</Link>.</> : <> Renseignez votre localité dans <Link to="/profil">votre profil</Link> pour l'activer.</>}
        </p>
        <button type="button" className="btn primary small" onClick={sendDigest} disabled={digestBusy}>
          {digestBusy ? 'Envoi…' : 'Recevoir le récapitulatif maintenant'}
        </button>
        <p className="help mt">Un seul envoi par semaine (lundi–dimanche). Il est aussi envoyé automatiquement chaque semaine si des baisses sont relevées.</p>
      </div>
      <div className="card mb">
        <strong>🔔 Alertes instantanées sur cet appareil (push)</strong>
        <p className="muted mt">
          Recevez les baisses de prix des médicaments suivis comme de vraies notifications,
          même quand l'application est fermée. L'e-mail reste disponible en parallèle.
        </p>
        {pushState === null ? (
          <p className="help mt">Vérification de l'appareil…</p>
        ) : !pushState.supported ? (
          <p className="help mt">Non pris en charge par ce navigateur. Sur iPhone, installez d'abord l'app (Partager → « Sur l'écran d'accueil »), puis revenez ici pour activer les notifications.</p>
        ) : !pushState.configured ? (
          <p className="help mt">Les notifications push ne sont pas encore activées sur le serveur.</p>
        ) : pushState.permission === 'denied' ? (
          <p className="help mt">Notifications bloquées dans les réglages du navigateur pour ce site. Autorisez-les, puis rechargez la page.</p>
        ) : pushState.subscribed ? (
          <>
            <p className="help mt">✅ Activées sur cet appareil.</p>
            <button type="button" className="btn ghost small mt" onClick={togglePush} disabled={pushBusy}>Désactiver sur cet appareil</button>
          </>
        ) : (
          <button type="button" className="btn primary small mt" onClick={togglePush} disabled={pushBusy}>
            {pushBusy ? 'Activation…' : 'Activer les notifications push'}
          </button>
        )}
      </div>
      <button className="btn outline small mb" onClick={markAllRead}>Tout marquer comme lu</button>
      {items.length === 0 ? <EmptyState title="Aucune notification">Vous serez notifié des confirmations, nouveaux prix suivis, commentaires et actions de modération.</EmptyState> : (
        <div className="card">
          {items.map((n) => (
            <button key={n.id} className={`notif-item ${n.isRead ? '' : 'unread'}`} style={{ width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderBottom: '1px solid var(--line)', cursor: 'pointer', font: 'inherit' }} onClick={() => open(n)}>
              <span style={{ fontSize: '1.25rem' }}>{ICONS[n.type] || '🔔'}</span>
              <span style={{ flex: 1 }}>
                <strong>{n.title}</strong>
                <span style={{ display: 'block' }}>{n.message}</span>
                <small>{timeAgo(n.createdAt)} · {n.type}</small>
              </span>
              {!n.isRead && <span className="badge info">Nouveau</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
