/**
 * PlacingSystem — placement mode UI, placed-object registry, colliders, and damage ticking.
 *
 * Placing mode is entered with the use key while a placeable item is in the active slot,
 * and exits when they scroll away, press back, or combat starts. D-pad moves the
 * placement cursor; the attack key confirms a placement (consuming 1 item) or picks a
 * placed object back up.
 *
 * Placed objects act as solid colliders and deal proximity damage once per second to
 * the player and any enemy overlapping their slightly-expanded footprint — barbwire
 * hurts whoever walks into it, including you.
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { spriteAtlas } from '../render/SpriteAtlas';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { PickupSource } from '../../contract/Categories';
import { ContractEventType, emit } from '../../contract/Events';
import { itemContractCategoryOf } from '../../entities/ContractContent';
import { ITEM_REGISTRY, ItemId } from '../../entities/items/ItemRegistry';
import { PLAYER_STATS } from '../../entities/actors/PlayerConfig';
import { player } from '../../entities/actors/Player';
import { gameStore } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import { AABB, Physics } from '../../components/Physics';
import { Action, Input } from '../../components/Input';
import { MapSystem } from '../world/MapSystem';
import { TilesetSystem } from '../world/TilesetSystem';
import { InteractableSystem } from './InteractableSystem';
import type { DeerSystem } from '../actors/DeerSystem';
import { EnemySystem } from '../actors/EnemySystem';
import { SoundSystem } from '../audio/SoundSystem';
// Type-only: ThrowableSystem is injected after construction, and a value import here
// would close the cycle with its own type-only import of this module.
import type { ThrowableSystem } from './ThrowableSystem';
import { showWarningPopup } from '../../ui/components/Popups';

/** Furthest the placement cursor can be moved from the player, in tiles per axis. */
const MAX_PLACE_RANGE = 5;

/**
 * How close (tiles per axis) a reclaimable object must be for it to open build mode on its
 * own. Deliberately much tighter than `MAX_PLACE_RANGE`: the cursor may *reach* five tiles
 * out, but offering `(W) to build` from that far away means the prompt follows the player
 * around half a room and steals the use press from everything else.
 */
const RETRIEVE_ENTRY_RANGE = 1;

/** Seconds between proximity damage ticks. */
const DAMAGE_TICK_INTERVAL = 1.0;

/** Highlight colors for the placement cursor: pickup, valid target, blocked target. */
const HIGHLIGHT_COLORS = {
  pickup: 0xffff00,
  valid: 0x00ff00,
  blocked: 0xcc3a3a,
};

const HIGHLIGHT_FILL_ALPHA = 0.3;
const HIGHLIGHT_STROKE_ALPHA = 0.7;
const HIGHLIGHT_STROKE_WIDTH = 1;
const HIGHLIGHT_X_STROKE_WIDTH = 2;
const HIGHLIGHT_SIZE = 14;
const HIGHLIGHT_OFFSET = (TILE_SIZE - HIGHLIGHT_SIZE) / 2;

/** Inset (px) of the "blocked" X mark from the highlighted tile's edges. */
const BLOCKED_MARK_INSET = 3;

/** A cook-off owed by a container that a blast just consumed. Radius is in pixels. */
export interface ChainBlast {
  x: number;
  y: number;
  radius: number;
  damage: number;
}

/** Debug outline color for placed-object colliders — matches the interactable overlay. */
const DEBUG_COLLIDER_COLOR = 0x00ffff;

/**
 * Blink rate (radians/sec) and dim alpha of an arming proximity charge — the same pulse
 * the charge had while it was a thrown entity.
 */
const ARMING_BLINK_RATE = 8;
const ARMING_BLINK_DIM_ALPHA = 0.5;

const PLACE_SOUND ='/sfx/world/place-object.ogg';
const PROXIMITY_HURT_SOUND = '/sfx/voice/human/player-hurt.ogg';

export class PlacingSystem {
  private worldContainer: Container;
  private input: Input;
  private mapSystem: MapSystem;
  private tilesets: TilesetSystem;
  private interactableSystem: InteractableSystem;
  private enemySystem: EnemySystem | null = null;
  private deerSystem: DeerSystem | null = null;
  private throwableSystem: ThrowableSystem | null = null;
  private soundSystem: SoundSystem;

  private placingActive = false;
  private cursorOffsetX = 0;
  private cursorOffsetY = 1;
  private highlight: Graphics;
  private sprites: Sprite[] = [];
  private currentMapId = '';
  private cachedColliders: AABB[] = [];
  private collidersDirty = true;
  /** The members of `cachedColliders` a bullet passes through (barbwire). Same objects. */
  private bulletPenetrable = new Set<AABB>();
  private damageTimer = 0;
  /**
   * Seconds of arming left per live proximity charge, keyed by `tileKey`. Only charges
   * placed this session appear here — anything restored from a save is already armed,
   * which is why an absent entry means "live" rather than "not a charge".
   */
  private armingTimers = new Map<string, number>();
  private textureCache = new Map<string, Texture>();
  private debugGraphics: Graphics;

