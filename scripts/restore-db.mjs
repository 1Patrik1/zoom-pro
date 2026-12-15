#!/usr/bin/env node
// Obnova databáze ze zálohy — spusť: node scripts/restore-db.mjs backups/zoom-pro-XXXX.dump
// POZOR: přepíše obsah cílové databáze!
import 'dotenv/config';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline';

const file = process.argv[2];
const url = process.env.DATABASE_URL;
if (!file || !existsSync(file)) { console.error('Použití: node scripts/restore-db.mjs <soubor.dump>'); process.exit(1); }
if (!url) { console.error('Chybí DATABASE_URL v .env'); process.exit(1); }

function isDockerPostgresRunning() {
  try {
    const out = execSync('docker ps --filter "name=zoom-pro-postgres" --format "{{.Names}}"', { encoding: 'utf8' }).trim();
    return out.includes('zoom-pro-postgres');
  } catch {
    return false;
  }
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.question(`Opravdu obnovit databázi ze souboru ${file}? Přepíše se obsah DB! (ano/NE) `, (ans) => {
  rl.close();
  if (ans !== 'ano') { console.log('Zrušeno.'); process.exit(0); }
  try {
    if (isDockerPostgresRunning()) {
      console.log('▶ Obnovuji zálohu přes Docker Desktop (zoom-pro-postgres)...');
      execSync(`docker cp "${file}" zoom-pro-postgres:/tmp/restore.dump`, { stdio: 'inherit' });
      execSync('docker exec zoom-pro-postgres pg_restore -U vzt_user -d vzt_system --clean --if-exists /tmp/restore.dump', { stdio: 'inherit' });
      execSync('docker exec zoom-pro-postgres rm /tmp/restore.dump', { stdio: 'inherit' });
    } else {
      console.log('▶ Obnovuji zálohu přes lokální pg_restore...');
      execSync(`pg_restore --clean --if-exists -d "${url}" "${file}"`, { stdio: 'inherit' });
    }
    console.log('✅ Databáze úspěšně obnovena.');
  } catch (e) {
    console.error('❌ Obnova selhala:', e.message);
    process.exit(1);
  }
});
