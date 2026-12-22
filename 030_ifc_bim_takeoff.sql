-- =============================================================================
-- ZOOM-PRO
-- 030_ifc_bim_takeoff.sql
-- Etapa P1: IFC/BIM import + automatický výkaz výměr (takeoff).
-- Čistě aditivní migrace, bez destruktivních operací.
-- Multi-tenant: každá tabulka nese "companyId" a je indexovaná podle něj.
-- =============================================================================

BEGIN;

DO $$ BEGIN
  CREATE TYPE ifc_schema_enum AS ENUM ('IFC2X3', 'IFC4');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ifc_element_kind_enum AS ENUM (
    'DUCT_SEGMENT', 'DUCT_FITTING', 'DUCT_ACCESSORY', 'AIR_TERMINAL',
    'FLOW_SEGMENT', 'DISTRIBUTION_ELEMENT', 'OTHER'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ifc_shape_enum AS ENUM ('ROUND', 'RECT', 'UNKNOWN');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE takeoff_run_status_enum AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE takeoff_run_trigger_enum AS ENUM ('MANUAL', 'AUTOMATIC', 'WORKFLOW');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- IfcModel — nahraný zdrojový IFC model (projekt + firma)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "IfcModel" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "projectId" UUID NOT NULL REFERENCES "Project"(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  "sourceFileName" TEXT,
  "fileSizeBytes" BIGINT,
  ifcSchema ifc_schema_enum NOT NULL DEFAULT 'IFC4',
  "uploadedBy" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_IfcModel_project" ON "IfcModel" ("projectId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_IfcModel_company" ON "IfcModel" ("companyId", "createdAt" DESC);

-- -----------------------------------------------------------------------------
-- IfcModelRevision — revize modelu (checksum pro reprodukovatelnost, srovnání revizí)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "IfcModelRevision" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "modelId" UUID NOT NULL REFERENCES "IfcModel"(id) ON DELETE CASCADE,
  "revisionNo" INTEGER NOT NULL,
  checksum TEXT NOT NULL,                -- sha256 zdrojového souboru → stejný vstup = stejný výsledek
  "elementCount" INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  "createdBy" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "IfcModelRevision_model_rev_unique" UNIQUE ("modelId", "revisionNo")
);

CREATE INDEX IF NOT EXISTS "idx_IfcModelRevision_model" ON "IfcModelRevision" ("modelId", "revisionNo" DESC);
CREATE INDEX IF NOT EXISTS "idx_IfcModelRevision_company" ON "IfcModelRevision" ("companyId");

-- -----------------------------------------------------------------------------
-- IfcElement — jeden VZT prvek v revizi modelu; GUID = stabilní identifikátor
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "IfcElement" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "revisionId" UUID NOT NULL REFERENCES "IfcModelRevision"(id) ON DELETE CASCADE,
  guid VARCHAR(22) NOT NULL,             -- IFC GUID (globálně jedinečný v rámci modelu)
  ifcType TEXT NOT NULL,                 -- např. IfcDuctSegment
  "predefinedType" TEXT,
  kind ifc_element_kind_enum NOT NULL DEFAULT 'OTHER',
  shape ifc_shape_enum NOT NULL DEFAULT 'UNKNOWN',
  name TEXT,
  -- rozměry v mm (přepočteno z IFC jednotek při importu)
  "widthMm" DOUBLE PRECISION,
  "heightMm" DOUBLE PRECISION,
  "lengthMm" DOUBLE PRECISION,
  "diameterMm" DOUBLE PRECISION,
  -- výsledky z Engineering Core (server přepočítává, nedůvěřuje klientovi)
  "surfaceAreaM2" DOUBLE PRECISION,
  "weightKg" DOUBLE PRECISION,
  material TEXT,
  "floorName" TEXT,
  "spaceName" TEXT,
  properties JSONB NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "IfcElement_revision_guid_unique" UNIQUE ("revisionId", guid)
);

CREATE INDEX IF NOT EXISTS "idx_IfcElement_revision_kind" ON "IfcElement" ("revisionId", kind);
CREATE INDEX IF NOT EXISTS "idx_IfcElement_guid" ON "IfcElement" (guid);
CREATE INDEX IF NOT EXISTS "idx_IfcElement_company" ON "IfcElement" ("companyId");

