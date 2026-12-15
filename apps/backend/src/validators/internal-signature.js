import { crc32, inflateSync } from 'node:zlib';
import { HttpError } from '../utils/http-error.js';

export const MAX_PNG_BYTES = 512 * 1024;
const PNG_HEADER = Buffer.from('89504e470d0a1a0a', 'hex');
const PNG_PREFIX = 'data:image/png;base64,';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TYPES = new Set(['handover', 'delivery', 'acceptance', 'damage']);
const FIELDS = new Set(['projectId', 'documentType', 'signatureDataUrl', 'signedAt']);
const invalidPng = () => new HttpError(400, 'Podpis musí být platný obrázek PNG z podpisového pole.');
const tooLarge = () => new HttpError(413, 'Podpis může mít maximálně 512 KiB.');

function decodeCanvasPng(url) {
  if (typeof url !== 'string' || !url.startsWith(PNG_PREFIX)) throw invalidPng();
  const encoded = url.slice(PNG_PREFIX.length);
  if (encoded.length > Math.ceil(MAX_PNG_BYTES / 3) * 4) throw tooLarge();
  if (!encoded.length || encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) throw invalidPng();
  const png = Buffer.from(encoded, 'base64');
  if (png.length > MAX_PNG_BYTES) throw tooLarge();
  if (png.toString('base64') !== encoded || !png.subarray(0, 8).equals(PNG_HEADER)) throw invalidPng();

  let offset = 8, stride = 0, height = 0, ended = false, afterData = false;
  const data = [];
  while (offset + 12 <= png.length) {
    const size = png.readUInt32BE(offset);
    const end = offset + 8 + size;
    if (end + 4 > png.length) throw invalidPng();
    const type = png.toString('latin1', offset + 4, offset + 8);
    if (!/^[A-Za-z]{2}[A-Z][A-Za-z]$/.test(type) || crc32(png.subarray(offset + 4, end)) !== png.readUInt32BE(end)) throw invalidPng();
    const chunk = png.subarray(offset + 8, end);
    if (offset === 8 && type !== 'IHDR') throw invalidPng();
    if (type === 'IHDR') {
      if (offset !== 8 || size !== 13) throw invalidPng();
      const width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      const channels = chunk[9] === 2 ? 3 : chunk[9] === 6 ? 4 : 0;
      if (!width || !height || width > 1600 || height > 600 || !channels || chunk[8] !== 8 || chunk[10] || chunk[11] || chunk[12]) throw invalidPng();
      stride = 1 + width * channels;
    } else if (type === 'IDAT') {
      if (afterData) throw invalidPng();
      data.push(chunk);
    } else if (type === 'IEND') {
      if (size !== 0 || end + 4 !== png.length) throw invalidPng();
      ended = true;
      break;
    } else {
      if (/^[A-Z]/.test(type) || ['acTL', 'fcTL', 'fdAT'].includes(type)) throw invalidPng();
      afterData ||= data.length > 0;
    }
    offset = end + 4;
  }
  if (!ended || !data.length) throw invalidPng();
  const compressed = Buffer.concat(data);
  let pixels;
  try {
    const result = inflateSync(compressed, { maxOutputLength: stride * height, info: true });
    if (result.engine.bytesWritten !== compressed.length) throw invalidPng();
    pixels = result.buffer;
  } catch {
    throw invalidPng();
  }
  if (pixels.length !== stride * height) throw invalidPng();
  for (let row = 0; row < pixels.length; row += stride) if (pixels[row] > 4) throw invalidPng();
  return png;
}

export function validateInternalCapture(body, key, now = Date.now()) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((field) => !FIELDS.has(field))) {
    throw new HttpError(400, 'Neplatné údaje podpisu. Identitu podepisujícího určuje přihlášený účet.');
  }
  if (typeof key !== 'string' || !UUID_V4.test(key)) throw new HttpError(400, 'Chybí platná hlavička Idempotency-Key (UUID v4).');
  if (typeof body.projectId !== 'string' || !UUID.test(body.projectId)) throw new HttpError(400, 'Vyber přidělený projekt.');
  if (!TYPES.has(body.documentType)) throw new HttpError(400, 'Neplatný typ dokladu.');
  const timestamp = typeof body.signedAt === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(body.signedAt)
    ? new Date(body.signedAt) : null;
  const normalized = timestamp && body.signedAt.length === 20 ? body.signedAt.replace('Z', '.000Z') : body.signedAt;
  if (!timestamp || !Number.isFinite(timestamp.getTime()) || timestamp.getTime() < Date.UTC(2000, 0, 1)
    || timestamp.getTime() > now + 300_000 || timestamp.toISOString() !== normalized) {
    throw new HttpError(400, 'Neplatný čas podpisu (UTC).');
  }
  return {
    key: key.toLowerCase(), projectId: body.projectId.toLowerCase(), documentType: body.documentType,
    signedAt: normalized, png: decodeCanvasPng(body.signatureDataUrl)
  };
}
