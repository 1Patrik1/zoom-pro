import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { auth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireCapability } from '../middleware/require-capability.js';
import { validateRequest } from '../middleware/validate-request.js';
import { validators } from '../validators/request-validators.js';
import { plansService } from '../services/plans.service.js';
import { planZoneAiService } from '../services/plan-zone-ai.service.js';

const router = Router();

// Plans carry base64-encoded files inline (up to ~4MB per upload) and are
// tenant-scoped CRUD, so a moderate per-IP limit protects against abuse
// without impeding normal upload/browse/annotate usage.
const plansLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false });

router.use(plansLimiter);

router.get(
  '/',
  auth,
  requireCapability('plans.read'),
  validateRequest({ query: validators.plansQuery }),
  asyncHandler(async (req, res) => res.json(await plansService.list(req.user.companyId, req.query)))
);

router.get(
  '/:id',
  auth,
  requireCapability('plans.read'),
  validateRequest({ params: validators.planIdParam }),
  asyncHandler(async (req, res) => res.json(await plansService.get(req.user.companyId, req.params.id)))
);

router.post(
  '/',
  auth,
  requireCapability('plans.manage'),
  validateRequest({ body: validators.planCreate }),
  asyncHandler(async (req, res) => res.status(201).json(await plansService.create(req.user.companyId, req.user.id, req.body)))
);

router.post(
  '/:id/versions',
  auth,
  requireCapability('plans.manage'),
  validateRequest({ params: validators.planIdParam, body: validators.planVersionCreate }),
  asyncHandler(async (req, res) => res.status(201).json(await plansService.createVersion(req.user.companyId, req.user.id, req.params.id, req.body)))
);

router.post(
  '/:id/archive',
  auth,
  requireCapability('plans.manage'),
  validateRequest({ params: validators.planIdParam }),
  asyncHandler(async (req, res) => res.json(await plansService.archive(req.user.companyId, req.params.id)))
);

router.get(
  '/:id/markers',
  auth,
  requireCapability('plans.read'),
  validateRequest({ params: validators.planIdParam }),
  asyncHandler(async (req, res) => res.json(await plansService.listMarkers(req.user.companyId, req.params.id)))
);

router.post(
  '/:id/markers',
  auth,
  requireCapability('plans.annotate'),
  validateRequest({ params: validators.planIdParam, body: validators.planMarkerCreate }),
  asyncHandler(async (req, res) => res.status(201).json(await plansService.createMarker(req.user.companyId, req.user.id, req.params.id, req.body)))
);

router.delete(
  '/markers/:markerId',
  auth,
  requireCapability('plans.annotate'),
  validateRequest({ params: validators.markerIdParam }),
  asyncHandler(async (req, res) => res.json(await plansService.deleteMarker(req.user.companyId, req.params.markerId)))
);


router.get(
  '/:id/zones',
  auth,
  requireCapability('plans.read'),
  validateRequest({ params: validators.planIdParam }),
  asyncHandler(async (req, res) => res.json(await plansService.listZones(req.user.companyId, req.params.id)))
);

router.post(
  '/:id/zones',
  auth,
  requireCapability('plans.annotate'),
  validateRequest({ params: validators.planIdParam, body: validators.planZoneCreate }),
  asyncHandler(async (req, res) => res.status(201).json(await plansService.createZone(req.user.companyId, req.user.id, req.params.id, req.body)))
);

router.patch(
  '/zones/:zoneId',
  auth,
  requireCapability('plans.annotate'),
  validateRequest({ params: validators.zoneIdParam, body: validators.planZoneUpdate }),
  asyncHandler(async (req, res) => res.json(await plansService.updateZone(req.user.companyId, req.params.zoneId, req.body)))
);

router.delete(
  '/zones/:zoneId',
  auth,
  requireCapability('plans.annotate'),
  validateRequest({ params: validators.zoneIdParam }),
  asyncHandler(async (req, res) => res.json(await plansService.deleteZone(req.user.companyId, req.params.zoneId)))
);


const zoneAiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });

router.post(
  '/:id/analyze-zone',
  auth,
  requireCapability('plans.annotate'),
  zoneAiLimiter,
  validateRequest({ params: validators.planIdParam, body: validators.planZoneAnalyze }),
  asyncHandler(async (req, res) => res.json(await planZoneAiService.analyzeZone(req.user.companyId, req.params.id, req.body)))
);


router.patch(
  '/:id/calibration',
  auth,
  requireCapability('plans.annotate'),
  validateRequest({ params: validators.planIdParam, body: validators.planCalibrationUpdate }),
  asyncHandler(async (req, res) => res.json(await plansService.updateCalibration(req.user.companyId, req.params.id, req.body)))
);

export default router;
