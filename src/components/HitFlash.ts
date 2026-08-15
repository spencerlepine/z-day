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
 */
import { ColorMatrixFilter, Sprite } from 'pixi.js';

/** Seconds the flash stays on after taking damage. Three frames at 60fps — a blink. */
export const HIT_FLASH_DURATION = 0.05;

/**
 * ColorMatrices that output a solid color while preserving alpha, so the sprite reads as a
 * flat silhouette of its own shape. Module constants because a matrix holds no per-entity
 * state.
 */
const FLASH_MATRIX_WHITE: ColorMatrixFilter['matrix'] = [
  0, 0, 0, 0, 1,
  0, 0, 0, 0, 1,
  0, 0, 0, 0, 1,
  0, 0, 0, 1, 0,
];

const FLASH_MATRIX_RED: ColorMatrixFilter['matrix'] = [
  0, 0, 0, 0, 1,
  0, 0, 0, 0, 0,
  0, 0, 0, 0, 0,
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
  private filter = new ColorMatrixFilter();

  constructor(color: HitFlashColor = HitFlashColor.WHITE) {
    this.filter.matrix = FLASH_MATRICES[color];
  }

  /** Starts (or restarts) the flash. Call from wherever damage is applied. */
  trigger(): void {
    this.timer = HIT_FLASH_DURATION;
  }

  /**
   * Ticks the timer and toggles the filter on `sprite`.
   *
   * Assigning `filters` every frame would rebuild Pixi's filter pipeline, so the array is
   * only touched when the on/off state actually changes.
   */
  update(dt: number, sprite: Sprite): void {
    if (this.timer > 0) {
      this.timer -= dt;
      const filters = sprite.filters as unknown[] | undefined;
      if (!filters || !filters.includes(this.filter)) {
        sprite.filters = [this.filter];
      }
    } else if (sprite.filters && (sprite.filters as unknown[]).length > 0) {
      sprite.filters = [];
    }
  }
}
