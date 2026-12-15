import { query } from '../config/db.js';

export const exportsRepo = {
  listProfiles(companyId) {
    return query('SELECT * FROM "ExportProfile" WHERE "companyId" = $1 ORDER BY name ASC', [companyId]);
  },
  listJobs(companyId) {
    return query(
      `SELECT j.*, (f."jobId" IS NOT NULL AND j."moduleKey" = 'inventory' AND j.format = 'CSV' AND j.status = 'COMPLETED') AS "fileAvailable"
       FROM "ExportJob" j LEFT JOIN "InventoryCsvExportFile" f ON f."jobId" = j.id
       WHERE j."companyId" = $1 ORDER BY j."startedAt" DESC, j.id DESC LIMIT 100`,
      [companyId]
    );
  },
  listInventory(companyId, limit) {
    return query(
      `SELECT CASE WHEN octet_length(name) + octet_length(COALESCE(code, '')) + octet_length(unit)
              + octet_length(COALESCE(location, '')) + octet_length(COALESCE(category, '')) <= 1536
         THEN jsonb_build_object('name', name, 'code', code, 'quantity', quantity, 'unit', unit,
           'minQuantity', "minQuantity", 'location', location, 'category', category) END AS item
       FROM "InventoryItem" WHERE "companyId" = $1 ORDER BY id LIMIT $2`,
      [companyId, limit]
    );
  },
  saveCsv({ companyId, startedBy, file, fileHash, recordCount }) {
    return query(
      `WITH job AS (
         INSERT INTO "ExportJob" ("companyId", "moduleKey", status, format, filters, "startedBy", "completedAt",
           "outputFileName", "outputFileHash", "outputSizeBytes", "recordCount")
         VALUES ($1, 'inventory', 'COMPLETED', 'CSV', '{}'::jsonb, $2, NOW(), 'inventory.csv', $3,
           octet_length($4::bytea), $5) RETURNING *
       ), saved_file AS (
         INSERT INTO "InventoryCsvExportFile" ("jobId", content) SELECT job.id, $4::bytea FROM job
       ) SELECT job.*, TRUE AS "fileAvailable" FROM job`,
      [companyId, startedBy, fileHash, file, recordCount]
    );
  },
  findCsv(companyId, jobId) {
    return query(
      `SELECT f.content FROM "ExportJob" j JOIN "InventoryCsvExportFile" f ON f."jobId" = j.id
       WHERE j."companyId" = $1 AND j.id = $2 AND j."moduleKey" = 'inventory'
         AND j.format = 'CSV' AND j.status = 'COMPLETED'`,
      [companyId, jobId]
    );
  }
};
