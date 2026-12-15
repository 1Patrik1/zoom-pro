import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { userInfo } from 'node:os';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Opt-in against a disposable local cluster; never load app env or a remote DB URL.
const socket = process.env.PO_TEST_PG_SOCKET;
const schema = `po_test_${randomUUID().replaceAll('-', '')}`;
vi.mock('../config/env.js', () => ({
  env: {
    databaseUrl: `postgresql://${encodeURIComponent(userInfo().username)}@localhost/postgres?host=${encodeURIComponent(socket)}&options=${encodeURIComponent(`-csearch_path=${schema}`)}`,
    pgPoolMax: 5,
  },
}));

describe.skipIf(!socket?.startsWith('/'))('purchase-order receipts on PostgreSQL', () => {
  let pool, svc, company, other, actor, supplier, catalog, foreignCatalog, closed, open;
  const rows = async (sql, params) => (await pool.query(sql, params)).rows;
  const insertId = async (sql, params) => (await rows(sql, params))[0].id;
  const migration = (name) => readFile(new URL(`../../../../${name}`, import.meta.url), 'utf8');
  const progress = (po) => rows('SELECT "receivedQty" FROM "PurchaseOrderLine" WHERE "poId"=$1 ORDER BY "receivedQty"', [po]);
  const receive = (po, lines) => svc.receivePO(company, { id: actor }, po, lines);
  const line = (lineId, qty) => ({ lineId, qty });
  const stock = (tenant = company) => rows('SELECT code, quantity FROM "InventoryItem" WHERE "companyId"=$1 ORDER BY code', [tenant]);
  const receipts = (po) => rows('SELECT lines FROM "GoodsReceipt" WHERE "poId"=$1 ORDER BY "receivedAt"', [po]);

  async function order(items, status = 'APPROVED', tenant = company) {
    const id = await insertId('INSERT INTO "PurchaseOrder" ("companyId", "supplierId", status) VALUES ($1,$2,$3) RETURNING id', [tenant, supplier, status]);
    const lines = [];
    for (const [item, qty] of items) {
      lines.push(await insertId('INSERT INTO "PurchaseOrderLine" ("poId", "catalogItemId", qty) VALUES ($1,$2,$3) RETURNING id', [id, item, qty]));
    }
    return { id, lines };
  }

  beforeAll(async () => {
    ({ pool } = await import('../config/db.js'));
    ({ distributionService: svc } = await import('./distribution.service.js'));
    await pool.query(`CREATE SCHEMA ${schema}`);
    await pool.query(await migration('001_initial_schema.sql'));
    await pool.query(await migration('013_distribution_platform.sql'));
    company = await insertId('INSERT INTO "Company" (name) VALUES ($1) RETURNING id', ['Tenant A']);
    other = await insertId('INSERT INTO "Company" (name) VALUES ($1) RETURNING id', ['Tenant B']);
    actor = await insertId('INSERT INTO "User" (email, password, "companyId") VALUES ($1,$2,$3) RETURNING id', ['po-test@example.invalid', 'not-a-login', company]);
    supplier = await insertId('INSERT INTO "Supplier" (name, "companyId") VALUES ($1,$2) RETURNING id', ['Supplier', company]);
    const item = (sku, tenant) => insertId('INSERT INTO "CatalogItem" (sku, name, category, "companyId") VALUES ($1,$1,$2,$3) RETURNING id', [sku, 'material', tenant]);
    catalog = await Promise.all(['A', 'B', 'C', 'D', 'E'].map((sku) => item(sku, company)));
    foreignCatalog = await item('A', other);
    closed = await order([[catalog[0], 0.3]], 'RECEIVED');
    open = await order([[catalog[0], 5]]);
    await pool.query('ALTER TABLE "PurchaseOrderLine" ADD COLUMN "receivedQty" DOUBLE PRECISION NOT NULL DEFAULT 0');
    const sql = await migration('025_purchase_order_partial_receipts.sql');
    await pool.query(sql);
    await pool.query(sql);
  });

  afterAll(async () => {
    if (pool) {
      try { await pool.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); }
      finally { await pool.end(); }
    }
  });

  it('migrates historical full receipts without adding stock and supports the proposed existing float column', async () => {
    expect(await progress(closed.id)).toEqual([{ receivedQty: '0.3' }]);
    expect(await progress(open.id)).toEqual([{ receivedQty: '0' }]);
    expect(await stock()).toEqual([]);
    await expect(pool.query('UPDATE "PurchaseOrderLine" SET "receivedQty"=6 WHERE id=$1', [open.lines[0]])).rejects.toMatchObject({ code: '23514' });
  });

  it('receives an exact fractional remainder and does not auto-receive an omitted line', async () => {
    const po = await order([[catalog[0], 0.3], [catalog[1], 2]]);
    await pool.query('INSERT INTO "InventoryItem" ("companyId", name, code, unit, quantity) VALUES ($1,$2,$2,$3,99)', [other, 'A', 'ks']);
    expect(await receive(po.id, [line(po.lines[0], '.1')])).toMatchObject({ status: 'PARTIALLY_RECEIVED', received: 1 });
    const result = await svc.getPO(company, po.id);
    expect(result.lines).toMatchObject([{ remainingQty: '0.2', receivedQty: '0.1' }, { remainingQty: '2', receivedQty: '0' }]);
    expect(await stock()).toEqual([{ code: 'A', quantity: 0.1 }]);
    await expect(svc.approvePO(company, { id: actor }, po.id)).rejects.toMatchObject({ status: 409 });
    expect(await receive(po.id, [line(po.lines[0], 0.2)])).toMatchObject({ status: 'PARTIALLY_RECEIVED' });
    expect(await receive(po.id)).toMatchObject({ status: 'RECEIVED', received: 1 });
    expect(await stock()).toEqual([{ code: 'A', quantity: 0.3 }, { code: 'B', quantity: 2 }]);
    expect(await stock(other)).toEqual([{ code: 'A', quantity: 99 }]);
    expect(await receipts(po.id)).toHaveLength(3);
    expect((await receipts(po.id))[0].lines.lines).toEqual([{ lineId: po.lines[0], catalogItemId: catalog[0], qty: 0.1, receivedQty: '0.1', remainingQty: '0.2' }]);
    const moves = await rows('SELECT quantity, "quantityBefore", "quantityAfter" FROM "InventoryMovement" WHERE "documentRef"=$1 ORDER BY "createdAt"', [po.id]);
    expect(moves).toEqual([{ quantity: 0.1, quantityBefore: 0, quantityAfter: 0.1 }, { quantity: 0.2, quantityBefore: 0.1, quantityAfter: 0.3 }, { quantity: 2, quantityBefore: 0, quantityAfter: 2 }]);
    await expect(receive(po.id)).rejects.toMatchObject({ status: 400 });
  });

  it('rejects empty, malformed, duplicate, ambiguous and foreign lines and blocks invalid order states', async () => {
    const po = await order([[catalog[2], 3], [catalog[2], 2]]);
    const foreign = await order([[foreignCatalog, 1]], 'APPROVED', other);
    const inconsistent = await order([[foreignCatalog, 1]]);
    const draft = await order([[catalog[2], 1]], 'DRAFT');
    for (const payload of [[], null, {}, [null], [line(po.lines[0], 0)], [line(po.lines[0], -1)], [line(po.lines[0], true)],
      [line(po.lines[0], 'Infinity')], [line(po.lines[0], '0x1')], [line(po.lines[0], 1), line(po.lines[0], 1)],
      [{ catalogItemId: catalog[2], qty: 1 }], [line(foreign.lines[0], 1)]]) {
      await expect(receive(po.id, payload)).rejects.toMatchObject({ status: 400 });
    }
    await expect(receive(foreign.id)).rejects.toMatchObject({ status: 404 });
    await expect(receive(inconsistent.id)).rejects.toMatchObject({ status: 400 });
    await expect(receive(draft.id)).rejects.toMatchObject({ status: 400 });
    expect(await progress(po.id)).toEqual([{ receivedQty: '0' }, { receivedQty: '0' }]);
    expect(await receipts(po.id)).toEqual([]);
    expect(await receive(po.id, [line(po.lines[1], 1)])).toMatchObject({ status: 'PARTIALLY_RECEIVED' });
  });

  it('rolls back previous valid lines on overreceipt or database write failure', async () => {
    const po = await order([[catalog[3], 1], [catalog[4], 1]]);
    await expect(receive(po.id, [line(po.lines[0], 1), line(po.lines[1], 2)])).rejects.toMatchObject({ status: 409 });
    await expect(svc.receivePO(company, { id: randomUUID() }, po.id, [line(po.lines[0], 1)])).rejects.toMatchObject({ code: '23503' });
    expect(await progress(po.id)).toEqual([{ receivedQty: '0' }, { receivedQty: '0' }]);
    expect(await receipts(po.id)).toEqual([]);
    expect((await stock()).filter(({ code }) => ['D', 'E'].includes(code))).toEqual([]);
    expect(await rows('SELECT id FROM "InventoryMovement" WHERE "documentRef"=$1', [po.id])).toEqual([]);
    expect((await svc.getPO(company, po.id)).po.status).toBe('APPROVED');
  });

  it('serializes competing receipts on the same PO and inventory creation across POs', async () => {
    const po = await order([[catalog[3], 5]]);
    const results = await Promise.allSettled([receive(po.id, [line(po.lines[0], 3)]), receive(po.id, [line(po.lines[0], 3)])]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(results.find((r) => r.status === 'rejected').reason).toMatchObject({ status: 409 });
    expect(await progress(po.id)).toEqual([{ receivedQty: '3' }]);
    expect(await receipts(po.id)).toHaveLength(1);
    const first = await order([[catalog[4], 2]]);
    const second = await order([[catalog[4], 3]]);
    await Promise.all([receive(first.id, [{ catalogItemId: catalog[4], qty: 2 }]), receive(second.id)]);
    expect((await stock()).filter(({ code }) => ['D', 'E'].includes(code))).toEqual([{ code: 'D', quantity: 3 }, { code: 'E', quantity: 5 }]);
  });
});
