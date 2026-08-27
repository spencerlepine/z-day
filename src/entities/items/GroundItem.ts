/**
 * GroundItem — instance of an item dropped on the map.
 *
 * Tracks world position, bobbing animation state, and lifetime countdown.
 * Sprite is added to worldContainer so it scrolls with the map.
 */
import { Graphics, Sprite } from 'pixi.js';

/**
 * Seconds a dropped item stays on the ground before despawning.
 *
 * Exported because the persisted copy of a drop (`gameStore.groundItems`) stores a wall-clock
 * spawn timestamp rather than a countdown — the remaining lifetime is derived from this same
 * constant on reload, so a drop can't outlive a refresh.
 */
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
  /**
   * Seconds left before this drop despawns. `Infinity` for a progression collectible, which is
   * how "never despawns" is expressed — no branch below has to know about the item class, and the
   * fade-out is skipped for free since `Infinity` never falls under `FADE_OUT_DURATION`.
   */
  lifetime: number;
  elapsed = 0;

  constructor(id: string, itemId: string, quantity: number, x: number, y: number, sprite: Sprite, lifetime = GROUND_ITEM_LIFETIME, glow: Graphics | null = null) {
    this.id = id;
    this.itemId = itemId;
    this.quantity = quantity;
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.sprite = sprite;
    this.glow = glow;
    this.lifetime = lifetime;
    sprite.x = x;
    sprite.y = y;
  }

  /**
   * Top-centre of the sprite, for the world tooltip that names this item. Read live so the
   * tooltip rides the bob rather than hovering over where the item started.
   */
  tooltipAnchor(): { x: number; y: number } {
    return { x: this.x + this.sprite.width / 2, y: this.sprite.y };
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
    if (this.lifetime <= FADE_OUT_DURATION) {
      const alpha = Math.max(0, this.lifetime / FADE_OUT_DURATION);
      this.sprite.alpha = alpha;
      if (this.glow) this.glow.alpha = alpha;
    }
    return this.lifetime <= 0;
  }

  /** Shows or hides the item's display parts (used by distance culling). */
  setVisible(visible: boolean): void {
    this.sprite.visible = visible;
    if (this.glow) this.glow.visible = visible;
  }
}
