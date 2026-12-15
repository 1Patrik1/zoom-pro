import assert from "node:assert/strict";
import path from "node:path";
import { pathToFileURL } from "node:url";

const mod = await import(pathToFileURL(path.resolve("apps/backend/src/services/gemini-chat.service.js")).href);
const svc = mod.default || mod;

assert.equal(typeof svc.askGemini, "function", "askGemini musí být funkce");
assert.equal(typeof svc.checkGeminiHealth, "function", "checkGeminiHealth musí být funkce");
assert.deepEqual(svc.normalizeHistory(null), [], "null history nesmí shodit .map");
assert.deepEqual(svc.normalizeHistory({ bad: true }), [], "ne-pole history nesmí shodit .map");

const emptyRes = await svc.askGemini("   ");
assert.equal(emptyRes.ok, false, "Prázdný prompt musí selhat");
assert.equal(emptyRes.code, "INVALID_INPUT", "Kód pro prázdný prompt musí být INVALID_INPUT");

console.log("OK [CONTRACT_TESTS] Všechny unit/edge-case kontroly prošly.");
