/**
 * AlertIcon — the pixel-art "!" that pops above an entity the moment it first notices
 * something worth reacting to.
 *
 * Extracted from EnemySystem so the dog reuses the same art, footprint, and timing
 * constants rather than a lookalike. The geometry is drawn **once** per entity (the
 * shape never changes — only visibility and position), matching how the enemy version
 * has always worked.
 *
 * Timers stay on the owning entity and the visible/cooldown durations stay in
 * constants.ts, so both systems share one definition of how long the pop lasts and how
 * often it may re-fire.
 */
import { Graphics } from 'pixi.js';
import { ALERT_ICON_COLORS } from '../constants';

/** Pixel footprint of the "!" icon (4px stem, 1px gap, 2px dot). */
export const ALERT_ICON_WIDTH = 3;
export const ALERT_ICON_STEM_HEIGHT = 4;
export const ALERT_ICON_DOT_HEIGHT = 2;
export const ALERT_ICON_HEIGHT = ALERT_ICON_STEM_HEIGHT + 1 + ALERT_ICON_DOT_HEIGHT;

/**
 * Draws the mini "!" once into `g`. The shape never changes, so callers draw at spawn
 * and then only touch `visible` / `x` / `y` per frame.
 */
export function drawAlertIcon(g: Graphics) {
  const dotY = ALERT_ICON_STEM_HEIGHT + 1;
  g.clear();
  g.rect(0, 0, ALERT_ICON_WIDTH, ALERT_ICON_STEM_HEIGHT).fill({ color: ALERT_ICON_COLORS.fill });
  g.rect(0.5, dotY, ALERT_ICON_WIDTH - 1, ALERT_ICON_DOT_HEIGHT).fill({ color: ALERT_ICON_COLORS.fill });
  g.rect(0, 0, ALERT_ICON_WIDTH, ALERT_ICON_STEM_HEIGHT).stroke({ color: ALERT_ICON_COLORS.border, width: 0.5 });
  g.rect(0.5, dotY, ALERT_ICON_WIDTH - 1, ALERT_ICON_DOT_HEIGHT).stroke({ color: ALERT_ICON_COLORS.border, width: 0.5 });
}

/**
 * Centres the icon horizontally over a hitbox and sits it `clearance` px above the
 * hitbox top. `clearance` is where an entity accounts for anything else floating over
 * it — the enemy passes its health bar's height so the two never overlap; the dog, which
 * has no health bar, passes a flat gap.
 */
export function positionAlertIcon(
  g: Graphics,
  entityX: number,
  entityY: number,
  hitboxW: number,
  clearance: number,
) {
  g.x = entityX + hitboxW / 2 - ALERT_ICON_WIDTH / 2;
  g.y = entityY - ALERT_ICON_HEIGHT - clearance;
}
