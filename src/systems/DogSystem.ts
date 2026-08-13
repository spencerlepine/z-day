/**
 * DogSystem — spawning, AI state machine, pathfinding, and combat for dogs.
 *
 * Modelled on EnemySystem, but inverted in two ways that shape the whole file:
 *  - The dog is a *hunter of enemies*, not of the player, so one dog faces many
 *    candidate targets. It commits to the first enemy it detects and holds that target
 *    until the enemy dies or leaves detection range, rather than re-picking per frame.
 *  - The dog cannot be damaged, so there is no health, health bar, hit flash, or death.
 *
 * AI State Machine: wander ↔ chase → attack → chase, with flee reachable from wander
 * and chase. The between-legs standing pause is folded into WANDER (see DogState).
 *
 * Wild dogs are ephemeral — re-rolled on every chunk change and never saved. A dog tamed
 * with a bone is persisted (see `DogSave` in gameStore) and respawned beside the player on
 * load and on every room change, where it follows its owner instead of roaming freely.
 *
 * Movement, flee-route search, collision, spawn-tile selection, and facing/mirroring are
 * shared with EnemySystem via AiShared — not reimplemented here.
 *
 * Behaviour tuning lives in DOG_AI_CONFIG; per-type stats in each DogTypeDef — both in
 * DogTypes.ts. There are no tuning numbers in this file.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../components/Camera';
import { Action, Input } from '../components/Input';
import { findPath } from '../components/Pathfinding';
import { AABB, Physics } from '../components/Physics';
import { ALERT_ICON_COOLDOWN, ALERT_ICON_VISIBLE_DURATION, debugRuntime, TILE_SIZE } from '../constants';
import { Dog, DogState } from '../entities/Dog';
import {
  DOG_AI_CONFIG,
  DOG_SPAWN_WEIGHTS,
  DOG_TYPES,
  DogType,
  MAX_TAMED_DOGS,
  TAME_NEEDS_BONE_WARNING,
  WILD_DOG_SPAWN_CHANCE,
  WILD_DOG_SPAWN_COUNT,
} from '../entities/DogTypes';
import { Direction, Enemy, EnemyState } from '../entities/Enemy';
import { ItemId } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { showWarningPopup } from '../ui/HudSlotBar';
import {
  applyDirectionalMirror,
  buildIsSolid,
  facingFromVelocity,
  getOpenTiles,
  moveWithCollision,
  pickFleeRoute,
  shuffled,
} from './AiShared';
import { drawAlertIcon, positionAlertIcon } from './AlertIcon';
import { AnimationSystem, FRAME_DURATION } from './AnimationSystem';
import { BLOOD_CHANCE, BloodSystem } from './BloodSystem';
import { DamageNumberSystem } from './DamageNumberSystem';
import { DogTargetMarker } from './DogTargetMarker';
import { EnemySystem } from './EnemySystem';
import { INTERACT_RADIUS } from './InteractableSystem';
import { ItemSystem } from './ItemSystem';
import { MapChunk, MapSystem } from './MapSystem';
// Type-only, to stay clear of an import cycle through the systems that own the player.
import type { PlayerSystem } from './PlayerSystem';
import { SoundSystem } from './SoundSystem';

/** AnimationSystem set-name prefix for the dog's animation sets. */
const DOG_ANIM_PREFIX = 'dog_';

/** Base animation names, matching the JSON atlas frame keys (`<anim>_<dir>_N`). */
enum DogAnim {
  IDLE = 'idle',
  RUN = 'run',
  ATTACK = 'attack',
}

/** Debug overlay colours — cyan for perception, orange for strike reach. */
const DEBUG_DETECTION_COLOR = 0x44ddff;
const DEBUG_REACH_COLOR = 0xff9900;
const DEBUG_HITBOX_COLOR = 0x44ddff;

/**
 * Prefix for persisted `DogSave.id`s, keeping them in a separate namespace from the
 * per-session `dog_N` runtime ids.
 */
const TAMED_DOG_ID_PREFIX = 'tamed_dog_';

/** Pixels between the dog's hitbox top and the "!" alert icon (no health bar to clear). */
const ALERT_ICON_GAP = 2;

/**
 * Top-left corner that centres a hitbox of the given size inside a tile.
 *
 * Enemies spawn at the raw tile origin, which leaves their hitbox flush against the
 * tile's top-left edge — fine at their size, but it puts a smaller box a pixel from the
 * neighbouring tile's collider. Centring buys clearance on all four sides.
 */
function tileCenteredSpawnPosition(col: number, row: number, hitboxW: number, hitboxH: number) {
  return {
    x: col * TILE_SIZE + (TILE_SIZE - hitboxW) / 2,
    y: row * TILE_SIZE + (TILE_SIZE - hitboxH) / 2,
  };
}

export class DogSystem {
  private dogs: Dog[] = [];
  private animationSystem: AnimationSystem;
  private mapSystem: MapSystem;
  private camera: Camera;
  private soundSystem: SoundSystem;
  private worldContainer: Container;
  private enemySystem: EnemySystem;
  private input: Input;
  private itemSystem: ItemSystem | null = null;
  private bloodSystem: BloodSystem | null = null;
  private damageNumbers: DamageNumberSystem | null = null;
  private playerSystem: PlayerSystem | null = null;
  private targetMarker: DogTargetMarker;
  private nextId = 0;
  private assetsLoaded = false;

