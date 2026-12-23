BEGIN;

ALTER TABLE "Invoice"
  ADD COLUMN IF NOT EXISTS "signatureDataUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "signerName" TEXT,
  ADD COLUMN IF NOT EXISTS "signedAt" TIMESTAMPTZ;

ALTER TABLE "ProjectTroubleshooting"
  ADD COLUMN IF NOT EXISTS "signatureDataUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "signerName" TEXT,
  ADD COLUMN IF NOT EXISTS "signedAt" TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS "DigitalProtocol" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" UUID NOT NULL,
  "projectId" UUID,
  "protocolNumber" TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'LEAK_TEST_EN12237',
  title TEXT NOT NULL,
  result TEXT NOT NULL DEFAULT 'PASS',
  "measuredDataJson" JSONB NOT NULL DEFAULT '{}'::JSONB,
  "signatureDataUrl" TEXT,
  "signerName" TEXT,
  "gpsLat" DOUBLE PRECISION,
  "gpsLng" DOUBLE PRECISION,
  "sha256Hash" TEXT NOT NULL,
  "signedAt" TIMESTAMPTZ,
  "createdBy" UUID,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE "DigitalProtocol"
  ADD COLUMN IF NOT EXISTS "signatureDataUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "signerName" TEXT,
  ADD COLUMN IF NOT EXISTS "signedAt" TIMESTAMPTZ;

COMMIT;
