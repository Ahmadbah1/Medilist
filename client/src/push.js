// Notifications push (PWA) : état, activation et désactivation sur cet appareil.
import { api, currentLang } from './api.js';

export function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

/** État actuel : support navigateur, configuration serveur, permission, abonnement. */
export async function getPushState() {
  if (!pushSupported()) {
    return { supported: false, permission: 'unsupported', subscribed: false, configured: false, publicKey: null };
  }
  const meta = await api.get('/meta').catch(() => ({}));
  let subscribed = false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    subscribed = Boolean(sub);
  } catch {
    /* état inconnu : on considère l'appareil non abonné */
  }
  return {
    supported: true,
    permission: Notification.permission,
    subscribed,
    configured: Boolean(meta.pushPublicKey),
    publicKey: meta.pushPublicKey || null
  };
}

/** Demande la permission puis abonne cet appareil (enregistre la clé côté serveur). */
export async function subscribePush() {
  const state = await getPushState();
  if (!state.configured || !state.publicKey) {
    throw new Error(currentLang() === 'en' ? 'Push notifications are not yet enabled on the server.' : 'Les notifications push ne sont pas encore activées sur le serveur.');
  }
  const permission = await Notification.requestPermission();
  if (permission === 'denied') {
    throw new Error(currentLang() === 'en' ? 'Notifications blocked in the browser. Allow them in the site settings, then try again.' : 'Notifications bloquées dans le navigateur. Autorisez-les dans les réglages du site, puis réessayez.');
  }
  if (permission !== 'granted') {
    throw new Error(currentLang() === 'en' ? 'Permission not granted.' : 'Autorisation non accordée.');
  }
  let reg = await navigator.serviceWorker.getRegistration();
  if (!reg) reg = await navigator.serviceWorker.register('/sw.js');
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(state.publicKey)
  });
  const json = sub.toJSON();
  await api.post('/push/subscribe', { endpoint: json.endpoint, keys: json.keys });
  return sub;
}

/** Désabonné cet appareil (serveur + navigateur). */
export async function unsubscribePush() {
  let reg = null;
  try {
    reg = await navigator.serviceWorker.getRegistration();
  } catch {
    /* ignore */
  }
  const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
  if (sub) {
    await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe().catch(() => {});
  } else {
    await api.post('/push/unsubscribe', {}).catch(() => {});
  }
}