  private currentChunkRef: MapChunk | null = null;
  /** Reused scratch buffer for the per-dog tile-collider broadphase query. */
  private tileColliderBuf: AABB[] = [];

  constructor(
    animationSystem: AnimationSystem,
    mapSystem: MapSystem,
    camera: Camera,
    soundSystem: SoundSystem,
    worldContainer: Container,
    enemySystem: EnemySystem,
    input: Input,
  ) {
    this.animationSystem = animationSystem;
    this.mapSystem = mapSystem;
    this.camera = camera;
    this.soundSystem = soundSystem;
    this.worldContainer = worldContainer;
    this.enemySystem = enemySystem;
    this.input = input;
    this.targetMarker = new DogTargetMarker(worldContainer);
  }

  setBloodSystem(bloodSystem: BloodSystem) {
    this.bloodSystem = bloodSystem;
  }

  setDamageNumberSystem(dns: DamageNumberSystem) {
    this.damageNumbers = dns;
  }

  /** Needed so a dog's kill drops loot exactly as a player kill does. */
  setItemSystem(itemSystem: ItemSystem) {
    this.itemSystem = itemSystem;
  }

  /** Injected only to play the interact pose when the player hands over a bone. */
  setPlayerSystem(playerSystem: PlayerSystem) {
    this.playerSystem = playerSystem;
  }

  async init() {
    await this.animationSystem.load(`${DOG_ANIM_PREFIX}${DogAnim.IDLE}`, '/sprites/entities/dog/idle.json');
    await this.animationSystem.load(`${DOG_ANIM_PREFIX}${DogAnim.RUN}`, '/sprites/entities/dog/run.json');
    await this.animationSystem.load(`${DOG_ANIM_PREFIX}${DogAnim.ATTACK}`, '/sprites/entities/dog/attack.json');
    this.assetsLoaded = true;
  }

  /**
   * Clears any existing dogs, restores the player's tamed dog(s) beside them, and rolls
   * this chunk's wild-dog population.
   *
   * This is the one choke point for populating a chunk with dogs — index.ts already calls
   * it on load and on every room/door transition, so restoring tamed dogs here means a
   * future transition path can't add a way to lose your dog. Wild dogs stay ephemeral
   * (re-rolled every chunk); tamed dogs come from the save.
   */
  spawnForChunk(chunk: MapChunk) {
    this.clearAll();
    if (!this.assetsLoaded) return;

    this.currentChunkRef = chunk;

    this.spawnTamedDogs(chunk);

    if (Math.random() > WILD_DOG_SPAWN_CHANCE) return;
    this.spawnBatch(chunk, WILD_DOG_SPAWN_COUNT);
  }

  /**
   * Re-materialises every persisted tamed dog next to the player, already tamed so it
   * starts following immediately. Iterates the save array rather than assuming one entry —
   * raising MAX_TAMED_DOGS needs no change here.
   */
  private spawnTamedDogs(chunk: MapChunk) {
    for (const saved of gameStore.getState().getTamedDogs()) {
      // Only one type exists, so the breed isn't persisted — a restored dog rolls a type
      // the same way a wild one does. Persisting `DogSave.type` is the extension point if
      // breeds ever differ visually.
      const typeName = this.pickRandomType();
      const placement = this.findPlacementNearPlayer(chunk, typeName);
      if (!placement) {
        // Nowhere clear within range (a tight doorway, say). Skipping this chunk is safe:
        // the save still holds the dog, so the next transition tries again.
        debugRuntime.log(`[DEBUG] tamed dog ${saved.id}: no clear spawn near player, skipped`);
        continue;
      }
      const dog = this.spawnSingleDog(typeName, placement.x, placement.y);
      dog.tamed = true;
      dog.saveId = saved.id;
      dog.attackStat = saved.attackStat;
    }
  }

  /**
   * Random collider-free spot `tamedSpawnDistanceRange` tiles from the player, or null if
   * none of `tamedSpawnAttempts` tries lands clear. Random angle per attempt rather than a
   * fixed ring so a dog restored repeatedly in the same doorway doesn't always appear in
   * the same corner.
   */
  private findPlacementNearPlayer(chunk: MapChunk, typeName: DogType): { x: number; y: number } | null {
    const stats = DOG_TYPES[typeName].stats;
    const player = gameStore.getState().playerPosition;
    const playerCX = player.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = player.y + PLAYER_STATS.hitboxH / 2;
    const [minTiles, maxTiles] = DOG_AI_CONFIG.tamedSpawnDistanceRange;

    for (let attempt = 0; attempt < DOG_AI_CONFIG.tamedSpawnAttempts; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = (minTiles + Math.random() * (maxTiles - minTiles)) * TILE_SIZE;
      const x = playerCX + Math.cos(angle) * dist - stats.hitboxW / 2;
      const y = playerCY + Math.sin(angle) * dist - stats.hitboxH / 2;
      // Off-map positions have no colliders and would read as "clear", so bounds are
      // checked explicitly rather than relying on the collider test.
      if (x < 0 || y < 0) continue;
      if (x + stats.hitboxW > chunk.width * TILE_SIZE) continue;
      if (y + stats.hitboxH > chunk.height * TILE_SIZE) continue;
      if (this.isSpawnBoxClear(chunk, typeName, x, y)) return { x, y };
    }
    return null;
  }

