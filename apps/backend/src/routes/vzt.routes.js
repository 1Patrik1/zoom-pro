import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { requireRole } from '../middleware/require-role.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { query } from '../config/db.js';
import { normalizeBomItems } from '../utils/production-order-builder.js';
import { requireCapability } from '../middleware/require-capability.js';
import { validateRequest } from '../middleware/validate-request.js';
import { validators } from '../validators/request-validators.js';
import { vztService } from '../services/vzt.service.js';

const router = Router();
router.post('/', auth, requireCapability('vzt.create'), validateRequest({ body: validators.vztCreate }), asyncHandler(async (req, res) => res.json({ ok: true, component: await vztService.create(req.user, req.body) })));

router.post(
  '/production-order',
  auth,
  requireRole('SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'),
  asyncHandler(async (req, res) => {
    const companyId = req.user?.companyId;
    if (!companyId) {
      return res.status(400).json({ ok: false, error: 'Uživatel nemá přiřazenou firmu (companyId).' });
    }
    const built = normalizeBomItems(req.body?.items);
    if (!built.ok) {
      return res.status(400).json({ ok: false, error: built.error });
    }
    const projectId = req.body?.projectId ? String(req.body.projectId).trim() : null;
    const note = req.body?.note ? String(req.body.note).trim().slice(0, 400) : '1-Click z 3D BOM';
    const source = req.body?.source ? String(req.body.source).trim().slice(0, 32) : '3D_BOM';

    await query(`
      CREATE TABLE IF NOT EXISTS "ProductionOrder" (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "companyId" uuid NOT NULL,
        "projectId" uuid,
        "orderNumber" text NOT NULL,
        status text NOT NULL DEFAULT 'RESERVED',
        source text NOT NULL DEFAULT '3D_BOM',
        "itemsJson" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "reservationJson" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "totalAreaM2" double precision NOT NULL DEFAULT 0,
        "totalWeightKg" double precision NOT NULL DEFAULT 0,
        note text,
        "createdBy" uuid,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);

    const stockRes = await query(
      `SELECT id, name, code, quantity, unit, location
       FROM "InventoryItem"
       WHERE "companyId" = $1::uuid AND COALESCE("isActive", true) = true`,
      [companyId]
    );
    const invRows = stockRes.rows || stockRes || [];
    const remainingById = new Map(invRows.map((row) => [String(row.id), Number(row.quantity || 0)]));

    const reservations = [];
    const shortages = [];

    for (const line of built.items) {
      const needleSku = line.sku.toLowerCase();
      const needleName = line.name.toLowerCase();
      const matched = invRows.find((r) =>
        (needleSku && String(r.code || '').toLowerCase() === needleSku) ||
        (needleName && String(r.name || '').toLowerCase().includes(needleName))
      );
      if (!matched) {
        shortages.push({ item: line.name, sku: line.sku || null, requestedQty: line.qty, reason: 'Není v katalogu skladu' });
        continue;
      }
      const avail = remainingById.get(String(matched.id)) ?? 0;
      const take = Math.max(0, Math.min(avail, line.qty));
      const shortQty = Number(Math.max(0, line.qty - take).toFixed(3));
      if (take > 0) {
        const after = Number((avail - take).toFixed(3));
        remainingById.set(String(matched.id), after);
        await query(
          `UPDATE "InventoryItem" SET quantity = $1, "updatedAt" = now() WHERE id = $2::uuid AND "companyId" = $3::uuid`,
          [after, matched.id, companyId]
        );
        reservations.push({
          inventoryItemId: matched.id,
          name: matched.name,
          code: matched.code,
          reservedQty: take,
          quantityBefore: avail,
          quantityAfter: after,
          unit: matched.unit || 'ks'
        });
      }
      if (shortQty > 0) {
        shortages.push({
          inventoryItemId: matched.id,
          item: line.name,
          code: matched.code,
          requestedQty: line.qty,
          reservedQty: take,
          missingQty: shortQty,
          unit: matched.unit || 'ks'
        });
      }
    }

    const status = shortages.length === 0 && reservations.length > 0
      ? 'RESERVED'
      : reservations.length > 0
        ? 'PARTIAL_RESERVED'
        : 'QUEUED_FOR_PRODUCTION';

    const reservationSummary = {
      status,
      reservedCount: reservations.length,
      shortageCount: shortages.length,
      reservations,
      shortages
    };

    const inserted = await query(
      `INSERT INTO "ProductionOrder"
         ("companyId", "projectId", "orderNumber", status, source, "itemsJson", "reservationJson", "totalAreaM2", "totalWeightKg", note, "createdBy")
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9, $10, $11::uuid)
       RETURNING id, "orderNumber", status, source, "totalAreaM2", "totalWeightKg", "createdAt"`,
      [
        companyId,
        projectId && /^[0-9a-f-]{36}$/i.test(projectId) ? projectId : null,
        built.orderNumber,
        status,
        source,
        JSON.stringify(built.items),
        JSON.stringify(reservationSummary),
        built.totalAreaM2,
        built.totalWeightKg,
        note,
        req.user?.id && /^[0-9a-f-]{36}$/i.test(String(req.user.id)) ? String(req.user.id) : null
      ]
    );
    const created = (inserted.rows || inserted)[0] || { orderNumber: built.orderNumber, status };

    return res.status(201).json({
      ok: true,
      productionOrder: {
        ...created,
        itemCount: built.items.length,
        totalAreaM2: built.totalAreaM2,
        totalWeightKg: built.totalWeightKg,
        reservation: reservationSummary
      }
    });
  })
);

export default router;
