-- =============================================================================
-- ZOOM-PRO
-- 034_workflow_notifications.sql
-- Etapa P2: workflow engine (automatizace zakázek) + notifikace.
-- Čistě aditivní migrace; rozšíření "Notification" dle zadání §10
-- (priorita, zdrojová událost, projekt) přes ADD COLUMN IF NOT EXISTS.
-- =============================================================================

BEGIN;

DO $$ BEGIN
  CREATE TYPE workflow_execution_status_enum AS ENUM ('PENDING', 'RUNNING', 'SUCCEEDED', 'FAILED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE notification_priority_enum AS ENUM ('LOW', 'NORMAL', 'HIGH', 'CRITICAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- -----------------------------------------------------------------------------
-- WorkflowTemplate — šablona automatizace (verzovaná, aktivovatelná)
-- triggerEvent: název události (např. IFC_MODEL_IMPORTED, TAKEOFF_COMPLETED,
-- PROJECT_CREATED, DOCUMENT_APPROVAL_REQUESTED, TERM_WARNING)
-- conditions: JSONB pole podmínek [{ "field": "itemCount", "op": ">=", "value": 1 }]
-- actions: JSONB pole akcí [{ "type": "NOTIFY_ROLES", "roles": ["REDITEL"], ... }]
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "WorkflowTemplate" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "projectId" UUID REFERENCES "Project"(id) ON DELETE CASCADE, -- NULL = firemní šablona
  name TEXT NOT NULL,
  "triggerEvent" TEXT NOT NULL,
  conditions JSONB NOT NULL DEFAULT '[]'::jsonb,
  actions JSONB NOT NULL DEFAULT '[]'::jsonb,
  version INTEGER NOT NULL DEFAULT 1,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  "maxRetries" INTEGER NOT NULL DEFAULT 3,
  "createdBy" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_WorkflowTemplate_company_event" ON "WorkflowTemplate" ("companyId", "triggerEvent", active);

-- -----------------------------------------------------------------------------
-- WorkflowExecution — jedno spuštění (idempotentní přes unique idempotencyKey)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "WorkflowExecution" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "templateId" UUID NOT NULL REFERENCES "WorkflowTemplate"(id) ON DELETE CASCADE,
  "projectId" UUID REFERENCES "Project"(id) ON DELETE SET NULL,
  status workflow_execution_status_enum NOT NULL DEFAULT 'PENDING',
  "triggerEvent" TEXT NOT NULL,
  "eventPayload" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "idempotencyKey" TEXT NOT NULL,               -- event + zdroj = jedinečný záměr
  attempts INTEGER NOT NULL DEFAULT 0,
  "lastError" TEXT,
  "startedAt" TIMESTAMPTZ,
  "finishedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "WorkflowExecution_idem_unique" UNIQUE ("companyId", "idempotencyKey")
);

CREATE INDEX IF NOT EXISTS "idx_WorkflowExecution_company_status" ON "WorkflowExecution" ("companyId", status, "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_WorkflowExecution_template" ON "WorkflowExecution" ("templateId", "createdAt" DESC);

-- -----------------------------------------------------------------------------
-- WorkflowExecutionStep — audit každé provedené akce
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "WorkflowExecutionStep" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "executionId" UUID NOT NULL REFERENCES "WorkflowExecution"(id) ON DELETE CASCADE,
  "stepIndex" INTEGER NOT NULL,
  "actionType" TEXT NOT NULL,
  status workflow_execution_status_enum NOT NULL DEFAULT 'PENDING',
  result JSONB NOT NULL DEFAULT '{}'::jsonb,
  "lastError" TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_WorkflowExecutionStep_execution" ON "WorkflowExecutionStep" ("executionId", "stepIndex");

-- -----------------------------------------------------------------------------
-- Rozšíření "Notification" (§10): priorita, zdrojová událost, projekt
-- -----------------------------------------------------------------------------
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS priority notification_priority_enum NOT NULL DEFAULT 'NORMAL';
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "sourceEvent" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "projectId" UUID REFERENCES "Project"(id) ON DELETE SET NULL;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "sourceExecutionId" UUID REFERENCES "WorkflowExecution"(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_notification_project_created
  ON "Notification" ("projectId", "createdAt" DESC);

-- -----------------------------------------------------------------------------
-- NotificationPreference — uživatelská nastavení (§10: respektuj nastavení)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "NotificationPreference" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "userId" UUID NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  channel VARCHAR(16) NOT NULL DEFAULT 'IN_APP',   -- IN_APP | PUSH | EMAIL
  eventType TEXT NOT NULL,                          -- např. IFC_MODEL_IMPORTED, '*' pro vše
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  minPriority notification_priority_enum NOT NULL DEFAULT 'LOW',
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "NotificationPref_unique" UNIQUE ("userId", channel, eventType)
);


-- -----------------------------------------------------------------------------
-- Granulární capabilities pro workflow modul (konvence dle 002/025/026)
-- -----------------------------------------------------------------------------
INSERT INTO "Permission" (id, key, "moduleKey", label, description)
SELECT gen_random_uuid(), v.key, 'workflow', v.label, v.description
FROM (VALUES
  ('workflow.read',   'Číst workflow',        'Zobrazit šablony a historii spuštění'),
  ('workflow.manage', 'Spravovat workflow',   'Vytvářet/deaktivovat šablony, vyvolávat události, opakovat běhy')
) AS v(key, label, description)
WHERE NOT EXISTS (SELECT 1 FROM "Permission" p WHERE p.key = v.key);

INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), r.role, p.id, TRUE
FROM (VALUES ('SUPERADMIN'::role_enum), ('REDITEL'::role_enum), ('ADMINISTRACE'::role_enum)) AS r(role)
CROSS JOIN "Permission" p
WHERE p.key IN ('workflow.read', 'workflow.manage')
ON CONFLICT (role, "permissionId") DO NOTHING;

INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), 'VEDOUCI'::role_enum, p.id, TRUE
FROM "Permission" p
WHERE p.key = 'workflow.read'
ON CONFLICT (role, "permissionId") DO NOTHING;

DROP TRIGGER IF EXISTS trg_workflow_template_updated_at ON "WorkflowTemplate";
CREATE TRIGGER trg_workflow_template_updated_at BEFORE UPDATE ON "WorkflowTemplate"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
