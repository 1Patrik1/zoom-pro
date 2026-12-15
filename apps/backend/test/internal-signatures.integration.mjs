// pg_virtualenv sh -c 'createdb zoom_signature_test && node --test apps/backend/test/internal-signatures.integration.mjs'
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';

// Never use an existing application database URL or JWT configuration.
if (!process.env.PG_VIRTUALENV && !process.env.PG_CLUSTER_CONF_ROOT) throw new Error('Run only under pg_virtualenv.');
const database = new URL('postgresql://localhost/zoom_signature_test');
database.hostname = '127.0.0.1';
database.port = process.env.PGPORT;
database.username = process.env.PGUSER;
database.password = process.env.PGPASSWORD;
process.env.DATABASE_URL = database.href;
process.env.JWT_SECRET = randomUUID();
process.env.NODE_ENV = 'test';
const { pool } = await import('../src/config/db.js');
const { signAccessToken } = await import('../src/utils/jwt.js');
const { createApp } = await import('../src/app.js');

const endpoint = '/api/signatures/internal';
const company = randomUUID(), otherCompany = randomUUID(), inactiveCompany = randomUUID();
const project = randomUUID(), unassigned = randomUUID(), foreign = randomUUID(), inactiveProject = randomUUID();
const installer = randomUUID(), lead = randomUUID(), director = randomUUID(), office = randomUUID();
const platform = randomUUID(), unapproved = randomUUID(), inactiveUser = randomUUID(), otherInstaller = randomUUID();
let server, base;

function chunk(name, bytes) {
  const result = Buffer.alloc(bytes.length + 12);
  result.writeUInt32BE(bytes.length);
  result.write(name, 4);
  bytes.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
  return result;
}
function png({ width = 800, height = 300, raw, compressed, channels = 4 } = {}) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8; header[9] = channels === 4 ? 6 : 2;
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
    chunk('IDAT', compressed || deflateSync(raw || Buffer.alloc((width * channels + 1) * height))), chunk('IEND', Buffer.alloc(0))]);
}
const url = (image) => `data:image/png;base64,${image.toString('base64')}`;
const payload = (patch) => ({ projectId: project, documentType: 'handover', signatureDataUrl: url(png()), signedAt: '2025-01-02T03:04:05.000Z', ...patch });

async function call(path, user, { body, key, account } = {}) {
  return fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { ...(user && { Authorization: `Bearer ${signAccessToken({ id: user })}` }),
      ...(key !== undefined && { 'Idempotency-Key': key }), ...(account && { 'X-Capture-Account': account }),
      'Content-Type': 'application/json', 'User-Agent': 'Signature integration test' },
    body: body ? JSON.stringify(body) : undefined
  });
}
const capture = (user, body = payload(), key = randomUUID()) => call(endpoint + '/captures', user, { body, key });

before(async () => {
  for (const file of ['001_initial_schema.sql', '002_seed_permissions.sql', '026_internal_signature_capture.sql', '026_internal_signature_capture.sql']) {
    await pool.query(await readFile(new URL(`../../../${file}`, import.meta.url), 'utf8'));
  }
  for (const [id, active] of [[company, true], [otherCompany, true], [inactiveCompany, false]]) {
    await pool.query('INSERT INTO "Company" (id, name, "isActive") VALUES ($1,$2,$3)', [id, 'Signature test', active]);
  }
  for (const [id, c, role, approved] of [[installer, company, 'MONTER', true], [lead, company, 'VEDOUCI', true],
    [director, company, 'REDITEL', true], [office, company, 'ADMINISTRACE', true], [platform, company, 'SUPERADMIN', true],
    [unapproved, company, 'MONTER', false], [inactiveUser, inactiveCompany, 'MONTER', true], [otherInstaller, otherCompany, 'MONTER', true]]) {
    await pool.query(`INSERT INTO "User" (id, "companyId", role, "isApproved", email, password, "firstName", "lastName")
      VALUES ($1,$2,$3,$4,$5,'fixture','Alex','Signer')`, [id, c, role, approved, `${id}@example.test`]);
  }
  for (const [id, c] of [[project, company], [unassigned, company], [foreign, otherCompany], [inactiveProject, inactiveCompany]]) {
    await pool.query('INSERT INTO "Project" (id, "companyId", name) VALUES ($1,$2,$3)', [id, c, 'Assigned site']);
  }
  for (const [p, u, c] of [[project, installer, company], [project, lead, company], [project, director, company],
    [project, office, company], [project, platform, company], [project, unapproved, company],
    [foreign, installer, company], [foreign, otherInstaller, otherCompany], [inactiveProject, inactiveUser, inactiveCompany]]) {
    await pool.query('INSERT INTO "ProjectAssignment" ("projectId", "userId", "companyId") VALUES ($1,$2,$3)', [p, u, c]);
  }
  server = createApp().listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await pool.end();
});

