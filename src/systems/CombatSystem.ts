/**
 * CombatSystem — player attack execution, damage resolution, and death handling.
 *
 * Melee: radius-based AoE centered on player. Hits all non-spawning enemies within range.
 * Ranged: hitscan ray from player toward closest enemy (or facing direction). Pistol hits
 * first enemy along ray; shotgun pierces all within impact radius up to max range.
 * Ammo is consumed from inventory; empty weapons play a dry click and apply cooldown.
 *
 * Death: when player health reaches 0, drops all droppable inventory items on the ground,
 * respawns at the current chunk's spawn point, and restores full health.
 */
import { Container, Graphics } from 'pixi.js';
import { Input } from '../components/Input';
import { DEBUG_MODE, TILE_SIZE } from '../constants';
import { ITEM_REGISTRY, ItemId, WeaponType, ThrowType } from '../entities/ItemRegistry';
import { Enemy, EnemyState } from '../entities/Enemy';
import { PLAYER_SOUNDS, PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AnimationSystem } from './AnimationSystem';
import { BloodSystem, BLOOD_CHANCE } from './BloodSystem';
import { DustSystem } from './DustSystem';
import { EnemySystem } from './EnemySystem';
import { ItemSystem } from './ItemSystem';
import { MapSystem } from './MapSystem';
import { PlayerSystem } from './PlayerSystem';
import { SoundSystem } from './SoundSystem';
import { ThrowableSystem } from './ThrowableSystem';

const DEFAULT_DETECTION_RADIUS = 6 * TILE_SIZE;
const RAY_STEP = 4;

const EMPTY_SOUND = '/sfx/battle/gun-empty.wav';

export class CombatSystem {
  private input: Input;
  private soundSystem: SoundSystem;
  private enemySystem: EnemySystem;
  private animationSystem: AnimationSystem;
  private itemSystem: ItemSystem;
  private mapSystem: MapSystem;
  private attackCooldownTimer = 0;
  private isAttacking = false;
  private attackAnimTimer = 0;
  private onPlayerDeath: () => void;
  private playerSystem: PlayerSystem | null = null;
  private throwableSystem: ThrowableSystem | null = null;
  private bloodSystem: BloodSystem | null = null;
  private dustSystem: DustSystem | null = null;

  private worldContainer: Container;
  private debugRangeCircle: Graphics | null = null;
  private debugRayLine: Graphics | null = null;
  private rayLineFadeTimer = 0;
  // Play-test debug logging — player health is damaged from several systems
  // (enemy melee, explosions, barbwire), so watch the store value centrally.
  private debugLastHealth = -1;

  constructor(
    input: Input,
    soundSystem: SoundSystem,
    enemySystem: EnemySystem,
    animationSystem: AnimationSystem,
    itemSystem: ItemSystem,
    mapSystem: MapSystem,
    onPlayerDeath: () => void,
    worldContainer: Container,
  ) {
    this.input = input;
    this.soundSystem = soundSystem;
    this.enemySystem = enemySystem;
    this.animationSystem = animationSystem;
    this.itemSystem = itemSystem;
    this.mapSystem = mapSystem;
    this.onPlayerDeath = onPlayerDeath;
    this.worldContainer = worldContainer;

    if (DEBUG_MODE) {
      this.debugRangeCircle = new Graphics();
      this.worldContainer.addChild(this.debugRangeCircle);

      this.debugRayLine = new Graphics();
      this.debugRayLine.visible = false;
      this.worldContainer.addChild(this.debugRayLine);
    }
  }

  setPlayerSystem(playerSystem: PlayerSystem) {
    this.playerSystem = playerSystem;
  }

  setThrowableSystem(throwableSystem: ThrowableSystem) {
    this.throwableSystem = throwableSystem;
  }

  setBloodSystem(bloodSystem: BloodSystem) {
    this.bloodSystem = bloodSystem;
  }

  setDustSystem(dustSystem: DustSystem) {
    this.dustSystem = dustSystem;
  }

  private logDebugPlayerDamage() {
    const health = gameStore.getState().health;
    if (this.debugLastHealth < 0) {
      this.debugLastHealth = health;
      return;
    }
    if (health < this.debugLastHealth) {
      console.log(`[DEBUG] player took damage: ${this.debugLastHealth - health} (hp:${this.debugLastHealth}→${health})`);
    }
    this.debugLastHealth = health;
  }

  /** Play-test debug log for a landed player hit. Call before `takeDamage`. */
  private logDebugPlayerHit(enemy: { typeName: string; health: number }, damage: number) {
    if (!DEBUG_MODE) return;
    console.log(`[DEBUG] player attacked: ${enemy.typeName} (hp:${enemy.health}→${enemy.health - damage})`);
  }

