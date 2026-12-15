import { apiKeyService } from '../services/api-key.service.js';
import { HttpError } from '../utils/http-error.js';
import { query } from '../config/db.js';

/**
 * P1 — auth middleware pro veřejné API v1 a MCP.
 * Bearer API klíč → kontext { companyId, scopes, projectScope }.
 * Každé volání se audituje (ApiAuditLog) — audit nikdy nesmí rozbít požadavek.
 */

// Jednoduchý in-memory rate limiter per API klíč (instance-local).
// U Workers/multi-instance nasazení nahradit KV/Redis limiterem — zdokumentováno v plánu.
const rateBuckets = new Map(); // apiKeyId -> { windowStart, count }

function rateLimit(ctx, ip) {
  const now = Date.now();
  const windowMs = 60_000;
  let bucket = rateBuckets.get(ctx.apiKeyId);
  if (!bucket || now - bucket.windowStart > windowMs) {
    bucket = { windowStart: now, count: 0 };
    rateBuckets.set(ctx.apiKeyId, bucket);
  }
  bucket.count++;
  if (bucket.count > (ctx.rateLimitPerMinute || 120)) {
    throw new HttpError(429, 'Rate limit překročen (API klíč).');
  }
  // ochrana proti neomezenému růstu mapy
  if (rateBuckets.size > 10_000) rateBuckets.clear();
}

export async function apiAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
    if (!token) throw new HttpError(401, 'Chybí Bearer API klíč.');

    const ctx = await apiKeyService.authenticate(token, req.ip);
    if (!ctx) throw new HttpError(401, 'Neplatný nebo revokovaný API klíč.');

    rateLimit(ctx, req.ip);
    req.api = ctx;
    // kontext kompatibilní se službám očekávajícím user.companyId
    req.user = { id: null, companyId: ctx.companyId, role: 'API_KEY' };
    next();
  } catch (error) {
    next(error);
  }
}

export function requireScope(scope) {
  return (req, _res, next) => {
    try {
      if (!req.api || !req.api.scopes.has(scope)) {
        throw new HttpError(403, `API klíč nemá scope: ${scope}`);
      }
      // projektový scope: klíč vázaný na jeden projekt nesmí vidět ostatní projekty
      if (req.api.projectScope && req.params?.id && req.params.id !== req.api.projectScope) {
        throw new HttpError(403, 'API klíč je vázaný na jiný projekt.');
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function auditApiAccess(req, res, next) {
  res.on('finish', () => {
    const ctx = req.api;
    if (!ctx) return;
    query(
      `INSERT INTO "ApiAuditLog" ("companyId", "apiKeyId", method, path, status, ip)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [ctx.companyId, ctx.apiKeyId, req.method, req.originalUrl?.slice(0, 500) || '', res.statusCode, req.ip]
    ).catch(() => {});
  });
  next();
}
