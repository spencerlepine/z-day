import { describe, expect, it } from 'vitest';
import { BULLET_FACING_BASE, bulletPassesFacing } from '../systems/world/MapSystem';
import { COMPASS8 } from '../systems/world/TilesetSystem';

const cell = (name: string) => BULLET_FACING_BASE + COMPASS8.findIndex((c) => c.name === name);

describe('bulletPassesFacing', () => {
  it('lets a bullet out over a south-facing cliff but not back in', () => {
    expect(bulletPassesFacing(cell('s'), 0, 1)).toBe(true);
    expect(bulletPassesFacing(cell('s'), 0.6, 0.8)).toBe(true);
    expect(bulletPassesFacing(cell('s'), 0, -1)).toBe(false);
  });

  it('stops a bullet grazing along the wall', () => {
    expect(bulletPassesFacing(cell('s'), 1, 0)).toBe(false);
  });

  it('lets a corner pass anything heading out of its diagonal', () => {
    expect(bulletPassesFacing(cell('se'), 1, 0)).toBe(true);
    expect(bulletPassesFacing(cell('se'), 0, 1)).toBe(true);
    expect(bulletPassesFacing(cell('se'), -1, 0)).toBe(false);
    expect(bulletPassesFacing(cell('se'), 0, -1)).toBe(false);
  });
});
