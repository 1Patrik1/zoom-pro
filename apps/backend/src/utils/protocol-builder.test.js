import { describe, it, expect } from 'vitest';
import { evaluateEn12237LeakTest, computeProtocolHash, renderProtocolHtml } from './protocol-builder.js';

describe('protocol-builder (Sprint 4C)', () => {
  it('evaluates EN 12237 leak test as PASS when below limit', () => {
    const res = evaluateEn12237LeakTest({ areaM2: 100, pressurePa: 400, leakageLs: 0.01, targetClass: 'C' });
    expect(res.ok).toBe(true);
    expect(res.result).toBe('PASS');
  });

  it('evaluates EN 12237 leak test as FAIL when above limit', () => {
    const res = evaluateEn12237LeakTest({ areaM2: 50, pressurePa: 400, leakageLs: 0.5, targetClass: 'D' });
    expect(res.ok).toBe(true);
    expect(res.result).toBe('FAIL');
  });

  it('generates deterministic 64-char SHA-256 hash', () => {
    const h1 = computeProtocolHash({ protocolNumber: 'PR-1', companyId: 'c1', result: 'PASS' });
    const h2 = computeProtocolHash({ protocolNumber: 'PR-1', companyId: 'c1', result: 'PASS' });
    expect(h1).toHaveLength(64);
    expect(h1).toBe(h2);
  });

  it('renders HTML protocol safely with SHA-256 hash', () => {
    const html = renderProtocolHtml({ protocolNumber: 'PR-2026-1', title: 'Test <XSS>', result: 'PASS', sha256Hash: 'abc123' });
    expect(html).toContain('Test &lt;XSS&gt;');
    expect(html).toContain('abc123');
    expect(html).toContain('PASS');
  });
});
