/**
 * Global World State Store — the *shared* half of the save, sharded out of `gameStore`.
 *
 * This is the schema contract for the future multiplayer world (see
 * .dev/features/MULTIPLAYER-DESIGN-DOC.md): everything in here is state every player of a world
 * must agree on — the world clock, what is lying on the ground, what a chest holds, which
 * door is broken, where the mobs stood, who is in the world and where. Everything
 * player-*private* (inventory, equipment, progression, settings) stays in `gameStore`.
 *
 * In single player this store is simply the world half of the one save: it persists under
 * its own IndexedDB key ("rpg-global-state:<saveSlotId>", see saveSlotStorage.ts), alongside the player store, and is cleared
 * with it on "new game". In multiplayer, phase 2 extends the class managing this store so
 * reads and writes go to the authority server instead — the schema stays exactly this.
 *
 * Time is anchored here on purpose: `timeOfDay` and `worldClock` belong to the *world*,
 * not a player. The clock advances only while the simulation runs — which in a multiplayer
 * world means "while at least one player is connected"; with no players connected, time
 * freezes. Single player already behaves that way for free.
 *
 * Deliberately NOT here, even though multiplayer will share them live:
 *  - projectiles / throwables in flight — transient, event-streamed, never persisted
 *  - a mob's per-frame facing or attack animation — streamed, not stored; `roomMobs`
 *    holds the durable snapshot (position, type, health)
 */
import { persist } from 'zustand/middleware';
import { createStore } from 'zustand/vanilla';
import { GROUND_ITEM_LIFETIME } from '../entities/items/GroundItem';
import type { EnemyInventoryEntry } from '../entities/actors/EnemyTypes';
import type { ActorKind } from '../entities/actors/ActorCollision';
import { MapObjectState } from '../entities/world/MapObjectState';
import { mintWorldSeed, mixSeed, seedSimRandom } from '../Rng';
import { saveSlotPersistOptions } from './saveSlotStorage';
import type { InventoryGrid } from './gameStore';

/**
 * The id of the player on this device. Single player has exactly one, fixed; multiplayer
 * replaces this with the id the player picks when joining (no logins — see the design doc).
 */
export const LOCAL_PLAYER_ID = 'local';

/**
 * One player as the shared world sees them — the durable part only. Live direction,
 * dashing, attacking are streamed in multiplayer, never stored. Exists so a player who
 * disconnects and comes back spawns at their previous position (death respawns at the
 * world's initial spawn point instead), and so other clients can render a map marker.
 *
 * Single player writes its own entry (`LOCAL_PLAYER_ID`) at the same points the player
 * store writes position/map — nothing reads it yet; it is wired now so the schema is
 * exercised before the server exists.
 */
