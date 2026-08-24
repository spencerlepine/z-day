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
import { Sprite, Texture } from 'pixi.js';

/** Seconds the flash stays on after taking damage. Three frames at 60fps — a blink. */
export const HIT_FLASH_DURATION = 0.05;

/**
 * Seconds after a flash ends before another may start. A hit landing inside this window is still
 * damage — it just doesn't get its own flash, so sustained fire reads as one tinted enemy plus
 * damage numbers and blood rather than a strobing one. Long enough that the worst case (a hit
 * every frame) can't exceed ~3 flashes a second, the photosensitivity guideline.
 */
const FLASH_COOLDOWN = 0.28;

export enum HitFlashColor {
  WHITE = 'white',
  RED = 'red',
}

const FLASH_TINTS: Record<HitFlashColor, number> = {
  [HitFlashColor.WHITE]: 0xffffff,
  [HitFlashColor.RED]: 0xff0000,
};

export class HitFlash {
  private timer = 0;
  /** Counts down through the flash AND the dead window after it — see FLASH_COOLDOWN. */
  private cooldown = 0;
  private overlay = new Sprite(Texture.EMPTY);

  constructor(color: HitFlashColor = HitFlashColor.WHITE) {
    this.overlay.tint = FLASH_TINTS[color];
    this.overlay.alpha = 0.8;
    if (color === HitFlashColor.WHITE) this.overlay.blendMode = 'add';
    this.overlay.visible = false;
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
   * Ticks the timers and toggles a tinted copy of the current frame above `sprite`.
   *
   * The overlay is a child of the entity sprite, so it follows animation texture changes,
   * position, scale, depth sorting, and camera transforms without another layer to maintain.
   */
  update(dt: number, sprite: Sprite): void {
    if (this.timer > 0) this.timer -= dt;
    if (this.cooldown > 0) this.cooldown -= dt;

    if (this.overlay.parent !== sprite) sprite.addChild(this.overlay);
    this.overlay.texture = sprite.texture;
    this.overlay.anchor.set(sprite.anchor.x, sprite.anchor.y);
    this.overlay.visible = this.timer > 0;
  }
}
