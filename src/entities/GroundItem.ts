/**
 * GroundItem — instance of an item dropped on the map.
 *
 * Tracks world position, bobbing animation state, and lifetime countdown.
 * Sprite is added to worldContainer so it scrolls with the map.
 */
import { Sprite } from 'pixi.js';

export class GroundItem {
  id: string;
  itemId: string;
  quantity: number;
  x: number;
  y: number;
  baseY: number;
  sprite: Sprite;
  lifetime: number;
  elapsed = 0;

  constructor(id: string, itemId: string, quantity: number, x: number, y: number, sprite: Sprite, lifetime = 30) {
    this.id = id;
    this.itemId = itemId;
    this.quantity = quantity;
    this.x = x;
    this.y = y;
    this.baseY = y;
    this.sprite = sprite;
    this.lifetime = lifetime;
    sprite.x = x;
    sprite.y = y;
  }

  update(dt: number): boolean {
    this.elapsed += dt;
    this.lifetime -= dt;
    this.sprite.y = this.baseY + Math.sin(this.elapsed * 3) * 1.5;
    if (this.lifetime <= 3) {
      this.sprite.alpha = Math.max(0, this.lifetime / 3);
    }
    return this.lifetime <= 0;
  }
}
