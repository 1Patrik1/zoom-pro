import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { requireCapability } from '../middleware/require-capability.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { takeoffService } from '../services/takeoff.service.js';

const router = Router();
router.get('/runs', auth, requireCapability('takeoff.read'), asyncHandler(async (req, res) => res.json({ ok: true, runs: await takeoffService.listRuns(req.user, req.query.projectId) })));
router.get('/runs/:runId', auth, requireCapability('takeoff.read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await takeoffService.getRun(req.user, req.params.runId) })));
router.patch('/items/:itemId', auth, requireCapability('takeoff.edit'), asyncHandler(async (req, res) => res.json({ ok: true, item: await takeoffService.patchItem(req.user, req.params.itemId, req.body || {}) })));
export default router;