  constructor(
    worldContainer: Container,
    input: Input,
    mapSystem: MapSystem,
    tilesets: TilesetSystem,
    interactableSystem: InteractableSystem,
    soundSystem: SoundSystem,
  ) {
    this.worldContainer = worldContainer;
    this.input = input;
    this.mapSystem = mapSystem;
    this.tilesets = tilesets;
    this.interactableSystem = interactableSystem;
    this.soundSystem = soundSystem;

    this.highlight = new Graphics();
    this.highlight.visible = false;
    this.highlight.roundPixels = true;

    this.debugGraphics = new Graphics();
    this.worldContainer.addChild(this.debugGraphics);
    debugRuntime.register(this.debugGraphics);
    // The collider cache only rebuilds on a placement or pickup, so without the toggle
    // hook, enabling the overlay mid-session would draw nothing.
    debugRuntime.onChange(() => this.drawDebugColliders());
  }

  /**
   * Redraws the outlines of the placed-object colliders. Called on every debug toggle and
   * once per frame from `update`, so a sub-tile box like the fuel can's is visible in the
   * overlay exactly as an interactable's collider is.
   */
  private drawDebugColliders() {
    this.debugGraphics.clear();
    this.debugGraphics.visible = debugRuntime.overlayEnabled;
    if (!debugRuntime.overlayEnabled) return;
    for (const c of this.getColliders()) {
      this.debugGraphics.rect(c.x, c.y, c.width, c.height)
        .stroke({ color: DEBUG_COLLIDER_COLOR, width: 1, alpha: 0.8 });
    }
  }

  setEnemySystem(enemySystem: EnemySystem) {
    this.enemySystem = enemySystem;
  }

  /** A deer that wanders into barbwire is cut like an enemy. */
  setDeerSystem(deerSystem: DeerSystem) {
    this.deerSystem = deerSystem;
  }

  /** Needed so a placed charge can detonate through the one blast implementation. */
  setThrowableSystem(throwableSystem: ThrowableSystem) {
    this.throwableSystem = throwableSystem;
  }

  /** True while placement mode owns input — the game loop pauses combat when set. */
  isActive(): boolean {
    return this.placingActive;
  }

  /** Whether the cursor is over an object that can be reclaimed (for the Remove hint). */
  isCursorOnExisting(): boolean {
    if (!this.placingActive) return false;
    const target = this.getTargetTile();
    return this.getRetrievableAt(target.tileX, target.tileY) !== null;
  }

  /**
   * True when the player has wire cutters equipped in the active slot and is adjacent
   * to a placed barbwire object (not in placing mode). Used for the key hint.
   */
  canCutBarbwireInRange(): boolean {
    if (this.placingActive) return false;
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    if (equipped !== ItemId.WIRE_CUTTERS) return false;
    return this.getAdjacentBarbwireTile() !== null;
  }

  /**
   * Attempt to cut an adjacent barbwire with wire cutters. Called from game loop on attack.
   * Returns true if barbwire was destroyed.
   */
  tryCutBarbwire(): boolean {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    if (equipped !== ItemId.WIRE_CUTTERS) return false;
    const tile = this.getAdjacentBarbwireTile();
    if (!tile) return false;
    this.removePlaced(tile.tileX, tile.tileY);
    this.soundSystem.play('/sfx/world/wire-cut.ogg');
    return true;
  }

  /** Key a placed object is tracked under in `armingTimers`. */
  private tileKey(tileX: number, tileY: number): string {
    return `${tileX},${tileY}`;
  }

  /**
   * Deletes a placed object from the store and the world. Every removal path — pickup,
   * wire cutting, a cook-off, a bullet, a charge going off — goes through here, so a
   * charge's arming timer can't outlive the charge it belongs to.
   */
  private removePlaced(tileX: number, tileY: number) {
    globalStore.getState().removeObject(this.currentMapId, tileX, tileY);
    this.removeSpriteAt(tileX, tileY);
    this.armingTimers.delete(this.tileKey(tileX, tileY));
    this.collidersDirty = true;
  }

