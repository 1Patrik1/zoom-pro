#!/usr/bin/env node
/**
 * Spustitelný akceptační checklist — moduly OCR pipeline a Kalkulačka (zoom-pro).
 * Doplněk k scripts/verify-3d-scenes-acceptance.cjs (tam kryje 3D scény + build).
 *
 * Použití (z kořene repa nebo apps/frontend):
 *   node scripts/verify-ocr-calc-acceptance.cjs --quick    # jen statické kontroly
 *   node scripts/verify-ocr-calc-acceptance.cjs            # statické + testy (vitest)
 *
 * Exit kód: 0 = vše prošlo, 1 = alespoň jedna kontrola selhala.
 */
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const QUICK = process.argv.includes('--quick');
const REPO_ROOT = (() => {
  let dir = __dirname;
  for (let i = 0; i < 4; i += 1) {
    if (fs.existsSync(path.join(dir, 'apps', 'frontend', 'package.json'))) return dir;
    dir = path.join(dir, '..');
  }
  console.error('CHYBA: nenalezen kořen repa (apps/frontend/package.json).');
  process.exit(1);
})();
const FE = path.join(REPO_ROOT, 'apps', 'frontend');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8');
const exists = (...p) => fs.existsSync(path.join(...p));
const stripAnsi = (s) => String(s).replace(/\u001B\[[0-9;]*m/g, '');

const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true, detail: detail || '' });
    console.log(`  PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    results.push({ name, ok: false, detail: err.message });
    console.log(`  FAIL  ${name} — ${err.message}`);
  }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

/* ── statické kontroly ── */
function staticChecks() {
  console.log('\n── 1 · OCR pipeline (statické) ──');

  check('OCR pipeline: klíčové exporty a vstupní body', () => {
    const p2 = read(FE, 'src', 'features', 'ifc', 'plan2dTo3d.js');
    for (const fn of [
      'export async function extractAnnotationsViaOcr(',
      'export function mapOcrLinesToPlanHits(',
      'export function convertDxfTextTo3DElements(',
      'export function convertPlanMarkersTo3DElements(',
      'export async function convertPlanTo3D(',
      'export function calibratePlanUnderlay(',
    ]) {
      expect(p2.includes(fn), `plan2dTo3d.js nemá „${fn}“`);
    }
  });

  check('OCR: vypnutelný (useOcr) a degradace bez značek', () => {
    const p2 = read(FE, 'src', 'features', 'ifc', 'plan2dTo3d.js');
    expect(p2.includes('useOcr !== false'), 'OCR nelze vypnout (useOcr !== false)');
    expect(p2.includes('Trasa vychází ze značek'), 'chybí degradace při selhání OCR');
  });

  check('OCR: tesseract.js z CDN, líné načtení, prahová jistota', () => {
    const p2 = read(FE, 'src', 'features', 'ifc', 'plan2dTo3d.js');
    expect(p2.includes('tesseract.js@5.1.1'), 'neočekávaná verze/URL tesseract CDN');
    expect(p2.includes('OCR_MIN_CONFIDENCE = 40'), 'chybí prahová jistota OCR_MIN_CONFIDENCE = 40');
  });

  check('Sdílená klasifikace anotací (bez duplikace)', () => {
    const ann = read(FE, 'src', 'features', 'ifc', 'planAnnotations.js');
    for (const fn of [
      'export function normalizeAnnotationText(',
      'export function parseDuctSize(',
      'export function parseElevationM(',
      'export function classifyAnnotationText(',
      'export function extractPlanAnnotations(',
      'export function extractPlanStructure(',
    ]) {
      expect(ann.includes(fn), `planAnnotations.js nemá „${fn}“`);
    }
    const p2 = read(FE, 'src', 'features', 'ifc', 'plan2dTo3d.js');
    expect(p2.includes("from './planAnnotations.js'"), 'plan2dTo3d neimportuje sdílenou klasifikaci');
  });

  console.log('\n── 2 · Kalkulačka (statické) ──');

  check('storageKey tras beze změny + persistence do localStorage', () => {
    const calc = read(FE, 'src', 'features', 'vzt', 'VztCalculatorPage.jsx');
    expect(calc.includes('zoompro:engineering-plan:'), 'kalkulačka ztratila engineering-plan klíč');
    expect(calc.includes('localStorage.getItem(storageKey)'), 'chybí načítání uložené trasy');
    expect(calc.includes('localStorage.setItem(storageKey'), 'chybí ukládání trasy');
  });

  check('Výpočetní jádro: calculations.js a engine.js', () => {
    const calc = read(FE, 'src', 'features', 'vzt', 'calculations.js');
    expect(calc.includes('export function buildSavePayload('), 'calculations.js nemá buildSavePayload');
    expect(calc.includes('export function runDoubleCheck('), 'calculations.js nemá runDoubleCheck');
    expect(exists(FE, 'src', 'features', 'vzt', 'engine.js'), 'engine.js neexistuje');
  });

  check('Panely kalkulačky přítomny', () => {
    for (const f of ['MiniCalculators.jsx', 'PressureDropPanel.jsx', 'RoomLoadsPanel.jsx', 'BomPanel.jsx', 'SystemVisualizer.jsx']) {
      expect(exists(FE, 'src', 'features', 'vzt', f), `chybí panel ${f}`);
    }
  });

  check('Testovací soubory OCR i kalkulačky přítomny', () => {
    const tests = [
      ['src', 'features', 'ifc', 'planOcr.test.js'],
      ['src', 'features', 'ifc', 'planAnnotations.test.js'],
      ['src', 'features', 'plans', 'plan2dTo3d.test.js'],
      ['src', 'features', 'vzt', '__tests__', 'calculations.test.js'],
    ];
    for (const t of tests) {
      expect(exists(FE, ...t), `chybí test ${path.join(...t)}`);
      expect(/(^|\n)\s*(it|test)\(/.test(read(FE, ...t)), `test ${t[t.length - 1]} nemá žádný případ`);
    }
    return '4 testovací soubory';
  });
}

/* ── testy ── */
function run(cmd, args, timeoutMs) {
  const started = Date.now();
  try {
    const out = execFileSync(cmd, args, {
      cwd: FE, encoding: 'utf8', timeout: timeoutMs, shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { ok: true, out: stripAnsi(out), ms: Date.now() - started };
  } catch (err) {
    return { ok: false, out: stripAnsi(`${err.stdout || ''}\n${err.stderr || ''}`), ms: Date.now() - started };
  }
}

function dynamicChecks() {
  console.log('\n── 3 · Testy (vitest) ──');
  const vitest = run(process.execPath, ['node_modules/vitest/vitest.mjs', 'run',
    'src/features/ifc', 'src/features/plans/plan2dTo3d.test.js', 'src/features/vzt/__tests__',
    '--reporter=dot'], 240000);
  const files = vitest.out.match(/Test Files[^\d]*(\d+)\s+passed/);
  const tests = vitest.out.match(/Tests[^\d]*(\d+)\s+passed/);
  check('Testovací sada OCR + kalkulačky prochází', () => {
    expect(vitest.ok, `vitest selhal:\n${vitest.out.slice(-1500)}`);
    return `${files ? files[1] : '?'} souborů, ${tests ? tests[1] : '?'} testů, ${(vitest.ms / 1000).toFixed(1)} s`;
  });
}

/* ── main ── */
console.log('AKCEPTAČNÍ CHECKLIST — OCR pipeline + Kalkulačka');
console.log(`Repositář: ${REPO_ROOT}${QUICK ? '  (režim --quick)' : ''}`);
staticChecks();
if (QUICK) {
  console.log('\n  SKIP  Testy (--quick)');
  results.push({ name: 'Testovací sada OCR + kalkulačky', ok: true, detail: 'přeskočeno (--quick)' });
} else {
  dynamicChecks();
}

const failed = results.filter((r) => !r.ok);
const passed = results.length - failed.length;
console.log('');
console.log('══ VÝSLEDEK: ' + passed + '/' + results.length + ' kontrol prošlo ' + (failed.length ? '─ SELHALO: ' + failed.length + ' kontrol' : '─ lze hlásit HOTOVO') + ' ══');
if (failed.length) {
  console.log('Selhalo:');
  for (const f of failed) console.log('  ✗ ' + f.name + ': ' + f.detail);
  process.exit(1);
}
process.exit(0);
