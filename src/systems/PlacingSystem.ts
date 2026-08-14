/**
 * PlacingSystem — placement mode UI, placed-object registry, colliders, and damage ticking.
 *
 * Placing mode activates automatically when the player scrolls to a slot holding a
 * placeable item, and exits when they scroll away, press back, or combat starts.
 * D-pad moves the placement cursor; the attack key confirms a placement (consuming 1
 * item) or picks a placed object back up.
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

/** Damage a placed object deals per tick to anything overlapping it. */
const PROXIMITY_DAMAGE = 5;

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
  private lastActiveSlot = -1;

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

  /** Whether the placement cursor is over an existing placed object (for Remove hint). */
  isCursorOnExisting(): boolean {
    if (!this.placingActive) return false;
    const target = this.getTargetTile();
    return this.hasPlacedObjectAt(target.tileX, target.tileY);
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

    const px = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const py = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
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

  /** One solid box per placed object; rebuilt only after a placement or pickup. */
  getColliders(): AABB[] {
    if (!this.collidersDirty) return this.cachedColliders;
    const objects = gameStore.getState().getPlacedObjectsForMap(this.currentMapId);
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
   * Ticks proximity damage, then drives placement mode. Mode is entered on a slot
   * change to a placeable item and force-exited if combat starts, so the player can't
   * build while under attack.
   */
  update(dt: number) {
    this.tickDamage(dt);

    const state = gameStore.getState();
    const slotChanged = state.activeSlotIndex !== this.lastActiveSlot;
    this.lastActiveSlot = state.activeSlotIndex;

    const inCombat = this.enemySystem?.isInCombat() ?? false;

    if (this.placingActive && inCombat) {
      this.exitPlacingMode();
      showWarningPopup('In combat, cannot place!');
      return;
    }

    if (this.placingActive && !this.shouldEnterPlacingMode()) {
      this.exitPlacingMode();
      return;
    }

    if (!this.placingActive && slotChanged && this.shouldEnterPlacingMode()) {
      if (inCombat) {
        showWarningPopup('In combat, cannot place!');
      } else {
        this.enterPlacingMode();
      }
    }

    if (!this.placingActive) return;

    if (this.input.justPressed(Action.UP)) this.moveCursor(0, -1);
    else if (this.input.justPressed(Action.DOWN)) this.moveCursor(0, 1);
    else if (this.input.justPressed(Action.LEFT)) this.moveCursor(-1, 0);
    else if (this.input.justPressed(Action.RIGHT)) this.moveCursor(1, 0);

    if (this.input.justPressed(Action.BACK)) {
      this.exitPlacingMode();
      return;
    }

    const target = this.getTargetTile();
    const valid = this.isTileOpen(target.tileX, target.tileY);
    const hasExisting = this.hasPlacedObjectAt(target.tileX, target.tileY);

    this.drawHighlight(target.tileX, target.tileY, valid, hasExisting);

    if (this.input.justPressed(Action.ATTACK) && valid && !hasExisting) {
      this.confirmPlacement(target.tileX, target.tileY);
      return;
    }

    if (this.input.justPressed(Action.ATTACK) && hasExisting) {
      this.pickUp(target.tileX, target.tileY);
      return;
    }
  }

  private shouldEnterPlacingMode(): boolean {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    if (!equipped) return false;
    const def = ITEM_REGISTRY[equipped];
    if (!def?.metadata?._placeable) return false;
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
    const state = gameStore.getState();
    const px = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const py = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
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

  private pickUp(tileX: number, tileY: number) {
    const objects = gameStore.getState().getPlacedObjectsForMap(this.currentMapId);
    const obj = objects.find((o) => o.tileX === tileX && o.tileY === tileY);
    if (!obj) return;

    gameStore.getState().removeObject(this.currentMapId, tileX, tileY);
    gameStore.getState().addToInventory(obj.itemId, 1);
    this.removeSpriteAt(tileX, tileY);
    this.collidersDirty = true;
    this.soundSystem.play(PLACE_SOUND);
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
  private drawHighlight(tileX: number, tileY: number, valid: boolean, hasExisting: boolean) {
    this.highlight.clear();

    const color = hasExisting
      ? HIGHLIGHT_COLORS.pickup
      : valid
        ? HIGHLIGHT_COLORS.valid
        : HIGHLIGHT_COLORS.blocked;

    this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE).fill({ color, alpha: HIGHLIGHT_FILL_ALPHA });
    this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE)
      .stroke({ color, width: HIGHLIGHT_STROKE_WIDTH, alpha: HIGHLIGHT_STROKE_ALPHA });

    if (!hasExisting && !valid) {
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
   * most once per tick regardless of how many objects they touch.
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
      const objBox: AABB = {
        x: obj.tileX * TILE_SIZE - proximity,
        y: obj.tileY * TILE_SIZE - proximity,
        width: TILE_SIZE + proximity * 2,
        height: TILE_SIZE + proximity * 2,
      };

      if (!playerDamaged && !this.placingActive && Physics.intersects(playerBox, objBox)) {
        state.modifyHealth(-PROXIMITY_DAMAGE);
        this.soundSystem.play(PROXIMITY_HURT_SOUND);
        if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
          const cx = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
          const cy = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
          this.bloodSystem.spawnOnPlayer(cx, cy);
        }
        playerDamaged = true;
      }

      if (this.enemySystem) {
        const enemies = this.enemySystem.getEnemies();
        for (let i = enemies.length - 1; i >= 0; i--) {
          const enemy = enemies[i];
          const enemyBox: AABB = { x: enemy.x, y: enemy.y, width: enemy.hitboxW, height: enemy.hitboxH };
          if (Physics.intersects(enemyBox, objBox)) {
            const dead = enemy.takeDamage(PROXIMITY_DAMAGE);
            if (dead) {
              this.enemySystem.killEnemy(i);
            }
          }
        }
      }
    }
  }

}
