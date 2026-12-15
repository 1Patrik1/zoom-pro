import { query } from '../config/db.js';
import { HttpError } from '../utils/http-error.js';

/**
 * P1 — idempotencia zápisových operací API v1 (zadání §7).
 * Klient pošle hlavičku Idempotency-Key; stejný klíč + firma + endpoint vrátí
 * uloženou odpověď místo provedení duplicitního zápisu.
 */
export function idempotency(storeResponse = true) {
  return async (req, res, next) => {
    try {
      const key = req.headers['idempotency-key'];
      if (!key || typeof key !== 'string') return next(); // bez klíče = klasické chování
      const idemKey = key.slice(0, 200);
      const endpoint = `${req.method} ${req.route?.path || req.path}`;

      const existing = await query(
        `SELECT "responseStatus", "responseBody" FROM "ApiIdempotencyKey"
         WHERE "companyId" = $1 AND endpoint = $2 AND "idempotencyKey" = $3`,
        [req.api?.companyId, endpoint, idemKey]);
      if (existing.rows.length > 0) {
        return res.status(existing.rows[0].responseStatus || 200).json(existing.rows[0].responseBody);
      }

      const originalJson = res.json.bind(res);
      res.json = (body) => {
        if (storeResponse && res.statusCode < 400 && req.api?.companyId) {
          query(
            `INSERT INTO "ApiIdempotencyKey" ("companyId", "idempotencyKey", endpoint, "responseStatus", "responseBody")
             VALUES ($1, $2, $3, $4, $5) ON CONFLICT ("companyId", endpoint, "idempotencyKey") DO NOTHING`,
            [req.api.companyId, idemKey, endpoint, res.statusCode, body]
          ).catch(() => {});
        }
        return originalJson(body);
      };
      next();
    } catch (error) {
      next(error);
    }
  };
}