test('only assigned same-company projects appear; auth and inappropriate default roles are denied', async () => {
  const response = await call(endpoint + '/projects', installer, { account: `${installer}:${company}` });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), [{ id: project, name: 'Assigned site' }]);
  assert.equal((await call(endpoint + '/projects')).status, 401);
  assert.equal((await call(endpoint + '/projects', installer, { account: `${lead}:${company}` })).status, 403);
  assert.equal((await call(endpoint + '/captures', installer, { body: payload(), key: randomUUID(), account: `${installer}:${otherCompany}` })).status, 403);
  for (const user of [office, platform, unapproved, inactiveUser]) assert.equal((await capture(user)).status, 403);
  assert.equal((await capture(director, payload({ projectId: unassigned }))).status, 403);
  assert.equal((await capture(installer, payload({ projectId: foreign }))).status, 403);
  assert.equal((await capture(installer, payload({ projectId: inactiveProject }))).status, 403);
  assert.equal((await call('/api/signatures/requests', installer)).status, 403);
  assert.equal((await call('/api/signatures', installer, { body: payload() })).status, 404);
});

test('default field roles and director can capture; explicit override can grant or revoke access', async () => {
  for (const [user, type] of [[lead, 'delivery'], [director, 'damage']]) {
    assert.equal((await capture(user, payload({ documentType: type }))).status, 201);
  }
  await pool.query(`INSERT INTO "UserPermissionOverride" ("userId", "permissionId", granted)
    SELECT $1, id, true FROM "Permission" WHERE key = 'signatures.capture_own'`, [office]);
  assert.equal((await capture(office, payload({ documentType: 'acceptance', signatureDataUrl: url(png({ channels: 3 })) }))).status, 201);
  await pool.query('UPDATE "UserPermissionOverride" SET granted = false WHERE "userId" = $1', [office]);
  assert.equal((await capture(office)).status, 403);
});

test('invalid identity overrides, request fields, timestamps, keys, and PNGs are rejected', async () => {
  const corrupted = png(); corrupted[29] ^= 1;
  const prefixOnly = Buffer.from('89504e470d0a1a0a', 'hex');
  for (const patch of [{ signerId: otherInstaller }, { signerName: 'Other person' }, { companyId: otherCompany }, { providerId: randomUUID() },
    { projectId: null }, { projectId: 'abc' }, { documentType: 'invoice' }, { signedAt: 123 }, { signedAt: Array(20).fill(0) }, { signedAt: '2025-02-30T00:00:00Z' },
    { signedAt: '2999-01-01T00:00:00Z' }, { signatureDataUrl: 'data:image/jpeg;base64,AAAA' },
    { signatureDataUrl: 'data:image/png;base64,AB==' }, { signatureDataUrl: url(prefixOnly) },
    { signatureDataUrl: url(corrupted) }, { signatureDataUrl: url(Buffer.concat([png(), Buffer.of(0)])) },
    { signatureDataUrl: url(png({ width: 1601, compressed: Buffer.of(0) })) },
    { signatureDataUrl: url(png({ compressed: Buffer.of(0) })) },
    { signatureDataUrl: url(png({ width: 1, height: 1, raw: Buffer.of(5, 1, 2, 3, 4) })) },
    { signatureDataUrl: url(png({ width: 1, height: 1, raw: Buffer.alloc(6) })) }]) {
    assert.equal((await capture(installer, payload(patch))).status, 400, JSON.stringify(Object.keys(patch)));
  }
  assert.equal((await call(endpoint + '/captures', installer, { body: payload() })).status, 400);
  assert.equal((await capture(installer, payload(), 'not-a-key')).status, 400);
  assert.equal((await capture(installer, payload({ signatureDataUrl: url(Buffer.alloc(512 * 1024 + 1)) }))).status, 413);
  assert.equal((await capture(installer, payload({ signatureDataUrl: url(Buffer.alloc(512 * 1024 + 100)) }))).status, 413);
});

