import express from "express";
import { askGemini, checkGeminiHealth } from "../services/gemini-chat.service.js";
import { auth } from "../middleware/auth.js";

const router = express.Router();
const hits = new Map();
const WINDOW_MS = 60000;
const MAX_REQ_PER_WINDOW = 30;

// CORS pro PWA i Android Capacitor APK + parsování JSON
router.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Credentials", "true");
  } else {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  return next();
});

router.use(express.json({ limit: "1mb" }));

function rateLimit(req, res, next) {
  const ip = req.ip || req.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const entry = hits.get(ip) || { count: 0, resetAt: now + WINDOW_MS };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + WINDOW_MS;
  }
  entry.count += 1;
  hits.set(ip, entry);
  if (entry.count > MAX_REQ_PER_WINDOW) {
    return res.status(429).json({ ok: false, code: "RATE_LIMIT", message: "Příliš mnoho dotazů. Zkus to za chvíli." });
  }
  return next();
}

router.get("/health", async (req, res) => {
  const force = req.query?.force === "1" || req.query?.force === "true";
  const health = await checkGeminiHealth(force);
  return res.status(health.ok ? 200 : health.status).json(health);
});

async function handleAsk(req, res) {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  if (!prompt || prompt.length > 8000) {
    return res.status(400).json({ ok: false, code: "INVALID_INPUT", message: "Prompt musí mít 1 až 8000 znaků." });
  }
  const history = Array.isArray(body.history) ? body.history : [];
  // Bezpečný běh: systemInstruction je definován výhradně na serveru (ochrana proti prompt injection)
  const result = await askGemini(prompt, { history });
  if (!result.ok) {
    return res.status(result.status).json({ ok: false, code: result.code, message: result.message });
  }
  return res.json({ ok: true, text: result.text, model: result.model, latencyMs: result.latencyMs });
}

router.post("/ask", auth, rateLimit, handleAsk);
router.post("/chat", auth, rateLimit, handleAsk);

export default router;
