import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('biometric.js never overwrites user object in Preferences', () => {
  const bioSrc = fs.readFileSync(new URL('./biometric.js', import.meta.url), 'utf8');
  assert.equal(bioSrc.includes('store.setUser'), false, 'biometric.js must NOT overwrite store.setUser');
  assert.equal(bioSrc.includes('setBioEmail'), true, 'biometric.js must store bio email in dedicated key');
});

test('geofence.stop guards native stop calls with running state', () => {
  const geoSrc = fs.readFileSync(new URL('./geofence.js', import.meta.url), 'utf8');
  assert.equal(geoSrc.includes('if (wasRunning'), true, 'stopGeofence must guard native stop calls when not running');
});

test('App.jsx logout uses clearSession and resets auth state cleanly', () => {
  const appSrc = fs.readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  assert.equal(appSrc.includes('store.clearSession()'), true, 'App.jsx must call store.clearSession on logout');
  assert.equal(appSrc.includes('setToken(null)'), true, 'App.jsx must clear token on logout');
  assert.equal(appSrc.includes('setUser(null)'), true, 'App.jsx must clear user on logout');
});

test('APK does not bundle commercial transistorsoft SDK (no LICENSE VALIDATION FAILURE)', () => {
  const pkg = fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8');
  const geo = fs.readFileSync(new URL('./geofence.js', import.meta.url), 'utf8');
  assert.equal(/transistorsoft/i.test(pkg), false, 'package.json must not contain transistorsoft');
  assert.equal(/transistorsoft/i.test(geo), false, 'geofence.js must use free @capacitor/geolocation');
});

test('capacitor.config.json is hardened for commercial distribution', () => {
  const cfg = JSON.parse(fs.readFileSync(new URL('../../capacitor.config.json', import.meta.url), 'utf8'));
  assert.equal(cfg.android?.webContentsDebuggingEnabled, false, 'webContentsDebuggingEnabled must be false');
  assert.equal(cfg.android?.allowMixedContent, false, 'allowMixedContent must be false');
  assert.equal(cfg.server?.cleartext, false, 'cleartext HTTP must be disabled');
});
