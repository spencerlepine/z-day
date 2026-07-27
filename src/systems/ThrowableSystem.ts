/**
 * ThrowableSystem — manages grenade, molotov, and c4 entities.
 *
 * Handles projectile flight, wall collision, fuse timers, fire zones,
 * c4 arming/proximity triggers, and explosion effects. All throwable
 * entities are transient (destroyed on chunk transition).
 */
import { Container, Graphics, Sprite, Texture } from 'pixi.js';
import { Camera } from '../components/Camera';
import { spriteAtlas } from './SpriteAtlas';
import { ThrowType } from '../entities/ItemRegistry';
import { EnemyState } from '../entities/Enemy';
import { DEBUG_MODE, TILE_SIZE } from '../constants';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AnimationSystem } from './AnimationSystem';
import { BloodSystem, BLOOD_CHANCE } from './BloodSystem';
import { EnemySystem } from './EnemySystem';
import { ItemSystem } from './ItemSystem';
import { MapSystem } from './MapSystem';
import { InteractableSystem } from './InteractableSystem';
import { SoundSystem } from './SoundSystem';

const SOUNDS = {
  explosion: '/sfx/battle/explosion.wav',
  glassBreak: '/sfx/battle/glass-break.wav',
  fireCrackle: '/sfx/battle/fire-crackle.wav',
  throwWhoosh: '/sfx/battle/throw-whoosh.wav',
};

enum ThrowableState {
  FLYING = 'flying',
  FUSE = 'fuse',
  ARMING = 'arming',
  ARMED = 'armed',
  BURNING = 'burning',
  EXPLODING = 'exploding',
  DONE = 'done',
}

interface ThrowableEntity {
  id: string;
  throwType: ThrowType;
  state: ThrowableState;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  dirX: number;
  dirY: number;
  speed: number;
  distTraveled: number;
  maxDist: number;
  sprite: Sprite;
  timer: number;
  damage: number;
  blastRadius: number;
  burnRadius: number;
  burnDuration: number;
  burnTickRate: number;
  burnTickTimer: number;
  fuseTimer: number;
  armDelay: number;
  isExplosive: boolean;
  debugCircle: Graphics | null;
}

export class ThrowableSystem {
  private entities: ThrowableEntity[] = [];
  private worldContainer: Container;
  private effectsLayer: Container | null = null;
  private mapSystem: MapSystem;
  private enemySystem: EnemySystem;
  private itemSystem: ItemSystem;
  private soundSystem: SoundSystem;
  private animationSystem: AnimationSystem;
  private bloodSystem: BloodSystem | null = null;
  private interactableSystem: InteractableSystem | null = null;
  private camera: Camera | null = null;
  private nextId = 0;
  private explosionLoaded = false;
  private fireLoaded = false;

  constructor(
    worldContainer: Container,
    mapSystem: MapSystem,
    enemySystem: EnemySystem,
    itemSystem: ItemSystem,
    soundSystem: SoundSystem,
    animationSystem: AnimationSystem,
  ) {
    this.worldContainer = worldContainer;
    this.mapSystem = mapSystem;
    this.enemySystem = enemySystem;
    this.itemSystem = itemSystem;
    this.soundSystem = soundSystem;
    this.animationSystem = animationSystem;
  }

  setBloodSystem(bloodSystem: BloodSystem) {
    this.bloodSystem = bloodSystem;
  }

  setInteractableSystem(interactableSystem: InteractableSystem) {
    this.interactableSystem = interactableSystem;
  }

  setCamera(camera: Camera) {
    this.camera = camera;
  }

  /**
   * Container drawn between the floor and the walls/buildings. Effect sprites
   * (molotov fire, explosions) are reparented here so they render below walls,
   * chests and enemies but above the ground tiles.
   */
  setEffectsLayer(effectsLayer: Container) {
    this.effectsLayer = effectsLayer;
  }

  async init() {
    try {
      await this.animationSystem.load('explosion', '/sprites/effects/explosion.json');
      this.explosionLoaded = true;
    } catch { /* fallback to no-animation */ }
    try {
      await this.animationSystem.load('fire', '/sprites/effects/fire.json');
      this.fireLoaded = true;
    } catch { /* fallback */ }
  }

  spawnGrenade(fromX: number, fromY: number, toX: number, toY: number, meta: Record<string, any>) {
    const entity = this.createEntity(ThrowType.GRENADE, fromX, fromY, toX, toY, meta);
    entity.fuseTimer = meta._fuseTimer ?? 1.5;
    entity.blastRadius = (meta._blastRadius ?? 2.0) * TILE_SIZE;
    entity.damage = meta.attackStat ?? 50;
    this.soundSystem.play(SOUNDS.throwWhoosh);
  }

