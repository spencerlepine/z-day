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
import { Container, Sprite, Texture, Assets } from 'pixi.js';
import { GroundItem } from '../entities/GroundItem';
import { ITEM_REGISTRY, ENEMY_LOOT_TABLES } from '../entities/ItemRegistry';
import { MapSystem } from './MapSystem';
import { Input } from '../components/Input';
import { SoundSystem } from './SoundSystem';
import { gameStore } from '../state/gameStore';
import { Enemy } from '../entities/Enemy';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { TILE_SIZE } from '../constants';

const PICKUP_RADIUS = 24;
const PICKUP_COOLDOWN = 0.2;
const CONSUME_COOLDOWN = 0.5;

const ITEM_COLORS: Record<string, number> = {
  crowbar: 0x888888,
  bread: 0xdda855,
  ammo: 0xcccc33,
  barbwire: 0x666666,
  shotgun: 0x554433,
  pistol: 0x333333,
  grenade: 0x336633,
  molotov: 0xff6633,
  doorKey: 0xffdd00,
  fuelCan: 0xcc3333,
  syringe: 0x33cccc,
  c4: 0xff3333,
};

export class ItemSystem {
  private groundItems: GroundItem[] = [];
  private worldContainer: Container;
  private mapSystem: MapSystem;
  private input: Input;
  private soundSystem: SoundSystem;
  private nextId = 0;
  private pickupCooldown = 0;
  private consumeCooldown = 0;
  private textureCache = new Map<string, Texture>();

  constructor(worldContainer: Container, mapSystem: MapSystem, input: Input, soundSystem: SoundSystem) {
    this.worldContainer = worldContainer;
    this.mapSystem = mapSystem;
    this.input = input;
    this.soundSystem = soundSystem;
  }

  update(dt: number) {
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

    if (this.input.isActive('back') && this.pickupCooldown <= 0) {
      this.tryPickup();
    }

    if (this.input.isActive('consume') && this.consumeCooldown <= 0) {
      this.tryConsume();
    }
  }

  dropEnemyLoot(enemy: Enemy) {
    const lootTable = ENEMY_LOOT_TABLES[enemy.typeName];
    if (!lootTable) return;

    let dropped = 0;
    for (const entry of lootTable) {
      if (Math.random() < entry.chance) {
        const qty = this.randomInt(entry.minQuantity, entry.maxQuantity);
        const pos = this.findValidDropPosition(enemy.centerX, enemy.centerY, dropped);
        this.spawnGroundItem(entry.itemId, qty, pos.x, pos.y);
        dropped++;
      }
    }

    if (dropped > 0) {
      this.soundSystem.play('/sfx/inventory/wood-small.wav');
    }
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
      dropped++;
    }

    if (dropped > 0) {
      state.dropAllDroppable();
      this.soundSystem.play('/sfx/inventory/wood-small.wav');
    }
  }

  spawnDrop(itemId: string, quantity: number, x: number, y: number) {
    const pos = this.findValidDropPosition(x, y, 0);
    this.spawnGroundItem(itemId, quantity, pos.x, pos.y);
    this.soundSystem.play('/sfx/inventory/wood-small.wav');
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

    this.pickupCooldown = PICKUP_COOLDOWN;
    const success = state.addToInventory(closest.itemId, closest.quantity);

    if (success) {
      this.worldContainer.removeChild(closest.sprite);
      this.groundItems.splice(this.groundItems.indexOf(closest), 1);
      this.soundSystem.play('/sfx/inventory/cloth.wav');
    } else {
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

    this.soundSystem.play('/sfx/inventory/bottle.wav');
  }

  private spawnGroundItem(itemId: string, quantity: number, x: number, y: number) {
    const texture = this.getOrCreateTexture(itemId);
    const sprite = new Sprite(texture);
    sprite.width = 8;
    sprite.height = 8;
    sprite.tint = ITEM_COLORS[itemId] ?? 0xffffff;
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
    return Texture.WHITE;
  }

  private async tryLoadRealTexture(itemId: string, sprite: Sprite) {
    const def = ITEM_REGISTRY[itemId];
    if (!def) return;

    try {
      const texture = await Assets.load(def.sprite);
      if (texture && texture !== Texture.EMPTY) {
        this.textureCache.set(itemId, texture);
        sprite.texture = texture;
      }
    } catch {
      // fallback placeholder already set
    }
  }

  private findValidDropPosition(cx: number, cy: number, index: number): { x: number; y: number } {
    const angle = (index * 2.4) + Math.random() * 0.8;
    const radius = 8 + Math.random() * 10;
    const candidate = {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };

    if (!this.isTileSolidAt(candidate.x, candidate.y)) {
      return candidate;
    }

    for (let attempt = 0; attempt < 6; attempt++) {
      const a = Math.random() * Math.PI * 2;
      const r = 6 + Math.random() * 12;
      const tryX = cx + Math.cos(a) * r;
      const tryY = cy + Math.sin(a) * r;
      if (!this.isTileSolidAt(tryX, tryY)) {
        return { x: tryX, y: tryY };
      }
    }

    return { x: cx, y: cy };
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
