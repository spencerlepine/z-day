/**
 * CombatSystem — player attack execution, damage resolution, and death handling.
 *
 * Melee: radius-based AoE centered on player. Hits all non-spawning enemies within range.
 * Ranged: hitscan ray from player toward closest enemy (or facing direction). Pistol hits
 * first enemy along ray; shotgun pierces all within impact radius up to max range.
 * Ammo is consumed from inventory; empty weapons play a dry click and apply cooldown.
 * Throwables delegate to ThrowableSystem once the throw target is resolved.
 * Spray (flamethrower, extinguisher): the same ray, short and piercing, once per cooldown tick
 * while attack is held — no ammo, no tracer.
 *
 * Overheat is generic: any weapon whose metadata declares `_overheat` gets a gauge (`WeaponHeat`,
 * one per item id, cooling while holstered), the shared heat bar over the player, and a lockout
 * during which a trigger press only dry-clicks. Nothing here names a weapon to do it.
 *
 * Aiming is assisted: ranged and thrown attacks snap to the nearest enemy inside the
 * weapon's detection range and within `AIM_ASSIST_ARC_DEGREES` of the player's facing,
 * and only fall back to the player's facing (with random spread) when nothing qualifies.
 *
 * Death itself is NOT handled here — the game loop watches player health and shows
 * the DeathScreenUI screen. The older in-place respawn path is preserved, commented, at the
 * bottom of this file.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { CollisionWorld } from '../../components/CollisionWorld';
import { Action, Input, InputMode } from '../../components/Input';
import { debugRuntime, TILE_SIZE } from '../../constants';
import { angleFromDirection, Direction, vectorFromDirection } from '../../entities/Direction';
import type { Deer } from '../../entities/actors/Deer';
import { Enemy } from '../../entities/actors/Enemy';
import { isShootablePlacedTarget, ITEM_REGISTRY, ItemId, ThrowType, WeaponType } from '../../entities/items/ItemRegistry';
import { player } from '../../entities/actors/Player';
import { PLAYER_ATTACK_ANIM_DURATION, PLAYER_SOUNDS, PLAYER_STATS } from '../../entities/actors/PlayerConfig';
import { WeaponHeat } from '../../entities/items/WeaponHeat';
import { applyDebuff, type DebuffApplication } from '../../entities/traits/Debuffs';
import { gameStore } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import type { AnimationSystem } from '../render/AnimationSystem';
import type { HeatBar } from '../feedback/HeatBar';
import { RateEmitter } from '../feedback/Emitters';
import type { ParticleSystem } from '../feedback/ParticleSystem';
import { VfxEffect } from '../../entities/VfxEffect';
import { DustSystem } from '../feedback/DustSystem';
import type { DeerSystem } from '../actors/DeerSystem';
import { EnemySystem } from '../actors/EnemySystem';
import { InteractableSystem } from './InteractableSystem';
import type { PlacingSystem } from './PlacingSystem';
import type { SleepSystem } from './SleepSystem';
import type { ItemSystem } from './ItemSystem';
import { CrosshairIndicator, CrosshairTarget } from '../feedback/CrosshairIndicator';
import { bulletPassesFacing, MapSystem } from '../world/MapSystem';
import { breakCamouflage, updateCamouflage } from '../actors/PlayerCamouflage';
import { PlayerSystem } from '../actors/PlayerSystem';
import { SoundSystem } from '../audio/SoundSystem';
import { ThrowableSystem } from './ThrowableSystem';
import { spriteAtlas } from '../render/SpriteAtlas';
import type { MountedWeaponDef } from '../../entities/world/MountedWeaponRegistry';
import { marchRay, RayStop } from './RayMarch';
import { jitterSpray } from './SprayCone';
import { cosmeticRandom, simRandom } from '../../Rng';

/** What auto-aim and the reticle need of a target — an enemy or a deer. */
interface AimCandidate {
  id: string;
  typeName: string;
  centerX: number;
  centerY: number;
  sprite: Sprite;
  hitboxW: number;
  /** See `CrosshairTarget.reticleY`. */
  reticleY?: number;
}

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

/**
 * Seconds a held lock-on keeps its target after losing it — out of range, out of the aim
 * rules, or the fight cooling off — so strafing the edge of a fight doesn't snap it in and out.
 */
const LOCK_ON_GRACE_SECONDS = 1;

/** Cosine of half the aim-assist arc — the minimum facing·direction dot product for a target. */
const AIM_ASSIST_MIN_COS = Math.cos((AIM_ASSIST_ARC_DEGREES / 2) * (Math.PI / 180));

/**
 * How much wider both firing cones get while the player is sprinting. One knob for the
 * aimed and blind-fire cases alike, so "shooting on the run is worse" is a single number:
 * raise it to push the player harder toward standing still before firing.
 */
const SPRINT_SPREAD_MULTIPLIER = 4;

/** Seconds the firing slowdown outlasts an attack's cooldown, so a held trigger never flickers it off. */
const FIRING_SLOW_GRACE = 0.1;

