/**
 * ObservationSource — fills the AI contract's `ObservationContext` from the live store and systems,
 * so `buildObservation` (pure, in `contract/`) can turn it into the agent's view.
 *
 * Only reads: every system is reached through a read-only accessor, and nothing here caches state
 * across calls. The tile grid comes from collision and map data plus the interactables, beds and
 * placed objects on top of it — never from raw gids.
 */
import { CollisionWorld } from '../../components/CollisionWorld';
import { contractInputMode, Input } from '../../components/Input';
import { TILE_SIZE } from '../../constants';
import {
  debuffContractCategory,
  EntityCategory,
  InventorySubMode,
  MenuCursorRegion,
  MenuSurface,
  TileCategory,
} from '../../contract/Categories';
import { buildObservation, type Observation, type ObservationContext, type ObservedEntity } from '../../contract/Observation';
import { getFrameIndex, getWorldTick } from '../../contract/Events';
import { EnemyState } from '../../entities/actors/Enemy';
import { DogState } from '../../entities/actors/Dog';
import { DeerState } from '../../entities/actors/Deer';
import { MAX_TAMED_DOGS } from '../../entities/actors/DogTypes';
import { player } from '../../entities/actors/Player';
import {
  enemyCombatProfile,
  enemyContractCategoryOf,
  interactableIsSolid,
  interactableTileCategoryOf,
  itemContractCategoryOf,
  placedObjectTileCategoryOf,
} from '../../entities/ContractContent';
import { playerDebuffs } from '../../entities/traits/Debuffs';
import { isSleepTime } from '../../entities/world/SleepRegistry';
import { MapObjectState } from '../../entities/world/MapObjectState';
import { gameStore } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import type { BatSystem } from '../actors/BatSystem';
import type { CrowSystem } from '../actors/CrowSystem';
import type { DeerSystem } from '../actors/DeerSystem';
import type { DogSystem } from '../actors/DogSystem';
import type { EnemySystem } from '../actors/EnemySystem';
import type { PlayerSystem } from '../actors/PlayerSystem';
import type { RodentSystem } from '../actors/RodentSystem';
import type { MapSystem } from '../world/MapSystem';
import type { InteractableSystem } from './InteractableSystem';
import type { ItemSystem } from './ItemSystem';
import type { MountedWeaponSystem } from './MountedWeaponSystem';
import type { PlacingSystem } from './PlacingSystem';
import type { SleepSystem } from './SleepSystem';

/** What the menu reports, supplied by the loop that owns the surfaces. */
export interface ObservedMenu {
  surface: MenuSurface;
  cursorRegion: MenuCursorRegion;
  cursorRow: number;
  cursorCol: number;
  cursorSlot: number;
  subMode: InventorySubMode;
  tab: number;
}

export interface ObservationSystems {
  input: Input;
  mapSystem: MapSystem;
  collisionWorld: CollisionWorld;
  playerSystem: PlayerSystem;
  enemySystem: EnemySystem;
  dogSystem: DogSystem;
  deerSystem: DeerSystem;
  rodentSystem: RodentSystem;
  crowSystem: CrowSystem;
  batSystem: BatSystem;
  itemSystem: ItemSystem;
  interactableSystem: InteractableSystem;
  placingSystem: PlacingSystem;
  sleepSystem: SleepSystem;
  mountedWeaponSystem: Pick<MountedWeaponSystem, 'isMounted'>;
  menu: () => ObservedMenu;
  isDead: () => boolean;
}

const ALERTED_ENEMY_STATES = new Set<EnemyState>([EnemyState.CHASE, EnemyState.ATTACK]);
const ALERTED_DOG_STATES = new Set<DogState>([DogState.CHASE, DogState.ATTACK, DogState.FLEE]);

/** Raw fields of an `ObservedEntity` that stay 0 for anything with no stat block. */
const NO_STATS = { vx: 0, vy: 0, health: 0, damagePerHit: 0, attackRangeTiles: 0, speedTilesPerSecond: 0 };

/** Something that moves, as `trackMotion` samples it. */
interface Mover { id: string; centerX: number; centerY: number }

export class ObservationSource {
  private sys: ObservationSystems;
  /** Each mover's last sampled centre and the velocity it implied, tiles/s. Runtime only. */
  private motion = new Map<string, { x: number; y: number; vx: number; vy: number }>();

  constructor(systems: ObservationSystems) {
    this.sys = systems;
  }

  observe(): Observation {
    return buildObservation(this.context());
  }

