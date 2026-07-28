/**
 * ItemSystem — ground item spawning, pickup, consume, drop, and despawn logic.
 *
 * Manages ephemeral ground items (not persisted). Handles:
 *  - Enemy death loot drops (loot table roll)
 *  - Player death drops (droppable items from inventory)
 *  - Pickup on the use key — closest item within PICKUP_RADIUS
 *  - Bobbing animation and lifetime despawn (see GroundItem)
 *  - Map transition cleanup
 *
 * Drops are scattered to positions that don't overlap walls or solid objects, so
 * loot never lands somewhere unreachable.
 *
 * Sprite loading is lazy: an item spawns with whatever texture is already cached
 * (falling back to a white square) and swaps in the real one when it resolves.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { spriteAtlas } from './SpriteAtlas';
import { GroundItem } from '../entities/GroundItem';
import { ITEM_REGISTRY, resolveLoot } from '../entities/ItemRegistry';
import { MapSystem } from './MapSystem';
import { Action, Input } from '../components/Input';
import { SoundSystem } from './SoundSystem';
import { gameStore } from '../state/gameStore';
import { Enemy } from '../entities/Enemy';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { DEBUG_MODE, TILE_SIZE } from '../constants';
import { showWarningPopup } from '../ui/HudSlotBar';
import { InteractableSystem } from './InteractableSystem';
import { PlacingSystem } from './PlacingSystem';

/** Pixel radius around the player within which a ground item can be picked up. */
const PICKUP_RADIUS = 24;

/** Seconds between pickups, so holding the use key grabs items one at a time. */
const PICKUP_COOLDOWN = 0.2;

/** On-screen size (px) of a ground item sprite; also its footprint for overlap tests. */
const GROUND_ITEM_SIZE = 12;

/**
 * Drop scatter tuning. The first attempt fans drops out at `angleStep` radians apart
 * so a multi-item drop doesn't stack in one spot; if that lands on something solid,
 * up to `retryAttempts` fully random offsets are tried before giving up on the
 * entity's own center.
 */
const DROP_SCATTER = {
  angleStep: 2.4,
  angleJitter: 0.8,
  minRadius: 8,
  radiusJitter: 10,
  retryAttempts: 8,
  retryMinRadius: 6,
  retryRadiusJitter: 12,
};

const DROP_SOUND = '/sfx/inventory/item-drop.wav';
const PICKUP_SOUND = '/sfx/inventory/cloth.wav';
const PICKUP_FAILED_SOUND = '/sfx/interface/interface2.wav';

export class ItemSystem {
  private groundItems: GroundItem[] = [];
  private worldContainer: Container;
  private mapSystem: MapSystem;
  private input: Input;
  private soundSystem: SoundSystem;
  private nextId = 0;
  private pickupCooldown = 0;
  private _didPickupThisFrame = false;
  private textureCache = new Map<string, Texture>();
  private interactableSystem: InteractableSystem | null = null;
  private placingSystem: PlacingSystem | null = null;

  constructor(worldContainer: Container, mapSystem: MapSystem, input: Input, soundSystem: SoundSystem) {
    this.worldContainer = worldContainer;
    this.mapSystem = mapSystem;
    this.input = input;
    this.soundSystem = soundSystem;
  }

  setInteractableSystem(sys: InteractableSystem) { this.interactableSystem = sys; }
  setPlacingSystem(sys: PlacingSystem) { this.placingSystem = sys; }
  get didPickupThisFrame() { return this._didPickupThisFrame; }

  /** Ticks item lifetimes/bobbing and handles pickup input. */
  update(dt: number) {
    this._didPickupThisFrame = false;
    if (this.pickupCooldown > 0) this.pickupCooldown -= dt;

    for (let i = this.groundItems.length - 1; i >= 0; i--) {
      const item = this.groundItems[i];
      const expired = item.update(dt);
      if (expired) {
        this.worldContainer.removeChild(item.sprite);
        this.groundItems.splice(i, 1);
      }
    }

    if (this.input.isActive(Action.CONSUME) && this.pickupCooldown <= 0) {
      this.tryPickup();
    }

  }

