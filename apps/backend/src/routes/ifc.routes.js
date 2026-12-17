import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { requireCapability } from '../middleware/require-capability.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { ifcService } from '../services/ifc.service.js';

// P1: granulární capabilities ze 031_permissions_ifc.sql (fail-closed na úroveň firmy).
const router = Router();
router.post('/models', auth, requireCapability('ifc.import'), asyncHandler(async (req, res) => res.json({ ok: true, result: await ifcService.createModel(req.user, req.body || {}) })));
router.get('/models', auth, requireCapability('ifc.read'), asyncHandler(async (req, res) => {
  if (!req.query.projectId) return res.status(400).json({ ok: false, message: 'projectId je povinný.' });
  res.json({ ok: true, models: await ifcService.listModels(req.user, req.query.projectId) });
}));
router.get('/models/:modelId/elements', auth, requireCapability('ifc.read'), asyncHandler(async (req, res) => {
  res.json({ ok: true, ...await ifcService.getModelElements(req.user, req.params.modelId) });
}));
router.get('/models/:modelId/diff', auth, requireCapability('ifc.diff'), asyncHandler(async (req, res) => res.json({
  ok: true,
  diff: await ifcService.diffRevisions(req.user, req.params.modelId, Number(req.query.revA), Number(req.query.revB))
})));
export default router;
