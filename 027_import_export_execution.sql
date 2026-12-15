-- Store the actual CSV snapshot separately from export history metadata.
CREATE TABLE IF NOT EXISTS "InventoryCsvExportFile" (
  "jobId" UUID PRIMARY KEY REFERENCES "ExportJob"(id) ON DELETE CASCADE,
  content BYTEA NOT NULL CHECK (octet_length(content) BETWEEN 1 AND 2097152)
);

CREATE INDEX IF NOT EXISTS idx_import_job_row_job_number ON "ImportJobRow"("jobId", "rowNumber");
