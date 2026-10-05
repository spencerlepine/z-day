/**
 * BlastWarningRing — the thin red ring that marks where an armed explosive will go off: under a
 * grenade on its fuse, and on a rocket's target point while it flies.
 *
 * A fixed 1.5-tile marker, deliberately not sized to the blast radius — it says "here", not "this
 * far". Squashed vertically for the 3/4 view, and drawn at **one texel per world pixel** with
 * nearest sampling, like `LootRays`, so it sits on the tile pixel grid. The pulse swaps between
 * two baked radii rather than scaling one, which would drop pixels out of the 1px line.
 */
import { CanvasSource, Texture } from 'pixi.js';
import { TILE_SIZE } from '../../constants';

/** Horizontal radius (world px) at full size, and at the small end of the pulse. */
const RING_RADIUS = (TILE_SIZE * 1.5) / 2;
const RING_RADIUS_SMALL = RING_RADIUS - 1;
/** Vertical radius as a share of the horizontal one — the ground plane seen at 3/4. */
const RING_SQUASH = 0.75;
const RING_THICKNESS = 1;
const RING_COLOR = '#e63946';

/** Pulses per second at the start of the countdown, and how many more by its end. */
const PULSE_RATE = 2;
const PULSE_RATE_GAIN = 5;
/** Alpha at the dim end of a pulse. */
const PULSE_MIN_ALPHA = 0.45;

const cache = new Map<number, Texture>();

function ringTexture(radius: number): Texture {
  const cached = cache.get(radius);
  if (cached) return cached;

  const rx = radius;
  const ry = radius * RING_SQUASH;
  const irx = rx - RING_THICKNESS;
  const iry = ry - RING_THICKNESS;
  const w = Math.ceil(rx) * 2;
  const h = Math.ceil(ry) * 2;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = RING_COLOR;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - w / 2;
      const dy = y + 0.5 - h / 2;
      if ((dx / rx) ** 2 + (dy / ry) ** 2 > 1) continue;
      if ((dx / irx) ** 2 + (dy / iry) ** 2 < 1) continue;
      ctx.fillRect(x, y, 1, 1);
    }
  }

  const texture = new Texture({ source: new CanvasSource({ resource: canvas, scaleMode: 'nearest' }) });
  cache.set(radius, texture);
  return texture;
}

/**
 * The ring's frame at `time` seconds into a countdown that is `progress` (0..1) of the way to
 * going off: the pulse quickens toward the end, so the last moment reads as urgent.
 */
export function blastWarningFrame(time: number, progress: number): { texture: Texture; alpha: number } {
  const rate = PULSE_RATE + PULSE_RATE_GAIN * Math.min(1, progress);
  const wave = (Math.sin(time * rate * Math.PI * 2) + 1) / 2;
  return {
    texture: ringTexture(wave > 0.5 ? RING_RADIUS : RING_RADIUS_SMALL),
    alpha: PULSE_MIN_ALPHA + (1 - PULSE_MIN_ALPHA) * wave,
  };
}