  spawnMolotov(fromX: number, fromY: number, toX: number, toY: number, meta: Record<string, any>) {
    const entity = this.createEntity(ThrowType.MOLOTOV, fromX, fromY, toX, toY, meta);
    entity.burnRadius = (meta._burnRadius ?? 1.5) * TILE_SIZE;
    entity.burnDuration = meta._burnDuration ?? 2.0;
    entity.burnTickRate = meta._burnTickRate ?? 0.3;
    entity.damage = meta.attackStat ?? 15;
    this.soundSystem.play(SOUNDS.throwWhoosh);
  }

  placeC4(x: number, y: number, meta: Record<string, any>) {
    const entity = this.createEntity(ThrowType.C4, x, y, x, y, meta);
    entity.speed = 0;
    entity.state = ThrowableState.ARMING;
    entity.armDelay = meta._armDelay ?? 1.0;
    entity.blastRadius = (meta._blastRadius ?? 2.5) * TILE_SIZE;
    entity.damage = meta.attackStat ?? 200;
    entity.timer = 0;
  }

  update(dt: number) {
    for (let i = this.entities.length - 1; i >= 0; i--) {
      const e = this.entities[i];

      switch (e.state) {
        case ThrowableState.FLYING:
          this.updateFlying(e, dt);
          break;
        case ThrowableState.FUSE:
          this.updateFuse(e, dt);
          break;
        case ThrowableState.ARMING:
          this.updateArming(e, dt);
          break;
        case ThrowableState.ARMED:
          this.updateArmed(e);
          break;
        case ThrowableState.BURNING:
          this.updateBurning(e, dt);
          break;
        case ThrowableState.EXPLODING:
          this.updateExploding(e, dt);
          break;
        case ThrowableState.DONE:
          this.removeEntity(i);
          break;
      }
    }
  }

  clearAll() {
    for (const e of this.entities) {
      e.sprite.parent?.removeChild(e.sprite);
      if (e.debugCircle) this.worldContainer.removeChild(e.debugCircle);
    }
    this.entities = [];
  }

  private createEntity(
    throwType: ThrowType,
    fromX: number, fromY: number,
    toX: number, toY: number,
    meta: Record<string, any>,
  ): ThrowableEntity {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const maxRange = (meta._throwRange ?? 5) * TILE_SIZE;
    const clampedDist = Math.min(dist, maxRange);

    let dirX = 0, dirY = 1;
    if (dist > 0) {
      dirX = dx / dist;
      dirY = dy / dist;
    }

    const sprite = new Sprite(Texture.WHITE);
    sprite.width = 8;
    sprite.height = 8;
    sprite.tint = throwType === ThrowType.GRENADE ? 0x556633 : throwType === ThrowType.MOLOTOV ? 0xcc6600 : 0x444444;
    sprite.x = fromX - 4;
    sprite.y = fromY - 4;
    this.worldContainer.addChild(sprite);

    this.loadItemSprite(meta._sprite, sprite);

    const id = `throwable_${this.nextId++}`;
    const entity: ThrowableEntity = {
      id,
      throwType,
      state: ThrowableState.FLYING,
      x: fromX,
      y: fromY,
      targetX: fromX + dirX * clampedDist,
      targetY: fromY + dirY * clampedDist,
      dirX,
      dirY,
      speed: (meta._throwSpeed ?? 6) * TILE_SIZE,
      distTraveled: 0,
      maxDist: clampedDist,
      sprite,
      timer: 0,
      damage: meta.attackStat ?? 0,
      blastRadius: 0,
      burnRadius: 0,
      burnDuration: 0,
      burnTickRate: 0,
      burnTickTimer: 0,
      fuseTimer: 0,
      armDelay: 0,
      isExplosive: !!meta._blastRadius,
      debugCircle: null,
    };

    this.entities.push(entity);
    return entity;
  }

  private async loadItemSprite(frameName: string | undefined, sprite: Sprite) {
    if (!frameName) return;
    const tex = await spriteAtlas.getTextureAsync(frameName);
    if (tex) {
      sprite.texture = tex;
    }
  }

