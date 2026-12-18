import { describe, it, expect, beforeEach } from 'vitest';
import { checkAndConsumeAiQuota, resetAiQuotaCounters } from './ai-quota.js';

describe('ai-quota (Sprint 3)', () => {
  beforeEach(() => resetAiQuotaCounters());

  it('allows requests up to the per-tenant limit and blocks beyond it', () => {
    const r1 = checkAndConsumeAiQuota('company-a', 2, new Date('2026-12-18T12:00:00Z'));
    const r2 = checkAndConsumeAiQuota('company-a', 2, new Date('2026-12-18T12:05:00Z'));
    const r3 = checkAndConsumeAiQuota('company-a', 2, new Date('2026-12-18T12:10:00Z'));
    const other = checkAndConsumeAiQuota('company-b', 2, new Date('2026-12-18T12:10:00Z'));

    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);
    expect(r3.allowed).toBe(false);
    expect(other.allowed).toBe(true);
  });
});