  private getAdjacentBarbwireTile(): { tileX: number; tileY: number } | null {
    const state = globalStore.getState();
    const objects = state.getPlacedObjectsForMap(this.currentMapId);
    if (objects.length === 0) return null;

    const px = player.centerX;
    const py = player.centerY;
    const playerTileX = Math.floor(px / TILE_SIZE);
    const playerTileY = Math.floor(py / TILE_SIZE);

    for (const obj of objects) {
      if (obj.itemId !== ItemId.BARBWIRE) continue;
      const dx = Math.abs(obj.tileX - playerTileX);
      const dy = Math.abs(obj.tileY - playerTileY);
      if (dx <= 1 && dy <= 1 && !(dx === 0 && dy === 0)) return obj;
    }
    return null;
  }

  /**
   * Consumes every placed container inside a blast and reports the cook-off blasts it owes.
   *
   * Each container is deleted from the store and the world *before* any of the returned
   * blasts are applied, and that ordering is the whole "detonates once" guarantee: a
   * container already swept up can't be found by a second sweep, so two grenades landing
   * half a second apart set a can off once, and one grenade catching two cans produces
   * exactly `Grenade1 -> Can1, Can2` — never `Can1 -> Can2` on top of it. Cans outside
   * this blast but inside a cook-off's own radius still chain, because the caller feeds
   * each returned blast back through here.
   */
  detonateInBlast(x: number, y: number, radius: number): ChainBlast[] {
    const objects = globalStore.getState().getPlacedObjectsForMap(this.currentMapId);
    const blasts: ChainBlast[] = [];

    for (const obj of objects) {
      const meta = ITEM_REGISTRY[obj.itemId]?.metadata;
      if (!meta?._chainBlastRadius && !meta?._destroyedByBlast) continue;

      const cx = obj.tileX * TILE_SIZE + TILE_SIZE / 2;
      const cy = obj.tileY * TILE_SIZE + TILE_SIZE / 2;
      const dx = cx - x;
      const dy = cy - y;
      if (Math.sqrt(dx * dx + dy * dy) > radius) continue;

      this.removePlaced(obj.tileX, obj.tileY);

      if (!meta._chainBlastRadius) continue;
      blasts.push({
        x: cx,
        y: cy,
        radius: meta._chainBlastRadius * TILE_SIZE,
        damage: meta._chainBlastDamage ?? 0,
      });
    }

    return blasts;
  }

  /**
   * Claims the shootable container a bullet just struck, if any, and returns the blast it
   * owes. Only containers declaring `_shootable` respond, so gunfire still passes through a
   * fuel can without setting it off.
   *
   * The hit box is the same `_placedHitbox` collider a grenade bumps against — one declared
   * size for "the part of this object something can strike", rather than a second number
   * that could drift from it. Claiming removes it immediately, exactly like a cook-off, so
   * a burst of fire can't detonate the same tank twice.
   */
  claimShootableAt(x: number, y: number): ChainBlast | null {
    for (const obj of globalStore.getState().getPlacedObjectsForMap(this.currentMapId)) {
      const meta = ITEM_REGISTRY[obj.itemId]?.metadata;
      if (!meta?._shootable || !meta._chainBlastRadius) continue;

      const size = meta._placedHitbox ?? TILE_SIZE;
      const left = obj.tileX * TILE_SIZE + (TILE_SIZE - size) / 2;
      const top = obj.tileY * TILE_SIZE + (TILE_SIZE - size) / 2;
      if (x < left || x > left + size || y < top || y > top + size) continue;

      this.removePlaced(obj.tileX, obj.tileY);

      return {
        x: obj.tileX * TILE_SIZE + TILE_SIZE / 2,
        y: obj.tileY * TILE_SIZE + TILE_SIZE / 2,
        radius: meta._chainBlastRadius * TILE_SIZE,
        damage: meta._chainBlastDamage ?? 0,
      };
    }
    return null;
  }

  /** Recreates a map's persisted placed objects on entry. */
  spawnForChunk(mapId: string) {
    this.clearAll();
    this.currentMapId = mapId;
    const objects = globalStore.getState().getPlacedObjectsForMap(mapId);
    for (const obj of objects) {
      this.createSprite(obj.tileX, obj.tileY, obj.itemId);
    }
    this.collidersDirty = true;
  }

  clearAll() {
    for (const sprite of this.sprites) {
      this.worldContainer.removeChild(sprite);
    }
    this.sprites = [];
    if (this.highlight.parent) {
      this.worldContainer.removeChild(this.highlight);
    }
    this.highlight.visible = false;
    this.placingActive = false;
    this.collidersDirty = true;
    this.cachedColliders = [];
    // Arming state belongs to the objects that just left the world; a charge that survives
    // in the save reads as armed when the map is re-entered.
    this.armingTimers.clear();
  }

  /** Whether `box` — one of `getColliders()` — belongs to a placement a bullet passes through. */
  isBulletPenetrable(box: AABB): boolean {
    return this.bulletPenetrable.has(box);
  }

