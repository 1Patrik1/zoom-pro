import { query } from '../config/db.js';

let calibrationColumnsReady = null;
async function ensureCalibrationColumns() {
  if (!calibrationColumnsReady) {
    calibrationColumnsReady = query(
      'ALTER TABLE "ProjectPlan" ADD COLUMN IF NOT EXISTS "calibratedWidthM" DOUBLE PRECISION, ADD COLUMN IF NOT EXISTS "calibratedDepthM" DOUBLE PRECISION, ADD COLUMN IF NOT EXISTS "scaleDenom" INTEGER'
    ).catch(() => { calibrationColumnsReady = null; });
  }
  await calibrationColumnsReady;
}

export const plansRepo = {
  list(companyId, { projectId = '', discipline = '', status = '' } = {}) {
    const clauses = ['"companyId" = $1'];
    const params = [companyId];
    if (projectId) {
      params.push(projectId);
      clauses.push(`"projectId" = $${params.length}`);
    }
    if (discipline) {
      params.push(discipline);
      clauses.push(`discipline = $${params.length}::plan_discipline_enum`);
    }
    if (status) {
      params.push(status);
      clauses.push(`status = $${params.length}::plan_status_enum`);
    } else {
      clauses.push(`status = 'ACTIVE'`);
    }
    return query(
      `SELECT * FROM "ProjectPlan" WHERE ${clauses.join(' AND ')} ORDER BY "createdAt" DESC`,
      params
    );
  },

  get(companyId, id) {
    return query('SELECT * FROM "ProjectPlan" WHERE "companyId" = $1 AND id = $2', [companyId, id]);
  },

  validateProjectReference(companyId, projectId) {
    return query('SELECT 1 FROM "Project" WHERE id = $1 AND "companyId" = $2', [projectId, companyId]);
  },

  create(payload) {
    return query(
      `INSERT INTO "ProjectPlan"
         (id, "companyId", "projectId", title, discipline, format, "fileUrl", "fileName", "fileSizeBytes", version, "parentPlanId", status, "uploadedBy", note, "createdAt", "updatedAt")
       VALUES
         (gen_random_uuid(), $1, $2, $3, $4::plan_discipline_enum, $5::plan_format_enum, $6, $7, $8, $9, $10, 'ACTIVE'::plan_status_enum, $11, $12, NOW(), NOW())
       RETURNING *`,
      [
        payload.companyId,
        payload.projectId,
        payload.title,
        payload.discipline || 'OTHER',
        payload.format,
        payload.fileUrl,
        payload.fileName || null,
        payload.fileSizeBytes || null,
        payload.version || 1,
        payload.parentPlanId || null,
        payload.uploadedBy,
        payload.note || null
      ]
    );
  },

  async updateCalibration(companyId, id, { calibratedWidthM, calibratedDepthM, scaleDenom = null }) {
    await ensureCalibrationColumns();
    return query(
      'UPDATE "ProjectPlan" SET "calibratedWidthM" = $3, "calibratedDepthM" = $4, "scaleDenom" = COALESCE($5, "scaleDenom"), "updatedAt" = NOW() WHERE "companyId" = $1 AND id = $2 RETURNING *',
      [companyId, id, calibratedWidthM, calibratedDepthM, scaleDenom]
    );
  },

  archive(companyId, id) {
    return query(
      `UPDATE "ProjectPlan" SET status = 'ARCHIVED'::plan_status_enum, "updatedAt" = NOW()
       WHERE "companyId" = $1 AND id = $2 RETURNING *`,
      [companyId, id]
    );
  },

  listMarkers(companyId, planId) {
    return query(
      'SELECT * FROM "ProjectPlanMarker" WHERE "companyId" = $1 AND "planId" = $2 ORDER BY "createdAt" ASC',
      [companyId, planId]
    );
  },

  createMarker(payload) {
    return query(
      `INSERT INTO "ProjectPlanMarker"
         (id, "planId", "companyId", "authorId", "positionX", "positionY", "pageNumber", text, "createdAt")
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, NOW())
       RETURNING *`,
      [payload.planId, payload.companyId, payload.authorId, payload.positionX, payload.positionY, payload.pageNumber || 1, payload.text]
    );
  },

  deleteMarker(companyId, markerId) {
    return query(
      'DELETE FROM "ProjectPlanMarker" WHERE "companyId" = $1 AND id = $2 RETURNING id',
      [companyId, markerId]
    );
  },

  listZones(companyId, planId) {
    return query(
      'SELECT * FROM "ProjectPlanZone" WHERE "companyId" = $1 AND "planId" = $2 ORDER BY "createdAt" ASC',
      [companyId, planId]
    );
  },

  createZone(payload) {
    return query(
      `INSERT INTO "ProjectPlanZone" (
         id, "planId", "companyId", "authorId", "pageNumber",
         x1, y1, x2, y2, code, label, discipline, "systemType", "ductType", shape,
         "widthMm", "heightMm", "diameterMm", "lengthMm", "insulationMm", "directionDeg",
         "mountHeightMm", "heightRef", "ceilingHeightMm",
         "distWallLeftMm", "distWallRightMm", "distWallBackMm", "distWallFrontMm",
         note, "createdAt", "updatedAt"
       ) VALUES (
         gen_random_uuid(), $1, $2, $3, $4,
         $5, $6, $7, $8, $9, $10, $11::plan_discipline_enum, $12, $13, $14,
         $15, $16, $17, $18, $19, $20,
         $21, $22, $23,
         $24, $25, $26, $27,
         $28, NOW(), NOW()
       ) RETURNING *`,
      [
        payload.planId, payload.companyId, payload.authorId, payload.pageNumber,
        payload.x1, payload.y1, payload.x2, payload.y2,
        payload.code, payload.label, payload.discipline, payload.systemType, payload.ductType, payload.shape,
        payload.widthMm, payload.heightMm, payload.diameterMm, payload.lengthMm, payload.insulationMm, payload.directionDeg,
        payload.mountHeightMm, payload.heightRef, payload.ceilingHeightMm,
        payload.distWallLeftMm, payload.distWallRightMm, payload.distWallBackMm, payload.distWallFrontMm,
        payload.note
      ]
    );
  },

  updateZone(companyId, zoneId, fields) {
    const ALLOWED = [
      'pageNumber', 'x1', 'y1', 'x2', 'y2', 'code', 'label', 'discipline',
      'systemType', 'ductType', 'shape', 'widthMm', 'heightMm', 'diameterMm',
      'lengthMm', 'insulationMm', 'directionDeg', 'mountHeightMm', 'heightRef',
      'ceilingHeightMm', 'distWallLeftMm', 'distWallRightMm', 'distWallBackMm',
      'distWallFrontMm', 'note'
    ];
    const sets = [];
    const params = [companyId, zoneId];
    for (const key of ALLOWED) {
      if (Object.prototype.hasOwnProperty.call(fields, key) && fields[key] !== undefined) {
        params.push(fields[key]);
        const cast = key === 'discipline' ? '::plan_discipline_enum' : '';
        sets.push(`"${key}" = $${params.length}${cast}`);
      }
    }
    if (!sets.length) {
      return query('SELECT * FROM "ProjectPlanZone" WHERE "companyId" = $1 AND id = $2', [companyId, zoneId]);
    }
    sets.push('"updatedAt" = NOW()');
    return query(
      `UPDATE "ProjectPlanZone" SET ${sets.join(', ')} WHERE "companyId" = $1 AND id = $2 RETURNING *`,
      params
    );
  },

  deleteZone(companyId, zoneId) {
    return query(
      'DELETE FROM "ProjectPlanZone" WHERE "companyId" = $1 AND id = $2 RETURNING id',
      [companyId, zoneId]
    );
  }
};
