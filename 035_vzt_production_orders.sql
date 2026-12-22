BEGIN;

CREATE TABLE IF NOT EXISTS "ProductionOrder" (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "companyId" uuid NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "projectId" uuid REFERENCES "Project"(id) ON DELETE SET NULL,
  "orderNumber" text NOT NULL,
  status text NOT NULL DEFAULT 'RESERVED',
  source text NOT NULL DEFAULT '3D_BOM',
  "itemsJson" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "reservationJson" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "totalAreaM2" double precision NOT NULL DEFAULT 0,
  "totalWeightKg" double precision NOT NULL DEFAULT 0,
  note text,
  "createdBy" uuid REFERENCES "User"(id) ON DELETE SET NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_production_order_company_created
  ON "ProductionOrder" ("companyId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS idx_production_order_project
  ON "ProductionOrder" ("projectId");

COMMIT;
