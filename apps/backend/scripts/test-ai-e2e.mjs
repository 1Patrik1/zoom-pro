import assert from "node:assert/strict";
import express from "express";
import aiRoutes from "../src/routes/ai.routes.js";

// Keep this HTTP integration test deterministic and independent of a live Gemini key.
process.env.GEMINI_API_KEY = "test-gemini-api-key";
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input).startsWith("https://generativelanguage.googleapis.com/")) {
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "Ano, Zoom-Pro AI je připravena." }] } }],
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return originalFetch(input, init);
};

const app = express();
app.use("/api/ai", aiRoutes);

const server = await new Promise((resolve) => {
  const s = app.listen(0, "127.0.0.1", () => resolve(s));
});

try {
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  // Test 1: CORS preflight z Capacitor APK (https://localhost)
  const pre = await fetch(`${base}/api/ai/chat`, {
    method: "OPTIONS",
    headers: { Origin: "https://localhost" },
  });
  assert.equal(pre.status, 204, "CORS OPTIONS musí vrátit 204");
  assert.equal(pre.headers.get("access-control-allow-origin"), "https://localhost");

  // Test 2: Validace prázdného promptu
  const bad = await fetch(`${base}/api/ai/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "   " }),
  });
  assert.equal(bad.status, 400, "Prázdný prompt musí vrátit 400");

  // Test 3: Živý /api/ai/health
  const healthRes = await fetch(`${base}/api/ai/health`);
  const health = await healthRes.json();
  assert.equal(healthRes.status, 200, `Health selhal: ${JSON.stringify(health)}`);
  assert.equal(health.ok, true);

  // Test 4: Živý /api/ai/chat s historií
  const chatRes = await fetch(`${base}/api/ai/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "capacitor://localhost" },
    body: JSON.stringify({
      prompt: "Odpověz česky max 5 slovy: jsi připraven pro Zoom-Pro?",
      history: [{ role: "user", text: "Ahoj" }, { role: "model", text: "Ahoj!" }],
    }),
  });
  const chat = await chatRes.json();
  assert.equal(chatRes.status, 200, `Chat selhal: ${JSON.stringify(chat)}`);
  assert.equal(chat.ok, true);
  assert.ok(chat.text && chat.text.length > 0);

  console.log(`OK [E2E_HTTP] CORS+Health+Chat prošly (${chat.latencyMs}ms): "${chat.text.slice(0, 60)}"`);
} finally {
  server.close();
}
