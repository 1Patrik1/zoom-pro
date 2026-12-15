import fs from "node:fs";
import path from "node:path";

const envFile = path.join("apps", "backend", ".env");
if (!process.env.GEMINI_API_KEY && fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
    const m = line.match(/^GEMINI_API_KEY=(.+)$/);
    if (m) process.env.GEMINI_API_KEY = m[1].trim().replace(/^["']|["']$/g, "");
  }
}
const key = (process.env.GEMINI_API_KEY || "").trim();
if (!key) {
  console.error("FAIL [MISSING_KEY]: GEMINI_API_KEY není nastaven.");
  process.exit(1);
}
const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
const t0 = Date.now();
const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":generateContent", {
  method: "POST",
  headers: { "Content-Type": "application/json", "X-goog-api-key": key },
  body: JSON.stringify({ contents: [{ parts: [{ text: "Odpověz jedním slovem: OK" }] }] }),
});
const ms = Date.now() - t0;
if (res.status === 401 || res.status === 403) { console.error("FAIL [INVALID_KEY] HTTP " + res.status); process.exit(1); }
if (res.status === 429) { console.error("FAIL [QUOTA_EXCEEDED] HTTP 429"); process.exit(1); }
if (!res.ok) { console.error("FAIL [UPSTREAM_ERROR] HTTP " + res.status); process.exit(1); }
const data = await res.json();
const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
console.log("OK [GEMINI_HEALTH] model=" + model + " latency=" + ms + "ms reply=" + JSON.stringify(reply.slice(0, 30)));
