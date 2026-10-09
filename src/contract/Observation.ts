/**
 * Observation — what the agent sees each tick: fixed-shape structured data, never pixels.
 *
 * `buildObservation` is pure. Everything it reads arrives in an `ObservationContext` of plain
 * values, filled from the live store and systems by `systems/gameplay/ObservationSource.ts` and
 * by hand-built fixtures in the contract tests. It holds no globals, so it can't observe anything
 * the context didn't hand it.
 *
 * **The shape is frozen.** Every array has a fixed length (the exported sizes) and is padded with
 * zeros, `false`, `''` and `none`; every category comes from `Categories.ts`. New fields may be
 * added; existing ones are never renamed, retyped, resized or re-meant.
 */
import type { Direction } from '../entities/Direction';
import {
  DebuffCategory,
  type ContractInputMode,
  EntityCategory,
  type InventorySubMode,
  ItemCategoryContract,
  type MenuCursorRegion,
  type MenuSurface,
  TileCategory,
} from './Categories';

export const SCHEMA_VERSION = 2;

/** Side of the square tile grid centred on the player's tile. Odd, so the player has a centre cell. */
export const TILE_GRID = 15;
/** Nearest entities reported, within the tile grid's radius. */
export const ENTITY_SLOTS = 16;
/** Inventory slots reported: the largest capacity any backpack gives (pinned by a contract test). */
export const INVENTORY_SLOTS = 128;
/** Weapon slots on the slot bar. */
export const WEAPON_SLOTS = 5;
/** Affliction flags, indexed by `DebuffCategory` declaration order; room to append categories. */
export const DEBUFF_FLAGS = 16;

const TILE_RADIUS = (TILE_GRID - 1) / 2;
const DEBUFF_ORDER: readonly DebuffCategory[] = Object.values(DebuffCategory);
const ENTITY_ORDER: readonly EntityCategory[] = Object.values(EntityCategory);

/** The player as the context reports it. Positions are world pixels of the hitbox centre. */
export interface ObservedPlayer {
  centerX: number;
  centerY: number;
  /** Damage one hit with the held weapon deals (bare hands when nothing is held). */
  weaponDamage: number;
  /** Base walking speed, tiles per second. */
  speedTilesPerSecond: number;
  facing: Direction;
  hp: number;
  hpMax: number;
  hunger: number;
  hungerMax: number;
  staminaFraction: number;
  debuffs: readonly DebuffCategory[];
  isRolling: boolean;
  isMounted: boolean;
  isSleeping: boolean;
}

/** One thing near the player. Position is world pixels of its centre. */
export interface ObservedEntity {
  category: EntityCategory;
  centerX: number;
  centerY: number;
  hpFraction: number;
  hostile: boolean;
  alerted: boolean;
  /** Velocity over the last simulated tick, tiles per second. */
  vx: number;
  vy: number;
  /** Raw stats from the entity's stat block; 0 where it has none (an item, a door). */
  health: number;
  /** Damage one of its hits deals the player; 0 for anything that never attacks the player. */
  damagePerHit: number;
  attackRangeTiles: number;
  speedTilesPerSecond: number;
  /** Content id (enemy type, item id…), for labels only. */
  typeId: string;
  /** Unique within the frame; the last tiebreak of the slot order. */
  id: string;
}

export interface ObservedSlot {
  itemId: string;
  quantity: number;
}

