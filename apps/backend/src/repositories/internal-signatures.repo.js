import { createHash } from 'node:crypto';
import { query, withTransaction } from '../config/db.js';
import { HttpError } from '../utils/http-error.js';

const assignment = `FROM "ProjectAssignment" pa
  JOIN "Project" p ON p.id = pa."projectId" AND p."companyId" = pa."companyId"
  WHERE pa."companyId" = $1 AND pa."userId" = $2`;
const receiptFields = `id, "projectId", "documentType", "signerId", "signerName", "signedAt", "capturedAt"`;

export async function listCaptureProjects(user) {
  const { rows } = await query(`SELECT p.id, p.name ${assignment} ORDER BY p.name, p.id`, [user.companyId, user.id]);
  return rows;
}

export function recordInternalCapture(user, capture, context) {
  const imageHash = createHash('sha256').update(capture.png).digest('hex');
  const payloadHash = createHash('sha256')
    .update(JSON.stringify([capture.projectId, capture.documentType, capture.signedAt, imageHash])).digest('hex');

  return withTransaction(async (client) => {
    const scope = [user.companyId, user.id];
    const { rows: [signer] } = await client.query(
      `SELECT COALESCE(NULLIF(BTRIM(CONCAT_WS(' ', u."firstName", u."lastName")), ''), u.email) AS name, u.role
       FROM "User" u JOIN "Company" c ON c.id = u."companyId"
       WHERE c.id = $1 AND u.id = $2 AND u.role = $3 AND u."isApproved" AND c."isActive"
       FOR SHARE OF u, c`, [...scope, user.role]);
    if (!signer) throw new HttpError(403, 'Podpis vyžaduje schválený účet aktivní firmy.');

    const { rowCount } = await client.query(
      `SELECT 1 ${assignment} AND pa."projectId" = $3 FOR SHARE OF pa, p`, [...scope, capture.projectId]);
    if (!rowCount) throw new HttpError(403, 'Projekt není přidělen přihlášenému uživateli.');

    const { rows: [created] } = await client.query(
      `INSERT INTO "InternalSignatureCapture"
        ("companyId", "signerId", "idempotencyKey", "projectId", "documentType", "signedAt",
         "signerName", "signerRole", "signaturePng", "payloadHash")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       ON CONFLICT ("companyId", "signerId", "idempotencyKey") DO NOTHING RETURNING ${receiptFields}`,
      [...scope, capture.key, capture.projectId, capture.documentType, capture.signedAt, signer.name, signer.role, capture.png, payloadHash]);

    if (!created) {
      // A separate statement sees a concurrent winner once its transaction commits.
      const { rows: [existing] } = await client.query(
        `SELECT ${receiptFields}, "payloadHash" FROM "InternalSignatureCapture"
         WHERE "companyId" = $1 AND "signerId" = $2 AND "idempotencyKey" = $3`, [...scope, capture.key]);
      if (existing?.payloadHash !== payloadHash) throw new HttpError(409, 'Klíč již patří jinému obsahu podpisu.');
      const { payloadHash: _hash, ...receipt } = existing;
      return { receipt, replayed: true };
    }

    await client.query(
      `INSERT INTO "AuditLog" ("companyId", "userId", action, "moduleKey", "entityType", "entityId",
       "newValue", "ipAddress", "userAgent", "operationHash", "createdAt")
       VALUES ($1,$2,'INTERNAL_SIGNATURE_CAPTURED','signatures','InternalSignatureCapture',$3,$4,$5,$6,$7,$8)`,
      [...scope, created.id, { projectId: capture.projectId, documentType: capture.documentType,
        signerRole: signer.role, signedAt: capture.signedAt, imageHash, source: 'MOBILE_INTERNAL' },
      context.ip, context.userAgent, payloadHash, created.capturedAt]);
    return { receipt: created, replayed: false };
  });
}
