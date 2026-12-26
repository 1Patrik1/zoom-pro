#!/usr/bin/env node
/**
 * Spustitelný akceptační checklist — modul 3D scény (zoom-pro).
 * Ověřuje kritéria z AGENT-INSTRUCTIONS-3D-SCENY.md, sekce 3.
 *
 * Použití (z kořene repa nebo apps/frontend):
 *   node scripts/verify-3d-scenes-acceptance.cjs            # kompletní (testy + build)
 *   node scripts/verify-3d-scenes-acceptance.cjs --quick    # jen statické kontroly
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
  console.log('\n── 1 · Statické kontroly ──');

  const scanDeadLinks = () => {
    const bad = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(jsx?|tsx?)$/.test(entry.name)) {
          const src = read(full);
          if (/onNavigateTab\(\s*(['"])(ifc-bim|kolize)\1/.test(src)
            || /[?&]tab=(ifc-bim|kolize)\b/.test(src)) bad.push(path.relative(FE, full));
        }
      }
    };
    walk(path.join(FE, 'src'));
    expect(bad.length === 0, `mrtvé odkazy: ${bad.join(', ')}`);
    return 'žádné odkazy na smazané taby';
  };
  check('Žádný kód nenaviguje na ifc-bim/kolize', scanDeadLinks);

  check('Navigace: scenes-3d přítomen, staré položky odstraněny', () => {
    const nav = read(FE, 'src', 'config', 'nav.config.js');
    expect(nav.includes("id: 'scenes-3d'"), "chybí id: 'scenes-3d' v nav.config.js");
    expect(!/id: 'kolize'/.test(nav), "nav.config.js stále obsahuje id: 'kolize'");
    expect(!/id: 'ifc-bim'/.test(nav), "nav.config.js stále obsahuje id: 'ifc-bim'");
  });

  check('App.jsx: routing scenes-3d, staré case vyřazeny', () => {
    const app = read(FE, 'src', 'App.jsx');
    expect(app.includes("case 'scenes-3d':"), "chybí case 'scenes-3d'");
    expect(!/case 'kolize'/.test(app), "App.jsx stále obsahuje case 'kolize'");
    expect(!/case 'ifc-bim'/.test(app), "App.jsx stále obsahuje case 'ifc-bim'");
    expect(app.includes('Scenes3DPage'), 'App.jsx neimportuje Scenes3DPage');
  });

  check('storageKey tras beze změny (kompatibilita uložených tras)', () => {
    const calc = read(FE, 'src', 'features', 'vzt', 'VztCalculatorPage.jsx');
    const hub = read(FE, 'src', 'features', 'scenes3d', 'Scenes3DPage.jsx');
    expect(calc.includes('zoompro:engineering-plan:'), 'kalkulačka ztratila engineering-plan klíč');
    expect(hub.includes('zoompro:engineering-plan:'), 'hub nepoužívá stejný engineering-plan klíč');
  });

  check('Hub 3D scén: kompletní, 3 scény, lazy načtení', () => {
    const hubPath = path.join(FE, 'src', 'features', 'scenes3d', 'Scenes3DPage.jsx');
    expect(exists(hubPath), 'Scenes3DPage.jsx neexistuje');
    const hub = read(hubPath);
    for (const scene of ['VZT trasa a kusovník', '3D BIM / IFC', 'Kolize a QR štítky']) {
      expect(hub.includes(scene), `chybí scéna „${scene}“`);
    }
    expect(hub.includes('lazy('), 'hub nepoužívá lazy importy');
    expect(hub.includes('Suspense'), 'hub nemá Suspense fallback');
  });

  check('Kalkulačka: 3D přesunuto, banner s přesměrováním přítomen', () => {
    const calc = read(FE, 'src', 'features', 'vzt', 'VztCalculatorPage.jsx');
    expect(!calc.includes('<RouteBuilder3D'), 'kalkulačka stále renderuje RouteBuilder3D přímo');
    expect(calc.includes('scenes-3d'), 'kalkulačka nenabízí přesměrování na scenes-3d');
  });

  check('Pinované počty katalogu a testů jsou synchronní', () => {
    const cat = read(FE, 'src', 'features', 'vzt', 'fittingCatalog.js');
    const test = read(FE, 'src', 'features', 'vzt', '__tests__', 'fittingCatalog.test.js');
    expect(cat.includes('export const HVAC_FITTING_CATALOG'), 'katalogu chybí export HVAC_FITTING_CATALOG');
    for (const pin of ['toHaveLength(78)', 'toHaveLength(962)', 'toHaveLength(338)']) {
      expect(test.includes(pin), `testu chybí pin ${pin}`);
    }
    return 'piny 78 rodin / 962 variant / 338 presetů — skutečné počty ověří vitest';
  });

  check('OCR pipeline: sdílená klasifikace a fallback bez OCR', () => {
    const p2 = read(FE, 'src', 'features', 'ifc', 'plan2dTo3d.js');
    const ann = read(FE, 'src', 'features', 'ifc', 'planAnnotations.js');
    expect(ann.includes('classifyAnnotationText'), 'planAnnotations chybí classifyAnnotationText');
    expect(p2.includes('extractAnnotationsViaOcr'), 'plan2dTo3d chybí OCR vstupní bod');
    expect(p2.includes('useOcr !== false'), 'OCR nelze vypnout (useOcr)');
    expect(p2.includes('Trasa vychází ze značek'), 'chybí degradace při selhání OCR');
  });
}

/* ── testy a build ── */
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
  console.log('\n── 2 · Testy ──');
  const vitest = run(process.execPath, ['node_modules/vitest/vitest.mjs', 'run',
    'src/features/vzt/__tests__', 'src/features/ifc', 'src/features/plans/plan2dTo3d.test.js',
    '--reporter=dot'], 240000);
  const files = vitest.out.match(/Test Files[^\d]*(\d+)\s+passed/);
  const tests = vitest.out.match(/Tests[^\d]*(\d+)\s+passed/);
  check('Testovací sada prochází', () => {
    expect(vitest.ok, `vitest selhal:\n${vitest.out.slice(-1500)}`);
    return `${files ? files[1] : '?'} souborů, ${tests ? tests[1] : '?'} testů, ${(vitest.ms / 1000).toFixed(1)} s`;
  });

  if (QUICK) {
    console.log('\n  SKIP  Build (--quick)');
    results.push({ name: 'Produkční build', ok: true, detail: 'přeskočeno (--quick)' });
    return;
  }
  console.log('\n── 3 · Produkční build ──');
  const build = run(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], 300000);
  const built = build.out.match(/built in\s+([\d.]+)\s*s/);
  const modules = build.out.match(/(\d+)\s+modules transformed/);
  check('Build prochází bez chyb', () => {
    expect(build.ok, `vite build selhal:\n${build.out.slice(-1500)}`);
    return `${modules ? modules[1] : '?'} modulů, ${built ? built[1] : '?'} s`;
  });
}

/* ── main ── */
console.log('AKCEPTAČNÍ CHECKLIST — modul 3D scény');
console.log(`Repositář: ${REPO_ROOT}${QUICK ? '  (režim --quick)' : ''}`);
staticChecks();
dynamicChecks();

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