  /** Same open-tile pool + safety-radius approach EnemySystem uses for its waves. */
  private spawnBatch(chunk: MapChunk, count: number) {
    if (count <= 0) return;

    const openTiles = getOpenTiles(this.mapSystem, chunk);
    if (openTiles.length === 0) return;

    const playerPos = gameStore.getState().playerPosition;
    const playerTileX = Math.floor(playerPos.x / TILE_SIZE);
    const playerTileY = Math.floor(playerPos.y / TILE_SIZE);

    const safeTiles = openTiles.filter((tile) => {
      const radius = DOG_AI_CONFIG.spawnSafetyRadius;
      return Math.abs(tile.col - playerTileX) > radius || Math.abs(tile.row - playerTileY) > radius;
    });

    // On a map with nowhere safe to spawn, fall back to any open tile rather than
    // silently skipping the roll.
    const spawnPool = safeTiles.length > 0 ? safeTiles : openTiles;
    const pool = shuffled(spawnPool);

    // Walk the shuffled pool until `count` tiles actually clear a collider test, rather
    // than taking the first `count` blindly — an open tile can still sit next to a
    // sub-tile collider that clips the hitbox.
    let spawned = 0;
    for (const tile of pool) {
      if (spawned >= count) break;
      // Type is rolled before the clearance test so the test measures the hitbox of the
      // dog that will actually be placed.
      const typeName = this.pickRandomType();
      const stats = DOG_TYPES[typeName].stats;
      const pos = tileCenteredSpawnPosition(tile.col, tile.row, stats.hitboxW, stats.hitboxH);
      if (!this.isSpawnBoxClear(chunk, typeName, pos.x, pos.y)) continue;
      this.spawnSingleDog(typeName, pos.x, pos.y);
      spawned++;
    }
  }

  /**
   * True if the dog's hitbox, placed at this pixel position, touches no solid geometry.
   *
   * `getOpenTiles` only tests whole-tile solidity, which isn't enough: tilesets can
   * declare sub-tile colliders, so a neighbouring "solid" tile's box may reach a pixel
   * or two into an open one. Landing even 1px inside a collider wedges the dog, since
   * Physics resolves against the overlap rather than pushing free of it.
   */
  private isSpawnBoxClear(chunk: MapChunk, typeName: DogType, x: number, y: number): boolean {
    const stats = DOG_TYPES[typeName].stats;
    const box: AABB = { x, y, width: stats.hitboxW, height: stats.hitboxH };
    const nearby = this.mapSystem.getCollidersInRect(
      chunk, x - TILE_SIZE, y - TILE_SIZE,
      stats.hitboxW + TILE_SIZE * 2, stats.hitboxH + TILE_SIZE * 2,
      this.tileColliderBuf,
    );
    return !nearby.some((c) => Physics.intersects(box, c));
  }

  private spawnSingleDog(typeName: DogType, x: number, y: number): Dog {
    const typeDef = DOG_TYPES[typeName];
    const id = `dog_${this.nextId++}`;
    const dog = new Dog(id, typeName, typeDef, x, y);

    const idleSet = this.animationSystem.getSet(`${DOG_ANIM_PREFIX}${DogAnim.IDLE}`);
    dog.sprite = new Sprite(idleSet?.textures[`${DogAnim.IDLE}_${Direction.DOWN}_0`]);
    dog.sprite.x = dog.x - dog.hitboxOffsetX;
    dog.sprite.y = dog.y - dog.hitboxOffsetY;
    this.worldContainer.addChild(dog.sprite);

    dog.debugRadius = new Graphics();
    dog.debugRadius.circle(dog.hitboxW / 2, dog.hitboxH / 2, typeDef.stats.enemyDetectionRadius * TILE_SIZE);
    dog.debugRadius.stroke({ color: DEBUG_DETECTION_COLOR, width: 0.5, alpha: 0.3 });
    dog.debugRadius.circle(dog.hitboxW / 2, dog.hitboxH / 2, typeDef.stats.attackReachRadius * TILE_SIZE);
    dog.debugRadius.stroke({ color: DEBUG_REACH_COLOR, width: 0.5, alpha: 0.5 });
    dog.debugRadius.x = dog.x;
    dog.debugRadius.y = dog.y;
    this.worldContainer.addChild(dog.debugRadius);
    debugRuntime.register(dog.debugRadius);

    dog.debugBox = new Graphics();
    dog.debugBox.rect(0, 0, dog.hitboxW, dog.hitboxH);
    dog.debugBox.stroke({ color: DEBUG_HITBOX_COLOR, width: 0.5 });
    dog.debugBox.x = dog.x;
    dog.debugBox.y = dog.y;
    this.worldContainer.addChild(dog.debugBox);
    debugRuntime.register(dog.debugBox);

    dog.alertIcon = new Graphics();
    dog.alertIcon.visible = false;
    drawAlertIcon(dog.alertIcon);
    this.worldContainer.addChild(dog.alertIcon);

    this.pickWanderTarget(dog);
    this.dogs.push(dog);
    return dog;
  }

