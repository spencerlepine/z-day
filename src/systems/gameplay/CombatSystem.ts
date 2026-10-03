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
 * weapon's detection range and within `AIM_ASSIST_ARC_DEGREES` of the player's facing,
 * and only fall back to the player's facing (with random spread) when nothing qualifies.
 *
 * Death itself is NOT handled here — the game loop watches player health and shows
 * the DeathScreenUI screen. The older in-place respawn path is preserved, commented, at the
 * bottom of this file.
 */
import { Container, Graphics } from 'pixi.js';
import { CollisionWorld } from '../../components/CollisionWorld';
import { Action, Input, InputMode } from '../../components/Input';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { angleFromDirection, Direction, vectorFromDirection } from '../../entities/Direction';
import { Enemy, EnemyState } from '../../entities/actors/Enemy';
import { isShootablePlacedTarget, ITEM_REGISTRY, ItemId, ThrowType, WeaponType } from '../../entities/items/ItemRegistry';
import { player } from '../../entities/actors/Player';
import { PLAYER_ATTACK_ANIM_DURATION, PLAYER_SOUNDS, PLAYER_STATS } from '../../entities/actors/PlayerConfig';
import { gameStore } from '../../state/gameStore';
import type { AnimationSystem } from '../render/AnimationSystem';
import { DustSystem } from '../feedback/DustSystem';
import { EnemySystem } from '../actors/EnemySystem';
import { InteractableSystem } from './InteractableSystem';
import type { ItemSystem } from './ItemSystem';
import { CrosshairIndicator, CrosshairTarget } from '../feedback/CrosshairIndicator';
import { MapSystem } from '../world/MapSystem';
import { breakCamouflage, updateCamouflage } from '../actors/PlayerCamouflage';
import { PlayerSystem } from '../actors/PlayerSystem';
import { SoundSystem } from '../audio/SoundSystem';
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

/**
 * Full width (degrees) of the cone an un-aimed throw scatters within, centered on the
 * player's facing — so the deflection is ±half this. Tightening it makes a blind throw
 * land closer to where the player is looking.
 */
const THROW_SPREAD_DEGREES = 60;

/** Arc (degrees) that an un-aimed shot is randomly deflected within, around the player's facing. */
const BLIND_FIRE_SPREAD_DEGREES = 60;

/**
 * Arc (radians) an auto-aimed shot is randomly deflected within, around the exact angle to
 * the target — so a snapped shot is close to perfect but never literally perfect.
 */
const AIM_SPREAD_RADIANS = 0.15;

/**
 * Full width (degrees) of the arc, centered on the player's facing, that auto-aim will
 * snap to. Anything in the wedge behind the player is ignored, so walking away from an
 * enemy and firing blind-fires forward instead of spinning round to shoot it.
 */
const AIM_ASSIST_ARC_DEGREES = 270;

/** Cosine of half the aim-assist arc — the minimum facing·direction dot product for a target. */
const AIM_ASSIST_MIN_COS = Math.cos((AIM_ASSIST_ARC_DEGREES / 2) * (Math.PI / 180));

/**
 * How much wider both firing cones get while the player is sprinting. One knob for the
 * aimed and blind-fire cases alike, so "shooting on the run is worse" is a single number:
 * raise it to push the player harder toward standing still before firing.
 */
const SPRINT_SPREAD_MULTIPLIER = 4;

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

const EMPTY_SOUND = '/sfx/firearms/dry-fire.ogg';

/** A bullet stopped by a wall, tree or obstacle — not by an enemy, whose hurt voice covers that. */
const BULLET_IMPACT_SOUND = '/sfx/firearms/impact.ogg';

/** Played once per melee swing that connects with at least one enemy, over the swing itself. */
const MELEE_HIT_SOUND = '/sfx/melee/hit-flesh.ogg';

/**
 * ± playback-rate jitter on every shot (guns, launchers, mounted guns), so automatic fire
 * doesn't sound like one sample on loop. Small: it shifts speed with pitch.
 */
const GUNSHOT_PITCH_VARIATION = 0.05;

