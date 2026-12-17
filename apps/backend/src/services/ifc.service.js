import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/http-error.js';
import { recognizeElementType, recognizeShape, extractDimensions } from '../utils/ifc-recognizer.js';
import { computeTakeoffItem } from '../utils/takeoff-calc.js';
import { createHash } from 'node:crypto';

/**
 * P1 — IFC/BIM import a automatický výkaz výměr.
 * Bezpečnost: každý dotaz je scopeovaný na user.companyId (multi-tenancy).
 * Server NIKDY nepřebírá vypočtené hodnoty od klienta — plochu a hmotnost
 * každého prvku přepočítává engineering-core (computeTakeoffItem).
 * Import je idempotentní: stejný checksum souboru → znovupoužitá revize.
 */
export const ifcService = {
  async createModel(user, { projectId, name, ifcSchema = 'IFC4', sourceFileName = null, fileSizeBytes = null, contentBase64 = null, elements = [], note = null }) {
    if (!projectId) throw new HttpError(400, 'projectId je povinný.');
    if (!Array.isArray(elements) || elements.length === 0) throw new HttpError(400, 'Import bez VZT prvků — elements pole je prázdné.');
    if (elements.length > 20000) throw new HttpError(413, 'Model obsahuje příliš mnoho prvků (limit 20 000 v jedné dávce).');

    const project = await query('SELECT id FROM "Project" WHERE id = $1 AND "companyId" = $2', [projectId, user.companyId]);
    if (project.rows.length === 0) throw new HttpError(404, 'Projekt nebyl nalezen v této firmě.');

    const checksum = createHash('sha256').update(String(contentBase64 || JSON.stringify(elements))).digest('hex');

    return withTransaction(async (client) => {
      const modelRes = await client.query(
        `INSERT INTO "IfcModel" ("companyId", "projectId", name, "sourceFileName", "fileSizeBytes", ifcSchema, "uploadedBy")
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [user.companyId, projectId, name || sourceFileName || 'IFC model', sourceFileName, fileSizeBytes, ifcSchema === 'IFC2X3' ? 'IFC2X3' : 'IFC4', user.id]
      );
      const model = modelRes.rows[0];

      // Idempotence: stejný checksum → znovupoužijeme existující revizi modelu
      const existing = await client.query(
        `SELECT id, "revisionNo" FROM "IfcModelRevision" WHERE "modelId" = $1 AND checksum = $2 LIMIT 1`,
        [model.id, checksum]
      );
      if (existing.rows.length > 0) {
        return { model, revision: existing.rows[0], reused: true, itemCount: 0 };
      }

      const countRes = await client.query('SELECT COUNT(*)::int AS c FROM "IfcModelRevision" WHERE "modelId" = $1', [model.id]);
      const revisionRes = await client.query(
        `INSERT INTO "IfcModelRevision" ("companyId", "modelId", "revisionNo", checksum, "elementCount", note, "createdBy")
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [user.companyId, model.id, countRes.rows[0].c + 1, checksum, elements.length, note, user.id]
      );
      const revision = revisionRes.rows[0];

      const runRes = await client.query(
        `INSERT INTO "TakeoffRun" ("companyId", "projectId", "revisionId", status, trigger, "startedAt", "createdBy")
         VALUES ($1, $2, $3, 'RUNNING', 'MANUAL', NOW(), $4) RETURNING *`,
        [user.companyId, projectId, revision.id, user.id]
      );
      const run = runRes.rows[0];

      let itemCount = 0;
      for (const raw of elements) {
        const { kind, isVzt } = recognizeElementType(raw.ifcType, raw.predefinedType);
        if (!isVzt) continue; // ne-VZT prvky (stěny, podlahy…) se do výkazu nedostávají
        const shape = recognizeShape({ predefinedType: raw.predefinedType, props: raw.props || {}, hasDiameter: !!(raw.props && raw.props.Diameter != null) });
        const dims = extractDimensions(raw.props || {});
        const elRes = await client.query(
          `INSERT INTO "IfcElement" ("companyId", "revisionId", guid, ifcType, "predefinedType", kind, shape, name,
             "widthMm", "heightMm", "lengthMm", "diameterMm", "surfaceAreaM2", "weightKg", material, "floorName", "spaceName", properties)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
           ON CONFLICT ("revisionId", guid) DO NOTHING
           RETURNING id`,
          [user.companyId, revision.id, String(raw.guid || '').slice(0, 22), raw.ifcType, raw.predefinedType || null, kind,
           shape === 'UNKNOWN' ? 'UNKNOWN' : shape, raw.name || null,
           dims.widthMm, dims.heightMm, dims.lengthMm, dims.diameterMm,
           null, null, raw.material || null, raw.floorName || null, raw.spaceName || null,
           JSON.stringify(raw.props || {})]
        );
        if (elRes.rows.length === 0) continue;
        const elementId = elRes.rows[0].id;

        // výpočet VÝHRADNĚ serverem přes engineering-core
        const item = computeTakeoffItem({
          guid: raw.guid, ifcType: raw.ifcType, name: raw.name, predefinedType: raw.predefinedType,
          kind, shape, ...dims
        });
        await client.query(
          `INSERT INTO "TakeoffItem" ("companyId", "runId", "elementId", "sourceGuid", kind, shape, description,
             quantity, unit, "surfaceAreaM2", "weightKg", "engineeringData")
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
          [user.companyId, run.id, elementId, raw.guid || null, item.kind, item.shape, item.description,
           item.quantity, item.unit, item.surfaceAreaM2, item.weightKg, JSON.stringify(item.engineeringData)]
        );
        itemCount++;
      }

      await client.query('UPDATE "TakeoffRun" SET status = $1, "itemCount" = $2, "finishedAt" = NOW() WHERE id = $3',
        [itemCount > 0 ? 'COMPLETED' : 'FAILED', itemCount, run.id]);
      await client.query('UPDATE "IfcModelRevision" SET "elementCount" = $1 WHERE id = $2', [itemCount, revision.id]);

      return { model, revision, run: { ...run, status: itemCount > 0 ? 'COMPLETED' : 'FAILED', itemCount }, itemCount };
    });
  },

  async listModels(user, projectId) {
    const res = await query(
      `SELECT m.*, r."revisionNo", r.checksum, r."elementCount"
       FROM "IfcModel" m
       LEFT JOIN LATERAL (
         SELECT "revisionNo", checksum, "elementCount"
         FROM "IfcModelRevision"
         WHERE "modelId" = m.id AND "companyId" = m."companyId"
         ORDER BY "revisionNo" DESC
         LIMIT 1
       ) r ON TRUE
       WHERE m."projectId" = $1 AND m."companyId" = $2
       ORDER BY m."createdAt" DESC`, [projectId, user.companyId]);
    return res.rows;
  },

  async getModelElements(user, modelId) {
    const model = await query(
      `SELECT m.id, m."projectId", m.name, m."sourceFileName", m."ifcSchema",
              r.id AS "revisionId", r."revisionNo"
       FROM "IfcModel" m
       JOIN LATERAL (
         SELECT id, "revisionNo"
         FROM "IfcModelRevision"
         WHERE "modelId" = m.id AND "companyId" = m."companyId"
         ORDER BY "revisionNo" DESC
         LIMIT 1
       ) r ON TRUE
       WHERE m.id = $1 AND m."companyId" = $2
       LIMIT 1`, [modelId, user.companyId]
    );
    if (!model.rows.length) throw new HttpError(404, 'IFC model nebyl nalezen.');

    const result = await query(
      `SELECT e.id, e.guid, e.ifcType, e."predefinedType", e.kind, e.shape, e.name,
              e."widthMm", e."heightMm", e."lengthMm", e."diameterMm",
              e.material, e."floorName", e."spaceName", e.properties,
              t.id AS "takeoffItemId", t.kind AS "takeoffKind", t.description AS "takeoffDescription",
              t.quantity, t.unit, t."surfaceAreaM2", t."weightKg", t."manualOverride"
       FROM "IfcElement" e
       LEFT JOIN LATERAL (
         SELECT ti.*
         FROM "TakeoffItem" ti
         JOIN "TakeoffRun" tr ON tr.id = ti."runId" AND tr."companyId" = ti."companyId"
         WHERE ti."elementId" = e.id AND ti."companyId" = e."companyId"
         ORDER BY tr."createdAt" DESC
         LIMIT 1
       ) t ON TRUE
       WHERE e."revisionId" = $1 AND e."companyId" = $2
       ORDER BY e."createdAt", e.guid`, [model.rows[0].revisionId, user.companyId]
    );
    return { model: model.rows[0], elements: result.rows };
  },

  /** Srovnání dvou revizí modelu: nové / odstraněné / změněné prvky podle IFC GUID. */
  async diffRevisions(user, modelId, revA, revB) {
    const access = await query('SELECT id FROM "IfcModel" WHERE id = $1 AND "companyId" = $2', [modelId, user.companyId]);
    if (access.rows.length === 0) throw new HttpError(404, 'Model nebyl nalezen v této firmě.');
    const res = await query(
      `SELECT "revisionNo", guid, ifcType, kind, shape, name, "widthMm", "heightMm", "lengthMm", "diameterMm"
       FROM "IfcElement" WHERE "revisionId" IN (SELECT id FROM "IfcModelRevision" WHERE "modelId" = $1 AND "revisionNo" IN ($2, $3))
       AND "companyId" = $4`,
      [modelId, revA, revB, user.companyId]
    );
    const byRev = { [revA]: new Map(), [revB]: new Map() };
    for (const row of res.rows) {
      byRev[row.revisionNo].set(row.guid, row);
    }
    const added = [], removed = [], changed = [];
    for (const [guid, elB] of byRev[revB]) {
      const elA = byRev[revA].get(guid);
      if (!elA) { added.push(elB); continue; }
      const dimKeys = ['widthMm', 'heightMm', 'lengthMm', 'diameterMm'];
      if (dimKeys.some((k) => Math.abs((elA[k] || 0) - (elB[k] || 0)) > 0.5)) changed.push({ guid, before: elA, after: elB });
    }
    for (const guid of byRev[revA].keys()) {
      if (!byRev[revB].has(guid)) removed.push(byRev[revA].get(guid));
    }
    return { added, removed, changed };
  }
};