  clearAll() {
    for (const dog of this.dogs) {
      this.worldContainer.removeChild(dog.sprite);
      if (dog.debugBox) { this.worldContainer.removeChild(dog.debugBox); debugRuntime.deregister(dog.debugBox); }
      if (dog.debugRadius) { this.worldContainer.removeChild(dog.debugRadius); debugRuntime.deregister(dog.debugRadius); }
      this.worldContainer.removeChild(dog.alertIcon);
      // Dog ids are unique per spawn and never reused — release the animation state
      // or AnimationSystem.states grows with every chunk transition.
      this.animationSystem.reset(dog.id);
    }
    this.dogs = [];
    this.currentChunkRef = null;
    this.targetMarker.clearAll();
  }

  /**
   * The single authority on the tamed-dog cap. Every call site — the key hint, the
   * interact handler, and load-time spawning — asks this rather than counting
   * dogs itself, so raising MAX_TAMED_DOGS is a one-line change with no stragglers.
   *
   * Counts the *persisted* set rather than live dogs: that's what survives a reload, so
   * it's the only count that can't disagree with the save. `store.tameDog` re-checks the
   * same cap, so the two halves can't drift.
   */
  canTameAnotherDog(): boolean {
    return gameStore.getState().getTamedDogs().length < MAX_TAMED_DOGS;
  }

  /**
   * The closest untamed dog within interact reach, or null. Shared by the hint resolver
   * and the interact handler so the thing being offered is always the thing that gets
   * tamed. Returns null when the cap is reached — at that point there is no tameable dog,
   * so the hint disappears and the keypress falls through to nothing.
   */
  getTameableDogInRange(): Dog | null {
    if (!this.canTameAnotherDog()) return null;

    const player = gameStore.getState().playerPosition;
    const playerCX = player.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = player.y + PLAYER_STATS.hitboxH / 2;

    let closest: Dog | null = null;
    let closestDist = Infinity;
    for (const dog of this.dogs) {
      if (dog.tamed) continue;
      const dist = this.distTo(dog, playerCX, playerCY);
      if (dist > INTERACT_RADIUS || dist >= closestDist) continue;
      closest = dog;
      closestDist = dist;
    }
    return closest;
  }

  /**
   * True when the player holds a bone in the *active* slot — the state that lets a use
   * press actually tame. A bone elsewhere in the inventory routes through the auto-equip
   * hint instead.
   */
  private hasBoneEquipped(): boolean {
    const state = gameStore.getState();
    return state.equippedSlots[state.activeSlotIndex] === ItemId.BONE
      && state.inventory.some((s) => s.itemId === ItemId.BONE);
  }

  /**
   * Bone the player owns but hasn't got in the active slot while standing next to a
   * tameable dog — the HUD turns this into the standard auto-equip hint, so the label and
   * the key that actions it come from the same Action.
   */
  getTameAutoEquipRequirement(): string | null {
    if (!this.getTameableDogInRange()) return null;
    if (this.hasBoneEquipped()) return null;
    return gameStore.getState().hasItem(ItemId.BONE) ? ItemId.BONE : null;
  }

  /**
   * Handles a use press aimed at a nearby untamed dog. Tames when all four conditions
   * hold: a tameable dog is in interact range (which already encodes the cap), the use
   * action was just pressed, a bone is in the active slot, and that bone is really in the
   * inventory. Without a bone the press only warns. Returns true if it consumed the press.
   */
  tryTameNearbyDog(): boolean {
    const dog = this.getTameableDogInRange();
    if (!dog) return false;
    if (!this.input.justPressed(Action.CONSUME)) return false;

    if (!this.hasBoneEquipped()) {
      showWarningPopup(TAME_NEEDS_BONE_WARNING);
      return true;
    }

    // Persisted ids carry their own prefix and tame timestamp. Runtime ids (`dog_N`) come
    // from a counter that restarts each session, so a reloaded save entry and a freshly
    // spawned wild dog could otherwise end up sharing one — this keeps the two namespaces
    // from ever colliding.
    const tameDate = Date.now();
    const saveId = `${TAMED_DOG_ID_PREFIX}${tameDate}`;

    // Record it in the save before consuming the bone, so a rejected tame (cap raced by
    // something else) can't cost the player the item.
    const recorded = gameStore.getState().tameDog({
      id: saveId,
      attackStat: dog.typeDef.stats.attackStat,
      tameDate,
    });
    if (!recorded) return true;

    if (!gameStore.getState().consumeItem(ItemId.BONE)) {
      gameStore.getState().removeDog(saveId);
      return true;
    }

    dog.tamed = true;
    dog.saveId = saveId;
    this.playerSystem?.playInteractAnimation();
    this.soundSystem.playAt(dog.typeDef.sounds.barkSound, dog.centerX, dog.centerY);
    debugRuntime.log(`[DEBUG] dog tamed: ${dog.id} (save:${saveId})`);
    return true;
  }