  private updateFlying(e: ThrowableEntity, dt: number) {
    const step = e.speed * dt;
    e.distTraveled += step;

    if (e.distTraveled >= e.maxDist) {
      e.x = e.targetX;
      e.y = e.targetY;
      this.land(e);
      return;
    }

    const newX = e.x + e.dirX * step;
    const newY = e.y + e.dirY * step;

    if (this.isSolidAt(newX, newY)) {
      this.land(e);
      return;
    }

    e.x = newX;
    e.y = newY;
    e.sprite.x = e.x - 4;
    e.sprite.y = e.y - 4;
  }

  private land(e: ThrowableEntity) {
    e.sprite.x = e.x - 4;
    e.sprite.y = e.y - 4;

    switch (e.throwType) {
      case ThrowType.GRENADE:
        e.state = ThrowableState.FUSE;
        e.timer = 0;
        if (DEBUG_MODE) this.showDebugRadius(e, e.blastRadius, 0xff4400);
        break;
      case ThrowType.MOLOTOV:
        e.state = ThrowableState.BURNING;
        e.timer = 0;
        e.burnTickTimer = 0;
        this.soundSystem.playAt(SOUNDS.glassBreak, e.x, e.y);
        this.startFireVisual(e);
        if (DEBUG_MODE) this.showDebugRadius(e, e.burnRadius, 0xff6600);
        break;
      case ThrowType.C4:
        e.state = ThrowableState.ARMING;
        e.timer = 0;
        break;
    }
  }

  private updateFuse(e: ThrowableEntity, dt: number) {
    e.timer += dt;
    // Blink the sprite while fuse is active
    e.sprite.alpha = Math.sin(e.timer * 12) > 0 ? 1 : 0.4;

    if (e.timer >= e.fuseTimer) {
      this.explode(e);
    }
  }

  private updateArming(e: ThrowableEntity, dt: number) {
    e.timer += dt;
    e.sprite.alpha = Math.sin(e.timer * 8) > 0 ? 1 : 0.5;

    if (e.timer >= e.armDelay) {
      e.state = ThrowableState.ARMED;
      e.sprite.alpha = 1;
      if (DEBUG_MODE) this.showDebugRadius(e, e.blastRadius, 0xff0000);
    }
  }

  private updateArmed(e: ThrowableEntity) {
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    const triggerRadius = 6;

    // Check player overlap
    const pdx = playerCX - e.x;
    const pdy = playerCY - e.y;
    if (Math.sqrt(pdx * pdx + pdy * pdy) <= triggerRadius) {
      this.explode(e);
      return;
    }

    // Check enemy overlap
    const enemies = this.enemySystem.getEnemies();
    for (const enemy of enemies) {
      if (enemy.state === EnemyState.SPAWNING) continue;
      const edx = enemy.centerX - e.x;
      const edy = enemy.centerY - e.y;
      if (Math.sqrt(edx * edx + edy * edy) <= triggerRadius) {
        this.explode(e);
        return;
      }
    }
  }

  private updateBurning(e: ThrowableEntity, dt: number) {
    e.timer += dt;
    e.burnTickTimer += dt;

    // Update fire animation
    if (this.fireLoaded) {
      const tex = this.animationSystem.update(e.id, dt);
      if (tex) e.sprite.texture = tex;
    }

    if (e.burnTickTimer >= e.burnTickRate) {
      e.burnTickTimer -= e.burnTickRate;
      this.soundSystem.playAt(SOUNDS.fireCrackle, e.x, e.y);
      this.applyBurnDamage(e);
    }

    if (e.timer >= e.burnDuration) {
      e.state = ThrowableState.DONE;
    }
  }

  private updateExploding(e: ThrowableEntity, dt: number) {
    e.timer += dt;

    if (this.explosionLoaded) {
      const tex = this.animationSystem.update(e.id, dt);
      if (tex) e.sprite.texture = tex;
    }

    if (e.timer >= 0.6) {
      e.state = ThrowableState.DONE;
    }
  }

