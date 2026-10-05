/**
 * Game State Store — vanilla Zustand persisted to IndexedDB.
 *
 * This is the single source of truth for everything that survives a reload:
 * health, inventory, equipment, position, and per-map world mutations. Systems read
 * it every frame rather than holding their own copies.
 *
 * Persisted under key "rpg-game-state"; rehydrates automatically on page load.
 * Because rehydration is async, index.ts waits for it before showing the title
 * screen so save detection is accurate.
 *
 * Health System:
 *  - Clamped between 0 and maxHealth
 *  - Reaching 0 triggers a reset sequence (respawn at last safe point)
 *  - Consumable items restore health by their healAmount
 *  - Formula: newHealth = clamp(currentHealth + amount, 0, maxHealth)
 *
 * Inventory:
 *  - Stackable items share a slot up to maxStack
 *  - Player always starts with a crowbar
 *
 * World mutations are stored per map id, keyed by the interactable's map-unique
 * `id`, and only for objects that have changed — anything absent is INTACT.
 */
import { createJSONStorage, persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';
import { GAME_VERSION } from '../constants';
import { MAX_TAMED_DOGS } from '../entities/actors/DogTypes';
import { type BuffRecord, playerBuffs } from '../entities/traits/Buffs';
import { GROUND_ITEM_LIFETIME } from '../entities/items/GroundItem';
import { type DebuffRecord, playerDebuffs } from '../entities/traits/Debuffs';
import { EquipType, getItemCutscene, getStatMultiplier, isCollectible, ITEM_REGISTRY, ItemId, NEUTRAL_MULTIPLIER, Rarity, StatMultiplier } from '../entities/items/ItemRegistry';
import type { StorySceneId } from '../entities/world/StoryScenes';
import type { EnemyType } from '../entities/actors/EnemyTypes';
import { CATEGORY_SORT_ORDER, ItemCategory } from '../entities/items/ItemCategory';
import { RARITY_SORT_ORDER } from '../entities/items/Rarity';
import { PLAYER_INITIAL_HUNGER, PLAYER_MAX_HUNGER, PLAYER_SPRINT, PLAYER_STATS } from '../entities/actors/PlayerConfig';
import { indexedDBStorage, memoryStorage } from './indexedDBStorage';
import { scriptDriven } from '../RunMode';
import { MapObjectState } from '../entities/world/MapObjectState';
import { EquipSlot, PickupSource } from '../contract/Categories';
import { ContractEventType, emit } from '../contract/Events';
import { itemContractCategoryOf } from '../entities/ContractContent';

export interface InventorySlot {
  itemId: string;
  quantity: number;
}

/**
 * The inventory grid: one entry per slot, `null` where a slot is empty.
 *
 * **Slots are positional, and emptying one leaves a hole rather than closing the gap.**
 * A compacting array made consuming or dropping unreadable — the stack to the right slid
 * left into the cursor's cell and the quantity under the cursor appeared unchanged, so the
 * only feedback that anything happened was the sound. Holes are also what makes two stacks
 * of the same item independent: draining `BreadA` to 0 leaves `BreadB` exactly where it was.
 *
 * A hole is refilled by `addToInventory` (the first one, before appending) — a pickup is the
 * player's own action, so a stack appearing in a gap reads as a result rather than a shuffle.
 * A future "sort" is the other refill point.
 *
 * Length still counts holes, so it stays the slot count that `getInventoryCapacity` bounds.
 */
export type InventoryGrid = (InventorySlot | null)[];

/**
 * Moves `quantity` of `itemId` into a positional grid, and reports how much actually landed.
 *
 * **The one placement rule shared by both directions of a chest transfer** — taking and
 * depositing differ only in which grid is the source and which the destination, so writing the
 * merge maths twice is how the two would drift. Partial stacks are topped up first and only then
 * is a hole claimed (or a slot appended, up to `capacity`), which is exactly why a transfer can
 * come up short: the remainder stays in the source rather than being dropped on the floor.
 *
 * Returns a fresh array — the caller decides whether to commit it — and copies only the slots it
 * changes, so untouched stacks keep their identity.
 */
function placeIntoGrid(
  grid: InventoryGrid,
  capacity: number,
  itemId: string,
  quantity: number,
): { grid: InventoryGrid; placed: number } {
  const def = ITEM_REGISTRY[itemId];
  if (!def || quantity <= 0) return { grid, placed: 0 };

  const next = [...grid];
  let remaining = quantity;

  if (def.stackable) {
    for (let i = 0; i < next.length && remaining > 0; i++) {
      const slot = next[i];
      if (slot?.itemId !== itemId) continue;
      const space = def.maxStack - slot.quantity;
      if (space <= 0) continue;
      const add = Math.min(remaining, space);
      next[i] = { ...slot, quantity: slot.quantity + add };
      remaining -= add;
    }
  }

  while (remaining > 0) {
    let target = next.indexOf(null);
    if (target === -1) {
      if (next.length >= capacity) break;
      next.push(null);
      target = next.length - 1;
    }
    // A non-stackable item occupies a whole slot per unit, so each pass places exactly one.
    const add = def.stackable ? Math.min(remaining, def.maxStack) : 1;
    next[target] = { itemId, quantity: add };
    remaining -= add;
  }

  return { grid: next, placed: quantity - remaining };
}

/**
 * Slots the player carries with no backpack equipped. Equipping a backpack raises the
 * cap to that backpack's `inventorySize`; pickups past the cap fail with an
 * "Inventory full" warning.
 */
export const BASE_INVENTORY_SLOTS = 10;

/**
 * Number of weapon slots on the HUD slot bar. The inventory menu shows one extra
 * cursor position past these for the armor slot.
 *
 * This is the single knob for the slot-bar size — the HUD, the inventory slot panel,
 * slot cycling, and the persisted `equippedSlots` array all derive from it. Changing it
 * is safe for existing saves: `normalizeSlots` pads or truncates on load.
 */
export const WEAPON_SLOT_COUNT = 5;

/**
 * Reconciles a persisted `equippedSlots` array with the current `WEAPON_SLOT_COUNT`, so
 * a save written under a different count stays loadable. Growing pads with empty slots;
 * shrinking drops the trailing ones (their items are still in the inventory, just no
 * longer equipped). Also clamps `activeSlotIndex` — an out-of-range index would leave a
 * weapon live in combat that the HUD never draws.
 */
export function normalizeSlots(
  slots: (string | null)[] | undefined,
  activeSlotIndex: number | undefined,
): { equippedSlots: (string | null)[]; activeSlotIndex: number } {
  const source = Array.isArray(slots) ? slots : [];
  const next: (string | null)[] = [];
  for (let i = 0; i < WEAPON_SLOT_COUNT; i++) {
    next.push(source[i] ?? null);
  }
  const index = typeof activeSlotIndex === 'number' && Number.isFinite(activeSlotIndex)
    ? Math.min(Math.max(Math.trunc(activeSlotIndex), 0), WEAPON_SLOT_COUNT - 1)
    : 0;
  return { equippedSlots: next, activeSlotIndex: index };
}

/**
 * The stat-bearing gear the player is actually wearing: the headgear, vest, and boot slots, minus
 * anything whose item has since left the inventory. The single place that knows which
 * slots contribute stats, so adding a fourth gear slot is one entry here.
 */
function wornGear(
  state: Pick<GameState, 'equippedHeadgear' | 'equippedArmor' | 'equippedShoes' | 'inventory'>,
): string[] {
  return [state.equippedHeadgear, state.equippedArmor, state.equippedShoes].filter(
    (itemId): itemId is string => !!itemId && state.inventory.some((s) => s?.itemId === itemId),
  );
}

/**
 * Whether an item is worth putting on the slot bar. The bar holds things the player
 * *uses* — weapons, melee, throwables, placeables, consumables. Gear belongs in its own
 * equipment slot, and ammo is spent by the weapon that needs it, so neither should ever
 * be auto-assigned a slot by `autoEquipToSlot`.
 */
function isSlotBarItem(itemId: string): boolean {
  const def = ITEM_REGISTRY[itemId];
  if (!def) return false;
  const meta = def.metadata;
  if (meta?._equipType) return false;
  return def.consumable
    || meta?.attackStat !== undefined
    || meta?._throwType !== undefined
    || meta?._placeable === true;
}

/** Durability fraction at or below which an object renders as DAMAGED. */
const DAMAGED_DURABILITY_THRESHOLD = 0.5;

// --- DEV TESTING: initial game state ---
// Edit this single block to change what a fresh game looks like.
/**
 * DEV TESTING: a full stack of **every** non-collectible item, so all art, every stat card and
 * each rarity outline is visible in the inventory without scavenging for it first.
 *
 * Derived from the registry rather than listed by hand, for the same reason
 * `DEV_INITIAL_COLLECTED` is: the hand-written list drifted badly, sitting at 44 of the 88
 * items while art was added for the rest, so the newest sprites were the ones a play test
 * could not see. A new item now appears here the moment it is declared.
 *
 * **Collectibles are excluded** — a collectible never occupies an inventory slot, and starts in
 * `DEV_INITIAL_COLLECTED` below instead.
 *
 * This deliberately exceeds `BASE_INVENTORY_SLOTS`: the dev start wears the Assault Pack
 * (`equippedBackpack` in `freshDefaultState`), so capacity is 128 against 88 entries. Dropping
 * that pack from the defaults would need this trimmed to 10.
 */
const DEV_INITIAL_INVENTORY: InventorySlot[] = [
  ...Object.keys(ITEM_REGISTRY)
    .filter((id) => !isCollectible(id))
    .map((id) => ({ itemId: id, quantity: ITEM_REGISTRY[id].maxStack })),
  // DEV TESTING: a deliberate second .556 stack, to eyeball that spending from one stack
  // leaves the other untouched and doesn't slide it into the emptied cell.
  { itemId: ItemId.AMMO_556, quantity: 30 },
];

/**
 * DEV TESTING: the collectibles a fresh game already counts as found.
 *
 * The counterpart of `DEV_INITIAL_INVENTORY` for progression items — "one of each", so every
 * gated feature (the minimap's radar mode, the MAP and JOURNAL tabs, all four locked door types) is
 * reachable without hunting the world first. Derived from the registry flag rather than listed
 * by hand, so an eighth collectible is unlocked here the moment it is declared.
 *
 * **Empty this to play the actual progression.** Nothing else reads it, and every gate already
 * tolerates the field being absent, so `{}` is a valid and fully-locked start.
 */
const DEV_INITIAL_COLLECTED: Record<string, boolean> = Object.fromEntries(
  Object.keys(ITEM_REGISTRY)
    .filter((id) => isCollectible(id))
    .map((id) => [id, true]),
);

// Padded/truncated to WEAPON_SLOT_COUNT, so this list doesn't have to be re-edited when
// the slot count changes.
const DEV_INITIAL_EQUIPPED: (string | null)[] = normalizeSlots(
  [ItemId.M4A4, ItemId.DEAGLE, ItemId.BONE, ItemId.MOLOTOV, ItemId.GRENADE],
  0,
).equippedSlots;

/**
 * Builds a fresh, unshared copy of the default state. A factory rather than a shared
 * constant because the inventory actions mutate slot objects in place — handing the
 * same slot objects to the live store, `clearSave`, and `resetInventoryDev` would let
 * first-session play (before a rehydrate replaces the array) pollute the defaults
 * themselves, so a later "new game" would inherit the drained quantities.
 */
/** The `traversedPassages` key of the passage between two maps — the same in either direction. */
export function passageKey(mapIdA: string, mapIdB: string): string {
  return mapIdA < mapIdB ? `${mapIdA}|${mapIdB}` : `${mapIdB}|${mapIdA}`;
}

export function freshDefaultState() {
  return {
    version: GAME_VERSION,
    masterVolume: 1.0,
    musicEnabled: true,
    screenShake: true,
    health: PLAYER_STATS.health,
    maxHealth: PLAYER_STATS.health,
    hunger: PLAYER_INITIAL_HUNGER,
    maxHunger: PLAYER_MAX_HUNGER,
    currentMap: '001_overworld', // TODO-DEV-TESTING
    timeOfDay: 0.32, // morning — see LIGHTING_CYCLE in LightingConfig.ts
    worldClock: 0,
    playerPosition: { x: 880, y: 768 }, // spawnX:55 * 16, spawnY:48 * 16 from 001_overworld.json
    inventory: DEV_INITIAL_INVENTORY.map((s) => ({ ...s })) as InventoryGrid,
    equippedSlots: [...DEV_INITIAL_EQUIPPED],
    activeSlotIndex: 0,
    equippedHeadgear: null as string | null,
    equippedArmor: null as string | null,
    equippedShoes: ItemId.TACTICAL_CROCS as string | null,
    equippedBackpack: ItemId.ASSAULT_PACK as string | null,
    lastSaveTimestamp: null as number | null,
    visitedLocations: {} as Record<string, boolean>,
    traversedPassages: {} as Record<string, boolean>,
    placedObjects: {} as Record<string, PlacedObject[]>,
    mapObjectDurabilities: {} as Record<string, Record<string, number>>,
    mapObjectStates: {} as Record<string, Record<string, MapObjectState>>,
    chestContents: {} as Record<string, Record<string, InventoryGrid>>,
    dogs: [] as DogSave[],
    defeatedBosses: {} as Record<string, boolean>,
    bossHealth: {} as Record<string, number>,
    discoveredEnemies: [] as EnemyType[],
    groundItems: {} as Record<string, GroundItemSave[]>,
    mapDiscovery: { worldId: '', cells: '' } as MapDiscoverySave,
    activeBuffs: [] as BuffRecord[],
    activeDebuffs: [] as DebuffRecord[],
    completedScenes: {} as Record<string, boolean>,
    collectedItems: { ...DEV_INITIAL_COLLECTED } as Record<string, boolean>,
    pendingSceneId: null as string | null,
  };
}

/**
 * Canonical default shape, kept for key iteration and typing (see saveTransfer.ts).
 * Never hand this instance (or its inventory/position objects) to the store — take a
 * fresh copy from `freshDefaultState()` instead.
 */
export const DEFAULT_GAME_STATE = freshDefaultState();

/**
 * A new game as the AI contract defines one: the player's fresh start without the DEV TESTING
 * kit — no items, no weapons, no gear and no collectibles. Everything else (map, spawn, health,
 * hunger, hour) is the human new game's. Script-driven runs start here; see `RunMode.ts`.
 */
export function freshEpisodeState() {
  return {
    ...freshDefaultState(),
    inventory: [] as InventoryGrid,
    equippedSlots: normalizeSlots([], 0).equippedSlots,
    equippedShoes: null as string | null,
    equippedBackpack: null as string | null,
    collectedItems: {} as Record<string, boolean>,
  };
}

/** What a new game starts as in this run mode. */
const freshStartState = () => (scriptDriven ? freshEpisodeState() : freshDefaultState());

/** The persisted half of the store — what an export writes and an import reads. */
export type SaveSnapshot = typeof DEFAULT_GAME_STATE;

/**
 * A tamed dog, as persisted. Deliberately minimal: everything else about a dog (speed,
 * radii, sounds, sprite) is looked up from DogTypes.ts at spawn time, and its position is
 * never saved — a tamed dog is always respawned next to the player.
 */
/**
 * How much of the full-screen world map the player has uncovered: a bitset over its 8×8-tile
 * discovery cells, base64-encoded, and the `worldId` of the world image those cells index. A
 * mismatched id means the world was regenerated under the save, so the cells are discarded rather
 * than misread. The grid itself — cell size, radius, encoding — is `ui/components/MapDiscovery.ts`.
 */
export interface MapDiscoverySave {
  worldId: string;
  cells: string;
}

export interface DogSave {
  /** Stable identifier, so a future multi-dog build can tell one entry from another. */
  id: string;
  attackStat: number;
  tameDate: number;
}

/**
 * A dropped item lying on the ground, as persisted — see `groundItems`.
 *
 * `spawnedAt` is a world-clock stamp (`getWorldClock()`, seconds of live simulation), not a
 * countdown: the live `GroundItem` ticks its own `dt`-driven lifetime, and this record only has to
 * answer "how much of the 30s is left?" on re-entering the map or after a reload. Saves from before
 * the world clock hold `Date.now()` milliseconds here, far ahead of it; those read as spawned now.
 */
export interface GroundItemSave {
  /** Matches the live `GroundItem.id`, so a pickup can retire exactly this record. */
  id: string;
  itemId: string;
  quantity: number;
  x: number;
  y: number;
  spawnedAt: number;
}

export interface PlacedObject {
  itemId: string;
  mapId: string;
  tileX: number;
  tileY: number;
}

export { MapObjectState };

export interface GameState {
  version: string;
  masterVolume: number;
  musicEnabled: boolean;
  screenShake: boolean;
  health: number;
  maxHealth: number;
  /**
   * The hunger meter, 0..`maxHunger`. **Persisted, unlike stamina** — and that contrast is the
   * whole shape of the feature: a stamina pool starts full on every load because exertion is a
   * moment-to-moment thing, whereas hunger accumulates across a session and closing the game must
   * not undo it. Drained by `PLAYER_HUNGER_DRAIN_PER_SECOND` from `PlayerSystem.update` and
   * refilled only by eating; at zero the player is `DebuffType.STARVING`.
   */
  hunger: number;
  /**
   * The hunger ceiling. A stored field rather than a read of `PLAYER_MAX_HUNGER` so it can be
   * raised later the way `maxHealth` is by gear, and so `modifyHunger` has one thing to clamp to.
   */
  maxHunger: number;
  currentMap: string;
  /**
   * The day/night clock, a 0..1 fraction of a day (0 = midnight, 0.5 = noon). Persisted so a
   * reload resumes at the same hour. `LightingSystem` owns the live clock and writes here only
   * when it crosses one of `TIME_PERSIST_BUCKETS` boundaries — never per frame, since this is
   * IndexedDB. Purely visual: nothing in gameplay reads it.
   */
  timeOfDay: number;
  /**
   * Seconds of live world simulation this game has run — what a ground item's `spawnedAt` is
   * stamped from. The live clock is `getWorldClock()`; this persisted copy is written only beside
   * writes that happen anyway (a time-of-day bucket, a ground-item batch), so after a reload the
   * clock can resume up to one bucket behind, which only lengthens a dropped item's life.
   */
  worldClock: number;
  playerPosition: { x: number; y: number };
  inventory: InventoryGrid;
  equippedSlots: (string | null)[];
  activeSlotIndex: number;
  /**
   * Headgear (`EquipType.HEADGEAR`) — masks and helmets. Its own gear slot, stacking with the
   * rest; nothing is drawn on the player for it yet.
   */
  equippedHeadgear: string | null;
  /**
   * The vest slot (`EquipType.VEST`) — torso armor only; footwear lives in `equippedShoes`.
   * The field keeps its old name so existing saves still restore what the player is wearing.
   */
  equippedArmor: string | null;
  /** Footwear (`EquipType.BOOTS`) — its own gear slot, stacking with the armor slot. */
  equippedShoes: string | null;
  equippedBackpack: string | null;
  lastSaveTimestamp: number | null;
  visitedLocations: Record<string, boolean>;
  /**
   * Every passage the player has walked through, keyed by `passageKey` of the two maps it joins —
   * so coming through a door also discovers the door back. The map markers show a doorway or a
   * trail's exit only once it is in here (a door the player opened is discovered by opening it).
   * Sparse: absent means undiscovered.
   */
  traversedPassages: Record<string, boolean>;
  placedObjects: Record<string, PlacedObject[]>;
  mapObjectDurabilities: Record<string, Record<string, number>>;
  mapObjectStates: Record<string, Record<string, MapObjectState>>;
  /**
   * What is inside every chest the player has opened, keyed exactly like `mapObjectStates` —
   * map id, then the interactable's map-unique `id`. Never by `x`/`y`: a coordinate key would be
   * a second identity for an object that already has one, free to drift from it.
   *
   * **Sparse, and the absence is load-bearing.** No entry at all means "never opened, loot not yet
   * rolled" — that is the distinction that lets a chest roll its `lootTable` lazily on first open
   * and then *never* roll again, so an emptied chest persists as empty rather than refilling. An
   * open chest the player took everything from is an entry holding a grid of nulls.
   *
   * Each grid is **positional exactly like the player's** (see `InventoryGrid`): taking the last of
   * a stack leaves a `null` hole, so nothing slides under the cursor. A deposit fills the lowest
   * free slot, which is the same rule `addToInventory` follows.
   *
   * The slot count is **not** here — it is `chestSlots` on the def, so a chest that grows does not
   * need a migration. Writes happen on a transfer and on the first-open roll only, never per frame.
   */
  chestContents: Record<string, Record<string, InventoryGrid>>;
  /**
   * Tamed dogs. 0 or 1 entry today — `MAX_TAMED_DOGS` caps it. The array shape is
   * deliberate: raising that cap must not require another persist migration.
   */
  dogs: DogSave[];
  /**
   * Bosses the player has killed, keyed by the boss's map-unique id (`MapBoss.id`). Sparse,
   * like `mapObjectStates`: absence means "not defeated", so nothing is written until a boss
   * actually dies and a fresh save starts with an empty record.
   *
   * A defeated boss never respawns — `EnemySystem.spawnBoss` skips it on every later entry.
   */
  defeatedBosses: Record<string, boolean>;
  /**
   * A boss's current health, keyed the same way. **The store is authoritative across a map
   * transition; the entity is authoritative during the fight** — the boss's `health` field is
   * where the combat math happens, and this record is written back from it on damage, on each
   * auto-heal tick, and on leaving the map. Absence means "full health, never engaged".
   *
   * The point is that walking out mid-fight cannot reset the bar: `spawnBoss` seeds the
   * entity's health from here rather than from the type's `stats.health`.
   */
  bossHealth: Record<string, number>;
  /**
   * Every enemy type the player has killed at least once, **in order of first kill** — the
   * Monsterdex tab draws one card per entry, top to bottom. Append-only: never sorted, never
   * reordered, never pruned (only `clearSave` empties it).
   *
   * Holds only what has actually died. There is deliberately no full roster of `false` values,
   * so a save file never reveals an enemy the player hasn't met — and no dev seed either.
   *
   * Absent in an older save (no `migrate`, see the store docblock), so every read is `?? []`.
   * Written once per type, ever, by `recordEnemyKill`.
   */
  discoveredEnemies: EnemyType[];
  /**
   * The player's in-flight power-ups, so a buff survives a reload or a room change — see Buffs.ts.
   *
   * **The runtime `playerBuffs` set is authoritative while the game is running**; this is where it
   * is written on every structural change (a buff applied, refreshed, or expired) and read back
   * once, at boot, by `hydratePlayerBuffs`. It is not touched per frame: the store is backed by
   * IndexedDB, and each record carries its own `elapsed` progress precisely so it doesn't have to
   * be. Load-time cleanup drops anything already finished, so expired buffs can never accumulate.
   *
   * Note what is *not* here: no buffed stat value is ever persisted. The store holds base state
   * and buffs are applied on read (see `getPlayerSpeed`), so a save can't bake a boost in
   * permanently — there is no migration path to undo one if it did.
   */
  /**
   * Items lying on the ground, keyed by map id — so a refresh doesn't quietly delete the loot a
   * kill just dropped. Sparse like `mapObjectStates`: a map with nothing on its floor has no key.
   *
   * **Writes are batched and expiry is swept lazily.** `ItemSystem` accumulates a frame's spawns
   * and records them in one `recordGroundItems` call (a loot roll is several drops in a single
   * frame), and that same write is where every map's expired records are pruned — nothing is
   * written when a drop despawns on its own, since a stale record is already inert: its remaining
   * lifetime is negative, so `spawnForChunk` skips it. A pickup *is* written back immediately
   * (`removeGroundItem`), because a record outliving the item it describes would let a refresh
   * duplicate looted gear.
   */
  groundItems: Record<string, GroundItemSave[]>;
  /**
   * The uncovered part of the full-screen map (see `MapDiscoverySave`). Empty on a fresh save, and
   * written only when the player uncovers a new cell — never per frame, since the store is IndexedDB.
   */
  mapDiscovery: MapDiscoverySave;
  activeBuffs: BuffRecord[];
  /**
   * The player's in-flight afflictions — burning, poisoned. Persisted for the opposite reason the
   * buffs are: **so they can't be escaped.** A debuff has no cure, and pausing or refreshing the
   * page must not be one either, so each record is saved with the progress it had and resumes on
   * load. Written on structural change only, exactly like `activeBuffs`.
   */
  activeDebuffs: DebuffRecord[];
  /**
   * Story scenes the player has watched all the way through, keyed by `StorySceneId`. Sparse
   * like `defeatedBosses`: absence means "never played", so a fresh save starts empty and
   * nothing is written until a scene actually finishes.
   *
   * **Recorded when the player chooses to be done** — reaching the last slide or pressing Skip,
   * which are the same intent. An *interrupted* scene is deliberately not recorded: refreshing
   * mid-conversation replays it intact rather than leaving it half-consumed. See
   * `markSceneComplete`'s single call site.
   */
  completedScenes: Record<string, boolean>;
  /**
   * Progression collectibles the player has found, keyed by `ItemId` — see
   * `ItemMetadata._collectible`. Sparse like `completedScenes`: absence means "not found".
   *
   * **This is where an unlock lives, and deliberately not the inventory.** A collectible has no
   * slot, no stack and no drop, so a gate that read `hasItem` could be undone by a full bag or a
   * chest deposit; reading a flag here cannot. Written once per collectible, by `collectItem`.
   *
   * Every read goes through `hasCollected` because the field is **absent in an older save** —
   * there is no persist `version` and no `migrate` (see the store docblock), so tolerating
   * `undefined` is the migration.
   */
  collectedItems: Record<string, boolean>;
  /**
   * The scene currently on screen, or null. Persisted purely so a refresh mid-cutscene resumes
   * it: an interrupted scene is *not* in `completedScenes` (that only records reaching the end
   * or skipping), so without this a collectible's one-time reward could be lost to a reload.
   *
   * Checked against `isSceneComplete` before being acted on at boot, which is what stops a stale
   * id — written by a build that crashed before clearing it — replaying a scene forever.
   */
  pendingSceneId: string | null;
  modifyHealth: (amount: number) => void;
  /**
   * Adds to (or drains from) the hunger meter, clamped into `0..maxHunger` — the mirror of
   * `modifyHealth`, and the only way the field is written.
   *
   * Called with a fraction of a point every frame by the drain and with a whole `hungerRestore`
   * by the consume path, so it deliberately does no rounding: the bar reads a fraction and the
   * accumulated drain would otherwise floor to zero every frame and never move.
   */
  modifyHunger: (amount: number) => void;
  addToInventory: (itemId: string, quantity?: number) => boolean;
  removeFromInventory: (itemId: string, quantity?: number) => boolean;
  removeFromInventoryAt: (index: number, quantity?: number) => boolean;
  getItemCount: (itemId: string) => number;
  hasItem: (itemId: string) => boolean;
  /**
   * Spends one of `itemId`. `slotIndex` names *which* stack when the caller has one under a
   * cursor, so draining the highlighted stack can't quietly decrement a different one; the
   * slot bar omits it and takes the first stack found.
   */
  consumeItem: (itemId: string, slotIndex?: number) => boolean;
  dropAllDroppable: () => void;
  resetInventoryDev: () => void;
  updatePosition: (coords: { x: number; y: number }) => void;
  setCurrentMap: (mapId: string) => void;
  setTimeOfDay: (t: number) => void;
  equipToSlot: (itemId: string) => void;
  autoEquipToSlot: (itemId: string) => boolean;
  unequipSlot: (slotIndex: number) => void;
  equipHeadgear: (itemId: string) => void;
  unequipHeadgear: () => void;
  equipArmor: (itemId: string) => void;
  unequipArmor: () => void;
  equipShoes: (itemId: string) => void;
  unequipShoes: () => void;
  equipBackpack: (itemId: string) => boolean;
  unequipBackpack: () => InventorySlot[] | null;
  evictInventoryOverflow: () => InventorySlot[];
  moveItemToEnd: (itemId: string) => void;
  sortInventory: () => void;
  getInventoryCapacity: () => number;
  cycleActiveSlot: (direction: -1 | 1) => void;
  getEquippedDamage: () => number;
  getPlayerSpeed: () => number;
  getPlayerSprintSpeed: () => number;
  getPlayerMaxHealth: () => number;
  getArmorMultiplier: (stat: StatMultiplier) => number;
  setActiveBuffs: (buffs: BuffRecord[]) => void;
  setActiveDebuffs: (debuffs: DebuffRecord[]) => void;
  markLocationVisited: (mapId: string) => void;
  markPassageTraversed: (fromMapId: string, toMapId: string) => void;
  isPassageTraversed: (mapIdA: string, mapIdB: string) => boolean;
  setMapDiscovery: (discovery: MapDiscoverySave) => void;
  isLocationVisited: (mapId: string) => boolean;
  placeObject: (obj: PlacedObject) => void;
  removeObject: (mapId: string, tileX: number, tileY: number) => void;
  getPlacedObjectsForMap: (mapId: string) => PlacedObject[];
  recordGroundItems: (mapId: string, items: GroundItemSave[]) => void;
  removeGroundItem: (mapId: string, id: string) => void;
  getGroundItemsForMap: (mapId: string) => GroundItemSave[];
  damageMapObject: (mapId: string, entityId: string, damage: number, maxDurability: number) => MapObjectState;
  getMapObjectState: (mapId: string, entityId: string) => MapObjectState;
  /** A chest's stored grid, or null when it has never been opened — see `chestContents`. */
  getChestContents: (mapId: string, chestId: string) => InventoryGrid | null;
  /** Writes a chest's first-open loot roll. Does nothing if it already has an entry. */
  initChestContents: (mapId: string, chestId: string, contents: InventoryGrid) => void;
  takeFromChest: (mapId: string, chestId: string, index: number, quantity: number) => number;
  depositToChest: (mapId: string, chestId: string, chestSlots: number, invIndex: number, quantity: number) => number;
  setMasterVolume: (v: number) => void;
  setMusicEnabled: (v: boolean) => void;
  setScreenShake: (v: boolean) => void;
  recordBossDefeated: (bossId: string) => void;
  isBossDefeated: (bossId: string) => boolean;
  /**
   * Appends `type` to `discoveredEnemies` on its first kill; a no-op on every kill after, so the
   * store is written once per type. Called only from `EnemySystem.damageEnemy`'s kill path.
   */
  recordEnemyKill: (type: EnemyType) => void;
  setBossHealth: (bossId: string, health: number) => void;
  getBossHealth: (bossId: string) => number | null;
  markSceneComplete: (sceneId: string) => void;
  isSceneComplete: (sceneId: string) => boolean;
  setPendingScene: (sceneId: string | null) => void;
  /**
   * Records a collectible as found. Idempotent, and returns whether this call was the *first*
   * time — which is what the caller uses to decide whether to play the unlock cutscene, so a
   * second copy of the same item is silently free.
   */
  collectItem: (itemId: string) => boolean;
  hasCollected: (itemId: string) => boolean;
  tameDog: (dog: DogSave) => boolean;
  removeDog: (id: string) => void;
  getTamedDogs: () => DogSave[];
  touchSaveTimestamp: () => void;
  clearSave: () => void;
  replaceSave: (snapshot: SaveSnapshot) => void;
}

/** The live world clock behind `worldClock`, advanced every simulated tick. Runtime only. */
let worldClockRuntime = 0;

/** Seconds of live world simulation, for stamping and aging ground items. */
export function getWorldClock(): number {
  return worldClockRuntime;
}

/** Advances the world clock. Only `advanceWorldTime` (FixedStep.ts) calls this. */
export function advanceWorldClock(dt: number): void {
  worldClockRuntime += dt;
}

/** The last item ID successfully added to the inventory. Not persisted; resets on page load. */
export let lastPickedUpItemId: string | null = null;

/**
 * How many of each item the player has deposited into each chest, keyed `map/chest/item` — so
 * taking it back out is never a first collection for the AI contract. Runtime only and never
 * persisted; cleared with the save.
 */
const depositedToChests = new Map<string, number>();

const depositKey = (mapId: string, chestId: string, itemId: string) => `${mapId}/${chestId}/${itemId}`;

/**
 * Reports a chest → inventory transfer as the contract's `item_picked_up`. The player's own
 * deposits come back out first and are not first collections; anything beyond them is the chest's
 * own loot. A take that spans both is reported as one event of each.
 */
function reportChestTake(mapId: string, chestId: string, itemId: string, count: number) {
  const key = depositKey(mapId, chestId, itemId);
  const returned = Math.min(depositedToChests.get(key) ?? 0, count);
  const report = (n: number, first: boolean) => emit(ContractEventType.ITEM_PICKED_UP, {
    item_id: itemId, count: n, item_category: itemContractCategoryOf(itemId), source: PickupSource.CHEST, first_collection: first,
  });
  if (returned > 0) {
    depositedToChests.set(key, (depositedToChests.get(key) ?? 0) - returned);
    report(returned, false);
  }
  if (count > returned) report(count - returned, true);
}

/**
 * Plays the find-it cutscene for a freshly-acquired item — a collectible's unlock, or a
 * Legendary weapon's fanfare.
 *
 * Injected rather than imported: the scene is rendered by `StoryDirector`, which lives in `ui/`
 * and reaches back into this store — importing it here would close that cycle and drag the DOM
 * into a module the tests load headless. So the store stays the authority on *what was found*
 * and knows nothing about how it is announced. Null until `index.ts` registers it, which is also
 * the correct behaviour in a test: collecting records the flag and shows nothing.
 */
let itemCutsceneHandler: ((sceneId: StorySceneId) => void) | null = null;

/** Wired once, from `index.ts`, after the overlays exist. See `itemCutsceneHandler`. */
export function setItemCutsceneHandler(fn: (sceneId: StorySceneId) => void): void {
  itemCutsceneHandler = fn;
}

export const gameStore = createStore<GameState>()(
  persist(
    (set, get) => {
      /**
       * Recomputes the max-HP ceiling from the currently worn gear and clamps current
       * health down into it. Current health is only ever clamped down, never topped up,
       * so a gear change can't act as a free heal.
       */
      const reclampHealthToGear = () => {
        const maxHealth = get().getPlayerMaxHealth();
        set({ maxHealth, health: Math.min(get().health, maxHealth) });
      };

      /**
       * The whole of what finding a collectible does: record it, and — only the first time —
       * announce it. One helper so both transfer paths into the inventory behave identically,
       * and so "what happens when you find one" is a single place to extend.
       */
      const collectCollectible = (itemId: string) => {
        if (!get().collectItem(itemId)) return;
        announceFound(itemId);
      };

      /**
       * Plays this item's find-it cutscene, if it declares one. Called from every path that puts
       * an item in the player's hands, and safe to call from all of them: `StoryDirector` refuses
       * a scene already in `completedScenes`, so the "once, ever" rule is not this function's job
       * and a second Desert Eagle announces nothing.
       *
       * Unlike `collectCollectible` it records no flag of its own — a weapon is an ordinary item
       * that happens to have a ceremony, and giving it a second bookkeeping field would be a
       * `collectedItems` entry for something that lives in the bag.
       */
      const announceFound = (itemId: string) => {
        const sceneId = getItemCutscene(itemId);
        if (sceneId) itemCutsceneHandler?.(sceneId);
      };

      return {
      ...freshStartState(),

      modifyHealth: (amount) =>
        set((state) => ({
          health: Math.min(state.maxHealth, Math.max(0, state.health + amount)),
        })),

      modifyHunger: (amount) =>
        set((state) => ({
          hunger: Math.min(state.maxHunger, Math.max(0, state.hunger + amount)),
        })),

      addToInventory: (itemId, quantity = 1) => {
        const def = ITEM_REGISTRY[itemId];
        if (!def) return false;

        // A collectible is redirected here rather than at each pickup site, because *this* is what
        // "acquiring an item" means to every caller — the ground pickup, a chest transfer and
        // taking a placed object back all reach it. Reporting success is what makes the pickup
        // read normally: the ground item is removed, the sound plays, the bag is untouched.
        // Quantity is dropped on purpose; a collectible has no count.
        if (isCollectible(itemId)) {
          collectCollectible(itemId);
          return true;
        }

        const state = get();
        const inv = [...state.inventory];
        const capacity = state.getInventoryCapacity();

        // A pickup is the one thing that refills the holes consuming and dropping leave
        // behind — see `InventoryGrid`. Returns -1 when the grid is full.
        const claimFreeSlot = (): number => {
          const hole = inv.indexOf(null);
          if (hole !== -1) return hole;
          if (inv.length >= capacity) return -1;
          inv.push(null);
          return inv.length - 1;
        };

        if (def.stackable) {
          let remaining = quantity;
          for (const slot of inv) {
            if (slot?.itemId !== itemId) continue;
            const space = def.maxStack - slot.quantity;
            if (space <= 0) continue;
            const add = Math.min(remaining, space);
            slot.quantity += add;
            remaining -= add;
            if (remaining <= 0) break;
          }
          while (remaining > 0) {
            const target = claimFreeSlot();
            if (target === -1) {
              set({ inventory: inv });
              return false;
            }
            const add = Math.min(remaining, def.maxStack);
            inv[target] = { itemId, quantity: add };
            remaining -= add;
          }
          set({ inventory: inv });
          lastPickedUpItemId = itemId;
          announceFound(itemId);
          return true;
        } else {
          const target = claimFreeSlot();
          if (target === -1) return false;
          inv[target] = { itemId, quantity: 1 };
          set({ inventory: inv });
          lastPickedUpItemId = itemId;
          announceFound(itemId);
          return true;
        }
      },

      removeFromInventory: (itemId, quantity = 1) => {
        const idx = get().inventory.findIndex((s) => s?.itemId === itemId);
        if (idx === -1) return false;
        return get().removeFromInventoryAt(idx, quantity);
      },

      /**
       * Spends from one named slot. An emptied slot becomes a hole rather than being
       * spliced out, so every stack to its right keeps its cell — see `InventoryGrid`.
       */
      removeFromInventoryAt: (index, quantity = 1) => {
        const state = get();
        const inv = [...state.inventory];
        const slot = inv[index];
        if (index < 0 || !slot) return false;

        const remaining = slot.quantity - quantity;
        inv[index] = remaining > 0 ? { ...slot, quantity: remaining } : null;
        set({ inventory: inv });
        return true;
      },

      getItemCount: (itemId) => {
        const state = get();
        let count = 0;
        for (const slot of state.inventory) {
          if (slot?.itemId === itemId) count += slot.quantity;
        }
        return count;
      },

      hasItem: (itemId) => {
        return get().inventory.some((s) => s?.itemId === itemId);
      },

      consumeItem: (itemId, slotIndex) => {
        // Only honour the index when it really holds the item asked for — a stale cursor
        // must fall back to the by-id search rather than draining the wrong stack.
        if (slotIndex !== undefined && get().inventory[slotIndex]?.itemId === itemId) {
          return get().removeFromInventoryAt(slotIndex, 1);
        }
        return get().removeFromInventory(itemId, 1);
      },

      dropAllDroppable: () => {
        const state = get();
        // Dropped slots become holes, so whatever is kept (the crowbar and friends) stays
        // in the cell the player last saw it in.
        const kept = state.inventory.map((s) => {
          if (!s) return null;
          const def = ITEM_REGISTRY[s.itemId];
          return def && !def.droppable ? s : null;
        });
        const updates: Partial<GameState> = { inventory: kept };
        // The pack itself is dropped on death, so capacity falls back to the base slots.
        if (state.equippedBackpack) {
          const backpackDef = ITEM_REGISTRY[state.equippedBackpack];
          if (backpackDef?.droppable) updates.equippedBackpack = null;
        }
        if (state.equippedHeadgear && ITEM_REGISTRY[state.equippedHeadgear]?.droppable) {
          updates.equippedHeadgear = null;
        }
        if (state.equippedArmor && ITEM_REGISTRY[state.equippedArmor]?.droppable) {
          updates.equippedArmor = null;
        }
        if (state.equippedShoes && ITEM_REGISTRY[state.equippedShoes]?.droppable) {
          updates.equippedShoes = null;
        }
        set(updates);
        // Losing gear can lower the HP ceiling; recompute from whatever is still worn.
        reclampHealthToGear();
      },

      resetInventoryDev: () => {
        const defaults = freshDefaultState();
        set({
          inventory: defaults.inventory,
          equippedSlots: defaults.equippedSlots,
          equippedHeadgear: defaults.equippedHeadgear,
          equippedArmor: defaults.equippedArmor,
          equippedShoes: defaults.equippedShoes,
          equippedBackpack: defaults.equippedBackpack,
          maxHealth: defaults.maxHealth,
        });
      },

      updatePosition: (coords) => set({ playerPosition: coords }),

      setCurrentMap: (mapId) => set({ currentMap: mapId }),

      /** Called only by `LightingSystem`, on a bucket boundary — never per frame. */
      setTimeOfDay: (t) => set({ timeOfDay: t, worldClock: worldClockRuntime }),

      equipToSlot: (itemId) => {
        const state = get();
        const slots = [...state.equippedSlots];
        // Remove from any existing slot first (move semantics)
        for (let i = 0; i < slots.length; i++) {
          if (slots[i] === itemId) slots[i] = null;
        }
        slots[state.activeSlotIndex] = itemId;
        set({ equippedSlots: slots });
      },

      /**
       * Gives a just-acquired item a free slot so early-game pickups are usable without a
       * trip through the inventory. Gear goes to its own equipment slot when that slot is
       * empty; everything else goes to the slot bar. There it prefers the active slot when it's empty —
       * that makes the pickup immediately usable — otherwise the first empty slot.
       * Returns false (leaving the bar alone) when the bar is full, when the item is
       * already on it, or when it isn't slot-bar material. Never displaces an equipped
       * item, so it can't take a weapon out of the player's hands mid-fight.
       */
      autoEquipToSlot: (itemId) => {
        const state = get();
        // Gear has its own slot; fill it only while it's empty, so a pickup never
        // silently swaps out armor the player chose to wear.
        const equipType = ITEM_REGISTRY[itemId]?.metadata?._equipType;
        if (equipType) {
          if (equipType === EquipType.HEADGEAR && !state.equippedHeadgear) {
            state.equipHeadgear(itemId);
            return true;
          }
          if (equipType === EquipType.VEST && !state.equippedArmor) {
            state.equipArmor(itemId);
            return true;
          }
          if (equipType === EquipType.BOOTS && !state.equippedShoes) {
            state.equipShoes(itemId);
            return true;
          }
          if (equipType === EquipType.BACKPACK && !state.equippedBackpack) {
            return state.equipBackpack(itemId);
          }
          return false;
        }
        if (!isSlotBarItem(itemId)) return false;
        if (state.equippedSlots.includes(itemId)) return false;
        const target = state.equippedSlots[state.activeSlotIndex] === null
          ? state.activeSlotIndex
          : state.equippedSlots.indexOf(null);
        if (target === -1) return false;
        const slots = [...state.equippedSlots];
        slots[target] = itemId;
        set({ equippedSlots: slots });
        return true;
      },

      unequipSlot: (slotIndex) => {
        const state = get();
        const slots = [...state.equippedSlots];
        slots[slotIndex] = null;
        set({ equippedSlots: slots });
      },

      /**
       * Equips headgear into the head slot. Same shape as `equipArmor` — one action per gear
       * slot, so a mask can't displace a vest (and vice versa); every slot stacks.
       */
      equipHeadgear: (itemId) => {
        const def = ITEM_REGISTRY[itemId];
        if (def?.metadata?._equipType !== EquipType.HEADGEAR) return;
        set({ equippedHeadgear: itemId });
        reclampHealthToGear();
      },

      unequipHeadgear: () => {
        const state = get();
        if (!state.equippedHeadgear) return;
        set({ equippedHeadgear: null });
        reclampHealthToGear();
      },

      equipArmor: (itemId) => {
        const def = ITEM_REGISTRY[itemId];
        if (def?.metadata?._equipType !== EquipType.VEST) return;
        // Commit the armor first so `getPlayerMaxHealth` sees it, then resize max HP from
        // the newly worn armor. Current health is only ever clamped down, never topped up,
        // so swapping into roomier armor doesn't act as a free heal.
        set({ equippedArmor: itemId });
        reclampHealthToGear();
      },

      /**
       * Equips footwear into the shoe slot. Separate from `equipArmor` so a pair of boots
       * can't displace body armor (and vice versa); the two slots stack.
       */
      equipShoes: (itemId) => {
        const def = ITEM_REGISTRY[itemId];
        if (def?.metadata?._equipType !== EquipType.BOOTS) return;
        set({ equippedShoes: itemId });
        reclampHealthToGear();
      },

      unequipShoes: () => {
        const state = get();
        if (!state.equippedShoes) return;
        set({ equippedShoes: null });
        reclampHealthToGear();
      },

      /**
       * Equips a backpack, widening the inventory to its `inventorySize`. Only one is
       * worn at a time; equipping a second simply replaces the first.
       */
      equipBackpack: (itemId) => {
        const def = ITEM_REGISTRY[itemId];
        if (def?.metadata?._equipType !== EquipType.BACKPACK) return false;
        set({ equippedBackpack: itemId });
        return true;
      },

      /**
       * Takes the backpack off, shrinking capacity back to BASE_INVENTORY_SLOTS. Anything
       * that no longer fits is evicted and handed back to the caller, whose job it is to
       * put those slots on the ground — the player has no storage, so silently keeping
       * them would leave items in slots the grid can't show.
       *
       * Returns null when no backpack was worn.
       */
      unequipBackpack: () => {
        const state = get();
        if (!state.equippedBackpack) return null;
        set({ equippedBackpack: null });
        return get().evictInventoryOverflow();
      },

      /**
       * Trims the inventory down to the current capacity, removing from the last slot
       * backwards, and returns the removed slots in removal order (last slot first).
       * Called whenever capacity shrinks; a no-op returning `[]` when it already fits.
       *
       * The worn backpack is skipped over — evicting the very pack that grants the
       * capacity would cascade into another shrink.
       */
      evictInventoryOverflow: () => {
        const state = get();
        const capacity = state.getInventoryCapacity();
        if (state.inventory.length <= capacity) return [];
        const inv = [...state.inventory];
        const evicted: InventorySlot[] = [];
        // Empty slots go first — losing one costs the player nothing, so a grid with holes
        // shrinks without dropping anything on the ground.
        for (let i = inv.length - 1; i >= 0 && inv.length > capacity; i--) {
          if (inv[i] === null) inv.splice(i, 1);
        }
        for (let i = inv.length - 1; i >= 0 && inv.length > capacity; i--) {
          const slot = inv[i]!;
          if (slot.itemId === state.equippedBackpack) continue;
          evicted.push(slot);
          inv.splice(i, 1);
        }
        set({ inventory: inv });
        return evicted;
      },

      /**
       * Relocates every stack of `itemId` to the back of the grid, filling from just past the last
       * occupied slot.
       *
       * Exists for unequipping: an item taken out of a slot has to reappear *somewhere* in the
       * grid, and reappearing at the index it silently kept while it was equipped puts it back in
       * the middle of the pack — where the player, who has not seen it there for a while, will not
       * look for it. The back of the grid is where a thing you just put down belongs.
       *
       * Deliberately the opposite of `addToInventory`, which fills the first hole: that is right
       * for a pickup, which should be compact, and wrong here, where "it went back to the end" is
       * the whole point. Holes it leaves behind stay holes — this is a positional grid.
       *
       * A no-op when there is nowhere past the last occupied slot to put it, so a full inventory
       * leaves the item exactly where it was rather than dropping it.
       */
      moveItemToEnd: (itemId) => {
        const state = get();
        const capacity = state.getInventoryCapacity();
        const inv = [...state.inventory];
        const moved: InventorySlot[] = [];
        for (let i = 0; i < inv.length; i++) {
          if (inv[i]?.itemId === itemId) {
            moved.push(inv[i]!);
            inv[i] = null;
          }
        }
        if (moved.length === 0) return;

        let lastFilled = -1;
        for (let i = 0; i < inv.length; i++) if (inv[i]) lastFilled = i;

        let cursor = lastFilled + 1;
        const placed: InventorySlot[] = [];
        for (const slot of moved) {
          // The array is allowed to grow up to capacity — a grid shorter than the backpack's
          // size still owns those slots, it just hasn't written to them yet.
          while (cursor < capacity && cursor < inv.length && inv[cursor]) cursor++;
          if (cursor >= capacity) break;
          if (cursor >= inv.length) inv.length = cursor + 1;
          inv[cursor] = slot;
          placed.push(slot);
          cursor++;
        }
        // Nowhere to put them: leave the grid untouched rather than losing anything.
        if (placed.length !== moved.length) return;
        // Trailing holes the move opened up are normalized away, so the array stays the tidy
        // "slots up to the last item" shape the rest of the store expects.
        while (inv.length > 0 && inv[inv.length - 1] === null) inv.pop();
        set({ inventory: inv });
      },

      /**
       * One-time tidy of the whole grid: category, then rarity, then quantity — the first
       * ascending (see `CATEGORY_SORT_ORDER`), the other two descending, so the best and
       * biggest of each kind sit at the front of their run.
       *
       * **The only thing besides `addToInventory` that compacts the grid, and it compacts it
       * completely**: every `null` hole is closed rather than preserved. That is the deliberate
       * exception to the positional-grid rule in AGENTS.md — the player asked for it, so nothing
       * is sliding under the cursor unbidden. The whole array is written back through the store
       * rather than spliced in place.
       *
       * Equipped items are sorted along with everything else. They still live at their own index
       * here — equipping only changes where an item is *drawn* — so leaving them out would mean
       * either holes or a grid whose order changes again the moment something is unequipped.
       * Slot and armor references are by item id, so none of them can be invalidated by a move.
       *
       * `sort` is stable, so items matching on all three keys keep their relative order.
       */
      sortInventory: () => {
        const items = get().inventory.filter((slot): slot is InventorySlot => slot !== null);
        items.sort((a, b) => {
          // Defaulted rather than asserted: an id from an older save with no definition still has
          // to land somewhere rather than sorting as NaN and scrambling the run around it.
          const defA = ITEM_REGISTRY[a.itemId];
          const defB = ITEM_REGISTRY[b.itemId];
          const byCategory = CATEGORY_SORT_ORDER[defA?.category ?? ItemCategory.MISC]
            - CATEGORY_SORT_ORDER[defB?.category ?? ItemCategory.MISC];
          if (byCategory !== 0) return byCategory;
          const rarityA = RARITY_SORT_ORDER[defA.metadata?._rarity ?? Rarity.COMMON];
          const rarityB = RARITY_SORT_ORDER[defB.metadata?._rarity ?? Rarity.COMMON];
          if (rarityA !== rarityB) return rarityB - rarityA;
          return b.quantity - a.quantity;
        });
        set({ inventory: items });
      },

      /** Current inventory slot cap: the worn backpack's size, or the bare-handed base. */
      getInventoryCapacity: () => {
        const { equippedBackpack } = get();
        if (!equippedBackpack) return BASE_INVENTORY_SLOTS;
        const def = ITEM_REGISTRY[equippedBackpack];
        return def?.metadata?.inventorySize ?? BASE_INVENTORY_SLOTS;
      },

      unequipArmor: () => {
        const state = get();
        if (!state.equippedArmor) return;
        set({ equippedArmor: null });
        // Bare-handed max HP is the unmodified base; clamp current health into it so
        // taking off health-granting armor can't leave the player above their ceiling.
        reclampHealthToGear();
      },

      cycleActiveSlot: (direction) => {
        const state = get();
        let next = state.activeSlotIndex + direction;
        if (next < 0) next = WEAPON_SLOT_COUNT - 1;
        if (next > WEAPON_SLOT_COUNT - 1) next = 0;
        set({ activeSlotIndex: next });
      },

      /**
       * The combined multiplier the worn gear applies to a stat, or 1 when nothing
       * relevant is worn. The armor and shoe slots stack multiplicatively. Gear whose item
       * has fallen out of the inventory counts as unequipped — the same rule the HUD and
       * the armor sprite sync already use.
       */
      getArmorMultiplier: (stat) => {
        const state = get();
        return wornGear(state).reduce(
          (product, itemId) => product * getStatMultiplier(itemId, stat),
          NEUTRAL_MULTIPLIER,
        );
      },

      /**
       * Persists the player's buff set. Called only from `PlayerBuffs.ts`, on a structural
       * change — never per frame.
       */
      setActiveBuffs: (buffs) => set({ activeBuffs: buffs }),

      /** Persists the player's afflictions. Called only from `PlayerBuffs.ts`, on a change. */
      setActiveDebuffs: (debuffs) => set({ activeDebuffs: debuffs }),

      getEquippedDamage: () => {
        const state = get();
        const equipped = state.equippedSlots[state.activeSlotIndex];
        const base = (() => {
          if (!equipped) return PLAYER_STATS.damage;
          const def = ITEM_REGISTRY[equipped];
          if (!def || !def.metadata?.attackStat) return PLAYER_STATS.damage;
          if (!state.inventory.some((s) => s?.itemId === equipped)) return PLAYER_STATS.damage;
          return def.metadata.attackStat;
        })();
        // A STRENGTH buff lands here, multiplicative with the gear bonus, and this is the whole
        // wiring — one term.
        //
        // It is also, deliberately, the *narrow* insertion point: bullets and explosives take
        // their damage from the weapon's or the throwable's own metadata in CombatSystem and
        // ThrowableSystem, not from the player attack stat, so applying the buff here gives
        // "strength affects melee only" for free rather than by an exclusion list. It looks like
        // an oversight otherwise — it isn't.
        return base
          * state.getArmorMultiplier(StatMultiplier.ATTACK)
          * playerBuffs.multiplier(StatMultiplier.ATTACK);
      },

      getPlayerSpeed: () => {
        const state = get();
        // Gear and buffs stack multiplicatively rather than one overriding the other, so a speed
        // buff adds to the crocs instead of replacing them. Written generically over
        // `StatMultiplier` so it is the same one term for every present and future buff.
        return PLAYER_STATS.speed
          * state.getArmorMultiplier(StatMultiplier.SPEED)
          * playerBuffs.multiplier(StatMultiplier.SPEED)
          // A slowing affliction means the same thing on the player as on an enemy.
          * playerDebuffs.multiplier(StatMultiplier.SPEED);
      },

      /**
       * Sprint speed — the walk speed above, multiplied. Composed here rather than in
       * PlayerSystem so the one place that knows how equipment and sprint stack is the
       * same place that already knows how equipment stacks.
       */
      getPlayerSprintSpeed: () => {
        const state = get();
        return state.getPlayerSpeed() * PLAYER_SPRINT.speedMultiplier;
      },

      /**
       * Max HP from the worn gear: the health multiplier applied to the base, plus any
       * legacy flat `healthBoost` on top. Both are supported because `healthBoost` was
       * the original spelling and may still sit in a persisted save's armor.
       */
      /*
       * Note there is no buff term here, unlike `getPlayerSpeed` and `getEquippedDamage`.
       * `maxHealth` is *stored* on the state and recomputed only when gear changes, so a timed
       * `StatMultiplier.HEALTH` buff wouldn't take effect until the next armor swap, and on
       * expiry current health would be left sitting above the ceiling. A health buff needs an
       * explicit reclamp on apply and on expire — see `BuffType.HEALTH`, which is inert for
       * exactly this reason.
       */
      getPlayerMaxHealth: () => {
        const state = get();
        const scaled = PLAYER_STATS.health * state.getArmorMultiplier(StatMultiplier.HEALTH);
        const boost = wornGear(state).reduce(
          (sum, itemId) => sum + (ITEM_REGISTRY[itemId]?.metadata?.healthBoost ?? 0),
          0,
        );
        return Math.round(scaled + boost);
      },

      markLocationVisited: (mapId) => {
        set((state) => ({
          visitedLocations: { ...state.visitedLocations, [mapId]: true },
        }));
      },

      isLocationVisited: (mapId) => {
        return !!get().visitedLocations[mapId];
      },

      markPassageTraversed: (fromMapId, toMapId) => {
        const key = passageKey(fromMapId, toMapId);
        // Written only on a first traversal — the store is IndexedDB.
        if (get().traversedPassages[key]) return;
        set((state) => ({ traversedPassages: { ...state.traversedPassages, [key]: true } }));
      },

      isPassageTraversed: (mapIdA, mapIdB) => {
        return !!get().traversedPassages[passageKey(mapIdA, mapIdB)];
      },

      /** Called only by `MapDiscovery`, when a reveal uncovers at least one new cell. */
      setMapDiscovery: (discovery) => set({ mapDiscovery: discovery }),


      placeObject: (obj) => {
        set((state) => ({
          placedObjects: {
            ...state.placedObjects,
            [obj.mapId]: [...(state.placedObjects[obj.mapId] ?? []), obj],
          },
        }));
      },

      removeObject: (mapId, tileX, tileY) => {
        set((state) => ({
          placedObjects: {
            ...state.placedObjects,
            [mapId]: (state.placedObjects[mapId] ?? []).filter(
              (o) => !(o.tileX === tileX && o.tileY === tileY)
            ),
          },
        }));
      },

      getPlacedObjectsForMap: (mapId) => {
        return get().placedObjects[mapId] ?? [];
      },

      /**
       * Appends a batch of fresh drops to a map's floor, and takes the opportunity to sweep every
       * map's expired records in the same write — the one and only cleanup pass, so a despawn
       * never has to touch IndexedDB. A map left with nothing loses its key rather than keeping
       * an empty array around.
       */
      recordGroundItems: (mapId, items) => {
        if (items.length === 0) return;
        const now = worldClockRuntime;
        const cutoff = now - GROUND_ITEM_LIFETIME;
        const swept: Record<string, GroundItemSave[]> = {};
        const existing = get().groundItems;
        for (const id of Object.keys(existing)) {
          // A collectible is exempt from the sweep, and from the countdown in `GroundItem` that
          // mirrors it: losing a one-time unlock to a 30s timer would be unrecoverable, so one
          // lying on the floor waits indefinitely. A stamp ahead of the clock (a pre-world-clock
          // `Date.now()` one, or a clock resumed behind) is pulled back to now: spawned just now.
          const kept = existing[id]
            .filter((it) => it.spawnedAt > cutoff || isCollectible(it.itemId))
            .map((it) => (it.spawnedAt > now ? { ...it, spawnedAt: now } : it));
          if (kept.length > 0) swept[id] = kept;
        }
        swept[mapId] = [...(swept[mapId] ?? []), ...items];
        set({ groundItems: swept, worldClock: now });
      },

      removeGroundItem: (mapId, id) => {
        const state = get();
        const forMap = state.groundItems[mapId];
        if (!forMap) return;
        const kept = forMap.filter((it) => it.id !== id);
        if (kept.length === forMap.length) return;
        const next = { ...state.groundItems };
        if (kept.length > 0) next[mapId] = kept;
        else delete next[mapId];
        set({ groundItems: next });
      },

      getGroundItemsForMap: (mapId) => get().groundItems[mapId] ?? [],

      damageMapObject: (mapId, entityId, damage, maxDurability) => {
        const state = get();
        const current = state.mapObjectDurabilities[mapId]?.[entityId] ?? maxDurability;
        const remaining = Math.max(0, current - damage);
        let newState: MapObjectState;
        if (remaining <= 0) {
          newState = MapObjectState.DESTROYED;
        } else if (remaining <= maxDurability * DAMAGED_DURABILITY_THRESHOLD) {
          newState = MapObjectState.DAMAGED;
        } else {
          newState = MapObjectState.INTACT;
        }
        set({
          mapObjectDurabilities: {
            ...state.mapObjectDurabilities,
            [mapId]: { ...state.mapObjectDurabilities[mapId], [entityId]: remaining },
          },
          mapObjectStates: {
            ...state.mapObjectStates,
            [mapId]: { ...state.mapObjectStates[mapId], [entityId]: newState },
          },
        });
        return newState;
      },

      getMapObjectState: (mapId, entityId) => {
        return get().mapObjectStates[mapId]?.[entityId] ?? MapObjectState.INTACT;
      },

      getChestContents: (mapId, chestId) => get().chestContents[mapId]?.[chestId] ?? null,

      /**
       * Seeds a chest from its loot roll, once. The guard is what makes the roll unrepeatable:
       * every later open finds an entry and leaves it alone, so a chest the player emptied stays
       * empty instead of restocking itself.
       */
      initChestContents: (mapId, chestId, contents) => {
        const state = get();
        if (state.chestContents[mapId]?.[chestId]) return;
        set({
          chestContents: {
            ...state.chestContents,
            [mapId]: { ...state.chestContents[mapId], [chestId]: contents },
          },
        });
      },

      /**
       * Moves up to `quantity` from one chest slot into the player's inventory, and reports how
       * much moved — 0 when nothing fit, which is the caller's cue to warn rather than to retry.
       *
       * Both grids are written in **one** `set`, so a transfer can never be observed half-applied.
       * The chest slot it drains becomes a `null` hole rather than being spliced out: the stacks
       * either side of it keep their cells, so nothing slides under the cursor mid-transfer.
       */
      takeFromChest: (mapId, chestId, index, quantity) => {
        const state = get();
        const chest = state.chestContents[mapId]?.[chestId];
        const source = chest?.[index];
        if (!source) return 0;

        const move = Math.min(quantity, source.quantity);

        // A chest may *hold* a collectible; taking one out of it doesn't fill a slot. So the grid
        // is left alone and the chest cell drains as normal — the transfer still "moved" what the
        // caller asked for, which is what keeps the overlay's warning for a genuinely failed
        // transfer meaningful.
        if (isCollectible(source.itemId)) {
          const nextChest = [...chest];
          const left = source.quantity - move;
          nextChest[index] = left > 0 ? { ...source, quantity: left } : null;
          set({
            chestContents: {
              ...state.chestContents,
              [mapId]: { ...state.chestContents[mapId], [chestId]: nextChest },
            },
          });
          collectCollectible(source.itemId);
          reportChestTake(mapId, chestId, source.itemId, move);
          return move;
        }

        const { grid: inventory, placed } = placeIntoGrid(
          state.inventory, state.getInventoryCapacity(), source.itemId, move,
        );
        if (placed <= 0) return 0;

        const nextChest = [...chest];
        const left = source.quantity - placed;
        nextChest[index] = left > 0 ? { ...source, quantity: left } : null;

        set({
          inventory,
          chestContents: {
            ...state.chestContents,
            [mapId]: { ...state.chestContents[mapId], [chestId]: nextChest },
          },
        });
        // Scrolls the inventory grid to wherever it landed the next time the menu opens, the same
        // way a ground pickup does — see `lastPickedUpItemId`.
        lastPickedUpItemId = source.itemId;
        // This path places into the grid itself rather than calling `addToInventory`, so the
        // fanfare has to be fired by hand here — taking a Legendary out of a chest is as much a
        // find as picking one off the floor.
        announceFound(source.itemId);
        reportChestTake(mapId, chestId, source.itemId, placed);
        return placed;
      },

      /** The mirror of `takeFromChest`: inventory slot → chest, bounded by the def's `chestSlots`. */
      depositToChest: (mapId, chestId, chestSlots, invIndex, quantity) => {
        const state = get();
        const source = state.inventory[invIndex];
        const chest = state.chestContents[mapId]?.[chestId];
        if (!source || !chest) return 0;

        const move = Math.min(quantity, source.quantity);
        const { grid: nextChest, placed } = placeIntoGrid(chest, chestSlots, source.itemId, move);
        if (placed <= 0) return 0;

        const inventory = [...state.inventory];
        const left = source.quantity - placed;
        inventory[invIndex] = left > 0 ? { ...source, quantity: left } : null;

        set({
          inventory,
          chestContents: {
            ...state.chestContents,
            [mapId]: { ...state.chestContents[mapId], [chestId]: nextChest },
          },
        });
        const key = depositKey(mapId, chestId, source.itemId);
        depositedToChests.set(key, (depositedToChests.get(key) ?? 0) + placed);
        return placed;
      },

      /**
       * Marks a boss dead forever, and drops its health entry — a defeated boss is never
       * spawned again, so a stored health value for it would only be dead weight in the save.
       *
       * Called from inside `EnemySystem.damageEnemy`'s kill path, never from a new call site,
       * so an attack added later cannot kill a boss without recording it.
       */
      recordBossDefeated: (bossId) => {
        const state = get();
        const { [bossId]: _dropped, ...remainingHealth } = state.bossHealth;
        set({
          defeatedBosses: { ...state.defeatedBosses, [bossId]: true },
          bossHealth: remainingHealth,
        });
      },

      isBossDefeated: (bossId) => get().defeatedBosses[bossId] === true,

      recordEnemyKill: (type) => {
        // `?? []` against an older save, which hydrates with the field missing entirely.
        const discovered = get().discoveredEnemies ?? [];
        if (discovered.includes(type)) return;
        set({ discoveredEnemies: [...discovered, type] });
      },

      setBossHealth: (bossId, health) => {
        const state = get();
        // Nothing to remember about a boss that is already recorded dead, and writing here
        // after the kill would resurrect a health entry `recordBossDefeated` just cleared.
        if (state.defeatedBosses[bossId]) return;
        set({ bossHealth: { ...state.bossHealth, [bossId]: health } });
      },

      /** Null when the boss has never been engaged — the caller falls back to full health. */
      getBossHealth: (bossId) => get().bossHealth[bossId] ?? null,

      /**
       * Records a story scene as watched, so it never plays again. Called from one place —
       * `StoryDirector`'s close handler, and only when the player closed on the *last* slide.
       * Bailing out early deliberately records nothing; see `completedScenes`.
       */
      markSceneComplete: (sceneId) => {
        set({ completedScenes: { ...get().completedScenes, [sceneId]: true } });
      },

      isSceneComplete: (sceneId) => get().completedScenes[sceneId] === true,

      setPendingScene: (sceneId) => set({ pendingSceneId: sceneId }),

      collectItem: (itemId) => {
        if (get().collectedItems?.[itemId] === true) return false;
        set({ collectedItems: { ...get().collectedItems, [itemId]: true } });
        return true;
      },

      // Optional-chained against an older save, which hydrates with the field missing entirely.
      hasCollected: (itemId) => get().collectedItems?.[itemId] === true,

      setMasterVolume: (v) => set({ masterVolume: Math.min(1.0, Math.max(0, v)) }),
      setMusicEnabled: (v) => set({ musicEnabled: !!v }),
      setScreenShake: (v) => set({ screenShake: v }),

      /**
       * Records a newly tamed dog. Returns false and changes nothing when the player is
       * already at `MAX_TAMED_DOGS` — this is the persistence-side half of the cap, so a
       * save can never end up holding more dogs than the game allows.
       */
      tameDog: (dog) => {
        const state = get();
        if (state.dogs.length >= MAX_TAMED_DOGS) return false;
        set({ dogs: [...state.dogs, dog] });
        return true;
      },

      removeDog: (id) => {
        set({ dogs: get().dogs.filter((d) => d.id !== id) });
      },

      getTamedDogs: () => get().dogs,

      touchSaveTimestamp: () => {
        set({ lastSaveTimestamp: Date.now() });
      },

      clearSave: () => {
        // freshDefaultState deep-copies everything mutable, so no per-field copies here.
        set(freshStartState());
        worldClockRuntime = 0;
        depositedToChests.clear();
        // The persisted `activeBuffs` is reset by the line above, but the *runtime* set is a
        // module singleton that outlives any save — so a buff drunk before "new game" would still
        // be in force in the fresh one. Cleared here rather than at each caller of clearSave, so
        // it cannot be forgotten by a new one.
        playerBuffs.clear();
        playerDebuffs.clear();
      },

      /**
       * Overwrites every persisted field from an imported save. The snapshot is
       * expected to already be merged against DEFAULT_GAME_STATE (see
       * saveTransfer.ts), so this trusts it and does no validation of its own.
       */
      replaceSave: (snapshot) => {
        // Slot reconciliation happens here rather than in saveTransfer's merge, which
        // replaces arrays wholesale and so can't resize one against WEAPON_SLOT_COUNT.
        set({
          ...snapshot,
          ...normalizeSlots(snapshot.equippedSlots, snapshot.activeSlotIndex),
        });
        worldClockRuntime = snapshot.worldClock;
        // Same reasoning as `clearSave`: the runtime buff set is not part of the state object, so
        // an import has to push the snapshot's buffs into it or the previous save's would persist.
        // `replaceAll` drops anything already finished, so an old export can't restore a dead buff.
        playerBuffs.replaceAll(snapshot.activeBuffs ?? []);
        playerDebuffs.replaceAll(snapshot.activeDebuffs ?? []);
      },
      };
    },
    {
      name: 'rpg-game-state',
      // A script-driven run never touches the player's IndexedDB save — see RunMode.ts.
      storage: createJSONStorage(() => (scriptDriven ? memoryStorage() : indexedDBStorage)),
      // Resizes a save written under a different WEAPON_SLOT_COUNT. Persist merges the
      // stored object over the defaults key-by-key, so a shorter/longer stored
      // `equippedSlots` array arrives verbatim and has to be reconciled here.
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        worldClockRuntime = state.worldClock;
        const { equippedSlots, activeSlotIndex } = normalizeSlots(state.equippedSlots, state.activeSlotIndex);
        if (equippedSlots.length !== state.equippedSlots.length || activeSlotIndex !== state.activeSlotIndex) {
          gameStore.setState({ equippedSlots, activeSlotIndex });
        }
      },
    }
  )
);

