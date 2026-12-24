// Biometrické přihlášení — Face ID / Fingerprint
// Bezpečnostní pravidlo (P0): nikdy nepřepisuje user objekt v Preferences a nikdy neukládá heslo do localStorage!
import { store } from './storage.js';

function purgeLegacyLocalSecrets() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem('bio:pwd');
    }
  } catch {}
}

export const bio = {
  purgeLegacyLocalSecrets,
  async isAvailable() {
    purgeLegacyLocalSecrets();
    try {
      const mod = await import('@aparajita/capacitor-biometric-auth');
      const { BiometricAuth } = mod;
      const info = await BiometricAuth.checkBiometry();
      return Boolean(info?.isAvailable);
    } catch {
      return false;
    }
  },
  async saveCredentials(email) {
    purgeLegacyLocalSecrets();
    try {
      if (email) await store.setBioEmail(email);
    } catch {}
  },
  async authenticate() {
    purgeLegacyLocalSecrets();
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
    const [email, token, user] = await Promise.all([
      store.getBioEmail(),
      store.getToken(),
      store.getUser()
    ]);
    return { email, token, user };
  }
};
