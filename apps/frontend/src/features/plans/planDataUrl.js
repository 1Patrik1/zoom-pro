/**
 * Bezpečné dekódování data: URL (base64 / urlencoded) na bajty, text nebo Blob
 * bez problematického fetch(dataUrl) přes CSP / velké PDF soubory.
 */
export function parseDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(5, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const parts = header.split(';');
  const mime = parts[0] || 'application/octet-stream';
  const isBase64 = parts.includes('base64');
  return { mime, isBase64, payload };
}

export function dataUrlToUint8Array(dataUrl) {
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) return null;
  if (parsed.isBase64) {
    const clean = parsed.payload.replace(/\s+/g, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  const decoded = decodeURIComponent(parsed.payload);
  return new TextEncoder().encode(decoded);
}

export async function fileUrlToUint8Array(fileUrl) {
  if (!fileUrl) throw new Error('Výkres neobsahuje data souboru.');
  const direct = dataUrlToUint8Array(fileUrl);
  if (direct) return direct;
  const res = await fetch(fileUrl);
  if (!res.ok) throw new Error('Soubor výkresu se nepodařilo načíst.');
  return new Uint8Array(await res.arrayBuffer());
}

export async function fileUrlToText(fileUrl) {
  const bytes = await fileUrlToUint8Array(fileUrl);
  return new TextDecoder('utf-8').decode(bytes);
}

export function fileUrlToBlob(fileUrl, fallbackMime = 'application/octet-stream') {
  const parsed = parseDataUrl(fileUrl);
  if (!parsed) return null;
  const bytes = dataUrlToUint8Array(fileUrl);
  if (!bytes) return null;
  return new Blob([bytes], { type: parsed.mime || fallbackMime });
}
