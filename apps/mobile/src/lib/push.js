import { PushNotifications } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Device } from '@capacitor/device';
import { api } from './api.js';
import { playCriticalAlarm } from './alerts.js';

export const HAS_FIREBASE_CONFIG = false;

export async function ensureLocalNotifications() {
  try {
    const perm = await LocalNotifications.requestPermissions();
    if (perm?.display && perm.display !== 'granted') {
      return { ok: false, reason: 'denied' };
    }
    await LocalNotifications.createChannel({
      id: 'zoom-pro-alerts',
      name: 'Zoom Pro upozornění',
      description: 'Chaty, kolize a důležité změny',
      importance: 4,
      visibility: 1,
      sound: 'default',
      vibration: true
    }).catch(() => {});
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: error?.message || 'Lokální notifikace nejsou dostupné' };
  }
}

export async function registerPush(token) {
  const local = await ensureLocalNotifications();
  if (!HAS_FIREBASE_CONFIG) {
    return local.ok
      ? { ok: true, mode: 'local', message: 'Lokální oznámení aktivní (FCM není v této APK nakonfigurován).' }
      : { ok: false, reason: local.reason || 'denied' };
  }

  try {
    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') return { ok: false, reason: 'denied' };
    await PushNotifications.createChannel({
      id: 'zoom-pro-alerts',
      name: 'Zoom Pro upozornění',
      description: 'Chaty, podpora a důležité změny',
      importance: 5,
      visibility: 1,
      sound: 'default',
      vibration: true
    }).catch(() => {});
    const device = await Device.getInfo().catch(() => null);

    return await new Promise((resolve) => {
      let settled = false;
      let handles = [];
      const timer = setTimeout(() => finish({ ok: false, reason: 'timeout' }), 10000);
      const finish = async (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        await Promise.all(handles.map((handle) => handle.remove().catch(() => {})));
        resolve(result);
      };

      (async () => {
        try {
          handles = await Promise.all([
            PushNotifications.addListener('registration', async (t) => {
              try {
                await api.request('/api/devices/register', {
                  method: 'POST',
                  token,
                  body: { pushToken: t.value, platform: device?.platform || 'android' }
                });
                await finish({ ok: true, mode: 'fcm', token: t.value });
              } catch (error) {
                await finish({ ok: false, reason: `server-registration-failed: ${error.message}` });
              }
            }),
            PushNotifications.addListener('registrationError', (err) => finish({ ok: false, reason: err?.error || 'registrationError' })),
            PushNotifications.addListener('pushNotificationReceived', (n) => {
              LocalNotifications.schedule({
                notifications: [{
                  id: Math.floor(Date.now() % 2147483000),
                  title: n.title || 'Zoom Pro',
                  body: n.body || 'Máte nové upozornění.',
                  channelId: 'zoom-pro-alerts'
                }]
              }).catch(() => {});
              playCriticalAlarm({ times: 1, seconds: 2 }).catch(() => {});
            })
          ]);
          await PushNotifications.register();
        } catch (error) {
          await finish({ ok: false, reason: error?.message || 'register-failed' });
        }
      })();
    });
  } catch (error) {
    return { ok: false, reason: error?.message || 'push-error' };
  }
}
