import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAPTURE_PATH, captureScope, preserveCapture, sendQueuedCapture } from './internal-signature.js';

const body = { projectId: 'a', documentType: 'handover', signatureDataUrl: 'fixture', signedAt: '2025-01-01T00:00:00.000Z' };
const session = ({ id = 'signer', companyId = 'company', apiUrl = 'https://example.test', token = 'session-token' } = {}) => {
  const user = { id, companyId };
  return { user, apiUrl, token, scope: captureScope(user, apiUrl) };
};
const receipt = { kind: 'MOBILE_INTERNAL', id: 'receipt' };

function setup({ online = true, request = async () => receipt, current = session() } = {}) {
  const items = new Map(), calls = [];
  const queue = {
    async push(item) { items.set('q:1', structuredClone({ ...item, id: 'q:1' })); return 'q:1'; },
    async remove(id) { items.delete(id); },
    async update(id, patch) { Object.assign(items.get(id), patch); }
  };
  const deps = { queue, online: async () => online, readSession: async () => current,
    async request(path, opts) { calls.push({ path, opts }); return request(path, opts); } };
  return { deps, items, calls };
}

test('online submission is persisted before fetch and cleared only after acknowledgment', async () => {
  const { deps, items, calls } = setup({ request: async () => {
    assert.equal(items.size, 1);
    assert.equal(items.get('q:1').opts.token, undefined);
    return receipt;
  } });
  assert.deepEqual(await preserveCapture(body, session(), deps), { receipt });
  assert.equal(calls[0].path, CAPTURE_PATH);
  assert.match(calls[0].opts.idempotencyKey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(items.size, 0);
});

test('offline submission can be restored using the exact payload and key with a fresh token', async () => {
  const { deps, items, calls } = setup({ online: false });
  assert.deepEqual(await preserveCapture(body, session(), deps), { queued: true });
  assert.equal(calls.length, 0);
  const item = structuredClone(items.get('q:1'));
  await sendQueuedCapture(item, session({ token: 'fresh-token' }), deps);
  assert.deepEqual(calls[0].opts.body, body);
  assert.equal(calls[0].opts.idempotencyKey, item.opts.idempotencyKey);
  assert.equal(calls[0].opts.token, 'fresh-token');
  assert.equal(calls[0].opts.captureAccount, 'signer:company');
});

test('lost response, server rejection and invalid success leave the same queued record for retry', async () => {
  for (const request of [async () => { throw new TypeError('connection lost'); },
    async () => { throw Object.assign(new Error('Forbidden'), { status: 403 }); }, async () => ({ ok: true }),
    async () => ({ kind: 'MOBILE_INTERNAL' })]) {
    const { deps, items, calls } = setup({ request });
    const result = await preserveCapture(body, session(), deps);
    assert.equal(result.queued, true);
    assert.equal(items.get('q:1').attempts, 1);
    const sameKey = items.get('q:1').opts.idempotencyKey;
    assert.equal(calls[0].opts.idempotencyKey, sameKey);
    deps.request = async (_, opts) => {
      assert.equal(opts.idempotencyKey, sameKey);
      assert.deepEqual(opts.body, body);
      return { ...receipt, replayed: true };
    };
    await sendQueuedCapture(items.get('q:1'), session(), deps);
    assert.equal(items.size, 0);
  }
});

test('account, company, server and missing-session mismatches do not send the signature', async () => {
  const { deps, items, calls } = setup({ current: session({ id: 'other' }) });
  assert.equal((await preserveCapture(body, session(), deps)).queued, true);
  for (const current of [session({ id: 'other' }), session({ companyId: 'other' }),
    session({ apiUrl: 'https://other.example.test' }), session({ token: null }), null]) {
    await assert.rejects(sendQueuedCapture(items.get('q:1'), current, deps));
  }
  assert.equal(calls.length, 0);
  assert.equal(items.size, 1);
});

test('missing scope or failed local storage never attempts to upload', async () => {
  const { deps, calls } = setup();
  await assert.rejects(preserveCapture(body, session({ companyId: null }), deps));
  await assert.rejects(preserveCapture(body, session({ token: null }), deps));
  deps.queue.push = async () => { throw new Error('storage full'); };
  await assert.rejects(preserveCapture(body, session(), deps), /storage full/);
  assert.equal(calls.length, 0);
});