  /**
   * Samples every mover's position after a simulated tick, so `vx`/`vy` report how fast it moved
   * over the last one. Called by the loop once per world tick; a paused world keeps its last
   * velocities, and a mover seen for the first time reads still.
   */
  trackMotion(dt: number) {
    if (dt <= 0) return;
    const seen = new Set<string>();
    for (const m of this.movers()) {
      seen.add(m.id);
      const prev = this.motion.get(m.id);
      const vx = prev ? (m.centerX - prev.x) / TILE_SIZE / dt : 0;
      const vy = prev ? (m.centerY - prev.y) / TILE_SIZE / dt : 0;
      this.motion.set(m.id, { x: m.centerX, y: m.centerY, vx, vy });
    }
    for (const id of this.motion.keys()) if (!seen.has(id)) this.motion.delete(id);
  }

  private movers(): Mover[] {
    const s = this.sys;
    return [
      ...s.enemySystem.getEnemies(), ...s.dogSystem.getDogs(), ...s.deerSystem.getDeer(),
      ...s.rodentSystem.getRodents(), ...s.crowSystem.getCrows(), ...s.batSystem.getBats(),
    ];
  }

  private velocity(id: string): { vx: number; vy: number } {
    const m = this.motion.get(id);
    return m ? { vx: m.vx, vy: m.vy } : { vx: 0, vy: 0 };
  }

  context(): ObservationContext {
    const s = this.sys;
    const state = gameStore.getState();
    const world = globalStore.getState();
    const tiles = this.tileLookup();
    return {
      tileSize: TILE_SIZE,
      worldTick: getWorldTick(),
      frameIndex: getFrameIndex(),
      player: {
        centerX: player.centerX,
        centerY: player.centerY,
        weaponDamage: state.getEquippedDamage(),
        speedTilesPerSecond: state.getPlayerSpeed() / TILE_SIZE,
        facing: s.playerSystem.getFacingDirection(),
        hp: state.health,
        hpMax: state.maxHealth,
        hunger: state.hunger,
        hungerMax: state.maxHunger,
        staminaFraction: s.playerSystem.staminaFraction,
        debuffs: playerDebuffs.active.map((d) => debuffContractCategory(d.type)),
        isRolling: s.playerSystem.isRolling,
        isMounted: s.mountedWeaponSystem.isMounted(),
        isSleeping: s.sleepSystem.isSleeping,
      },
      world: {
        timeOfDay: world.timeOfDay,
        isNight: isSleepTime(world.timeOfDay),
        canSleepHere: s.sleepSystem.getSleepSpotInRange() !== null && isSleepTime(world.timeOfDay)
          && !s.enemySystem.isInCombat(),
        roomId: state.currentMap,
        roomsDiscovered: Object.keys(state.visitedLocations).length,
      },
      tileAt: tiles,
      entities: this.entities(),
      inventory: state.inventory.map((slot) => (slot ? { itemId: slot.itemId, quantity: slot.quantity } : null)),
      inventoryCapacity: state.getInventoryCapacity(),
      itemCategory: itemContractCategoryOf,
      equipped: {
        activeSlot: state.activeSlotIndex,
        weapons: state.equippedSlots,
        headgear: state.equippedHeadgear,
        armor: state.equippedArmor,
        shoes: state.equippedShoes,
        backpack: state.equippedBackpack,
      },
      menu: {
        ...s.menu(),
        inputMode: contractInputMode(s.input.getMode()),
        build: s.placingSystem.getObservedCursor(),
      },
      dogs: { tamed: state.getTamedDogs().length, cap: MAX_TAMED_DOGS },
      dead: s.isDead(),
    };
  }

  /**
   * The tile categories of the current map: interactables, beds and placed objects over the
   * collision grid. Built once per observation; off the map is `unknown`.
   */
  private tileLookup(): (col: number, row: number) => TileCategory {
    const chunk = this.sys.collisionWorld.chunk;
    if (!chunk) return () => TileCategory.UNKNOWN;
    const { width, height } = chunk;
    const solid = this.sys.mapSystem.getSolidGrid(chunk);
    const overlay = new Map<number, TileCategory>();
    const mark = (col: number, row: number, w: number, h: number, category: TileCategory) => {
      for (let r = row; r < row + h; r++) {
        for (let c = col; c < col + w; c++) {
          if (c >= 0 && r >= 0 && c < width && r < height) overlay.set(r * width + c, category);
        }
      }
    };
    for (const obj of globalStore.getState().getPlacedObjectsForMap(chunk.id)) {
      mark(obj.tileX, obj.tileY, 1, 1, placedObjectTileCategoryOf(obj.itemId));
    }
    for (const spot of this.sys.sleepSystem.getSpotRects()) {
      mark(spot.col, spot.row, spot.width, spot.height, TileCategory.BED);
    }
    for (const { instance, def, state } of this.sys.interactableSystem.observed()) {
      const w = instance.width ?? def.tileWidth ?? 1;
      const h = instance.height ?? 1;
      mark(instance.x, instance.y, w, h, interactableTileCategoryOf(def, instance, state));
    }
    return (col, row) => {
      if (col < 0 || row < 0 || col >= width || row >= height) return TileCategory.UNKNOWN;
      const over = overlay.get(row * width + col);
      if (over) return over;
      if (this.sys.mapSystem.isLiquidTile(chunk, col, row)) return TileCategory.WATER;
      return solid[row * width + col] ? TileCategory.WALL : TileCategory.FLOOR;
    };
  }