  /** Rolls a killed enemy's loot table and scatters the results around its corpse. */
  dropEnemyLoot(enemy: Enemy) {
    const drops = resolveLoot(enemy.typeName);
    if (drops.length === 0) return;

    for (let i = 0; i < drops.length; i++) {
      const pos = this.findValidDropPosition(enemy.centerX, enemy.centerY, i);
      this.spawnGroundItem(drops[i].itemId, drops[i].quantity, pos.x, pos.y);
    }

    if (DEBUG_MODE) {
      const tileX = Math.floor(enemy.centerX / TILE_SIZE);
      const tileY = Math.floor(enemy.centerY / TILE_SIZE);
      const summary = drops.map(d => `${d.itemId}x${d.quantity}`).join(', ');
      console.log(`[DEBUG] loot dropped: ${summary} at tile:(${tileX},${tileY})`);
    }

    this.soundSystem.play(DROP_SOUND);
  }

  /**
   * Scatters every droppable inventory item around the player, then clears them from
   * the store. Called on death — non-droppable items (e.g. the crowbar) are kept.
   */
  dropPlayerItems() {
    const state = gameStore.getState();
    const inventory = state.inventory;
    const playerPos = state.playerPosition;
    const cx = playerPos.x + PLAYER_STATS.hitboxW / 2;
    const cy = playerPos.y + PLAYER_STATS.hitboxH / 2;
    let dropped = 0;

    for (let i = inventory.length - 1; i >= 0; i--) {
      const slot = inventory[i];
      const def = ITEM_REGISTRY[slot.itemId];
      if (!def || !def.droppable) continue;

      const pos = this.findValidDropPosition(cx, cy, dropped);
      this.spawnGroundItem(slot.itemId, slot.quantity, pos.x, pos.y);
      if (DEBUG_MODE) console.log(`[DEBUG] item drop: ${slot.itemId}`);
      dropped++;
    }

    if (dropped > 0) {
      state.dropAllDroppable();
      this.soundSystem.play(DROP_SOUND);
    }
  }

  /** Drops a specific item at a world position (manual drop, container loot). */
  spawnDrop(itemId: string, quantity: number, x: number, y: number) {
    if (DEBUG_MODE) console.log(`[DEBUG] item drop: ${itemId}`);
    const pos = this.findValidDropPosition(x, y, 0);
    this.spawnGroundItem(itemId, quantity, pos.x, pos.y);
    this.soundSystem.play(DROP_SOUND);
  }

  /** Despawns every ground item — called on map transition, since drops don't persist. */
  clearAll() {
    for (const item of this.groundItems) {
      this.worldContainer.removeChild(item.sprite);
    }
    this.groundItems = [];
  }

  /**
   * Picks up the closest item in range. On success the item auto-equips if the active
   * slot is empty; if the inventory is full the item stays on the ground and a warning
   * is shown.
   */
  private tryPickup() {
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    let closest: GroundItem | null = null;
    let closestDist = Infinity;

    for (const item of this.groundItems) {
      const dx = item.x - playerCX;
      const dy = item.y - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= PICKUP_RADIUS && dist < closestDist) {
        closest = item;
        closestDist = dist;
      }
    }

    if (!closest) return;

    this._didPickupThisFrame = true;
    this.pickupCooldown = PICKUP_COOLDOWN;
    const success = state.addToInventory(closest.itemId, closest.quantity);

