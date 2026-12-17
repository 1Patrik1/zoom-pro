import { store, LOCKED_API_URL } from '../lib/storage.js';

export function isNativeApk() {
  return typeof window !== 'undefined' && Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform());
}

export function getAiApiBase() {
  return LOCKED_API_URL;
}

export function setAiApiBase() {
  /* Backend URL je uzamcena na produkci */
}

export async function checkZoomAiHealth() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, code: 'OFFLINE', message: 'Zařízení je offline.' };
  }
  try {
    const res = await fetch(`${LOCKED_API_URL}/api/ai/health`);
    const data = await res.json().catch(() => ({}));
    return {
      ok: Boolean(res.ok && data.ok),
      code: data.code || String(res.status),
      model: data.model || null,
      message: res.status === 402 ? 'Vyčerpaný kredit Gemini API (AI Studio billing).' : res.status === 429 ? 'Překročen limit dotazů Gemini (zkus za chvíli).' : (data.message || null)
    };
  } catch (err) {
    return { ok: false, code: 'UNREACHABLE', message: err?.message || 'Backend není dostupný.' };
  }
}

export async function sendZoomAiMessage(prompt, history = []) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Jsi offline – Gemini vyžaduje připojení k internetu.');
  }
  const token = (await store.getToken().catch(() => '')) || '';
  if (!token) {
    throw new Error('Pro použití Gemini asistenta se prosím nejprve přihlaste.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(`${LOCKED_API_URL}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ prompt, history: Array.isArray(history) ? history : [] }),
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({ ok: false, message: 'Neplatná odpověď serveru.' }));
    if (!res.ok || !data.ok) {
      if (res.status === 402) throw new Error('Vyčerpaný kredit Gemini API — doplňte kredit v Google AI Studio.');
      if (res.status === 429) throw new Error('Překročen limit dotazů Gemini — zkuste to za chvíli.');
      throw new Error(data.message || 'Chyba AI serveru (HTTP ' + res.status + ').');
    }
    return data.text;
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('Server neodpověděl včas (timeout).');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