  private explode(e: ThrowableEntity) {
    this.soundSystem.playAt(SOUNDS.explosion, e.x, e.y);
    if (this.camera) this.camera.shake();

    // Deal blast damage to enemies
    const enemies = this.enemySystem.getEnemies();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - e.x;
      const dy = enemy.centerY - e.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= e.blastRadius) {
        const dead = enemy.takeDamage(e.damage);
        this.soundSystem.playAtOnce(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY, enemy.id);
        if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
          this.bloodSystem.spawnOnEnemy(enemy.centerX, enemy.centerY);
        }
        if (dead) {
          const killed = this.enemySystem.killEnemy(i);
          this.itemSystem.dropEnemyLoot(killed);
        }
      }
    }

    // Blast damages the player too
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const dx = playerCX - e.x;
    const dy = playerCY - e.y;
    if (Math.sqrt(dx * dx + dy * dy) <= e.blastRadius) {
      state.modifyHealth(-e.damage);
    }

    if (e.isExplosive && this.interactableSystem) {
      this.interactableSystem.applyExplosionDamage(e.x, e.y, e.blastRadius, e.damage);
    }

    // Switch to explosion animation
    e.state = ThrowableState.EXPLODING;
    e.timer = 0;
    e.sprite.width = 32;
    e.sprite.height = 32;
    e.sprite.x = e.x - 16;
    e.sprite.y = e.y - 16;
    e.sprite.tint = 0xffffff;
    e.sprite.alpha = 1;

    // Explosion renders below walls/buildings, chests and enemies but above the floor.
    this.moveToEffectsLayer(e.sprite);

    if (this.explosionLoaded) {
      this.animationSystem.play(e.id, 'explosion_0', 'explosion');
    }

    if (e.debugCircle) {
      this.worldContainer.removeChild(e.debugCircle);
      e.debugCircle = null;
    }
  }

  private applyBurnDamage(e: ThrowableEntity) {
    // Damage enemies in burn radius
    const enemies = this.enemySystem.getEnemies();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - e.x;
      const dy = enemy.centerY - e.y;
      if (Math.sqrt(dx * dx + dy * dy) <= e.burnRadius) {
        const dead = enemy.takeDamage(e.damage);
        this.soundSystem.playAtOnce(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY, enemy.id);
        if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
          this.bloodSystem.spawnOnEnemy(enemy.centerX, enemy.centerY);
        }
        if (dead) {
          const killed = this.enemySystem.killEnemy(i);
          this.itemSystem.dropEnemyLoot(killed);
        }
      }
    }

    // Damage player if in radius (molotov friendly fire)
    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const dx = playerCX - e.x;
    const dy = playerCY - e.y;
    if (Math.sqrt(dx * dx + dy * dy) <= e.burnRadius) {
      state.modifyHealth(-e.damage);
    }
  }

  /** Reparents a sprite into the ground-level effects layer, if one is set. */
  private moveToEffectsLayer(sprite: Sprite) {
    if (this.effectsLayer && sprite.parent !== this.effectsLayer) {
      this.effectsLayer.addChild(sprite);
    }
  }

  private startFireVisual(e: ThrowableEntity) {
    // Scale the flames to overfill the burn radius so the fire reads as a
    // real blaze rather than a tiny sprite. Damage radius (burnRadius) is
    // unchanged — this only affects the visual size.
    const size = e.burnRadius * 2.4;
    e.sprite.width = size;
    e.sprite.height = size;
    e.sprite.x = e.x - size / 2;
    e.sprite.y = e.y - size / 2;
    e.sprite.tint = 0xffffff;

    // Flames render below walls/buildings, chests and enemies but above the floor.
    this.moveToEffectsLayer(e.sprite);

    if (this.fireLoaded) {
      this.animationSystem.play(e.id, 'fire_0', 'fire');
    } else {
      e.sprite.tint = 0xff6600;
    }
  }

  private showDebugRadius(e: ThrowableEntity, radius: number, color: number) {
    if (e.debugCircle) {
      this.worldContainer.removeChild(e.debugCircle);
    }
    const g = new Graphics();
    g.circle(0, 0, radius);
    g.stroke({ color, width: 0.5, alpha: 0.4 });
    g.x = e.x;
    g.y = e.y;
    this.worldContainer.addChild(g);
    e.debugCircle = g;
  }

  private isSolidAt(x: number, y: number): boolean {
    const state = gameStore.getState();
    const chunk = this.mapSystem.getChunk(state.currentMap);
    if (!chunk) return false;
    const col = Math.floor(x / TILE_SIZE);
    const row = Math.floor(y / TILE_SIZE);
    if (col < 0 || row < 0 || col >= chunk.width || row >= chunk.height) return true;
    const grid = this.mapSystem.getSolidGrid(chunk);
    if (grid[row * chunk.width + col] === 1) return true;

    if (this.interactableSystem) {
      const colliders = this.interactableSystem.getColliders();
      for (const c of colliders) {
        if (x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height) return true;
      }
    }
    return false;
  }

  private removeEntity(index: number) {
    const e = this.entities[index];
    e.sprite.parent?.removeChild(e.sprite);
    if (e.debugCircle) this.worldContainer.removeChild(e.debugCircle);
    this.entities.splice(index, 1);
  }
}
