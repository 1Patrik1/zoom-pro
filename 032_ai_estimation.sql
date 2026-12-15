-- =============================================================================
-- ZOOM-PRO
-- 032_ai_estimation.sql
-- Etapa P1: AI kalkulační asistent — návrhy nad takeoff daty a historickými
-- kalkulacemi. Pravidlo odpovědnosti (zadání §6.2): AI navrhuje, Engineering
-- Core počítá, backend validuje, uživatel schvaluje — návrh NIKDY sám nemění
-- schválenou kalkulaci (žádné triggery, jen explicitní akce uživatele).
-- Čistě aditivní migrace, bez destruktivních operací.
-- =============================================================================

BEGIN;

DO $$ BEGIN
  CREATE TYPE ai_proposal_type_enum AS ENUM (
    'MATERIAL_SUGGESTION', 'MISSING_COMPONENT', 'LABOR_NORM', 'PRICE_MATCH',
    'DUPLICATE', 'ANOMALY', 'HISTORY_COMPARISON'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE ai_proposal_status_enum AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'DISMISSED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- AiProposal — jeden návrh AI asistenta (vždy vázaný na firmu a zdrojová data)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "AiProposal" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "projectId" UUID REFERENCES "Project"(id) ON DELETE SET NULL,
  "runId" UUID REFERENCES "TakeoffRun"(id) ON DELETE SET NULL,   -- zdrojový výkaz
  type ai_proposal_type_enum NOT NULL,
  status ai_proposal_status_enum NOT NULL DEFAULT 'PENDING',
  title VARCHAR(200) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,   -- validovaná data návrhu (whitelist schéma)
  source TEXT NOT NULL DEFAULT 'gemini',        -- odkud návrh pochází
  justification TEXT NOT NULL DEFAULT '',        -- odůvodnění (povinné dle zadání §6.1)
  assumptions JSONB NOT NULL DEFAULT '[]'::jsonb, -- seznam předpokladů
  uncertainty DOUBLE PRECISION NOT NULL DEFAULT 0.5, -- míra nejistoty 0..1
  "missingInfo" JSONB NOT NULL DEFAULT '[]'::jsonb,  -- chybějící informace
  "confidenceBasis" JSONB NOT NULL DEFAULT '{}'::jsonb, -- co stálo za návrhem (výkaz, historie, ceník)
  "reviewedBy" UUID REFERENCES "User"(id) ON DELETE SET NULL,
  "reviewedAt" TIMESTAMPTZ,
  "reviewNote" TEXT,
  "createdBy" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "AiProposal_uncertainty_range" CHECK (uncertainty >= 0 AND uncertainty <= 1)
);

CREATE INDEX IF NOT EXISTS "idx_AiProposal_company_status" ON "AiProposal" ("companyId", status, "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_AiProposal_run" ON "AiProposal" ("runId");
CREATE INDEX IF NOT EXISTS "idx_AiProposal_project" ON "AiProposal" ("projectId", "createdAt" DESC);

COMMIT;

-- -----------------------------------------------------------------------------
-- Granulární capabilities pro AI asistenta (konvence dle 002/025)
-- -----------------------------------------------------------------------------
INSERT INTO "Permission" (id, key, "moduleKey", label, description)
SELECT gen_random_uuid(), v.key, 'estimation', v.label, v.description
FROM (VALUES
  ('estimation.read',    'Číst AI návrhy',       'Zobrazit návrhy AI kalkulačního asistenta'),
  ('estimation.propose', 'Spouštět AI návrhy',   'Spustit analýzu výkazu AI asistentem'),
  ('estimation.approve', 'Posuzovat AI návrhy',  'Schvalovat a zamítat návrhy AI')
) AS v(key, label, description)
WHERE NOT EXISTS (SELECT 1 FROM "Permission" p WHERE p.key = v.key);

-- SUPERADMIN / REDITEL / ADMINISTRACE: vše
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), r.role, p.id, TRUE
FROM (VALUES ('SUPERADMIN'::role_enum), ('REDITEL'::role_enum), ('ADMINISTRACE'::role_enum)) AS r(role)
CROSS JOIN "Permission" p
WHERE p.key IN ('estimation.read', 'estimation.propose', 'estimation.approve')
ON CONFLICT (role, "permissionId") DO NOTHING;

-- VEDOUCI: čtení + spouštění návrhů (schvaluje vedoucí kalkulací = REDITEL/ADMIN)
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), 'VEDOUCI'::role_enum, p.id, TRUE
FROM "Permission" p
WHERE p.key IN ('estimation.read', 'estimation.propose')
ON CONFLICT (role, "permissionId") DO NOTHING;

COMMIT;
