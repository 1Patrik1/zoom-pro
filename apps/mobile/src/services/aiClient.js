import { Preferences } from '@capacitor/preferences';

const STORAGE_URL_KEY = "zoom_ai_api_url";

export function isNativeApk() {
  return typeof window !== "undefined" && Boolean(window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform());
}

export function getAiApiBase() {
  try {
    const saved = typeof localStorage !== "undefined" ? (localStorage.getItem(STORAGE_URL_KEY) || "").trim() : "";
    if (saved) return saved.replace(/\/+$/, "");
  } catch {}
  const envUrl = (typeof import.meta !== "undefined" && import.meta.env && import.meta.env.VITE_API_URL) ? String(import.meta.env.VITE_API_URL).trim() : "";
  return envUrl.replace(/\/+$/, "");
}

export function setAiApiBase(url) {
  try {
    const clean = String(url || "").trim().replace(/\/+$/, "");
    if (clean) localStorage.setItem(STORAGE_URL_KEY, clean);
    else localStorage.removeItem(STORAGE_URL_KEY);
  } catch {}
}

function buildEndpoint(suffix) {
  const base = getAiApiBase();
  if (isNativeApk() && !base) {
    throw new Error("V APK nastav adresu backend serveru (ikona ozubeného kola v chatu nebo VITE_API_URL).");
  }
  return base + suffix;
}

export async function checkZoomAiHealth() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: false, code: "OFFLINE", message: "Zařízení je offline." };
  }
  try {
    const res = await fetch(buildEndpoint("/api/ai/health"));
    const data = await res.json().catch(() => ({}));
    return { ok: Boolean(res.ok && data.ok), code: data.code || String(res.status), model: data.model || null, message: data.message || null };
  } catch (err) {
    return { ok: false, code: "UNREACHABLE", message: err?.message || "Backend není dostupný." };
  }
}

export async function sendZoomAiMessage(prompt, history = []) {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("Jsi offline – Gemini vyžaduje připojení k internetu.");
  }
  let token = '';
  if (!isNativeApk() && typeof localStorage !== "undefined") {
    token = (localStorage.getItem("token") || "").trim();
  }
  if (!token) {
    const stored = await Preferences.get({ key: 'token' });
    token = String(stored.value || '').trim();
  }
  if (!token) {
    throw new Error("Pro použití Gemini asistenta se prosím nejprve přihlaste.");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25000);
  try {
    const res = await fetch(buildEndpoint("/api/ai/chat"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({ prompt, history: Array.isArray(history) ? history : [] }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({ ok: false, message: "Neplatná odpověď serveru." }));
    if (!res.ok || !data.ok) {
      throw new Error(data.message || "Chyba AI serveru (HTTP " + res.status + ").");
    }
    return data.text;
  } catch (err) {
    if (err && err.name === "AbortError") throw new Error("Server neodpověděl včas (timeout).");
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
