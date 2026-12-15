-- =============================================================================
-- ZOOM-PRO
-- 033_api_v1_mcp.sql
-- Etapa P1: veřejné API v1 + MCP server — API klíče (jako bezpečné hashe),
-- scopes, audit log a idempotencia zápisových operací.
-- Čistě aditivní migrace, bez destruktivních operací.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- ApiKey — API klíč pro veřejné API v1 a MCP (ukládá se VÝHRADNĚ jako hash)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "ApiKey" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  "keyPrefix" VARCHAR(12) NOT NULL,          -- první znaky pro identifikaci v UI (nikdy tajemství)
  "keyHash" TEXT NOT NULL UNIQUE,            -- sha256 celého klíče; plaintext se neukládá nikdy
  scopes JSONB NOT NULL DEFAULT '[]'::jsonb, -- ["projects:read", ...]
  "projectScope" UUID REFERENCES "Project"(id) ON DELETE SET NULL, -- NULL = celá firma
  "rateLimitPerMinute" INTEGER NOT NULL DEFAULT 120,
  "revokedAt" TIMESTAMPTZ,
  "lastUsedAt" TIMESTAMPTZ,
  "lastUsedIp" TEXT,
  "createdBy" UUID NOT NULL REFERENCES "User"(id) ON DELETE RESTRICT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_ApiKey_company" ON "ApiKey" ("companyId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_ApiKey_hash" ON "ApiKey" ("keyHash");

-- -----------------------------------------------------------------------------
-- ApiAuditLog — audit každého volání API v1 / MCP
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "ApiAuditLog" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID,
  "apiKeyId" UUID,
  "userId" UUID,
  method VARCHAR(8) NOT NULL,
  path TEXT NOT NULL,
  status INTEGER,
  ip TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "idx_ApiAuditLog_company_created" ON "ApiAuditLog" ("companyId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "idx_ApiAuditLog_key_created" ON "ApiAuditLog" ("apiKeyId", "createdAt" DESC);

-- -----------------------------------------------------------------------------
-- ApiIdempotencyKey — idempotencia zápisových operací (Idempotency-Key header)
-- Stejný klíč + firma + endpoint → vrátí uloženou odpověď místo duplicitního zápisu.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "ApiIdempotencyKey" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  "responseStatus" INTEGER,
  "responseBody" JSONB,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "ApiIdempotency_unique" UNIQUE ("companyId", endpoint, "idempotencyKey")
);

COMMIT;
