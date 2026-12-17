import fs from 'fs';
import { execSync } from 'child_process';

const INTERVAL_MS = 60_000;
const TARGETS = [
  { name: 'Backend Readiness (:5000/ready)', url: 'http://127.0.0.1:5000/ready',        allowAuth: false, container: 'zoom-pro-backend' },
  { name: 'Sync API (:5000/api/sync)',       url: 'http://127.0.0.1:5000/api/sync',     allowAuth: true,  container: 'zoom-pro-backend' },
  { name: 'Frontend Nginx (:80)',            url: 'http://127.0.0.1:80',                allowAuth: false, container: 'zoom-pro-frontend' },
  { name: 'E2E Tunnel (www.zoom-pro.app)',   url: 'https://www.zoom-pro.app/api/sync', allowAuth: true,  container: 'zoom-pro-tunnel' }
];

const appendLog = (msg) => {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  fs.appendFileSync('logs/watchdog.log', line + '\n');
};

async function checkAll() {
  const toRestart = new Set();
  for (const t of TARGETS) {
    try {
      const r = await fetch(t.url, { signal: AbortSignal.timeout(8000) });
      const ok = r.ok || (t.allowAuth && (r.status === 401 || r.status === 403));
      if (!ok) { appendLog(`ALERT [${t.name}] HTTP ${r.status}`); toRestart.add(t.container); }
    } catch (e) {
      appendLog(`VÝPADEK [${t.name}] ${e.cause?.code || e.message}`);
      toRestart.add(t.container);
    }
  }
  if (toRestart.size > 0) {
    for (const c of toRestart) {
      appendLog(`AUTO-RECOVERY: Restartuji kontejner ${c}...`);
      try { execSync(`docker restart ${c}`, { stdio: 'ignore' }); } catch {}
    }
  } else {
    appendLog('OK: Všechny produkční moduly a E2E propojení běží.');
  }
}

await checkAll();
if (!process.argv.includes('--once')) setInterval(checkAll, INTERVAL_MS);
