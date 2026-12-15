import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/http-error.js';

/** P1 — výkaz výměr: čtení, ruční opravy (množství/popis), srovnání revizí. Multi-tenant scoping. */
export const takeoffService = {
  async listRuns(user, projectId) {
    const res = await query(
      `SELECT * FROM "TakeoffRun" WHERE "projectId" = $1 AND "companyId" = $2 ORDER BY "createdAt" DESC`,
      [projectId, user.companyId]);
    return res.rows;
  },

  async getRun(user, runId) {
    const run = await query('SELECT * FROM "TakeoffRun" WHERE id = $1 AND "companyId" = $2', [runId, user.companyId]);
    if (run.rows.length === 0) throw new HttpError(404, 'Výkaz nebyl nalezen v této firmě.');
    const items = await query(
      `SELECT * FROM "TakeoffItem" WHERE "runId" = $1 AND "companyId" = $2 ORDER BY kind, "createdAt"`,
      [runId, user.companyId]);
    return { run: run.rows[0], items: items.rows };
  },

  /** Ruční oprava položky — vždy jen množství/popis; výpočetní pole zůstávají autoritě (jádro). */
  async patchItem(user, itemId, { quantity, description }) {
    return withTransaction(async (client) => {
      const res = await client.query(
        `UPDATE "TakeoffItem" SET
           quantity = CASE WHEN $2::double precision IS NULL THEN quantity ELSE $2 END,
           description = COALESCE($3, description),
           "manualOverride" = TRUE, "updatedAt" = NOW()
         WHERE id = $1 AND "companyId" = $4 RETURNING *`,
        [itemId, quantity != null ? Number(quantity) : null, description ?? null, user.companyId]);
      if (res.rows.length === 0) throw new HttpError(404, 'Položka nebyla nalezena v této firmě.');
      return res.rows[0];
    });
  }
};