  /**
   * One solid box per placed object that declares `_placedSolid`, sized by `_placedHitbox`
   * and centered on its tile; rebuilt only after a placement or pickup. Objects without it
   * contribute no collider at all.
   */
  getColliders(): AABB[] {
    if (!this.collidersDirty) return this.cachedColliders;
    const objects = globalStore.getState().getPlacedObjectsForMap(this.currentMapId)
      .filter((obj) => ITEM_REGISTRY[obj.itemId]?.metadata?._placedSolid);
    this.bulletPenetrable.clear();
    this.cachedColliders = objects.map((obj) => {
      const size = ITEM_REGISTRY[obj.itemId]?.metadata?._placedHitbox ?? TILE_SIZE;
      const box = {
        x: obj.tileX * TILE_SIZE + (TILE_SIZE - size) / 2,
        y: obj.tileY * TILE_SIZE + (TILE_SIZE - size) / 2,
        width: size,
        height: size,
      };
      if (ITEM_REGISTRY[obj.itemId]?.metadata?._bulletCanPenetrate) this.bulletPenetrable.add(box);
      return box;
    });
    this.collidersDirty = false;
    return this.cachedColliders;
  }

  /**
   * Whether a use press right now would open build mode — the in-game key hint's question, so it
   * reads the same conditions `tryEnterBuildMode` acts on. In combat the press is refused (with a
   * warning), so it counts as unavailable.
   */
  canEnterBuildMode(): boolean {
    return !this.placingActive && this.hasBuildTarget() && !this.enemySystem?.isInCombat();
  }

  /**
   * Something to place or reclaim, and no interactable in reach to claim the press first.
   */
  private hasBuildTarget(): boolean {
    if (!this.hasPlaceableEquipped() && !this.hasRetrievableInRange()) return false;
    return !this.interactableSystem.getPlayerProximityHint();
  }

  /**
   * Claims a use press to open build mode. Returns whether the press was claimed —
   * including while build mode is already open, since this system reads its own keys and
   * the press must not fall through to consuming the held item.
   */
  tryEnterBuildMode(): boolean {
    if (this.placingActive) return true;
    if (!this.input.justPressed(Action.CONSUME)) return false;
    if (!this.hasBuildTarget()) return false;

    if (this.enemySystem?.isInCombat()) {
      showWarningPopup("Can't build in combat.", { hideWhileInCombat: false });
      return true;
    }

    this.enterPlacingMode();
    return true;
  }

  /**
   * Ticks proximity damage, then drives placement mode. Mode is opened by
   * `tryEnterBuildMode` and force-exited if combat starts, so the player can't build
   * while under attack.
   */
  update(dt: number) {
    this.tickDamage(dt);
    this.tickProximityCharges(dt);
    // Cheap while off (the early return), and keeps the outlines following placements,
    // pickups, and cook-offs without each of those having to redraw.
    if (debugRuntime.overlayEnabled) this.drawDebugColliders();

    if (!this.placingActive) return;

    if (this.enemySystem?.isInCombat()) {
      this.exitPlacingMode();
      return;
    }

    // Running out of stock deliberately does not close the mode — otherwise spending the
    // last barbwire would kick the player out before they could reclaim any of it. The
    // mode only ends once there is nothing left to place *and* nothing left to reclaim.
    if (!this.isPlaceableInActiveSlot() && !this.hasRetrievableInRange()) {
      this.exitPlacingMode();
      return;
    }

    if (this.input.justPressed(Action.UP)) this.moveCursor(0, -1);
    else if (this.input.justPressed(Action.DOWN)) this.moveCursor(0, 1);
    else if (this.input.justPressed(Action.LEFT)) this.moveCursor(-1, 0);
    else if (this.input.justPressed(Action.RIGHT)) this.moveCursor(1, 0);

    // MISC, not BACK: the gameplay key map binds KeyX to MISC (a roll), so a BACK check
    // here never fires and the mode had no exit key. Rolling is suppressed while build
    // mode owns input, so the two uses can't collide.
    if (this.input.justPressed(Action.MISC)) {
      this.exitPlacingMode();
      return;
    }

    const target = this.getTargetTile();
    // A placed object that isn't retrievable (a C4 charge) reads as blocked rather than as
    // a pickup, so attack never offers to reclaim something that can't be reclaimed.
    const canRetrieve = this.getRetrievableAt(target.tileX, target.tileY) !== null;
    const valid = this.isPlacementValid(target.tileX, target.tileY);

    this.drawHighlight(target.tileX, target.tileY, valid, canRetrieve);

    if (this.input.justPressed(Action.ATTACK) && valid) {
      this.confirmPlacement(target.tileX, target.tileY);
      return;
    }

    if (this.input.justPressed(Action.ATTACK) && canRetrieve) {
      this.pickUp(target.tileX, target.tileY);
      return;
    }
  }

