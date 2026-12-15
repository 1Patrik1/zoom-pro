import { query } from '../config/db.js';

export const importsRepo = {
  listProfiles(companyId) {
    return query('SELECT * FROM "ImportProfile" WHERE "companyId" = $1 ORDER BY name ASC', [companyId]);
  },
  listJobs(companyId) {
    return query('SELECT * FROM "ImportJob" WHERE "companyId" = $1 ORDER BY "startedAt" DESC, id DESC LIMIT 100', [companyId]);
  },
  listRowResults(companyId, jobId) {
    return query(
      `SELECT j.id, COALESCE((
         SELECT jsonb_agg(to_jsonb(r) ORDER BY r."rowNumber") FROM (
           SELECT "rowNumber", status, messages FROM "ImportJobRow"
           WHERE "jobId" = j.id ORDER BY "rowNumber" LIMIT 1000
         ) r
       ), '[]'::jsonb) AS "rowResults"
       FROM "ImportJob" j WHERE j."companyId" = $1 AND j.id = $2 AND j."auditReason" = $3`,
      [companyId, jobId, 'inventory_csv_validation_v1']
    );
  },
  saveValidation({ companyId, startedBy, sourceFileName, rowResults, errorRows }) {
    return query(
      `WITH job AS (
         INSERT INTO "ImportJob" ("companyId", "moduleKey", status, "sourceFileName", "sourceFileUrl", "isDryRun",
           "startedBy", "totalRows", "successRows", "errorRows", "completedAt", "auditReason")
         VALUES ($1, 'inventory', CASE WHEN $4::int = 0 THEN 'COMPLETED'::import_job_status_enum
           ELSE 'FAILED'::import_job_status_enum END, $3, '', TRUE, $2, $5::int, $5::int - $4::int,
           $4::int, NOW(), $7) RETURNING *
       ), saved_rows AS (
         INSERT INTO "ImportJobRow" ("jobId", "rowNumber", "rawData", status, messages)
         SELECT job.id, r."rowNumber", '{}'::jsonb, r.status, r.messages FROM job,
           jsonb_to_recordset($6::jsonb) AS r("rowNumber" int, status text, messages text[])
       ) SELECT * FROM job`,
      [companyId, startedBy, sourceFileName, errorRows, rowResults.length, JSON.stringify(rowResults), 'inventory_csv_validation_v1']
    );
  }
};
