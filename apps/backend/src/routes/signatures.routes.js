import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { requireCapability } from '../middleware/require-capability.js';
import { validateRequest } from '../middleware/validate-request.js';
import { validators } from '../validators/request-validators.js';
import { signaturesService } from '../services/signatures.service.js';
import { listCaptureProjects, recordInternalCapture } from '../repositories/internal-signatures.repo.js';
import { validateInternalCapture } from '../validators/internal-signature.js';
import { HttpError } from '../utils/http-error.js';

const router = Router();
const capturePermission = requireCapability('signatures.capture_own');
function requireActiveSigner(req, _res, next) {
  if (!req.user.isApproved || !req.user.compActive || req.user.role === 'SUPERADMIN') {
    return next(new HttpError(403, 'Podpis vyžaduje schválený účet aktivní firmy, nikoli účet správce platformy.'));
  }
  // Mobile asserts the account owning its local queue; the header never supplies the signer identity.
  const expectedAccount = req.get('X-Capture-Account');
  if (expectedAccount !== undefined && expectedAccount !== `${req.user.id}:${req.user.companyId}`) {
    return next(new HttpError(403, 'Podpis patří jinému účtu nebo firmě.'));
  }
  next();
}

router.get('/internal/projects', auth, requireActiveSigner, capturePermission, asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store').json(await listCaptureProjects(req.user));
}));
router.post('/internal/captures', auth, requireActiveSigner, capturePermission, asyncHandler(async (req, res) => {
  const capture = validateInternalCapture(req.body, req.get('Idempotency-Key'));
  const { receipt, replayed } = await recordInternalCapture(req.user, capture, {
    ip: req.ip || null, userAgent: req.get('User-Agent')?.slice(0, 512) || null
  });
  res.set('Cache-Control', 'no-store').status(replayed ? 200 : 201).json({ ...receipt, kind: 'MOBILE_INTERNAL', replayed });
}));
router.get('/providers', auth, requireCapability('signatures.request'), asyncHandler(async (req, res) => res.json(await signaturesService.listProviders(req.user.companyId))));
router.get('/requests', auth, requireCapability('signatures.request'), asyncHandler(async (req, res) => res.json(await signaturesService.listRequests(req.user.companyId))));
router.post('/requests', auth, requireCapability('signatures.request'), validateRequest({ body: validators.signatureRequestCreate }), asyncHandler(async (req, res) => res.status(201).json(await signaturesService.createRequest(req.user.companyId, req.user.id, req.body))));
router.post('/requests/:id/sign', auth, requireCapability('signatures.request'), asyncHandler(async (req, res) => res.json(await signaturesService.signRequest(req.user.companyId, req.params.id, req.user.id, req.body))));
export default router;
