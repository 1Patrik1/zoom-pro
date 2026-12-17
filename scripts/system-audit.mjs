import fs from 'fs';
import { execSync } from 'child_process';

const results = [];
const log = (mod, status, detail) => results.push({ Modul: mod, Stav: status, Detail: detail });
const runCmd = (cmd, cwd = process.cwd()) => {
  try {
    return {
      ok: true,
      out: execSync(cmd, {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, MSYS_NO_PATHCONV: '1' },
        stdio: ['pipe', 'pipe', 'pipe']
      }).trim()
    };
  } catch (e) {
    return { ok: false, out: (e.stderr || e.stdout || e.message || '').toString().trim().split('\n').slice(0, 2).join(' ') };
  }
};

// 1. Git & Zálohy
const backups = fs.existsSync('../zoom-pro-backups') ? fs.readdirSync('../zoom-pro-backups').length : 0;
const gitStat = runCmd('git status -s');
log('1. Git & Zálohy', gitStat.ok ? 'PASS' : 'FAIL', `Záloh: ${backups} | Neuložených změn: ${gitStat.out ? gitStat.out.split('\n').length : 0}`);

// 2. AI Modul & GEMINI_API_KEY
try {
  const r = await fetch('http://127.0.0.1:5000/api/ai/health');
  const body = await r.json().catch(() => ({}));
  if (r.ok && body.ok) {
    log('2. AI Modul', 'PASS', `Model ${body.model || 'gemini'} OK (${body.latencyMs || '?'} ms)`);
  } else if (r.status === 402) {
    log('2. AI Modul', 'WARN', `Klíč načten, ale AI Studio hlásí 402 (vyčerpaný kredit na aistudio.google.com/billing)`);
  } else {
    log('2. AI Modul', 'FAIL', `HTTP ${r.status}: ${body.message || 'Chyba AI'}`);
  }
} catch (e) { log('2. AI Modul', 'FAIL', e.message); }

// 3. DB PostgreSQL & Schéma
const dbCheck = runCmd(`docker exec zoom-pro-backend node -e "const {Client}=require('pg');(async()=>{const c=new Client({connectionString:process.env.DATABASE_URL});await c.connect();const r=await c.query(\\"SELECT count(*)::int AS t FROM information_schema.tables WHERE table_schema='public'\\");console.log(r.rows[0].t);await c.end();})()"`);
const tableCount = Number(dbCheck.out);
log('3. DB PostgreSQL', (dbCheck.ok && tableCount > 0) ? 'PASS' : 'FAIL', dbCheck.ok ? `Připojeno | Tabulek v public: ${tableCount}` : dbCheck.out.slice(0, 75));

// 4. Backend Readiness (:5000/ready)
const beDocker = runCmd('docker inspect -f "{{.State.Health.Status}}" zoom-pro-backend');
try {
  const r = await fetch('http://127.0.0.1:5000/ready');
  const body = await r.json().catch(() => ({}));
  log('4. Backend Ready', (r.ok && body.ok) ? 'PASS' : 'FAIL', `Docker: ${beDocker.out} | /ready -> HTTP ${r.status} (db: ${body.dependencies?.database || '?'})`);
} catch (e) { log('4. Backend Ready', 'FAIL', e.message); }

// 5. Propojení API modulů (DB + Auth + Business logika)
const checks = [
  { name: 'branding',   url: '/api/licensing/branding', expect: [200] },
  { name: 'openapi',    url: '/api/v1/openapi.json',    expect: [200] },
  { name: 'sync',       url: '/api/sync',               expect: [401, 403] },
  { name: 'documents',  url: '/api/documents',          expect: [401, 403] },
  { name: 'ifc',        url: '/api/ifc/models',         expect: [401, 403] },
  { name: 'takeoff',    url: '/api/takeoff/runs',       expect: [401, 403] },
  { name: 'estimation', url: '/api/estimation/proposals', expect: [401, 403] },
  { name: 'saas',       url: '/api/saas/companies',     expect: [401, 403] },
  { name: 'notif',      url: '/api/notifications',      expect: [401, 403] },
  { name: 'support',    url: '/api/support',            expect: [401, 403] }
];
const epResults = [];
let epOk = true;
for (const c of checks) {
  try {
    const r = await fetch(`http://127.0.0.1:5000${c.url}`);
    if (!c.expect.includes(r.status)) epOk = false;
    epResults.push(`${c.name}:${r.status}`);
  } catch { epOk = false; epResults.push(`${c.name}:ERR`); }
}
log('5. API Moduly', epOk ? 'PASS' : 'FAIL', epResults.join(' | '));

// 6. Unit & Kontraktní Testy
const coreTest = runCmd('npx vitest run', 'packages/engineering-core');
const beTest = runCmd('npx vitest run', 'apps/backend');
log('6. Unit Testy', (coreTest.ok && beTest.ok) ? 'PASS' : 'FAIL', `Eng-Core:${coreTest.ok ? 'OK' : 'FAIL'} | Backend:${beTest.ok ? 'OK' : 'FAIL'}`);

// 7. Frontend PWA, Mobile build & E2E Tunel (www.zoom-pro.app)
const feDist = fs.existsSync('apps/frontend/dist/index.html');
const mobDist = fs.existsSync('apps/mobile/dist/index.html');
try {
  const rWeb = await fetch('https://www.zoom-pro.app');
  const rE2E = await fetch('https://www.zoom-pro.app/api/licensing/branding');
  const e2eOk = rWeb.ok && rE2E.ok;
  log('7. PWA/Mobile/E2E', (feDist && mobDist && e2eOk) ? 'PASS' : 'WARN', `FE:${feDist?'OK':'X'} MOB:${mobDist?'OK':'X'} | Web:${rWeb.status} | E2E DB API:${rE2E.status}`);
} catch (e) { log('7. PWA/Mobile/E2E', 'FAIL', e.message); }

console.log('\n=== ZOOM-PRO PRODUKČNÍ MODULOVÝ AUDIT ===');
console.table(results);
fs.writeFileSync('logs/audit-latest.log', JSON.stringify({ timestamp: new Date().toISOString(), results }, null, 2));
