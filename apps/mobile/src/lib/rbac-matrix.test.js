import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ALL_ROLES, MOBILE_PERMISSIONS, canAccess, canEditRoles, roleLabel } from './rbac.js';

const EXPECTATIONS = {
  SUPERADMIN: {
    allow: ['home', 'chat', 'files', 'vzt3d', 'collisions', 'calculators', 'attendance', 'log', 'reports', 'team', 'projects', 'detect', 'invoices', 'diag', 'sync', 'settings'],
    deny: [],
    editRoles: true
  },
  REDITEL: {
    allow: ['home', 'chat', 'files', 'vzt3d', 'collisions', 'calculators', 'attendance', 'log', 'reports', 'team', 'projects', 'detect', 'invoices', 'diag', 'sync', 'settings'],
    deny: [],
    editRoles: true
  },
  ADMINISTRACE: {
    allow: ['home', 'chat', 'files', 'vzt3d', 'collisions', 'calculators', 'attendance', 'reports', 'team', 'projects', 'detect', 'invoices', 'diag', 'sync', 'settings'],
    deny: ['log', 'inclinometer', 'watch'],
    editRoles: true
  },
  VEDOUCI: {
    allow: ['home', 'chat', 'files', 'vzt3d', 'collisions', 'calculators', 'attendance', 'log', 'reports', 'team', 'projects', 'detect', 'invoices', 'diag', 'sync', 'settings'],
    deny: [],
    editRoles: false
  },
  MONTER: {
    allow: ['home', 'chat', 'files', 'vzt3d', 'collisions', 'calculators', 'attendance', 'log', 'reports', 'projects', 'detect', 'invoices', 'inclinometer', 'watch', 'sync', 'settings'],
    deny: ['team', 'diag'],
    editRoles: false
  }
};

test('RBAC matrix covers all 5 roles with exact allow/deny and role-editing rules', () => {
  for (const role of ALL_ROLES) {
    const exp = EXPECTATIONS[role];
    assert.ok(exp, `Missing expectations for role ${role}`);
    const user = { role };
    for (const tab of exp.allow) {
      assert.equal(canAccess(user, tab), true, `${role} MUST have access to ${tab}`);
    }
    for (const tab of exp.deny) {
      assert.equal(canAccess(user, tab), false, `${role} MUST NOT have access to ${tab}`);
    }
    assert.equal(canEditRoles(user), exp.editRoles, `${role} canEditRoles mismatch`);
    assert.ok(roleLabel(user).length > 2);
  }
});

test('unknown/forged tab IDs are denied even for SUPERADMIN (fail-closed)', () => {
  assert.equal(canAccess({ role: 'SUPERADMIN' }, '__proto__'), false);
  assert.equal(canAccess({ role: 'SUPERADMIN' }, 'nonexistent'), false);
  assert.equal(canAccess({ role: 'MONTER' }, ''), false);
});

test('App.jsx, HomeScreen.jsx, TabBar.jsx and TeamScreen.jsx enforce RBAC guards', () => {
  const app = fs.readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  const home = fs.readFileSync(new URL('../screens/HomeScreen.jsx', import.meta.url), 'utf8');
  const tabBar = fs.readFileSync(new URL('../components/TabBar.jsx', import.meta.url), 'utf8');
  const team = fs.readFileSync(new URL('../screens/TeamScreen.jsx', import.meta.url), 'utf8');
  const login = fs.readFileSync(new URL('../screens/LoginScreen.jsx', import.meta.url), 'utf8');
  const settings = fs.readFileSync(new URL('../screens/SettingsScreen.jsx', import.meta.url), 'utf8');

  assert.ok(app.includes('canAccess(user, tab)'), 'App.jsx must guard activeTab with canAccess');
  assert.ok(home.includes('canAccess(user, t.id)'), 'HomeScreen must filter tiles with canAccess');
  assert.ok(tabBar.includes('canAccess(user, m.id)'), 'TabBar must filter menu with canAccess');
  assert.ok(team.includes('canEditRoles(user)'), 'TeamScreen must gate role edits with canEditRoles');
  assert.doesNotMatch(login, /Server URL/i, 'LoginScreen must NOT expose Server URL field');
  assert.doesNotMatch(settings, /Server URL/i, 'SettingsScreen must NOT expose Server URL field');
});
