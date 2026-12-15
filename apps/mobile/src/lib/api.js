import { store, queue } from './storage.js';
import { canSyncQueuedItem, queueOwnerId, queueOwnershipError, stripQueuedCredentials } from './offline-queue-policy.js';
import { Network } from '@capacitor/network';
import { CAPTURE_PATH, CAPTURE_PROJECTS_PATH, captureAccountHeader, captureScope, ownsCapture, preserveCapture, sendQueuedCapture } from './internal-signature.js';
import { get, set, del } from 'idb-keyval';

async function request(path, { method = 'GET', body, token, apiUrl, idempotencyKey, captureAccount } = {}) {
  const base = apiUrl || (await store.getApiUrl());
  const auth = token || (await store.getToken());
  const signatureRequest = path === CAPTURE_PATH || path === CAPTURE_PROJECTS_PATH;
  const res = await fetch(`${base}${path}`, {
    method,
    ...(signatureRequest ? { redirect: 'error', signal: AbortSignal.timeout(15_000) } : {}),
    headers: {
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      ...(captureAccount ? { 'X-Capture-Account': captureAccount } : {}),
      ...(auth ? { Authorization: `Bearer ${auth}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    const error = new Error(data?.error || data?.message || data?.msg || `HTTP ${res.status}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

async function online() {
  try { const s = await Network.getStatus(); return s.connected; } catch { return navigator.onLine; }
}

async function captureSession() {
  const [user, token, apiUrl] = await Promise.all([store.getUser(), store.getToken(), store.getApiUrl()]);
  return { user, token, apiUrl, scope: captureScope(user, apiUrl) };
}

async function captureProjects(user, token) {
  const session = await captureSession();
  if (!session.scope || session.token !== token || session.user.id !== user?.id || session.user.companyId !== user?.companyId) {
    throw new Error('Přihlášený účet se změnil.');
  }
  const cacheKey = `signature-projects:${session.scope}`;
  try {
    const projects = await request(CAPTURE_PROJECTS_PATH, { token, apiUrl: session.apiUrl, captureAccount: captureAccountHeader(user) });
    if (!Array.isArray(projects)) throw new Error('Server nevrátil seznam projektů.');
    await set(cacheKey, projects).catch(() => {});
    return projects;
  } catch (error) {
    if (error.status && error.status < 500) {
      await del(cacheKey).catch(() => {});
      throw error;
    }
    const projects = await get(cacheKey).catch(() => null);
    if (projects) return projects;
    throw error;
  }
}

async function captureSignature(body, user, token) {
  const session = await captureSession();
  if (!token || session.token !== token || session.user?.id !== user?.id || session.user?.companyId !== user?.companyId) {
    throw new Error('Přihlášený účet se změnil.');
  }
  return preserveCapture(body, session, { queue, online, request, readSession: captureSession });
}

async function visibleQueue() {
  const [items, session] = await Promise.all([queue.list(), captureSession()]);
  return items.filter(({ val }) => val.path !== CAPTURE_PATH || ownsCapture(val, session));
}

/**
 * Zavolá endpoint. Když je offline, zařadí do fronty a vrátí { queued: true }.
 * Fronta se synchronizuje ze SyncScreen.
 */
async function requestOrQueue(path, opts = {}) {
  if (await online()) {
    return request(path, opts);
  }
  const ownerUserId = queueOwnerId(await store.getUser());
  if (!ownerUserId) {
    throw new Error('Nelze zařadit offline požadavek bez přihlášeného uživatele.');
  }
  const storedToken = await store.getToken();
  if (opts.token && opts.token !== storedToken) {
    throw new Error('Nelze bezpečně zařadit požadavek s jiným přihlašovacím tokenem.');
  }
  await queue.push({ path, opts: stripQueuedCredentials(opts), ownerUserId });
  return { queued: true };
}

async function syncQueue(onProgress) {
  const items = await visibleQueue();
  const currentUserId = queueOwnerId(await store.getUser());
  let ok = 0, fail = 0;
  for (const { key, val } of items) {
    if (val.path === CAPTURE_PATH) {
      try {
        await sendQueuedCapture(val, await captureSession(), { request, queue });
        ok += 1;
      } catch (error) {
        await queue.update(key, { attempts: (val.attempts || 0) + 1, lastError: error.message });
        fail += 1;
      }
      onProgress?.({ ok, fail, total: items.length });
      continue;
    }
    if (!canSyncQueuedItem(val, currentUserId)) {
      if (!val.blocked) {
        await queue.update(key, {
          blocked: true,
          attempts: (val.attempts || 0) + 1,
          lastError: queueOwnershipError(val, currentUserId)
        });
      }
      fail += 1;
      onProgress && onProgress({ ok, fail, total: items.length });
      continue;
    }
    try {
      await request(val.path, stripQueuedCredentials(val.opts));
      await queue.remove(key);
      ok += 1;
    } catch (e) {
      await queue.update(key, { attempts: (val.attempts || 0) + 1, lastError: e.message });
      fail += 1;
    }
    onProgress && onProgress({ ok, fail, total: items.length });
  }
  return { ok, fail };
}

export const api = { request, requestOrQueue, online, syncQueue, visibleQueue, captureProjects, captureSignature };
