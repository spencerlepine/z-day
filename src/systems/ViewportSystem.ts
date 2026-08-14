/**
 * ViewportSystem — derives the world zoom from the canvas size.
 *
 * The canvas always fills the window; what's clamped is how much *world* is visible.
 * That's the only measure that matters for playability: a phone and a monitor can share
 * an aspect ratio yet show wildly different amounts of map, so locking a ratio would
 * letterbox mobile into a useless strip while still letting a 4K screen see half a room.
 *
 * Instead the zoom is chosen so the visible tile count stays inside a band:
 *
 *  - Below MIN_VISIBLE_TILES the player can't see threats approaching — unfair.
 *  - Above MAX_VISIBLE_TILES a large screen reveals most of a room at once, which
 *    trivializes encounters and costs fill rate.
 *
 * **The zoom is snapped to an integer.** That keeps 1 art pixel an exact block of screen
 * pixels (fractional zoom makes pixel art shimmer), and it's also what makes the band
 * well-defined: without snapping, any scale inside the band would be equally valid and
 * the choice would be arbitrary. Snapping picks the most zoomed-in integer that still
 * satisfies the band, so sprites are as large as the rules allow — best case on mobile.
 *
 * **Extreme portrait cannot satisfy a landscape band at any zoom** — a phone held upright
 * is far taller than 16:9, so no single uniform zoom puts both axes in range. The vertical
 * cap wins there (see computeScale), which zooms in and leaves the view narrow. Portrait is
 * best solved outside this module, with a "rotate your device" prompt, rather than by
 * widening the band for every other device.
 */
import { TILE_SIZE } from '../constants';

/** Fewest tiles across the viewport — the zoom-in limit. Seeing less than this is unfair. */
export const MIN_VISIBLE_TILES_X = 20;
/** Most tiles across the viewport — the zoom-out limit. Seeing more trivializes encounters. */
export const MAX_VISIBLE_TILES_X = 40;
/** Vertical band, derived from the horizontal one at roughly 16:9. */
export const MIN_VISIBLE_TILES_Y = 11;
export const MAX_VISIBLE_TILES_Y = 23;

/** Hard zoom floor. Below 1, art would be downsampled and pixel detail lost outright. */
export const MIN_SCALE = 1;

/**
 * Hard zoom ceiling — a backstop, not a tuning knob.
 *
 * Keep it above what the band actually asks for on the largest screen you support, or it
 * silently overrides the band: a 4K display needs 12 to hold a 20-tile-wide view, so a
 * ceiling of 8 would quietly show 30 tiles there instead.
 */
export const MAX_SCALE = 12;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/**
 * Picks the integer zoom for a canvas size.
 *
 * Pure and exported for testing — it takes sizes rather than reading the canvas so the
 * band can be verified without a DOM.
 */
export function computeScale(canvasWidth: number, canvasHeight: number): number {
  // Most zoomed-in scale that still shows at least MIN tiles on both axes. Floored, so
  // the tile count only ever lands at or above the minimum, never a fraction below it.
  const zoomedIn = Math.floor(
    Math.min(
      canvasWidth / (MIN_VISIBLE_TILES_X * TILE_SIZE),
      canvasHeight / (MIN_VISIBLE_TILES_Y * TILE_SIZE),
    ),
  );

  // Least zoom needed to keep the tile count at or under MAX on both axes. Ceiled for
  // the same reason, in the opposite direction.
  const capVisible = Math.ceil(
    Math.max(
      canvasWidth / (MAX_VISIBLE_TILES_X * TILE_SIZE),
      canvasHeight / (MAX_VISIBLE_TILES_Y * TILE_SIZE),
    ),
  );

  // capVisible wins a conflict: on a viewport too small to satisfy both, showing too
  // much world is the worse failure, and MIN_SCALE still backstops the result.
  return clamp(Math.max(zoomedIn, capVisible, MIN_SCALE), MIN_SCALE, MAX_SCALE);
}

type ScaleListener = (scale: number) => void;

/**
 * Live viewport state.
 *
 * Systems that cache the scale must subscribe — a value read once at construction goes
 * stale the moment the window is resized, leaving sprites the wrong size.
 */
class Viewport {
  /** Current integer world zoom. Read this instead of a hard-coded constant. */
  scale = MIN_SCALE;

  private listeners: ScaleListener[] = [];

  /** Recomputes from a canvas size. Returns true when the scale actually changed. */
  recompute(canvasWidth: number, canvasHeight: number): boolean {
    const next = computeScale(canvasWidth, canvasHeight);
    if (next === this.scale) return false;
    this.scale = next;
    this.listeners.forEach((fn) => fn(next));
    return true;
  }

  /** Registers a callback fired whenever the scale changes. */
  onScaleChange(fn: ScaleListener) {
    this.listeners.push(fn);
  }
}

export const viewport = new Viewport();
