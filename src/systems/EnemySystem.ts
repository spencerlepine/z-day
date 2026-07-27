/**
 * EnemySystem — spawning, AI state machine, pathfinding, and death for enemies.
 *
 * Spawn Strategy:
 *  - Each chunk declares a Difficulty; this selects max enemy count and wave config.
 *  - Initial batch spawns on chunk load, then periodic waves fill to max.
 *  - Enemies spawn on open tiles outside a safety radius around the player.
 *
 * AI State Machine (per enemy): spawning → idle ↔ wander ↔ chase → attack → chase
 *  - idle: waits, transitions to wander after random duration or chase if player is near
 *  - wander: moves to random nearby tile, returns to idle on arrival
 *  - chase: A* pathfinding toward player, recalculated every 0.5s
 *  - attack: plays attack anim, deals damage, then returns to chase
 *
 * Only enemies near the camera are updated (performance cull).
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { AnimationSystem } from './AnimationSystem';
import { BloodSystem, BLOOD_CHANCE } from './BloodSystem';
import { MapSystem, MapChunk } from './MapSystem';
import { Camera } from '../components/Camera';
import { Physics, AABB } from '../components/Physics';
import { SoundSystem } from './SoundSystem';
import { Enemy, EnemyState } from '../entities/Enemy';
import {
  ENEMY_TYPES,
  EnemyType,
  SPAWN_WEIGHTS,
  Difficulty,
  MAX_ENEMY_COUNT,
  SPAWN_WAVE_CONFIG,
  SpawnWaveConfig,
} from '../entities/EnemyTypes';
import { findPath } from '../components/Pathfinding';
import { gameStore } from '../state/gameStore';
import { DEBUG_MODE, TILE_SIZE } from '../constants';
import { PLAYER_SOUNDS, PLAYER_STATS } from '../entities/PlayerConfig';
const SPAWN_SAFETY_RADIUS = 3;
const WANDER_RANGE = 2;
const PATH_RECALC_INTERVAL = 0.5;
// Spawn sheets are a 10-frame emergence (empty → dirt mound → zombie crawls up).
// At AnimationSystem's 0.12s/frame this is 1.2s; hold the enemy in 'spawning'
// until the full sequence has played before it becomes active.
const SPAWN_ANIM_FRAMES = 10;
const SPAWN_ANIM_DURATION = SPAWN_ANIM_FRAMES * 0.12;

function getAnimPrefix(spritePath: string): string {
  if (spritePath.includes('entities/enemy/bloater')) return 'enemy_bloater_';
  if (spritePath.includes('entities/enemy/revenant')) return 'enemy_revenant_';
  return 'enemy_shambler_';
}

export class EnemySystem {
  private enemies: Enemy[] = [];
  private animationSystem: AnimationSystem;
  private mapSystem: MapSystem;
  private camera: Camera;
  private soundSystem: SoundSystem;
  private worldContainer: Container;
  private bloodSystem: BloodSystem | null = null;
  private nextId = 0;
  private assetsLoaded = false;
  private playerDead = false;

  private spawnTimer = 0;
  private nextSpawnDelay = 0;
  private currentMaxCount = 0;
  private currentWaveConfig: SpawnWaveConfig | null = null;
  private currentChunkRef: MapChunk | null = null;

  constructor(
    animationSystem: AnimationSystem,
    mapSystem: MapSystem,
    camera: Camera,
    soundSystem: SoundSystem,
    worldContainer: Container,
  ) {
    this.animationSystem = animationSystem;
    this.mapSystem = mapSystem;
    this.camera = camera;
    this.soundSystem = soundSystem;
    this.worldContainer = worldContainer;
  }

  setBloodSystem(bloodSystem: BloodSystem) {
    this.bloodSystem = bloodSystem;
  }

  setPlayerDead(dead: boolean) {
    this.playerDead = dead;
    if (dead) {
      for (const enemy of this.enemies) {
        if (enemy.state === EnemyState.CHASE || enemy.state === EnemyState.ATTACK) {
          enemy.state = EnemyState.WANDER;
          enemy.stateTimer = 0;
          enemy.path = null;
        }
      }
    }
  }

  async init() {
    await this.animationSystem.load('enemy_shambler_idle', '/sprites/entities/enemy/shambler/idle.json');
    await this.animationSystem.load('enemy_shambler_run', '/sprites/entities/enemy/shambler/run.json');
    await this.animationSystem.load('enemy_shambler_attack', '/sprites/entities/enemy/shambler/attack.json');
    await this.animationSystem.load('enemy_shambler_spawn', '/sprites/entities/enemy/shambler/spawn.json');
    await this.animationSystem.load('enemy_bloater_idle', '/sprites/entities/enemy/bloater/idle.json');
    await this.animationSystem.load('enemy_bloater_run', '/sprites/entities/enemy/bloater/run.json');
    await this.animationSystem.load('enemy_bloater_attack', '/sprites/entities/enemy/bloater/attack.json');
    await this.animationSystem.load('enemy_bloater_spawn', '/sprites/entities/enemy/bloater/spawn.json');
    await this.animationSystem.load('enemy_revenant_idle', '/sprites/entities/enemy/revenant/idle.json');
    await this.animationSystem.load('enemy_revenant_run', '/sprites/entities/enemy/revenant/run.json');
    await this.animationSystem.load('enemy_revenant_attack', '/sprites/entities/enemy/revenant/attack.json');
    await this.animationSystem.load('enemy_revenant_spawn', '/sprites/entities/enemy/revenant/spawn.json');
    this.assetsLoaded = true;
  }

  spawnForChunk(chunk: MapChunk) {
    this.clearAll();
    if (!this.assetsLoaded) return;

    const diff = chunk.difficulty ?? Difficulty.SAFE;
    const maxCount = MAX_ENEMY_COUNT[diff] ?? 0;
    const waveConfig = SPAWN_WAVE_CONFIG[diff];
    if (maxCount === 0) return;

    this.currentMaxCount = maxCount;
    this.currentWaveConfig = waveConfig;
    this.currentChunkRef = chunk;

    const initialCount = Math.min(waveConfig.initialCount, maxCount);
    this.spawnBatch(chunk, initialCount);
    this.scheduleNextSpawn();
  }

  private scheduleNextSpawn() {
    if (!this.currentWaveConfig) return;
    const { intervalMin, intervalMax } = this.currentWaveConfig;
    this.spawnTimer = 0;
    this.nextSpawnDelay = intervalMin + Math.random() * (intervalMax - intervalMin);
  }

  private spawnBatch(chunk: MapChunk, count: number) {
    if (count <= 0) return;

    const openTiles = this.getOpenTiles(chunk);
    if (openTiles.length === 0) return;

    const playerPos = gameStore.getState().playerPosition;
    const playerTileX = Math.floor(playerPos.x / TILE_SIZE);
    const playerTileY = Math.floor(playerPos.y / TILE_SIZE);

    const safeTiles = openTiles.filter((t) => {
      const dx = t.col - playerTileX;
      const dy = t.row - playerTileY;
      return Math.abs(dx) > SPAWN_SAFETY_RADIUS || Math.abs(dy) > SPAWN_SAFETY_RADIUS;
    });

    const spawnPool = safeTiles.length > 0 ? safeTiles : openTiles;
    const actual = Math.min(count, spawnPool.length);

    const shuffled = spawnPool.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    for (let i = 0; i < actual; i++) {
      const tile = shuffled[i];
      this.spawnSingleEnemy(tile.col, tile.row);
    }
  }

  private spawnSingleEnemy(col: number, row: number) {
    const typeName = this.pickRandomType();
    const typeDef = ENEMY_TYPES[typeName];
    const id = `enemy_${this.nextId++}`;
    const enemy = new Enemy(id, typeName, typeDef, col * TILE_SIZE, row * TILE_SIZE);

    const prefix = getAnimPrefix(typeDef.sprite);
    const initialTex = this.animationSystem.getSet(`${prefix}spawn`)?.textures['spawn_down_0'];
    if (initialTex) {
      enemy.sprite = new Sprite(initialTex);
    } else {
      const fallback = this.animationSystem.getSet(`${prefix}idle`)?.textures['idle_down_0'];
      enemy.sprite = new Sprite(fallback);
    }
    enemy.sprite.x = enemy.x - enemy.hitboxOffsetX;
    enemy.sprite.y = enemy.y - enemy.hitboxOffsetY;
    this.worldContainer.addChild(enemy.sprite);

    const awarenessRadius = typeDef.stats.awarenessRadius * TILE_SIZE;
    if (DEBUG_MODE) {
      enemy.debugRadius = new Graphics();
      enemy.debugRadius.circle(enemy.hitboxW / 2, enemy.hitboxH / 2, awarenessRadius);
      enemy.debugRadius.stroke({ color: 0xffff00, width: 0.5, alpha: 0.3 });
      enemy.debugRadius.circle(enemy.hitboxW / 2, enemy.hitboxH / 2, typeDef.stats.attackRadius * TILE_SIZE);
      enemy.debugRadius.stroke({ color: 0xff0000, width: 0.5, alpha: 0.5 });
      enemy.debugRadius.x = enemy.x;
      enemy.debugRadius.y = enemy.y;
      this.worldContainer.addChild(enemy.debugRadius);

      enemy.debugBox = new Graphics();
      enemy.debugBox.rect(0, 0, enemy.hitboxW, enemy.hitboxH);
      enemy.debugBox.stroke({ color: 0xff0000, width: 0.5 });
      enemy.debugBox.x = enemy.x;
      enemy.debugBox.y = enemy.y;
      this.worldContainer.addChild(enemy.debugBox);
    }

    enemy.healthBar = new Graphics();
    enemy.healthBar.visible = false;
    this.worldContainer.addChild(enemy.healthBar);

    this.animationSystem.play(id, 'spawn_down', `${prefix}spawn`);
    this.soundSystem.playAt(typeDef.sounds.spawnSound, enemy.centerX, enemy.centerY);
    this.enemies.push(enemy);
  }

  clearAll() {
    for (const enemy of this.enemies) {
      this.worldContainer.removeChild(enemy.sprite);
      if (enemy.debugBox) this.worldContainer.removeChild(enemy.debugBox);
      if (enemy.debugRadius) this.worldContainer.removeChild(enemy.debugRadius);
      this.worldContainer.removeChild(enemy.healthBar);
    }
    this.enemies = [];
    this.spawnTimer = 0;
    this.nextSpawnDelay = 0;
    this.currentWaveConfig = null;
    this.currentChunkRef = null;
    this.currentMaxCount = 0;
  }

  getEnemies(): Enemy[] {
    return this.enemies;
  }

  isInCombat(): boolean {
    return this.enemies.some((e) => e.state === EnemyState.CHASE || e.state === EnemyState.ATTACK);
  }

  update(dt: number, extraColliders?: AABB[]) {
    if (this.currentWaveConfig && this.currentChunkRef && this.enemies.length < this.currentMaxCount) {
      this.spawnTimer += dt;
      if (this.spawnTimer >= this.nextSpawnDelay) {
        const { batchMin, batchMax } = this.currentWaveConfig;
        const batchSize = batchMin + Math.floor(Math.random() * (batchMax - batchMin + 1));
        const remaining = this.currentMaxCount - this.enemies.length;
        this.spawnBatch(this.currentChunkRef, Math.min(batchSize, remaining));
        this.scheduleNextSpawn();
      }
    }

    const playerState = gameStore.getState();
    const playerCX = playerState.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = playerState.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const currentChunk = this.mapSystem.getChunk(playerState.currentMap);
    let colliders = currentChunk ? this.mapSystem.getColliders(currentChunk) : [];
    if (extraColliders && extraColliders.length > 0) {
      colliders = colliders.concat(extraColliders);
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const enemy = this.enemies[i];

      if (!this.isNearCamera(enemy)) continue;

      if (enemy.attackCooldownTimer > 0) {
        enemy.attackCooldownTimer -= dt;
      }

      switch (enemy.state) {
        case EnemyState.SPAWNING:
          this.updateSpawning(enemy, dt);
          break;
        case EnemyState.IDLE:
          this.updateIdle(enemy, dt, playerCX, playerCY);
          break;
        case EnemyState.WANDER:
          this.updateWander(enemy, dt, playerCX, playerCY, colliders);
          break;
        case EnemyState.CHASE:
          this.updateChase(enemy, dt, playerCX, playerCY, colliders);
          break;
        case EnemyState.ATTACK:
          this.updateAttack(enemy, dt, playerCX, playerCY);
          break;
      }

      enemy.sprite.x = enemy.x - enemy.hitboxOffsetX;
      enemy.sprite.y = enemy.y - enemy.hitboxOffsetY;
      if (enemy.debugBox) {
        enemy.debugBox.x = enemy.x;
        enemy.debugBox.y = enemy.y;
      }
      if (enemy.debugRadius) {
        enemy.debugRadius.x = enemy.x;
        enemy.debugRadius.y = enemy.y;
      }

      if (enemy.healthBarTimer > 0) {
        enemy.healthBarTimer -= dt;
        this.drawHealthBar(enemy);
        enemy.healthBar.visible = true;
      } else {
        enemy.healthBar.visible = false;
      }

      if (enemy.typeDef.sounds.idleSound && enemy.state !== EnemyState.SPAWNING) {
        enemy.idleSoundTimer -= dt;
        if (enemy.idleSoundTimer <= 0) {
          this.soundSystem.playAt(enemy.typeDef.sounds.idleSound, enemy.centerX, enemy.centerY);
          const [min, max] = enemy.typeDef.sounds.idleSoundInterval;
          enemy.idleSoundTimer = min + Math.random() * (max - min);
        }
      }
    }
  }

  private updateSpawning(enemy: Enemy, dt: number) {
    enemy.stateTimer += dt;

    // Once the emergence has fully played, hold on the last frame and go active.
    // (Guard the transition before advancing so the looping animation never wraps
    // back to the empty frame 0 for a flicker.)
    if (enemy.stateTimer >= SPAWN_ANIM_DURATION) {
      this.transition(enemy, EnemyState.IDLE);
      return;
    }

    const tex = this.animationSystem.update(enemy.id, dt);
    if (tex) enemy.sprite.texture = tex;
  }

  private updateIdle(enemy: Enemy, dt: number, playerCX: number, playerCY: number) {
    if (!this.playerDead) {
      const dist = this.distTo(enemy, playerCX, playerCY);
      const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
      if (dist <= awareness) {
        this.transition(enemy, EnemyState.CHASE);
        return;
      }
    }

    enemy.stateTimer += dt;
    if (enemy.stateTimer >= enemy.idleDuration) {
      this.pickWanderTarget(enemy);
      this.transition(enemy, EnemyState.WANDER);
      return;
    }

    const prefix = getAnimPrefix(enemy.typeDef.sprite);
    const lookupDir = enemy.direction === 'left' ? 'right' : enemy.direction;
    const animKey = `idle_${lookupDir}`;
    this.animationSystem.play(enemy.id, animKey, `${prefix}idle`);
    const tex = this.animationSystem.update(enemy.id, dt);
    if (tex) enemy.sprite.texture = tex;
    this.applyMirror(enemy);
  }

  private updateWander(enemy: Enemy, dt: number, playerCX: number, playerCY: number, colliders: AABB[]) {
    if (!this.playerDead) {
      const dist = this.distTo(enemy, playerCX, playerCY);
      const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
      if (dist <= awareness) {
        this.transition(enemy, EnemyState.CHASE);
        return;
      }
    }

    const dx = enemy.wanderTargetX - enemy.x;
    const dy = enemy.wanderTargetY - enemy.y;
    const wanderDist = Math.sqrt(dx * dx + dy * dy);

    if (wanderDist < 1) {
      enemy.idleDuration = 2 + Math.random() * 3;
      this.transition(enemy, EnemyState.IDLE);
      return;
    }

    const speed = enemy.typeDef.stats.speed * TILE_SIZE * 0.5;
    const nx = dx / wanderDist;
    const ny = dy / wanderDist;
    const vx = nx * speed * dt;
    const vy = ny * speed * dt;

    this.setDirectionFromVelocity(enemy, nx, ny);
    this.moveWithCollision(enemy, vx, vy, colliders);

    const prefix = getAnimPrefix(enemy.typeDef.sprite);
    const lookupDir = enemy.direction === 'left' ? 'right' : enemy.direction;
    this.animationSystem.play(enemy.id, `run_${lookupDir}`, `${prefix}run`);
    const tex = this.animationSystem.update(enemy.id, dt);
    if (tex) enemy.sprite.texture = tex;
    this.applyMirror(enemy);

    if (enemy.typeDef.sounds.walkSound) {
      enemy.walkSoundTimer += dt;
      if (enemy.walkSoundTimer >= 2.5) {
        enemy.walkSoundTimer = 0;
        this.soundSystem.playAt(enemy.typeDef.sounds.walkSound, enemy.centerX, enemy.centerY);
      }
    }
  }

  private updateChase(enemy: Enemy, dt: number, playerCX: number, playerCY: number, colliders: AABB[]) {
    const dist = this.distTo(enemy, playerCX, playerCY);
    const attackRange = enemy.typeDef.stats.attackRadius * TILE_SIZE;

    if (dist <= attackRange && enemy.attackCooldownTimer <= 0) {
      this.transition(enemy, EnemyState.ATTACK);
      return;
    }

    const awareness = enemy.typeDef.stats.awarenessRadius * TILE_SIZE;
    if (dist > awareness) {
      enemy.idleDuration = 2 + Math.random() * 3;
      this.transition(enemy, EnemyState.IDLE);
      return;
    }

    enemy.pathTimer += dt;
    const currentChunk = this.mapSystem.getChunk(gameStore.getState().currentMap);

    if ((enemy.path === null || enemy.pathTimer >= PATH_RECALC_INTERVAL) && currentChunk) {
      enemy.pathTimer = 0;
      const enemyCol = Math.floor(enemy.centerX / TILE_SIZE);
      const enemyRow = Math.floor(enemy.centerY / TILE_SIZE);
      const playerCol = Math.floor(playerCX / TILE_SIZE);
      const playerRow = Math.floor(playerCY / TILE_SIZE);

      const solidGrid = this.mapSystem.getSolidGrid(currentChunk);
      const gridWidth = currentChunk.width;
      const blockedTiles = new Set<number>();
      for (const c of colliders) {
        const tCol = Math.floor(c.x / TILE_SIZE);
        const tRow = Math.floor(c.y / TILE_SIZE);
        blockedTiles.add(tRow * gridWidth + tCol);
      }
      enemy.path = findPath(
        enemyCol, enemyRow, playerCol, playerRow,
        currentChunk.width, currentChunk.height,
        (col, row) => solidGrid[row * gridWidth + col] === 1 || blockedTiles.has(row * gridWidth + col),
      );
    }

    let targetX = playerCX;
    let targetY = playerCY;

    if (enemy.path && enemy.path.length > 0) {
      const next = enemy.path[0];
      targetX = next.col * TILE_SIZE + TILE_SIZE / 2;
      targetY = next.row * TILE_SIZE + TILE_SIZE / 2;

      const dxWp = targetX - enemy.centerX;
      const dyWp = targetY - enemy.centerY;
      if (Math.abs(dxWp) < 4 && Math.abs(dyWp) < 4) {
        enemy.path.shift();
      }
    }

    const dx = targetX - enemy.centerX;
    const dy = targetY - enemy.centerY;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 3) return;

    const speed = enemy.typeDef.stats.speed * TILE_SIZE;
    const nx = dx / len;
    const ny = dy / len;
    const vx = nx * speed * dt;
    const vy = ny * speed * dt;

    this.setDirectionFromVelocity(enemy, nx, ny);
    this.moveWithCollision(enemy, vx, vy, colliders);

    const prefix = getAnimPrefix(enemy.typeDef.sprite);
    const lookupDir = enemy.direction === 'left' ? 'right' : enemy.direction;
    this.animationSystem.play(enemy.id, `run_${lookupDir}`, `${prefix}run`);
    const tex = this.animationSystem.update(enemy.id, dt);
    if (tex) enemy.sprite.texture = tex;
    this.applyMirror(enemy);

    if (enemy.typeDef.sounds.walkSound) {
      enemy.walkSoundTimer += dt;
      if (enemy.walkSoundTimer >= 2.5) {
        enemy.walkSoundTimer = 0;
        this.soundSystem.playAt(enemy.typeDef.sounds.walkSound, enemy.centerX, enemy.centerY);
      }
    }
  }

  private updateAttack(enemy: Enemy, dt: number, playerCX: number, playerCY: number) {
    enemy.stateTimer += dt;

    const prefix = getAnimPrefix(enemy.typeDef.sprite);
    const lookupDir = enemy.direction === 'left' ? 'right' : enemy.direction;
    this.animationSystem.play(enemy.id, `attack_${lookupDir}`, `${prefix}attack`);
    const tex = this.animationSystem.update(enemy.id, dt);
    if (tex) enemy.sprite.texture = tex;
    this.applyMirror(enemy);

    if (enemy.stateTimer >= 0.08) {
      if (enemy.attackCooldownTimer <= 0) {
        gameStore.getState().modifyHealth(-enemy.typeDef.stats.attack);
        this.soundSystem.playAt(enemy.typeDef.sounds.attackSound, enemy.centerX, enemy.centerY);
        this.soundSystem.play(PLAYER_SOUNDS.hurtSound);
        if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
          this.bloodSystem.spawnOnPlayer(playerCX, playerCY);
        }
        enemy.attackCooldownTimer = enemy.typeDef.stats.attackCooldown;
      }
      this.transition(enemy, EnemyState.CHASE);
    }
  }

  killEnemy(index: number): Enemy {
    const enemy = this.enemies[index];
    this.soundSystem.playAt(enemy.typeDef.sounds.deathSound, enemy.centerX, enemy.centerY);
    this.worldContainer.removeChild(enemy.sprite);
    if (enemy.debugBox) this.worldContainer.removeChild(enemy.debugBox);
    if (enemy.debugRadius) this.worldContainer.removeChild(enemy.debugRadius);
    this.worldContainer.removeChild(enemy.healthBar);
    this.enemies.splice(index, 1);
    return enemy;
  }

  private drawHealthBar(enemy: Enemy) {
    const barW = enemy.hitboxW;
    const barH = 2;
    const pct = Math.max(0, enemy.health / enemy.typeDef.stats.health);
    const fillW = barW * pct;

    enemy.healthBar.clear();
    enemy.healthBar.rect(0, 0, barW, barH).fill({ color: 0x555555 });
    if (fillW > 0) {
      enemy.healthBar.rect(0, 0, fillW, barH).fill({ color: 0xdd2222 });
    }
    enemy.healthBar.rect(0, 0, barW, barH).stroke({ color: 0x888888, width: 0.5 });
    enemy.healthBar.x = enemy.x;
    enemy.healthBar.y = enemy.y - barH - 1;
  }

  private transition(enemy: Enemy, newState: EnemyState) {
    enemy.state = newState;
    enemy.stateTimer = 0;
    if (newState !== EnemyState.CHASE) {
      enemy.path = null;
      enemy.pathTimer = 0;
    }
  }

  private distTo(enemy: Enemy, px: number, py: number): number {
    const dx = px - enemy.centerX;
    const dy = py - enemy.centerY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  private pickWanderTarget(enemy: Enemy) {
    const range = WANDER_RANGE * TILE_SIZE;
    enemy.wanderTargetX = enemy.x + (Math.random() * 2 - 1) * range;
    enemy.wanderTargetY = enemy.y + (Math.random() * 2 - 1) * range;
  }

  private setDirectionFromVelocity(enemy: Enemy, nx: number, ny: number) {
    if (Math.abs(nx) > Math.abs(ny)) {
      enemy.direction = nx > 0 ? 'right' : 'left';
    } else {
      enemy.direction = ny > 0 ? 'down' : 'up';
    }
  }

  private moveWithCollision(enemy: Enemy, vx: number, vy: number, colliders: AABB[]) {
    const box: AABB = { x: enemy.x, y: enemy.y, width: enemy.hitboxW, height: enemy.hitboxH };
    const resolved = Physics.resolveCollision(box, { x: vx, y: vy }, colliders);
    enemy.x += resolved.x;
    enemy.y += resolved.y;
  }

  private applyMirror(enemy: Enemy) {
    enemy.sprite.scale.x = enemy.direction === 'left' ? -1 : 1;
    enemy.sprite.anchor.x = enemy.direction === 'left' ? 1 : 0;
  }

  private isNearCamera(enemy: Enemy): boolean {
    const margin = this.camera.viewportWidth;
    return this.camera.isVisible(enemy.x - margin, enemy.y - margin, enemy.hitboxW + margin * 2, enemy.hitboxH + margin * 2);
  }

  private pickRandomType(): EnemyType {
    const r = Math.random();
    let cumulative = 0;
    for (const entry of SPAWN_WEIGHTS) {
      cumulative += entry.weight;
      if (r <= cumulative) return entry.type;
    }
    return SPAWN_WEIGHTS[0].type;
  }

  private getOpenTiles(chunk: MapChunk): { col: number; row: number }[] {
    const open: { col: number; row: number }[] = [];
    const { width, height } = chunk;

    const occupied = new Set<number>();
    if (chunk.interactables) {
      for (const obj of chunk.interactables) {
        occupied.add(obj.y * width + obj.x);
      }
    }

    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const idx = row * width + col;
        if (occupied.has(idx)) continue;
        let solid = false;
        for (const layer of chunk.layers) {
          if (layer.data[idx] && this.mapSystem.isTileSolid(layer.data[idx])) {
            solid = true;
            break;
          }
        }
        if (!solid) open.push({ col, row });
      }
    }
    return open;
  }
}
