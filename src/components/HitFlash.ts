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

/** Medium gray — the pulse that reads as "winded", deliberately duller than either hit color. */
const FLASH_MATRIX_GRAY: ColorMatrixFilter['matrix'] = [
  0, 0, 0, 0, 0.45,
  0, 0, 0, 0, 0.45,
  0, 0, 0, 0, 0.45,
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

/** Seconds of one full off/on cycle of the exhaustion pulse. */
export const EXHAUST_PULSE_PERIOD = 0.24;

export class HitFlash {
  private timer = 0;
  private filter = new ColorMatrixFilter();
  /**
   * The exhaustion pulse. It shares this class rather than living in its own component
   * because a sprite has one `filters` array: two owners writing it would fight, each
   * clearing the other's filter every frame. A landed hit outranks the pulse, so damage
   * stays legible mid-breather.
   */
  private pulseFilter = new ColorMatrixFilter();
  private pulsing = false;
  private pulseTimer = 0;

  constructor(color: HitFlashColor = HitFlashColor.WHITE) {
    this.filter.matrix = FLASH_MATRICES[color];
    this.pulseFilter.matrix = FLASH_MATRIX_GRAY;
  }

  /** Starts (or restarts) the flash. Call from wherever damage is applied. */
  trigger(): void {
    this.timer = HIT_FLASH_DURATION;
  }

  /**
   * Turns the sustained gray pulse on or off — call it every frame with the owner's
   * exhaustion state. The phase restarts on each rising edge, so the breather always begins
   * on a visible gray frame rather than wherever the cycle happened to be.
   */
  setPulsing(active: boolean): void {
    if (active === this.pulsing) return;
    this.pulsing = active;
    this.pulseTimer = 0;
  }

  /**
   * Ticks the timers and toggles the filter on `sprite`.
   *
   * Assigning `filters` every frame would rebuild Pixi's filter pipeline, so the array is
   * only touched when the on/off state actually changes.
   */
  update(dt: number, sprite: Sprite): void {
    if (this.timer > 0) this.timer -= dt;
    if (this.pulsing) this.pulseTimer += dt;

    let active: ColorMatrixFilter | null = null;
    if (this.timer > 0) {
      active = this.filter;
    } else if (this.pulsing && this.pulseTimer % EXHAUST_PULSE_PERIOD < EXHAUST_PULSE_PERIOD / 2) {
      active = this.pulseFilter;
    }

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
