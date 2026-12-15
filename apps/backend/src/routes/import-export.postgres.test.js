import { randomUUID, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { userInfo } from 'node:os';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Set only for a disposable PostgreSQL instance with a private Unix socket.
// No app environment files or remote DB connection strings are used.
const socket = process.env.INVENTORY_CSV_TEST_PG_SOCKET;
const port = process.env.INVENTORY_CSV_TEST_PG_PORT || '5432';
const schema = `csv_test_${randomUUID().replaceAll('-', '')}`;
vi.mock('../config/env.js', () => ({ env: {
  databaseUrl: `postgresql://${encodeURIComponent(userInfo().username)}@localhost:${port}/postgres?host=${encodeURIComponent(socket)}&options=${encodeURIComponent(`-csearch_path=${schema}`)}`,
  pgPoolMax: 3
} }));
vi.mock('../utils/jwt.js', () => ({ verifyAccessToken: (id) => ({ id }) }));
vi.mock('../utils/logger.js', () => ({ logger: { error: vi.fn() } }));

describe.skipIf(!socket?.startsWith('/'))('inventory CSV routes with PostgreSQL', () => {
  let pool, server, base, company, foreignCompany, user, foreignUser, noInventory, noPermission, legacyExport;
  const sql = async (text, params) => (await pool.query(text, params)).rows;
  const id = async (text, params) => (await sql(text, params))[0].id;
  const inventoryState = () => sql(`SELECT row_to_json(i) AS record FROM "InventoryItem" i ORDER BY id`);
  const importBody = { moduleKey: 'inventory', format: 'CSV', sourceFileName: 'test.csv', isDryRun: true,
    csvText: 'name,quantity,unit\nPotrubí,2,ks\nVadné,-1,ks\n' };
  const exportBody = { moduleKey: 'inventory', format: 'CSV' };
  const request = (path, actor, body) => fetch(`${base}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { ...(actor ? { Authorization: `Bearer ${actor}` } : {}), 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });

  beforeAll(async () => {
    ({ pool } = await import('../config/db.js'));
    await pool.query(`CREATE SCHEMA ${schema}`);
    for (const name of ['001_initial_schema.sql', '002_seed_permissions.sql', '027_import_export_execution.sql', '027_import_export_execution.sql']) {
      await pool.query(await readFile(new URL(`../../../../${name}`, import.meta.url), 'utf8'));
    }
    company = await id('INSERT INTO "Company" (name, "isActive") VALUES ($1, TRUE) RETURNING id', ['Company A']);
    foreignCompany = await id('INSERT INTO "Company" (name, "isActive") VALUES ($1, TRUE) RETURNING id', ['Company B']);
    const actor = (tenant, name, role) => id('INSERT INTO "User" ("companyId", email, password, role) VALUES ($1, $2, $3, $4) RETURNING id',
      [tenant, `${name}@example.invalid`, 'fixture-not-a-login', role]);
    user = await actor(company, 'a', 'VEDOUCI'); // Preview, but not imports.execute.
    foreignUser = await actor(foreignCompany, 'b', 'REDITEL');
    noInventory = await actor(company, 'no-stock', 'ADMINISTRACE');
    noPermission = await actor(company, 'no-execute', 'MONTER');
    await sql(`INSERT INTO "InventoryItem" ("companyId", name, code, quantity, unit, "sellPrice", "supplierId") VALUES
      ($1, $3, 'LOCAL_SKU', 3.5, 'ks', 18, 'OMITTED_SUPPLIER'), ($2, 'FOREIGN_STOCK', NULL, 987, 'ks', NULL, NULL)`, [company, foreignCompany, ' =1+1']);
    legacyExport = await id(`INSERT INTO "ExportJob" ("companyId", "moduleKey", status, format, "startedBy", "outputFileUrl")
      VALUES ($1, 'inventory', 'COMPLETED', 'CSV', $2, 'https://example.invalid/never-follow') RETURNING id`, [company, user]);

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/imports', (await import('./imports.routes.js')).default);
    app.use('/exports', (await import('./exports.routes.js')).default);
    app.use((await import('../middleware/error-handler.js')).errorHandler);
    await new Promise((resolve, reject) => {
      server = app.listen(0, '127.0.0.1', resolve);
      server.once('error', reject);
    });
    base = `http://127.0.0.1:${server.address().port}`;
  });

  afterAll(async () => {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (pool) {
      try { await sql(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); }
      finally { await pool.end(); }
    }
  });

  it('requires authentication and the relevant capabilities for execution and download', async () => {
    expect((await request('/imports/jobs', null, importBody)).status).toBe(401);
    expect((await request('/imports/jobs', noPermission, importBody)).status).toBe(403);
    expect((await request('/exports/jobs', null, exportBody)).status).toBe(401);
    expect((await request('/exports/jobs', noInventory, exportBody)).status).toBe(403);
    expect((await request(`/exports/jobs/${legacyExport}/download`, null)).status).toBe(401);
    expect((await request(`/exports/jobs/${legacyExport}/download`, noInventory)).status).toBe(403);
    expect((await request(`/exports/jobs/${legacyExport}/download`, noPermission)).status).toBe(403);
  });

  it('persists row-level results in tenant-scoped history without any inventory writes', async () => {
    const before = await inventoryState();
    const response = await request('/imports/jobs', user, importBody);
    expect(response.status).toBe(201);
    const job = await response.json();
    expect(job).toMatchObject({ status: 'FAILED', isDryRun: true, companyId: company, totalRows: 2,
      successRows: 1, errorRows: 1, updatedRows: 0, sourceFileUrl: '', rowResults: [
        { rowNumber: 2, status: 'VALID' }, { rowNumber: 3, status: 'ERROR', messages: [expect.stringContaining('quantity')] }
      ] });
    expect(job.completedAt).toBeTruthy();
    expect((await sql('SELECT "rawData", "importedRecordId" FROM "ImportJobRow" WHERE "jobId"=$1', [job.id])))
      .toEqual(Array(2).fill({ rawData: {}, importedRecordId: null }));
    const rowPath = `/imports/jobs/${job.id}/rows`;
    expect(await (await request(rowPath, user)).json()).toEqual(job.rowResults);
    expect((await request(rowPath, foreignUser)).status).toBe(404);
    expect((await request(rowPath, noPermission)).status).toBe(403);
    const valid = await request('/imports/jobs', user, { ...importBody, csvText: 'name,quantity,unit\nPotrubí,2,ks' });
    expect(valid.status).toBe(201);
    expect(await valid.json()).toMatchObject({ status: 'COMPLETED', updatedRows: 0, successRows: 1 });
    expect(await inventoryState()).toEqual(before);
    expect(await sql('SELECT id FROM "InventoryMovement"')).toEqual([]);
  });

  it('rejects unsupported input without fake queued jobs', async () => {
    const before = await sql('SELECT id FROM "ImportJob" UNION ALL SELECT id FROM "ExportJob" ORDER BY id');
    for (const override of [{ sourceFileUrl: 'https://example.invalid/file.csv' }, { isDryRun: false }, { moduleKey: 'projects' },
      { format: 'XLSX' }, { csvText: 'invalid header' }, { profileId: randomUUID() }]) {
      expect((await request('/imports/jobs', user, { ...importBody, ...override })).status).toBe(422);
    }
    for (const override of [{ format: 'PDF' }, { filters: { status: 'ACTIVE' } }, { moduleKey: 'invoices' }, { signed: true }, { companyId: foreignCompany }]) {
      expect((await request('/exports/jobs', user, { ...exportBody, ...override })).status).toBe(422);
    }
    expect(await sql('SELECT id FROM "ImportJob" UNION ALL SELECT id FROM "ExportJob" ORDER BY id')).toEqual(before);
  });

  it('serves a stable CSV snapshot only to authorized users in the same company', async () => {
    const response = await request('/exports/jobs', user, exportBody);
    expect(response.status).toBe(201);
    const job = await response.json();
    expect(job).toMatchObject({ status: 'COMPLETED', fileAvailable: true, recordCount: 1, outputFileName: 'inventory.csv', outputFileUrl: null });
    const download = `/exports/jobs/${job.id}/download`;
    const file = await request(download, user);
    expect(file.status).toBe(200);
    expect(file.headers.get('content-type')).toMatch(/^text\/csv; charset=utf-8$/i);
    expect(file.headers.get('cache-control')).toBe('private, no-store');
    expect(file.headers.get('content-disposition')).toMatch(/^attachment; filename=(?:"inventory\.csv"|inventory\.csv)$/i);
    const csv = await file.text();
    expect(csv).toContain(`"' =1+1","LOCAL_SKU",3.5`);
    expect(csv).not.toMatch(/FOREIGN_STOCK|OMITTED_SUPPLIER/);
    expect(job.outputSizeBytes).toBe(Buffer.byteLength(csv));
    expect(job.outputFileHash).toBe(`sha256:${createHash('sha256').update(csv).digest('hex')}`);
    expect((await request(download, foreignUser)).status).toBe(404);
    expect((await request(`/exports/jobs/${legacyExport}/download`, user)).status).toBe(404);
    expect((await request('/exports/jobs/not-a-uuid/download', user)).status).toBe(404);
    expect(await (await request('/exports/jobs', user)).json()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: job.id, fileAvailable: true }), expect.objectContaining({ id: legacyExport, fileAvailable: false })
    ]));
    await sql('UPDATE "InventoryItem" SET quantity=5 WHERE "companyId"=$1', [company]);
    expect(await (await request(download, user)).text()).toBe(csv);
  });

  it('returns a header-only file for empty inventory and never saves a truncated export', async () => {
    await sql('DELETE FROM "InventoryItem" WHERE "companyId"=$1', [foreignCompany]);
    const empty = await request('/exports/jobs', foreignUser, exportBody);
    expect(empty.status).toBe(201);
    const job = await empty.json();
    expect(job.recordCount).toBe(0);
    expect(await (await request(`/exports/jobs/${job.id}/download`, foreignUser)).text())
      .toBe('name,code,quantity,unit,minQuantity,location,category\r\n');

    await sql(`INSERT INTO "InventoryItem" ("companyId", name, unit)
      SELECT $1, 'Pipe', 'ks' FROM generate_series(1, 1001)`, [foreignCompany]);
    expect((await request('/exports/jobs', foreignUser, exportBody)).status).toBe(422);
    expect(await sql('SELECT id FROM "ExportJob" WHERE "companyId"=$1', [foreignCompany])).toEqual([{ id: job.id }]);
  });
});
