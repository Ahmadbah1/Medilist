// Notifications : nouveau prix suivi, confirmations, commentaires, modération, re-vérification
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, timeAgo } from '../api.js';
import { useAuth, useToast } from '../AuthContext.jsx';
import { useAsync } from '../hooks.js';
import { Loading, EmptyState } from '../components/ui.jsx';
import { getPushState, subscribePush, unsubscribePush } from '../push.js';
import { useLang } from '../i18n.jsx';

const ICONS = {
  PRICE_CONFIRMED: '✓',
  PRICE_REPORTED: '⚠',
  COMMENT_REPLY: '💬',
  FOLLOWED_MEDICINE_UPDATE: '💊',
  MODERATION_ACTION: '🛡',
  SYSTEM: 'ℹ'
};

export default function Notifications() {
  const { t } = useLang();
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
      showToast(r.message || t('digestSentFallback'), r.noDrops ? 'info' : 'success');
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
        showToast(t('pushDisabledToast'), 'info');
      } else {
        await subscribePush();
        showToast(t('pushEnabledToast'), 'success');
      }
    } catch (e) {
      showToast(e.message || t('actionImpossible'), 'error');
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
    return <div className="container"><div className="card center mt"><p>{t('loginToSeeNotifs')}</p><Link className="btn primary" to="/connexion">{t('signInBtn')}</Link></div></div>;
  }
  if (loading && !data) return <div className="container"><Loading /></div>;
  const items = data?.notifications || [];

  return (
    <div className="container">
      <div className="page-head">
        <h1>{t('notifications')}</h1>
        <p className="muted">{data?.unread || 0} {t('unreadLineSuffix')}</p>
      </div>
      <div className="card mb">
        <strong>{t('weeklyDigestTitle')}</strong>
        <p className="muted mt">
          {t('weeklyDigestText')}
          {user.cityName ? <> {t('yourLocality')} <strong>{user.cityName}</strong> — <Link to="/profil">{t('editLink')}</Link>.</> : <> {t('setLocalityIntro')} <Link to="/profil">{t('yourProfile')}</Link> {t('setLocalityEnd')}</>}
        </p>
        <button type="button" className="btn primary small" onClick={sendDigest} disabled={digestBusy}>
          {digestBusy ? t('sendingWord') : t('getDigestNow')}
        </button>
        <p className="help mt">{t('digestHelp')}</p>
      </div>
      <div className="card mb">
        <strong>{t('pushCardTitle')}</strong>
        <p className="muted mt">
          {t('pushCardText')}
        </p>
        {pushState === null ? (
          <p className="help mt">{t('checkingDevice')}</p>
        ) : !pushState.supported ? (
          <p className="help mt">{t('pushUnsupported')}</p>
        ) : !pushState.configured ? (
          <p className="help mt">{t('pushNotConfigured')}</p>
        ) : pushState.permission === 'denied' ? (
          <p className="help mt">{t('pushDenied')}</p>
        ) : pushState.subscribed ? (
          <>
            <p className="help mt">{t('pushEnabledLbl')}</p>
            <button type="button" className="btn ghost small mt" onClick={togglePush} disabled={pushBusy}>{t('pushDisableBtn')}</button>
          </>
        ) : (
          <button type="button" className="btn primary small mt" onClick={togglePush} disabled={pushBusy}>
            {pushBusy ? t('activatingWord') : t('pushActivateBtn')}
          </button>
        )}
      </div>
      <button className="btn outline small mb" onClick={markAllRead}>{t('markAllReadBtn')}</button>
      {items.length === 0 ? <EmptyState title={t('noNotificationsTitle')}>{t('noNotificationsText')}</EmptyState> : (
        <div className="card">
          {items.map((n) => (
            <button key={n.id} className={`notif-item ${n.isRead ? '' : 'unread'}`} style={{ width: '100%', textAlign: 'left', background: 'transparent', border: 'none', borderBottom: '1px solid var(--line)', cursor: 'pointer', font: 'inherit' }} onClick={() => open(n)}>
              <span style={{ fontSize: '1.25rem' }}>{ICONS[n.type] || '🔔'}</span>
              <span style={{ flex: 1 }}>
                <strong>{n.title}</strong>
                <span style={{ display: 'block' }}>{n.message}</span>
                <small>{timeAgo(n.createdAt)} · {n.type}</small>
              </span>
              {!n.isRead && <span className="badge info">{t('newBadge')}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
