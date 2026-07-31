/**
 * GroundItem — instance of an item dropped on the map.
 *
 * Tracks world position, bobbing animation state, and lifetime countdown.
 * Sprite is added to worldContainer so it scrolls with the map.
 */
import { Graphics, Sprite, Text } from 'pixi.js';

/** Seconds a dropped item stays on the ground before despawning. */
export const GROUND_ITEM_LIFETIME = 30;

/** Idle bob animation — pixels of vertical travel and oscillations per second. */
const BOB_AMPLITUDE = 1.5;
const BOB_SPEED = 3;

/** Seconds of fade-out before despawn, warning the player the item is about to vanish. */
const FADE_OUT_DURATION = 3;

export class GroundItem {
  id: string;
  itemId: string;
  quantity: number;
  x: number;
  y: number;
  baseY: number;
  sprite: Sprite;
  glow: Graphics | null;
  /** Floating name label, rendered above and to the right of the item. */
  label: Text | null;
  lifetime: number;
  elapsed = 0;

  constructor(id: string, itemId: string, quantity: number, x: number, y: number, sprite: Sprite, lifetime = GROUND_ITEM_LIFETIME, glow: Graphics | null = null, label: Text | null = null) {
    this.id = id;
    this.itemId = itemId;
    this.quantity = quantity;
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.sprite = sprite;
    this.glow = glow;
    this.label = label;
    this.lifetime = lifetime;
    sprite.x = x;
    sprite.y = y;
    if (label) {
      // Rounded to whole world pixels — a label on a half-pixel renders smeared.
      label.x = Math.round(x + sprite.width - 2);
      label.y = Math.round(y + 6);
    }
  }

  /** Advances the bob and lifetime. Returns true once the item should be despawned. */
  update(dt: number): boolean {
    this.elapsed += dt;
    this.lifetime -= dt;
    const bobOffset = Math.sin(this.elapsed * BOB_SPEED) * BOB_AMPLITUDE;
    this.sprite.y = this.baseY + bobOffset;
    if (this.glow) {
      this.glow.y = this.baseY + this.sprite.height / 2 + bobOffset;
    }
    if (this.label) {
      this.label.y = Math.round(this.baseY + bobOffset + 6);
    }
    if (this.lifetime <= FADE_OUT_DURATION) {
      const alpha = Math.max(0, this.lifetime / FADE_OUT_DURATION);
      this.sprite.alpha = alpha;
      if (this.glow) this.glow.alpha = alpha;
      if (this.label) this.label.alpha = alpha;
    }
    return this.lifetime <= 0;
  }

  /**
   * Shows or hides the item's display parts (used by distance culling). The name label is
   * gated separately so only the item the player would pick up next shows its text —
   * otherwise stacked drops render labels on top of each other and become unreadable.
   */
  setVisible(visible: boolean, labelVisible = visible): void {
    this.sprite.visible = visible;
    if (this.glow) this.glow.visible = visible;
    if (this.label) this.label.visible = visible && labelVisible;
  }
}
