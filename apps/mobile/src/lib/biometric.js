// Biometrické přihlášení — Face ID / Fingerprint (nikdy nepřepisuje user objekt!)
import { store } from './storage.js';

function encodeSecret(str) {
  try {
    return btoa(unescape(encodeURIComponent(String(str || ''))));
  } catch {
    return '';
  }
}

function decodeSecret(raw) {
  try {
    return raw ? decodeURIComponent(escape(atob(raw))) : null;
  } catch {
    try { return raw ? atob(raw) : null; } catch { return null; }
  }
}

export const bio = {
  async isAvailable() {
    try {
      const mod = await import('@aparajita/capacitor-biometric-auth');
      const { BiometricAuth } = mod;
      const info = await BiometricAuth.checkBiometry();
      return Boolean(info?.isAvailable);
    } catch { return false; }
  },
  async saveCredentials(email, password) {
    try {
      await store.setBioEmail(email);
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem('bio:pwd', encodeSecret(password));
      }
    } catch {}
  },
  async authenticate() {
    const mod = await import('@aparajita/capacitor-biometric-auth');
    const { BiometricAuth } = mod;
    await BiometricAuth.authenticate({
      reason: 'Přihlášení do Zoom Pro',
      cancelTitle: 'Zrušit',
      allowDeviceCredential: true,
      iosFallbackTitle: 'Použít heslo',
      androidTitle: 'Přihlaste se',
      androidSubtitle: 'Použijte otisk prstu / Face ID'
    });
    const email = await store.getBioEmail();
    const pwd = typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem('bio:pwd') : null;
    return { email, password: decodeSecret(pwd) };
  }
};
