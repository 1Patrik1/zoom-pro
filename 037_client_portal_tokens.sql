BEGIN;

CREATE TABLE IF NOT EXISTS "ClientPortalToken" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" uuid NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "projectId" uuid NOT NULL REFERENCES "Project"(id) ON DELETE CASCADE,
  "tokenHash" text NOT NULL UNIQUE,
  label text,
  "expiresAt" timestamptz NOT NULL,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdBy" uuid REFERENCES "User"(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_portal_token_hash
  ON "ClientPortalToken" ("tokenHash");
CREATE INDEX IF NOT EXISTS idx_client_portal_project
  ON "ClientPortalToken" ("projectId");

COMMIT;
