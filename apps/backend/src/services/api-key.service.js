import { query } from '../config/db.js';
import { HttpError } from '../utils/http-error.js';
import { createHash, randomBytes } from 'node:crypto';

/**
 * P1 — API klíče pro veřejné API v1 a MCP.
 * Bezpečnost (zadání §7): klíče se ukládají VÝHRADNĚ jako sha256 hashe;
 * plaintext se zobrazí přesně jednou při vytvoření. Scopes jsou whitelisted.
 */
export const API_SCOPE_CATALOG = Object.freeze([
  'projects:read',
  'takeoff:read',
  'documents:read',
  'inventory:read',
  'calculations:read',
  'calculations:write',
  'mcp:use'
]);

function sha256(text) {
  return createHash('sha256').update(String(text)).digest('hex');
}

function generateKey() {
  const secret = randomBytes(24).toString('hex'); // 48 hex znaků
  return { plaintext: `zp_${secret}`, keyPrefix: `zp_${secret.slice(0, 6)}`, keyHash: sha256(`zp_${secret}`) };
}

function validateScopes(scopes) {
  if (!Array.isArray(scopes) || scopes.length === 0) {
    throw new HttpError(400, `Scopes musí být neprázdné pole z: ${API_SCOPE_CATALOG.join(', ')}`);
  }
  for (const scope of scopes) {
    if (!API_SCOPE_CATALOG.includes(scope)) {
      throw new HttpError(400, `Neznámý scope: ${scope}. Povolené: ${API_SCOPE_CATALOG.join(', ')}`);
    }
  }
  return [...new Set(scopes)];
}

export const apiKeyService = {
  /** Vytvoří klíč; plaintext vrátí PŘESNĚ JEDNOU v odpovědi. */
  async create(user, { name, scopes, projectScope = null, rateLimitPerMinute = 120 } = {}) {
    if (!name || String(name).trim().length < 2) throw new HttpError(400, 'Název klíče musí mít alespoň 2 znaky.');
    const validScopes = validateScopes(scopes);
    const limit = Number.isFinite(Number(rateLimitPerMinute)) ? Math.min(1000, Math.max(10, Number(rateLimitPerMinute))) : 120;
    const { plaintext, keyPrefix, keyHash } = generateKey();
    const res = await query(
      `INSERT INTO "ApiKey" ("companyId", name, "keyPrefix", "keyHash", scopes, "projectScope", "rateLimitPerMinute", "createdBy")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, name, "keyPrefix", scopes, "projectScope", "rateLimitPerMinute", "createdAt"`,
      [user.companyId, String(name).trim().slice(0, 100), keyPrefix, keyHash, JSON.stringify(validScopes), projectScope, limit, user.id]);
    return { apiKey: res.rows[0], plaintext }; // plaintext jen jednou — pak už jen hash
  },

  /** Ověření klíče (Bearer token). Vrací kontext nebo null. */
  async authenticate(plaintextKey, ip = null) {
    if (typeof plaintextKey !== 'string' || !plaintextKey.startsWith('zp_')) return null;
    const keyHash = sha256(plaintextKey);
    const res = await query(
      `SELECT id, "companyId", scopes, "projectScope", "rateLimitPerMinute", "revokedAt"
       FROM "ApiKey" WHERE "keyHash" = $1`,
      [keyHash]);
    const key = res.rows[0];
    if (!key || key.revokedAt) return null;
    // best-effort usage tracking — nikdy nesmí rozbít požadavek
    query('UPDATE "ApiKey" SET "lastUsedAt" = NOW(), "lastUsedIp" = $2 WHERE id = $1', [key.id, ip]).catch(() => {});
    return {
      apiKeyId: key.id,
      companyId: key.companyId,
      scopes: new Set(Array.isArray(key.scopes) ? key.scopes : JSON.parse(key.scopes || '[]')),
      projectScope: key.projectScope,
      rateLimitPerMinute: key.rateLimitPerMinute
    };
  },

  async list(user) {
    const res = await query(
      `SELECT id, name, "keyPrefix", scopes, "projectScope", "rateLimitPerMinute", "revokedAt", "lastUsedAt", "createdAt"
       FROM "ApiKey" WHERE "companyId" = $1 ORDER BY "createdAt" DESC`,
      [user.companyId]);
    return res.rows;
  },

  async revoke(user, keyId) {
    const res = await query(
      `UPDATE "ApiKey" SET "revokedAt" = NOW() WHERE id = $1 AND "companyId" = $2 AND "revokedAt" IS NULL RETURNING id`,
      [keyId, user.companyId]);
    if (res.rows.length === 0) throw new HttpError(404, 'Klíč nebyl nalezen (nebo již byl revokován).');
    return { revoked: true, id: res.rows[0].id };
  }
};