/** The gear slots `item_equipped` watches, each with the contract slot it reports. */
const GEAR_SLOTS: readonly [keyof Pick<GameState, 'equippedHeadgear' | 'equippedArmor' | 'equippedShoes' | 'equippedBackpack'>, EquipSlot][] = [
  ['equippedHeadgear', EquipSlot.HEADGEAR],
  ['equippedArmor', EquipSlot.ARMOR],
  ['equippedShoes', EquipSlot.SHOES],
  ['equippedBackpack', EquipSlot.BACKPACK],
];

/**
 * The AI contract's `item_equipped`, diffed off the store rather than raised at each equip action:
 * every weapon-slot and gear change lands in one `set` or another, and comparing the result is the
 * one place none of them — the inventory's equip, a pickup's auto-equip, a slot emptied by the last
 * of a stack — can be missed. An unequip reports `equipped: false`.
 */
gameStore.subscribe((state, prev) => {
  if (state.equippedSlots !== prev.equippedSlots) {
    const count = Math.max(state.equippedSlots.length, prev.equippedSlots.length);
    for (let i = 0; i < count; i++) {
      const before = prev.equippedSlots[i] ?? null;
      const after = state.equippedSlots[i] ?? null;
      if (before === after) continue;
      if (before) emit(ContractEventType.ITEM_EQUIPPED, { item_id: before, slot: EquipSlot.WEAPON, slot_index: i, equipped: false });
      if (after) emit(ContractEventType.ITEM_EQUIPPED, { item_id: after, slot: EquipSlot.WEAPON, slot_index: i, equipped: true });
    }
  }
  for (const [field, slot] of GEAR_SLOTS) {
    const before = prev[field];
    const after = state[field];
    if (before === after) continue;
    if (before) emit(ContractEventType.ITEM_EQUIPPED, { item_id: before, slot, slot_index: -1, equipped: false });
    if (after) emit(ContractEventType.ITEM_EQUIPPED, { item_id: after, slot, slot_index: -1, equipped: true });
  }
});