/** Seconds the debug hitscan ray stays visible before fading out. */
const DEBUG_RAY_FADE_DURATION = 0.15;

/** Pixels per second the bullet tracer head travels along the ray. */
const TRACER_SPEED = 1200;

/** Each tracer's speed is scaled by a random factor within ±this fraction, so a burst isn't in lockstep. */
const TRACER_SPEED_JITTER = 0.25;

/** Length of the tracer line in pixels. */
const TRACER_LENGTH = 8;

/** How a `castRay` presents itself; the march and the damage are the same either way. */
interface RayOptions {
  /** Keep going through enemies (shotgun, spray) rather than stopping at the first. */
  piercing?: boolean;
  /** Pixels from the start before the tracer is drawn — the ray itself hits from the start. */
  tracerSkip?: number;
  /** An atlas frame (pointing right) flown along the ray in place of the line tracer. */
  tracerSprite?: string;
  /** Inflicted on every enemy the ray hits (the extinguisher's slow), through `applyDebuff`. */
  debuff?: DebuffApplication | null;
  /**
   * A bullet (the default): draws its tracer, kicks up dust and plays the ricochet where it
   * stops, and sets off a shootable container it reaches. A spray does none of that — a tank in
   * its path just stops it, like any collider.
   */
  bullet?: boolean;
  /** What fired it, for `damageEnemy`'s kill report — the weapon id, or the mounted gun. */
  source?: string;
}

/** The kill source of a swing with nothing in hand, and of a mounted gun's round. */
const UNARMED_SOURCE = 'unarmed';
const MOUNTED_WEAPON_SOURCE = 'mounted_weapon';

interface BulletTracer {
  x: number;
  y: number;
  dirX: number;
  dirY: number;
  maxDist: number;
  travelDist: number;
  speed: number;
  /** The `tracerSprite` drawn at the head, turned to the heading; null for the line. */
  sprite: Sprite | null;
}

const EMPTY_SOUND = '/sfx/firearms/dry-fire.ogg';

/**
 * How far off an auto-aimed spray tick may wander from its target's centre, as a fraction of the
 * spray's hit radius. Under 1 with margin for the ray's sample spacing, so the tick always lands.
 */
const SPRAY_ON_TARGET_FRACTION = 0.7;

/** Spray particles emitted per second while a stream is live. */
const SPRAY_PARTICLE_RATE = 70;

/** Px ahead of the player's centre a spray stream's particles start — about the nozzle. */
const SPRAY_MUZZLE_PX = 5;

/** Px ahead of the shooter a muzzle flash is drawn — about the barrel tip. */
const MUZZLE_FLASH_PX = 8;

/**
 * Fraction of the tick's half-angle a stream particle is scattered within around the tick's ray,
 * so the drawn stream sits over where the damage goes rather than filling the whole cone.
 */
const SPRAY_PARTICLE_SPREAD = 0.6;

/**
 * A stream stays drawn this many tick intervals after its last tick, bridging to the next one;
 * releasing the trigger lets it run out.
 */
const SPRAY_STREAM_HOLD_TICKS = 1.25;

