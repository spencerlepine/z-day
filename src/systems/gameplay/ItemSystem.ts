/**
 * ItemSystem — ground item spawning, pickup, consume, drop, and despawn logic.
 *
 * Handles:
 *  - Enemy death loot drops (loot table roll)
 *  - Player death drops (droppable items from inventory)
 *  - Pickup on the use key — closest item within PICKUP_RADIUS
 *  - Bobbing animation and lifetime despawn (see GroundItem)
 *  - Map transition cleanup
 *
 * **Drops survive a reload.** Every spawn is mirrored into `globalStore.groundItems` under the map
 * it landed on, and `spawnForChunk` puts them back on entry with whatever is left of their 30s
 * lifetime — so a refresh no longer silently eats the loot a kill just dropped. Store writes are
 * batched to one per frame (`flushPendingPersist`), since a loot roll spawns several items at
 * once and the store is backed by IndexedDB.
 *
 * Drops are scattered to positions that don't overlap walls or solid objects, so
 * loot never lands somewhere unreachable.
 *
 * Sprite loading is lazy: an item spawns with whatever texture is already cached
 * (falling back to a white square) and swaps in the real one when it resolves.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { CollisionWorld } from '../../components/CollisionWorld';
import { Action, Input, InputMode } from '../../components/Input';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { PickupSource } from '../../contract/Categories';
import { ContractEventType, emit } from '../../contract/Events';
import { itemContractCategoryOf } from '../../entities/ContractContent';
import { Enemy } from '../../entities/actors/Enemy';
import { GROUND_ITEM_LIFETIME, GroundItem } from '../../entities/items/GroundItem';
import { isCollectible, ITEM_REGISTRY, type LootDrop, resolveLoot } from '../../entities/items/ItemRegistry';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';
import { getWorldClock, globalStore, type GroundItemSave } from '../../state/globalStore';
import { showWarningPopup } from '../../ui/components/Popups';
import { UI_THEME } from '../../ui/styles/SharedStyles';
import { MapSystem } from '../world/MapSystem';
import { isNearPlayer, playerCenter, reportObjectCounts } from '../world/ObjectCulling';
// Type-only: PlayerSystem reaches this module through InteractableSystem, so a value
// import would risk closing a cycle.
import type { PlayerSystem } from '../actors/PlayerSystem';
import { SoundSystem } from '../audio/SoundSystem';
import { spriteAtlas } from '../render/SpriteAtlas';
import { getLootRaysTexture } from '../render/LootRays';
import { createOutlineTexture, OUTLINE_COLOR } from '../render/SpriteOutline';
import { simRandom } from '../../Rng';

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

/**
 * The outline traced around every ground item so loot reads against any floor. Generated from the
 * art's alpha at runtime (see SpriteOutline) — never painted into the art. The width is one pixel
 * of the 16px base art, whatever resolution an item's sheet actually is.
 */
const LOOT_OUTLINE_COLOR = OUTLINE_COLOR;
const LOOT_OUTLINE_WIDTH = 1 / 16;
/**
 * The outline is traced white and tinted down to this gray at rest; only the item a use press
 * would pick up shows it white — that highlight is the loot's whole prompt.
 */
const LOOT_OUTLINE_IDLE_TINT = UI_THEME.textDim;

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

/**
 * Magnetic-pull pickup effect. On a successful pickup the item leaves `groundItems`
 * immediately — so it can't be looted twice or keep its tooltip — but its sprite is
 * kept for `duration` seconds while it slides toward the player and fades out.
 * Travel is clamped to `maxTravelTiles`, so an item the player is already standing
 * on doesn't move at all; it just fades.
 */
const PICKUP_PULL = {
  duration: 0.075,
  maxTravelTiles: 0.25,
};

const DROP_SOUND = '/sfx/items/drop.ogg';
const PICKUP_SOUND = '/sfx/items/pickup.ogg';
const PICKUP_FAILED_SOUND = '/sfx/ui/blocked.ogg';

