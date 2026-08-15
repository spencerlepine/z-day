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
import { spriteAtlas } from './SpriteAtlas';
import { TILE_SIZE } from '../constants';
import { ITEM_REGISTRY, ItemId } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { player } from '../entities/Player';
import { gameStore } from '../state/gameStore';
import { AABB, Physics } from '../components/Physics';
import { Action, Input } from '../components/Input';
import { MapSystem } from './MapSystem';
import { InteractableSystem } from './InteractableSystem';
import { EnemySystem } from './EnemySystem';
import { SoundSystem } from './SoundSystem';
import { BloodSystem, BLOOD_CHANCE } from './BloodSystem';
import { showWarningPopup } from '../ui/HudSlotBar';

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
  blocked: 0xff0000,
};

const HIGHLIGHT_FILL_ALPHA = 0.3;
const HIGHLIGHT_STROKE_ALPHA = 0.7;
const HIGHLIGHT_STROKE_WIDTH = 0.5;

/** Inset (px) of the "blocked" X mark from the highlighted tile's edges. */
const BLOCKED_MARK_INSET = 3;

/** A cook-off owed by a container that a blast just consumed. Radius is in pixels. */
export interface ChainBlast {
  x: number;
  y: number;
  radius: number;
  damage: number;
}

const PLACE_SOUND = '/sfx/manually-added/world/place-object.wav';
const PROXIMITY_HURT_SOUND = '/sfx/manually-added/voice/human/injured-3.wav';

export class PlacingSystem {
  private worldContainer: Container;
  private input: Input;
  private mapSystem: MapSystem;
  private interactableSystem: InteractableSystem;
  private enemySystem: EnemySystem | null = null;
  private bloodSystem: BloodSystem | null = null;
  private soundSystem: SoundSystem;

  private placingActive = false;
  private cursorOffsetX = 0;
  private cursorOffsetY = 1;
  private highlight: Graphics;
  private sprites: Sprite[] = [];
  private currentMapId = '';
  private cachedColliders: AABB[] = [];
  private collidersDirty = true;
  private damageTimer = 0;
  private textureCache = new Map<string, Texture>();

  constructor(
    worldContainer: Container,
    input: Input,
    mapSystem: MapSystem,
    interactableSystem: InteractableSystem,
    soundSystem: SoundSystem,
  ) {
    this.worldContainer = worldContainer;
    this.input = input;
    this.mapSystem = mapSystem;
    this.interactableSystem = interactableSystem;
    this.soundSystem = soundSystem;

    this.highlight = new Graphics();
    this.highlight.visible = false;
  }

  setEnemySystem(enemySystem: EnemySystem) {
    this.enemySystem = enemySystem;
  }

  setBloodSystem(bloodSystem: BloodSystem) {
    this.bloodSystem = bloodSystem;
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
    gameStore.getState().removeObject(this.currentMapId, tile.tileX, tile.tileY);
    this.removeSpriteAt(tile.tileX, tile.tileY);
    this.collidersDirty = true;
    this.soundSystem.play('/sfx/manually-added/world/wire-cut.wav');
    return true;
  }

