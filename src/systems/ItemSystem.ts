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
import { Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { Action, Input } from '../components/Input';
import { debugRuntime, TILE_SIZE } from '../constants';
import { viewport } from './ViewportSystem';
import { Enemy } from '../entities/Enemy';
import { GroundItem } from '../entities/GroundItem';
import { ITEM_REGISTRY, resolveLoot } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { showWarningPopup } from '../ui/HudSlotBar';
import { InteractableSystem } from './InteractableSystem';
import { MapSystem } from './MapSystem';
import { isNearPlayer, playerCenter, reportObjectCounts } from './ObjectCulling';
import { PlacingSystem } from './PlacingSystem';
// Type-only: PlayerSystem reaches this module through InteractableSystem, so a value
// import would risk closing a cycle.
import type { PlayerSystem } from './PlayerSystem';
import { SoundSystem } from './SoundSystem';
import { spriteAtlas } from './SpriteAtlas';

/** Pixel radius around the player within which a ground item can be picked up. */
const PICKUP_RADIUS = 24;

/**
 * Seconds between pickups while the use key is held. Short enough that sweeping up a
 * pile feels instant, but non-zero so each item still gets its own pickup sound and
 * inventory event rather than all landing on one frame.
 */
const PICKUP_COOLDOWN = 0.1;

/** Outcome of a single pickup attempt, so the caller can drive hold-to-loot behaviour. */
enum PickupResult {
  PICKED_UP = 'picked_up',
  INVENTORY_FULL = 'inventory_full',
  NOTHING_IN_RANGE = 'nothing_in_range',
}

/** On-screen size (px) of a ground item sprite; also its footprint for overlap tests. */
const GROUND_ITEM_SIZE = 12;

/** Radius (world px) of the white glow circle drawn under each ground item. */
const LOOT_GLOW_RADIUS = 4;
const LOOT_GLOW_COLOR = 0xffffff;

/** Shared text style for the floating loot name labels. */
const LOOT_LABEL_STYLE = new TextStyle({
  fontFamily: 'monospace',
  fontSize: 6,
  fill: '#ffffff',
  stroke: { color: '#000000', width: 1 },
});

/**
 * Labels live inside the zoomed world container, so a bitmap rasterized at resolution 1
 * gets stretched and turns mushy. Rendering at the world zoom (times the display density)
 * makes the glyphs land on real device pixels instead of being upscaled.
 *
 * Read at label-creation time rather than module load because the zoom is viewport-derived
 * and changes on resize; a captured constant would rasterize for the wrong zoom.
 */
const lootLabelResolution = () => viewport.scale * (window.devicePixelRatio || 1);

/**
 * Drop scatter tuning. The first attempt fans drops out at `angleStep` radians apart
 * so a multi-item drop doesn't stack in one spot; if that lands on something solid,
 * up to `retryAttempts` fully random offsets are tried before giving up on the
 * entity's own center.
 */
const DROP_SCATTER = {
  angleStep: 2.4,
  angleJitter: 0.3,
  minRadius: 10,
  radiusJitter: 8,
  retryAttempts: 16,
  retryMinRadius: 8,
  retryRadiusJitter: 12,
};

const DROP_SOUND = '/sfx/manually-added/items/drop.wav';
const PICKUP_SOUND = '/sfx/manually-added/items/cloth-rustle.wav';
const PICKUP_FAILED_SOUND = '/sfx/manually-added/ui/action-blocked.wav';

export class ItemSystem {
  private groundItems: GroundItem[] = [];
  private worldContainer: Container;
  /** Top-most world layer for floating loot name labels. */
  private labelLayer: Container;
  private mapSystem: MapSystem;
  private input: Input;
  private soundSystem: SoundSystem;
  private nextId = 0;
  private pickupCooldown = 0;
  private _didPickupThisFrame = false;
  /** True while the current use-key hold has been grabbing loot, so other actions stay suppressed. */
  private holdClaimedByPickup = false;
  private _useKeyFreed = false;
  /** Set when a pickup failed for lack of space; cleared on key release to avoid warning spam. */
  private pickupBlocked = false;
  private textureCache = new Map<string, Texture>();
  private interactableSystem: InteractableSystem | null = null;
  private placingSystem: PlacingSystem | null = null;
  private playerSystem: PlayerSystem | null = null;

  constructor(worldContainer: Container, mapSystem: MapSystem, input: Input, soundSystem: SoundSystem, labelLayer: Container) {
    this.worldContainer = worldContainer;
    this.labelLayer = labelLayer;
    this.mapSystem = mapSystem;
    this.input = input;
    this.soundSystem = soundSystem;
  }

  setInteractableSystem(sys: InteractableSystem) { this.interactableSystem = sys; }
  setPlacingSystem(sys: PlacingSystem) { this.placingSystem = sys; }
  /** Injected only to play the interact pose when loot is picked up. */
  setPlayerSystem(sys: PlayerSystem) { this.playerSystem = sys; }
  get didPickupThisFrame() { return this._didPickupThisFrame; }

  /**
   * True while the use key is held and loot is still being collected. Other use-key
   * consumers (consume food, open doors) check this so a single hold that started as
   * "grab this pile" never spills over into an unintended interaction.
   */
  get pickupHoldActive() { return this.holdClaimedByPickup; }

  /**
   * One-shot pulse emitted on the frame a hold-to-pickup run empties the ground of
   * loot while the use key is still down. Interactables treat it like a fresh use
   * press, so the same hold that swept up a pile then opens the door behind it.
   */
  get useKeyFreed() { return this._useKeyFreed; }

  /**
   * True if there is loot the player could actually pick up right now. Returns false
   * once a pickup has failed for lack of space, so a full inventory doesn't lock the
   * player out of eating — which is what frees the space in the first place.
   */
  hasLootInRange(): boolean {
    if (this.pickupBlocked) return false;
    return this.findClosestInRange() !== null;
  }

  /** Ticks item lifetimes/bobbing and handles pickup input. */
  update(dt: number) {
    this._didPickupThisFrame = false;
    this._useKeyFreed = false;
    if (this.pickupCooldown > 0) this.pickupCooldown -= dt;

    const useHeld = this.input.isActive(Action.CONSUME);
    if (!useHeld) {
      this.holdClaimedByPickup = false;
      this.pickupBlocked = false;
      this.pickupCooldown = 0;
    }

    for (let i = this.groundItems.length - 1; i >= 0; i--) {
      const item = this.groundItems[i];
      const expired = item.update(dt);
      if (expired) {
        this.removeItemDisplay(item);
        this.groundItems.splice(i, 1);
      }
    }

    // Distance cull from the player (not the camera frustum — see ObjectCulling).
    const center = playerCenter();
    // Only the next pickup target gets a name label, so piles of loot stay readable.
    const labelled = this.findClosestInRange();
    let visibleCount = 0;
    for (const item of this.groundItems) {
      const visible = isNearPlayer(item.x + GROUND_ITEM_SIZE / 2, item.y + GROUND_ITEM_SIZE / 2, center);
      item.setVisible(visible, item === labelled);
      if (visible) visibleCount++;
    }
    reportObjectCounts('groundItems', visibleCount, this.groundItems.length);

    if (useHeld && this.pickupCooldown <= 0 && !this.pickupBlocked) {
      const result = this.tryPickup();
      if (result === PickupResult.PICKED_UP) {
        this.holdClaimedByPickup = true;
      } else if (result === PickupResult.INVENTORY_FULL) {
        // Stop retrying until the key is released, so the warning doesn't spam. The loot
        // is unobtainable, so hand the key on rather than letting it swallow every
        // interaction while the player stands on a pile they can't carry.
        this.pickupBlocked = true;
        this.holdClaimedByPickup = false;
        this._useKeyFreed = true;
      } else if (this.holdClaimedByPickup) {
        // The hold cleared every reachable item — hand the still-held key over to
        // whatever else wants it (doors, consumables) exactly once.
        this.holdClaimedByPickup = false;
        this._useKeyFreed = true;
      }
    }
  }

  /** Rolls a killed enemy's loot table and scatters the results around its corpse. */
  dropEnemyLoot(enemy: Enemy) {
    const drops = resolveLoot(enemy.typeName);
    if (drops.length === 0) return;

    const placed: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < drops.length; i++) {
      const pos = this.findValidDropPosition(enemy.centerX, enemy.centerY, i, placed);
      placed.push(pos);
      this.spawnGroundItem(drops[i].itemId, drops[i].quantity, pos.x, pos.y);
    }

    if (debugRuntime.overlayEnabled) {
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
    const placed: Array<{ x: number; y: number }> = [];

    for (let i = inventory.length - 1; i >= 0; i--) {
      const slot = inventory[i];
      const def = ITEM_REGISTRY[slot.itemId];
      if (!def || !def.droppable) continue;

      const pos = this.findValidDropPosition(cx, cy, dropped, placed);
      placed.push(pos);
      this.spawnGroundItem(slot.itemId, slot.quantity, pos.x, pos.y);
      debugRuntime.log(`[DEBUG] item drop: ${slot.itemId}`);
      dropped++;
    }

    if (dropped > 0) {
      state.dropAllDroppable();
      this.soundSystem.play(DROP_SOUND);
    }
  }

  /** Drops a specific item at a world position (manual drop, container loot). */
  spawnDrop(itemId: string, quantity: number, x: number, y: number) {
    debugRuntime.log(`[DEBUG] item drop: ${itemId}`);
    const pos = this.findValidDropPosition(x, y, 0, []);
    this.spawnGroundItem(itemId, quantity, pos.x, pos.y);
    this.soundSystem.play(DROP_SOUND);
  }

  /**
   * Drops several items at once, ringing them outwards so the *last* entry lands
   * closest to (x, y). Pickup always grabs the nearest item, so the caller puts the
   * item the player most likely wants back — the backpack whose removal evicted the
   * rest — at the end of the list rather than behind the pile it displaced.
   */
  spawnDropBatch(drops: Array<{ itemId: string; quantity: number }>, x: number, y: number) {
    const placed: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < drops.length; i++) {
      // Ring index counted from the end: the final drop gets the innermost ring.
      const ring = drops.length - 1 - i;
      const pos = this.findValidDropPosition(x, y, i, placed, ring * GROUND_ITEM_SIZE);
      placed.push(pos);
      this.spawnGroundItem(drops[i].itemId, drops[i].quantity, pos.x, pos.y);
      debugRuntime.log(`[DEBUG] item drop: ${drops[i].itemId}`);
    }
    if (drops.length > 0) this.soundSystem.play(DROP_SOUND);
  }

  /** Despawns every ground item — called on map transition, since drops don't persist. */
  clearAll() {
    for (const item of this.groundItems) {
      this.removeItemDisplay(item);
    }
    this.groundItems = [];
  }

  /** Removes a ground item's sprite, glow, and floating name label from the stage. */
  private removeItemDisplay(item: GroundItem) {
    this.worldContainer.removeChild(item.sprite);
    if (item.glow) this.worldContainer.removeChild(item.glow);
    if (item.label) this.labelLayer.removeChild(item.label);
  }

  /**
   * Picks up the closest item in range. On success the item auto-equips if the active
   * slot is empty; if the inventory is full the item stays on the ground and a warning
   * is shown.
   */
  private tryPickup(): PickupResult {
    const state = gameStore.getState();
    const closest = this.findClosestInRange();

    if (!closest) return PickupResult.NOTHING_IN_RANGE;

    this._didPickupThisFrame = true;
    this.pickupCooldown = PICKUP_COOLDOWN;
    const success = state.addToInventory(closest.itemId, closest.quantity);

    if (success) {
      debugRuntime.log(`[DEBUG] item pickup: ${closest.itemId} x${closest.quantity}`);
      this.removeItemDisplay(closest);
      this.groundItems.splice(this.groundItems.indexOf(closest), 1);
      this.soundSystem.play(PICKUP_SOUND);
      this.playerSystem?.playInteractAnimation();
      const updatedState = gameStore.getState();
      if (updatedState.equippedSlots[updatedState.activeSlotIndex] === null) {
        updatedState.equipToSlot(closest.itemId);
      }
      return PickupResult.PICKED_UP;
    }

    showWarningPopup('Inventory full');
    this.soundSystem.play(PICKUP_FAILED_SOUND);
    return PickupResult.INVENTORY_FULL;
  }

  /** Nearest ground item within `PICKUP_RADIUS` of the player, or null if none. */
  private findClosestInRange(): GroundItem | null {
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
    return closest;
  }

  private spawnGroundItem(itemId: string, quantity: number, x: number, y: number) {
    const texture = this.getOrCreateTexture(itemId);
    const sprite = new Sprite(texture);
    sprite.width = GROUND_ITEM_SIZE;
    sprite.height = GROUND_ITEM_SIZE;
    sprite.tint = 0xffffff;
    sprite.x = x;
    sprite.y = y;

    const glow = new Graphics();
    glow.circle(0, 0, LOOT_GLOW_RADIUS).stroke({ color: LOOT_GLOW_COLOR, width: 0.75, alpha: 0.8 });
    glow.x = x + GROUND_ITEM_SIZE / 2;
    glow.y = y + GROUND_ITEM_SIZE / 2;
    this.worldContainer.addChild(glow);
    this.worldContainer.addChild(sprite);

    // Floating white name label, anchored just above and to the right of the item.
    const def = ITEM_REGISTRY[itemId];
    const label = new Text({
      text: def?.name ?? itemId,
      style: LOOT_LABEL_STYLE,
      resolution: lootLabelResolution(),
    });
    label.anchor.set(0, 1);
    this.labelLayer.addChild(label);

    const id = `ground_item_${this.nextId++}`;
    const groundItem = new GroundItem(id, itemId, quantity, x, y, sprite, undefined, glow, label);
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
   * always reachable. `index` fans successive drops from the same source apart, and
   * `extraRadius` pushes a drop further out so callers can order a pile by distance.
   * Falls back to the exact source point if every attempt is blocked.
   */
  private findValidDropPosition(cx: number, cy: number, index: number, placed: Array<{ x: number; y: number }>, extraRadius = 0): { x: number; y: number } {
    const angle = (index * DROP_SCATTER.angleStep) + Math.random() * DROP_SCATTER.angleJitter;
    const radius = DROP_SCATTER.minRadius + extraRadius + Math.random() * DROP_SCATTER.radiusJitter;
    const candidate = {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };

    if (!this.isDropBlocked(candidate.x, candidate.y, placed)) {
      return candidate;
    }

    for (let attempt = 0; attempt < DROP_SCATTER.retryAttempts; attempt++) {
      const retryAngle = Math.random() * Math.PI * 2;
      const retryRadius = DROP_SCATTER.retryMinRadius + Math.random() * DROP_SCATTER.retryRadiusJitter;
      const retryX = cx + Math.cos(retryAngle) * retryRadius;
      const retryY = cy + Math.sin(retryAngle) * retryRadius;
      if (!this.isDropBlocked(retryX, retryY, placed)) {
        return { x: retryX, y: retryY };
      }
    }

    return { x: cx, y: cy };
  }

  /**
   * Tests whether a candidate drop position is occupied by a wall, interactable,
   * placed object, or a ground item that was already placed in this batch.
   */
  private isDropBlocked(x: number, y: number, placed: Array<{ x: number; y: number }>): boolean {
    const size = GROUND_ITEM_SIZE;
    const half = size / 2;
    // Check all four corners AND four edge midpoints so items that straddle a wall
    // at their centre-edge are caught even when the corners themselves clear.
    if (this.isTileSolidAt(x, y)
      || this.isTileSolidAt(x + size, y)
      || this.isTileSolidAt(x, y + size)
      || this.isTileSolidAt(x + size, y + size)
      || this.isTileSolidAt(x + half, y)
      || this.isTileSolidAt(x + half, y + size)
      || this.isTileSolidAt(x, y + half)
      || this.isTileSolidAt(x + size, y + half)) return true;

    const colliders = [
      ...(this.interactableSystem?.getColliders() ?? []),
      ...(this.placingSystem?.getColliders() ?? []),
    ];
    for (const c of colliders) {
      if (x + size > c.x && x < c.x + c.width && y + size > c.y && y < c.y + c.height) return true;
    }

    // Also reject positions that would overlap an already-placed item in this batch.
    for (const p of placed) {
      if (Math.abs(x - p.x) < size && Math.abs(y - p.y) < size) return true;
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
