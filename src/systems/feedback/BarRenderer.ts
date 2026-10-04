/**
 * BarRenderer — draws the small bars that float above entities (the health bars of enemies, bosses,
 * dogs and deer; the overheat bar) in the Bunker chrome: a dark outer ring, a metal rim lit along
 * its top, and a recessed track the fill runs along in hard bands, never a blend.
 *
 * **Positioned by the world, sized by the UI** — the world tooltip's rule. The world zoom is picked
 * to frame a tile band, so a bar drawn in world pixels came out a different weight at every zoom.
 * A bar is drawn instead in *bar pixels* — `uiSizedWorldText().pixel` screen px each, the bubble's
 * own unit — and its Graphics is counter-scaled by `pixel / zoom`, so its ring and rim are one crisp
 * step at every size and match the bubbles beside it. Only its width is world-derived: a bar still
 * spans its owner's hitbox.
 *
 * One style table rather than colours per call site, so every bar reads as the same hardware and a
 * new one is a `BAR_STYLES` entry, not a new draw path.
 */
import { Graphics } from 'pixi.js';
import { uiSizedWorldText } from '../../ui/styles/GameText';
import { UI_THEME } from '../../ui/styles/SharedStyles';
import { viewport } from '../render/ViewportSystem';

/** One bar's look. `fill` is its rows top to bottom — one colour per row of the track. */
export interface BarStyle {
  rimLit: string;
  rim: string;
  rimShade: string;
  fill: string[];
  /** Fraction of the track between segment ticks; a long bar reads its value by them. */
  tickEvery?: number;
}

/** The ring and the rim, each one bar pixel, around every side of the track. */
const CHROME = 2;

/** The narrowest track, in bar pixels, so a bar over a small hitbox still reads as a bar. */
const MIN_TRACK = 4;

const METAL_RIM = { rimLit: UI_THEME.metalLight, rim: UI_THEME.metal, rimShade: UI_THEME.metalShade };

export const BAR_STYLES = {
  health: { ...METAL_RIM, fill: [UI_THEME.statBarHpLit, UI_THEME.statBarHp] },
  /** A boss: a row taller, with ticks every tenth — the fight is long, so the bar is read often. */
  boss: { ...METAL_RIM, fill: [UI_THEME.statBarHpLit, UI_THEME.statBarHp, UI_THEME.statBarHpShade], tickEvery: 0.1 },
  /** Heat climbing: the hunger bar's amber — warm, and not red, which is reserved for damage. */
  heat: { ...METAL_RIM, fill: [UI_THEME.statBarHungerLit, UI_THEME.statBarHunger] },
  /** Heat near the cap: the damage red, as a warning that the next shots will lock the gun out. */
  heatHot: { ...METAL_RIM, fill: [UI_THEME.redBright, UI_THEME.statBarHpLit] },
  /** The cap blink and the lockout: the rim lights ivory around a red track. */
  heatPeak: { rimLit: UI_THEME.text, rim: UI_THEME.text, rimShade: UI_THEME.text, fill: [UI_THEME.redBright, UI_THEME.statBarHpLit] },
} satisfies Record<string, BarStyle>;

/** A bar's height in world px — for the callers that stack things above it. */
export function barHeight(style: BarStyle): number {
  return ((style.fill.length + CHROME * 2) * uiSizedWorldText().pixel) / viewport.scale;
}

/**
 * Clears `g` and draws a bar `width` world px wide at its local origin, filled left-to-right to
 * `fraction` (clamped to 0..1); an empty bar still shows its ring and track. Sets `g`'s scale, and
 * returns the bar's drawn size in world px, which the caller places it by.
 *
 * Does not set `g.x` / `g.y` or `g.visible` — the caller owns placement and visibility.
 */
export function drawBar(g: Graphics, width: number, fraction: number, style: BarStyle): { width: number; height: number } {
  const { pixel } = uiSizedWorldText();
  const zoom = viewport.scale;
  const w = Math.max(MIN_TRACK + CHROME * 2, Math.round((width * zoom) / pixel));
  const h = style.fill.length + CHROME * 2;
  const track = w - CHROME * 2;
  const filled = Math.round(track * Math.max(0, Math.min(1, fraction)));

  g.clear();
  // The ring, its corner pixel cut — the stepped chamfer, as two rects.
  g.rect(1, 0, w - 2, h).rect(0, 1, w, h - 2).fill({ color: UI_THEME.bgBlack });
  g.rect(1, 1, w - 2, h - 2).fill({ color: style.rim });
  g.rect(1, 1, w - 2, 1).fill({ color: style.rimLit });
  g.rect(1, h - 2, w - 2, 1).fill({ color: style.rimShade });
  g.rect(CHROME, CHROME, track, h - CHROME * 2).fill({ color: UI_THEME.bgBlack });
  style.fill.forEach((color, row) => {
    if (filled > 0) g.rect(CHROME, CHROME + row, filled, 1).fill({ color });
  });
  if (style.tickEvery) {
    for (let t = style.tickEvery; t < 1 - 1e-6; t += style.tickEvery) {
      const x = CHROME + Math.round(track * t);
      if (x < CHROME + filled) g.rect(x, CHROME, 1, h - CHROME * 2).fill({ color: UI_THEME.bgBlack });
    }
  }
  g.scale.set(pixel / zoom);
  return { width: (w * pixel) / zoom, height: (h * pixel) / zoom };
}

/**
 * Places `g` with its top-left at world (`x`, `y`), snapped to whole **screen** pixels when it
 * renders. Snapped at render time, against the parent's live offset, because the bars are positioned
 * in the actors' update — before the camera has moved for the frame — and a bar off the screen-pixel
 * grid smears its one-pixel ring. See `WorldTooltipSystem.syncPosition` for the same snap.
 */
export function placeBar(g: Graphics, x: number, y: number) {
  g.onRender = () => {
    const parent = g.parent;
    if (!parent) return;
    const zoom = viewport.scale;
    g.x = (Math.round(parent.x + x * zoom) - parent.x) / zoom;
    g.y = (Math.round(parent.y + y * zoom) - parent.y) / zoom;
  };
  g.x = x;
  g.y = y;
}