export interface ObservationContext {
  tileSize: number;
  worldTick: number;
  frameIndex: number;
  player: ObservedPlayer;
  world: {
    /** 0..1 around the clock. */
    timeOfDay: number;
    isNight: boolean;
    canSleepHere: boolean;
    roomId: string;
    roomsDiscovered: number;
  };
  /** The tile at a map cell; `unknown` off the map. */
  tileAt(col: number, row: number): TileCategory;
  entities: readonly ObservedEntity[];
  inventory: readonly (ObservedSlot | null)[];
  inventoryCapacity: number;
  itemCategory(itemId: string): ItemCategoryContract;
  equipped: {
    activeSlot: number;
    weapons: readonly (string | null)[];
    headgear: string | null;
    armor: string | null;
    shoes: string | null;
    backpack: string | null;
  };
  menu: {
    surface: MenuSurface;
    inputMode: ContractInputMode;
    /** What the cursor is on; `row`/`col` are read in that region's terms. */
    cursorRegion: MenuCursorRegion;
    /** Grid cursor (row, col), or a list cursor as (index, 0); -1, -1 when nothing has one. */
    cursorRow: number;
    cursorCol: number;
    /** The inventory slot under the cursor, or -1. */
    cursorSlot: number;
    subMode: InventorySubMode;
    /** The inventory's tab index; -1 when it is closed. */
    tab: number;
    /** Build mode's placement cursor, in tiles from the player's tile; null outside build mode. */
    build: { dx: number; dy: number; valid: boolean } | null;
  };
  dogs: { tamed: number; cap: number };
  dead: boolean;
}

export interface EntitySlot {
  category: EntityCategory;
  /** Tiles from the player, right and down positive. */
  dx: number;
  dy: number;
  dist: number;
  hp_frac: number;
  hostile: boolean;
  alerted: boolean;
  type_id: string;
  /** Velocity, tiles per second. */
  vx: number;
  vy: number;
  /** One of its hits ÷ the player's max HP, 0..1. */
  threat: number;
  /** Hits to kill it with the held weapon ÷ 20, 0..1; 0 for what can't be hurt. */
  toughness: number;
  /** Its longest attack range ÷ `TILE_GRID`, 0..1. */
  reach: number;
  /** Its speed ÷ the player's ÷ 2, 0..1 (0.5 = as fast as the player). */
  speed_ratio: number;
}

/** Hits-to-kill that reads as `toughness` 1. */
export const TOUGHNESS_HITS = 20;

export interface ItemSlot {
  category: ItemCategoryContract;
  count: number;
  item_id: string;
}

export interface EquippedSlot {
  category: ItemCategoryContract;
  item_id: string;
}

export interface Observation {
  schema_version: number;
  player: {
    /** Tiles, fractional: the hitbox centre. */
    x: number;
    y: number;
    facing: Direction;
    hp: number;
    hp_max: number;
    hp_frac: number;
    hunger: number;
    hunger_max: number;
    hunger_frac: number;
    stamina_frac: number;
    /** `DEBUFF_FLAGS` long, indexed by `DebuffCategory` order (`bleeding` is index 0). */
    debuffs: boolean[];
    is_rolling: boolean;
    is_mounted: boolean;
    is_sleeping: boolean;
  };
  world: {
    time_of_day: number;
    is_night: boolean;
    can_sleep_here: boolean;
    room_id: string;
    rooms_discovered: number;
    world_tick: number;
    frame_index: number;
  };
  /** `TILE_GRID` rows of `TILE_GRID`, `tiles[row][col]`; the player's tile is the centre cell. */
  tiles: TileCategory[][];
  /** `ENTITY_SLOTS` long, nearest first. */
  entities: EntitySlot[];
  /** `INVENTORY_SLOTS` long, in grid order; holes and slots past capacity are `none`. */
  inventory: ItemSlot[];
  inventory_capacity: number;
  equipped: {
    active_slot: number;
    /** `WEAPON_SLOTS` long. */
    weapons: EquippedSlot[];
    headgear: EquippedSlot;
    armor: EquippedSlot;
    shoes: EquippedSlot;
    backpack: EquippedSlot;
  };
  menu: {
    surface: MenuSurface;
    input_mode: ContractInputMode;
    cursor_region: MenuCursorRegion;
    cursor: { row: number; col: number };
    /** The inventory slot (index into `inventory`) under the cursor, or -1. */
    cursor_slot: number;
    sub_mode: InventorySubMode;
    tab: number;
    building: boolean;
    build_cursor: { dx: number; dy: number };
    build_valid: boolean;
  };
  dogs: { tamed: number; cap: number };
  /** True once the player is dead — the episode is over. */
  done: boolean;
}