test('concurrent retry inserts a single capture/audit, returns the original receipt and detects key conflicts', async () => {
  const key = randomUUID(), body = payload();
  const results = await Promise.all([capture(installer, body, key), capture(installer, body, key)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 201]);
  const [a, b] = await Promise.all(results.map((r) => r.json()));
  assert.equal(a.id, b.id);
  assert.equal(a.kind, 'MOBILE_INTERNAL');
  assert.equal(a.signerId, installer);
  assert.equal(a.signerName, 'Alex Signer');
  assert.equal(a.signedAt, body.signedAt);
  assert.notEqual(a.signedAt, a.capturedAt);
  assert.equal(a.capturedAt, b.capturedAt);
  assert.equal('signaturePng' in a, false);
  assert.equal('payloadHash' in a, false);
  assert.equal((await capture(installer, payload({ documentType: 'damage' }), key)).status, 409);
  assert.equal((await capture(lead, body, key)).status, 201);
  assert.equal((await capture(otherInstaller, payload({ projectId: foreign }), key)).status, 201);
  const { rows: [evidence] } = await pool.query(`SELECT s."signaturePng", s."signerRole", a."newValue", a."userAgent", a."operationHash",
    s."payloadHash", a."companyId", a."userId", a."createdAt", s."capturedAt"
    FROM "InternalSignatureCapture" s JOIN "AuditLog" a ON a."entityId" = s.id WHERE s.id = $1`, [a.id]);
  assert.equal((await pool.query('SELECT 1 FROM "AuditLog" WHERE "entityId" = $1', [a.id])).rowCount, 1);
  assert.deepEqual(evidence.signaturePng, png());
  assert.equal(evidence.signerRole, 'MONTER');
  assert.equal(evidence.companyId, company);
  assert.equal(evidence.userId, installer);
  assert.equal(evidence.userAgent, 'Signature integration test');
  assert.equal(evidence.operationHash, evidence.payloadHash);
  assert.equal(evidence.newValue.source, 'MOBILE_INTERNAL');
  assert.match(evidence.newValue.imageHash, /^[a-f0-9]{64}$/);
  assert.equal(evidence.createdAt.getTime(), evidence.capturedAt.getTime());
  assert.equal((await pool.query('SELECT 1 FROM "SignatureRequest"')).rowCount, 0);
});

test('audit failure rolls back capture and the same key succeeds after recovery', async () => {
  const key = randomUUID();
  await pool.query(`ALTER TABLE "AuditLog" ADD CONSTRAINT test_reject_signature_audit
    CHECK (action <> 'INTERNAL_SIGNATURE_CAPTURED') NOT VALID`);
  try {
    assert.equal((await capture(installer, payload(), key)).status, 500);
    assert.equal((await pool.query('SELECT 1 FROM "InternalSignatureCapture" WHERE "idempotencyKey" = $1', [key])).rowCount, 0);
  } finally {
    await pool.query('ALTER TABLE "AuditLog" DROP CONSTRAINT test_reject_signature_audit');
  }
  assert.equal((await capture(installer, payload(), key)).status, 201);
});

test('removing an assignment prevents subsequent captures and replay', async () => {
  const body = payload(), key = randomUUID();
  assert.equal((await capture(lead, body, key)).status, 201);
  await pool.query('DELETE FROM "ProjectAssignment" WHERE "projectId" = $1 AND "userId" = $2', [project, lead]);
  assert.equal((await capture(lead, body, key)).status, 403);
  assert.equal((await capture(lead, body)).status, 403);
});
