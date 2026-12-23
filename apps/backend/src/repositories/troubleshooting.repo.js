import { query } from '../config/db.js';

export const troubleshootingRepo = {
  listForProject(companyId, projectId) {
    return query(
      `SELECT pt.*, u.email as "authorEmail",
              COALESCE(NULLIF(BTRIM(CONCAT_WS(' ', NULLIF(u."firstName", ''), NULLIF(u."lastName", ''))), ''), u.email) as "authorName"
       FROM "ProjectTroubleshooting" pt
       JOIN "User" u ON pt."userId" = u.id
       WHERE pt."companyId" = $1 AND pt."projectId" = $2
       ORDER BY pt."createdAt" DESC
       LIMIT 100`,
      [companyId, projectId]
    );
  },
  create({ companyId, projectId, userId, title, description, imageUrl, category, severity, relatedMaterials, relatedAttendances, signatureDataUrl, signerName, signedAt }) {
    return query(
      `INSERT INTO "ProjectTroubleshooting" (
        id, "companyId", "projectId", "userId", title, description, "imageUrl", category, severity,
        "relatedMaterials", "relatedAttendances", "signatureDataUrl", "signerName", "signedAt", "createdAt", "updatedAt"
      ) VALUES (
        gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8,
        $9::jsonb, $10::jsonb, $11, $12, $13, NOW(), NOW()
      )
      RETURNING *`,
      [
        companyId,
        projectId,
        userId,
        title,
        description,
        imageUrl || null,
        category || 'OTHER',
        severity || 'INFO',
        JSON.stringify(relatedMaterials || []),
        JSON.stringify(relatedAttendances || []),
        signatureDataUrl || null,
        signerName || null,
        signedAt || null
      ]
    );
  },
  updateAnswer(companyId, id, answerText) {
    return query(
      `UPDATE "ProjectTroubleshooting"
       SET "answerText" = $3, "updatedAt" = NOW()
       WHERE id = $1 AND "companyId" = $2
       RETURNING *`,
      [id, companyId, answerText]
    );
  }
};
