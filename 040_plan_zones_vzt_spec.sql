-- =============================================================================
-- ZOOM-PRO
-- 040_plan_zones_vzt_spec.sql
-- Označené zóny výkresu + VZT výpis (rozměr, typ, UK/OSA/OK, odsazení od stěn)
-- pro přímý převod do 3D pohledu. Čistě aditivní migrace.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS "ProjectPlanZone" (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "planId"          UUID NOT NULL REFERENCES "ProjectPlan"(id) ON DELETE CASCADE,
  "companyId"       UUID NOT NULL REFERENCES "Company"(id) ON DELETE CASCADE,
  "authorId"        UUID NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
  "pageNumber"      INTEGER NOT NULL DEFAULT 1,
  x1                DOUBLE PRECISION NOT NULL,
  y1                DOUBLE PRECISION NOT NULL,
  x2                DOUBLE PRECISION NOT NULL,
  y2                DOUBLE PRECISION NOT NULL,
  code              TEXT NOT NULL,
  label             TEXT NOT NULL,
  discipline        plan_discipline_enum NOT NULL DEFAULT 'VZT',
  "systemType"      TEXT NOT NULL DEFAULT 'PRIVOD',      -- PRIVOD, ODVOD, VYFUK, CERSTVY, CIRKULACE, JINE
  "ductType"        TEXT NOT NULL DEFAULT 'STRAIGHT',    -- STRAIGHT, ELBOW_90, ELBOW_45, TEE, REDUCER, OFFSET, DAMPER, SILENCER
  shape             TEXT NOT NULL DEFAULT 'RECTANGULAR', -- RECTANGULAR, ROUND, OVAL
  "widthMm"         INTEGER,
  "heightMm"        INTEGER,
  "diameterMm"      INTEGER,
  "lengthMm"        INTEGER NOT NULL DEFAULT 2000,
  "insulationMm"    INTEGER NOT NULL DEFAULT 0,
  "directionDeg"    DOUBLE PRECISION NOT NULL DEFAULT 0,
  "mountHeightMm"   INTEGER NOT NULL DEFAULT 2800,       -- montážní výška od ±0,000 v mm
  "heightRef"       TEXT NOT NULL DEFAULT 'UK',          -- UK (spodní hrana), OSA, OK (horní hrana)
  "ceilingHeightMm" INTEGER NOT NULL DEFAULT 3200,       -- světlá výška stropu v mm
  "distWallLeftMm"  INTEGER,
  "distWallRightMm" INTEGER,
  "distWallBackMm"  INTEGER,
  "distWallFrontMm" INTEGER,
  note              TEXT,
  "createdAt"       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT "ProjectPlanZone_x1_check" CHECK (x1 >= 0 AND x1 <= 1),
  CONSTRAINT "ProjectPlanZone_y1_check" CHECK (y1 >= 0 AND y1 <= 1),
  CONSTRAINT "ProjectPlanZone_x2_check" CHECK (x2 >= 0 AND x2 <= 1),
  CONSTRAINT "ProjectPlanZone_y2_check" CHECK (y2 >= 0 AND y2 <= 1)
);

CREATE INDEX IF NOT EXISTS "idx_ProjectPlanZone_plan"
  ON "ProjectPlanZone" ("planId", "createdAt");

CREATE INDEX IF NOT EXISTS "idx_ProjectPlanZone_company"
  ON "ProjectPlanZone" ("companyId");

COMMIT;