export class ItemSystem {
  private groundItems: GroundItem[] = [];
  /** Sprites of already-collected items, still sliding toward the player (see PICKUP_PULL). */
  private pullingItems: Array<{
    sprite: Sprite;
    outline: Sprite;
    rays: Sprite | null;
    fromX: number;
    fromY: number;
    dx: number;
    dy: number;
    elapsed: number;
  }> = [];
  private worldContainer: Container;
  private mapSystem: MapSystem;
  private collisionWorld: CollisionWorld;
  private input: Input;
  private soundSystem: SoundSystem;
  private nextId = 0;
  private pickupCooldown = 0;
  private onPickup: ((itemId: string, quantity: number) => void) | null = null;
  private _didPickupThisFrame = false;
  /** True while the current use-key hold has been grabbing loot, so other actions stay suppressed. */
  private holdClaimedByPickup = false;
  private _useKeyFreed = false;
  /** Set when a pickup failed for lack of space; cleared on key release to avoid warning spam. */
  private pickupBlocked = false;
  private textureCache = new Map<string, Texture>();
  /** Per item, its outline silhouette — or null where the art's pixels couldn't be read. */
  private outlineCache = new Map<string, Texture | null>();
  /**
   * Drops spawned this frame, not yet written to the store. Batched because a loot roll or a
   * death drop spawns several items in one frame and the store is backed by IndexedDB — one
   * write per frame instead of one per item. Flushed from `update`, and from `clearAll` so a
   * drop made on the last frame before a transition isn't lost.
   */
  private pendingPersist: Array<{ mapId: string; record: GroundItemSave }> = [];
  private playerSystem: PlayerSystem | null = null;
  /**
   * Ids of ground items the player put down this session, so re-picking one is never a first
   * collection (`GroundItem.playerDropped`). Kept across `clearAll`, since walking out of the room
   * and back must not launder a drop. Runtime only and never persisted: a reload forgets it, which
   * an AI episode — one run, no reloads — never does.
   */
  private playerDroppedIds = new Set<string>();

  constructor(worldContainer: Container, mapSystem: MapSystem, collisionWorld: CollisionWorld, input: Input, soundSystem: SoundSystem) {
    this.worldContainer = worldContainer;
    this.mapSystem = mapSystem;
    this.collisionWorld = collisionWorld;
    this.input = input;
    this.soundSystem = soundSystem;
  }

