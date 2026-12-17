import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccess, canEditRoles, normalizeRole, roleLabel } from './rbac.js';

test('SUPERADMIN has full access to all mobile screens including files and role editing', () => {
  const u = { role: 'SUPERADMIN' };
  for (const tab of ['home', 'chat', 'files', 'log', 'team', 'reports', 'vzt3d', 'collisions', 'diag', 'settings']) {
    assert.equal(canAccess(u, tab), true, `expected SUPERADMIN access to ${tab}`);
  }
  assert.equal(canEditRoles(u), true);
});

test('REDITEL and ADMINISTRACE can edit team roles; MONTER and VEDOUCI cannot', () => {
  assert.equal(canEditRoles({ role: 'REDITEL' }), true);
  assert.equal(canEditRoles({ role: 'ADMINISTRACE' }), true);
  assert.equal(canEditRoles({ role: 'VEDOUCI' }), false);
  assert.equal(canEditRoles({ role: 'MONTER' }), false);
});

test('MONTER has access to files, chat, log, vzt3d but not team/diag', () => {
  const u = { role: 'MONTER' };
  assert.equal(canAccess(u, 'files'), true);
  assert.equal(canAccess(u, 'chat'), true);
  assert.equal(canAccess(u, 'log'), true);
  assert.equal(canAccess(u, 'vzt3d'), true);
  assert.equal(canAccess(u, 'team'), false);
  assert.equal(canAccess(u, 'diag'), false);
});

test('ADMINISTRACE matches PWA nav.config (has team/files/reports, no daily log)', () => {
  const u = { role: 'ADMINISTRACE' };
  assert.equal(canAccess(u, 'team'), true);
  assert.equal(canAccess(u, 'files'), true);
  assert.equal(canAccess(u, 'log'), false);
  assert.equal(roleLabel(u), 'Administrace');
});

test('unknown role safely falls back to MONTER', () => {
  assert.equal(normalizeRole({ role: 'UNKNOWN' }), 'MONTER');
});
