BEGIN;

CREATE TABLE IF NOT EXISTS "DigitalProtocol" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" uuid NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "projectId" uuid REFERENCES "Project"(id) ON DELETE SET NULL,
  "protocolNumber" text NOT NULL,
  type text NOT NULL DEFAULT 'LEAK_TEST_EN12237',
  title text NOT NULL,
  result text NOT NULL DEFAULT 'PASS',
  "measuredDataJson" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "signatureDataUrl" text,
  "signerName" text,
  "gpsLat" double precision,
  "gpsLng" double precision,
  "sha256Hash" text NOT NULL,
  "signedAt" timestamptz,
  "createdBy" uuid REFERENCES "User"(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_digital_protocol_company_created
  ON "DigitalProtocol" ("companyId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS idx_digital_protocol_project
  ON "DigitalProtocol" ("projectId");

COMMIT;
