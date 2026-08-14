/**
 * CombatSystem — player attack execution, damage resolution, and death handling.
 *
 * Melee: radius-based AoE centered on player. Hits all non-spawning enemies within range.
 * Ranged: hitscan ray from player toward closest enemy (or facing direction). Pistol hits
 * first enemy along ray; shotgun pierces all within impact radius up to max range.
 * Ammo is consumed from inventory; empty weapons play a dry click and apply cooldown.
 * Throwables delegate to ThrowableSystem once the throw target is resolved.
 *
 * Aiming is assisted: ranged and thrown attacks snap to the nearest enemy inside the
 * weapon's detection range, and only fall back to the player's facing (with random
 * spread) when nothing is in range.
 *
 * Death itself is NOT handled here — the game loop watches player health and shows
 * the DeathUI screen. The older in-place respawn path is preserved, commented, at the
 * bottom of this file.
 */
import { Container, Graphics } from 'pixi.js';
import { Action, Input } from '../components/Input';
import { debugRuntime, TILE_SIZE } from '../constants';
import { Enemy, EnemyState } from '../entities/Enemy';
import { ITEM_REGISTRY, ItemId, ThrowType, WeaponType } from '../entities/ItemRegistry';
import { PLAYER_ATTACK_ANIM_DURATION, PLAYER_SOUNDS, PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AnimationSystem } from './AnimationSystem';
import { BLOOD_CHANCE, BloodSystem } from './BloodSystem';
import { DamageNumberSystem } from './DamageNumberSystem';
import { DustSystem } from './DustSystem';
import { EnemySystem } from './EnemySystem';
import { breakCamouflage, updateCamouflage } from './PlayerCamouflage';
import { InteractableSystem } from './InteractableSystem';
import { ItemSystem } from './ItemSystem';
import { KillShotIndicator } from './KillShotIndicator';
import { MapSystem } from './MapSystem';
import { PlayerSystem } from './PlayerSystem';
import { SoundSystem } from './SoundSystem';
import { ThrowableSystem } from './ThrowableSystem';

/**
 * Auto-aim radius used when a weapon doesn't declare its own `_detectionRange`.
 * Ranged attacks snap to the closest enemy inside this radius; beyond it the shot
 * goes in the player's facing direction with random spread.
 */
const DEFAULT_DETECTION_RADIUS = 6 * TILE_SIZE;

/** Pixels advanced per hitscan sample. Smaller is more accurate but costlier. */
const RAY_STEP = 4;

/** Stand-in for an unbounded weapon range, since a ray can't march to Infinity. */
const UNLIMITED_RANGE_PX = 9999;

/** Fallback attack cooldown (seconds) for a throwable with no declared cooldown. */
const DEFAULT_THROWABLE_COOLDOWN = 1.0;

/** Fallback throw distance (tiles) for a throwable with no declared range. */
const DEFAULT_THROW_RANGE_TILES = 5;

/** Arc (degrees) that an un-aimed throw is randomly deflected within. */
const THROW_SPREAD_DEGREES = 100;

/** Arc (degrees) that an un-aimed shot is randomly deflected within, around the player's facing. */
const BLIND_FIRE_SPREAD_DEGREES = 60;

/** Seconds the debug hitscan ray stays visible before fading out. */
const DEBUG_RAY_FADE_DURATION = 0.15;

/** Pixels per second the bullet tracer head travels along the ray. */
const TRACER_SPEED = 1200;

/** Length of the tracer line in pixels. */
const TRACER_LENGTH = 8;

interface BulletTracer {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  maxDist: number;
  travelDist: number;
}

