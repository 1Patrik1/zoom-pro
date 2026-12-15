#!/usr/bin/env node
// Záloha PostgreSQL databáze — spusť: node scripts/backup-db.mjs
// Výstup: backups/zoom-pro-YYYYMMDD-HHMMSS.dump
import 'dotenv/config';
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const url = process.env.DATABASE_URL;
if (!url) { console.error('Chybí DATABASE_URL v .env'); process.exit(1); }

const stamp = new Date().toISOString().replace(/[:T]/g, '').slice(0, 14);
const dir = join(root, 'backups');
mkdirSync(dir, { recursive: true });
const file = join(dir, `zoom-pro-${stamp}.dump`);

function isDockerPostgresRunning() {
  try {
    const out = execSync('docker ps --filter "name=zoom-pro-postgres" --format "{{.Names}}"', { encoding: 'utf8' }).trim();
    return out.includes('zoom-pro-postgres');
  } catch {
    return false;
  }
}

try {
  if (isDockerPostgresRunning()) {
    console.log('▶ Vytvářím zálohu přes Docker Desktop (zoom-pro-postgres)...');
    execSync('docker exec zoom-pro-postgres pg_dump -U vzt_user -d vzt_system -Fc -f /tmp/backup.dump', { stdio: 'inherit' });
    execSync(`docker cp zoom-pro-postgres:/tmp/backup.dump "${file}"`, { stdio: 'inherit' });
    execSync('docker exec zoom-pro-postgres rm /tmp/backup.dump', { stdio: 'inherit' });
  } else {
    console.log('▶ Vytvářím zálohu přes lokální pg_dump...');
    execSync(`pg_dump -Fc "${url}" -f "${file}"`, { stdio: 'inherit' });
  }
  console.log(`✅ Záloha úspěšně vytvořena: ${file}`);
  console.log('   Obnova: node scripts/restore-db.mjs ' + file);

  // Automatická rotace záloh: uchovává posledních 14 .dump souborů
  try {
    const fs = await import('node:fs/promises');
    const all = await fs.readdir(dir);
    const dumps = all
      .filter((f) => f.startsWith('zoom-pro-') && f.endsWith('.dump'))
      .sort();
    if (dumps.length > 14) {
      const toRemove = dumps.slice(0, dumps.length - 14);
      for (const oldFile of toRemove) {
        await fs.unlink(join(dir, oldFile));
        console.log(`   Rotace: odstraněna starší záloha ${oldFile}`);
      }
    }
  } catch {}
} catch (e) {
  console.error('❌ Záloha selhala:', e.message);
  process.exit(1);
}
