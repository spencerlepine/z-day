/**
 * HitFlash — the brief solid-color flash that makes a landed hit legible.
 *
 * Shared between `CombatEntity` (enemies, in world space) and `PlayerSystem` (the player,
 * drawn in screen space), for the same reason `drawBar` is shared by their health bars: the
 * mechanic is identical, only the sprite's coordinate space differs. The owner supplies the
 * sprite on each `update`, so this holds no reference to one and works for a sprite that is
 * swapped out between frames — which the player's is, every time armor changes.
 *
 * The color is the tell for *who* got hit: enemies flash white, the player flashes red.
 *
 * **The flash is a tint, not a silhouette, and it will refuse to strobe.** Both of those are
 * deliberate and documented on `FLASH_MATRIX_*` and `trigger` below — a horde being shredded by
 * automatic fire is the case that decides them, and it's the reason there is no "solid color"
 * option to reach for. Nothing about exhaustion lives here any more: that tell is UI-side, on the
 * stamina bar (`StatHud`), because greying out a character reads as petrification or death.
 */
import { ColorMatrixFilter, Sprite } from 'pixi.js';

/** Seconds the flash stays on after taking damage. Three frames at 60fps — a blink. */
export const HIT_FLASH_DURATION = 0.05;

/**
 * Seconds after a flash ends before another may start. A hit landing inside this window is still
 * damage — it just doesn't get its own flash, so sustained fire reads as one tinted enemy plus
 * damage numbers and blood rather than a strobing one. Long enough that the worst case (a hit
 * every frame) can't exceed ~3 flashes a second, the photosensitivity guideline.
 */
const FLASH_COOLDOWN = 0.28;

/**
 * ColorMatrices that lift the sprite toward a color while preserving alpha.
 *
 * **These deliberately keep `KEEP` of the original pixel rather than replacing it.** A solid-color
 * silhouette is the 16-bit standard and it is genuinely harsh: at full white the sprite's shape,
 * facing and animation frame all vanish for the flash's duration, which on a screen full of
 * overlapping zombies is where the eye strain comes from. Keeping a third of the source means the
 * hit still reads instantly but the enemy stays a recognisable enemy.
 *
 * Module constants because a matrix holds no per-entity state.
 */
const KEEP = 0.35;
const LIFT = 0.6;

const FLASH_MATRIX_WHITE: ColorMatrixFilter['matrix'] = [
  KEEP, 0, 0, 0, LIFT,
  0, KEEP, 0, 0, LIFT,
  0, 0, KEEP, 0, LIFT,
  0, 0, 0, 1, 0,
];

const FLASH_MATRIX_RED: ColorMatrixFilter['matrix'] = [
  KEEP, 0, 0, 0, LIFT,
  0, KEEP, 0, 0, 0,
  0, 0, KEEP, 0, 0,
  0, 0, 0, 1, 0,
];

export enum HitFlashColor {
  WHITE = 'white',
  RED = 'red',
}

const FLASH_MATRICES: Record<HitFlashColor, ColorMatrixFilter['matrix']> = {
  [HitFlashColor.WHITE]: FLASH_MATRIX_WHITE,
  [HitFlashColor.RED]: FLASH_MATRIX_RED,
};

export class HitFlash {
  private timer = 0;
  /** Counts down through the flash AND the dead window after it — see FLASH_COOLDOWN. */
  private cooldown = 0;
  private filter = new ColorMatrixFilter();

  constructor(color: HitFlashColor = HitFlashColor.WHITE) {
    this.filter.matrix = FLASH_MATRICES[color];
  }

  /**
   * Starts the flash, or *holds* one already running. Call from wherever damage is applied.
   *
   * Three cases, and the middle one is the whole point: a hit while the tint is already up
   * extends it rather than restarting the on/off cycle, so back-to-back hits become one sustained
   * tint instead of a strobe. A hit in the dead window after that gets no flash at all — the
   * damage number and the blood carry it.
   */
  trigger(): void {
    if (this.timer > 0) {
      this.timer = HIT_FLASH_DURATION;
      this.cooldown = HIT_FLASH_DURATION + FLASH_COOLDOWN;
      return;
    }
    if (this.cooldown > 0) return;
    this.timer = HIT_FLASH_DURATION;
    this.cooldown = HIT_FLASH_DURATION + FLASH_COOLDOWN;
  }

  /**
   * Ticks the timers and toggles the filter on `sprite`.
   *
   * Assigning `filters` every frame would rebuild Pixi's filter pipeline, so the array is
   * only touched when the on/off state actually changes.
   */
  update(dt: number, sprite: Sprite): void {
    if (this.timer > 0) this.timer -= dt;
    if (this.cooldown > 0) this.cooldown -= dt;

    const active: ColorMatrixFilter | null = this.timer > 0 ? this.filter : null;

    const filters = sprite.filters as unknown[] | undefined;
    if (active) {
      if (!filters || filters.length !== 1 || !filters.includes(active)) {
        sprite.filters = [active];
      }
    } else if (filters && filters.length > 0) {
      sprite.filters = [];
    }
  }
}