const EMPTY_SOUND = '/sfx/manually-added/firearms/dry-fire.wav';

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
  private damageNumbers: DamageNumberSystem | null = null;
  private interactableSystem: InteractableSystem | null = null;

  private worldContainer: Container;
  private debugRangeCircle: Graphics | null = null;
  private debugRayLine: Graphics | null = null;
  private rayLineFadeTimer = 0;
  private tracerGraphics: Graphics;
  private activeTracers: BulletTracer[] = [];
  private killShotIndicator: KillShotIndicator;
  /**
   * Scratch buffers reused by `getClosestTarget` so per-frame target resolution
   * allocates nothing. Parallel arrays: candidate enemies and their squared distances.
   */
  private candidates: Enemy[] = [];
  private candidateDistSq: number[] = [];
  /** Seconds since the player last pressed anything, and the counter it was read from. */
  private idleSeconds = 0;
  private lastActivityCounter = -1;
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

    this.tracerGraphics = new Graphics();
    this.worldContainer.addChild(this.tracerGraphics);

    this.killShotIndicator = new KillShotIndicator(worldContainer);

    this.debugRangeCircle = new Graphics();
    this.worldContainer.addChild(this.debugRangeCircle);
    debugRuntime.register(this.debugRangeCircle);

    this.debugRayLine = new Graphics();
    this.worldContainer.addChild(this.debugRayLine);
    debugRuntime.register(this.debugRayLine);

    // The range circle and the hitscan ray marker are both drawn on demand (the ray only
    // on a shot, and it self-hides once its fade expires), so the blanket visibility flip
    // in setOverlay would otherwise reveal stale geometry. Redraw the circle immediately
    // and keep the spent ray marker hidden.
    debugRuntime.onChange((enabled) => {
      this.debugRayLine!.visible = enabled && this.rayLineFadeTimer > 0;
      if (enabled) this.updateDebugVisuals(0);
    });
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

  setInteractableSystem(interactableSystem: InteractableSystem) {
    this.interactableSystem = interactableSystem;
  }

  setDustSystem(dustSystem: DustSystem) {
    this.dustSystem = dustSystem;
  }

  setDamageNumberSystem(dns: DamageNumberSystem) {
    this.damageNumbers = dns;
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
    if (!debugRuntime.overlayEnabled) return;
    console.log(`[DEBUG] player attacked: ${enemy.typeName} (hp:${enemy.health}→${enemy.health - damage})`);
  }

  /** Play-test debug log for an enemy death. Call after `killEnemy`. */
  private logDebugEnemyKilled(enemy: Enemy) {
    if (!debugRuntime.overlayEnabled) return;
    const tileX = Math.floor(enemy.centerX / TILE_SIZE);
    const tileY = Math.floor(enemy.centerY / TILE_SIZE);
    console.log(`[DEBUG] enemy killed: ${enemy.typeName} at tile:(${tileX},${tileY})`);
  }

  private maybeSpawnEnemyBlood(centerX: number, centerY: number) {
    if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
      this.bloodSystem.spawnOnEnemy(centerX, centerY);
    }
  }

  /** Whether the attack pose should be shown; read by PlayerSystem each frame. */
  get playerIsAttacking(): boolean {
    return this.isAttacking;
  }

  /** Ticks cooldowns and fires an attack if the attack key is held and ready. */
  update(dt: number) {
    // Ticked once per frame here rather than per enemy — the camouflage checks in
    // EnemySystem are then pure reads.
    updateCamouflage(dt);

    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer -= dt;
    }

    // Moving cancels the attack pose early so the player never looks frozen mid-swing.
    if (this.isAttacking) {
      this.attackAnimTimer += dt;
      const movement = this.input.getMovementVector();
      if (movement.x !== 0 || movement.y !== 0 || this.attackAnimTimer >= PLAYER_ATTACK_ANIM_DURATION) {
        this.isAttacking = false;
        this.attackAnimTimer = 0;
      }
    }

    // Attacking is forfeited for the duration of a roll — no punching or shooting mid-roll.
    if (
      this.input.isActive(Action.ATTACK) &&
      this.attackCooldownTimer <= 0 &&
      !this.isAttacking &&
      !this.playerSystem?.isRolling
    ) {
      if (!this.interactableSystem?.isPlayerNearAttackInteractable()) {
        this.performPlayerAttack();
      }
    }

    this.updateTracers(dt);
    this.updateKillShotIndicator(dt);

    if (debugRuntime.overlayEnabled) {
      this.updateDebugVisuals(dt);
      this.logDebugPlayerDamage();
    }

    // Death is detected by the game loop and handled by the DeathUI screen — see the
    // preserved revive path at the bottom of this file.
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
        ? ((def!.metadata!._detectionRange as number) ?? DEFAULT_DETECTION_RADIUS / TILE_SIZE)
        : ((def!.metadata!._throwRange as number) ?? DEFAULT_THROW_RANGE_TILES);
      const rangePx = rangeTiles * TILE_SIZE;

      this.debugRangeCircle!.clear();
      this.debugRangeCircle!.circle(playerCX, playerCY, rangePx);
      this.debugRangeCircle!.stroke({ color: 0x00ffff, width: 0.5, alpha: 0.3 });
      this.debugRangeCircle!.visible = debugRuntime.overlayEnabled;
    } else {
      if (this.debugRangeCircle) this.debugRangeCircle.visible = false;
    }

    if (this.rayLineFadeTimer > 0) {
      this.rayLineFadeTimer -= dt;
      this.debugRayLine!.alpha = this.rayLineFadeTimer / DEBUG_RAY_FADE_DURATION;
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

    // Any attack blows camouflage cover for a while, so a hidden player can't farm
    // camouflaged enemies with impunity.
    breakCamouflage();

    if (!def || !weaponType || weaponType === WeaponType.MELEE) {
      this.performMeleeAttack(def);
    } else if (weaponType === WeaponType.RANGED) {
      this.performRangedAttack(equipped!, def);
    } else if (weaponType === WeaponType.THROWABLE) {
      this.performThrowableAttack(equipped!, def);
    }
  }

  /**
   * Swings at every non-spawning enemy inside the player's attack radius — melee is
   * an area hit, not a single target. A null `def` is an unarmed swing, which falls
   * back to the player's base cooldown.
   */
  /** Whether the most recent melee swing was a critical hit. Read by damage number systems. */
  lastMeleeWasCrit = false;

  private performMeleeAttack(def: typeof ITEM_REGISTRY[string] | null) {
    this.isAttacking = true;
    this.attackAnimTimer = 0;
    this.attackCooldownTimer = (def?.metadata?.attackCooldown as number) ?? PLAYER_STATS.attackCooldown;
    this.soundSystem.play(PLAYER_SOUNDS.attackSound);

    const state = gameStore.getState();
    const baseDamage = state.getEquippedDamage();
    let damage = baseDamage;
    let isCrit = false;

    const critChance = def?.metadata?._critChance as number | undefined;
    if (critChance && Math.random() < critChance) {
      isCrit = true;
      damage = Math.round(baseDamage * ((def!.metadata!._critMultiplier as number) ?? 1.5));
    }
    this.lastMeleeWasCrit = isCrit;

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
        if (isCrit && debugRuntime.overlayEnabled) {
          console.log(`[DEBUG] CRIT! ${damage} damage (base:${baseDamage} x${def!.metadata!._critMultiplier})`);
        }
        this.logDebugPlayerHit(enemy, damage);
        const dead = enemy.takeDamage(damage);
        this.damageNumbers?.spawnOnEnemy(enemy.centerX, enemy.centerY, damage, isCrit);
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

  /**
   * Fires a gun: consumes ammo and casts a hitscan ray. The cooldown is applied even
   * on a dry fire, so spamming an empty weapon isn't free. Only the shotgun pierces.
   */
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

    const detectionRangePx = ((meta._detectionRange as number) ?? DEFAULT_DETECTION_RADIUS / TILE_SIZE) * TILE_SIZE;
    const dir = this.getFireDirection(playerCX, playerCY, detectionRangePx);
    const maxRangePx = (meta._maxRange as number) === Infinity ? UNLIMITED_RANGE_PX : (meta._maxRange as number) * TILE_SIZE;
    const impactRadiusPx = (meta._impactRadius as number) * TILE_SIZE;
    const damage = meta.attackStat as number;
    const piercing = weaponId === ItemId.SHOTGUN;

    this.castRay(playerCX, playerCY, dir.x, dir.y, maxRangePx, impactRadiusPx, damage, piercing);
  }

  /**
   * Consumes one throwable and hands it to ThrowableSystem. C4 is placed at the
   * player's feet rather than thrown, so it skips target resolution.
   */
  private performThrowableAttack(itemId: string, def: typeof ITEM_REGISTRY[string]) {
    if (!this.throwableSystem) return;

    const meta = def.metadata!;
    const cooldown = (meta.attackCooldown as number) ?? DEFAULT_THROWABLE_COOLDOWN;
    this.attackCooldownTimer = cooldown;
    this.isAttacking = true;
    this.attackAnimTimer = 0;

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

    const target = this.getThrowTarget(playerCX, playerCY, (meta._throwRange as number) ?? DEFAULT_THROW_RANGE_TILES);
    const enrichedMeta = { ...meta, _sprite: def.sprite };

    if (throwType === ThrowType.GRENADE) {
      this.throwableSystem.spawnGrenade(playerCX, playerCY, target.x, target.y, enrichedMeta);
    } else if (throwType === ThrowType.MOLOTOV) {
      this.throwableSystem.spawnMolotov(playerCX, playerCY, target.x, target.y, enrichedMeta);
    }
  }

  /** Returns true if no solid tile blocks the straight line from (fromX,fromY) to (toX,toY). */
  private hasLineOfSight(fromX: number, fromY: number, toX: number, toY: number): boolean {
    const state = gameStore.getState();
    const chunk = this.mapSystem.getChunk(state.currentMap);
    if (!chunk) return false;

    const solidGrid = this.mapSystem.getSolidGrid(chunk);
    const gridWidth = chunk.width;
    const dx = toX - fromX;
    const dy = toY - fromY;
    const totalDist = Math.sqrt(dx * dx + dy * dy);
    const dirX = dx / totalDist;
    const dirY = dy / totalDist;

    let d = 0;
    while (d < totalDist) {
      d += RAY_STEP;
      const rx = fromX + dirX * d;
      const ry = fromY + dirY * d;
      const col = Math.floor(rx / TILE_SIZE);
      const row = Math.floor(ry / TILE_SIZE);
      if (col < 0 || col >= gridWidth || row < 0 || row >= chunk.height) return false;
      if (solidGrid[row * gridWidth + col] === 1) return false;
    }
    return true;
  }

  /**
   * Nearest attackable enemy within `radius` of the player, or null.
   *
   * Distances are compared squared (no `sqrt`) and, when `requireLineOfSight` is set,
   * candidates are LOS-tested in nearest-first order so the expensive ray march runs
   * only until one passes — usually once. Scratch arrays are reused, so a frame that
   * resolves a target allocates nothing.
   */
  private getClosestTarget(
    playerCX: number,
    playerCY: number,
    radius: number,
    requireLineOfSight: boolean,
  ): Enemy | null {
    const enemies = this.enemySystem.getEnemies();
    const radiusSq = radius * radius;
    const candidates = this.candidates;
    const distsSq = this.candidateDistSq;
    let count = 0;

    for (const enemy of enemies) {
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - playerCX;
      const dy = enemy.centerY - playerCY;
      const distSq = dx * dx + dy * dy;
      if (distSq > radiusSq) continue;
      candidates[count] = enemy;
      distsSq[count] = distSq;
      count++;
    }

    if (count === 0) return null;

    // Nearest-first selection. Without a LOS requirement this exits on the first pass.
    let remaining = count;
    while (remaining > 0) {
      let bestIdx = -1;
      let bestDistSq = Infinity;
      for (let i = 0; i < count; i++) {
        if (distsSq[i] < bestDistSq) {
          bestDistSq = distsSq[i];
          bestIdx = i;
        }
      }
      if (bestIdx < 0) break;

      const enemy = candidates[bestIdx];
      if (!requireLineOfSight || this.hasLineOfSight(playerCX, playerCY, enemy.centerX, enemy.centerY)) {
        this.releaseCandidates(count);
        return enemy;
      }
      // Blocked — take it out of contention and try the next nearest.
      distsSq[bestIdx] = Infinity;
      remaining--;
    }

    this.releaseCandidates(count);
    return null;
  }

  /** Drops scratch-array references so resolved enemies aren't retained until next call. */
  private releaseCandidates(count: number) {
    for (let i = 0; i < count; i++) this.candidates[i] = undefined as unknown as Enemy;
  }

  /**
   * Striking distance of the currently equipped weapon — the radius within which an
   * attack would actually land damage — plus whether reaching a target needs clear
   * line of sight.
   *
   * This is deliberately narrower than the auto-aim radius: a gun snaps its aim to any
   * enemy inside `_detectionRange`, but the hitscan ray only travels `_maxRange`, and a
   * throw only reaches `_throwRange`. The reticle promises a hit, so it uses the
   * tighter of the two. Melee is a short-range AoE swing that ignores LOS.
   */
  private getEngagementRange(): { radius: number; requireLineOfSight: boolean } {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    const hasItem = equipped ? state.inventory.some((s) => s.itemId === equipped) : false;
    const def = equipped && hasItem ? ITEM_REGISTRY[equipped] : null;
    const meta = def?.metadata;
    const weaponType = meta?._weaponType;

    if (weaponType === WeaponType.RANGED) {
      const aimTiles = (meta!._detectionRange as number) ?? DEFAULT_DETECTION_RADIUS / TILE_SIZE;
      const maxRange = meta!._maxRange as number;
      // An unbounded `_maxRange` means the ray is only limited by the auto-aim radius.
      const reachTiles = maxRange === Infinity || maxRange === undefined ? aimTiles : maxRange;
      return { radius: Math.min(aimTiles, reachTiles) * TILE_SIZE, requireLineOfSight: true };
    }

    if (weaponType === WeaponType.THROWABLE) {
      // C4 is placed at the player's feet rather than aimed, so it has no target.
      if ((meta!._throwType as string) === ThrowType.C4) {
        return { radius: 0, requireLineOfSight: false };
      }
      const throwTiles = (meta!._throwRange as number) ?? DEFAULT_THROW_RANGE_TILES;
      return {
        radius: Math.min(DEFAULT_DETECTION_RADIUS, throwTiles * TILE_SIZE),
        requireLineOfSight: true,
      };
    }

    // Melee, unarmed, or a non-weapon item — the player's own swing radius.
    const meleeTiles = PLAYER_STATS.attackRadius;
    return { radius: meleeTiles * TILE_SIZE, requireLineOfSight: false };
  }

  /**
   * Points the kill-shot reticle at whichever enemy the next attack would damage,
   * using the same range and line-of-sight rules the attack itself applies.
   */
  private updateKillShotIndicator(dt: number) {
    this.trackInputIdle(dt);

    const { radius, requireLineOfSight } = this.getEngagementRange();

    // A zero radius (C4, which is placed rather than aimed) has no target, same as
    // nothing being in range — pass null so swapping to it fades the reticle out
    // instead of cutting it.
    let target: Enemy | null = null;
    if (radius > 0) {
      const state = gameStore.getState();
      const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
      const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
      target = this.getClosestTarget(playerCX, playerCY, radius, requireLineOfSight);
    }

    this.killShotIndicator.update(target, dt, this.idleSeconds);
  }

  /**
   * Accumulates time since the player's last input, resetting on a fresh key press or
   * while a key is held. A held key only fires one key-down, so the held check is what
   * keeps a player walking or leaning on the attack button from reading as idle.
   */
  private trackInputIdle(dt: number) {
    const counter = this.input.getActivityCounter();
    if (counter !== this.lastActivityCounter || this.input.isAnyActionHeld()) {
      this.lastActivityCounter = counter;
      this.idleSeconds = 0;
    } else {
      this.idleSeconds += dt;
    }
  }

  /** Drops the kill-shot target — call when enemies are wiped (e.g. map transition). */
  clearAll() {
    this.killShotIndicator.clearAll();
  }

  /**
   * World point to throw at: the nearest enemy in range with line of sight, or a
   * randomly deflected point at max range in the player's facing direction.
   */
  private getThrowTarget(playerCX: number, playerCY: number, maxRangeTiles: number): { x: number; y: number } {
    const maxRange = maxRangeTiles * TILE_SIZE;
    const closestEnemy = this.getClosestTarget(playerCX, playerCY, DEFAULT_DETECTION_RADIUS, true);

    if (closestEnemy) {
      return { x: closestEnemy.centerX, y: closestEnemy.centerY };
    }

    const facing = this.playerSystem?.getFacingDirection() ?? 'down';
    const baseAngle = facing === 'up' ? -Math.PI / 2 : facing === 'down' ? Math.PI / 2 : facing === 'left' ? Math.PI : 0;
    const offset = (Math.random() - 0.5) * (THROW_SPREAD_DEGREES / 180) * Math.PI;
    const angle = baseAngle + offset;
    return {
      x: playerCX + Math.cos(angle) * maxRange,
      y: playerCY + Math.sin(angle) * maxRange,
    };
  }

  /**
   * Unit vector to shoot along: toward the nearest non-spawning enemy in range, or
   * the player's facing with random spread when nothing is in range (so blind-firing
   * doesn't feel laser-accurate).
   */
  private getFireDirection(playerCX: number, playerCY: number, detectionRadius: number = DEFAULT_DETECTION_RADIUS): { x: number; y: number } {
    const closestEnemy = this.getClosestTarget(playerCX, playerCY, detectionRadius, true);

    if (closestEnemy) {
      const dx = closestEnemy.centerX - playerCX;
      const dy = closestEnemy.centerY - playerCY;
      const baseAngle = Math.atan2(dy, dx);
      const aimSpread = (Math.random() - 0.5) * 0.15;
      const angle = baseAngle + aimSpread;
      return { x: Math.cos(angle), y: Math.sin(angle) };
    }

    const facing = this.playerSystem?.getFacingDirection() ?? 'down';
    const baseAngle = facing === 'up' ? -Math.PI / 2 : facing === 'down' ? Math.PI / 2 : facing === 'left' ? Math.PI : 0;
    const spread = (Math.random() - 0.5) * (BLIND_FIRE_SPREAD_DEGREES / 180) * Math.PI;
    const angle = baseAngle + spread;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  }

  /**
   * Marches a hitscan ray, collecting enemies within `impactRadius` of the path and
   * stopping at the first solid tile, the map edge, or `maxRange`.
   *
   * A non-piercing shot stops at the first enemy it touches; a piercing one (shotgun)
   * keeps going and hits everything along the way. Damage is applied after the march
   * in descending index order so removing dead enemies can't shift pending indices.
   */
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
    this.spawnTracer(startX, startY, dirX, dirY, dist);
    if (debugRuntime.overlayEnabled) this.drawDebugRay(startX, startY, endX, endY);
    this.dustSystem?.spawn(endX, endY);

    const sortedIndices = Array.from(hitIndices).sort((a, b) => b - a);
    for (const i of sortedIndices) {
      const enemy = enemies[i];
      this.logDebugPlayerHit(enemy, damage);
      const dead = enemy.takeDamage(damage);
      enemy.alert();
      this.damageNumbers?.spawnOnEnemy(enemy.centerX, enemy.centerY, damage, false);
      this.soundSystem.playAtOnce(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY, enemy.id);
      this.maybeSpawnEnemyBlood(enemy.centerX, enemy.centerY);
      if (dead) {
        const killed = this.enemySystem.killEnemy(i);
        this.logDebugEnemyKilled(killed);
        this.itemSystem.dropEnemyLoot(killed);
      }
    }
  }

  private spawnTracer(startX: number, startY: number, dirX: number, dirY: number, maxDist: number) {
    this.activeTracers.push({ x: startX, y: startY, dirX, dirY, maxDist, travelDist: 0 });
  }

  private updateTracers(dt: number) {
    const advance = TRACER_SPEED * dt;
    for (const t of this.activeTracers) {
      t.travelDist = Math.min(t.travelDist + advance, t.maxDist);
    }
    this.activeTracers = this.activeTracers.filter((t) => t.travelDist < t.maxDist);

    this.tracerGraphics.clear();
    for (const t of this.activeTracers) {
      const headX = t.x + t.dirX * t.travelDist;
      const headY = t.y + t.dirY * t.travelDist;
      const tailDist = Math.max(0, t.travelDist - TRACER_LENGTH);
      const tailX = t.x + t.dirX * tailDist;
      const tailY = t.y + t.dirY * tailDist;
      this.tracerGraphics.moveTo(tailX, tailY);
      this.tracerGraphics.lineTo(headX, headY);
      this.tracerGraphics.stroke({ color: 0xff8800, width: 2, alpha: 0.9 });
    }
  }

  private drawDebugRay(_startX: number, _startY: number, endX: number, endY: number) {
    this.debugRayLine!.clear();
    this.debugRayLine!.circle(endX, endY, 2);
    this.debugRayLine!.fill({ color: 0xff0000, alpha: 1 });
    this.debugRayLine!.visible = debugRuntime.overlayEnabled;
    this.debugRayLine!.alpha = 1;
    this.rayLineFadeTimer = DEBUG_RAY_FADE_DURATION;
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
