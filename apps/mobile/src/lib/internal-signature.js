export const CAPTURE_PATH = '/api/signatures/internal/captures';
export const CAPTURE_PROJECTS_PATH = '/api/signatures/internal/projects';

export function captureScope(user, apiUrl) {
  return user?.id && user?.companyId && apiUrl ? JSON.stringify([user.id, user.companyId, apiUrl]) : null;
}

export function ownsCapture(item, session) {
  return !!session?.scope && item.captureScope === session.scope && item.ownerUserId === session.user.id;
}

export function captureAccountHeader(user) {
  return `${user.id}:${user.companyId}`;
}

export async function sendQueuedCapture(item, session, { request, queue }) {
  if (!session?.token || !ownsCapture(item, session)) throw new Error('Podpis patří jinému účtu, firmě nebo serveru.');
  const receipt = await request(CAPTURE_PATH, { ...item.opts, token: session.token, apiUrl: session.apiUrl,
    captureAccount: captureAccountHeader(session.user) });
  if (receipt?.kind !== 'MOBILE_INTERNAL' || !receipt.id) throw new Error('Server nepotvrdil uložení podpisu.');
  await queue.remove(item.id);
  return receipt;
}

export async function preserveCapture(body, session, { queue, online, request, readSession, makeKey = () => globalThis.crypto.randomUUID() }) {
  if (!session?.scope || !session.token) throw new Error('Pro uložení podpisu se přihlas.');
  const item = {
    path: CAPTURE_PATH, ownerUserId: session.user.id, captureScope: session.scope,
    opts: { method: 'POST', idempotencyKey: makeKey(), body }
  };
  // Save before the first network attempt: a timeout or process restart must reuse this key and payload.
  item.id = await queue.push(item);
  try {
    if (!await online()) return { queued: true };
    return { receipt: await sendQueuedCapture(item, await readSession(), { request, queue }) };
  } catch (error) {
    // Even permanent HTTP errors leave the record visible for inspection or manual removal in Sync.
    await queue.update(item.id, { attempts: 1, lastError: error.message }).catch(() => {});
    return { queued: true, error: error.message };
  }
}
