import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireCapability } from '../middleware/require-capability.js';
import { importsService } from '../services/imports.service.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
router.get('/profiles', auth, requireCapability('imports.read_history'), asyncHandler(async (req, res) => res.json(await importsService.listProfiles(req.user.companyId))));
router.get('/jobs', auth, requireCapability('imports.read_history'), asyncHandler(async (req, res) => res.json(await importsService.listJobs(req.user.companyId))));
router.post('/jobs', auth, requireCapability('imports.preview'), asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store').status(201).json(await importsService.createJob(req.user.companyId, req.user.id, req.body));
}));
router.get('/jobs/:id/rows', auth, requireCapability('imports.read_history'), asyncHandler(async (req, res) => {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(req.params.id)) throw new HttpError(404, 'Výsledky validace nebyly nalezeny.');
  res.set('Cache-Control', 'no-store').json(await importsService.listRowResults(req.user.companyId, req.params.id));
}));
export default router;
