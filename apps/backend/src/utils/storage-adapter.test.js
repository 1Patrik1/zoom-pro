import { describe, it, expect } from 'vitest';
import { resolveSafeStoragePath } from './storage-adapter.js';
import path from 'node:path';

describe('storage-adapter (Sprint 3)', () => {
  it('isolates files inside tenant folder and strips traversal characters', () => {
    const p = resolveSafeStoragePath('/tmp/zoom-uploads', 'comp-123', '../../etc/passwd');
    expect(p).toContain(path.join('comp-123', 'passwd'));
    expect(p.startsWith(path.resolve('/tmp/zoom-uploads') + path.sep)).toBe(true);
  });
});
