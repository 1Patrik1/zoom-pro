-- Internal mobile evidence only; independent of SignatureProvider/SignatureRequest.
CREATE TABLE IF NOT EXISTS "InternalSignatureCapture" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "projectId" UUID NOT NULL REFERENCES "Project"(id) ON DELETE NO ACTION,
  "signerId" UUID NOT NULL REFERENCES "User"(id) ON DELETE NO ACTION,
  "signerName" TEXT NOT NULL,
  "signerRole" role_enum NOT NULL,
  "documentType" TEXT NOT NULL CHECK ("documentType" IN ('handover', 'delivery', 'acceptance', 'damage')),
  "signaturePng" BYTEA NOT NULL CHECK (octet_length("signaturePng") BETWEEN 1 AND 524288),
  "signedAt" TIMESTAMPTZ NOT NULL,
  "capturedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "idempotencyKey" UUID NOT NULL,
  "payloadHash" TEXT NOT NULL CHECK ("payloadHash" ~ '^[a-f0-9]{64}$'),
  UNIQUE ("companyId", "signerId", "idempotencyKey")
);

CREATE INDEX IF NOT EXISTS idx_internal_signature_project
  ON "InternalSignatureCapture" ("companyId", "projectId", "capturedAt" DESC);

INSERT INTO "Permission" (key, "moduleKey", label, description)
VALUES ('signatures.capture_own', 'signatures', 'Uložit vlastní interní podpis',
  'Uložit vlastní podpis z mobilní aplikace na přiděleném projektu bez poskytovatele podpisu')
ON CONFLICT (key) DO NOTHING;

INSERT INTO "RolePermission" (role, "permissionId", granted)
SELECT roles.role::role_enum, p.id, TRUE
FROM (VALUES ('MONTER'), ('VEDOUCI'), ('REDITEL')) AS roles(role)
CROSS JOIN "Permission" p WHERE p.key = 'signatures.capture_own'
ON CONFLICT (role, "permissionId") DO NOTHING;
