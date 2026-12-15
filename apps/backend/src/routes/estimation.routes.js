import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { requireCapability } from '../middleware/require-capability.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { estimationService } from '../services/estimation.service.js';

// P1 — AI kalkulační asistent. Granulární capabilities z 032_ai_estimation.sql.
// Zápisy: propose generuje jen PENDING návrhy; review mění jen STAV návrhu —
// nikdy ne data schválené kalkulace (pravidlo odpovědnosti §6.2).
const router = Router();
router.post('/runs/:runId/propose', auth, requireCapability('estimation.propose'), asyncHandler(async (req, res) => res.json({
  ok: true,
  ...await estimationService.propose(req.user, { runId: req.params.runId, ...req.body || {} })
})));
router.get('/proposals', auth, requireCapability('estimation.read'), asyncHandler(async (req, res) => res.json({
  ok: true,
  proposals: await estimationService.listProposals(req.user, { runId: req.query.runId || null, status: req.query.status || 'PENDING' })
})));
router.post('/proposals/:proposalId/review', auth, requireCapability('estimation.approve'), asyncHandler(async (req, res) => res.json({
  ok: true,
  proposal: await estimationService.review(req.user, req.params.proposalId, req.body?.decision, req.body?.note)
})));
export default router;
