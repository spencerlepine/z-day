// Grid helpers shared by every layer pass.


// ─────────────────────────────────────────────────────────────────────────────
// Grid helpers
// ─────────────────────────────────────────────────────────────────────────────

export function createLayer(width, height, fill = 0) {
  return new Array(width * height).fill(fill);
}

export function idx(x, y, width) {
  return y * width + x;
}

export function inBounds(x, y, width, height) {
  return x >= 0 && x < width && y >= 0 && y < height;
}

export function isPlayable(x, y, width, height, structureLayer) {
  return inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === 0;
}

export const CARDINAL_OFFSETS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

/** The four corners of a rectangle, as which side of each axis they sit on. */
export const CORNER_SIGNS = [
  { east: false, south: false },
  { east: true, south: false },
  { east: false, south: true },
  { east: true, south: true },
];
