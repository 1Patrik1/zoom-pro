let cachedKey = null;

export function normalizeHistory(raw) {
  if (!raw || !Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const role = item.role === "model" || item.role === "assistant" ? "model" : "user";
    const text = typeof item.text === "string" ? item.text : (typeof item.content === "string" ? item.content : "");
    if (!text.trim()) continue;
    out.push({
      role,
      parts: [{ text: text.trim() }]
    });
  }
  return out;
}

export async function getApiKey() {
  if (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()) {
    return process.env.GEMINI_API_KEY.trim();
  }
  if (cachedKey) return cachedKey;
  try {
    const { query } = await import('../config/db.js');
    const result = await query('SELECT value FROM "PlatformSetting" WHERE "key" = $1', ['geminiApiKey']);
    const dbKey = result.rows[0]?.value?.value || null;
    if (dbKey) {
      cachedKey = String(dbKey).trim();
      return cachedKey;
    }
  } catch {
    // Databáze nemusí být dostupná nebo nakonfigurovaná
  }
  return null;
}

let lastHealth = null;
let lastHealthCheck = 0;
const HEALTH_CACHE_MS = 30_000;

export async function checkGeminiHealth(force = false) {
  const now = Date.now();
  if (!force && lastHealth && (now - lastHealthCheck < HEALTH_CACHE_MS)) {
    return lastHealth;
  }

  const apiKey = await getApiKey();
  if (!apiKey) {
    const res = {
      ok: false,
      status: 503,
      code: "MISSING_KEY",
      message: "GEMINI_API_KEY není nastaven v konfiguraci backendu ani v nastavení platformy.",
      model: null,
    };
    lastHealth = res;
    lastHealthCheck = now;
    return res;
  }

  const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
  const t0 = Date.now();
  try {
    const upstreamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const response = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-goog-api-key": apiKey
      },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Odpověz jedním slovem: OK" }] }]
      })
    });

    const ms = Date.now() - t0;
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      const res = {
        ok: false,
        status: response.status,
        code: response.status === 429 ? "QUOTA_EXCEEDED" : (response.status === 401 || response.status === 403 ? "INVALID_KEY" : "UPSTREAM_ERROR"),
        message: `Gemini API vrátilo chybu ${response.status}`,
        details: errText,
        model,
        latencyMs: ms
      };
      lastHealth = res;
      lastHealthCheck = now;
      return res;
    }

    const res = {
      ok: true,
      status: 200,
      model,
      latencyMs: ms
    };
    lastHealth = res;
    lastHealthCheck = now;
    return res;
  } catch (err) {
    const res = {
      ok: false,
      status: 502,
      code: "NETWORK_ERROR",
      message: "Nepodařilo se navázat spojení s Google Gemini API.",
      model,
      latencyMs: Date.now() - t0
    };
    lastHealth = res;
    lastHealthCheck = now;
    return res;
  }
}

export async function askGemini(prompt, { history = [], systemInstruction, model } = {}) {
  const cleanPrompt = typeof prompt === "string" ? prompt.trim() : "";
  if (!cleanPrompt) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_INPUT",
      message: "Prompt nesmí být prázdný."
    };
  }

  const apiKey = await getApiKey();
  if (!apiKey) {
    return {
      ok: false,
      status: 503,
      code: "MISSING_KEY",
      message: "Gemini API klíč není nakonfigurován. Vložte GEMINI_API_KEY do backend .env nebo nastavení platformy."
    };
  }

  const selectedModel = model || process.env.GEMINI_MODEL || "gemini-flash-latest";
  const safeHistory = normalizeHistory(history);
  const contents = [...safeHistory, { role: "user", parts: [{ text: cleanPrompt }] }];

  const defaultSystemInstruction =
    "Jsi Zoom-Pro AI asistent specializovaný na stavebnictví, VZT (vzduchotechniku), klimatizace, vytápění, revize, výpočty potrubí (Spiro, čtyřhran), stavební deník a BOZP. Odpovídej věcně, stručně a prakticky v českém jazyce. Pokud montér potřebuje radu z terénu, nabídni konkrétní technické řešení.";

  const bodyPayload = {
    contents,
    systemInstruction: {
      parts: [{ text: systemInstruction || defaultSystemInstruction }]
    },
    generationConfig: {
      temperature: 0.3,
      maxOutputTokens: 2048
    }
  };

  const t0 = Date.now();
  try {
    const upstreamUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(selectedModel)}:generateContent`;
    const response = await fetch(upstreamUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-goog-api-key": apiKey
      },
      signal: AbortSignal.timeout(30_000),
      body: JSON.stringify(bodyPayload)
    });

    const latencyMs = Date.now() - t0;
    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      return {
        ok: false,
        status: response.status,
        code: "UPSTREAM_ERROR",
        message: `Gemini API chyba (${response.status})`,
        details: errText,
        latencyMs
      };
    }

    const data = await response.json();
    const replyText =
      data?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join("\n") || "";

    return {
      ok: true,
      status: 200,
      text: replyText,
      model: selectedModel,
      latencyMs
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: "TIMEOUT_OR_NETWORK",
      message: err?.name === "AbortError" ? "Časový limit požadavku na AI vypršel." : "Chyba při komunikaci s Gemini API.",
      latencyMs: Date.now() - t0
    };
  }
}

export default {
  normalizeHistory,
  getApiKey,
  checkGeminiHealth,
  askGemini
};