  /** Whether attack would place the held item on this tile. */
  private isPlacementValid(tileX: number, tileY: number): boolean {
    return !this.hasPlacedObjectAt(tileX, tileY) && this.hasPlaceableEquipped() && this.isTileOpen(tileX, tileY)
      && this.isFootprintClear(tileX, tileY);
  }

  /**
   * Build mode's cursor, for the AI contract's observation: the target tile relative to the
   * player's, and whether attack would place there. Null outside build mode. Read-only.
   */
  getObservedCursor(): { dx: number; dy: number; valid: boolean } | null {
    if (!this.placingActive) return null;
    const target = this.getTargetTile();
    return { dx: this.cursorOffsetX, dy: this.cursorOffsetY, valid: this.isPlacementValid(target.tileX, target.tileY) };
  }

  /** Whether the active slot holds a placeable item, regardless of remaining stock. */
  private isPlaceableInActiveSlot(): boolean {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    if (!equipped) return false;
    return ITEM_REGISTRY[equipped]?.metadata?._placeable === true;
  }

  /** Whether the active slot holds a placeable item the player still has stock of. */
  private hasPlaceableEquipped(): boolean {
    if (!this.isPlaceableInActiveSlot()) return false;
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex]!;
    if (!state.inventory.some((s) => s?.itemId === equipped)) return false;
    return true;
  }

  private enterPlacingMode() {
    this.placingActive = true;
    this.cursorOffsetX = 0;
    this.cursorOffsetY = 1;
    this.worldContainer.addChild(this.highlight);
    this.highlight.visible = true;
  }

  private moveCursor(dx: number, dy: number) {
    const newX = this.cursorOffsetX + dx;
    const newY = this.cursorOffsetY + dy;
    if (Math.abs(newX) <= MAX_PLACE_RANGE && Math.abs(newY) <= MAX_PLACE_RANGE) {
      if (newX === 0 && newY === 0) return;
      this.cursorOffsetX = newX;
      this.cursorOffsetY = newY;
    }
  }

  private exitPlacingMode() {
    this.placingActive = false;
    this.highlight.visible = false;
    if (this.highlight.parent) {
      this.worldContainer.removeChild(this.highlight);
    }
  }

  private getTargetTile(): { tileX: number; tileY: number } {
    const px = player.centerX;
    const py = player.centerY;
    const playerTileX = Math.floor(px / TILE_SIZE);
    const playerTileY = Math.floor(py / TILE_SIZE);

    return { tileX: playerTileX + this.cursorOffsetX, tileY: playerTileY + this.cursorOffsetY };
  }

  /**
   * Whether a tile can accept a placement: in bounds, not a solid tile, not occupied
   * by an interactable, and not overlapping the player or an enemy (so nothing gets
   * trapped inside a placed object).
   */
  private isTileOpen(tileX: number, tileY: number): boolean {
    const state = gameStore.getState();
    const chunk = this.mapSystem.getChunk(state.currentMap);
    if (!chunk) return false;

    if (tileX < 0 || tileY < 0 || tileX >= chunk.width || tileY >= chunk.height) return false;

    const solidGrid = this.mapSystem.getSolidGrid(chunk);
    if (solidGrid[tileY * chunk.width + tileX] === 1) return false;

    const interactableColliders = this.interactableSystem.getColliders();
    const worldX = tileX * TILE_SIZE;
    const worldY = tileY * TILE_SIZE;
    for (const c of interactableColliders) {
      if (c.x === worldX && c.y === worldY) return false;
    }

    const tileBox: AABB = { x: worldX, y: worldY, width: TILE_SIZE, height: TILE_SIZE };

    const playerBox: AABB = {
      x: state.playerPosition.x,
      y: state.playerPosition.y,
      width: PLAYER_STATS.hitboxW,
      height: PLAYER_STATS.hitboxH,
    };
    if (Physics.intersects(tileBox, playerBox)) return false;

    if (this.enemySystem) {
      for (const enemy of this.enemySystem.getEnemies()) {
        const enemyBox: AABB = { x: enemy.x, y: enemy.y, width: enemy.hitboxW, height: enemy.hitboxH };
        if (Physics.intersects(tileBox, enemyBox)) return false;
      }
    }

    return true;
  }

  /**
   * Whether the rest of a `_placedObject`'s cells — everything past the placed tile — are in
   * bounds and not solid, so a sleeping bag can't be rolled out into a wall. Walkable art only
   * needs the floor under it; a one-tile item has nothing more to check.
   */
  private isFootprintClear(tileX: number, tileY: number): boolean {
    const state = gameStore.getState();
    const objectName = ITEM_REGISTRY[state.equippedSlots[state.activeSlotIndex] ?? '']?.metadata?._placedObject;
    const object = objectName ? this.tilesets.getObjectByName(objectName) : null;
    const chunk = this.mapSystem.getChunk(state.currentMap);
    if (!object || !chunk) return true;

    const solidGrid = this.mapSystem.getSolidGrid(chunk);
    for (let dy = 0; dy < object.height; dy++) {
      for (let dx = 0; dx < object.width; dx++) {
        const x = tileX + dx;
        const y = tileY + dy;
        if (x >= chunk.width || y >= chunk.height) return false;
        if (solidGrid[y * chunk.width + x] === 1) return false;
      }
    }
    return true;
  }

  private hasPlacedObjectAt(tileX: number, tileY: number): boolean {
    const objects = globalStore.getState().getPlacedObjectsForMap(this.currentMapId);
    return objects.some((o) => o.tileX === tileX && o.tileY === tileY);
  }

  /** The placed object on a tile if its item declares `_retrievable`, else null. */
  private getRetrievableAt(tileX: number, tileY: number) {
    const objects = globalStore.getState().getPlacedObjectsForMap(this.currentMapId);
    const obj = objects.find((o) => o.tileX === tileX && o.tileY === tileY);
    if (!obj) return null;
    return ITEM_REGISTRY[obj.itemId]?.metadata?._retrievable ? obj : null;
  }

  /**
   * Whether a reclaimable object is close enough to open build mode on its own — roughly
   * "standing next to it", per `RETRIEVE_ENTRY_RANGE`. This is what lets build mode be
   * opened, and stay open, with an empty inventory, so placed barbwire is always
   * recoverable.
   */
  private hasRetrievableInRange(): boolean {
    const objects = globalStore.getState().getPlacedObjectsForMap(this.currentMapId);
    if (objects.length === 0) return false;

    const playerTileX = Math.floor(player.centerX / TILE_SIZE);
    const playerTileY = Math.floor(player.centerY / TILE_SIZE);

    return objects.some((obj) =>
      ITEM_REGISTRY[obj.itemId]?.metadata?._retrievable
      && Math.abs(obj.tileX - playerTileX) <= RETRIEVE_ENTRY_RANGE
      && Math.abs(obj.tileY - playerTileY) <= RETRIEVE_ENTRY_RANGE);
  }

  private confirmPlacement(tileX: number, tileY: number) {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    if (!equipped) return;

    state.removeFromInventory(equipped, 1);
    globalStore.getState().placeObject({ itemId: equipped, mapId: this.currentMapId, tileX, tileY });
    emit(ContractEventType.OBJECT_PLACED, { item_id: equipped, x: tileX, y: tileY });
    this.createSprite(tileX, tileY, equipped);
    this.collidersDirty = true;
    this.soundSystem.play(PLACE_SOUND);

    // A proximity charge starts inert so the player can walk out of its own blast; only a
    // charge placed this session arms, because one loaded from a save was armed long ago.
    const armDelay = ITEM_REGISTRY[equipped]?.metadata?._armDelay;
    if (armDelay) this.armingTimers.set(this.tileKey(tileX, tileY), armDelay);
  }

  /**
   * Reclaims a retrievable object into the inventory. The inventory add comes first: if
   * there's no room the object stays in the world rather than being deleted for nothing.
   * The slot bar only picks it up when the active slot is empty, mirroring ground loot —
   * otherwise it just lands in the inventory.
   */
  private pickUp(tileX: number, tileY: number) {
    const obj = this.getRetrievableAt(tileX, tileY);
    if (!obj) return;

    if (!gameStore.getState().addToInventory(obj.itemId, 1)) {
      showWarningPopup('Inventory full');
      return;
    }
    // Never a first collection: the player put it there.
    emit(ContractEventType.ITEM_PICKED_UP, {
      item_id: obj.itemId,
      count: 1,
      item_category: itemContractCategoryOf(obj.itemId),
      source: PickupSource.PLACED,
      first_collection: false,
    });

    this.removePlaced(tileX, tileY);
    this.soundSystem.play(PLACE_SOUND);

    const state = gameStore.getState();
    if (state.equippedSlots[state.activeSlotIndex] === null) {
      state.equipToSlot(obj.itemId);
    }
  }

  private createSprite(tileX: number, tileY: number, itemId: string) {
    const def = ITEM_REGISTRY[itemId];
    const sprite = new Sprite(Texture.WHITE);
    sprite.width = TILE_SIZE;
    sprite.height = TILE_SIZE;
    sprite.x = tileX * TILE_SIZE;
    sprite.y = tileY * TILE_SIZE;
    sprite.label = `placed_${tileX}_${tileY}`;
    this.worldContainer.addChild(sprite);
    this.sprites.push(sprite);

    if (def?.metadata?._placedObject) {
      this.loadObjectTexture(def.metadata._placedObject, sprite);
    } else if (def?.sprite) {
      this.loadTexture(def.sprite, sprite);
    }
  }

  /** A `_placedObject` placement: the sheet object's own art, at its own size. */
  private async loadObjectTexture(name: string, sprite: Sprite) {
    const object = this.tilesets.getObjectByName(name);
    if (!object) return;
    await this.tilesets.ensureLoaded([object.tileset]);
    const texture = this.tilesets.getObjectTexture(object);
    if (!texture) return;
    sprite.texture = texture;
    sprite.tint = 0xffffff;
    sprite.width = object.width * TILE_SIZE;
    sprite.height = object.height * TILE_SIZE;
  }

  private async loadTexture(frameName: string, sprite: Sprite) {
    const cached = this.textureCache.get(frameName);
    if (cached) {
      sprite.texture = cached;
      sprite.tint = 0xffffff;
      return;
    }
    const texture = await spriteAtlas.getTextureAsync(frameName);
    if (texture) {
      this.textureCache.set(frameName, texture);
      sprite.texture = texture;
      sprite.tint = 0xffffff;
    }
  }

  private removeSpriteAt(tileX: number, tileY: number) {
    const label = `placed_${tileX}_${tileY}`;
    const idx = this.sprites.findIndex((s) => s.label === label);
    if (idx !== -1) {
      this.worldContainer.removeChild(this.sprites[idx]);
      this.sprites.splice(idx, 1);
    }
  }

  /**
   * Draws the cursor over the target tile, color-coded so the player can tell at a
   * glance what pressing attack will do: yellow = pick this object back up,
   * green = place here, red (with an X) = blocked.
   */
  private drawHighlight(tileX: number, tileY: number, valid: boolean, canRetrieve: boolean) {
    this.highlight.clear();

    const color = canRetrieve
      ? HIGHLIGHT_COLORS.pickup
      : valid
        ? HIGHLIGHT_COLORS.valid
        : HIGHLIGHT_COLORS.blocked;

    const x = HIGHLIGHT_OFFSET;
    const y = HIGHLIGHT_OFFSET;
    const size = HIGHLIGHT_SIZE;

    this.highlight.rect(x, y, size, size).fill({ color, alpha: HIGHLIGHT_FILL_ALPHA });
    this.highlight.rect(x, y, size, size)
      .stroke({ color, width: HIGHLIGHT_STROKE_WIDTH, alpha: HIGHLIGHT_STROKE_ALPHA });

    if (!canRetrieve && !valid) {
      const near = BLOCKED_MARK_INSET;
      const far = size - BLOCKED_MARK_INSET;
      this.highlight.moveTo(x + near, y + near).lineTo(x + far, y + far).stroke({ color, width: HIGHLIGHT_X_STROKE_WIDTH });
      this.highlight.moveTo(x + far, y + near).lineTo(x + near, y + far).stroke({ color, width: HIGHLIGHT_X_STROKE_WIDTH });
    }

    this.highlight.x = tileX * TILE_SIZE;
    this.highlight.y = tileY * TILE_SIZE;
  }

  /**
   * Arms placed proximity charges, then detonates any that the player or an awake enemy has
   * walked into. The blast is the object's own `_chainBlastRadius` / `_chainBlastDamage`, so
   * a charge going off by itself and the same charge cooking off inside someone else's blast
   * are the same explosion, fired through `ThrowableSystem.detonateAt`.
   *
   * The charge is removed before the blast is fired, the same "detonates once" ordering
   * `detonateInBlast` relies on — the sweep that blast triggers can't find it again.
   */
  private tickProximityCharges(dt: number) {
    if (!this.throwableSystem) return;

    for (const obj of globalStore.getState().getPlacedObjectsForMap(this.currentMapId)) {
      const meta = ITEM_REGISTRY[obj.itemId]?.metadata;
      if (!meta?._placedTriggerRadius || !meta._chainBlastRadius) continue;

      const key = this.tileKey(obj.tileX, obj.tileY);
      const arming = this.armingTimers.get(key);
      if (arming !== undefined) {
        const remaining = arming - dt;
        if (remaining > 0) {
          this.armingTimers.set(key, remaining);
          this.blinkArming(obj.tileX, obj.tileY, remaining);
          continue;
        }
        this.armingTimers.delete(key);
        this.setSpriteAlpha(obj.tileX, obj.tileY, 1);
      }

      const cx = obj.tileX * TILE_SIZE + TILE_SIZE / 2;
      const cy = obj.tileY * TILE_SIZE + TILE_SIZE / 2;
      const triggerRadius = meta._placedTriggerRadius * TILE_SIZE;
      if (!this.isSomethingWithin(cx, cy, triggerRadius)) continue;

      this.removePlaced(obj.tileX, obj.tileY);
      this.throwableSystem.detonateAt(
        cx, cy,
        meta._chainBlastRadius * TILE_SIZE,
        meta._chainBlastDamage ?? 0,
      );
      // One detonation per frame: the blast just resolved damage against enemy indices, and
      // the object list this loop is walking is now stale.
      return;
    }
  }

  /** Whether the player or any awake enemy is inside `radius` of a point. */
  private isSomethingWithin(x: number, y: number, radius: number): boolean {
    const radiusSq = radius * radius;
    const pdx = player.centerX - x;
    const pdy = player.centerY - y;
    if (pdx * pdx + pdy * pdy <= radiusSq) return true;

    for (const enemy of this.enemySystem?.getEnemies() ?? []) {
      if (enemy.isUntargetable) continue;
      const edx = enemy.centerX - x;
      const edy = enemy.centerY - y;
      if (edx * edx + edy * edy <= radiusSq) return true;
    }
    return false;
  }

  /** Pulses an arming charge's sprite so the player can see it isn't live yet. */
  private blinkArming(tileX: number, tileY: number, remaining: number) {
    const alpha = Math.sin(remaining * ARMING_BLINK_RATE) > 0 ? 1 : ARMING_BLINK_DIM_ALPHA;
    this.setSpriteAlpha(tileX, tileY, alpha);
  }

  private setSpriteAlpha(tileX: number, tileY: number, alpha: number) {
    const label = `placed_${tileX}_${tileY}`;
    const sprite = this.sprites.find((s) => s.label === label);
    if (sprite) sprite.alpha = alpha;
  }

  /**
   * Applies proximity damage on an interval. The damage box is expanded slightly
   * beyond the tile so brushing past barbwire still hurts. The player takes damage at
   * most once per tick regardless of how many objects they touch. How much each object
   * hurts is its `_placedContactDamage`; an object without it is safe to stand on, which
   * is what lets a fuel can sit underfoot harmlessly until something sets it off.
   */
  private tickDamage(dt: number) {
    this.damageTimer += dt;
    if (this.damageTimer < DAMAGE_TICK_INTERVAL) return;
    this.damageTimer -= DAMAGE_TICK_INTERVAL;

    const objects = globalStore.getState().getPlacedObjectsForMap(this.currentMapId);
    if (objects.length === 0) return;

    const state = gameStore.getState();
    const playerBox: AABB = {
      x: state.playerPosition.x,
      y: state.playerPosition.y,
      width: PLAYER_STATS.hitboxW,
      height: PLAYER_STATS.hitboxH,
    };

    let playerDamaged = false;
    const proximity = 2;
    for (const obj of objects) {
      const contactDamage = ITEM_REGISTRY[obj.itemId]?.metadata?._placedContactDamage ?? 0;
      if (contactDamage <= 0) continue;

      const objBox: AABB = {
        x: obj.tileX * TILE_SIZE - proximity,
        y: obj.tileY * TILE_SIZE - proximity,
        width: TILE_SIZE + proximity * 2,
        height: TILE_SIZE + proximity * 2,
      };

      if (!playerDamaged && !this.placingActive && Physics.intersects(playerBox, objBox)) {
        // Routed through damagePlayer like every other player-damage source, keeping
        // barbwire's own prick sound; this path used to hand-roll the feedback and had
        // silently dropped the floating damage number.
        if (this.enemySystem) {
          this.enemySystem.damagePlayer(contactDamage, player.centerX, player.centerY, {
            sound: PROXIMITY_HURT_SOUND,
            source: obj.itemId,
          });
        } else {
          state.modifyHealth(-contactDamage);
        }
        playerDamaged = true;
      }

      if (this.enemySystem) {
        const enemies = this.enemySystem.getEnemies();
        for (let i = enemies.length - 1; i >= 0; i--) {
          const enemy = enemies[i];
          if (Physics.intersects(enemy.bounds, objBox)) {
            // Routed through damageEnemy like every other damage source. This path used to
            // call killEnemy directly and skip dropEnemyLoot, so an enemy that bled out on
            // barbwire dropped nothing.
            this.enemySystem.damageEnemy(i, contactDamage, { alert: true, source: obj.itemId });
          }
        }
      }

      const deer = this.deerSystem?.getDeer() ?? [];
      for (let i = deer.length - 1; i >= 0; i--) {
        if (Physics.intersects(deer[i].bounds, objBox)) this.deerSystem!.damageDeer(deer[i], contactDamage);
      }
    }
  }

}
