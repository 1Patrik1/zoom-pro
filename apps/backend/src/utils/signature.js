import { HttpError } from './http-error.js';

const PREFIX = 'data:image/png;base64,';
const PNG_HEADER = Buffer.from('89504e470d0a1a0a', 'hex');
const MAX_BYTES = 512 * 1024;

export function normalizeSignature(signatureDataUrl, signerName, fallbackName) {
  if (signatureDataUrl === undefined || signatureDataUrl === null || signatureDataUrl === '') {
    return { signatureDataUrl: null, signerName: null, signedAt: null };
  }
  if (typeof signatureDataUrl !== 'string' || !signatureDataUrl.startsWith(PREFIX)) {
    throw new HttpError(400, 'Podpis musí být PNG obrázek z podpisového pole.');
  }
  const encoded = signatureDataUrl.slice(PREFIX.length);
  if (encoded.length > Math.ceil(MAX_BYTES / 3) * 4) {
    throw new HttpError(413, 'Podpis může mít maximálně 512 KiB.');
  }
  if (!encoded || encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
    throw new HttpError(400, 'Podpisový obrázek není platný.');
  }
  const png = Buffer.from(encoded, 'base64');
  if (png.length > MAX_BYTES) throw new HttpError(413, 'Podpis může mít maximálně 512 KiB.');
  if (png.toString('base64') !== encoded || !png.subarray(0, 8).equals(PNG_HEADER)) {
    throw new HttpError(400, 'Podpisový obrázek není platný PNG.');
  }
  const name = String(signerName || fallbackName || '').trim().slice(0, 120);
  return { signatureDataUrl, signerName: name || null, signedAt: new Date().toISOString() };
}
