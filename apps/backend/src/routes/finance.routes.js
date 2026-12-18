import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { requireRole } from '../middleware/require-role.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { query } from '../config/db.js';
import {
  computeProjectMargin,
  renderIsdocXml,
  renderPohodaXml,
  generatePortalToken,
  hashPortalToken,
  renderClientPortalHtml
} from '../utils/finance-export.js';

const router = Router();
const UUID_RE = /^[0-9a-f-]{36}$/i;

router.get(
  '/projects/:projectId/margin',
  auth,
  requireRole('SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI'),
  asyncHandler(async (req, res) => {
    const companyId = req.user?.companyId;
    const projectId = String(req.params.projectId || '').trim();
    if (!UUID_RE.test(projectId)) return res.status(400).json({ ok: false, error: 'Neplatné ID projektu.' });

    const projRs = await query(
      `SELECT id, name, budget FROM "Project" WHERE id = $1::uuid AND "companyId" = $2::uuid LIMIT 1`,
      [projectId, companyId]
    );
    const project = (projRs.rows || projRs || [])[0];
    if (!project) return res.status(404).json({ ok: false, error: 'Projekt nenalezen.' });

    const invRs = await query(
      `SELECT COALESCE(SUM(amount), 0) AS rev,
              COALESCE(SUM(CASE WHEN "monterUserId" IS NOT NULL THEN COALESCE(amount, 0) ELSE 0 END), 0) AS labor
       FROM "Invoice" WHERE "companyId" = $1::uuid AND "projectId" = $2::uuid`,
      [companyId, projectId]
    );
    const inv = (invRs.rows || invRs || [])[0] || {};

    const supRs = await query(
      `SELECT COALESCE(SUM(si.amount), 0) AS mat
       FROM "SupplierInvoice" si
       LEFT JOIN "PurchaseOrder" po ON po.id = si."poId"
       WHERE si."companyId" = $1::uuid AND po."projectId" = $2::uuid`,
      [companyId, projectId]
    );
    const sup = (supRs.rows || supRs || [])[0] || {};

    const margin = computeProjectMargin({
      budget: project.budget,
      invoicedRevenue: inv.rev,
      materialCost: sup.mat,
      laborCost: inv.labor
    });

    return res.json({ ok: true, projectId: project.id, projectName: project.name, margin });
  })
);

router.get(
  '/invoices/:id/isdoc',
  auth,
  requireRole('SUPERADMIN', 'REDITEL', 'ADMINISTRACE'),
  asyncHandler(async (req, res) => {
    const companyId = req.user?.companyId;
    const id = String(req.params.id || '').trim();
    if (!UUID_RE.test(id)) return res.status(400).json({ ok: false, error: 'Neplatné ID faktury.' });
    const rs = await query(
      `SELECT i.*, c.name AS "companyName" FROM "Invoice" i
       LEFT JOIN "Company" c ON c.id = i."companyId"
       WHERE i.id = $1::uuid AND i."companyId" = $2::uuid LIMIT 1`,
      [id, companyId]
    );
    const row = (rs.rows || rs || [])[0];
    if (!row) return res.status(404).json({ ok: false, error: 'Faktura nenalezena.' });
    const xml = renderIsdocXml(row, { name: row.companyName || 'Zoom Pro' });
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${row.invoiceNumber || 'faktura'}.isdoc"`);
    return res.send(xml);
  })
);

router.get(
  '/invoices/:id/pohoda',
  auth,
  requireRole('SUPERADMIN', 'REDITEL', 'ADMINISTRACE'),
  asyncHandler(async (req, res) => {
    const companyId = req.user?.companyId;
    const id = String(req.params.id || '').trim();
    if (!UUID_RE.test(id)) return res.status(400).json({ ok: false, error: 'Neplatné ID faktury.' });
    const rs = await query(
      `SELECT i.*, c.name AS "companyName" FROM "Invoice" i
       LEFT JOIN "Company" c ON c.id = i."companyId"
       WHERE i.id = $1::uuid AND i."companyId" = $2::uuid LIMIT 1`,
      [id, companyId]
    );
    const row = (rs.rows || rs || [])[0];
    if (!row) return res.status(404).json({ ok: false, error: 'Faktura nenalezena.' });
    const xml = renderPohodaXml(row, { name: row.companyName || 'Zoom Pro' });
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="pohoda-${row.invoiceNumber || 'faktura'}.xml"`);
    return res.send(xml);
  })
);

router.post(
  '/projects/:projectId/portal-token',
  auth,
  requireRole('SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI'),
  asyncHandler(async (req, res) => {
    const companyId = req.user?.companyId;
    const projectId = String(req.params.projectId || '').trim();
    if (!UUID_RE.test(projectId)) return res.status(400).json({ ok: false, error: 'Neplatné ID projektu.' });

    await query(`
      CREATE TABLE IF NOT EXISTS "ClientPortalToken" (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "companyId" uuid NOT NULL,
        "projectId" uuid NOT NULL,
        "tokenHash" text NOT NULL UNIQUE,
        label text,
        "expiresAt" timestamptz NOT NULL,
        "isActive" boolean NOT NULL DEFAULT true,
        "createdBy" uuid,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )
    `);

    const days = Math.max(1, Math.min(90, Number(req.body?.daysValid || 14)));
    const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
    const rawToken = generatePortalToken();
    const tokenHash = hashPortalToken(rawToken);
    const label = String(req.body?.label || 'Odkaz pro investora').trim().slice(0, 120);

    await query(
      `INSERT INTO "ClientPortalToken" ("companyId", "projectId", "tokenHash", label, "expiresAt", "createdBy")
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::uuid)`,
      [companyId, projectId, tokenHash, label, expiresAt, req.user?.id && UUID_RE.test(String(req.user.id)) ? String(req.user.id) : null]
    );

    return res.status(201).json({
      ok: true,
      portalPath: `/api/finance/portal/${rawToken}`,
      expiresAt
    });
  })
);

router.get('/portal/:token', asyncHandler(async (req, res) => {
  const tokenHash = hashPortalToken(req.params.token);
  const tRs = await query(
    `SELECT t."projectId", t."companyId", t."expiresAt", p.name, p."clientName", p.status, p.address
     FROM "ClientPortalToken" t
     JOIN "Project" p ON p.id = t."projectId" AND p."companyId" = t."companyId"
     WHERE t."tokenHash" = $1 AND t."isActive" = true AND t."expiresAt" > now()
     LIMIT 1`,
    [tokenHash]
  );
  const info = (tRs.rows || tRs || [])[0];
  if (!info) return res.status(404).send('Neplatný nebo vypršelý odkaz na klientský portál.');

  const logsRs = await query(
    `SELECT COUNT(*)::int AS cnt FROM "DailyLog" WHERE "companyId" = $1::uuid AND "projectId" = $2::uuid`,
    [info.companyId, info.projectId]
  );
  const logsCount = (logsRs.rows || logsRs || [])[0]?.cnt || 0;

  let protocols = [];
  try {
    const pRs = await query(
      `SELECT "protocolNumber", title, result, "createdAt"
       FROM "DigitalProtocol" WHERE "companyId" = $1::uuid AND "projectId" = $2::uuid
       ORDER BY "createdAt" DESC LIMIT 50`,
      [info.companyId, info.projectId]
    );
    protocols = pRs.rows || pRs || [];
  } catch {
    protocols = [];
  }

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(renderClientPortalHtml({ project: info, protocols, logsCount, expiresAt: info.expiresAt }));
}));

export default router;
