import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export function resolveSafeStoragePath(baseDir, companyId, fileName) {
  const root = path.resolve(baseDir || process.env.UPLOAD_DIR || './uploads');
  const safeTenant = String(companyId || 'common').replace(/[^a-zA-Z0-9_-]/g, '');
  const baseName = path.basename(String(fileName || 'file.bin')).replace(/[^a-zA-Z0-9._-]/g, '_');
  const target = path.resolve(root, safeTenant, baseName);
  if (!target.startsWith(root + path.sep)) {
    throw new Error('Neplatná cesta pro uložení souboru (path traversal blocked).');
  }
  return target;
}

export function saveTenantFile({ companyId, fileName, buffer, baseDir }) {
  const ext = path.extname(String(fileName || '')).slice(0, 12).toLowerCase();
  const uniqueName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = resolveSafeStoragePath(baseDir, companyId, uniqueName);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, buffer);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  return { fileName: uniqueName, fullPath, sizeBytes: buffer.length, sha256 };
}
