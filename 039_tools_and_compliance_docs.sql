-- ============================================================
-- 039: Modul 1 (Evidence & kontrola nářadí) + Modul 2 (Platnost dokumentů)
-- ============================================================

CREATE TABLE IF NOT EXISTS "Tool" (
  id                TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "companyId"       TEXT,
  name              TEXT NOT NULL,
  "serialNumber"    TEXT NOT NULL,
  category          TEXT NOT NULL DEFAULT 'Elektro',
  status            TEXT NOT NULL DEFAULT 'OK', -- OK, SERVIS, ZAVADA, SKLAD
  "assignedUserId"  TEXT,
  "assignedUser"    TEXT,
  "currentProject"  TEXT NOT NULL DEFAULT 'Centrální sklad',
  "nextInspection"  TIMESTAMPTZ,
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tool_company ON "Tool"("companyId");
CREATE INDEX IF NOT EXISTS idx_tool_assigned_user ON "Tool"("assignedUser");

CREATE TABLE IF NOT EXISTS "ToolInspection" (
  id               TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "toolId"         TEXT NOT NULL REFERENCES "Tool"(id) ON DELETE CASCADE,
  "inspectorName"  TEXT NOT NULL,
  location         TEXT NOT NULL,
  condition        TEXT NOT NULL DEFAULT 'OK', -- OK, ZAVADA, SERVIS
  notes            TEXT,
  "signatureData"  TEXT, -- Base64 podpis
  "photoUrl"       TEXT, -- Base64 nebo URL fotky/scanu
  "inspectedAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tool_inspection_tool ON "ToolInspection"("toolId");

CREATE TABLE IF NOT EXISTS "ComplianceDocument" (
  id             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "companyId"    TEXT,
  title          TEXT NOT NULL, -- A1, Freistellung, ŘP, VZV, svářečák, horolezecké zkoušky
  category       TEXT NOT NULL DEFAULT 'OSOBNI', -- FIREMNI, OSOBNI, BEZPECNOST
  "ownerName"    TEXT NOT NULL,
  "ownerUserId"  TEXT,
  "documentNo"   TEXT,
  "issuedAt"     TIMESTAMPTZ,
  "expiresAt"    TIMESTAMPTZ NOT NULL,
  "fileUrl"      TEXT, -- Scan / PDF / foto
  notes          TEXT,
  "createdAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compliance_doc_company ON "ComplianceDocument"("companyId");
CREATE INDEX IF NOT EXISTS idx_compliance_doc_expires ON "ComplianceDocument"("expiresAt");