/** `playAtOnce` key for a spray's fire sound, so a held trigger loops it rather than stacking it. */
const SPRAY_SOUND_KEY = 'player-spray';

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
  private firingSlowTimer = 0;
  private firingMoveMultiplier = 1;
  private isAttacking = false;
  private attackAnimTimer = 0;
  private playerSystem: PlayerSystem | null = null;
  private throwableSystem: ThrowableSystem | null = null;
  private dustSystem: DustSystem | null = null;
  private deerSystem: DeerSystem | null = null;
  private interactableSystem: InteractableSystem | null = null;
  private placingSystem: PlacingSystem | null = null;
  private sleepSystem: SleepSystem | null = null;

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
  private candidates: AimCandidate[] = [];
  private candidateDistSq: number[] = [];
  /** Seconds since the player last pressed anything, and the counter it was read from. */
  private idleSeconds = 0;
  /** This frame's crosshair target — what a held `LOCK_ON` takes hold of. */
  private crosshairTarget: CrosshairTarget | null = null;
  /** What a held `LOCK_ON` is facing, kept for `LOCK_ON_GRACE_SECONDS` after the crosshair loses it. */
  private lockOnTarget: CrosshairTarget | null = null;
  private lockOnGrace = 0;
  private lastActivityCounter = -1;
  /** Heat of every `_overheat` hand weapon, held or holstered. Transient; reset in `clearAll`. */
  private weaponHeat = new WeaponHeat();
  private heatBar: HeatBar | null = null;
  private particleSystem: ParticleSystem | null = null;
  /**
   * The spray stream being drawn: the last tick's ray, held for a little past the next tick so the
   * stream is continuous while the trigger is down. Visual only; null when nothing sprays.
   */
  private sprayStream: {
    effect: VfxEffect; angle: number; length: number; halfAngle: number; remaining: number;
  } | null = null;
  private sprayEmitter = new RateEmitter(SPRAY_PARTICLE_RATE);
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

  setPlacingSystem(placingSystem: PlacingSystem) {
    this.placingSystem = placingSystem;
  }

  /** A bed in reach owns the attack key like an attack interactable does — see `SleepSystem`. */
  setSleepSystem(sleepSystem: SleepSystem) {
    this.sleepSystem = sleepSystem;
  }

  /** Deer are shot, swung at and aimed at like enemies — see `DeerSystem.damageDeer`. */
  setDeerSystem(deerSystem: DeerSystem) {
    this.deerSystem = deerSystem;
  }

  setDustSystem(dustSystem: DustSystem) {
    this.dustSystem = dustSystem;
  }

  /** The heat bar for `_overheat` hand weapons — its own instance; the mounted gun has another. */
  setHeatBar(heatBar: HeatBar) {
    this.heatBar = heatBar;
  }

  /** Draws the spray streams. */
  setParticleSystem(particleSystem: ParticleSystem) {
    this.particleSystem = particleSystem;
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

  /** Walk-speed scale from the weapon just fired (`_firingMoveMultiplier`); 1 when not firing. */
  get moveSpeedScale(): number {
    return this.firingSlowTimer > 0 ? this.firingMoveMultiplier : 1;
  }

  /** Ticks cooldowns and fires an attack if the attack key is held and ready. */
  update(dt: number) {
    // Ticked once per frame here rather than per enemy — the camouflage checks in
    // EnemySystem are then pure reads.
    updateCamouflage(dt);
    // Every gauge cools, held or not, before this frame's shot can add heat.
    this.weaponHeat.update(dt);

    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer -= dt;
    }
    if (this.firingSlowTimer > 0) {
      this.firingSlowTimer -= dt;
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
      if (!this.interactableSystem?.isPlayerNearAttackInteractable() && !this.sleepSystem?.getSleepSpotInRange()) {
        this.performPlayerAttack();
      }
    }

    this.updateTracers(dt);
    this.updateCrosshairIndicator(dt);
    this.updateHeatBar(dt);
    this.updateSprayStream(dt);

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

  /**
   * The weapon in the active slot, or null. A slot whose item is no longer in the inventory
   * counts as empty (matching the HUD, which renders such a slot blank).
   */
  private getHeldItemId(): string | null {
    const state = gameStore.getState();
    const equipped = state.equippedSlots[state.activeSlotIndex];
    return equipped && state.inventory.some((s) => s?.itemId === equipped) ? equipped : null;
  }

  private performPlayerAttack() {
    const equipped = this.getHeldItemId();
    // An empty slot performs the default unarmed melee attack rather than a dry weapon click.
    const def = equipped ? ITEM_REGISTRY[equipped] : null;
    const weaponType = def?.metadata?._weaponType;

    // A locked-out weapon doesn't fire at all — no camouflage break, no cooldown. Held, the
    // trigger is silent; each fresh press dry-clicks, as on a mounted gun.
    const heat = this.weaponHeat.gaugeFor(equipped);
    if (heat && !heat.canFire) {
      if (this.input.justPressed(Action.ATTACK)) this.soundSystem.play(EMPTY_SOUND);
      return;
    }

    // Any attack blows camouflage cover for a while, so a hidden player can't farm
    // camouflaged enemies with impunity.
    breakCamouflage();

    let fired = true;
    if (!def || !weaponType || weaponType === WeaponType.MELEE) {
      this.performMeleeAttack(def);
    } else if (weaponType === WeaponType.RANGED) {
      fired = this.performRangedAttack(equipped!, def);
    } else if (weaponType === WeaponType.THROWABLE) {
      fired = this.performThrowableAttack(equipped!, def);
    } else if (weaponType === WeaponType.LAUNCHER) {
      fired = this.performLauncherAttack(def);
    } else if (weaponType === WeaponType.SPRAY) {
      this.performSprayAttack(def);
    }

    const slow = def?.metadata?._firingMoveMultiplier;
    if (slow !== undefined && fired) {
      this.firingMoveMultiplier = slow;
      this.firingSlowTimer = this.attackCooldownTimer + FIRING_SLOW_GRACE;
    }

    // Only an attack that actually went off heats the weapon — a dry fire doesn't.
    if (heat && fired && heat.addShot()) {
      this.heatBar?.flashPeak();
      this.soundSystem.play(EMPTY_SOUND);
      debugRuntime.log(`[DEBUG] ${equipped} overheated`);
    }
  }

  /**
   * The heat bar over the player for the held weapon's gauge; hidden for a weapon with none, and
   * while mounted (the gun shows its own).
   */
  private updateHeatBar(dt: number) {
    if (!this.heatBar) return;
    const heat = this.input.getMode() === InputMode.MOUNTED ? null : this.weaponHeat.gaugeFor(this.getHeldItemId());
    if (heat) this.heatBar.update(dt, heat);
    else this.heatBar.hide();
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
    if (critChance && simRandom() < critChance) {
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
      if (enemy.isUntargetable) continue;
      const dx = enemy.centerX - playerCX;
      const dy = enemy.centerY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= radius) {
        landed = true;
        this.particleSystem?.emit(VfxEffect.COMBAT_MELEE_HIT, enemy.centerX, enemy.centerY);
        if (isCrit && debugRuntime.overlayEnabled) {
          console.log(`[DEBUG] CRIT! ${damage} damage (base:${baseDamage} x${def!.metadata!._critMultiplier})`);
        }
        // A melee swing lands inside the enemy's own awareness radius, so no `alert`.
        this.enemySystem.damageEnemy(i, damage, { crit: isCrit, source: def?.id ?? UNARMED_SOURCE });
      }
    }
    const deer = this.deerSystem?.getDeer() ?? [];
    for (let i = deer.length - 1; i >= 0; i--) {
      if (Math.hypot(deer[i].centerX - playerCX, deer[i].centerY - playerCY) > radius) continue;
      landed = true;
      this.particleSystem?.emit(VfxEffect.COMBAT_MELEE_HIT, deer[i].centerX, deer[i].centerY);
      this.deerSystem!.damageDeer(deer[i], damage, { crit: isCrit });
    }
    if (landed) this.soundSystem.play(MELEE_HIT_SOUND);
  }

  /**
   * Fires a gun: consumes ammo and casts a hitscan ray. The cooldown is applied even
   * on a dry fire, so spamming an empty weapon isn't free. Only the shotgun pierces.
   * Returns whether a round was fired.
   */
  private performRangedAttack(weaponId: string, def: typeof ITEM_REGISTRY[string]): boolean {
    const meta = def.metadata!;
    const ammoCost = meta._ammoCost!;
    const ammoType = meta._ammoType!;
    const cooldown = meta.attackCooldown ?? PLAYER_STATS.attackCooldown;

    this.attackCooldownTimer = cooldown;

    const state = gameStore.getState();
    const ammoCount = state.getItemCount(ammoType);

    if (ammoCount <= 0) {
      this.soundSystem.play(EMPTY_SOUND);
      return false;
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

    this.particleSystem?.emit(VfxEffect.COMBAT_MUZZLE_FLASH, playerCX + dir.x * MUZZLE_FLASH_PX, playerCY + dir.y * MUZZLE_FLASH_PX);
    this.castRay(playerCX, playerCY, dir.x, dir.y, maxRangePx, impactRadiusPx, damage, { piercing, source: weaponId });
    return true;
  }

  /**
   * One tick of a spray (flamethrower, extinguisher): a short piercing ray along the fire
   * direction that hits every enemy within `_impactRadius` of it, stopped by walls and colliders.
   * No ammo; no tracer, dust or ricochet. Held, this runs once per `attackCooldown` — the tick.
   * No attack pose either, like a gun: the pose would gate the next tick behind its own duration.
   */
  private performSprayAttack(def: typeof ITEM_REGISTRY[string]) {
    const meta = def.metadata!;
    const tick = meta.attackCooldown ?? PLAYER_STATS.attackCooldown;
    this.attackCooldownTimer = tick;

    const playerCX = player.centerX;
    const playerCY = player.centerY;
    // Keyed, so a held trigger loops the sound instead of stacking one per tick.
    this.soundSystem.playAtOnce(meta._fireSound ?? null, playerCX, playerCY, SPRAY_SOUND_KEY);

    // Aimed at the auto-aim target if there is one, else straight along the facing; then the
    // tick wavers inside the weapon's cone (`jitterSpray`), staying on a locked target.
    const detectionRangePx = (meta._detectionRange ?? DEFAULT_DETECTION_RADIUS / TILE_SIZE) * TILE_SIZE;
    const impactRadiusPx = (meta._impactRadius ?? 0) * TILE_SIZE;
    const target = this.getClosestCrosshairTarget(playerCX, playerCY, detectionRangePx, true, true, true);
    const baseAngle = target
      ? Math.atan2(target.centerY - playerCY, target.centerX - playerCX)
      : angleFromDirection(this.playerSystem?.getFacingDirection() ?? Direction.DOWN);
    const lock = target
      ? { distPx: Math.hypot(target.centerX - playerCX, target.centerY - playerCY), keepWithinPx: impactRadiusPx * SPRAY_ON_TARGET_FRACTION }
      : null;
    const cone = {
      halfAngle: ((meta._sprayConeDegrees ?? 0) * Math.PI) / 180,
      lengthJitter: meta._sprayLengthJitter ?? 0,
    };
    const { angle, rangePx, halfAngle } = jitterSpray(baseAngle, (meta._maxRange ?? 0) * TILE_SIZE, cone, lock);

    const length = this.castRay(
      playerCX, playerCY, Math.cos(angle), Math.sin(angle),
      rangePx, impactRadiusPx, meta.attackStat ?? 0,
      { piercing: true, bullet: false, debuff: meta._debuff ?? null, source: def.id },
    );

    if (meta._sprayParticle) {
      this.sprayStream = {
        effect: meta._sprayParticle, angle, length, halfAngle, remaining: tick * SPRAY_STREAM_HOLD_TICKS,
      };
    }
  }

  /**
   * Draws a live spray stream: `SPRAY_PARTICLE_RATE` particles a second from the nozzle, each
   * launched along the current tick's ray (scattered a little inside its cone) to drift out to
   * where that ray stopped — so the stream shows where the damage is going and never passes a wall.
   */
  private updateSprayStream(dt: number) {
    const stream = this.sprayStream;
    if (!stream) return;
    stream.remaining -= dt;
    if (stream.remaining <= 0 || this.input.getMode() === InputMode.MOUNTED) {
      this.sprayStream = null;
      this.sprayEmitter.reset();
      return;
    }
    const count = this.sprayEmitter.advance(dt);
    if (count === 0 || !this.particleSystem) return;
    const reach = Math.max(0, stream.length - SPRAY_MUZZLE_PX);
    for (let n = 0; n < count; n++) {
      const a = stream.angle + (cosmeticRandom() * 2 - 1) * stream.halfAngle * SPRAY_PARTICLE_SPREAD;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      this.particleSystem.emitStream(
        stream.effect,
        player.centerX + dx * SPRAY_MUZZLE_PX, player.centerY + dy * SPRAY_MUZZLE_PX,
        dx, dy, reach,
      );
    }
  }

  /**
   * Fires one round from a mounted gun along an exact ray — no ammo, no aim assist, no spread
   * (the gun applies its own). Otherwise the M4's shot: the report, camouflage broken, and the
   * same hitscan `castRay` with its tracer, wall stops and `damageEnemy` hits. `tracerSkip` px of the ray are left undrawn —
   * see `MountedWeaponDef.tracerSkipPx`; `tracerSprite` is its `tracerSprite`. The ray starts at
   * `startX/Y` (`_projectileSpacer`); the muzzle flash plays at `flashX/Y` (`muzzleLength`).
   */
  fireMountedShot(
    startX: number, startY: number, dirX: number, dirY: number,
    maxRangeTiles: number, impactRadiusTiles: number, damage: number, sound: string,
    tracerSkip: number, flashX: number, flashY: number, tracerSprite?: string,
  ) {
    breakCamouflage();
    this.soundSystem.play(sound, GUNSHOT_PITCH_VARIATION);
    const maxRangePx = maxRangeTiles === Infinity ? UNLIMITED_RANGE_PX : maxRangeTiles * TILE_SIZE;
    this.particleSystem?.emit(VfxEffect.COMBAT_MUZZLE_FLASH, flashX + dirX * MUZZLE_FLASH_PX, flashY + dirY * MUZZLE_FLASH_PX);
    this.castRay(startX, startY, dirX, dirY, maxRangePx, impactRadiusTiles * TILE_SIZE, damage, { tracerSkip, tracerSprite, source: MOUNTED_WEAPON_SOURCE });
  }

  /**
   * Fires a mounted gun's real round (`MountedWeaponDef.round`) from its muzzle toward a point: the
   * ammo item's flight and blast, as a launcher fires it, with the gun's own hit, radius and reach.
   */
  fireMountedRound(
    fromX: number, fromY: number, toX: number, toY: number,
    round: NonNullable<MountedWeaponDef['round']>,
    maxRangeTiles: number, impactRadiusTiles: number, damage: number, sound: string,
  ) {
    if (!this.throwableSystem) return;
    breakCamouflage();
    this.soundSystem.play(sound, GUNSHOT_PITCH_VARIATION);
    const ammoDef = ITEM_REGISTRY[round.ammo];
    const ammoMeta = ammoDef.metadata!;
    this.spawnRound(ammoMeta._throwType, fromX, fromY, { x: toX, y: toY }, {
      ...ammoMeta,
      _sprite: ammoDef.sprite,
      _throwSound: undefined,
      attackStat: damage,
      _blastRadius: impactRadiusTiles,
      _impactRadius: impactRadiusTiles,
      _throwRange: maxRangeTiles,
      _throwSpeed: round.throwSpeed,
      _fuseTimer: round.fuseSeconds ?? ammoMeta._fuseTimer,
    });
  }

  /**
   * Consumes one throwable and hands it to ThrowableSystem. Returns whether it was thrown.
   */
  private performThrowableAttack(itemId: string, def: typeof ITEM_REGISTRY[string]): boolean {
    if (!this.throwableSystem) return false;

    const meta = def.metadata!;
    const cooldown = meta.attackCooldown ?? DEFAULT_THROWABLE_COOLDOWN;
    this.attackCooldownTimer = cooldown;
    this.isAttacking = true;
    this.attackAnimTimer = 0;

    const state = gameStore.getState();
    const itemCount = state.getItemCount(itemId);

    if (itemCount < 1) {
      this.soundSystem.play(EMPTY_SOUND);
      return false;
    }

    state.removeFromInventory(itemId, 1);

    const playerCX = player.centerX;
    const playerCY = player.centerY;

    const target = this.getThrowTarget(playerCX, playerCY, meta._throwRange ?? DEFAULT_THROW_RANGE_TILES);
    const enrichedMeta = { ...meta, _sprite: meta._sprite ?? def.sprite, attackStat: meta._handThrowDamage ?? meta.attackStat };

    this.spawnRound(meta._throwType, playerCX, playerCY, target, enrichedMeta);
    return true;
  }

  /**
   * Hands a thrown or launched round to ThrowableSystem by its `ThrowType` — the one dispatch both
   * paths share, so a new throw type is thrown by hand and fired from a launcher alike. An
   * untyped round flies as a grenade.
   */
  private spawnRound(
    throwType: ThrowType | undefined, fromX: number, fromY: number, target: { x: number; y: number },
    meta: Record<string, any>,
  ) {
    const throwables = this.throwableSystem!;
    switch (throwType) {
      case ThrowType.MOLOTOV: throwables.spawnMolotov(fromX, fromY, target.x, target.y, meta); break;
      case ThrowType.IMPACT: throwables.spawnImpact(fromX, fromY, target.x, target.y, meta); break;
      case ThrowType.ROCKET: throwables.spawnRocket(fromX, fromY, target.x, target.y, meta); break;
      case ThrowType.FLARE: throwables.spawnFlare(fromX, fromY, target.x, target.y, meta); break;
      default: throwables.spawnGrenade(fromX, fromY, target.x, target.y, meta); break;
    }
  }

  /**
   * Fires a launcher: consumes one round of its throwable ammo and lobs that item as a
   * projectile. The round's behavior (blast radius, fuse, damage) is entirely the ammo
   * item's metadata — the launcher only overrides the flight, so a launched grenade lands
   * exactly like a thrown one, just further and faster. Cooldown applies even on a dry
   * fire, matching guns. Returns whether a round was fired.
   */
  private performLauncherAttack(def: typeof ITEM_REGISTRY[string]): boolean {
    if (!this.throwableSystem) return false;

    const meta = def.metadata!;
    this.attackCooldownTimer = meta.attackCooldown ?? PLAYER_STATS.attackCooldown;
    this.isAttacking = true;
    this.attackAnimTimer = 0;

    const state = gameStore.getState();
    const ammoType = meta._ammoType!;
    const ammoCount = state.getItemCount(ammoType);

    if (ammoCount < 1) {
      this.soundSystem.play(EMPTY_SOUND);
      return false;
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
      _throwSound: undefined,
      _throwRange: rangeTiles,
      _throwSpeed: meta._throwSpeed ?? ammoMeta._throwSpeed,
    };

    this.spawnRound(ammoMeta._throwType, playerCX, playerCY, target, launchMeta);
    return true;
  }

  /**
   * Nearest attackable enemy within `radius` of the player, or failing that the nearest deer,
   * or null. Hostiles first, so wildlife never steals the aim mid-fight.
   */
  private getClosestTarget(
    playerCX: number,
    playerCY: number,
    radius: number,
    requireLineOfSight: boolean,
    requireAimArc: boolean,
  ): AimCandidate | null {
    return this.getClosestOf(
      this.enemySystem.getEnemies(), (enemy) => !enemy.isUntargetable,
      playerCX, playerCY, radius, requireLineOfSight, requireAimArc,
    ) ?? this.getClosestOf(
      this.deerSystem?.getDeer() ?? [], () => true, playerCX, playerCY, radius, requireLineOfSight, requireAimArc,
    );
  }

  /**
   * Nearest of `targets` that `canTarget` accepts within `radius` of the player, or null.
   *
   * Distances are compared squared (no `sqrt`) and, when `requireLineOfSight` is set,
   * candidates are LOS-tested in nearest-first order so the expensive ray march runs
   * only until one passes — usually once. Scratch arrays are reused, so a frame that
   * resolves a target allocates nothing.
   */
  private getClosestOf<T extends AimCandidate>(
    targets: readonly T[],
    canTarget: (target: T) => boolean,
    playerCX: number,
    playerCY: number,
    radius: number,
    requireLineOfSight: boolean,
    requireAimArc: boolean,
  ): T | null {
    const facing = this.getFacingVector();
    const radiusSq = radius * radius;
    const candidates = this.candidates;
    const distsSq = this.candidateDistSq;
    let count = 0;

    for (const target of targets) {
      if (!canTarget(target)) continue;
      const dx = target.centerX - playerCX;
      const dy = target.centerY - playerCY;
      const distSq = dx * dx + dy * dy;
      if (distSq > radiusSq) continue;
      if (requireAimArc && !this.isInAimArc(dx, dy, distSq, facing)) continue;
      candidates[count] = target;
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

      const target = candidates[bestIdx] as T;
      if (!requireLineOfSight
        || this.collisionWorld.hasLineOfSight(
          playerCX, playerCY, target.centerX, target.centerY, { ignoreLiquid: true },
        )) {
        this.releaseCandidates(count);
        return target;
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
    const placed = globalStore.getState().getPlacedObjectsForMap(state.currentMap);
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
      reticleY: enemy.reticleY,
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
      reticleY: enemy.reticleY,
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

  /** Drops scratch-array references so resolved targets aren't retained until next call. */
  private releaseCandidates(count: number) {
    for (let i = 0; i < count; i++) this.candidates[i] = undefined as unknown as AimCandidate;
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

    if (weaponType === WeaponType.SPRAY) {
      // The stream's reach; it never sets off a shootable container, so it never targets one.
      const aimTiles = meta!._detectionRange ?? DEFAULT_DETECTION_RADIUS / TILE_SIZE;
      return {
        radius: Math.min(aimTiles, meta!._maxRange ?? 0) * TILE_SIZE,
        requireLineOfSight: true,
        canTargetPlacedObjects: false,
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

    this.crosshairTarget = target;
    this.crosshairIndicator.update(target, dt, this.idleSeconds);
    this.updateLockOn(dt);
  }

  /**
   * Takes hold of the crosshair target while `LOCK_ON` is held mid-fight, and keeps it for
   * `LOCK_ON_GRACE_SECONDS` once that stops being true. A target that dies drops at once.
   */
  private updateLockOn(dt: number) {
    if (!this.input.isActive(Action.LOCK_ON)) {
      this.lockOnTarget = null;
      return;
    }
    if (this.canLockOn()) {
      this.lockOnTarget = this.crosshairTarget;
      this.lockOnGrace = LOCK_ON_GRACE_SECONDS;
      return;
    }
    if (!this.lockOnTarget) return;
    this.lockOnGrace -= dt;
    const live = this.lockOnGrace > 0 ? this.trackLockOnTarget(this.lockOnTarget) : null;
    this.lockOnTarget = live;
  }

  /**
   * The lock-on target with its position refreshed, or null once it has died or despawned.
   * The crosshair's copy is a snapshot, so a moving target is looked up again by id; a placed
   * object (no sprite) never moves.
   */
  private trackLockOnTarget(target: CrosshairTarget): CrosshairTarget | null {
    if (!target.sprite) return target;
    const live = this.enemySystem.getEnemies().find((e) => e.id === target.id)
      ?? this.deerSystem?.getDeer().find((d) => d.id === target.id);
    if (!live || live.isDead) return null;
    return { ...target, centerX: live.centerX, centerY: live.centerY };
  }

  /**
   * Whether a `LOCK_ON` press would take hold: a fight is on and the crosshair has a target.
   * Mounted, the crosshair is already dropped, so the gun keeps its manual aim.
   */
  canLockOn(): boolean {
    return this.crosshairTarget !== null && this.enemySystem.isInCombat();
  }

  /** The point the player must face this frame while `LOCK_ON` is held, or null when not locked. */
  getLockOnPoint(): { x: number; y: number } | null {
    return this.lockOnTarget ? { x: this.lockOnTarget.centerX, y: this.lockOnTarget.centerY } : null;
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

  /**
   * Drops the crosshair target and cools every hand weapon — call when enemies are wiped (map
   * transition, resume and new game).
   */
  clearAll() {
    this.crosshairIndicator.clearAll();
    this.crosshairTarget = null;
    this.lockOnTarget = null;
    this.weaponHeat.reset();
    this.heatBar?.hide();
    this.sprayStream = null;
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
    const offset = (simRandom() - 0.5) * (THROW_SPREAD_DEGREES / 180) * Math.PI;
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
      const aimSpread = (simRandom() - 0.5) * AIM_SPREAD_RADIANS * spreadScale;
      const angle = baseAngle + aimSpread;
      return { x: Math.cos(angle), y: Math.sin(angle) };
    }

    const facing = this.playerSystem?.getFacingDirection() ?? Direction.DOWN;
    const baseAngle = angleFromDirection(facing);
    const spread = (simRandom() - 0.5) * (BLIND_FIRE_SPREAD_DEGREES / 180) * Math.PI * spreadScale;
    const angle = baseAngle + spread;
    return { x: Math.cos(angle), y: Math.sin(angle) };
  }

  /**
   * Marches a hitscan ray (`marchRay`), collecting enemies within `impactRadius` of the path and
   * stopping at the first solid tile, the map edge, or `maxRange`.
   *
   * A non-piercing shot stops at the first enemy it touches; a piercing one (shotgun, spray)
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
    damage: number,
    { piercing = false, tracerSkip = 0, tracerSprite, bullet = true, debuff = null, source }: RayOptions = {},
  ): number {
    const state = gameStore.getState();
    const chunk = this.mapSystem.getChunk(state.currentMap);
    if (!chunk) return 0;

    // Water is solid to walking but not to a bullet, so the projectile grid is the right
    // one here — a shot crosses a river and reaches whatever is standing in it.
    const solidGrid = this.mapSystem.getBulletSolidGrid(chunk);
    const gridWidth = chunk.width;

    // Deer ride on the end of the enemy list, so one march stops at whichever is hit first and
    // every index below `enemies.length` still names an enemy.
    const enemies = this.enemySystem.getEnemies();
    const deer = this.deerSystem?.getDeer() ?? [];
    const targets: readonly (Enemy | Deer)[] = deer.length > 0 ? [...enemies, ...deer] : enemies;
    const { dist, blocked, hitIndices } = marchRay({
      startX, startY, dirX, dirY, maxRange, step: RAY_STEP, impactRadius, piercing,
      targets,
      canHit: (target) => !(target instanceof Enemy) || !target.isUntargetable,
      stopAt: (rx, ry) => {
        const col = Math.floor(rx / TILE_SIZE);
        const row = Math.floor(ry / TILE_SIZE);
        if (col < 0 || col >= gridWidth || row < 0 || row >= chunk.height) return RayStop.END;
        const cell = solidGrid[row * gridWidth + col];
        if (cell === 1 || (cell > 1 && !bulletPassesFacing(cell, dirX, dirY))) return RayStop.BLOCKED;

        // A shootable container (propane tank) stops the bullet and cooks off. The blast is
        // queued rather than immediate, so it can't disturb the enemy indices collected below.
        // Checked before the plain collider test below, or the tank's own collider would stop
        // the bullet without setting it off.
        if (bullet && this.throwableSystem?.tryShootDetonate(rx, ry)) return RayStop.END;

        // Dynamic obstacles — crates, chests, barrels, placed objects — stop a bullet the
        // same way a wall does; the shared impact dust spawns at the stop point below.
        if (this.isDynamicColliderAt(rx, ry)) return RayStop.BLOCKED;
        return RayStop.NONE;
      },
    });

    const endX = startX + dirX * dist;
    const endY = startY + dirY * dist;
    if (debugRuntime.overlayEnabled) this.drawDebugRay(startX, startY, endX, endY);
    if (bullet) {
      if (dist > tracerSkip) {
        this.spawnTracer(startX + dirX * tracerSkip, startY + dirY * tracerSkip, dirX, dirY, dist - tracerSkip, tracerSprite);
      }
      this.dustSystem?.spawn(endX, endY);
      if (blocked) {
        this.particleSystem?.emit(VfxEffect.COMBAT_BULLET_IMPACT, endX, endY);
        this.soundSystem.playAt(BULLET_IMPACT_SOUND, endX, endY, GUNSHOT_PITCH_VARIATION);
      }
    }

    // Highest first, so the deer (and their splices) go before any enemy index is used.
    for (const i of hitIndices) {
      if (bullet) this.particleSystem?.emit(VfxEffect.COMBAT_BULLET_IMPACT, targets[i].centerX, targets[i].centerY);
      if (i >= enemies.length) {
        this.deerSystem!.damageDeer(targets[i] as Deer, damage);
        continue;
      }
      const enemy = enemies[i];
      // Gunfire can land from well beyond the enemy's awareness radius, so it alerts. So does a
      // spray: a sleeping zombie set alight should come for whoever lit it.
      this.enemySystem.damageEnemy(i, damage, { alert: true, source });
      // After the hit, on survivors only — as the blasts do. A held spray re-applies it every
      // tick, which refreshes the affliction rather than stacking it.
      if (debuff && !enemy.isDead) applyDebuff(enemy, debuff);
    }
    return dist;
  }

  /**
   * Whether a world point is inside any dynamic collider (crate, barrel, placed object) that a
   * bullet doesn't penetrate.
   */
  private isDynamicColliderAt(x: number, y: number): boolean {
    for (const c of this.collisionWorld.dynamicColliders) {
      if (this.interactableSystem?.isBulletPenetrable(c) || this.placingSystem?.isBulletPenetrable(c)) continue;
      if (x >= c.x && x < c.x + c.width && y >= c.y && y < c.y + c.height) return true;
    }
    return false;
  }

  private spawnTracer(startX: number, startY: number, dirX: number, dirY: number, maxDist: number, frame?: string) {
    const speed = TRACER_SPEED * (1 + (cosmeticRandom() * 2 - 1) * TRACER_SPEED_JITTER);
    const texture = frame ? spriteAtlas.getTexture(frame) : null;
    let sprite: Sprite | null = null;
    if (texture) {
      // Anchored at its front edge, so the head of the art is the head of the round.
      sprite = new Sprite(texture);
      sprite.anchor.set(1, 0.5);
      sprite.rotation = Math.atan2(dirY, dirX);
      sprite.position.set(startX, startY);
      this.worldContainer.addChild(sprite);
    }
    this.activeTracers.push({ x: startX, y: startY, dirX, dirY, maxDist, travelDist: 0, speed, sprite });
  }

  private updateTracers(dt: number) {
    for (const t of this.activeTracers) {
      t.travelDist = Math.min(t.travelDist + t.speed * dt, t.maxDist);
    }
    this.activeTracers = this.activeTracers.filter((t) => {
      if (t.travelDist < t.maxDist) return true;
      t.sprite?.destroy();
      return false;
    });

    this.tracerGraphics.clear();
    for (const t of this.activeTracers) {
      const headX = t.x + t.dirX * t.travelDist;
      const headY = t.y + t.dirY * t.travelDist;
      if (t.sprite) {
        t.sprite.position.set(headX, headY);
        continue;
      }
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
