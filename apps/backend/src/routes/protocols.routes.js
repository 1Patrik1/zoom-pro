import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { requireRole } from '../middleware/require-role.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { query } from '../config/db.js';
import { notificationsService } from '../services/notifications.service.js';
import { evaluateEn12237LeakTest, computeProtocolHash, renderProtocolHtml } from '../utils/protocol-builder.js';
import { normalizeSignature } from '../utils/signature.js';

const router = Router();
let digitalProtocolSchemaPromise;

function ensureDigitalProtocolTable() {
  if (!digitalProtocolSchemaPromise) digitalProtocolSchemaPromise = query(`
    CREATE TABLE IF NOT EXISTS "DigitalProtocol" (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "companyId" uuid NOT NULL,
      "projectId" uuid,
      "protocolNumber" text NOT NULL,
      type text NOT NULL DEFAULT 'LEAK_TEST_EN12237',
      title text NOT NULL,
      result text NOT NULL DEFAULT 'PASS',
      "measuredDataJson" jsonb NOT NULL DEFAULT '{}'::jsonb,
      "signatureDataUrl" text,
      "signerName" text,
      "gpsLat" double precision,
      "gpsLng" double precision,
      "sha256Hash" text NOT NULL,
      "signedAt" timestamptz,
      "createdBy" uuid,
      "createdAt" timestamptz NOT NULL DEFAULT now()
    )
  `).then(() => query(`ALTER TABLE "DigitalProtocol" ADD COLUMN IF NOT EXISTS "signatureDataUrl" text, ADD COLUMN IF NOT EXISTS "signerName" text, ADD COLUMN IF NOT EXISTS "signedAt" timestamptz`)).catch((error) => {
    digitalProtocolSchemaPromise = null;
    throw error;
  });
  return digitalProtocolSchemaPromise;
}

router.get('/', auth, asyncHandler(async (req, res) => {
  const companyId = req.user?.companyId;
  if (!companyId) return res.status(400).json({ ok: false, error: 'Chybí companyId.' });
  const projectId = req.query?.projectId ? String(req.query.projectId).trim() : null;
  const params = [companyId];
  let where = 'WHERE "companyId" = $1::uuid';
  if (projectId && /^[0-9a-f-]{36}$/i.test(projectId)) {
    params.push(projectId);
    where += ' AND "projectId" = $2::uuid';
  }
  await ensureDigitalProtocolTable();
  const rs = await query(
    `SELECT id, "protocolNumber", type, title, result, "measuredDataJson", "signatureDataUrl", "signerName", "gpsLat", "gpsLng", "sha256Hash", "signedAt", "createdAt"
     FROM "DigitalProtocol" ${where} ORDER BY "createdAt" DESC LIMIT 100`,
    params
  );
  return res.json({ ok: true, protocols: rs.rows || rs || [] });
}));

router.post(
  '/',
  auth,
  requireRole('SUPERADMIN', 'REDITEL', 'ADMINISTRACE', 'VEDOUCI', 'MONTER'),
  asyncHandler(async (req, res) => {
    const companyId = req.user?.companyId;
    if (!companyId) return res.status(400).json({ ok: false, error: 'Chybí companyId.' });

    const type = String(req.body?.type || 'LEAK_TEST_EN12237').trim().toUpperCase().slice(0, 40);
    const title = String(req.body?.title || 'Zkouška těsnosti VZT (EN 12237)').trim().slice(0, 160);
    const projectId = req.body?.projectId && /^[0-9a-f-]{36}$/i.test(String(req.body.projectId)) ? String(req.body.projectId) : null;
    const signature = normalizeSignature(req.body?.signatureDataUrl, req.body?.signerName, req.user?.name || req.user?.email);
    const signerName = signature.signerName;
    const signatureDataUrl = signature.signatureDataUrl;
    const gpsLat = Number.isFinite(Number(req.body?.gpsLat)) ? Number(req.body.gpsLat) : null;
    const gpsLng = Number.isFinite(Number(req.body?.gpsLng)) ? Number(req.body.gpsLng) : null;

    let measuredData = req.body?.measuredData && typeof req.body.measuredData === 'object' ? req.body.measuredData : {};
    let result = String(req.body?.result || 'PASS').trim().toUpperCase() === 'FAIL' ? 'FAIL' : 'PASS';

    if (type === 'LEAK_TEST_EN12237' && measuredData.areaM2 != null) {
      const ev = evaluateEn12237LeakTest(measuredData);
      if (!ev.ok) return res.status(400).json(ev);
      measuredData = ev;
      result = ev.result;
    }

    await ensureDigitalProtocolTable();

    const protocolNumber = 'PR-' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.floor(1000 + Math.random() * 9000);
    const signedAt = signature.signedAt;
    const sha256Hash = computeProtocolHash({
      protocolNumber,
      companyId,
      projectId,
      type,
      result,
      measuredData,
      signerName,
      gpsLat,
      gpsLng,
      signedAt,
      signatureDataUrl
    });

    const ins = await query(
      `INSERT INTO "DigitalProtocol"
         ("companyId", "projectId", "protocolNumber", type, title, result, "measuredDataJson", "signatureDataUrl", "signerName", "gpsLat", "gpsLng", "sha256Hash", "signedAt", "createdBy")
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14::uuid)
       RETURNING id, "protocolNumber", type, title, result, "sha256Hash", "signedAt", "createdAt"`,
      [
        companyId,
        projectId,
        protocolNumber,
        type,
        title,
        result,
        JSON.stringify(measuredData),
        signatureDataUrl,
        signerName,
        gpsLat,
        gpsLng,
        sha256Hash,
        signedAt,
        req.user?.id && /^[0-9a-f-]{36}$/i.test(String(req.user.id)) ? String(req.user.id) : null
      ]
    );

        const createdProtocol = (ins.rows || ins)[0];
    if (req.user?.id && createdProtocol) {
      try {
        await notificationsService.createForUsers([req.user.id], {
          title: `Digitální protokol ${protocolNumber}`,
          body: `${title} — výsledek: ${result}.`,
          type: 'PROTOCOL_CREATED',
          data: { protocolId: createdProtocol.id, protocolNumber, projectId, result }
        });
      } catch {
        // Notifikace nesmí blokovat uložení protokolu
      }
    }
    return res.status(201).json({ ok: true, protocol: createdProtocol });
  })
);

router.get('/:id/html', auth, asyncHandler(async (req, res) => {
  const companyId = req.user?.companyId;
  const id = String(req.params.id || '').trim();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return res.status(400).json({ ok: false, error: 'Neplatné ID protokolu.' });
  await ensureDigitalProtocolTable();
  const rs = await query(
    `SELECT * FROM "DigitalProtocol" WHERE id = $1::uuid AND "companyId" = $2::uuid LIMIT 1`,
    [id, companyId]
  );
  const proto = (rs.rows || rs || [])[0];
  if (!proto) return res.status(404).json({ ok: false, error: 'Protokol nenalezen.' });
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  return res.send(renderProtocolHtml(proto));
}));

export default router;