  /**
   * Advances every on-screen dog's AI, movement, and animation. `extraColliders` carries
   * the dynamic obstacles (interactables, placed objects) dogs path around and collide
   * with, in addition to solid tiles — the same list EnemySystem receives.
   */
  update(dt: number, extraColliders?: AABB[]) {
    const colliders = extraColliders && extraColliders.length > 0 ? extraColliders : [];

    for (const dog of this.dogs) {
      if (!this.isNearCamera(dog)) continue;

      if (dog.attackCooldownTimer > 0) dog.attackCooldownTimer -= dt;

      switch (dog.state) {
        case DogState.WANDER:
          this.updateWander(dog, dt, colliders);
          break;
        case DogState.CHASE:
          this.updateChase(dog, dt, colliders);
          break;
        case DogState.ATTACK:
          this.updateAttack(dog, dt);
          break;
        case DogState.FLEE:
          this.updateFlee(dog, dt, colliders);
          break;
      }

      dog.sprite.x = dog.x - dog.hitboxOffsetX;
      dog.sprite.y = dog.y - dog.hitboxOffsetY;
      if (dog.debugBox) {
        dog.debugBox.x = dog.x;
        dog.debugBox.y = dog.y;
      }
      if (dog.debugRadius) {
        dog.debugRadius.x = dog.x;
        dog.debugRadius.y = dog.y;
      }

      if (dog.alertIconCooldown > 0) dog.alertIconCooldown -= dt;
      if (dog.alertIconTimer > 0) {
        dog.alertIconTimer -= dt;
        // No health bar to clear, so it sits a flat gap above the hitbox.
        positionAlertIcon(dog.alertIcon, dog.x, dog.y, dog.hitboxW, ALERT_ICON_GAP);
        dog.alertIcon.visible = true;
      } else {
        dog.alertIcon.visible = false;
      }

      dog.barkTimer -= dt;
      if (dog.barkTimer <= 0) {
        this.soundSystem.playAt(dog.typeDef.sounds.barkSound, dog.centerX, dog.centerY);
        const [min, max] = dog.typeDef.sounds.barkIntervalRange;
        dog.barkTimer = min + Math.random() * (max - min);
      }
    }

    // One marker for the whole system: with a single dog today there is only ever one
    // committed target. Raising the dog count means one marker per dog.
    this.targetMarker.update(this.dogs.length > 0 ? this.getTarget(this.dogs[0]) : null, dt);
  }

  /**
   * Wanders to a random nearby tile with a standing pause between legs, watching for a
   * zombie to hunt or run from the whole time.
   *
   * A tamed dog that has strayed past `maxPreferredTileDistanceFromPlayer`
   * abandons both free wandering *and* enemy detection to close the gap — returning to
   * the player takes precedence over hunting. Detection re-enables once it's back inside.
   */
  private updateWander(dog: Dog, dt: number, colliders: AABB[]) {
    if (this.shouldFollowPlayer(dog) && this.returnToPlayer(dog, dt, colliders)) return;

    if (this.tryEngageNearbyEnemy(dog, colliders)) return;

    if (dog.wanderPauseTimer > 0) {
      dog.wanderPauseTimer -= dt;
      this.playDirectionalAnimation(dog, DogAnim.IDLE, dt);
      return;
    }

    const dx = dog.wanderTargetX - dog.x;
    const dy = dog.wanderTargetY - dog.y;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < DOG_AI_CONFIG.wanderArrivalTolerance) {
      this.pickWanderTarget(dog);
      this.rollWanderPause(dog);
      return;
    }

