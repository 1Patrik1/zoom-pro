-- =============================================================================
-- Zoom Pro — 029_complete_modules_and_sync.sql
-- Dokončení modulů:
-- 1) VZT komponenty & inženýrský plán projektu (BOM, médium, ceny, 3D trasa)
-- 2) Elektronické podpisy (SignaturePad dataUrl, mobilní předávací protokoly)
-- 3) Exekuční engine Importů a Exportů (obsah souboru, výstupní payload)
-- 4) Částečný příjem objednávek (PurchaseOrderLine.receivedQty)
-- 5) 3D souřadnice a fotky kolizí (Collision3DViewer)
-- =============================================================================

BEGIN;

-- 1) Inženýrský plán a 3D trasa přímo na projektu i firmě
ALTER TABLE "Project"
  ADD COLUMN IF NOT EXISTS "engineeringPlanJson" JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE "Company"
  ADD COLUMN IF NOT EXISTS "engineeringPlanJson" JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Rozšíření VztComponent pro plnohodnotný kusovník (BOM) a napojení na projekt/katalog
ALTER TABLE "VztComponent"
  ADD COLUMN IF NOT EXISTS "medium" TEXT NOT NULL DEFAULT 'vzt',
  ADD COLUMN IF NOT EXISTS "shape" TEXT NOT NULL DEFAULT 'rect',
  ADD COLUMN IF NOT EXISTS "componentKind" TEXT NOT NULL DEFAULT 'straight',
  ADD COLUMN IF NOT EXISTS "sku" TEXT,
  ADD COLUMN IF NOT EXISTS "costPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "sellPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "estimatedScrews" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "estimatedTapeM" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "estimatedRivets" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "estimatedSealantKg" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS "idx_VztComponent_projectId"
  ON "VztComponent" ("projectId", "createdAt" DESC);

DROP TRIGGER IF EXISTS trg_vzt_component_updated_at ON "VztComponent";
CREATE TRIGGER trg_vzt_component_updated_at BEFORE UPDATE ON "VztComponent"
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- 2) Elektronické podpisy (SignaturePad + mobilní APK protokoly)
ALTER TABLE "SignatureRequest"
  ADD COLUMN IF NOT EXISTS "projectId" UUID REFERENCES "Project"(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "documentType" TEXT,
  ADD COLUMN IF NOT EXISTS "signatureDataUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "signatureHash" TEXT;

-- Zajistit výchozí interní SignatureProvider pro každou existující firmu
INSERT INTO "SignatureProvider" (
  id, "companyId", name, "providerKey", "authMethod",
  "supportedLevels", "isActive", "isDefault", "createdAt", "updatedAt"
)
SELECT
  gen_random_uuid(),
  c.id,
  'Zoom Pro Interní e-Podpis (SignaturePad + SHA-256)',
  'zoompro_internal_pad',
  'INTERNAL_JWT',
  ARRAY['INTERNAL_APPROVAL'::signature_level_enum, 'SIMPLE'::signature_level_enum, 'ADVANCED'::signature_level_enum, 'TIMESTAMP_ONLY'::signature_level_enum],
  TRUE,
  TRUE,
  NOW(),
  NOW()
FROM "Company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "SignatureProvider" sp WHERE sp."companyId" = c.id
);

-- Oprávnění pro podpisy v terénu (MONTER, VEDOUCI, ADMINISTRACE)
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), r::role_enum, p.id, TRUE
FROM "Permission" p, unnest(ARRAY['MONTER', 'VEDOUCI', 'ADMINISTRACE', 'REDITEL', 'SUPERADMIN']) AS r
WHERE p.key IN ('signatures.request', 'signatures.validate', 'documents.read', 'documents.sign')
ON CONFLICT (role, "permissionId") DO NOTHING;

-- 3) Importy a Exporty — přímý obsah pro synchronní/asynchronní zpracování a stažení
ALTER TABLE "ImportJob"
  ADD COLUMN IF NOT EXISTS "rawContent" TEXT;

ALTER TABLE "ExportJob"
  ADD COLUMN IF NOT EXISTS "outputContent" TEXT,
  ADD COLUMN IF NOT EXISTS "outputMimeType" TEXT DEFAULT 'text/plain;charset=utf-8';

-- Seed výchozích Import/Export profilů pro firmy, které je ještě nemají
INSERT INTO "ImportProfile" (
  id, "companyId", name, "moduleKey", format, delimiter, "fieldMapping", "isActive"
)
SELECT
  gen_random_uuid(),
  c.id,
  'Standardní CSV import skladu (code;name;quantity;unit;minQuantity;purchasePrice)',
  'inventory',
  'CSV'::import_format_enum,
  ';',
  '{"code":"code","name":"name","quantity":"quantity","unit":"unit","minQuantity":"minQuantity","purchasePrice":"purchasePrice","category":"category"}'::jsonb,
  TRUE
FROM "Company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "ImportProfile" ip WHERE ip."companyId" = c.id AND ip."moduleKey" = 'inventory'
);

INSERT INTO "ExportProfile" (
  id, "companyId", name, "moduleKey", format, "includeMetadata", "includeBranding", "isActive"
)
SELECT
  gen_random_uuid(),
  c.id,
  'Kompletní přehled faktur a SPAYD (PDF / CSV)',
  'invoices',
  'PDF'::export_format_enum,
  TRUE,
  TRUE,
  TRUE
FROM "Company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "ExportProfile" ep WHERE ep."companyId" = c.id AND ep."moduleKey" = 'invoices'
);

-- 4) Částečný příjem objednávek (PO) v Distribuci
ALTER TABLE "PurchaseOrderLine"
  ADD COLUMN IF NOT EXISTS "receivedQty" NUMERIC NOT NULL DEFAULT 0;

-- 5) 3D souřadnice a vizuální metadata kolizí pro Collision3DViewer
ALTER TABLE "CollisionAlert"
  ADD COLUMN IF NOT EXISTS "coordinates3d" JSONB,
  ADD COLUMN IF NOT EXISTS "photoUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "zoneLabel" TEXT;

COMMIT;
