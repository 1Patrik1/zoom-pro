import { plansRepo } from '../repositories/plans.repo.js';
import { HttpError } from '../utils/http-error.js';

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg'];

function inferFormatFromFileName(fileName = '') {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'PDF';
  if (lower.endsWith('.dxf')) return 'DXF';
  if (lower.endsWith('.dwg')) return 'DWG';
  if (IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext))) return 'IMAGE';
  return null;
}

function resolveFormat(payload) {
  if (payload.format) return payload.format;
  const inferred = inferFormatFromFileName(payload.fileName || payload.fileUrl || '');
  if (!inferred) {
    throw new HttpError(400, 'Formát výkresu se nepodařilo určit; zadejte format explicitně (IMAGE, PDF, DXF, DWG).');
  }
  return inferred;
}

export const plansService = {
  async list(companyId, filters) {
    const result = await plansRepo.list(companyId, filters);
    return result.rows;
  },

  async get(companyId, id) {
    const result = await plansRepo.get(companyId, id);
    if (!result.rows.length) throw new HttpError(404, 'Výkres nenalezen');
    return result.rows[0];
  },

  async create(companyId, uploaderId, payload) {
    const projectCheck = await plansRepo.validateProjectReference(companyId, payload.projectId);
    if (!projectCheck.rows.length) {
      throw new HttpError(404, 'Projekt nebyl nalezen ve vaší firmě.');
    }

    const format = resolveFormat(payload);
    const result = await plansRepo.create({
      companyId,
      projectId: payload.projectId,
      title: payload.title,
      discipline: payload.discipline || 'OTHER',
      format,
      fileUrl: payload.fileUrl,
      fileName: payload.fileName || null,
      fileSizeBytes: payload.fileSizeBytes || null,
      version: 1,
      parentPlanId: null,
      uploadedBy: uploaderId,
      note: payload.note || null
    });
    return result.rows[0];
  },

  /** Nahraje novou verzi existujícího výkresu (stejný rodokmen, vyšší version). */
  async createVersion(companyId, uploaderId, parentId, payload) {
    const parent = await plansService.get(companyId, parentId);

    const format = payload.format || payload.fileName ? resolveFormat(payload) : parent.format;
    const result = await plansRepo.create({
      companyId,
      projectId: parent.projectId,
      title: payload.title || parent.title,
      discipline: payload.discipline || parent.discipline,
      format,
      fileUrl: payload.fileUrl,
      fileName: payload.fileName || null,
      fileSizeBytes: payload.fileSizeBytes || null,
      version: (parent.version || 1) + 1,
      parentPlanId: parent.id,
      uploadedBy: uploaderId,
      note: payload.note || null
    });
    return result.rows[0];
  },

  async updateCalibration(companyId, id, payload) {
    const result = await plansRepo.updateCalibration(companyId, id, {
      calibratedWidthM: Number(payload.calibratedWidthM),
      calibratedDepthM: Number(payload.calibratedDepthM),
      scaleDenom: payload.scaleDenom != null ? Math.round(Number(payload.scaleDenom)) : null
    });
    if (!result.rows.length) throw new HttpError(404, 'Výkres nenalezen');
    return result.rows[0];
  },

  async archive(companyId, id) {
    const result = await plansRepo.archive(companyId, id);
    if (!result.rows.length) throw new HttpError(404, 'Výkres nenalezen');
    return result.rows[0];
  },

  async listMarkers(companyId, planId) {
    await plansService.get(companyId, planId);
    const result = await plansRepo.listMarkers(companyId, planId);
    return result.rows;
  },

  async createMarker(companyId, authorId, planId, payload) {
    await plansService.get(companyId, planId);
    const result = await plansRepo.createMarker({
      planId,
      companyId,
      authorId,
      positionX: payload.positionX,
      positionY: payload.positionY,
      pageNumber: payload.pageNumber || 1,
      text: payload.text
    });
    return result.rows[0];
  },

  async deleteMarker(companyId, markerId) {
    const result = await plansRepo.deleteMarker(companyId, markerId);
    if (!result.rows.length) throw new HttpError(404, 'Značka nenalezena');
    return { ok: true };
  },

  async listZones(companyId, planId) {
    await plansService.get(companyId, planId);
    const result = await plansRepo.listZones(companyId, planId);
    return result.rows;
  },

  async createZone(companyId, authorId, planId, payload) {
    await plansService.get(companyId, planId);
    const optInt = (v, fallback = null) => (v === undefined || v === null || v === '' ? fallback : Math.round(Number(v)));
    const x1 = Math.min(Number(payload.x1), Number(payload.x2));
    const x2 = Math.max(Number(payload.x1), Number(payload.x2));
    const y1 = Math.min(Number(payload.y1), Number(payload.y2));
    const y2 = Math.max(Number(payload.y1), Number(payload.y2));
    const shape = payload.shape || 'RECTANGULAR';

    const result = await plansRepo.createZone({
      planId,
      companyId,
      authorId,
      pageNumber: optInt(payload.pageNumber, 1),
      x1, y1, x2, y2,
      code: String(payload.code).trim(),
      label: String(payload.label).trim(),
      discipline: payload.discipline || 'VZT',
      systemType: payload.systemType || 'PRIVOD',
      ductType: payload.ductType || 'STRAIGHT',
      shape,
      widthMm: shape === 'ROUND' ? null : optInt(payload.widthMm, 500),
      heightMm: shape === 'ROUND' ? null : optInt(payload.heightMm, 300),
      diameterMm: shape === 'ROUND' ? optInt(payload.diameterMm, 315) : null,
      lengthMm: optInt(payload.lengthMm, 2000),
      insulationMm: optInt(payload.insulationMm, 0),
      directionDeg: Number.isFinite(Number(payload.directionDeg)) ? Number(payload.directionDeg) : 0,
      mountHeightMm: optInt(payload.mountHeightMm, 2800),
      heightRef: payload.heightRef || 'UK',
      ceilingHeightMm: optInt(payload.ceilingHeightMm, 3200),
      distWallLeftMm: optInt(payload.distWallLeftMm, null),
      distWallRightMm: optInt(payload.distWallRightMm, null),
      distWallBackMm: optInt(payload.distWallBackMm, null),
      distWallFrontMm: optInt(payload.distWallFrontMm, null),
      note: payload.note ? String(payload.note).trim() : null
    });
    return result.rows[0];
  },

  async updateZone(companyId, zoneId, payload) {
    const optInt = (v) => (v === null || v === '' ? null : Math.round(Number(v)));
    const clean = {};
    const INT_KEYS = [
      'pageNumber', 'widthMm', 'heightMm', 'diameterMm', 'lengthMm', 'insulationMm',
      'mountHeightMm', 'ceilingHeightMm', 'distWallLeftMm', 'distWallRightMm',
      'distWallBackMm', 'distWallFrontMm'
    ];
    for (const k of ['code', 'label', 'discipline', 'systemType', 'ductType', 'shape', 'heightRef', 'note']) {
      if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k] !== undefined) {
        clean[k] = typeof payload[k] === 'string' ? payload[k].trim() : payload[k];
      }
    }
    for (const k of INT_KEYS) {
      if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k] !== undefined) {
        clean[k] = optInt(payload[k]);
      }
    }
    for (const k of ['x1', 'y1', 'x2', 'y2', 'directionDeg']) {
      if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k] !== undefined) {
        clean[k] = Number(payload[k]);
      }
    }
    const result = await plansRepo.updateZone(companyId, zoneId, clean);
    if (!result.rows.length) throw new HttpError(404, 'Označená zóna nenalezena');
    return result.rows[0];
  },

  async deleteZone(companyId, zoneId) {
    const result = await plansRepo.deleteZone(companyId, zoneId);
    if (!result.rows.length) throw new HttpError(404, 'Označená zóna nenalezena');
    return { ok: true };
  }
};