-- -----------------------------------------------------------------------------
-- IfcPropertySet — původní property sety prvku (dohledatelnost na zdroj)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "IfcPropertySet" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "elementId" UUID NOT NULL REFERENCES "IfcElement"(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  properties JSONB NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_IfcPropertySet_element" ON "IfcPropertySet" ("elementId");

-- -----------------------------------------------------------------------------
-- TakeoffRun — jedno spuštění automatického výkazu výměr nad revizí
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "TakeoffRun" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "projectId" UUID NOT NULL REFERENCES "Project"(id) ON DELETE CASCADE,
  "revisionId" UUID NOT NULL REFERENCES "IfcModelRevision"(id) ON DELETE CASCADE,
  status takeoff_run_status_enum NOT NULL DEFAULT 'PENDING',
  trigger takeoff_run_trigger_enum NOT NULL DEFAULT 'MANUAL',
  "itemCount" INTEGER NOT NULL DEFAULT 0,
  "errorMessage" TEXT,
  "startedAt" TIMESTAMPTZ,
  "finishedAt" TIMESTAMPTZ,
  "createdBy" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_TakeoffRun_project" ON "TakeoffRun" ("projectId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_TakeoffRun_revision" ON "TakeoffRun" ("revisionId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_TakeoffRun_company" ON "TakeoffRun" ("companyId");

-- -----------------------------------------------------------------------------
-- TakeoffItem — položka výkazu (dohledatelná na IFC GUID + revizi)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "TakeoffItem" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "runId" UUID NOT NULL REFERENCES "TakeoffRun"(id) ON DELETE CASCADE,
  "elementId" UUID REFERENCES "IfcElement"(id) ON DELETE SET NULL, -- NULL = ruční položka
  "sourceGuid" VARCHAR(22),              -- stabilní odkaz na původní IFC prvek
  kind ifc_element_kind_enum NOT NULL DEFAULT 'OTHER',
  shape ifc_shape_enum NOT NULL DEFAULT 'UNKNOWN',
  description TEXT NOT NULL DEFAULT '',
  quantity DOUBLE PRECISION NOT NULL DEFAULT 1,
  unit VARCHAR(8) NOT NULL DEFAULT 'ks',
  "surfaceAreaM2" DOUBLE PRECISION,
  "weightKg" DOUBLE PRECISION,
  "engineeringData" JSONB NOT NULL DEFAULT '{}'::jsonb, -- přepočet z Engineering Core
  "manualOverride" BOOLEAN NOT NULL DEFAULT FALSE,
  "mappingRuleId" UUID,                  -- vyplní se, pokud položku vytvořilo pravidlo
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_TakeoffItem_run" ON "TakeoffItem" ("runId", kind);
CREATE INDEX IF NOT EXISTS "idx_TakeoffItem_guid" ON "TakeoffItem" ("sourceGuid");
CREATE INDEX IF NOT EXISTS "idx_TakeoffItem_company" ON "TakeoffItem" ("companyId");

-- -----------------------------------------------------------------------------
-- TakeoffMappingRule — pravidla párování IFC typů na položky výkazu / normohodiny
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "TakeoffMappingRule" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "projectId" UUID REFERENCES "Project"(id) ON DELETE CASCADE, -- NULL = firemní pravidlo
  name TEXT NOT NULL,
  "ifcTypePattern" TEXT NOT NULL,        -- exact IFC typ nebo regulární výraz
  "targetKind" ifc_element_kind_enum NOT NULL DEFAULT 'OTHER',
  "materialCategory" TEXT,
  "normHours" DOUBLE PRECISION NOT NULL DEFAULT 0, -- normohodiny na jednotku
  active BOOLEAN NOT NULL DEFAULT TRUE,
  "createdBy" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_TakeoffMappingRule_company" ON "TakeoffMappingRule" ("companyId", active);

DROP TRIGGER IF EXISTS trg_ifc_model_updated_at ON "IfcModel";
CREATE TRIGGER trg_ifc_model_updated_at BEFORE UPDATE ON "IfcModel"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_takeoff_item_updated_at ON "TakeoffItem";
CREATE TRIGGER trg_takeoff_item_updated_at BEFORE UPDATE ON "TakeoffItem"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_takeoff_mapping_rule_updated_at ON "TakeoffMappingRule";
CREATE TRIGGER trg_takeoff_mapping_rule_updated_at BEFORE UPDATE ON "TakeoffMappingRule"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