  /** Injected only to play the interact pose when loot is picked up. */
  setPlayerSystem(sys: PlayerSystem) { this.playerSystem = sys; }
  /** Called with each successful pickup, for the HUD's pickup log. */
  setOnPickup(cb: (itemId: string, quantity: number) => void) { this.onPickup = cb; }
  get didPickupThisFrame() { return this._didPickupThisFrame; }
  /** The live ground items, for the AI contract's observation. Read-only. */
  getGroundItems(): readonly GroundItem[] { return this.groundItems; }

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
    return this.getPickupTarget() !== null;
  }

  /**
   * The item a use press would actually pick up, or null. Exposed — rather than just the
   * boolean above — so the interaction prompt can name it and anchor over it without
   * repeating the proximity search.
   */
  getPickupTarget(): GroundItem | null {
    if (this.pickupBlocked) return null;
    return this.findClosestInRange();
  }

  /** Ticks item lifetimes/bobbing and handles pickup input. */
  update(dt: number) {
    this._didPickupThisFrame = false;
    this._useKeyFreed = false;
    if (this.pickupCooldown > 0) this.pickupCooldown -= dt;

    // Mounted, the use key is the gun's dismount, so it never sweeps up loot underfoot.
    const useHeld = this.input.getMode() !== InputMode.MOUNTED && this.input.isActive(Action.CONSUME);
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

    this.updatePickupPulls(dt);
    // After the expiry sweep above, so a drop that spawned and died on the same frame is never
    // written — and before pickup, so an item can't be looted out of the batch it's waiting in.
    this.flushPendingPersist();

    // Distance cull from the player (not the camera frustum — see ObjectCulling).
    const center = playerCenter();
    let visibleCount = 0;
    for (const item of this.groundItems) {
      const visible = isNearPlayer(item.x + GROUND_ITEM_SIZE / 2, item.y + GROUND_ITEM_SIZE / 2, center);
      item.setVisible(visible);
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

    // After pickup, so the highlight moves to the next item the same frame one is taken.
    const target = this.getPickupTarget();
    for (const item of this.groundItems) {
      item.outline.tint = item === target ? LOOT_OUTLINE_COLOR : LOOT_OUTLINE_IDLE_TINT;
    }
  }

  /** Rolls a killed enemy's loot table and scatters the results around its corpse. */
  dropEnemyLoot(enemy: Enemy) {
    this.dropLoot(resolveLoot(enemy.typeName), enemy.centerX, enemy.centerY);
  }

  /** Scatters already-rolled drops around a world point — the shared half of every kill's loot. */
  dropLoot(drops: LootDrop[], centerX: number, centerY: number) {
    if (drops.length === 0) return;

    const placed: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < drops.length; i++) {
      const pos = this.findValidDropPosition(centerX, centerY, i, placed);
      placed.push(pos);
      this.spawnGroundItem(drops[i].itemId, drops[i].quantity, pos.x, pos.y);
    }

    if (debugRuntime.overlayEnabled) {
      const tileX = Math.floor(centerX / TILE_SIZE);
      const tileY = Math.floor(centerY / TILE_SIZE);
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
    const cx = player.centerX;
    const cy = player.centerY;
    let dropped = 0;
    const placed: Array<{ x: number; y: number }> = [];

    for (let i = inventory.length - 1; i >= 0; i--) {
      const slot = inventory[i];
      if (!slot) continue;
      const def = ITEM_REGISTRY[slot.itemId];
      if (!def || !def.droppable) continue;

      const pos = this.findValidDropPosition(cx, cy, dropped, placed);
      placed.push(pos);
      this.spawnGroundItem(slot.itemId, slot.quantity, pos.x, pos.y, undefined, true);
      emit(ContractEventType.ITEM_DROPPED, { item_id: slot.itemId, count: slot.quantity });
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
   *
   * The inventory's drop path (a drop, or a backpack's evictions), so every item here is the
   * player's own: marked `playerDropped`, and reported as `item_dropped`.
   */
  spawnDropBatch(drops: Array<{ itemId: string; quantity: number }>, x: number, y: number) {
    const placed: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < drops.length; i++) {
      // Ring index counted from the end: the final drop gets the innermost ring.
      const ring = drops.length - 1 - i;
      const pos = this.findValidDropPosition(x, y, i, placed, ring * GROUND_ITEM_SIZE);
      placed.push(pos);
      this.spawnGroundItem(drops[i].itemId, drops[i].quantity, pos.x, pos.y, undefined, true);
      emit(ContractEventType.ITEM_DROPPED, { item_id: drops[i].itemId, count: drops[i].quantity });
      debugRuntime.log(`[DEBUG] item drop: ${drops[i].itemId}`);
    }
    if (drops.length > 0) this.soundSystem.play(DROP_SOUND);
  }

  /**
   * Despawns every live ground item — called on map transition. The *records* deliberately stay in
   * the store, so walking back into the map re-renders its floor via `spawnForChunk`; the pending
   * batch is flushed first so a drop made on the way out is kept.
   */
  clearAll() {
    this.flushPendingPersist();
    for (const item of this.groundItems) {
      this.removeItemDisplay(item);
    }
    this.groundItems = [];
    for (const pull of this.pullingItems) {
      this.removePullDisplay(pull);
    }
    this.pullingItems = [];
  }

  /** Removes a ground item's sprite, outline and rays from the stage. */
  private removeItemDisplay(item: GroundItem) {
    this.worldContainer.removeChild(item.sprite, item.outline);
    if (item.rays) this.worldContainer.removeChild(item.rays);
  }

  private removePullDisplay(pull: { sprite: Sprite; outline: Sprite; rays: Sprite | null }) {
    this.worldContainer.removeChild(pull.sprite, pull.outline);
    if (pull.rays) this.worldContainer.removeChild(pull.rays);
  }

  /**
   * Picks up the closest item in range. On success the item merges into an existing stack
   * (see `addToInventory`) and claims a free slot-bar slot if it's usable from the bar
   * (see `autoEquipToSlot`); if the inventory is full the item stays on the ground and a
   * warning is shown.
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
      this.groundItems.splice(this.groundItems.indexOf(closest), 1);
      // Written back immediately rather than batched: a record outliving the item it describes
      // would let a refresh re-spawn loot that is already in the inventory.
      globalStore.getState().removeGroundItem(state.currentMap, closest.id);
      this.startPickupPull(closest);
      this.soundSystem.play(PICKUP_SOUND);
      this.playerSystem?.playInteractAnimation();
      gameStore.getState().autoEquipToSlot(closest.itemId);
      emit(ContractEventType.ITEM_PICKED_UP, {
        item_id: closest.itemId,
        count: closest.quantity,
        item_category: itemContractCategoryOf(closest.itemId),
        source: PickupSource.GROUND,
        first_collection: !closest.playerDropped,
      });
      this.onPickup?.(closest.itemId, closest.quantity);
      return PickupResult.PICKED_UP;
    }

    showWarningPopup('Inventory full');
    this.soundSystem.play(PICKUP_FAILED_SOUND);
    return PickupResult.INVENTORY_FULL;
  }

  /**
   * Hands a collected item's sprite over to the pull effect. The item is already out of
   * `groundItems` by this point, so this is purely visual — it can't be picked up again.
   */
  private startPickupPull(item: GroundItem) {
    const cx = item.x + item.sprite.width / 2;
    const cy = item.sprite.y + item.sprite.height / 2;
    const toX = player.centerX - cx;
    const toY = player.centerY - cy;
    const dist = Math.hypot(toX, toY);
    // Clamped travel, so an item underfoot simply fades where it lies.
    const travel = Math.min(dist, PICKUP_PULL.maxTravelTiles * TILE_SIZE);
    const scale = dist > 0 ? travel / dist : 0;

    this.pullingItems.push({
      sprite: item.sprite,
      outline: item.outline,
      rays: item.rays,
      fromX: item.sprite.x,
      fromY: item.sprite.y,
      dx: toX * scale,
      dy: toY * scale,
      elapsed: 0,
    });
  }

  /** Advances each sliding pickup sprite, removing it from the stage when it finishes. */
  private updatePickupPulls(dt: number) {
    for (let i = this.pullingItems.length - 1; i >= 0; i--) {
      const pull = this.pullingItems[i];
      pull.elapsed += dt;
      const t = Math.min(1, pull.elapsed / PICKUP_PULL.duration);
      // Ease-out, so the item leaps toward the player then settles as it vanishes.
      const eased = 1 - (1 - t) * (1 - t);
      const x = pull.fromX + pull.dx * eased;
      const y = pull.fromY + pull.dy * eased;
      pull.sprite.x = x;
      pull.sprite.y = y;
      pull.sprite.alpha = 1 - t;
      pull.outline.position.copyFrom(pull.sprite.position);
      pull.outline.alpha = pull.sprite.alpha;
      if (pull.rays) {
        pull.rays.position.set(x + pull.sprite.width / 2, y + pull.sprite.height / 2);
        pull.rays.alpha = pull.sprite.alpha;
      }

      if (t >= 1) {
        this.removePullDisplay(pull);
        this.pullingItems.splice(i, 1);
      }
    }
  }

  /** Nearest ground item within `PICKUP_RADIUS` of the player, or null if none. */
  private findClosestInRange(): GroundItem | null {
    const playerCX = player.centerX;
    const playerCY = player.centerY;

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

  /**
   * Puts back every drop still lying on this map, with the remaining slice of its lifetime.
   * Called from the same places as the other systems' `spawnForChunk`, and deliberately *after*
   * `clearAll` — the store keeps the records, so re-entering a map re-renders its floor.
   *
   * Restored items are not re-recorded (their record is already there), and an entry whose 30s
   * of world time has run out is simply skipped and swept by the next store write. A stamp ahead
   * of the clock (see `GroundItemSave`) counts as spawned now.
   */
  spawnForChunk(mapId: string) {
    const now = getWorldClock();
    for (const rec of globalStore.getState().getGroundItemsForMap(mapId)) {
      // A collectible never expires (see `groundLifetime`), so its record is restored however
      // long ago it was dropped rather than being read as a stale entry.
      const remaining = isCollectible(rec.itemId)
        ? Infinity
        : GROUND_ITEM_LIFETIME - Math.max(0, now - rec.spawnedAt);
      if (remaining <= 0) continue;
      this.spawnGroundItem(rec.itemId, rec.quantity, rec.x, rec.y, { id: rec.id, lifetime: remaining });
    }
  }

  /**
   * Writes this frame's spawns to the store in one call. The store's own write prunes expired
   * records across every map, so this doubles as the despawn cleanup.
   */
  private flushPendingPersist() {
    if (this.pendingPersist.length === 0) return;
    const byMap = new Map<string, GroundItemSave[]>();
    for (const entry of this.pendingPersist) {
      const list = byMap.get(entry.mapId);
      if (list) list.push(entry.record);
      else byMap.set(entry.mapId, [entry.record]);
    }
    this.pendingPersist = [];
    const world = globalStore.getState();
    for (const [mapId, records] of byMap) {
      world.recordGroundItems(mapId, records);
    }
  }

  /**
   * `restored` is set only by `spawnForChunk`, which supplies the persisted id and the lifetime
   * left on it and must not write a second record for an item the store already knows about.
   */
  private spawnGroundItem(
    itemId: string, quantity: number, x: number, y: number,
    restored?: { id: string; lifetime: number }, playerDropped = false,
  ) {
    const texture = this.getOrCreateTexture(itemId);
    const sprite = new Sprite(texture);
    sprite.width = GROUND_ITEM_SIZE;
    sprite.height = GROUND_ITEM_SIZE;
    sprite.tint = 0xffffff;
    sprite.x = x;
    sprite.y = y;
    // Same box as the art, added first so it sits behind it — only the rim shows (see SpriteOutline).
    const outline = new Sprite(this.outlineCache.get(itemId) ?? Texture.EMPTY);
    outline.tint = LOOT_OUTLINE_IDLE_TINT;
    outline.width = GROUND_ITEM_SIZE;
    outline.height = GROUND_ITEM_SIZE;
    outline.x = x;
    outline.y = y;
    // Rare and up get a burst behind the outline, centred on the art; the item's bob moves it.
    const raysTexture = getLootRaysTexture(ITEM_REGISTRY[itemId]?.metadata?._rarity);
    const rays = raysTexture ? new Sprite(raysTexture) : null;
    if (rays) {
      rays.anchor.set(0.5);
      rays.position.set(x + GROUND_ITEM_SIZE / 2, y + GROUND_ITEM_SIZE / 2);
      this.worldContainer.addChild(rays);
    }
    this.worldContainer.addChild(outline, sprite);

    const spawnedAt = getWorldClock();
    // The session counter alone isn't unique against a save: it restarts at 0 every load, so a
    // wall-clock salt is what keeps a fresh drop's id clear of a restored one's. Not a timer: the
    // world clock can resume behind a save's stamps, so it can't be the salt.
    const id = restored?.id ?? `ground_item_${Date.now()}_${this.nextId++}`;
    // `Infinity` for a collectible, so the exemption is expressed once as a lifetime rather than
    // as a condition inside the per-frame expiry — `GroundItem.update` then never reaches its
    // fade-out branch (`Infinity - dt` is still `Infinity`) and the item simply bobs forever.
    const lifetime = isCollectible(itemId) ? Infinity : restored?.lifetime;
    const groundItem = new GroundItem(id, itemId, quantity, x, y, sprite, outline, lifetime, rays);
    if (playerDropped) this.playerDroppedIds.add(id);
    groundItem.playerDropped = this.playerDroppedIds.has(id);
    this.groundItems.push(groundItem);
    if (!restored) {
      this.pendingPersist.push({
        mapId: gameStore.getState().currentMap,
        record: { id, itemId, quantity, x, y, spawnedAt },
      });
    }

    this.tryLoadRealTexture(itemId, sprite, outline);
  }

  private getOrCreateTexture(itemId: string): Texture {
    const cached = this.textureCache.get(itemId);
    if (cached) return cached;
    const def = ITEM_REGISTRY[itemId];
    if (def) {
      const tex = spriteAtlas.getTexture(def.sprite);
      if (tex) {
        this.cacheTextures(itemId, tex);
        return tex;
      }
    }
    return Texture.WHITE;
  }

  private async tryLoadRealTexture(itemId: string, sprite: Sprite, outline: Sprite) {
    const def = ITEM_REGISTRY[itemId];
    if (!def) return;

    const texture = await spriteAtlas.getTextureAsync(def.sprite);
    if (texture) {
      this.cacheTextures(itemId, texture);
      sprite.texture = texture;
      outline.texture = this.outlineCache.get(itemId) ?? Texture.EMPTY;
    }
  }

  /**
   * Caches an item's art and traces its outline. The trace reads the art's pixels, so it runs
   * once per item rather than once per drop — and not again if another spawn of the same item
   * already traced it while this one's sheet was loading.
   */
  private cacheTextures(itemId: string, texture: Texture) {
    this.textureCache.set(itemId, texture);
    if (!this.outlineCache.has(itemId)) {
      this.outlineCache.set(itemId, createOutlineTexture(texture, LOOT_OUTLINE_COLOR, LOOT_OUTLINE_WIDTH));
    }
  }

  /**
   * Picks a spot near (cx, cy) that isn't inside a wall or solid object, so loot is
   * always reachable. `index` fans successive drops from the same source apart, and
   * `extraRadius` pushes a drop further out so callers can order a pile by distance.
   * Falls back to the exact source point if every attempt is blocked.
   */
  private findValidDropPosition(cx: number, cy: number, index: number, placed: Array<{ x: number; y: number }>, extraRadius = 0): { x: number; y: number } {
    const angle = (index * DROP_SCATTER.angleStep) + simRandom() * DROP_SCATTER.angleJitter;
    const radius = DROP_SCATTER.minRadius + extraRadius + simRandom() * DROP_SCATTER.radiusJitter;
    const candidate = {
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };

    if (!this.isDropBlocked(candidate.x, candidate.y, placed)) {
      return candidate;
    }

    for (let attempt = 0; attempt < DROP_SCATTER.retryAttempts; attempt++) {
      const retryAngle = simRandom() * Math.PI * 2;
      const retryRadius = DROP_SCATTER.retryMinRadius + simRandom() * DROP_SCATTER.retryRadiusJitter;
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

    for (const c of this.collisionWorld.dynamicColliders) {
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