export interface PlayerPresence {
	playerId: string;
	mapId: string;
	x: number;
	y: number;
	health: number;
	maxHealth: number;
	/** `getWorldClock()` stamp of the last update, so a future server can age out ghosts. */
	lastSeenAt: number;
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

/**
 * World-clock seconds a room's mob snapshot stays good for — see `roomMobs`. Past it, the room
 * rolls a fresh population as if it had never been visited.
 */
export const ROOM_MOB_SNAPSHOT_TTL = 30;

/** One live mob as captured in a `RoomMobSnapshot`. `health` is null for rodents, crows and bats. */
export interface MobSave {
	kind: ActorKind;
	type: string;
	x: number;
	y: number;
	health: number | null;
	inventory?: EnemyInventoryEntry[];
}

/** Every non-boss mob in a room at `takenAt` (a `getWorldClock()` stamp). */
export interface RoomMobSnapshot {
	takenAt: number;
	mobs: MobSave[];
}

export interface PlacedObject {
	itemId: string;
	mapId: string;
	tileX: number;
	tileY: number;
}

export function freshDefaultGlobalState() {
	return {
		timeOfDay: 0.32, // morning — see LIGHTING_CYCLE in LightingConfig.ts
		worldClock: 0,
		worldSeed: mintWorldSeed(),
		players: {} as Record<string, PlayerPresence>,
		placedObjects: {} as Record<string, PlacedObject[]>,
		mapObjectDurabilities: {} as Record<string, Record<string, number>>,
		mapObjectStates: {} as Record<string, Record<string, MapObjectState>>,
		chestContents: {} as Record<string, Record<string, InventoryGrid>>,
		groundItems: {} as Record<string, GroundItemSave[]>,
		roomMobs: {} as Record<string, RoomMobSnapshot>,
		defeatedBosses: {} as Record<string, boolean>,
		bossHealth: {} as Record<string, number>,
		staticEnemyKills: {} as Record<string, number>,
	};
}

/**
 * Canonical default shape, kept for key iteration and typing (see saveTransfer.ts).
 * Never hand this instance to the store — take a fresh copy from `freshDefaultGlobalState()`.
 */
export const DEFAULT_GLOBAL_STATE = freshDefaultGlobalState();

/** The persisted half of the store — what an export writes and an import reads. */
export type GlobalSaveSnapshot = typeof DEFAULT_GLOBAL_STATE;
export interface GlobalState {
	/**
	 * The day/night clock, a 0..1 fraction of a day (0 = midnight, 0.5 = noon). Persisted so a
	 * reload resumes at the same hour. `LightingSystem` owns the live clock and writes here only
	 * when it crosses one of `TIME_PERSIST_BUCKETS` boundaries — never per frame, since this is
	 * IndexedDB. Purely visual in single player: nothing in gameplay reads it except sleep gating.
	 */
	timeOfDay: number;
	/**
	 * Seconds of live world simulation this world has run — what a ground item's `spawnedAt` is
	 * stamped from. The live clock is `getWorldClock()`; this persisted copy is written only beside
	 * writes that happen anyway (a time-of-day bucket, a ground-item batch), so after a reload the
	 * clock can resume up to one bucket behind, which only lengthens a dropped item's life.
	 */
	worldClock: number;
	/**
	 * The seed of this world's `simRandom` stream (see Rng.ts), minted per new world. Written once;
	 * the stream's position is re-derived from it and `worldClock` on every load, never persisted.
	 */
	worldSeed: number;
	/** Everyone in this world, by playerId — see `PlayerPresence`. Single player: one entry. */
	players: Record<string, PlayerPresence>;
	placedObjects: Record<string, PlacedObject[]>;
	mapObjectDurabilities: Record<string, Record<string, number>>;
	mapObjectStates: Record<string, Record<string, MapObjectState>>;
	/**
	 * What is inside every chest any player has opened, keyed by map id, then the interactable's
	 * map-unique `id`. Never by `x`/`y`: a coordinate key would be a second identity for an object
	 * that already has one, free to drift from it.
	 *
	 * **Sparse, and the absence is load-bearing.** No entry at all means "never opened, loot not yet
	 * rolled" — that is the distinction that lets a chest roll its `lootTable` lazily on first open
	 * and then *never* roll again, so an emptied chest persists as empty rather than refilling.
	 *
	 * Each grid is **positional exactly like the player's** (see `InventoryGrid`): taking the last of
	 * a stack leaves a `null` hole, so nothing slides under the cursor. Writes happen on a transfer
	 * and on the first-open roll only, never per frame.
	 */
	chestContents: Record<string, Record<string, InventoryGrid>>;
	/**
	 * Items lying on the ground, keyed by map id — so a refresh doesn't quietly delete the loot a
	 * kill just dropped, and so every player of a shared world sees the same floor. Sparse: a map
	 * with nothing on its floor has no key.
	 *
	 * **Writes are batched and expiry is swept lazily.** `ItemSystem` accumulates a frame's spawns
	 * and records them in one `recordGroundItems` call, and that same write is where every map's
	 * expired records are pruned. A pickup *is* written back immediately (`removeGroundItem`),
	 * because a record outliving the item it describes would let a refresh duplicate looted gear.
	 */
	groundItems: Record<string, GroundItemSave[]>;
	/**
	 * The last mob population seen in each room, keyed by map id — so stepping out through a door
	 * and straight back in can't re-roll the room. Written by `RoomMobSnapshots` on a kill or spawn,
	 * every `ROOM_MOB_SNAPSHOT_TTL` seconds while a player is in the room, and once more on the
	 * way out; read back on entry only while younger than the TTL. Bosses are not here — they have
	 * `bossHealth`. Expired entries are pruned on the next write.
	 */
	roomMobs: Record<string, RoomMobSnapshot>;
	/**
	 * Bosses killed in this world, keyed by the boss's map-unique id (`MapBoss.id`). Sparse:
	 * absence means "not defeated". A defeated boss never respawns — `EnemySystem.spawnBoss`
	 * skips it on every later entry.
	 */
	defeatedBosses: Record<string, boolean>;
	/**
	 * A boss's current health, keyed the same way. **The store is authoritative across a map
	 * transition; the entity is authoritative during the fight.** Absence means "full health,
	 * never engaged". Walking out mid-fight cannot reset the bar: `spawnBoss` seeds the entity's
	 * health from here rather than from the type's `stats.health`.
	 */
	bossHealth: Record<string, number>;
	/**
	 * When each static enemy (a spawn-table `placement` spot, `MapPlacedEnemy.id`) was last killed, as a
	 * `getWorldClock()` stamp. `EnemySystem` keeps the spot empty until its table's `respawnDelay` has
	 * passed, so walking away and back can't farm it. Sparse: absence means "never killed".
	 */
	staticEnemyKills: Record<string, number>;
	/** Called only by `LightingSystem` and the sleep transition, on a bucket boundary — never per frame. */
	setTimeOfDay: (t: number) => void;
	/**
	 * Upserts one player's durable presence. Stamped with the current world clock. Called at the
	 * points the player store already writes map/position durably — map transitions and explicit
	 * save touches — never per frame.
	 */
	recordPlayerPresence: (presence: Omit<PlayerPresence, 'lastSeenAt'>) => void;
	/** Null when this world has never seen the player — the caller falls back to the spawn point. */
	getPlayerPresence: (playerId: string) => PlayerPresence | null;
	placeObject: (obj: PlacedObject) => void;
	removeObject: (mapId: string, tileX: number, tileY: number) => void;
	getPlacedObjectsForMap: (mapId: string) => PlacedObject[];
	recordGroundItems: (mapId: string, items: GroundItemSave[]) => void;
	removeGroundItem: (mapId: string, id: string) => void;
	getGroundItemsForMap: (mapId: string) => GroundItemSave[];
	recordRoomMobs: (mapId: string, mobs: MobSave[]) => void;
	/** The room's mobs to restore, or null when it has no snapshot younger than the TTL. */
	getRoomMobs: (mapId: string) => MobSave[] | null;
	damageMapObject: (
		mapId: string,
		entityId: string,
		damage: number,
		maxDurability: number,
	) => MapObjectState;
	getMapObjectState: (mapId: string, entityId: string) => MapObjectState;
	/** A chest's stored grid, or null when it has never been opened — see `chestContents`. */
	getChestContents: (mapId: string, chestId: string) => InventoryGrid | null;
	/** Writes a chest's first-open loot roll. Does nothing if it already has an entry. */
	initChestContents: (
		mapId: string,
		chestId: string,
		contents: InventoryGrid,
	) => void;
	/**
	 * Overwrites one chest's grid — the world-side half of a chest transfer. Only
	 * `gameStore.takeFromChest`/`depositToChest` call it; in multiplayer this is the write that
	 * goes to the authority server while the inventory half stays on the client.
	 */
	setChestContents: (
		mapId: string,
		chestId: string,
		contents: InventoryGrid,
	) => void;
	recordBossDefeated: (bossId: string) => void;
	isBossDefeated: (bossId: string) => boolean;
	setBossHealth: (bossId: string, health: number) => void;
	getBossHealth: (bossId: string) => number | null;
	/** Stamps a static enemy's kill with the world clock — from inside `EnemySystem.damageEnemy`'s kill path only. */
	recordStaticEnemyKill: (placementId: string) => void;
	/** The world-clock stamp of a static enemy's last kill, or null when it was never killed. */
	getStaticEnemyKill: (placementId: string) => number | null;
	/** Resets the world to a fresh one. Single player calls it alongside `gameStore.clearSave`. */
	clearGlobalSave: () => void;
	/** Overwrites every persisted field from an imported save — see saveTransfer.ts. */
	replaceGlobalSave: (snapshot: GlobalSaveSnapshot) => void;
}

/** Durability fraction at or below which an object renders as DAMAGED. */
const DAMAGED_DURABILITY_THRESHOLD = 0.5;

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

/** Points the sim stream at the world just loaded — the same save always resumes the same rolls. */
function reseedFor(world: { worldSeed: number; worldClock: number }): void {
	seedSimRandom(mixSeed(world.worldSeed, world.worldClock));
}

export const globalStore = createStore<GlobalState>()(
	persist(
		(set, get) => ({
			...freshDefaultGlobalState(),

			setTimeOfDay: (t) => set({ timeOfDay: t, worldClock: worldClockRuntime }),

			recordPlayerPresence: (presence) => {
				set((state) => ({
					players: {
						...state.players,
						[presence.playerId]: { ...presence, lastSeenAt: worldClockRuntime },
					},
				}));
			},

			// Optional-chained against an older save, which hydrates with the field missing entirely.
			getPlayerPresence: (playerId) => get().players?.[playerId] ?? null,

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
							(o) => !(o.tileX === tileX && o.tileY === tileY),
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
					// A stamp ahead of the clock (a pre-world-clock `Date.now()` one, or a clock resumed
					// behind) is pulled back to now: spawned just now.
					const kept = existing[id]
						.filter((it) => it.spawnedAt > cutoff)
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

			recordRoomMobs: (mapId, mobs) => {
				const now = worldClockRuntime;
				const roomMobs: Record<string, RoomMobSnapshot> = {};
				// `?? {}` against an older save, which hydrates with the field missing entirely.
				for (const [id, snap] of Object.entries(get().roomMobs ?? {})) {
					if (now - snap.takenAt < ROOM_MOB_SNAPSHOT_TTL) roomMobs[id] = snap;
				}
				roomMobs[mapId] = { takenAt: now, mobs };
				set({ roomMobs, worldClock: now });
			},

			getRoomMobs: (mapId) => {
				const snap = get().roomMobs?.[mapId];
				// A stamp ahead of the clock (a clock resumed behind) reads as taken just now.
				if (!snap || worldClockRuntime - snap.takenAt >= ROOM_MOB_SNAPSHOT_TTL)
					return null;
				return snap.mobs;
			},

			damageMapObject: (mapId, entityId, damage, maxDurability) => {
				const state = get();
				const current =
					state.mapObjectDurabilities[mapId]?.[entityId] ?? maxDurability;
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
						[mapId]: {
							...state.mapObjectDurabilities[mapId],
							[entityId]: remaining,
						},
					},
					mapObjectStates: {
						...state.mapObjectStates,
						[mapId]: { ...state.mapObjectStates[mapId], [entityId]: newState },
					},
				});
				return newState;
			},

			getMapObjectState: (mapId, entityId) => {
				return (
					get().mapObjectStates[mapId]?.[entityId] ?? MapObjectState.INTACT
				);
			},

			getChestContents: (mapId, chestId) =>
				get().chestContents[mapId]?.[chestId] ?? null,

			/**
			 * Seeds a chest from its loot roll, once. The guard is what makes the roll unrepeatable:
			 * every later open finds an entry and leaves it alone, so a chest the player emptied stays
			 * empty instead of restocking itself.
			 */
			initChestContents: (mapId, chestId, contents) => {
				const state = get();
				if (state.chestContents[mapId]?.[chestId]) return;
				get().setChestContents(mapId, chestId, contents);
			},

			setChestContents: (mapId, chestId, contents) => {
				const state = get();
				set({
					chestContents: {
						...state.chestContents,
						[mapId]: { ...state.chestContents[mapId], [chestId]: contents },
					},
				});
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
				const remainingHealth = { ...state.bossHealth };
				delete remainingHealth[bossId];
				set({
					defeatedBosses: { ...state.defeatedBosses, [bossId]: true },
					bossHealth: remainingHealth,
				});
			},

			isBossDefeated: (bossId) => get().defeatedBosses[bossId] === true,

			setBossHealth: (bossId, health) => {
				const state = get();
				// Nothing to remember about a boss that is already recorded dead, and writing here
				// after the kill would resurrect a health entry `recordBossDefeated` just cleared.
				if (state.defeatedBosses[bossId]) return;
				set({ bossHealth: { ...state.bossHealth, [bossId]: health } });
			},

			/** Null when the boss has never been engaged — the caller falls back to full health. */
			getBossHealth: (bossId) => get().bossHealth[bossId] ?? null,

			recordStaticEnemyKill: (placementId) => {
				const now = worldClockRuntime;
				set({
					staticEnemyKills: {
						...get().staticEnemyKills,
						[placementId]: now,
					},
					worldClock: now,
				});
			},

			// Optional-chained against an older save, which hydrates with the field missing entirely.
			getStaticEnemyKill: (placementId) =>
				get().staticEnemyKills?.[placementId] ?? null,

			clearGlobalSave: () => {
				set(freshDefaultGlobalState());
				worldClockRuntime = 0;
				reseedFor(get());
			},

			replaceGlobalSave: (snapshot) => {
				set({ ...snapshot });
				worldClockRuntime = snapshot.worldClock;
				reseedFor(snapshot);
			},
		}),
		{
			// Partitioned by the active save slot — see saveSlotStorage.ts.
			...saveSlotPersistOptions<GlobalState>(
				'rpg-global-state',
				freshDefaultGlobalState,
			),
			onRehydrateStorage: () => (state) => {
				if (!state) return;
				worldClockRuntime = state.worldClock;
				reseedFor(state);
			},
		},
	),
);

// Seeded from the boot default until a save rehydrates over it.
reseedFor(globalStore.getState());
