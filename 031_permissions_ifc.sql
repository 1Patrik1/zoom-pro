-- =============================================================================
-- ZOOM-PRO
-- 031_permissions_ifc.sql
-- Etapa P1: granulární capabilities pro IFC/BIM import a výkaz výměr (takeoff).
-- Čistě aditivní migrace, bez destruktivních operací.
-- Konvence dle 002_seed_permissions.sql (Permission.key + RolePermission per role).
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Nové capabilities: modul 'ifc' (import modelů) a 'takeoff' (výkaz výměr)
-- -----------------------------------------------------------------------------
INSERT INTO "Permission" (id, key, "moduleKey", label, description)
SELECT gen_random_uuid(), v.key, v.module_key, v.label, v.description
FROM (VALUES
  -- IFC / BIM import
  ('ifc.read',             'ifc', 'Číst IFC modely',        'Zobrazit nahrané IFC modely, revize a jejich prvky'),
  ('ifc.import',           'ifc', 'Importovat IFC model',   'Nahrát nový IFC model a spustit rozpoznání VZT prvků'),
  ('ifc.diff',             'ifc', 'Srovnávat IFC revize',   'Porovnávat dvě revize modelu (nové/odstraněné/změněné prvky)'),
  -- Výkaz výměr (takeoff)
  ('takeoff.read',         'takeoff', 'Číst výkazy výměr',  'Zobrazit běhy výkazu a jejich položky'),
  ('takeoff.edit',         'takeoff', 'Upravovat výkazy',   'Ručně opravovat množství a popisy položek výkazu'),
  ('takeoff.manage_rules', 'takeoff', 'Spravovat pravidla', 'Spravovat mapovací pravidla IFC typů a normohodiny'),
  ('takeoff.export',       'takeoff', 'Export výkazů',      'Exportovat výkaz výměr do XLSX/CSV/PDF')
) AS v(key, module_key, label, description)
WHERE NOT EXISTS (
  SELECT 1 FROM "Permission" p WHERE p.key = v.key
);

-- -----------------------------------------------------------------------------
-- Přiřazení rolím (doplňky dle 002; ON CONFLICT = idempotence)
-- -----------------------------------------------------------------------------

-- SUPERADMIN: vše
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), 'SUPERADMIN', p.id, TRUE
FROM "Permission" p
WHERE p.key = ANY (ARRAY[
  'ifc.read', 'ifc.import', 'ifc.diff',
  'takeoff.read', 'takeoff.edit', 'takeoff.manage_rules', 'takeoff.export'
])
ON CONFLICT (role, "permissionId") DO NOTHING;

-- REDITEL: vše
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), 'REDITEL', p.id, TRUE
FROM "Permission" p
WHERE p.key = ANY (ARRAY[
  'ifc.read', 'ifc.import', 'ifc.diff',
  'takeoff.read', 'takeoff.edit', 'takeoff.manage_rules', 'takeoff.export'
])
ON CONFLICT (role, "permissionId") DO NOTHING;

-- ADMINISTRACE: vše
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), 'ADMINISTRACE', p.id, TRUE
FROM "Permission" p
WHERE p.key = ANY (ARRAY[
  'ifc.read', 'ifc.import', 'ifc.diff',
  'takeoff.read', 'takeoff.edit', 'takeoff.manage_rules', 'takeoff.export'
])
ON CONFLICT (role, "permissionId") DO NOTHING;

-- VEDOUCI: čtení, import, srovnání revizí, editace výkazů (ne správa pravidel, ne export nastavení)
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), 'VEDOUCI', p.id, TRUE
FROM "Permission" p
WHERE p.key = ANY (ARRAY[
  'ifc.read', 'ifc.import', 'ifc.diff',
  'takeoff.read', 'takeoff.edit', 'takeoff.export'
])
ON CONFLICT (role, "permissionId") DO NOTHING;

-- MONTER: pouze čtení (dozorce montáže vidí výkaz, nemění jej)
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), 'MONTER', p.id, TRUE
FROM "Permission" p
WHERE p.key = ANY (ARRAY[
  'ifc.read', 'takeoff.read'
])
ON CONFLICT (role, "permissionId") DO NOTHING;

COMMIT;
