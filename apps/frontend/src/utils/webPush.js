import { api } from '../api/client.js';

const VAPID_KEY_CACHE = 'zp_vapid_public_key';

function decodeVapidKey(value) {
  const normalized = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(normalized + '='.repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function canUseWebPush() {
  return typeof window !== 'undefined'
    && 'Notification' in window
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && window.isSecureContext;
}

function friendlyError(error) {
  if (error?.name === 'NotAllowedError') return new Error('Oznámení jsou zablokovaná. Povolte je v nastavení prohlížeče nebo telefonu.');
  if (error?.name === 'InvalidStateError') return new Error('Service worker ještě není připravený. Obnovte stránku a zkuste to znovu.');
  return error instanceof Error ? error : new Error(String(error || 'Aktivace push selhala.'));
}

export async function getWebPushStatus(token) {
  const supported = canUseWebPush();
  if (!supported) return { supported: false, permission: 'unsupported', registered: false };
  const registration = await navigator.serviceWorker.getRegistration('/');
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  return {
    supported: true,
    permission: Notification.permission,
    registered: Boolean(subscription),
    endpoint: subscription?.endpoint || null
  };
}

export async function registerWebPush(token, { requestPermission = false } = {}) {
  if (!token) return { ok: false, reason: 'missing-token' };
  if (!canUseWebPush()) {
    return { ok: false, reason: window.isSecureContext ? 'unsupported' : 'https-required' };
  }

  try {
    let permission = Notification.permission;
    if (permission !== 'granted' && requestPermission) permission = await Notification.requestPermission();
    if (permission !== 'granted') return { ok: false, reason: permission };

    const response = await api.request('/api/devices/public-key', { token, cache: 'no-store' });
    const publicKey = response.publicKey;
    if (!publicKey) return { ok: false, reason: 'missing-public-key' };

    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    const previousKey = localStorage.getItem(VAPID_KEY_CACHE);
    if (subscription && previousKey && previousKey !== publicKey) {
      await subscription.unsubscribe();
      subscription = null;
    }
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: decodeVapidKey(publicKey)
      });
    }

    const serialized = subscription.toJSON();
    if (!serialized.endpoint || !serialized.keys?.p256dh || !serialized.keys?.auth) {
      return { ok: false, reason: 'invalid-subscription' };
    }
    await api.request('/api/devices/register', {
      method: 'POST', token,
      body: { platform: 'web', pushSubscription: serialized }
    });
    localStorage.setItem(VAPID_KEY_CACHE, publicKey);
    return { ok: true, subscription, endpoint: serialized.endpoint };
  } catch (error) {
    const normalized = friendlyError(error);
    console.error('[web-push] registration failed', normalized);
    return { ok: false, reason: normalized.message, error: normalized };
  }
}

export async function autoRegisterWebPush(token) {
  if (!token || !canUseWebPush() || Notification.permission !== 'granted') {
    return { ok: false, reason: 'not-granted' };
  }
  return registerWebPush(token);
}

export { canUseWebPush };