    const speed = dog.typeDef.stats.speed * TILE_SIZE * DOG_AI_CONFIG.wanderSpeedFactor;
    this.step(dog, dx / dist, dy / dist, speed, dt, colliders);
  }

  /**
   * A tamed dog follows its owner; an untamed wild dog just wanders. The `tamed` flag is
   * set by taming with a bone, and restored from the save on load.
   */
  private shouldFollowPlayer(dog: Dog): boolean {
    return dog.tamed;
  }

  /**
   * While the dog is farther than `maxPreferredTileDistanceFromPlayer` from the player,
   * A*-paths back toward them at chase speed. Returns true while it's actively closing
   * the gap (so the caller skips wandering and detection this frame); false once it's
   * back inside the preferred distance and free to resume normal behaviour.
   */
  private returnToPlayer(dog: Dog, dt: number, colliders: AABB[]): boolean {
    const player = gameStore.getState().playerPosition;
    const playerCX = player.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = player.y + PLAYER_STATS.hitboxH / 2;

    const preferred = dog.typeDef.stats.maxPreferredTileDistanceFromPlayer * TILE_SIZE;
    if (this.distTo(dog, playerCX, playerCY) <= preferred) return false;

    dog.pathTimer += dt;
    if ((dog.path === null || dog.pathTimer >= DOG_AI_CONFIG.pathRecalcInterval) && this.currentChunkRef) {
      dog.pathTimer = 0;
      const chunk = this.currentChunkRef;
      dog.path = findPath(
        Math.floor(dog.centerX / TILE_SIZE), Math.floor(dog.centerY / TILE_SIZE),
        Math.floor(playerCX / TILE_SIZE), Math.floor(playerCY / TILE_SIZE),
        chunk.width, chunk.height,
        buildIsSolid(this.mapSystem, chunk, colliders),
      );
    }

    let targetX = playerCX;
    let targetY = playerCY;
    if (dog.path && dog.path.length > 0) {
      const waypoint = dog.path[0];
      targetX = waypoint.col * TILE_SIZE + TILE_SIZE / 2;
      targetY = waypoint.row * TILE_SIZE + TILE_SIZE / 2;
      if (Math.abs(targetX - dog.centerX) < DOG_AI_CONFIG.waypointArrivalTolerance
          && Math.abs(targetY - dog.centerY) < DOG_AI_CONFIG.waypointArrivalTolerance) {
        dog.path.shift();
      }
    }

    const dx = targetX - dog.centerX;
    const dy = targetY - dog.centerY;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    this.step(dog, dx / len, dy / len, dog.typeDef.stats.speed * TILE_SIZE, dt, colliders);
    return true;
  }

  /**
   * Closes on the committed target via A*, then hands off to ATTACK once inside the
   * bite reach. Drops the target and returns to wandering if it dies, escapes detection,
   * or proves unreachable for too long.
   */
  private updateChase(dog: Dog, dt: number, colliders: AABB[]) {
    const target = this.getTarget(dog);
    if (!target) {
      this.releaseTarget(dog);
      return;
    }

    const stats = dog.typeDef.stats;
    const dist = this.distTo(dog, target.centerX, target.centerY);

    if (dist > stats.enemyDetectionRadius * TILE_SIZE) {
      this.releaseTarget(dog);
      return;
    }

    if (dist <= stats.attackReachRadius * TILE_SIZE && dog.attackCooldownTimer <= 0) {
      dog.chaseWithoutBiteTimer = 0;
      this.transition(dog, DogState.ATTACK);
      return;
    }

    dog.chaseWithoutBiteTimer += dt;
    // "Bored": chasing a long time without a bite *and* pathfinding explicitly failed
    // (null = no route at all) means the target is walled off — give up rather than
    // grind. Same rule EnemySystem applies to a player it can't reach.
    if (dog.chaseWithoutBiteTimer >= DOG_AI_CONFIG.boredTimeout && dog.path === null) {
      this.releaseTarget(dog);
      return;
    }

    dog.pathTimer += dt;
    if ((dog.path === null || dog.pathTimer >= DOG_AI_CONFIG.pathRecalcInterval) && this.currentChunkRef) {
      dog.pathTimer = 0;
      const chunk = this.currentChunkRef;
      dog.path = findPath(
        Math.floor(dog.centerX / TILE_SIZE), Math.floor(dog.centerY / TILE_SIZE),
        Math.floor(target.centerX / TILE_SIZE), Math.floor(target.centerY / TILE_SIZE),
        chunk.width, chunk.height,
        buildIsSolid(this.mapSystem, chunk, colliders),
      );
    }

    let targetX = target.centerX;
    let targetY = target.centerY;

    if (dog.path && dog.path.length > 0) {
      const waypoint = dog.path[0];
      targetX = waypoint.col * TILE_SIZE + TILE_SIZE / 2;
      targetY = waypoint.row * TILE_SIZE + TILE_SIZE / 2;
      if (Math.abs(targetX - dog.centerX) < DOG_AI_CONFIG.waypointArrivalTolerance
          && Math.abs(targetY - dog.centerY) < DOG_AI_CONFIG.waypointArrivalTolerance) {
        dog.path.shift();
      }
    }

    const dx = targetX - dog.centerX;
    const dy = targetY - dog.centerY;
    const len = Math.sqrt(dx * dx + dy * dy);
    // Stop short of the target's exact centre so the two sprites don't merge. Only
    // applies on the final approach — waypoints en route are passed through.
    const standoff = dog.path && dog.path.length > 0 ? 0 : stats.biteStandoffPx;
    if (len <= standoff) {
      this.playDirectionalAnimation(dog, DogAnim.IDLE, dt);
      return;
    }

    this.step(dog, dx / len, dy / len, stats.speed * TILE_SIZE, dt, colliders);
  }

  /**
   * Bites: plays the attack animation and, a moment into it, deals damage with the same
   * feedback a player hit produces — white flash via takeDamage, damage number, and
   * loot on the kill.
   */
  private updateAttack(dog: Dog, dt: number) {
    dog.stateTimer += dt;
    this.playDirectionalAnimation(dog, DogAnim.ATTACK, dt);

    if (dog.stateTimer < DOG_AI_CONFIG.biteWindup) return;

    if (dog.attackCooldownTimer <= 0) {
      const enemies = this.enemySystem.getEnemies();
      const index = enemies.findIndex((e) => e.id === dog.targetEnemyId);
      if (index >= 0) {
        this.bite(dog, enemies[index], index);
      }
      dog.attackCooldownTimer = dog.typeDef.stats.attackCooldown;
    }
    this.transition(dog, DogState.CHASE);
  }

  /** Applies one bite's damage, feedback, and (on a kill) loot drop. */
  private bite(dog: Dog, enemy: Enemy, index: number) {
    const stats = dog.typeDef.stats;
    // Per-instance attackStat, not the type's — a restored tamed dog carries its own.
    let damage = dog.attackStat;
    let isCrit = false;
    if (Math.random() < stats.critChance) {
      isCrit = true;
      damage = Math.round(dog.attackStat * stats.critMultiplier);
    }

    this.soundSystem.playAt(dog.typeDef.sounds.biteSound, dog.centerX, dog.centerY);
    const dead = enemy.takeDamage(damage);
    this.damageNumbers?.spawnOnEnemy(enemy.centerX, enemy.centerY, damage, isCrit);
    this.soundSystem.playAtOnce(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY, enemy.id);
    if (this.bloodSystem && Math.random() < BLOOD_CHANCE) {
      this.bloodSystem.spawnOnEnemy(enemy.centerX, enemy.centerY);
    }
    debugRuntime.log(`[DEBUG] dog bite: ${damage}${isCrit ? ' CRIT' : ''} → ${enemy.typeName} (id:${enemy.id})`);

    if (dead) {
      const killed = this.enemySystem.killEnemy(index);
      this.itemSystem?.dropEnemyLoot(killed);
      this.releaseTarget(dog);
    }
  }

  /**
   * Runs away: A*-paths to an escape tile several tiles from the threat and follows the
   * route waypoint by waypoint, re-targeting on arrival or when it stops making
   * progress. Uses the same route search and jitter model as a fleeing enemy.
   */
  private updateFlee(dog: Dog, dt: number, colliders: AABB[]) {
    dog.stateTimer += dt;

    if (dog.stateTimer >= DOG_AI_CONFIG.fleeTotalDuration) {
      this.releaseTarget(dog);
      return;
    }

    // Boxed in with no reachable escape tile — stand still rather than grind a wall, and
    // only re-attempt the search on the path interval instead of every frame.
    if (!dog.path || dog.path.length === 0) {
      dog.pathTimer += dt;
      if (dog.pathTimer >= DOG_AI_CONFIG.pathRecalcInterval) {
        dog.pathTimer = 0;
        this.pickFleeTarget(dog, colliders);
      }
      if (!dog.path || dog.path.length === 0) {
        this.playDirectionalAnimation(dog, DogAnim.IDLE, dt);
        return;
      }
    }

    const waypoint = dog.path[0];
    const targetX = waypoint.col * TILE_SIZE + TILE_SIZE / 2;
    const targetY = waypoint.row * TILE_SIZE + TILE_SIZE / 2;
    const dx = targetX - dog.centerX;
    const dy = targetY - dog.centerY;
    if (Math.abs(dx) < DOG_AI_CONFIG.waypointArrivalTolerance && Math.abs(dy) < DOG_AI_CONFIG.waypointArrivalTolerance) {
      dog.path.shift();
      if (dog.path.length === 0) this.pickFleeTarget(dog, colliders);
      return;
    }

    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    let nx = dx / len;
    let ny = dy / len;

    dog.fleeJitterTimer += dt;
    if (dog.fleeJitterTimer >= DOG_AI_CONFIG.fleeJitterInterval) {
      dog.fleeJitterTimer = 0;
      dog.fleeJitterAngle = (Math.random() - 0.5) * 2 * DOG_AI_CONFIG.fleeJitterMaxAngle;
    }
    const cos = Math.cos(dog.fleeJitterAngle);
    const sin = Math.sin(dog.fleeJitterAngle);
    const jnx = nx * cos - ny * sin;
    const jny = nx * sin + ny * cos;
    nx = jnx;
    ny = jny;

    const speed = dog.typeDef.stats.speed * TILE_SIZE * DOG_AI_CONFIG.fleeSpeedFactor;
    this.step(dog, nx, ny, speed, dt, colliders);

    // Jitter (or a corner) can wedge the dog against geometry the path assumed clear.
    // If it barely moves for a moment, re-path to a new escape tile.
    dog.fleeStuckTimer += dt;
    if (dog.fleeStuckTimer >= DOG_AI_CONFIG.fleeStuckTimeout) {
      const travelled = Math.hypot(dog.x - dog.fleeLastX, dog.y - dog.fleeLastY);
      dog.fleeStuckTimer = 0;
      dog.fleeLastX = dog.x;
      dog.fleeLastY = dog.y;
      if (travelled < DOG_AI_CONFIG.fleeStuckMinTravel) this.pickFleeTarget(dog, colliders);
    }
  }

  /**
   * Scans for a zombie inside the detection radius and commits to the first one found,
   * either hunting it or fleeing it depending on whether the dog can realistically chew
   * through its remaining health. Returns true if the dog left WANDER.
   */
  private tryEngageNearbyEnemy(dog: Dog, colliders: AABB[]): boolean {
    const stats = dog.typeDef.stats;
    const detection = stats.enemyDetectionRadius * TILE_SIZE;
    const fleeThreshold = dog.attackStat * stats.fleeHealthThresholdMultiplier;

    for (const enemy of this.enemySystem.getEnemies()) {
      if (enemy.state === EnemyState.SPAWNING) continue;
      if (this.distTo(dog, enemy.centerX, enemy.centerY) > detection) continue;

      dog.targetEnemyId = enemy.id;
      // Pop the "!" the moment the dog notices a zombie — whether it hunts or flees. The
      // cooldown stops it re-firing every time the dog re-engages after a wander leg.
      if (dog.alertIconCooldown <= 0) {
        dog.alertIconTimer = ALERT_ICON_VISIBLE_DURATION;
        dog.alertIconCooldown = ALERT_ICON_COOLDOWN;
      }
      if (enemy.health > fleeThreshold) {
        this.soundSystem.playAt(dog.typeDef.sounds.whimperSound, dog.centerX, dog.centerY);
        this.transition(dog, DogState.FLEE);
        this.pickFleeTarget(dog, colliders);
      } else {
        this.soundSystem.playAt(dog.typeDef.sounds.barkSound, dog.centerX, dog.centerY);
        this.transition(dog, DogState.CHASE);
      }
      return true;
    }
    return false;
  }

  /** The live Enemy the dog is committed to, or null if it's gone. */
  private getTarget(dog: Dog): Enemy | null {
    if (!dog.targetEnemyId) return null;
    return this.enemySystem.getEnemies().find((e) => e.id === dog.targetEnemyId) ?? null;
  }

  /** Drops the current target and goes back to wandering. */
  private releaseTarget(dog: Dog) {
    dog.targetEnemyId = null;
    dog.chaseWithoutBiteTimer = 0;
    this.pickWanderTarget(dog);
    this.rollWanderPause(dog);
    this.transition(dog, DogState.WANDER);
  }

  /** Points the dog at a fresh escape tile away from its current threat (see AiShared). */
  private pickFleeTarget(dog: Dog, colliders: AABB[]) {
    dog.path = null;
    dog.fleeStuckTimer = 0;
    dog.fleeLastX = dog.x;
    dog.fleeLastY = dog.y;

    const chunk = this.currentChunkRef;
    if (!chunk) return;

    // Flee away from the threat if it's still alive, otherwise from where the dog stands
    // (pickFleeRoute degenerates to an arbitrary but valid heading in that case).
    const threat = this.getTarget(dog);
    const awayX = threat ? threat.centerX : dog.centerX;
    const awayY = threat ? threat.centerY : dog.centerY;

    pickFleeRoute(dog, chunk, buildIsSolid(this.mapSystem, chunk, colliders), awayX, awayY);
  }

  /** Applies one frame of movement along a unit heading, with facing, anim, and sound. */
  private step(dog: Dog, nx: number, ny: number, speed: number, dt: number, colliders: AABB[]) {
    dog.direction = facingFromVelocity(nx, ny);
    moveWithCollision(dog, nx * speed * dt, ny * speed * dt, this.mapSystem, this.currentChunkRef, colliders, this.tileColliderBuf);
    // Play the run legs at a cadence proportional to the actual ground speed this frame
    // (`speed` is px/s), authored against `runSpeed`, so wandering doesn't skate and
    // fleeing doesn't moonwalk — mirrors PlayerSystem's speed-scaled run animation.
    const runFrameDuration = FRAME_DURATION * ((dog.typeDef.stats.runSpeed * TILE_SIZE) / speed);
    this.playDirectionalAnimation(dog, DogAnim.RUN, dt, runFrameDuration);
    this.tickWalkSound(dog, dt);
  }

  /**
   * Plays the given animation for the dog's current facing and applies the resulting
   * frame plus the left-facing mirror — the sheets have no `left` row, so left reuses
   * the mirrored right-facing art. `frameDuration` overrides the global cadence (used to
   * speed-scale the run animation).
   */
  private playDirectionalAnimation(dog: Dog, animation: DogAnim, dt: number, frameDuration?: number) {
    const lookupDir = dog.direction === Direction.LEFT ? Direction.RIGHT : dog.direction;
    this.animationSystem.play(dog.id, `${animation}_${lookupDir}`, `${DOG_ANIM_PREFIX}${animation}`);
    const tex = this.animationSystem.update(dog.id, dt, frameDuration);
    if (tex) dog.sprite.texture = tex;
    applyDirectionalMirror(dog.sprite, dog.direction);
  }

  private tickWalkSound(dog: Dog, dt: number) {
    if (!dog.typeDef.sounds.walkSound) return;
    dog.walkSoundTimer += dt;
    if (dog.walkSoundTimer >= DOG_AI_CONFIG.walkSoundInterval) {
      dog.walkSoundTimer = 0;
      this.soundSystem.playAt(dog.typeDef.sounds.walkSound, dog.centerX, dog.centerY);
    }
  }

  private transition(dog: Dog, newState: DogState) {
    dog.state = newState;
    dog.stateTimer = 0;
    if (newState !== DogState.CHASE && newState !== DogState.FLEE) {
      dog.path = null;
      dog.pathTimer = 0;
    }
  }

  private pickWanderTarget(dog: Dog) {
    const range = dog.typeDef.stats.wanderRadius * TILE_SIZE;
    dog.wanderTargetX = dog.x + (Math.random() * 2 - 1) * range;
    dog.wanderTargetY = dog.y + (Math.random() * 2 - 1) * range;
  }

  private rollWanderPause(dog: Dog) {
    const [min, max] = DOG_AI_CONFIG.wanderPauseDuration;
    dog.wanderPauseTimer = min + Math.random() * (max - min);
  }

  private distTo(dog: Dog, px: number, py: number): number {
    const dx = px - dog.centerX;
    const dy = py - dog.centerY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /** Performance cull, matching EnemySystem's — dogs well off-screen are skipped. */
  private isNearCamera(dog: Dog): boolean {
    const margin = this.camera.viewportWidth;
    return this.camera.isVisible(dog.x - margin, dog.y - margin, dog.hitboxW + margin * 2, dog.hitboxH + margin * 2);
  }

  private pickRandomType(): DogType {
    const r = Math.random();
    let cumulative = 0;
    for (const entry of DOG_SPAWN_WEIGHTS) {
      cumulative += entry.weight;
      if (r <= cumulative) return entry.type;
    }
    return DOG_SPAWN_WEIGHTS[0].type;
  }
}