  private getAdjacentBarbwireTile(): { tileX: number; tileY: number } | null {
    const state = gameStore.getState();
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
    const objects = gameStore.getState().getPlacedObjectsForMap(this.currentMapId);
    const blasts: ChainBlast[] = [];

    for (const obj of objects) {
      const meta = ITEM_REGISTRY[obj.itemId]?.metadata;
      if (!meta?._chainBlastRadius) continue;

      const cx = obj.tileX * TILE_SIZE + TILE_SIZE / 2;
      const cy = obj.tileY * TILE_SIZE + TILE_SIZE / 2;
      const dx = cx - x;
      const dy = cy - y;
      if (Math.sqrt(dx * dx + dy * dy) > radius) continue;

      gameStore.getState().removeObject(this.currentMapId, obj.tileX, obj.tileY);
      this.removeSpriteAt(obj.tileX, obj.tileY);
      this.collidersDirty = true;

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
   * The hit box is the same `_placedThrowableHitbox` a grenade bumps against — one declared
   * size for "the part of this object something can strike", rather than a second number
   * that could drift from it. Claiming removes it immediately, exactly like a cook-off, so
   * a burst of fire can't detonate the same tank twice.
   */
  claimShootableAt(x: number, y: number): ChainBlast | null {
    for (const obj of gameStore.getState().getPlacedObjectsForMap(this.currentMapId)) {
      const meta = ITEM_REGISTRY[obj.itemId]?.metadata;
      if (!meta?._shootable || !meta._chainBlastRadius) continue;

      const size = meta._placedThrowableHitbox ?? TILE_SIZE;
      const left = obj.tileX * TILE_SIZE + (TILE_SIZE - size) / 2;
      const top = obj.tileY * TILE_SIZE + (TILE_SIZE - size) / 2;
      if (x < left || x > left + size || y < top || y > top + size) continue;

      gameStore.getState().removeObject(this.currentMapId, obj.tileX, obj.tileY);
      this.removeSpriteAt(obj.tileX, obj.tileY);
      this.collidersDirty = true;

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
    const objects = gameStore.getState().getPlacedObjectsForMap(mapId);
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
  }

  /**
   * One solid box per placed object that declares `_placedSolid`; rebuilt only after a
   * placement or pickup. Objects without it contribute no collider at all, so a fuel can
   * doesn't stop bullets, throwables, or bodies.
   */
  getColliders(): AABB[] {
    if (!this.collidersDirty) return this.cachedColliders;
    const objects = gameStore.getState().getPlacedObjectsForMap(this.currentMapId)
      .filter((obj) => ITEM_REGISTRY[obj.itemId]?.metadata?._placedSolid);
    this.cachedColliders = objects.map((obj) => ({
      x: obj.tileX * TILE_SIZE,
      y: obj.tileY * TILE_SIZE,
      width: TILE_SIZE,
      height: TILE_SIZE,
    }));
    this.collidersDirty = false;
    return this.cachedColliders;
  }

  /**
   * True when a use press would open build mode: a placeable item is held, combat is
   * quiet, and nothing nearer wants the press. Drives the `(W) to build` hint, so the
   * prompt never advertises an entry that would be refused.
   */
  canEnterBuildMode(): boolean {
    if (this.placingActive) return false;
    if (!this.hasPlaceableEquipped() && !this.hasRetrievableInRange()) return false;
    if (this.enemySystem?.isInCombat()) return false;
    // An interactable in reach owns the use press (it reads CONSUME itself), so opening
    // build mode from the same press would fire both.
    if (this.interactableSystem.getPlayerProximityHint()) return false;
    return true;
  }

  /**
   * Claims a use press to open build mode. Returns whether the press was claimed —
   * including while build mode is already open, since this system reads its own keys and
   * the press must not fall through to consuming the held item.
   */
  tryEnterBuildMode(): boolean {
    if (this.placingActive) return true;
    if (!this.input.justPressed(Action.CONSUME)) return false;
    if (!this.hasPlaceableEquipped() && !this.hasRetrievableInRange()) return false;
    if (this.interactableSystem.getPlayerProximityHint()) return false;

    if (this.enemySystem?.isInCombat()) {
      showWarningPopup('In combat, cannot build!', { hideWhileInCombat: false });
      return true;
    }

    this.enterPlacingMode();
    return true;
  }

  /**
   * Colliders as a *thrown object* sees them: everything solid, plus the small
   * `_placedThrowableHitbox` box of things that only stop throwables. Not cached — this is
   * queried a handful of times per throw rather than every frame like `getColliders`.
   */
  getThrowableColliders(): AABB[] {
    const boxes = [...this.getColliders()];

    for (const obj of gameStore.getState().getPlacedObjectsForMap(this.currentMapId)) {
      const meta = ITEM_REGISTRY[obj.itemId]?.metadata;
      const size = meta?._placedThrowableHitbox;
      // Anything already solid contributed a full-tile box above.
      if (!size || meta?._placedSolid) continue;
      boxes.push({
        x: obj.tileX * TILE_SIZE + (TILE_SIZE - size) / 2,
        y: obj.tileY * TILE_SIZE + (TILE_SIZE - size) / 2,
        width: size,
        height: size,
      });
    }

    return boxes;
  }

  /**
   * Ticks proximity damage, then drives placement mode. Mode is opened by
   * `tryEnterBuildMode` and force-exited if combat starts, so the player can't build
   * while under attack.
   */
  update(dt: number) {
    this.tickDamage(dt);

    if (!this.placingActive) return;

    if (this.enemySystem?.isInCombat()) {
      this.exitPlacingMode();
      showWarningPopup('In combat, cannot build!', { hideWhileInCombat: false });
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
    const occupied = this.hasPlacedObjectAt(target.tileX, target.tileY);
    // A placed object that isn't retrievable (a C4 charge) reads as blocked rather than as
    // a pickup, so attack never offers to reclaim something that can't be reclaimed.
    const canRetrieve = this.getRetrievableAt(target.tileX, target.tileY) !== null;
    const valid = !occupied && this.hasPlaceableEquipped() && this.isTileOpen(target.tileX, target.tileY);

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
    if (!state.inventory.some((s) => s.itemId === equipped)) return false;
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

  private hasPlacedObjectAt(tileX: number, tileY: number): boolean {
    const objects = gameStore.getState().getPlacedObjectsForMap(this.currentMapId);
    return objects.some((o) => o.tileX === tileX && o.tileY === tileY);
  }

  /** The placed object on a tile if its item declares `_retrievable`, else null. */
  private getRetrievableAt(tileX: number, tileY: number) {
    const objects = gameStore.getState().getPlacedObjectsForMap(this.currentMapId);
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
    const objects = gameStore.getState().getPlacedObjectsForMap(this.currentMapId);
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
    state.placeObject({ itemId: equipped, mapId: this.currentMapId, tileX, tileY });
    this.createSprite(tileX, tileY, equipped);
    this.collidersDirty = true;
    this.soundSystem.play(PLACE_SOUND);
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

    gameStore.getState().removeObject(this.currentMapId, tileX, tileY);
    this.removeSpriteAt(tileX, tileY);
    this.collidersDirty = true;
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

    if (def?.sprite) {
      this.loadTexture(def.sprite, sprite);
    }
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

    this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE).fill({ color, alpha: HIGHLIGHT_FILL_ALPHA });
    this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE)
      .stroke({ color, width: HIGHLIGHT_STROKE_WIDTH, alpha: HIGHLIGHT_STROKE_ALPHA });

    if (!canRetrieve && !valid) {
      const near = BLOCKED_MARK_INSET;
      const far = TILE_SIZE - BLOCKED_MARK_INSET;
      this.highlight.moveTo(near, near).lineTo(far, far).stroke({ color, width: HIGHLIGHT_STROKE_WIDTH });
      this.highlight.moveTo(far, near).lineTo(near, far).stroke({ color, width: HIGHLIGHT_STROKE_WIDTH });
    }

    this.highlight.x = tileX * TILE_SIZE;
    this.highlight.y = tileY * TILE_SIZE;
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

    const objects = gameStore.getState().getPlacedObjectsForMap(this.currentMapId);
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
        state.modifyHealth(-contactDamage);
        this.soundSystem.play(PROXIMITY_HURT_SOUND);
        if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
          const cx = player.centerX;
          const cy = player.centerY;
          this.bloodSystem.spawnOnPlayer(cx, cy);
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
            this.enemySystem.damageEnemy(i, contactDamage, { alert: true });
          }
        }
      }
    }
  }

}
