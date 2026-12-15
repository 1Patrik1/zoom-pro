import { describe, expect, it, vi } from 'vitest';
vi.mock('../config/db.js', () => ({ query: vi.fn() }));
import { query } from '../config/db.js';
import { collisionsService } from './collisions.service.js';
import { validateCollisionLocation } from '../validators/collision-location.js';

const collisionId = '9a23cdab-f234-4820-a67b-998833665544';
const user = { companyId: 'company-test' };

describe('collision location', () => {
  it('accepts zero, negatives, decimals and explicit removal', () => {
    expect(validateCollisionLocation({ collisionId, coordinates3d: { x: 0, y: -8, z: 2.35, floor: '1. NP' } })).toEqual([]);
    expect(validateCollisionLocation({ collisionId, coordinates3d: null })).toEqual([]);
  });
  it.each([{}, { x: '1', y: 2, z: 3 }, { x: 10001, y: 2, z: 3 }, { x: 1, y: 2, z: 3, floor: 17 }])('rejects invalid coordinates %o', coordinates3d => {
    expect(validateCollisionLocation({ collisionId, coordinates3d })).not.toEqual([]);
  });
  it('scopes updates to the authenticated company and whitelists stored fields', async () => {
    query.mockResolvedValueOnce({ rows: [{ id: collisionId }] });
    await expect(collisionsService.setLocation(user, { collisionId, coordinates3d: { x: 0, y: 1, z: 2, floor: ' 1NP ', ignored: 'other' } })).resolves.toMatchObject({ ok: true });
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('"companyId" = $2'), [collisionId, user.companyId, '{"x":0,"y":1,"z":2,"floor":"1NP"}']);
  });
  it('does not disclose a record outside the authenticated company', async () => {
    query.mockResolvedValueOnce({ rows: [] });
    await expect(collisionsService.setLocation(user, { collisionId, coordinates3d: null })).rejects.toMatchObject({ status: 404 });
  });
});
