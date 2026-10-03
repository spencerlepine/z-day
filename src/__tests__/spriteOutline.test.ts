import { describe, expect, it } from 'vitest';
import { dilateSilhouette } from '../systems/render/SpriteOutline';

/** Builds an RGBA image from rows of '#' (opaque) and '.' (transparent). */
function image(rows: string[]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(rows.length * rows[0].length * 4);
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === '#') data[(y * row.length + x) * 4 + 3] = 0xff;
  }));
  return data;
}

/** Reads a mask back as rows of '#' (inside) and '.' (outside). */
function rows(mask: Uint8Array, width: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < mask.length; i += width) {
    out.push([...mask.subarray(i, i + width)].map(v => (v ? '#' : '.')).join(''));
  }
  return out;
}

describe('dilateSilhouette', () => {
  it('grows by the four cardinal neighbours at radius 1 — the pixel-art outline', () => {
    expect(rows(dilateSilhouette(image(['#']), 1, 1, 1), 3)).toEqual([
      '.#.',
      '###',
      '.#.',
    ]);
  });

  it('pads the grid by the radius, so art touching the frame edge still gets its rim', () => {
    const mask = dilateSilhouette(image(['##']), 2, 1, 1);
    expect(rows(mask, 4)).toEqual([
      '.##.',
      '####',
      '.##.',
    ]);
  });

  it('grows by a disk at larger radii, rounding the corners', () => {
    const mask = rows(dilateSilhouette(image(['#']), 1, 1, 2), 5);
    expect(mask).toEqual([
      '..#..',
      '.###.',
      '#####',
      '.###.',
      '..#..',
    ]);
  });

  it('ignores texels fainter than the threshold', () => {
    const faint = new Uint8ClampedArray([0, 0, 0, 10]);
    expect([...dilateSilhouette(faint, 1, 1, 1, 32)].every(v => v === 0)).toBe(true);
    expect([...dilateSilhouette(faint, 1, 1, 1)].some(v => v === 1)).toBe(true);
  });
});
