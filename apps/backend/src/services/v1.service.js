import { query } from '../config/db.js';
import { HttpError } from '../utils/http-error.js';
import { authoritativeComponentPayload, calculateComponentMetrics, calculatePressureDrop } from '../../../../packages/engineering-core/src/index.js';

/**
 * P1 — aplikační služby veřejného API v1 (a MCP — sdílejí TÝMŽ kód i oprávnění).
 * Každá funkce je scopeovaná na companyId (multi-tenancy na SQL úrovni).
 * Výpočty vždy přes engineering-core — klient nikdy není zdrojem pravdy.
 */

export function parsePagination(q = {}, { maxLimit = 200, defaultLimit = 50 } = {}) {
  const limit = Math.min(maxLimit, Math.max(1, Number(q.limit) || defaultLimit));
  const offset = Math.max(0, Number(q.offset) || 0);
  return { limit, offset };
}

function assertProjectAccess(companyId, projectId) {
  return query('SELECT id FROM "Project" WHERE id = $1 AND "companyId" = $2', [projectId, companyId]);
}

export const v1Service = {
  async listProjects(companyId, q = {}) {
    const { limit, offset } = parsePagination(q);
    const rows = await query(
      `SELECT id, name, code, address, "createdAt", "updatedAt"
       FROM "Project" WHERE "companyId" = $1 ORDER BY "createdAt" DESC LIMIT $2 OFFSET $3`,
      [companyId, limit, offset]);
    const count = await query('SELECT COUNT(*)::int AS c FROM "Project" WHERE "companyId" = $1', [companyId]);
    return { data: rows.rows, pagination: { limit, offset, total: count.rows[0].c } };
  },

  async getProjectDetails(companyId, projectId) {
    const res = await assertProjectAccess(companyId, projectId);
    if (res.rows.length === 0) throw new HttpError(404, 'Projekt nebyl nalezen v této firmě.');
    const project = (await query(
      `SELECT id, name, code, address, lat, lng, radius, "createdAt", "updatedAt" FROM "Project" WHERE id = $1`,
      [projectId])).rows[0];
    const takeoffRuns = await query(
      `SELECT id, status, "itemCount", "createdAt" FROM "TakeoffRun" WHERE "projectId" = $1 AND "companyId" = $2 ORDER BY "createdAt" DESC LIMIT 10`,
      [projectId, companyId]);
    return { project, takeoffRuns: takeoffRuns.rows };
  },

  async getProjectDocuments(companyId, projectId, q = {}) {
    const access = await assertProjectAccess(companyId, projectId);
    if (access.rows.length === 0) throw new HttpError(404, 'Projekt nebyl nalezen v této firmě.');
    const { limit, offset } = parsePagination(q);
    const rows = await query(
      `SELECT id, "documentType", "documentNumber", status, "projectId", "createdAt"
       FROM "Document" WHERE "companyId" = $1 AND "projectId" = $2 ORDER BY "createdAt" DESC LIMIT $3 OFFSET $4`,
      [companyId, projectId, limit, offset]);
    return { data: rows.rows, pagination: { limit, offset } };
  },

  async getTakeoffRuns(companyId, projectId, q = {}) {
    const access = await assertProjectAccess(companyId, projectId);
    if (access.rows.length === 0) throw new HttpError(404, 'Projekt nebyl nalezen v této firmě.');
    const { limit, offset } = parsePagination(q);
    const rows = await query(
      `SELECT * FROM "TakeoffRun" WHERE "projectId" = $1 AND "companyId" = $2 ORDER BY "createdAt" DESC LIMIT $3 OFFSET $4`,
      [projectId, companyId, limit, offset]);
    return { data: rows.rows, pagination: { limit, offset } };
  },

  async getTakeoff(companyId, runId) {
    const run = await query('SELECT * FROM "TakeoffRun" WHERE id = $1 AND "companyId" = $2', [runId, companyId]);
    if (run.rows.length === 0) throw new HttpError(404, 'Výkaz nebyl nalezen v této firmě.');
    const items = await query(
      `SELECT id, "sourceGuid", kind, shape, description, quantity, unit, "surfaceAreaM2", "weightKg", "engineeringData"
       FROM "TakeoffItem" WHERE "runId" = $1 AND "companyId" = $2 ORDER BY kind`,
      [runId, companyId]);
    return { run: run.rows[0], items: items.rows };
  },

  async getIfcModels(companyId, projectId) {
    const access = await assertProjectAccess(companyId, projectId);
    if (access.rows.length === 0) throw new HttpError(404, 'Projekt nebyl nalezen v této firmě.');
    const rows = await query(
      `SELECT m.id, m.name, m.ifcSchema, m."sourceFileName", r."revisionNo", r."elementCount", r.checksum
       FROM "IfcModel" m LEFT JOIN "IfcModelRevision" r ON r."modelId" = m.id
       WHERE m."projectId" = $1 AND m."companyId" = $2 ORDER BY m."createdAt" DESC`,
      [projectId, companyId]);
    return { data: rows.rows };
  },

  async getInventory(companyId, q = {}) {
    const { limit, offset } = parsePagination(q, { defaultLimit: 100 });
    const rows = await query(
      `SELECT id, name, code, quantity, unit, "minQuantity", category, "purchasePrice", "sellPrice"
       FROM "InventoryItem" WHERE "companyId" = $1 ORDER BY name LIMIT $2 OFFSET $3`,
      [companyId, limit, offset]);
    return { data: rows.rows, pagination: { limit, offset } };
  },

  /** Serverově ověřená analýza rozměrů (MCP analyze_calculation) — čistý výpočet, žádný zápis. */
  async analyzeCalculation(companyId, payload = {}) {
    void companyId; // bezstavová operace — přesto firma scoping kvůli auditu
    // MCP/API vrstva posílá délku v metrech (lengthM), jádro počítá v mm (length).
    // Bez tohoto přemostění vrací plášť nulovou plochu — ověřeno testem tools.test.js.
    const geometry = {
      ...payload,
      length: payload.length ?? (payload.lengthM != null ? Number(payload.lengthM) * 1000 : undefined)
    };
    const metrics = calculateComponentMetrics(geometry);
    const pressure = calculatePressureDrop(payload);
    const verification = authoritativeComponentPayload(geometry);
    return { metrics, pressure, serverVerification: verification._verification };
  },

  /**
   * Návrh (draft) VZT kalkulace přes API — vždy označen jako DRAFT, nikdy
   * nepřepisuje existující schválená data. Kritické hodnoty přepočítává server.
   */
  async createCalculationDraft(user, payload = {}) {
    const verified = authoritativeComponentPayload(payload);
    const res = await query(
      `INSERT INTO "VztComponent" ("companyId", type, width, height, width2, height2, length, angle, "offset",
         "surfaceArea", weight, note, "createdAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NOW()) RETURNING *`,
      [user.companyId, String(verified.type || 'API draft | neznámý typ').slice(0, 200),
       verified.width, verified.height, verified.width2, verified.height2, verified.length,
       verified.angle, verified.offset, verified.surfaceArea, verified.weight,
       `[API v1 draft] ${verified.note || ''}`.slice(0, 1000)]);
    return { draft: res.rows[0], serverVerification: verified._verification };
  },

  /**
   * Workflow status — P2 etapa není implementována; vrací strukturovanou, upřímnou
   * odpověď (žádné vymýšlení falešných stavů) + stav výkazů jako proxy informaci.
   */
  async getWorkflowStatus(companyId) {
    const runs = await query(
      `SELECT status, COUNT(*)::int AS c FROM "TakeoffRun" WHERE "companyId" = $1 GROUP BY status`,
      [companyId]);
    return {
      workflowEngine: 'NOT_IMPLEMENTED (plán P2)',
      takeoffRunsByStatus: runs.rows,
      availableAutomations: []
    };
  }
};