const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const fraction = (value: number, max: number) => (max > 0 ? clamp01(value / max) : 0);

const EMPTY_ENTITY: EntitySlot = Object.freeze({
  category: EntityCategory.NONE, dx: 0, dy: 0, dist: 0, hp_frac: 0, hostile: false, alerted: false, type_id: '',
  vx: 0, vy: 0, threat: 0, toughness: 0, reach: 0, speed_ratio: 0,
}) as EntitySlot;

/**
 * The derived combat attributes of one entity, normalised against the player so they mean the same
 * for any enemy type: how much of the player one hit takes, how many hits it takes back, how far it
 * reaches, and how its speed compares.
 */
function combatAttributes(ctx: ObservationContext, e: ObservedEntity) {
  const p = ctx.player;
  return {
    threat: fraction(e.damagePerHit, p.hpMax),
    toughness: e.health > 0 && p.weaponDamage > 0 ? clamp01(Math.ceil(e.health / p.weaponDamage) / TOUGHNESS_HITS) : 0,
    reach: clamp01(e.attackRangeTiles / TILE_GRID),
    speed_ratio: p.speedTilesPerSecond > 0 ? clamp01(e.speedTilesPerSecond / p.speedTilesPerSecond / 2) : 0,
  };
}

function itemSlot(ctx: ObservationContext, itemId: string | null, count: number): ItemSlot {
  if (!itemId) return { category: ItemCategoryContract.NONE, count: 0, item_id: '' };
  return { category: ctx.itemCategory(itemId), count, item_id: itemId };
}

function equippedSlot(ctx: ObservationContext, itemId: string | null): EquippedSlot {
  const { category, item_id } = itemSlot(ctx, itemId, 1);
  return { category, item_id };
}

/**
 * Nearest entities inside the tile grid, ordered by distance and then by a total, stable tiebreak
 * (dy, dx, category order, type id, id), so equal distances never depend on system iteration order.
 */
function entitySlots(ctx: ObservationContext): EntitySlot[] {
  const { centerX, centerY } = ctx.player;
  const ts = ctx.tileSize;
  const near = ctx.entities
    .map((e) => {
      const dx = (e.centerX - centerX) / ts;
      const dy = (e.centerY - centerY) / ts;
      return { e, dx, dy, dist: Math.hypot(dx, dy) };
    })
    .filter(({ e, dx, dy }) => e.category !== EntityCategory.NONE
      && Math.abs(dx) <= TILE_RADIUS + 0.5 && Math.abs(dy) <= TILE_RADIUS + 0.5);
  near.sort((a, b) => a.dist - b.dist
    || a.dy - b.dy
    || a.dx - b.dx
    || ENTITY_ORDER.indexOf(a.e.category) - ENTITY_ORDER.indexOf(b.e.category)
    || (a.e.typeId < b.e.typeId ? -1 : a.e.typeId > b.e.typeId ? 1 : 0)
    || (a.e.id < b.e.id ? -1 : a.e.id > b.e.id ? 1 : 0));
  const slots: EntitySlot[] = [];
  for (let i = 0; i < ENTITY_SLOTS; i++) {
    const n = near[i];
    slots.push(n ? {
      category: n.e.category,
      dx: n.dx,
      dy: n.dy,
      dist: n.dist,
      hp_frac: clamp01(n.e.hpFraction),
      hostile: n.e.hostile,
      alerted: n.e.alerted,
      type_id: n.e.typeId,
      vx: Number.isFinite(n.e.vx) ? n.e.vx : 0,
      vy: Number.isFinite(n.e.vy) ? n.e.vy : 0,
      ...combatAttributes(ctx, n.e),
    } : { ...EMPTY_ENTITY });
  }
  return slots;
}

