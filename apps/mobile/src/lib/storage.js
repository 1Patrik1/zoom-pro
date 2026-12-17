import { Preferences } from '@capacitor/preferences';
import { get, set, del, update, keys as idbKeys } from 'idb-keyval';

export const LOCKED_API_URL = 'https://api.zoom-pro.app';

const SESSION_KEYS = ['token', 'user', 'geofenceSession', 'geofenceConfig', 'gpsAttendanceEnabled'];

export const store = {
  async setToken(t) { await Preferences.set({ key: 'token', value: t || '' }); },
  async getToken() { const { value } = await Preferences.get({ key: 'token' }); return value || null; },
  async setUser(u) { await Preferences.set({ key: 'user', value: JSON.stringify(u || null) }); },
  async getUser() { const { value } = await Preferences.get({ key: 'user' }); try { return JSON.parse(value); } catch { return null; } },
  async setApiUrl() { /* Backend URL je bezpečnostně uzamčena na produkci */ },
  async getApiUrl() { return LOCKED_API_URL; },
  async setAlarmMelody(value) { await Preferences.set({ key: 'alarmMelody', value: value || 'siren' }); },
  async getAlarmMelody() { const { value } = await Preferences.get({ key: 'alarmMelody' }); return value || 'siren'; },
  async setGpsAttendanceEnabled(enabled) { await Preferences.set({ key: 'gpsAttendanceEnabled', value: enabled ? 'true' : 'false' }); },
  async getGpsAttendanceEnabled() { const { value } = await Preferences.get({ key: 'gpsAttendanceEnabled' }); return value === 'true'; },
  async setGeofenceSession(session) { await Preferences.set({ key: 'geofenceSession', value: JSON.stringify(session || null) }); },
  async getGeofenceSession() { const { value } = await Preferences.get({ key: 'geofenceSession' }); try { return JSON.parse(value); } catch { return null; } },
  async setGeofenceConfig(config) { await Preferences.set({ key: 'geofenceConfig', value: JSON.stringify(config || null) }); },
  async getGeofenceConfig() { const { value } = await Preferences.get({ key: 'geofenceConfig' }); try { return JSON.parse(value); } catch { return null; } },
  async setBioEmail(email) { await Preferences.set({ key: 'bio_email', value: String(email || '') }); },
  async getBioEmail() { const { value } = await Preferences.get({ key: 'bio_email' }); return value || null; },
  // Bezpecne odhlaseni: smaze pouze session klice, nerozbije ostatni nastaveni ani nativni pluginy
  async clearSession() {
    for (const key of SESSION_KEYS) {
      await Preferences.remove({ key }).catch(() => {});
    }
  },
  async clear() {
    await this.clearSession();
  }
};

export const queue = {
  async push(item) {
    const id = `q:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    await set(id, { ...item, id, ts: Date.now(), attempts: 0 });
    return id;
  },
  async list() {
    const ks = (await idbKeys()).filter((k) => String(k).startsWith('q:'));
    const items = await Promise.all(ks.map(async (k) => ({ key: k, val: await get(k) })));
    return items.filter(({ val }) => val).sort((a, b) => a.val.ts - b.val.ts);
  },
  async remove(key) { await del(key); },
  async update(key, patch) { await update(key, (cur) => cur && { ...cur, ...patch }); }
};
