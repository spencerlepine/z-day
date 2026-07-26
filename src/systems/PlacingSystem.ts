/**
 * PlacingSystem — placement mode UI, placed-object registry, colliders, and damage ticking.
 *
 * Placing mode activates automatically when the player's active slot contains a placeable
 * item. Scrolling slots (LZ/RZ) enters/exits placing mode. D-pad moves the cursor.
 * X confirms placement (consuming 1 item). F picks up existing barbed wire.
 *
 * Placed objects act as solid colliders and deal proximity damage (5 per second) to
 * any entity whose AABB overlaps or is within 1px of the placed object.
 */
import { Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { TILE_SIZE } from '../constants';
import { ITEM_REGISTRY } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AABB } from '../components/Physics';
import { Input } from '../components/Input';
import { MapSystem } from './MapSystem';
import { InteractableSystem } from './InteractableSystem';
import { EnemySystem } from './EnemySystem';
import { SoundSystem } from './SoundSystem';
import { BloodSystem, BLOOD_CHANCE } from './BloodSystem';
import { showWarningPopup } from '../ui/HudSlotBar';

const MAX_PLACE_RANGE = 5;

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

  isActive(): boolean {
    return this.placingActive;
  }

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

    if (this.input.justPressed('up')) this.moveCursor(0, -1);
    else if (this.input.justPressed('down')) this.moveCursor(0, 1);
    else if (this.input.justPressed('left')) this.moveCursor(-1, 0);
    else if (this.input.justPressed('right')) this.moveCursor(1, 0);

    if (this.input.justPressed('back')) {
      this.exitPlacingMode();
      return;
    }

    const target = this.getTargetTile();
    const valid = this.isTileOpen(target.tileX, target.tileY);
    const hasExisting = this.hasPlacedObjectAt(target.tileX, target.tileY);

    this.drawHighlight(target.tileX, target.tileY, valid, hasExisting);

    if (this.input.justPressed('attack') && valid && !hasExisting) {
      this.confirmPlacement(target.tileX, target.tileY);
      return;
    }

    if (this.input.justPressed('attack') && hasExisting) {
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
    if (this.aabbIntersects(tileBox, playerBox)) return false;

    if (this.enemySystem) {
      for (const enemy of this.enemySystem.getEnemies()) {
        const enemyBox: AABB = { x: enemy.x, y: enemy.y, width: enemy.hitboxW, height: enemy.hitboxH };
        if (this.aabbIntersects(tileBox, enemyBox)) return false;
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
    this.soundSystem.play('/sfx/interface/interface1.wav');
  }

  private pickUp(tileX: number, tileY: number) {
    const objects = gameStore.getState().getPlacedObjectsForMap(this.currentMapId);
    const obj = objects.find((o) => o.tileX === tileX && o.tileY === tileY);
    if (!obj) return;

    gameStore.getState().removeObject(this.currentMapId, tileX, tileY);
    gameStore.getState().addToInventory(obj.itemId, 1);
    this.removeSpriteAt(tileX, tileY);
    this.collidersDirty = true;
    this.soundSystem.play('/sfx/interface/interface1.wav');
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

  private async loadTexture(path: string, sprite: Sprite) {
    const cached = this.textureCache.get(path);
    if (cached) {
      sprite.texture = cached;
      sprite.tint = 0xffffff;
      return;
    }
    try {
      const texture = await Assets.load(path);
      if (texture && texture !== Texture.EMPTY) {
        texture.source.scaleMode = 'nearest';
        this.textureCache.set(path, texture);
        sprite.texture = texture;
        sprite.tint = 0xffffff;
      }
    } catch {
      // keep fallback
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

  private drawHighlight(tileX: number, tileY: number, valid: boolean, hasExisting: boolean) {
    this.highlight.clear();
    const worldX = tileX * TILE_SIZE;
    const worldY = tileY * TILE_SIZE;

    if (hasExisting) {
      // Yellow highlight for pickup
      this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE).fill({ color: 0xffff00, alpha: 0.3 });
      this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE).stroke({ color: 0xffff00, width: 0.5, alpha: 0.7 });
    } else if (valid) {
      this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE).fill({ color: 0x00ff00, alpha: 0.3 });
      this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE).stroke({ color: 0x00ff00, width: 0.5, alpha: 0.7 });
    } else {
      this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE).fill({ color: 0xff0000, alpha: 0.3 });
      this.highlight.rect(0, 0, TILE_SIZE, TILE_SIZE).stroke({ color: 0xff0000, width: 0.5, alpha: 0.7 });
      // Draw X
      this.highlight.moveTo(3, 3).lineTo(TILE_SIZE - 3, TILE_SIZE - 3).stroke({ color: 0xff0000, width: 0.5 });
      this.highlight.moveTo(TILE_SIZE - 3, 3).lineTo(3, TILE_SIZE - 3).stroke({ color: 0xff0000, width: 0.5 });
    }

    this.highlight.x = worldX;
    this.highlight.y = worldY;
  }

  private tickDamage(dt: number) {
    this.damageTimer += dt;
    if (this.damageTimer < 1.0) return;
    this.damageTimer -= 1.0;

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
    const proximity = PLAYER_STATS.speed;
    for (const obj of objects) {
      const objBox: AABB = {
        x: obj.tileX * TILE_SIZE - proximity,
        y: obj.tileY * TILE_SIZE - proximity,
        width: TILE_SIZE + proximity * 2,
        height: TILE_SIZE + proximity * 2,
      };

      if (!playerDamaged && this.aabbIntersects(playerBox, objBox)) {
        state.modifyHealth(-5);
        this.soundSystem.play('/sfx/NPC/slime/slime1.wav');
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
          if (this.aabbIntersects(enemyBox, objBox)) {
            const dead = enemy.takeDamage(5);
            if (dead) {
              this.enemySystem.killEnemy(i);
            }
          }
        }
      }
    }
  }

  private aabbIntersects(a: AABB, b: AABB): boolean {
    return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  }
}
