import { materialsRepo } from '../repositories/materials.repo.js';
import { HttpError } from '../utils/http-error.js';

function sanitizeMaterialPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new HttpError(400, 'Neplatný formát položky materiálu');
  }
  const name = String(payload.name || '').trim();
  if (!name || name.length > 200) {
    throw new HttpError(400, 'Název materiálu je povinný (max 200 znaků)');
  }
  const clean = { ...payload, name };
  if (payload.code !== undefined && payload.code !== null) {
    clean.code = String(payload.code).trim().slice(0, 64);
  }
  if (payload.unit !== undefined && payload.unit !== null) {
    clean.unit = String(payload.unit).trim().slice(0, 32);
  }
  if (payload.category !== undefined && payload.category !== null) {
    clean.category = String(payload.category).trim().slice(0, 80);
  }
  if (payload.price !== undefined && payload.price !== null && payload.price !== '') {
    const parsed = Number(payload.price);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new HttpError(400, 'Cena materiálu musí být nezáporné číslo');
    }
    clean.price = parsed;
  }
  return clean;
}

export const materialsService = {
  async search(user, q) {
    const safeQ = String(q || '').trim().slice(0, 120);
    const res = await materialsRepo.search(user.companyId, safeQ);
    return res.rows || [];
  },

  async list(user) {
    const res = await materialsRepo.list(user.companyId);
    return res.rows || [];
  },

  async create(user, payload) {
    const clean = sanitizeMaterialPayload(payload);
    const res = await materialsRepo.create(user.companyId, clean);
    return res.rows[0];
  },

  async seed(user, items) {
    if (!user || (user.role !== 'SUPERADMIN' && !user.isAdmin && user.role !== 'ADMINISTRACE')) {
      throw new HttpError(403, 'Přístup odepřen');
    }
    if (!Array.isArray(items) || items.length === 0 || items.length > 500) {
      throw new HttpError(400, 'Seznam položek pro seed musí být pole (1–500 položek)');
    }
    const cleanItems = items.map(sanitizeMaterialPayload);
    return materialsRepo.seed(user.companyId, cleanItems);
  }
};
