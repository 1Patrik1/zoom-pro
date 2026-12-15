import { createHash } from 'node:crypto';
import { exportsRepo } from '../repositories/exports.repo.js';
import { HttpError } from '../utils/http-error.js';
import { createInventoryCsv, MAX_CSV_ROWS } from '../utils/inventory-csv.js';

export const exportsService = {
  async listProfiles(companyId) {
    const result = await exportsRepo.listProfiles(companyId);
    return result.rows;
  },
  async listJobs(companyId) {
    const result = await exportsRepo.listJobs(companyId);
    return result.rows;
  },
  async createJob(companyId, startedBy, payload) {
    const filters = payload?.filters;
    if (payload?.moduleKey !== 'inventory' || payload.format !== 'CSV' ||
        Object.keys(payload).some((key) => !['moduleKey', 'format', 'filters'].includes(key)) ||
        (filters !== undefined && (!filters || typeof filters !== 'object' || Array.isArray(filters) || Object.keys(filters).length))) {
      throw new HttpError(422, 'Podporován je pouze export skladu do CSV bez filtrů, profilů a podpisů.');
    }
    const { rows } = await exportsRepo.listInventory(companyId, MAX_CSV_ROWS + 1);
    const file = createInventoryCsv(rows);
    const fileHash = `sha256:${createHash('sha256').update(file).digest('hex')}`;
    const result = await exportsRepo.saveCsv({ companyId, startedBy, file, fileHash, recordCount: rows.length });
    return result.rows[0];
  },
  async downloadCsv(companyId, jobId) {
    const { rows: [file] } = await exportsRepo.findCsv(companyId, jobId);
    if (!file) throw new HttpError(404, 'CSV soubor nebyl nalezen.');
    return file.content;
  }
};