function tileGrid(ctx: ObservationContext): TileCategory[][] {
  const col0 = Math.floor(ctx.player.centerX / ctx.tileSize) - TILE_RADIUS;
  const row0 = Math.floor(ctx.player.centerY / ctx.tileSize) - TILE_RADIUS;
  const rows: TileCategory[][] = [];
  for (let r = 0; r < TILE_GRID; r++) {
    const row: TileCategory[] = [];
    for (let c = 0; c < TILE_GRID; c++) row.push(ctx.tileAt(col0 + c, row0 + r) ?? TileCategory.UNKNOWN);
    rows.push(row);
  }
  return rows;
}

export function buildObservation(ctx: ObservationContext): Observation {
  const p = ctx.player;
  const debuffs = new Set(p.debuffs);
  const inventory: ItemSlot[] = [];
  for (let i = 0; i < INVENTORY_SLOTS; i++) {
    const slot = i < ctx.inventoryCapacity ? ctx.inventory[i] : null;
    inventory.push(itemSlot(ctx, slot?.itemId ?? null, slot?.quantity ?? 0));
  }
  const weapons: EquippedSlot[] = [];
  for (let i = 0; i < WEAPON_SLOTS; i++) weapons.push(equippedSlot(ctx, ctx.equipped.weapons[i] ?? null));
  const build = ctx.menu.build;

  return {
    schema_version: SCHEMA_VERSION,
    player: {
      x: p.centerX / ctx.tileSize,
      y: p.centerY / ctx.tileSize,
      facing: p.facing,
      hp: p.hp,
      hp_max: p.hpMax,
      hp_frac: fraction(p.hp, p.hpMax),
      hunger: p.hunger,
      hunger_max: p.hungerMax,
      hunger_frac: fraction(p.hunger, p.hungerMax),
      stamina_frac: clamp01(p.staminaFraction),
      debuffs: Array.from({ length: DEBUFF_FLAGS }, (_, i) => i < DEBUFF_ORDER.length && debuffs.has(DEBUFF_ORDER[i])),
      is_rolling: p.isRolling,
      is_mounted: p.isMounted,
      is_sleeping: p.isSleeping,
    },
    world: {
      time_of_day: clamp01(ctx.world.timeOfDay),
      is_night: ctx.world.isNight,
      can_sleep_here: ctx.world.canSleepHere,
      room_id: ctx.world.roomId,
      rooms_discovered: ctx.world.roomsDiscovered,
      world_tick: ctx.worldTick,
      frame_index: ctx.frameIndex,
    },
    tiles: tileGrid(ctx),
    entities: entitySlots(ctx),
    inventory,
    inventory_capacity: Math.min(ctx.inventoryCapacity, INVENTORY_SLOTS),
    equipped: {
      active_slot: ctx.equipped.activeSlot,
      weapons,
      headgear: equippedSlot(ctx, ctx.equipped.headgear),
      armor: equippedSlot(ctx, ctx.equipped.armor),
      shoes: equippedSlot(ctx, ctx.equipped.shoes),
      backpack: equippedSlot(ctx, ctx.equipped.backpack),
    },
    menu: {
      surface: ctx.menu.surface,
      input_mode: ctx.menu.inputMode,
      cursor_region: ctx.menu.cursorRegion,
      cursor: { row: ctx.menu.cursorRow, col: ctx.menu.cursorCol },
      cursor_slot: ctx.menu.cursorSlot,
      sub_mode: ctx.menu.subMode,
      tab: ctx.menu.tab,
      building: build !== null,
      build_cursor: { dx: build?.dx ?? 0, dy: build?.dy ?? 0 },
      build_valid: build?.valid ?? false,
    },
    dogs: { tamed: ctx.dogs.tamed, cap: ctx.dogs.cap },
    done: ctx.dead,
  };
}
