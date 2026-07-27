/**
 * ItemSystem — ground item spawning, pickup, consume, drop, and despawn logic.
 *
 * Manages ephemeral ground items (not persisted). Handles:
 *  - Enemy death loot drops (loot table roll)
 *  - Player death drops (droppable items from inventory)
 *  - Pickup via E key (closest item within radius, cooldown 0.2s)
 *  - Consume via F key (first consumable in inventory, cooldown 0.5s)
 *  - Bobbing animation and lifetime despawn (30s)
 *  - Map transition cleanup
 *
 * Sprite loading is lazy with fallback colored rectangles.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { spriteAtlas } from './SpriteAtlas';
import { GroundItem } from '../entities/GroundItem';
import { ITEM_REGISTRY, resolveLoot } from '../entities/ItemRegistry';
import { MapSystem } from './MapSystem';
import { Input } from '../components/Input';
import { SoundSystem } from './SoundSystem';
import { gameStore } from '../state/gameStore';
import { Enemy } from '../entities/Enemy';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { DEBUG_MODE, TILE_SIZE } from '../constants';
import { showWarningPopup } from '../ui/HudSlotBar';
import { InteractableSystem } from './InteractableSystem';
import { PlacingSystem } from './PlacingSystem';

const PICKUP_RADIUS = 24;
const PICKUP_COOLDOWN = 0.2;
const CONSUME_COOLDOWN = 0.5;

export class ItemSystem {
  private groundItems: GroundItem[] = [];
  private worldContainer: Container;
  private mapSystem: MapSystem;
  private input: Input;
  private soundSystem: SoundSystem;
  private nextId = 0;
  private pickupCooldown = 0;
  private consumeCooldown = 0;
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

  update(dt: number) {
    this._didPickupThisFrame = false;
    if (this.pickupCooldown > 0) this.pickupCooldown -= dt;
    if (this.consumeCooldown > 0) this.consumeCooldown -= dt;

    for (let i = this.groundItems.length - 1; i >= 0; i--) {
      const item = this.groundItems[i];
      const expired = item.update(dt);
      if (expired) {
        this.worldContainer.removeChild(item.sprite);
        this.groundItems.splice(i, 1);
      }
    }

    if (this.input.isActive('consume') && this.pickupCooldown <= 0) {
      this.tryPickup();
    }

  }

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

    this.soundSystem.play('/sfx/inventory/item-drop.wav');
  }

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
      this.soundSystem.play('/sfx/inventory/item-drop.wav');
    }
  }

  spawnDrop(itemId: string, quantity: number, x: number, y: number) {
    if (DEBUG_MODE) console.log(`[DEBUG] item drop: ${itemId}`);
    const pos = this.findValidDropPosition(x, y, 0);
    this.spawnGroundItem(itemId, quantity, pos.x, pos.y);
    this.soundSystem.play('/sfx/inventory/item-drop.wav');
  }

  clearAll() {
    for (const item of this.groundItems) {
      this.worldContainer.removeChild(item.sprite);
    }
    this.groundItems = [];
  }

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
      this.soundSystem.play('/sfx/inventory/cloth.wav');
      const updatedState = gameStore.getState();
      if (updatedState.equippedSlots[updatedState.activeSlotIndex] === null) {
        updatedState.equipToSlot(closest.itemId);
      }
    } else {
      showWarningPopup('Inventory full');
      this.soundSystem.play('/sfx/interface/interface2.wav');
    }
  }

  private tryConsume() {
    const state = gameStore.getState();
    const equippedItemId = state.equippedSlots[state.activeSlotIndex];

    let targetItemId: string | null = null;

    if (equippedItemId) {
      const def = ITEM_REGISTRY[equippedItemId];
      if (def?.consumable && state.inventory.some((s) => s.itemId === equippedItemId)) {
        targetItemId = equippedItemId;
      }
    }

    if (!targetItemId) {
      const slot = state.inventory.find((s) => {
        const def = ITEM_REGISTRY[s.itemId];
        return def && def.consumable;
      });
      if (slot) targetItemId = slot.itemId;
    }

    if (!targetItemId) return;

    this.consumeCooldown = CONSUME_COOLDOWN;
    const def = ITEM_REGISTRY[targetItemId];

    const consumed = state.consumeItem(targetItemId);
    if (!consumed) return;

    if (def.metadata?.healAmount) {
      state.modifyHealth(def.metadata.healAmount);
    }

    if (!state.inventory.some((s) => s.itemId === targetItemId)) {
      const slots = [...state.equippedSlots];
      let changed = false;
      for (let i = 0; i < slots.length; i++) {
        if (slots[i] === targetItemId) { slots[i] = null; changed = true; }
      }
      if (changed) gameStore.setState({ equippedSlots: slots });
    }

    this.soundSystem.play(def.metadata?._consumeSound || '/sfx/inventory/bottle.wav');
  }

  private spawnGroundItem(itemId: string, quantity: number, x: number, y: number) {
    const texture = this.getOrCreateTexture(itemId);
    const sprite = new Sprite(texture);
    sprite.width = 12;
    sprite.height = 12;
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

  private findValidDropPosition(cx: number, cy: number, index: number): { x: number; y: number } {
    const angle = (index * 2.4) + Math.random() * 0.8;
    const radius = 8 + Math.random() * 10;
    const candidate = {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };

    if (!this.isDropOverlappingSolid(candidate.x, candidate.y)) {
      return candidate;
    }

    for (let attempt = 0; attempt < 8; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = 6 + Math.random() * 12;
      const tryX = cx + Math.cos(a) * r;
      const tryY = cy + Math.sin(a) * r;
      if (!this.isDropOverlappingSolid(tryX, tryY)) {
        return { x: tryX, y: tryY };
      }
    }

    return { x: cx, y: cy };
  }

  private isDropOverlappingSolid(x: number, y: number): boolean {
    const size = 12;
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

  private randomInt(min: number, max: number): number {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
}
