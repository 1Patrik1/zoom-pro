import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../utils/jwt.js', () => ({ verifyAccessToken: vi.fn(() => ({ id: 'user-1' })) }));
vi.mock('../config/db.js', () => ({ query: vi.fn() }));

import { query } from '../config/db.js';
import { auth } from './auth.js';

function makeReq(authorization = 'Bearer valid-token') {
  return { headers: { authorization } };
}

describe('auth enforcement (M01)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects missing or non-Bearer authorization header with 401', async () => {
    const next = vi.fn();
    await auth(makeReq('Basic dXNlcjpwYXNz'), {}, next);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 401, message: 'Přístup odepřen' }));
  });

  it('rejects a user whose approval has been revoked after token issuance', async () => {
    query.mockResolvedValue({ rows: [{ id: 'user-1', role: 'MONTER', companyId: 'company-1', isApproved: false, compActive: true }] });
    const next = vi.fn();

    await auth(makeReq(), {}, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403, message: 'Účet čeká na schválení ředitelem firmy.' }));
  });

  it('rejects a user whose company has been deactivated after token issuance', async () => {
    query.mockResolvedValue({ rows: [{ id: 'user-1', role: 'MONTER', companyId: 'company-1', isApproved: true, compActive: false }] });
    const next = vi.fn();

    await auth(makeReq(), {}, next);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ status: 403, message: 'Firma nemá licenci!' }));
  });

  it('allows an active approved tenant user', async () => {
    query.mockResolvedValue({ rows: [{ id: 'user-1', role: 'MONTER', companyId: 'company-1', isApproved: true, compActive: true }] });
    const req = makeReq();
    const next = vi.fn();

    await auth(req, {}, next);

    expect(req.user.companyId).toBe('company-1');
    expect(next).toHaveBeenCalledWith();
  });

  it('allows SUPERADMIN platform access independent of tenant company status', async () => {
    query.mockResolvedValue({ rows: [{ id: 'user-1', role: 'SUPERADMIN', companyId: 'platform-company', isApproved: false, compActive: false }] });
    const req = makeReq();
    const next = vi.fn();

    await auth(req, {}, next);

    expect(req.user.role).toBe('SUPERADMIN');
    expect(next).toHaveBeenCalledWith();
  });
});
