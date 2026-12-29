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
const docsLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false });

router.use(docsLimiter);

function requireCompanyId(req) {
  const companyId = req.user?.companyId;
  if (!companyId) throw new HttpError(403, 'Chybí kontext firmy (companyId).');
  return String(companyId);
}

// Výpis dokumentů firmy seřazených podle nejbližší expirace
router.get(
  '/',
  auth,
  requireCapability('compliance.read'),
  asyncHandler(async (req, res) => {
    const companyId = requireCompanyId(req);
    const r = await query(
      `SELECT * FROM "ComplianceDocument" WHERE "companyId" = $1 ORDER BY "expiresAt" ASC`,
      [companyId]
    );
    res.json(r.rows);
  })
);

// Přidání nového dokumentu (A1, Freistellung, ŘP, VZV, svářečák, horolezecké zkoušky)
router.post(
  '/',
  auth,
  requireCapability('compliance.manage'),
  validateRequest({ body: validators.complianceDocCreate }),
  asyncHandler(async (req, res) => {
    const companyId = requireCompanyId(req);
    const {
      title,
      category = 'OSOBNI',
      ownerName,
      ownerUserId = null,
      documentNo = null,
      issuedAt = null,
      expiresAt,
      fileUrl = null,
      notes = null
    } = req.body;

    const r = await query(
      `INSERT INTO "ComplianceDocument" ("companyId", title, category, "ownerName", "ownerUserId", "documentNo", "issuedAt", "expiresAt", "fileUrl", notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        companyId,
        title.trim(),
        category,
        ownerName.trim(),
        ownerUserId || null,
        documentNo ? String(documentNo).trim() : null,
        issuedAt || null,
        expiresAt,
        fileUrl || null,
        notes ? String(notes).trim() : null
      ]
    );
    res.status(201).json(r.rows[0]);
  })
);

// Smazání dokumentu (přísně omezeno na companyId)
router.delete(
  '/:id',
  auth,
  requireCapability('compliance.manage'),
  validateRequest({ params: validators.complianceDocIdParam }),
  asyncHandler(async (req, res) => {
    const companyId = requireCompanyId(req);
    const r = await query(
      `DELETE FROM "ComplianceDocument" WHERE id = $1 AND "companyId" = $2 RETURNING id`,
      [req.params.id, companyId]
    );
    if (!r.rows.length) throw new HttpError(404, 'Dokument nebyl nalezen ve vaší firmě.');
    res.json({ deleted: true });
  })
);

export default router;