export class CombatSystem {
  private input: Input;
  private soundSystem: SoundSystem;
  private enemySystem: EnemySystem;
  private mapSystem: MapSystem;
  private collisionWorld: CollisionWorld;
  private attackCooldownTimer = 0;
  private isAttacking = false;
  private attackAnimTimer = 0;
  private playerSystem: PlayerSystem | null = null;
  private throwableSystem: ThrowableSystem | null = null;
  private dustSystem: DustSystem | null = null;
  private interactableSystem: InteractableSystem | null = null;

  private worldContainer: Container;
  private debugRangeCircle: Graphics | null = null;
  private debugRayLine: Graphics | null = null;
  private rayLineFadeTimer = 0;
  private tracerGraphics: Graphics;
  private activeTracers: BulletTracer[] = [];
  private crosshairIndicator: CrosshairIndicator;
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
    _animationSystem: AnimationSystem,
    // Retained as parameters, not fields: both are referenced only by the preserved
    // in-place revive path at the bottom of this file, which nothing currently calls.
    // Keeping them in the signature keeps index.ts's respawn callback as live
    // documentation of what a revive would need to do. Re-add the fields to use them.
    _itemSystem: ItemSystem,
    mapSystem: MapSystem,
    collisionWorld: CollisionWorld,
    _onPlayerDeath: () => void,
    worldContainer: Container,
    entityLayer: Container,
  ) {
    this.input = input;
    this.soundSystem = soundSystem;
    this.enemySystem = enemySystem;
    this.mapSystem = mapSystem;
    this.collisionWorld = collisionWorld;
    this.worldContainer = worldContainer;

    this.tracerGraphics = new Graphics();
    this.worldContainer.addChild(this.tracerGraphics);

    this.crosshairIndicator = new CrosshairIndicator(entityLayer);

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

  setInteractableSystem(interactableSystem: InteractableSystem) {
    this.interactableSystem = interactableSystem;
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
    // Mounted, the attack key belongs to the gun: MountedWeaponSystem fires it through
    // `fireMountedShot`, and the held item stays holstered.
    if (
      this.input.getMode() !== InputMode.MOUNTED &&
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
    this.updateCrosshairIndicator(dt);

    if (debugRuntime.overlayEnabled) {
      this.updateDebugVisuals(dt);
      this.logDebugPlayerDamage();
    }

    // Death is detected by the game loop and handled by the DeathScreenUI screen — see the
    // preserved revive path at the bottom of this file.
  }

  private updateDebugVisuals(dt: number) {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    const def = equipped ? ITEM_REGISTRY[equipped] : null;
    const isRanged = def?.metadata?._weaponType === WeaponType.RANGED;

    const weaponType = def?.metadata?._weaponType;
    const isThrowable = weaponType === WeaponType.THROWABLE || weaponType === WeaponType.LAUNCHER;

    if (isRanged || isThrowable) {
      const playerCX = player.centerX;
      const playerCY = player.centerY;
      const rangeTiles = isRanged
        ? (def!.metadata!._detectionRange ?? DEFAULT_DETECTION_RADIUS / TILE_SIZE)
        : (def!.metadata!._throwRange ?? DEFAULT_THROW_RANGE_TILES);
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
    const hasItem = equipped ? state.inventory.some((s) => s?.itemId === equipped) : false;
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
    } else if (weaponType === WeaponType.LAUNCHER) {
      this.performLauncherAttack(def);
    }
  }

  /**
   * Swings at every non-spawning enemy inside the player's attack radius — melee is
   * an area hit, not a single target. A null `def` is an unarmed swing, which falls
   * back to the player's base cooldown.
   */
  private performMeleeAttack(def: typeof ITEM_REGISTRY[string] | null) {
    this.isAttacking = true;
    this.attackAnimTimer = 0;
    this.attackCooldownTimer = def?.metadata?.attackCooldown ?? PLAYER_STATS.attackCooldown;
    this.soundSystem.play(PLAYER_SOUNDS.attackSound);

    const state = gameStore.getState();
    const baseDamage = state.getEquippedDamage();
    let damage = baseDamage;
    let isCrit = false;

    const critChance = def?.metadata?._critChance;
    if (critChance && Math.random() < critChance) {
      isCrit = true;
      damage = Math.round(baseDamage * (def!.metadata!._critMultiplier ?? 1.5));
    }

    const playerCX = player.centerX;
    const playerCY = player.centerY;
    const radius = PLAYER_STATS.attackRadius * TILE_SIZE;

    const enemies = this.enemySystem.getEnemies();
    let landed = false;
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.state === EnemyState.SPAWNING) continue;
      const dx = enemy.centerX - playerCX;
      const dy = enemy.centerY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= radius) {
        landed = true;
        if (isCrit && debugRuntime.overlayEnabled) {
          console.log(`[DEBUG] CRIT! ${damage} damage (base:${baseDamage} x${def!.metadata!._critMultiplier})`);
        }
        // A melee swing lands inside the enemy's own awareness radius, so no `alert`.
        this.enemySystem.damageEnemy(i, damage, { crit: isCrit });
      }
    }
    if (landed) this.soundSystem.play(MELEE_HIT_SOUND);
  }

  /**
   * Fires a gun: consumes ammo and casts a hitscan ray. The cooldown is applied even
   * on a dry fire, so spamming an empty weapon isn't free. Only the shotgun pierces.
   */
  private performRangedAttack(weaponId: string, def: typeof ITEM_REGISTRY[string]) {
    const meta = def.metadata!;
    const ammoCost = meta._ammoCost!;
    const ammoType = meta._ammoType!;
    const cooldown = meta.attackCooldown ?? PLAYER_STATS.attackCooldown;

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

    this.soundSystem.play(meta._fireSound ?? null, GUNSHOT_PITCH_VARIATION);

    const playerCX = player.centerX;
    const playerCY = player.centerY;

    const detectionRangePx = (meta._detectionRange ?? DEFAULT_DETECTION_RADIUS / TILE_SIZE) * TILE_SIZE;
    const dir = this.getFireDirection(playerCX, playerCY, detectionRangePx);
    const maxRangePx = meta._maxRange === Infinity ? UNLIMITED_RANGE_PX : meta._maxRange! * TILE_SIZE;
    const impactRadiusPx = meta._impactRadius! * TILE_SIZE;
    const damage = meta.attackStat!;
    const piercing = weaponId === ItemId.SHOTGUN;
    const strong = ITEM_REGISTRY[ammoType]?.metadata?._strongBullet === true;

    this.castRay(playerCX, playerCY, dir.x, dir.y, maxRangePx, impactRadiusPx, damage, piercing, strong);
  }

  /**
   * Fires one round from a mounted gun along an exact ray — no ammo, no aim assist, no spread
   * (the gun applies its own). Otherwise the M4's shot: the report, camouflage broken, and the
   * same hitscan `castRay` with its tracer, wall stops and `damageEnemy` hits. `strong` is the
   * gun's `strongBullet`: through trees and fences. `tracerSkip` px of the ray are left undrawn —
   * see `MountedWeaponDef.tracerSkipPx`.
   */
  fireMountedShot(
    startX: number, startY: number, dirX: number, dirY: number,
    maxRangeTiles: number, impactRadiusTiles: number, damage: number, sound: string, strong: boolean,
    tracerSkip: number,
  ) {
    breakCamouflage();
    this.soundSystem.play(sound, GUNSHOT_PITCH_VARIATION);
    const maxRangePx = maxRangeTiles === Infinity ? UNLIMITED_RANGE_PX : maxRangeTiles * TILE_SIZE;
    this.castRay(startX, startY, dirX, dirY, maxRangePx, impactRadiusTiles * TILE_SIZE, damage, false, strong, tracerSkip);
  }

  /**
   * Consumes one throwable and hands it to ThrowableSystem.
   */
  private performThrowableAttack(itemId: string, def: typeof ITEM_REGISTRY[string]) {
    if (!this.throwableSystem) return;

    const meta = def.metadata!;
    const cooldown = meta.attackCooldown ?? DEFAULT_THROWABLE_COOLDOWN;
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

    const playerCX = player.centerX;
    const playerCY = player.centerY;

    const throwType = meta._throwType;

    const target = this.getThrowTarget(playerCX, playerCY, meta._throwRange ?? DEFAULT_THROW_RANGE_TILES);
    const enrichedMeta = { ...meta, _sprite: def.sprite };

    if (throwType === ThrowType.GRENADE) {
      this.throwableSystem.spawnGrenade(playerCX, playerCY, target.x, target.y, enrichedMeta);
    } else if (throwType === ThrowType.MOLOTOV) {
      this.throwableSystem.spawnMolotov(playerCX, playerCY, target.x, target.y, enrichedMeta);
    }
  }

  /**
   * Fires a launcher: consumes one round of its throwable ammo and lobs that item as a
   * projectile. The round's behavior (blast radius, fuse, damage) is entirely the ammo
   * item's metadata — the launcher only overrides the flight, so a launched grenade lands
   * exactly like a thrown one, just further and faster. Cooldown applies even on a dry
   * fire, matching guns.
   */
  private performLauncherAttack(def: typeof ITEM_REGISTRY[string]) {
    if (!this.throwableSystem) return;

    const meta = def.metadata!;
    this.attackCooldownTimer = meta.attackCooldown ?? PLAYER_STATS.attackCooldown;
    this.isAttacking = true;
    this.attackAnimTimer = 0;

    const state = gameStore.getState();
    const ammoType = meta._ammoType!;
    const ammoCount = state.getItemCount(ammoType);

    if (ammoCount < 1) {
      this.soundSystem.play(EMPTY_SOUND);
      return;
    }

    state.removeFromInventory(ammoType, Math.min(meta._ammoCost ?? 1, ammoCount));
    this.soundSystem.play(meta._fireSound ?? null, GUNSHOT_PITCH_VARIATION);

    const ammoDef = ITEM_REGISTRY[ammoType];
    const ammoMeta = ammoDef.metadata!;

    const playerCX = player.centerX;
    const playerCY = player.centerY;
    const rangeTiles = meta._throwRange ?? DEFAULT_THROW_RANGE_TILES;
    const detectionPx = (meta._detectionRange ?? DEFAULT_DETECTION_RADIUS / TILE_SIZE) * TILE_SIZE;
    const target = this.getThrowTarget(playerCX, playerCY, rangeTiles, detectionPx);

    const launchMeta = {
      ...ammoMeta,
      _sprite: ammoDef.sprite,
      _throwRange: rangeTiles,
      _throwSpeed: meta._throwSpeed ?? ammoMeta._throwSpeed,
    };

    if (ammoMeta._throwType === ThrowType.MOLOTOV) {
      this.throwableSystem.spawnMolotov(playerCX, playerCY, target.x, target.y, launchMeta);
    } else if (ammoMeta._throwType === ThrowType.IMPACT) {
      this.throwableSystem.spawnImpact(playerCX, playerCY, target.x, target.y, launchMeta);
    } else {
      this.throwableSystem.spawnGrenade(playerCX, playerCY, target.x, target.y, launchMeta);
    }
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
    requireAimArc: boolean,
  ): Enemy | null {
    const enemies = this.enemySystem.getEnemies();
    const facing = this.getFacingVector();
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
      if (requireAimArc && !this.isInAimArc(dx, dy, distSq, facing)) continue;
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
      if (!requireLineOfSight
        || this.collisionWorld.hasLineOfSight(
          playerCX, playerCY, enemy.centerX, enemy.centerY, { ignoreLiquid: true },
        )) {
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

  /**
   * Nearest shootable placed object within `radius` of the player, or null.
   * The metadata flag is the extensibility point: new world objects opt in by setting
   * `_shootable` + `_chainBlastRadius`, while grenades, molotovs, and other throwables stay out.
   */
  private getClosestShootableTarget(
    playerCX: number,
    playerCY: number,
    radius: number,
    requireLineOfSight: boolean,
    requireAimArc: boolean,
  ): CrosshairTarget | null {
    const state = gameStore.getState();
    const facing = this.getFacingVector();
    const placed = state.getPlacedObjectsForMap(state.currentMap);
    let best: CrosshairTarget | null = null;
    let bestDistSq = Number.POSITIVE_INFINITY;

    for (const obj of placed) {
      if (!isShootablePlacedTarget(obj.itemId)) continue;

      const itemDef = ITEM_REGISTRY[obj.itemId];
      const cx = obj.tileX * TILE_SIZE + TILE_SIZE / 2;
      const cy = obj.tileY * TILE_SIZE + TILE_SIZE / 2;
      const dx = cx - playerCX;
      const dy = cy - playerCY;
      const distSq = dx * dx + dy * dy;
      if (distSq > radius * radius) continue;
      if (requireAimArc && !this.isInAimArc(dx, dy, distSq, facing)) continue;
      if (requireLineOfSight && !this.collisionWorld.hasLineOfSight(playerCX, playerCY, cx, cy, { ignoreLiquid: true })) {
        continue;
      }

      const candidate: CrosshairTarget = {
        id: `placed:${obj.mapId}:${obj.tileX}:${obj.tileY}`,
        typeName: itemDef?.name ?? obj.itemId,
        centerX: cx,
        centerY: cy,
        zIndex: cy,
      };

      if (distSq < bestDistSq) {
        best = candidate;
        bestDistSq = distSq;
      }
    }

    return best;
  }

  /**
   * Selects the nearest valid crosshair target from both enemies and shootable placed objects.
   * Distance wins; if a tank is closer than the enemy currently being aimed at, the tank steals
   * the focus, and vice versa.
   */
  private getClosestCrosshairTarget(
    playerCX: number,
    playerCY: number,
    radius: number,
    requireLineOfSight: boolean,
    canTargetPlacedObjects: boolean,
    requireAimArc: boolean,
  ): CrosshairTarget | null {
    const enemy = this.getClosestTarget(playerCX, playerCY, radius, requireLineOfSight, requireAimArc);
    const shootable = canTargetPlacedObjects
      ? this.getClosestShootableTarget(playerCX, playerCY, radius, requireLineOfSight, requireAimArc)
      : null;

    if (!enemy && !shootable) return null;
    if (!enemy) return shootable;
    if (!shootable) return {
      id: enemy.id,
      typeName: enemy.typeName,
      centerX: enemy.centerX,
      centerY: enemy.centerY,
      zIndex: enemy.sprite.zIndex,
      sprite: enemy.sprite,
      hitboxW: enemy.hitboxW,
    };

    const enemyDistSq = (enemy.centerX - playerCX) ** 2 + (enemy.centerY - playerCY) ** 2;
    const shootableDistSq = (shootable.centerX - playerCX) ** 2 + (shootable.centerY - playerCY) ** 2;

    if (shootableDistSq < enemyDistSq) return shootable;
    return {
      id: enemy.id,
      typeName: enemy.typeName,
      centerX: enemy.centerX,
      centerY: enemy.centerY,
      zIndex: enemy.sprite.zIndex,
      sprite: enemy.sprite,
      hitboxW: enemy.hitboxW,
    };
  }

  /** Unit vector of the player's current facing — the centre of the aim-assist arc. */
  private getFacingVector(): { x: number; y: number } {
    return vectorFromDirection(this.playerSystem?.getFacingDirection() ?? Direction.DOWN);
  }

  /**
   * Whether an offset `(dx, dy)` from the player lies inside the aim-assist arc around
   * `facing`. Compares the dot product against `AIM_ASSIST_MIN_COS * |d|`, so no `atan2`
   * or `sqrt` per candidate beyond the one for the length. A target dead-centre on the
   * player counts as in front.
   */
  private isInAimArc(dx: number, dy: number, distSq: number, facing: { x: number; y: number }): boolean {
    if (distSq === 0) return true;
    return dx * facing.x + dy * facing.y >= AIM_ASSIST_MIN_COS * Math.sqrt(distSq);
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
  private getEngagementRange(): {
    radius: number; requireLineOfSight: boolean; canTargetPlacedObjects: boolean; requireAimArc: boolean;
  } {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    const hasItem = equipped ? state.inventory.some((s) => s?.itemId === equipped) : false;
    const def = equipped && hasItem ? ITEM_REGISTRY[equipped] : null;
    const meta = def?.metadata;
    const weaponType = meta?._weaponType;

    if (weaponType === WeaponType.RANGED) {
      const aimTiles = meta!._detectionRange ?? DEFAULT_DETECTION_RADIUS / TILE_SIZE;
      const maxRange = meta!._maxRange;
      // An unbounded `_maxRange` means the ray is only limited by the auto-aim radius.
      const reachTiles = maxRange === Infinity || maxRange === undefined ? aimTiles : maxRange;
      return {
        radius: Math.min(aimTiles, reachTiles) * TILE_SIZE,
        requireLineOfSight: true,
        canTargetPlacedObjects: state.getItemCount(meta!._ammoType!) > 0,
        requireAimArc: true,
      };
    }

    if (weaponType === WeaponType.THROWABLE || weaponType === WeaponType.LAUNCHER) {
      const throwTiles = meta!._throwRange ?? DEFAULT_THROW_RANGE_TILES;
      const aimRadius = weaponType === WeaponType.LAUNCHER && meta!._detectionRange !== undefined
        ? meta!._detectionRange * TILE_SIZE
        : DEFAULT_DETECTION_RADIUS;
      return {
        radius: Math.min(aimRadius, throwTiles * TILE_SIZE),
        requireLineOfSight: true,
        canTargetPlacedObjects: false,
        requireAimArc: true,
      };
    }

    // Melee, unarmed, or a non-weapon item — the player's own swing radius. The swing is
    // an all-round AoE, so it isn't limited to the aim-assist arc.
    const meleeTiles = PLAYER_STATS.attackRadius;
    return {
      radius: meleeTiles * TILE_SIZE, requireLineOfSight: false, canTargetPlacedObjects: false, requireAimArc: false,
    };
  }

  /**
   * Points the crosshair at whichever enemy or shootable placed object the next attack
   * would damage, using the same range and line-of-sight rules the attack itself applies.
   * Distance wins, so a closer propane tank or other `_shootable` object can steal focus
   * from a farther enemy without a hard-coded item list.
   */
  private updateCrosshairIndicator(dt: number) {
    this.trackInputIdle(dt);

    const { radius, requireLineOfSight, canTargetPlacedObjects, requireAimArc } = this.getEngagementRange();

    // A zero radius has no target, same as nothing being in range — pass null so the
    // reticle fades out instead of being cut.
    // Mounted, the gun's own cursor is the aim, so the auto-aim reticle fades out.
    let target: CrosshairTarget | null = null;
    if (radius > 0 && this.input.getMode() !== InputMode.MOUNTED) {
      const playerCX = player.centerX;
      const playerCY = player.centerY;
      target = this.getClosestCrosshairTarget(
        playerCX, playerCY, radius, requireLineOfSight, canTargetPlacedObjects, requireAimArc,
      );
    }

    this.crosshairIndicator.update(target, dt, this.idleSeconds);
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

  /** Drops the crosshair target — call when enemies are wiped (e.g. map transition). */
  clearAll() {
    this.crosshairIndicator.clearAll();
  }

  /**
   * World point to throw at: the nearest valid target in range with line of sight,
   * including shootable placed objects, or a randomly deflected point at max range
   * in the player's facing direction.
   */
  private getThrowTarget(
    playerCX: number, playerCY: number, maxRangeTiles: number,
    detectionRadius: number = DEFAULT_DETECTION_RADIUS,
  ): { x: number; y: number } {
    const maxRange = maxRangeTiles * TILE_SIZE;
    const closestTarget = this.getClosestCrosshairTarget(playerCX, playerCY, detectionRadius, true, true, true);

    if (closestTarget) {
      return { x: closestTarget.centerX, y: closestTarget.centerY };
    }

    const facing = this.playerSystem?.getFacingDirection() ?? Direction.DOWN;
    const baseAngle = angleFromDirection(facing);
    const offset = (Math.random() - 0.5) * (THROW_SPREAD_DEGREES / 180) * Math.PI;
    const angle = baseAngle + offset;
    return {
      x: playerCX + Math.cos(angle) * maxRange,
      y: playerCY + Math.sin(angle) * maxRange,
    };
  }

  /**
   * Unit vector to shoot along: toward the nearest valid target in range (enemy or
   * shootable placed object), or the player's facing with random spread when nothing
   * is in range (so blind-firing doesn't feel laser-accurate).
   */
  private getFireDirection(playerCX: number, playerCY: number, detectionRadius: number = DEFAULT_DETECTION_RADIUS): { x: number; y: number } {
    const closestTarget = this.getClosestCrosshairTarget(playerCX, playerCY, detectionRadius, true, true, true);

    // Read live — firing this frame while sprinting widens whichever cone applies.
    const spreadScale = this.playerSystem?.isSprinting ? SPRINT_SPREAD_MULTIPLIER : 1;

    if (closestTarget) {
      const dx = closestTarget.centerX - playerCX;
      const dy = closestTarget.centerY - playerCY;
      const baseAngle = Math.atan2(dy, dx);
      const aimSpread = (Math.random() - 0.5) * AIM_SPREAD_RADIANS * spreadScale;
      const angle = baseAngle + aimSpread;
      return { x: Math.cos(angle), y: Math.sin(angle) };
    }

    const facing = this.playerSystem?.getFacingDirection() ?? Direction.DOWN;
    const baseAngle = angleFromDirection(facing);
    const spread = (Math.random() - 0.5) * (BLIND_FIRE_SPREAD_DEGREES / 180) * Math.PI * spreadScale;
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
   *
   * Can't be CollisionWorld.hasLineOfSight: this needs the ordered hits along the path
   * (and to stop on shootable containers, detonating them), not a boolean.
   */
  private castRay(
    startX: number, startY: number,
    dirX: number, dirY: number,
    maxRange: number, impactRadius: number,
    damage: number, piercing: boolean,
    /** A strong bullet passes through trees and fences (`strongBulletCanPenetrate`); walls still stop it. */
    strong: boolean,
    /** Pixels from the start before the tracer is drawn — the ray itself hits from the start. */
    tracerSkip = 0,
  ) {
    const state = gameStore.getState();
    const chunk = this.mapSystem.getChunk(state.currentMap);
    if (!chunk) return;

    // Water is solid to walking but not to a bullet, so the projectile grid is the right
    // one here — a shot crosses a river and reaches whatever is standing in it.
    const solidGrid = strong
      ? this.mapSystem.getStrongProjectileSolidGrid(chunk)
      : this.mapSystem.getProjectileSolidGrid(chunk);
    const gridWidth = chunk.width;
    const enemies = this.enemySystem.getEnemies();
    const hitIndices = new Set<number>();

    let dist = 0;
    let blocked = false;
    while (dist < maxRange) {
      dist += RAY_STEP;
      const rx = startX + dirX * dist;
      const ry = startY + dirY * dist;

      const col = Math.floor(rx / TILE_SIZE);
      const row = Math.floor(ry / TILE_SIZE);
      if (col < 0 || col >= gridWidth || row < 0 || row >= chunk.height) break;
      if (solidGrid[row * gridWidth + col] === 1) { blocked = true; break; }

      // A shootable container (propane tank) stops the bullet and cooks off. The blast is
      // queued rather than immediate, so it can't disturb the enemy indices collected below.
      // Checked before the plain collider test below, or the tank's own collider would stop
      // the bullet without setting it off.
      if (this.throwableSystem?.tryShootDetonate(rx, ry)) break;

      // Dynamic obstacles — crates, chests, barrels, placed objects — stop a bullet the
      // same way a wall does; the shared impact dust spawns at the stop point below.
      if (this.isDynamicColliderAt(rx, ry, strong)) { blocked = true; break; }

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
    if (dist > tracerSkip) {
      this.spawnTracer(startX + dirX * tracerSkip, startY + dirY * tracerSkip, dirX, dirY, dist - tracerSkip);
    }
    if (debugRuntime.overlayEnabled) this.drawDebugRay(startX, startY, endX, endY);
    this.dustSystem?.spawn(endX, endY);
    if (blocked) this.soundSystem.playAt(BULLET_IMPACT_SOUND, endX, endY, GUNSHOT_PITCH_VARIATION);

    const sortedIndices = Array.from(hitIndices).sort((a, b) => b - a);
    for (const i of sortedIndices) {
      // Gunfire can land from well beyond the enemy's awareness radius, so it alerts.
      this.enemySystem.damageEnemy(i, damage, { alert: true });
    }
  }

  /**
   * Whether a world point is inside any dynamic collider (crate, barrel, placed object) — for a
   * strong bullet, any that it doesn't penetrate.
   */
  private isDynamicColliderAt(x: number, y: number, strong: boolean): boolean {
    for (const c of this.collisionWorld.dynamicColliders) {
      if (strong && this.interactableSystem?.isStrongBulletPenetrable(c)) continue;
      if (x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height) return true;
    }
    return false;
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
