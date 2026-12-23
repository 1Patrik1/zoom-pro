import { describe, expect, it } from 'vitest';
import { normalizeSignature } from './signature.js';

const EMPTY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jT5sAAAAASUVORK5CYII=';

describe('normalizeSignature', () => {
  it('returns no signature fields when no drawing is submitted', () => {
    expect(normalizeSignature(undefined, 'Name', 'Fallback')).toEqual({ signatureDataUrl: null, signerName: null, signedAt: null });
  });

  it('accepts a PNG signature and sets the signer name and timestamp', () => {
    const result = normalizeSignature(EMPTY_PNG, ' Signer ', 'Fallback');
    expect(result.signatureDataUrl).toBe(EMPTY_PNG);
    expect(result.signerName).toBe('Signer');
    expect(Number.isNaN(Date.parse(result.signedAt))).toBe(false);
  });

  it('rejects non-PNG signature formats', () => {
    expect(() => normalizeSignature('data:image/jpeg;base64,abcd', 'Signer')).toThrow('PNG');
  });

  it('rejects malformed PNG payloads', () => {
    expect(() => normalizeSignature('data:image/png;base64,YWJj', 'Signer')).toThrow('PNG');
  });
});