  /** Everything the entity slots may report, unsorted — `buildObservation` picks the nearest. */
  private entities(): ObservedEntity[] {
    const s = this.sys;
    const out: ObservedEntity[] = [];
    for (const e of s.enemySystem.getEnemies()) {
      out.push({
        category: enemyContractCategoryOf(e.typeName),
        centerX: e.centerX, centerY: e.centerY, hpFraction: e.healthFraction,
        hostile: true, alerted: ALERTED_ENEMY_STATES.has(e.state), typeId: e.typeName, id: e.id,
        ...this.velocity(e.id), health: e.health, ...enemyCombatProfile(e.typeDef),
      });
    }
    for (const dog of s.dogSystem.getDogs()) {
      out.push({
        category: dog.tamed ? EntityCategory.DOG_TAMED : EntityCategory.DOG_WILD,
        centerX: dog.centerX, centerY: dog.centerY, hpFraction: dog.healthFraction,
        hostile: false, alerted: ALERTED_DOG_STATES.has(dog.state), typeId: dog.typeName, id: dog.id,
        // A dog never attacks the player, so it carries no threat; its reach is its bite.
        ...this.velocity(dog.id), health: dog.health, damagePerHit: 0,
        attackRangeTiles: dog.typeDef.stats.attackReachRadius, speedTilesPerSecond: dog.typeDef.stats.speed,
      });
    }
    for (const deer of s.deerSystem.getDeer()) {
      out.push({
        category: EntityCategory.ANIMAL, centerX: deer.centerX, centerY: deer.centerY,
        hpFraction: deer.healthFraction, hostile: false, alerted: deer.state === DeerState.FLEE,
        typeId: deer.typeName, id: deer.id,
        ...NO_STATS, ...this.velocity(deer.id), health: deer.health, speedTilesPerSecond: deer.typeDef.stats.speed,
      });
    }
    const critters = [
      ...s.rodentSystem.getRodents().map((r) => ({ c: r, speed: r.typeDef.stats.speed })),
      ...s.crowSystem.getCrows().map((c) => ({ c, speed: c.typeDef.stats.flySpeed })),
      ...s.batSystem.getBats().map((c) => ({ c, speed: c.typeDef.stats.flySpeed })),
    ];
    for (const { c: critter, speed } of critters) {
      out.push({
        category: EntityCategory.ANIMAL, centerX: critter.centerX, centerY: critter.centerY,
        hpFraction: 1, hostile: false, alerted: false, typeId: critter.typeName, id: critter.id,
        // Ambient: nothing can hurt it, so no health and no toughness.
        ...NO_STATS, ...this.velocity(critter.id), speedTilesPerSecond: speed,
      });
    }
    for (const item of s.itemSystem.getGroundItems()) {
      out.push({
        category: EntityCategory.GROUND_ITEM, centerX: item.x + item.sprite.width / 2, centerY: item.y + item.sprite.height / 2,
        hpFraction: 0, hostile: false, alerted: false, typeId: item.itemId, id: item.id, ...NO_STATS,
      });
    }
    for (const { instance, def, state } of s.interactableSystem.observed()) {
      // Only what a press can still act on: an intact door, crate or sign, or any chest.
      const actionable = def.chestSlots !== undefined
        || (def.interactAction !== undefined && state === MapObjectState.INTACT && interactableIsSolid(def, state));
      if (!actionable) continue;
      out.push({
        category: EntityCategory.INTERACTABLE,
        centerX: (instance.x + (def.tileWidth ?? 1) / 2) * TILE_SIZE, centerY: (instance.y + 0.5) * TILE_SIZE,
        hpFraction: state === MapObjectState.INTACT ? 1 : 0, hostile: false, alerted: false, typeId: instance.type, id: instance.id,
        ...NO_STATS,
      });
    }
    for (const obj of globalStore.getState().getPlacedObjectsForMap(gameStore.getState().currentMap)) {
      out.push({
        category: EntityCategory.PLACED_OBJECT,
        centerX: (obj.tileX + 0.5) * TILE_SIZE, centerY: (obj.tileY + 0.5) * TILE_SIZE,
        hpFraction: 1, hostile: false, alerted: false, typeId: obj.itemId, id: `${obj.tileX},${obj.tileY}`, ...NO_STATS,
      });
    }
    return out;
  }
}
