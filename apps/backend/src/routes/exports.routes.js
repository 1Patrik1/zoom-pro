import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireCapability } from '../middleware/require-capability.js';
import { exportsService } from '../services/exports.service.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
router.get('/profiles', auth, requireCapability('exports.read_history'), asyncHandler(async (req, res) => res.json(await exportsService.listProfiles(req.user.companyId))));
router.get('/jobs', auth, requireCapability('exports.read_history'), asyncHandler(async (req, res) => res.json(await exportsService.listJobs(req.user.companyId))));
router.post('/jobs', auth, requireCapability('exports.execute'), requireCapability('inventory.read'), asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store').status(201).json(await exportsService.createJob(req.user.companyId, req.user.id, req.body));
}));
router.get('/jobs/:id/download', auth, requireCapability('exports.execute'), requireCapability('inventory.read'),
  asyncHandler(async (req, res) => {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(req.params.id)) throw new HttpError(404, 'CSV soubor nebyl nalezen.');
    const file = await exportsService.downloadCsv(req.user.companyId, req.params.id);
    res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' })
      .attachment('inventory.csv').type('text/csv; charset=utf-8').send(file);
  })
);
export default router;
