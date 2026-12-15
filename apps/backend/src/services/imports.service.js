import { importsRepo } from '../repositories/imports.repo.js';
import { HttpError } from '../utils/http-error.js';
import { validateInventoryCsv } from '../utils/inventory-csv.js';

export const importsService = {
  async listProfiles(companyId) {
    const result = await importsRepo.listProfiles(companyId);
    return result.rows;
  },
  async listJobs(companyId) {
    const result = await importsRepo.listJobs(companyId);
    return result.rows;
  },
  async createJob(companyId, startedBy, payload) {
    if (payload?.moduleKey !== 'inventory' || payload.isDryRun !== true ||
        (payload.format !== undefined && payload.format !== 'CSV') || Object.hasOwn(payload, 'sourceFileUrl') ||
        Object.keys(payload).some((key) => !['moduleKey', 'isDryRun', 'format', 'sourceFileName', 'csvText'].includes(key))) {
      throw new HttpError(422, 'Podporována je pouze zkušební validace skladového CSV vloženého přímo, bez URL, profilů a zápisu do skladu.');
    }
    const sourceFileName = typeof payload.sourceFileName === 'string' ? payload.sourceFileName.trim() : '';
    if (!/^[^/\\\p{Cc}]{1,156}\.csv$/iu.test(sourceFileName) || !sourceFileName.isWellFormed() || typeof payload.csvText !== 'string') {
      throw new HttpError(400, 'Zadejte název souboru s příponou .csv a jeho obsah v poli csvText.');
    }
    const rowResults = validateInventoryCsv(payload.csvText);
    const errorRows = rowResults.filter((row) => row.status === 'ERROR').length;
    const { rows: [job] } = await importsRepo.saveValidation({ companyId, startedBy, sourceFileName, rowResults, errorRows });
    return { ...job, rowResults };
  },
  async listRowResults(companyId, jobId) {
    const { rows: [result] } = await importsRepo.listRowResults(companyId, jobId);
    if (!result) throw new HttpError(404, 'Výsledky validace nebyly nalezeny.');
    return result.rowResults;
  }
};
