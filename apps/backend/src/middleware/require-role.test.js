import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import { requireRole } from './require-role.js';

function mockRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (payload) => { res.body = payload; return res; };
  return res;
}

describe('requireRole middleware (P0 fail-closed)', () => {
  it('returns 401 when user is missing', () => {
    const mw = requireRole('SUPERADMIN');
    const res = mockRes();
    const next = vi.fn();
    mw({}, res, next);
    expect(res.statusCode).toBe(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns 403 when user role is not allowed', () => {
    const mw = requireRole('SUPERADMIN', 'REDITEL');
    const res = mockRes();
    const next = vi.fn();
    mw({ user: { id: 'u1', role: 'MONTER' } }, res, next);
    expect(res.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('calls next() when user role matches (case-insensitive)', () => {
    const mw = requireRole('SUPERADMIN', 'REDITEL');
    const res = mockRes();
    const next = vi.fn();
    mw({ user: { id: 'u1', role: 'reditel' } }, res, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('keeps critical admin routes guarded at route layer', () => {
    const checks = [
      ['../routes/saas.routes.js', /companies\/approve['"]\s*,\s*auth\s*,\s*requireRole\(/],
      ['../routes/licensing.routes.js', /platform-settings['"]\s*,\s*auth\s*,\s*requireRole\(/],
      ['../routes/notifications.routes.js', /broadcast['"]\s*,\s*auth\s*,\s*requireRole\(/],
      ['../routes/materials.routes.js', /seed['"]\s*,\s*auth\s*,\s*requireRole\(/],
      ['../routes/monter-invoices.routes.js', /approve['"]\s*,\s*auth\s*,\s*requireRole\(/]
    ];
    for (const [rel, pattern] of checks) {
      const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
      expect(src).toMatch(pattern);
    }
  });
});
