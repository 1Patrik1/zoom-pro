import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { query } from '../config/db.js';
import { auth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireCapability } from '../middleware/require-capability.js';
import { validateRequest } from '../middleware/validate-request.js';
import { validators } from '../validators/request-validators.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
const toolsLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false });

router.use(toolsLimiter);

function requireCompanyId(req) {
  const companyId = req.user?.companyId;
  if (!companyId) throw new HttpError(403, 'Chybí kontext firmy (companyId).');
  return String(companyId);
}

// Seznam nářadí firmy včetně historie kontrol (přísně tenant-scoped)
router.get(
  '/',
  auth,
  requireCapability('tools.read'),
  asyncHandler(async (req, res) => {
    const companyId = requireCompanyId(req);
    const toolsRes = await query(
      `SELECT * FROM "Tool" WHERE "companyId" = $1 ORDER BY "updatedAt" DESC`,
      [companyId]
    );
    const inspRes = await query(
      `SELECT i.*
       FROM "ToolInspection" i
       INNER JOIN "Tool" t ON t.id = i."toolId"
       WHERE t."companyId" = $1
       ORDER BY i."inspectedAt" DESC`,
      [companyId]
    );

    const byTool = new Map();
    for (const row of inspRes.rows) {
      if (!byTool.has(row.toolId)) byTool.set(row.toolId, []);
      byTool.get(row.toolId).push(row);
    }

    res.json(toolsRes.rows.map((t) => ({ ...t, inspections: byTool.get(t.id) || [] })));
  })
);

// Přidání nového nářadí
router.post(
  '/',
  auth,
  requireCapability('tools.manage'),
  validateRequest({ body: validators.toolCreate }),
  asyncHandler(async (req, res) => {
    const companyId = requireCompanyId(req);
    const {
      name,
      serialNumber,
      category = 'Elektro',
      status = 'OK',
      assignedUserId = null,
      assignedUser = null,
      currentProject = 'Centrální sklad',
      nextInspection = null
    } = req.body;

    const r = await query(
      `INSERT INTO "Tool" ("companyId", name, "serialNumber", category, status, "assignedUserId", "assignedUser", "currentProject", "nextInspection")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
      [
        companyId,
        name.trim(),
        serialNumber.trim(),
        String(category).trim(),
        status,
        assignedUserId || null,
        assignedUser ? String(assignedUser).trim() : null,
        String(currentProject || 'Centrální sklad').trim(),
        nextInspection || null
      ]
    );
    res.status(201).json(r.rows[0]);
  })
);

// AUTO-SYNC: Změna projektu pracovníka -> automaticky přesune všechno jeho nářadí v rámci firmy
router.patch(
  '/sync-user-project',
  auth,
  requireCapability('tools.manage'),
  validateRequest({ body: validators.toolSyncUserProject }),
  asyncHandler(async (req, res) => {
    const companyId = requireCompanyId(req);
    const { assignedUserId, assignedUser, newProject } = req.body;
    const projectTrimmed = newProject.trim();

    const r = assignedUserId
      ? await query(
          `UPDATE "Tool" SET "currentProject" = $1, "updatedAt" = NOW()
           WHERE "companyId" = $2 AND "assignedUserId" = $3 RETURNING id`,
          [projectTrimmed, companyId, String(assignedUserId)]
        )
      : await query(
          `UPDATE "Tool" SET "currentProject" = $1, "updatedAt" = NOW()
           WHERE "companyId" = $2 AND "assignedUser" = $3 RETURNING id`,
          [projectTrimmed, companyId, String(assignedUser).trim()]
        );

    res.json({ syncedCount: r.rowCount, assignedUser: assignedUser || null, newProject: projectTrimmed });
  })
);

// Předání / vrácení nářadí jiné osobě nebo na sklad (ochrana proti cross-tenant IDOR)
router.patch(
  '/:id/assign',
  auth,
  requireCapability('tools.manage'),
  validateRequest({ params: validators.toolIdParam, body: validators.toolAssign }),
  asyncHandler(async (req, res) => {
    const companyId = requireCompanyId(req);
    const { assignedUserId = null, assignedUser = null, currentProject = 'Centrální sklad' } = req.body;

    const r = await query(
      `UPDATE "Tool"
       SET "assignedUserId" = $1, "assignedUser" = $2, "currentProject" = $3, "updatedAt" = NOW()
       WHERE id = $4 AND "companyId" = $5 RETURNING *`,
      [
        assignedUserId || null,
        assignedUser ? String(assignedUser).trim() : null,
        String(currentProject || 'Centrální sklad').trim(),
        req.params.id,
        companyId
      ]
    );
    if (!r.rows.length) throw new HttpError(404, 'Nářadí nebylo nalezeno ve vaší firmě.');
    res.json(r.rows[0]);
  })
);

// Zápis kontroly / údržby (kdo, kdy, kde, stav, podpis, foto/scan)
router.post(
  '/:id/inspections',
  auth,
  requireCapability('tools.inspect'),
  validateRequest({ params: validators.toolIdParam, body: validators.toolInspectionCreate }),
  asyncHandler(async (req, res) => {
    const companyId = requireCompanyId(req);
    const check = await query(`SELECT id FROM "Tool" WHERE id = $1 AND "companyId" = $2`, [req.params.id, companyId]);
    if (!check.rows.length) throw new HttpError(404, 'Nářadí nebylo nalezeno ve vaší firmě.');

    const {
      inspectorName,
      location,
      condition = 'OK',
      notes = null,
      signatureData = null,
      photoUrl = null,
      nextInspection = null
    } = req.body;

    const insp = await query(
      `INSERT INTO "ToolInspection" ("toolId", "inspectorName", location, condition, notes, "signatureData", "photoUrl")
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [
        req.params.id,
        inspectorName.trim(),
        location.trim(),
        condition,
        notes ? String(notes).trim() : null,
        signatureData || null,
        photoUrl || null
      ]
    );

    await query(
      `UPDATE "Tool"
       SET status = $1, "nextInspection" = COALESCE($2, "nextInspection"), "updatedAt" = NOW()
       WHERE id = $3 AND "companyId" = $4`,
      [condition, nextInspection || null, req.params.id, companyId]
    );

    res.status(201).json(insp.rows[0]);
  })
);

export default router;
