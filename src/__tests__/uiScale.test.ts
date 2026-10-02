import { describe, expect, it } from 'vitest';
import {
  UI_SCALE_MAX,
  UI_SCALE_MIN,
  UI_SCALE_QUANTUM,
  uiLineFor,
  uiScaleFor,
} from '../ui/styles/SharedStyles';

/**
 * Pins the UI scale for every screen the game targets, so a change to `UI_SCALE_MULTIPLIER` or
 * the reference height is a deliberate edit to this table rather than a silent shift of every HUD.
 */
describe('UI scale', () => {
  const matrix: Array<[width: number, height: number, scale: number]> = [
    [844, 390, 0.75], // phone landscape — the floor
    [932, 430, 0.75],
    [1024, 768, 1.25], // the 4:3 minimum
    [1280, 720, 1.25],
    [1366, 768, 1.25],
    [1440, 900, 1.5],
    [1920, 1080, 1.75], // the baseline
    [2142, 1366, 2.25],
    [2560, 1440, 2.5],
    [3840, 2160, 3.75],
  ];

  it.each(matrix)('%i×%i → %f', (width, height, scale) => {
    expect(uiScaleFor(width, height)).toBe(scale);
  });

  it('sizes a window narrower than 4:3 as if it were 4:3', () => {
    // 1000×1000 is portrait-ish; it must not take the scale its height alone would give.
    expect(uiScaleFor(1000, 1000)).toBe(uiScaleFor(1000, 750));
  });

  it('stays inside its bounds on absurd viewports', () => {
    expect(uiScaleFor(200, 100)).toBe(UI_SCALE_MIN);
    expect(uiScaleFor(20000, 10000)).toBe(UI_SCALE_MAX);
  });

  it('only ever lands on a quarter step, so slot art (4u per art pixel) is whole pixels', () => {
    for (let height = 300; height <= 4000; height += 7) {
      const scale = uiScaleFor(height * 2, height);
      expect(Number.isInteger(scale / UI_SCALE_QUANTUM)).toBe(true);
      expect(Number.isInteger(scale * 4)).toBe(true);
    }
  });

  it('keeps hairlines whole pixels, never thinner than one', () => {
    for (let scale = UI_SCALE_MIN; scale <= UI_SCALE_MAX; scale += UI_SCALE_QUANTUM) {
      const line = uiLineFor(scale);
      expect(Number.isInteger(line)).toBe(true);
      expect(line).toBeGreaterThanOrEqual(1);
    }
  });
});
