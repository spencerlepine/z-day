/**
 * BarRenderer — draws the small filled bars that float above entities.
 *
 * One function, because the same background / fill / border sequence was written out three
 * times: the enemy health bar in EnemySystem, and the player's health bar and roll-cooldown
 * bar in PlayerSystem. They differ only in size, colours, and stroke width, all of which are
 * parameters — so a change to how a bar reads (say, adding a segment tick) had to be made in
 * three places to stay consistent.
 *
 * Positioning stays with the caller: the enemy bar sits in world space above a hitbox, while
 * the player's two bars are stacked in screen space at the world zoom scale, and that is a
 * genuine difference rather than shared logic.
 */
import { Graphics } from 'pixi.js';

/** The three colours a bar is drawn from. */
export interface BarColors {
  background: number;
  fill: number;
  border: number;
}

/**
 * Clears `g` and draws a bar of `width` x `height` at its local origin, filled left-to-right
 * to `fraction` (clamped to 0..1). A zero fraction draws background and border only, so an
 * empty bar still reads as a bar rather than vanishing.
 *
 * Does not set `g.x` / `g.y` or `g.visible` — the caller owns placement and visibility.
 */
export function drawBar(
  g: Graphics,
  width: number,
  height: number,
  fraction: number,
  colors: BarColors,
  strokeWidth: number,
): void {
  const fillWidth = width * Math.max(0, Math.min(1, fraction));

  g.clear();
  g.rect(0, 0, width, height).fill({ color: colors.background });
  if (fillWidth > 0) {
    g.rect(0, 0, fillWidth, height).fill({ color: colors.fill });
  }
  g.rect(0, 0, width, height).stroke({ color: colors.border, width: strokeWidth });
}
