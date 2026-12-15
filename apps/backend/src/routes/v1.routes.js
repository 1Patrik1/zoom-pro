import { Router } from 'express';
import { rateLimit as expressRateLimit } from 'express-rate-limit';
import { apiAuth, requireScope, auditApiAccess } from '../middleware/api-auth.js';
import { auth } from '../middleware/auth.js';
import { idempotency } from '../middleware/idempotency.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { v1Service } from '../services/v1.service.js';

/**
 * P1 — veřejné, verzované REST API v1 (zadání §7).
 * Auth: Bearer API klíč (hash uložen v DB, scopes, rate limit, audit, idempotencia).
 * Konzistentní odpovědi: { ok: true, ... } / chyby přes central error handler (HttpError).
 * Stránkování: ?limit=&offset= (max 200 položek), filtruje se per endpoint.
 */
const limiter = expressRateLimit({ windowMs: 60_000, limit: 600, standardHeaders: true, legacyHeaders: false });

// OpenAPI 3.1 — stručná, ale věrná specifikace (served bez auth, neobsahuje citacea)
const openapi = {
  openapi: '3.1.0',
  info: { title: 'Zoom Pro API', version: '1.0.0', description: 'Veřejné API v1 — Bearer API klíč (zp_…), scopes, Idempotency-Key na zápisech.' },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: { bearerKey: { type: 'http', scheme: 'bearer' } },
  },
  paths: {
    '/projects': {
      get: {
        summary: 'Seznam projektů firmy', security: [{ bearerKey: [] }], tags: ['Projects'],
        parameters: [
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
          { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } },
        ],
        responses: { 200: { description: 'Seznam projektů + stránkování' }, 401: { description: 'Chybí/neplatný klíč' }, 403: { description: 'Chybí scope' }, 429: { description: 'Rate limit' } },
      },
    },
    '/projects/{id}': { get: { summary: 'Detail projektu', security: [{ bearerKey: [] }], tags: ['Projects'], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { 200: { description: 'Detail' }, 404: { description: 'Nenalezeno' } } } },
    '/projects/{id}/documents': { get: { summary: 'Dokumenty projektu', security: [{ bearerKey: [] }], tags: ['Documents'], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Seznam dokumentů' } } } },
    '/projects/{id}/takeoff/runs': { get: { summary: 'Běhy výkazu výměr projektu', security: [{ bearerKey: [] }], tags: ['Takeoff'], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Seznam běhů' } } } },
    '/projects/{id}/ifc/models': { get: { summary: 'IFC modely a revize projektu', security: [{ bearerKey: [] }], tags: ['IFC'], parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Seznam modelů' } } } },
    '/takeoff/runs/{runId}': { get: { summary: 'Položky výkazu (dohledatelné na IFC GUID)', security: [{ bearerKey: [] }], tags: ['Takeoff'], parameters: [{ name: 'runId', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Běh + položky' } } } },
    '/inventory': { get: { summary: 'Skladové položky firmy', security: [{ bearerKey: [] }], tags: ['Inventory'], responses: { 200: { description: 'Seznam položek' } } } },
    '/calculations/analyze': { post: { summary: 'Serverová analýza rozměrů (engineering-core, bez zápisu)', security: [{ bearerKey: [] }], tags: ['Calculations'], requestBody: { content: { 'application/json': { schema: { type: 'object' } } } }, responses: { 200: { description: 'Metriky + tlakové ztráty + serverová verifikace' } } } },
    '/calculations/drafts': { post: { summary: 'Vytvořit draft VZT kalkulace (server přepočítává hodnoty)', security: [{ bearerKey: [] }], tags: ['Calculations'], parameters: [{ name: 'Idempotency-Key', in: 'header', schema: { type: 'string' } }], requestBody: { content: { 'application/json': { schema: { type: 'object' } } } }, responses: { 201: { description: 'Draft vytvořen' } } } },
    '/workflows/status': { get: { summary: 'Stav workflow enginu (P2 — strukturovaná upřímná odpověď)', security: [{ bearerKey: [] }], tags: ['Workflows'], responses: { 200: { description: 'Status' } } } },
  },
};

const router = Router();
router.use(limiter);
router.use('/keys', auth);
router.get('/openapi.json', (_req, res) => res.json(openapi));
router.use(auditApiAccess);
router.use(apiAuth);

router.get('/projects', requireScope('projects:read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await v1Service.listProjects(req.api.companyId, req.query) })));
router.get('/projects/:id', requireScope('projects:read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await v1Service.getProjectDetails(req.api.companyId, req.params.id) })));
router.get('/projects/:id/documents', requireScope('documents:read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await v1Service.getProjectDocuments(req.api.companyId, req.params.id, req.query) })));
router.get('/projects/:id/takeoff/runs', requireScope('takeoff:read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await v1Service.getTakeoffRuns(req.api.companyId, req.params.id, req.query) })));
router.get('/projects/:id/ifc/models', requireScope('takeoff:read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await v1Service.getIfcModels(req.api.companyId, req.params.id) })));
router.get('/takeoff/runs/:runId', requireScope('takeoff:read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await v1Service.getTakeoff(req.api.companyId, req.params.runId) })));
router.get('/inventory', requireScope('inventory:read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await v1Service.getInventory(req.api.companyId, req.query) })));
router.post('/calculations/analyze', requireScope('calculations:read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await v1Service.analyzeCalculation(req.api.companyId, req.body || {}) })));
router.post('/calculations/drafts', requireScope('calculations:write'), idempotency(), asyncHandler(async (req, res) => res.status(201).json({ ok: true, ...await v1Service.createCalculationDraft(req.user, req.body || {}) })));
router.get('/workflows/status', requireScope('projects:read'), asyncHandler(async (req, res) => res.json({ ok: true, ...await v1Service.getWorkflowStatus(req.api.companyId) })));

export default router;
