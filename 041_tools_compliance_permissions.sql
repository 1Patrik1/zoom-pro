-- =============================================================================
-- ZOOM-PRO
-- 041_tools_compliance_permissions.sql
-- Fail-closed RBAC oprávnění pro moduly Nářadí & Compliance doklady.
-- Čistě aditivní migrace.
-- =============================================================================

BEGIN;

INSERT INTO "Permission" (id, key, "moduleKey", label, description)
VALUES
  (gen_random_uuid(), 'tools.read', 'tools', 'Číst evidenci nářadí', 'Prohlížet seznam nářadí, lokace a historii kontrol'),
  (gen_random_uuid(), 'tools.inspect', 'tools', 'Zapisovat kontroly nářadí', 'Vkládat záznamy údržby, kontroly, podpis a foto'),
  (gen_random_uuid(), 'tools.manage', 'tools', 'Spravovat nářadí', 'Přidávat nářadí, předávat osobám a spouštět Auto-Sync lokace'),
  (gen_random_uuid(), 'compliance.read', 'compliance', 'Číst doklady a oprávnění', 'Prohlížet platnosti průkazů, A1 a Freistellung'),
  (gen_random_uuid(), 'compliance.manage', 'compliance', 'Spravovat doklady a oprávnění', 'Přidávat a mazat doklady a oprávnění')
ON CONFLICT (key) DO NOTHING;

-- Plná práva pro vedení a administraci
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), r.role::role_enum, p.id, TRUE
FROM (VALUES ('SUPERADMIN'), ('REDITEL'), ('ADMINISTRACE'), ('VEDOUCI')) AS r(role)
CROSS JOIN "Permission" p
WHERE p.key IN ('tools.read', 'tools.inspect', 'tools.manage', 'compliance.read', 'compliance.manage')
ON CONFLICT (role, "permissionId") DO NOTHING;

-- Montér: čtení nářadí/dokladů + zápis kontroly/údržby na stavbě
INSERT INTO "RolePermission" (id, role, "permissionId", granted)
SELECT gen_random_uuid(), 'MONTER'::role_enum, p.id, TRUE
FROM "Permission" p
WHERE p.key IN ('tools.read', 'tools.inspect', 'compliance.read')
ON CONFLICT (role, "permissionId") DO NOTHING;

COMMIT;
