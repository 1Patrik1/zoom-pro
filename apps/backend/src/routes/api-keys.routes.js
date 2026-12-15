import { Router } from 'express';
import { auth } from '../middleware/auth.js';
import { requireCapability } from '../middleware/require-capability.js';
import { asyncHandler } from '../middleware/async-handler.js';
import { apiKeyService, API_SCOPE_CATALOG } from '../services/api-key.service.js';

// Správa API klíčů — jen přes přihlášeného uživatele s capability team.manage_permissions.
// Plaintext klíč vrací create PŘESNĚ JEDNOU; uložen je vždy jen hash.
const router = Router();

router.post('/keys', auth, requireCapability('team.manage_permissions'), asyncHandler(async (req, res) => {
  const { apiKey, plaintext } = await apiKeyService.create(req.user, req.body || {});
  res.status(201).json({
    ok: true,
    apiKey,
    plaintext,
    warning: 'Plaintext API klíč se zobrazuje POUZE nyní. Uložte ho bezpečně — server ukládá výhradně hash.',
    allowedScopes: API_SCOPE_CATALOG
  });
}));

router.get('/keys', auth, requireCapability('team.manage_permissions'), asyncHandler(async (req, res) => {
  res.json({ ok: true, keys: await apiKeyService.list(req.user), allowedScopes: API_SCOPE_CATALOG });
}));

router.delete('/keys/:keyId', auth, requireCapability('team.manage_permissions'), asyncHandler(async (req, res) => {
  res.json({ ok: true, result: await apiKeyService.revoke(req.user, req.params.keyId) });
}));

export default router;