    if (success) {
      if (DEBUG_MODE) {
        console.log(`[DEBUG] item pickup: ${closest.itemId} x${closest.quantity}`);
      }
      this.worldContainer.removeChild(closest.sprite);
      this.groundItems.splice(this.groundItems.indexOf(closest), 1);
      this.soundSystem.play(PICKUP_SOUND);
      const updatedState = gameStore.getState();
      if (updatedState.equippedSlots[updatedState.activeSlotIndex] === null) {
        updatedState.equipToSlot(closest.itemId);
      }
    } else {
      showWarningPopup('Inventory full');
      this.soundSystem.play(PICKUP_FAILED_SOUND);
    }
  }

  private spawnGroundItem(itemId: string, quantity: number, x: number, y: number) {
    const texture = this.getOrCreateTexture(itemId);
    const sprite = new Sprite(texture);
    sprite.width = GROUND_ITEM_SIZE;
    sprite.height = GROUND_ITEM_SIZE;
    sprite.tint = 0xffffff;
    sprite.x = x;
    sprite.y = y;
    this.worldContainer.addChild(sprite);

    const id = `ground_item_${this.nextId++}`;
    const groundItem = new GroundItem(id, itemId, quantity, x, y, sprite);
    this.groundItems.push(groundItem);

    this.tryLoadRealTexture(itemId, sprite);
  }

  private getOrCreateTexture(itemId: string): Texture {
    const cached = this.textureCache.get(itemId);
    if (cached) return cached;
    const def = ITEM_REGISTRY[itemId];
    if (def) {
      const tex = spriteAtlas.getTexture(def.sprite);
      if (tex) {
        this.textureCache.set(itemId, tex);
        return tex;
      }
    }
    return Texture.WHITE;
  }

  private async tryLoadRealTexture(itemId: string, sprite: Sprite) {
    const def = ITEM_REGISTRY[itemId];
    if (!def) return;

    const texture = await spriteAtlas.getTextureAsync(def.sprite);
    if (texture) {
      this.textureCache.set(itemId, texture);
      sprite.texture = texture;
    }
  }

  /**
   * Picks a spot near (cx, cy) that isn't inside a wall or solid object, so loot is
   * always reachable. `index` fans successive drops from the same source apart.
   * Falls back to the exact source point if every attempt is blocked.
   */
  private findValidDropPosition(cx: number, cy: number, index: number): { x: number; y: number } {
    const angle = (index * DROP_SCATTER.angleStep) + Math.random() * DROP_SCATTER.angleJitter;
    const radius = DROP_SCATTER.minRadius + Math.random() * DROP_SCATTER.radiusJitter;
    const candidate = {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };

    if (!this.isDropOverlappingSolid(candidate.x, candidate.y)) {
      return candidate;
    }

    for (let attempt = 0; attempt < DROP_SCATTER.retryAttempts; attempt++) {
      const retryAngle = Math.random() * Math.PI * 2;
      const retryRadius = DROP_SCATTER.retryMinRadius + Math.random() * DROP_SCATTER.retryRadiusJitter;
      const retryX = cx + Math.cos(retryAngle) * retryRadius;
      const retryY = cy + Math.sin(retryAngle) * retryRadius;
      if (!this.isDropOverlappingSolid(retryX, retryY)) {
        return { x: retryX, y: retryY };
      }
    }

    return { x: cx, y: cy };
  }

  /** Tests all four corners of the item's footprint against tiles and entity colliders. */
  private isDropOverlappingSolid(x: number, y: number): boolean {
    const size = GROUND_ITEM_SIZE;
    if (this.isTileSolidAt(x, y)
      || this.isTileSolidAt(x + size, y)
      || this.isTileSolidAt(x, y + size)
      || this.isTileSolidAt(x + size, y + size)) return true;

    const colliders = [
      ...(this.interactableSystem?.getColliders() ?? []),
      ...(this.placingSystem?.getColliders() ?? []),
    ];
    for (const c of colliders) {
      if (x + size > c.x && x < c.x + c.width && y + size > c.y && y < c.y + c.height) return true;
    }
    return false;
  }

  private isTileSolidAt(x: number, y: number): boolean {
    const chunk = this.mapSystem.getChunk(gameStore.getState().currentMap);
    if (!chunk) return false;
    const col = Math.floor(x / TILE_SIZE);
    const row = Math.floor(y / TILE_SIZE);
    if (col < 0 || row < 0 || col >= chunk.width || row >= chunk.height) return true;
    const idx = row * chunk.width + col;
    for (const layer of chunk.layers) {
      if (layer.data[idx] && this.mapSystem.isTileSolid(layer.data[idx])) return true;
    }
    return false;
  }

}
