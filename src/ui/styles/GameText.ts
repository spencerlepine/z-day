/**
 * game-text.ts — the single source of truth for the game's transient text pop-ups:
 * the heal amount, the player and enemy damage numbers, and the world tooltip (proximity
 * prompts, loot names, and warnings).
 *
 * Each of those used to declare its own font, size, and outline inline. Three of them
 * asked for `monospace`, so they ignored the pixel font entirely, across five different
 * sizes — and the damage numbers were rasterized at resolution 1 inside the zoomed world
 * container, which is what made them mushy while the loot labels stayed sharp.
 *
 * There are two halves, because the pop-ups live in two coordinate spaces:
 *
 * - **Screen space (DOM):** add `GAME_TEXT_CLASS` to the element. The class is defined in
 *   `src/style.css` and fixes the size at 16px. That is load-bearing: DotGothic16 is drawn
 *   on a 16px em grid, so its glyphs land on whole pixels at 16px (and multiples) and get
 *   resampled into a blur at 12 or 18.
 * - **World space (PixiJS):** build the style with `worldTextStyle()` and the object with
 *   `createWorldText()`. Sizes here are *world* pixels, magnified by the camera zoom;
 *   `worldTextResolution()` is what keeps them crisp under that magnification, and
 *   `createWorldText` applies it so a new pop-up can't forget it.
 */
import { Text, TextStyle } from 'pixi.js';
import { viewport } from '../../systems/render/ViewportSystem';
import { UI_TYPE, uiPxValue, uiScale } from './SharedStyles';

/** CSS class for a screen-space pop-up: pixel font, 16px, white fill + black outline. */
export const GAME_TEXT_CLASS = 'game-text';

/**
 * The pixel font, as PixiJS wants it. Pixi measures with the Canvas 2D font shorthand
 * rather than CSS, so it needs the family name — `var(--font-game)` means nothing to it.
 */
export const GAME_FONT_FAMILY = 'GameFont, monospace';

/**
 * Awaits the pixel font.
 *
 * PixiJS rasterizes a `Text` once, at construction, with whatever font is resolvable at
 * that moment. Without this, any pop-up created before the browser finishes fetching
 * DotGothic16 is permanently baked with the monospace fallback. Called once at boot.
 */
export async function loadGameFont(): Promise<void> {
  try {
    await document.fonts.load(`16px ${JSON.stringify('GameFont')}`);
  } catch {
    // Font loading is best-effort — the monospace fallback still renders.
  }
}

/**
 * Sizes for world-space text, in world pixels (the camera zoom magnifies them).
 * Deliberately a short scale: a new pop-up picks one of these rather than inventing a size.
 */
export enum WorldTextSize {
  /** Ambient labels that shouldn't compete with the action — loot names, speech bubbles. */
  SMALL = 7,
  /** Default for text that reports an event, e.g. a damage number. */
  NORMAL = 8,
  /** Emphasis, e.g. a critical hit. */
  LARGE = 10,
}

/**
 * Outline width in world pixels. One pixel, not two: at these font sizes a 2px stroke is a
 * quarter of the glyph height and closes up the counters of letters like `e` and `8`.
 */
const WORLD_TEXT_STROKE_WIDTH = 1;

const WORLD_TEXT_STROKE_COLOR = '#000000';

/**
 * Resolution multiplier for text inside the zoomed world container. A bitmap rasterized at
 * resolution 1 is stretched by the world zoom and turns mushy; rendering at the zoom times
 * the display density makes the glyphs land on real device pixels instead.
 *
 * Read at text-creation time, never captured at module load: the zoom is viewport-derived
 * and changes on resize, so a constant would rasterize for the wrong zoom.
 */
export function worldTextResolution(screenPxPerUnit = viewport.scale): number {
  return screenPxPerUnit * (window.devicePixelRatio || 1);
}

interface WorldTextStyleOptions {
  size?: WorldTextSize;
  fill?: string;
  bold?: boolean;
  /** Set false only for text on an opaque background (the speech bubble), which needs no outline. */
  outline?: boolean;
}

/** Builds the shared world-space text style. Hoist the result — styles are reusable. */
export function worldTextStyle(options: WorldTextStyleOptions = {}): TextStyle {
  const { size = WorldTextSize.NORMAL, fill = '#ffffff', bold = false, outline = true } = options;
  return new TextStyle({
    fontFamily: GAME_FONT_FAMILY,
    fontSize: size,
    fontWeight: bold ? 'bold' : 'normal',
    fill,
    ...(outline
      ? { stroke: { color: WORLD_TEXT_STROKE_COLOR, width: WORLD_TEXT_STROKE_WIDTH } }
      : {}),
  });
}

/**
 * Creates a world-space `Text` at the correct resolution for the current zoom.
 * Use this rather than `new Text(...)` for anything parented under the world container.
 *
 * `screenPxPerUnit` is how many screen px one of the text's own units will cover — the world
 * zoom unless the caller counter-scales its container (see `uiSizedWorldText`).
 */
export function createWorldText(
  text: string,
  style: TextStyle,
  screenPxPerUnit = viewport.scale,
  options: { nearest?: boolean } = {},
): Text {
  return new Text({
    text,
    style,
    resolution: worldTextResolution(screenPxPerUnit),
    // Opt-in: right for text that is drawn at exactly its rasterized size on a whole-pixel
    // position (the prompt bubble), wrong for anything that scale-animates (damage numbers pop),
    // where nearest sampling turns the in-between frames jagged.
    ...(options.nearest ? { textureStyle: { scaleMode: 'nearest' as const } } : {}),
  });
}

/**
 * Sizing for world-anchored chrome that should be sized like the UI rather than like the world —
 * the interaction prompt. The world zoom is picked to show a tile band, so text magnified by it is
 * ~4% of the screen's height at 1080p; this ties it to the UI scale instead.
 *
 * Two numbers, because the chrome and the text want different things:
 * - `pixel` — screen px per bubble pixel, for the padding, the doubled border and the tail. A
 *   whole number (twice the UI scale, rounded), so a 1px border in the bubble's art stays one crisp
 *   step. Whole numbers move in coarse jumps, though — 0.75 and 1 both round to 2.
 * - `fontSize` — the label's size *in bubble pixels*, chosen so it lands on screen at the UI
 *   heading size (`--ui-font-heading`), snapped to the font's 16px device-pixel grid. Heading is
 *   one step up from body text, because the prompt is the game's main call to action and is read at
 *   a glance over busy terrain. So the text follows the UI scale, as all other text does, even
 *   where `pixel` doesn't move.
 */
export function uiSizedWorldText(): { pixel: number; fontSize: number } {
  const pixel = Math.max(1, Math.round(uiScale() * 2));
  // Snapped onto DotGothic16's grid in *device* pixels: the nearest whole multiple of 16 to the
  // heading size, so every glyph pixel is a whole number of screen pixels and the text is crisp
  // with no hinting to lean on (macOS has none, which is where off-grid sizes visibly smear).
  // That is 32px at 1080p (heading would be 35) and, on a 2× display, any multiple of 8 CSS px.
  const dpr = window.devicePixelRatio || 1;
  const grid = 16 / dpr;
  const onGrid = Math.max(1, Math.round(uiPxValue(UI_TYPE.heading) / grid)) * grid;
  return { pixel, fontSize: onGrid / pixel };
}