  /** Play-test debug log for an enemy death. Call after `killEnemy`. */
  private logDebugEnemyKilled(enemy: Enemy) {
    if (!DEBUG_MODE) return;
    const tileX = Math.floor(enemy.centerX / TILE_SIZE);
    const tileY = Math.floor(enemy.centerY / TILE_SIZE);
    console.log(`[DEBUG] enemy killed: ${enemy.typeName} at tile:(${tileX},${tileY})`);
  }

  private maybeSpawnEnemyBlood(centerX: number, centerY: number) {
    if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
      this.bloodSystem.spawnOnEnemy(centerX, centerY);
    }
  }

  get playerIsAttacking(): boolean {
    return this.isAttacking;
  }

  update(dt: number) {
    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer -= dt;
    }

    if (this.isAttacking) {
      this.attackAnimTimer += dt;
      const movement = this.input.getMovementVector();
      if (movement.x !== 0 || movement.y !== 0 || this.attackAnimTimer >= 0.36) {
        this.isAttacking = false;
        this.attackAnimTimer = 0;
      }
    }

    if (this.input.isActive('attack') && this.attackCooldownTimer <= 0 && !this.isAttacking) {
      this.performPlayerAttack();
    }

    if (DEBUG_MODE) {
      this.updateDebugVisuals(dt);
      this.logDebugPlayerDamage();
    }

    // Death is handled by the game loop / DeathUI screen now
    // const state = gameStore.getState();
    // if (state.health <= 0) {
    //   this.handlePlayerDeath();
    // }
  }

  private updateDebugVisuals(dt: number) {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    const def = equipped ? ITEM_REGISTRY[equipped] : null;
    const isRanged = def?.metadata?._weaponType === WeaponType.RANGED;

    const isThrowable = def?.metadata?._weaponType === WeaponType.THROWABLE;

    if (isRanged || isThrowable) {
      const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
      const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
      const rangeTiles = isRanged
        ? ((def!.metadata!._detectionRange as number) ?? 6)
        : ((def!.metadata!._throwRange as number) ?? 5);
      const rangePx = rangeTiles * TILE_SIZE;

      this.debugRangeCircle!.clear();
      this.debugRangeCircle!.circle(playerCX, playerCY, rangePx);
      this.debugRangeCircle!.stroke({ color: 0x00ffff, width: 0.5, alpha: 0.3 });
      this.debugRangeCircle!.visible = true;
    } else {
      if (this.debugRangeCircle) this.debugRangeCircle.visible = false;
    }

    if (this.rayLineFadeTimer > 0) {
      this.rayLineFadeTimer -= dt;
      this.debugRayLine!.alpha = this.rayLineFadeTimer / 0.15;
      if (this.rayLineFadeTimer <= 0) {
        this.debugRayLine!.visible = false;
      }
    }
  }

  private performPlayerAttack() {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    // Treat a slot whose item is no longer in the inventory as empty (matches the
    // HUD, which renders such a slot blank). An empty slot performs the default
    // unarmed melee attack rather than a dry weapon click.
    const hasItem = equipped ? state.inventory.some((s) => s.itemId === equipped) : false;
    const def = equipped && hasItem ? ITEM_REGISTRY[equipped] : null;
    const weaponType = def?.metadata?._weaponType;

    if (!def || !weaponType || weaponType === WeaponType.MELEE) {
      this.performMeleeAttack(def);
    } else if (weaponType === WeaponType.RANGED) {
      this.performRangedAttack(equipped!, def);
    } else if (weaponType === WeaponType.THROWABLE) {
      this.performThrowableAttack(equipped!, def);
    }
  }

  private performMeleeAttack(def: typeof ITEM_REGISTRY[string] | null) {
    this.isAttacking = true;
    this.attackAnimTimer = 0;
    this.attackCooldownTimer = (def?.metadata?.attackCooldown as number) ?? PLAYER_STATS.attackCooldown;
    this.soundSystem.play(PLAYER_SOUNDS.attackSound);

    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const radius = PLAYER_STATS.attackRadius * TILE_SIZE;

    const enemies = this.enemySystem.getEnemies();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - playerCX;
      const dy = enemy.centerY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= radius) {
        this.logDebugPlayerHit(enemy, state.getEquippedDamage());
        const dead = enemy.takeDamage(state.getEquippedDamage());
        this.soundSystem.playAtOnce(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY, enemy.id);
        this.maybeSpawnEnemyBlood(enemy.centerX, enemy.centerY);
        if (dead) {
          const killed = this.enemySystem.killEnemy(i);
          this.logDebugEnemyKilled(killed);
          this.itemSystem.dropEnemyLoot(killed);
        }
      }
    }
  }

  private performRangedAttack(weaponId: string, def: typeof ITEM_REGISTRY[string]) {
    const meta = def.metadata!;
    const ammoCost = meta._ammoCost as number;
    const ammoType = meta._ammoType as string;
    const cooldown = (meta.attackCooldown as number) ?? PLAYER_STATS.attackCooldown;

    this.attackCooldownTimer = cooldown;

    const state = gameStore.getState();
    const ammoCount = state.getItemCount(ammoType);

    if (ammoCount <= 0) {
      this.soundSystem.play(EMPTY_SOUND);
      return;
    }

    // Fire as long as at least one round is available; if the remaining ammo is
    // less than the full cost, fire the last shot(s) and consume what's left.
    state.removeFromInventory(ammoType, Math.min(ammoCost, ammoCount));

    this.soundSystem.play(meta._fireSound as string | null);

    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    const detectionRangePx = ((meta._detectionRange as number) ?? 6) * TILE_SIZE;
    const dir = this.getFireDirection(playerCX, playerCY, detectionRangePx);
    const maxRangePx = (meta._maxRange as number) === Infinity ? 9999 : (meta._maxRange as number) * TILE_SIZE;
    const impactRadiusPx = (meta._impactRadius as number) * TILE_SIZE;
    const damage = meta.attackStat as number;
    const piercing = weaponId === ItemId.SHOTGUN;

    this.castRay(playerCX, playerCY, dir.x, dir.y, maxRangePx, impactRadiusPx, damage, piercing);
  }

  private performThrowableAttack(itemId: string, def: typeof ITEM_REGISTRY[string]) {
    if (!this.throwableSystem) return;

    const meta = def.metadata!;
    const cooldown = (meta.attackCooldown as number) ?? 1.0;
    this.attackCooldownTimer = cooldown;

    const state = gameStore.getState();
    const itemCount = state.getItemCount(itemId);

    if (itemCount < 1) {
      this.soundSystem.play(EMPTY_SOUND);
      return;
    }

    state.removeFromInventory(itemId, 1);

    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;

    const throwType = meta._throwType as string;

    if (throwType === ThrowType.C4) {
      this.throwableSystem.placeC4(playerCX, playerCY, { ...meta, _sprite: def.sprite });
      return;
    }

    const target = this.getThrowTarget(playerCX, playerCY, (meta._throwRange as number) ?? 5);
    const enrichedMeta = { ...meta, _sprite: def.sprite };

    if (throwType === ThrowType.GRENADE) {
      this.throwableSystem.spawnGrenade(playerCX, playerCY, target.x, target.y, enrichedMeta);
    } else if (throwType === ThrowType.MOLOTOV) {
      this.throwableSystem.spawnMolotov(playerCX, playerCY, target.x, target.y, enrichedMeta);
    }
  }

  private getThrowTarget(playerCX: number, playerCY: number, maxRangeTiles: number): { x: number; y: number } {
    const maxRange = maxRangeTiles * TILE_SIZE;
    const enemies = this.enemySystem.getEnemies();
    let closestDist = Infinity;
    let closestEnemy: { centerX: number; centerY: number } | null = null;

    for (const enemy of enemies) {
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - playerCX;
      const dy = enemy.centerY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= DEFAULT_DETECTION_RADIUS && dist < closestDist) {
        closestDist = dist;
        closestEnemy = enemy;
      }
    }

    if (closestEnemy) {
      return { x: closestEnemy.centerX, y: closestEnemy.centerY };
    }

    const facing = this.playerSystem?.getFacingDirection() ?? 'down';
    const baseAngle = facing === 'up' ? -Math.PI / 2 : facing === 'down' ? Math.PI / 2 : facing === 'left' ? Math.PI : 0;
    const offset = (Math.random() - 0.5) * (100 / 180) * Math.PI;
    const angle = baseAngle + offset;
    return {
      x: playerCX + Math.cos(angle) * maxRange,
      y: playerCY + Math.sin(angle) * maxRange,
    };
  }

  private getFireDirection(playerCX: number, playerCY: number, detectionRadius: number = DEFAULT_DETECTION_RADIUS): { x: number; y: number } {
    const enemies = this.enemySystem.getEnemies();
    let closestDist = Infinity;
    let closestEnemy: { centerX: number; centerY: number } | null = null;

    for (const enemy of enemies) {
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - playerCX;
      const dy = enemy.centerY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= detectionRadius && dist < closestDist) {
        closestDist = dist;
        closestEnemy = enemy;
      }
    }

    if (closestEnemy) {
      const dx = closestEnemy.centerX - playerCX;
      const dy = closestEnemy.centerY - playerCY;
      const len = Math.sqrt(dx * dx + dy * dy);
      return { x: dx / len, y: dy / len };
    }

    const facing = this.playerSystem?.getFacingDirection() ?? 'down';
    const baseAngle = facing === 'up' ? -Math.PI / 2 : facing === 'down' ? Math.PI / 2 : facing === 'left' ? Math.PI : 0;
    const spread = (Math.random() - 0.5) * Math.PI;
    const angle = baseAngle + spread;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  }

  private castRay(
    startX: number, startY: number,
    dirX: number, dirY: number,
    maxRange: number, impactRadius: number,
    damage: number, piercing: boolean,
  ) {
    const state = gameStore.getState();
    const chunk = this.mapSystem.getChunk(state.currentMap);
    if (!chunk) return;

    const solidGrid = this.mapSystem.getSolidGrid(chunk);
    const gridWidth = chunk.width;
    const enemies = this.enemySystem.getEnemies();
    const hitIndices = new Set<number>();

    let dist = 0;
    while (dist < maxRange) {
      dist += RAY_STEP;
      const rx = startX + dirX * dist;
      const ry = startY + dirY * dist;

      const col = Math.floor(rx / TILE_SIZE);
      const row = Math.floor(ry / TILE_SIZE);
      if (col < 0 || col >= gridWidth || row < 0 || row >= chunk.height) break;
      if (solidGrid[row * gridWidth + col] === 1) break;

      for (let i = enemies.length - 1; i >= 0; i--) {
        if (hitIndices.has(i)) continue;
        const enemy = enemies[i];
        if (enemy.state === EnemyState.SPAWNING) continue;
        const dx = enemy.centerX - rx;
        const dy = enemy.centerY - ry;
        const eDist = Math.sqrt(dx * dx + dy * dy);
        if (eDist <= impactRadius) {
          hitIndices.add(i);
          if (!piercing) break;
        }
      }

      if (!piercing && hitIndices.size > 0) break;
    }

    const endX = startX + dirX * dist;
    const endY = startY + dirY * dist;
    if (DEBUG_MODE) this.drawDebugRay(startX, startY, endX, endY);
    this.dustSystem?.spawn(endX, endY);

    const sortedIndices = Array.from(hitIndices).sort((a, b) => b - a);
    for (const i of sortedIndices) {
      const enemy = enemies[i];
      this.logDebugPlayerHit(enemy, damage);
      const dead = enemy.takeDamage(damage);
      this.soundSystem.playAtOnce(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY, enemy.id);
      this.maybeSpawnEnemyBlood(enemy.centerX, enemy.centerY);
      if (dead) {
        const killed = this.enemySystem.killEnemy(i);
        this.logDebugEnemyKilled(killed);
        this.itemSystem.dropEnemyLoot(killed);
      }
    }
  }

  private drawDebugRay(startX: number, startY: number, endX: number, endY: number) {
    this.debugRayLine!.clear();
    this.debugRayLine!.moveTo(startX, startY);
    this.debugRayLine!.lineTo(endX, endY);
    this.debugRayLine!.stroke({ color: 0xffff00, width: 1, alpha: 1 });
    this.debugRayLine!.circle(endX, endY, 2);
    this.debugRayLine!.fill({ color: 0xff0000, alpha: 1 });
    this.debugRayLine!.visible = true;
    this.debugRayLine!.alpha = 1;
    this.rayLineFadeTimer = 0.15;
  }

  // TODO-HUMAN: revive logic preserved for potential future use
  // private handlePlayerDeath() {
  //   this.soundSystem.play(PLAYER_SOUNDS.deathSound);
  //   this.itemSystem.dropPlayerItems();
  //   const state = gameStore.getState();
  //   const chunk = this.mapSystem.getChunk(state.currentMap);
  //   const spawnX = chunk ? chunk.spawnX * TILE_SIZE : 96;
  //   const spawnY = chunk ? chunk.spawnY * TILE_SIZE : 128;
  //   state.modifyHealth(state.maxHealth);
  //   state.updatePosition({ x: spawnX, y: spawnY });
  //   state.resetInventoryDev();
  //   this.onPlayerDeath();
  // }
}
