import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/db.js', () => ({ query: vi.fn() }));
vi.mock('../repositories/logs.repo.js', () => ({
  logsRepo: {
    create: vi.fn()
  }
}));

import { query } from '../config/db.js';
import { logsRepo } from '../repositories/logs.repo.js';
import { logsService } from './logs.service.js';

describe('logsService (M05)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('rejects creating a daily log for a project outside the user company', async () => {
    query.mockResolvedValue({ rows: [] });

    await expect(
      logsService.create(
        { id: 'u1', companyId: 'comp-1' },
        { projectId: 'proj-foreign', date: '2026-12-25', weather: 'Jasno', content: 'Montáž VZT' }
      )
    ).rejects.toMatchObject({ status: 404 });

    expect(logsRepo.create).not.toHaveBeenCalled();
  });

  it('sanitizes unsafe attachment URLs and caps attachments at 4', async () => {
    query.mockResolvedValue({ rows: [{ id: 'proj-1' }] });
    logsRepo.create.mockImplementation(async (data) => ({ rows: [{ id: 'log-1', ...data }] }));

    const res = await logsService.create(
      { id: 'u1', companyId: 'comp-1' },
      {
        projectId: 'proj-1',
        date: '2026-12-25',
        weather: 'Jasno',
        content: 'Namontováno Spiro',
        attachments: [
          'javascript:alert(1)',
          'https://cdn.zoom-pro.app/1.jpg',
          'data:image/jpeg;base64,AAA',
          'https://cdn.zoom-pro.app/2.jpg',
          'https://cdn.zoom-pro.app/3.jpg',
          'https://cdn.zoom-pro.app/4.jpg'
        ]
      }
    );

    expect(res.attachments).toHaveLength(4);
    expect(res.attachments[0]).toBe('https://cdn.zoom-pro.app/1.jpg');
    expect(res.attachments.some((u) => u.startsWith('javascript:'))).toBe(false);
  });
});
