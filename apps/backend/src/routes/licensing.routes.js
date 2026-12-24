import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { requireRole } from '../middleware/require-role.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { validateRequest } from '../middleware/validate-request.js';
import { validators } from '../validators/request-validators.js';
import { licensingService } from '../services/licensing.service.js';

const router = Router();

// Veřejné: branding pro login i appku (bez citlivých údajů)
router.get('/branding', asyncHandler(async (_req, res) => {
  res.json({ ok: true, branding: await licensingService.getPublicBranding() });
}));

router.get('/plans', auth, asyncHandler(async (req, res) => {
  res.json({ ok: true, plans: await licensingService.listPlans(req.user) });
}));

router.post('/plans', auth, requireRole('SUPERADMIN'), validateRequest({ body: validators.licensingPlanSave }), asyncHandler(async (req, res) => {
  res.json({ ok: true, plan: await licensingService.savePlan(req.user, req.body) });
}));

router.delete('/plans/:code', auth, requireRole('SUPERADMIN'), validateRequest({ params: validators.licensingPlanCodeParam }), asyncHandler(async (req, res) => {
  res.json(await licensingService.deletePlan(req.user, req.params.code));
}));

router.get('/mine', auth, asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await licensingService.getMyLicense(req.user)) });
}));

router.post('/quote', auth, validateRequest({ body: validators.licensingQuote }), asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await licensingService.quote(req.user, req.body)) });
}));

router.post('/subscribe', auth, asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await licensingService.subscribe(req.user, req.body)) });
}));

router.post('/assign', auth, requireRole('SUPERADMIN'), validateRequest({ body: validators.licensingAssign }), asyncHandler(async (req, res) => {
  res.json({ ok: true, ...(await licensingService.assignToCompany(req.user, req.body)) });
}));

router.get('/platform-settings', auth, requireRole('SUPERADMIN'), asyncHandler(async (req, res) => {
  res.json({ ok: true, settings: await licensingService.listPlatformSettings(req.user) });
}));

router.post('/platform-settings', auth, requireRole('SUPERADMIN'), validateRequest({ body: validators.platformSettingSave }), asyncHandler(async (req, res) => {
  res.json({ ok: true, setting: await licensingService.savePlatformSetting(req.user, req.body) });
}));

export default router;
