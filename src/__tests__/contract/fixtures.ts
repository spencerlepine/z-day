/**
 * Synthetic fixtures for the contract tests: a hand-built 10×10 room, a dummy enemy type and boss,
 * dummy items, and stub systems. Nothing here reads the generated maps or the real loot tables, so
 * content changes never reach these tests.
 *
 * Every file that imports this must mock `idb-keyval` itself (vitest hoists `vi.mock` per file).
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { Input } from '../../components/Input';
import { TILE_SIZE } from '../../constants';
import {
	Button,
	type ControllerFrame,
	Dpad,
} from '../../contract/ControllerFrame';
import {
	drainEvents,
	type ContractEvent,
	type ContractEventType,
} from '../../contract/Events';
import { Enemy } from '../../entities/actors/Enemy';
import { ENEMY_TYPES } from '../../content/enemies';
import type { EnemyType, EnemyTypeDef } from '../../entities/actors/EnemyTypes';
import { PLAYER_STATS } from '../../entities/actors/PlayerConfig';
import { ITEM_REGISTRY, type ItemDef } from '../../entities/items/ItemRegistry';
import { ItemCategory } from '../../entities/items/ItemCategory';
import { gameStore } from '../../state/gameStore';
import { EnemySystem } from '../../systems/actors/EnemySystem';
import type { AnimationSystem } from '../../systems/render/AnimationSystem';
import type { SoundSystem } from '../../systems/audio/SoundSystem';
import type { MapChunk, MapSystem } from '../../systems/world/MapSystem';
import {
	ContractInputMode,
	InventorySubMode,
	MenuCursorRegion,
	MenuSurface,
} from '../../contract/Categories';
import type { ObservationContext } from '../../contract/Observation';
import { Direction } from '../../entities/Direction';
import {
	ObservationSource,
	type ObservationSystems,
	type ObservedMenu,
} from '../../systems/gameplay/ObservationSource';

/** A frame holding `pressed` on the d-pad position `dpad`. */
export function frame(
	dpad: Dpad = Dpad.NONE,
	...pressed: Button[]
): ControllerFrame {
	return { dpad, pressed };
}

/** Every event of one type in a drained batch. */
export function eventsOf<T extends ContractEventType>(
	events: ContractEvent[],
	type: T,
): ContractEvent<T>[] {
	return events.filter((e): e is ContractEvent<T> => e.type === type);
}

/** Drains the queue and returns the events of one type. */
export function drained<T extends ContractEventType>(
	type: T,
): ContractEvent<T>[] {
	return eventsOf(drainEvents(), type);
}

export const stubSound = () =>
	({
		play() {},
		playAt() {},
		playAtOnce() {},
		stop() {},
	}) as unknown as SoundSystem;

export const stubAnimation = () =>
	({
		play() {},
		reset() {},
		update() {},
		remove() {},
		getSet() {
			return null;
		},
		load: async () => {},
	}) as unknown as AnimationSystem;

/**
 * The fixture room: `#` wall, `.` floor, `~` water. 10 × 10, walled, with a pond in one corner.
 */
export const ROOM_ROWS = [
	'##########',
	'#........#',
	'#........#',
	'#........#',
	'#........#',
	'#........#',
	'#........#',
	'#.....~~.#',
	'#.....~~.#',
	'##########',
];
export const ROOM_W = ROOM_ROWS[0].length;
export const ROOM_H = ROOM_ROWS.length;
const cellAt = (col: number, row: number) => ROOM_ROWS[row]?.[col] ?? '#';

export const ROOM_CHUNK = {
	id: 'contract_test_room',
	width: ROOM_W,
	height: ROOM_H,
	tileSize: TILE_SIZE,
	spawnX: 2,
	spawnY: 2,
	tilesets: [],
	layers: [],
	interactables: [],
} as unknown as MapChunk;

/** A `MapSystem` that knows only the fixture room. */
export function roomMapSystem(): MapSystem {
	const solid = Uint8Array.from({ length: ROOM_W * ROOM_H }, (_, i) => {
		const c = cellAt(i % ROOM_W, Math.floor(i / ROOM_W));
		return c === '#' || c === '~' ? 1 : 0;
	});
	return {
		getChunk: () => ROOM_CHUNK,
		getSolidGrid: () => solid,
		isLiquidTile: (_chunk: MapChunk, col: number, row: number) =>
			cellAt(col, row) === '~',
		getColliders: () => [],
		getPlayableMask: () => new Uint8Array(ROOM_W * ROOM_H).fill(1),
		getExitBoxes: () => [],
	} as unknown as MapSystem;
}

/** Stands the player's hitbox centred on a tile. */
export function placePlayerAt(col: number, row: number) {
	gameStore.getState().updatePosition({
		x: col * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxW) / 2,
		y: row * TILE_SIZE + (TILE_SIZE - PLAYER_STATS.hitboxH) / 2,
	});
}

/** A fresh game, with the event queue emptied. */
export function freshGame() {
	gameStore.getState().clearSave();
	drainEvents();
}

/** An `EnemySystem` over stubs, its `Input` exposed so tests can feed it frames. */
export function enemySystem(): EnemySystem {
	const map = roomMapSystem();
	return new EnemySystem(
		stubAnimation(),
		map,
		new CollisionWorld(map),
		new Camera(320, 180),
		stubSound(),
		new Container(),
		new Container(),
	);
}

export const DUMMY_ENEMY = 'contract_dummy_enemy' as EnemyType;
export const DUMMY_BOSS = 'contract_dummy_boss' as EnemyType;

/**
 * Registers the dummy enemy and boss at runtime, the way new content would arrive: copies of an
 * existing type's stats under new names, the boss distinguished only by its `boss` block.
 */
export function registerDummyEnemies() {
	const base = Object.values(ENEMY_TYPES).find((d) => !d.boss)!;
	const roster = ENEMY_TYPES as Record<string, EnemyTypeDef>;
	roster[DUMMY_ENEMY] = { ...base, name: 'Dummy', boss: undefined };
	roster[DUMMY_BOSS] = {
		...base,
		name: 'Dummy Boss',
		boss: {
			activationRadius: 1,
			autoHealPerSecond: 0,
			music: '',
			defeatSting: '',
			name: 'Dummy Boss',
			healthBarScale: 1,
		} as unknown as EnemyTypeDef['boss'],
	};
}

/** A live enemy of `type` at a tile, added to the system the way a spawn would. */
export function addEnemy(
	system: EnemySystem,
	type: EnemyType,
	col: number,
	row: number,
	bossId: string | null = null,
): Enemy {
	const enemy = new Enemy(
		`e_${type}_${col}_${row}`,
		type,
		ENEMY_TYPES[type],
		col * TILE_SIZE,
		row * TILE_SIZE,
	);
	// The display objects a real spawn gives it, empty — nothing is drawn.
	enemy.sprite = new Sprite();
	enemy.healthBar = new Graphics();
	enemy.alertIcon = new Graphics();
	enemy.bossId = bossId;
	system.getEnemies().push(enemy);
	return enemy;
}

export const DUMMY_FOOD = 'contract_dummy_food';
export const DUMMY_TRINKET = 'contract_dummy_trinket';

/** Registers the dummy items: a food (it restores hunger) and a trinket with no role at all. */
export function registerDummyItems() {
	const registry = ITEM_REGISTRY as Record<string, ItemDef>;
	registry[DUMMY_FOOD] = {
		id: DUMMY_FOOD,
		name: 'Dummy Food',
		description: '',
		category: ItemCategory.CONSUMABLE,
		sprite: 'none',
		droppable: true,
		consumable: true,
		stackable: true,
		maxStack: 10,
		metadata: { hungerRestore: 10 },
	};
	registry[DUMMY_TRINKET] = {
		id: DUMMY_TRINKET,
		name: 'Dummy Trinket',
		description: '',
		category: ItemCategory.MISC,
		sprite: 'none',
		droppable: true,
		consumable: false,
		stackable: true,
		maxStack: 10,
	};
}

/** A fresh `Input` in `mode`, already past one empty frame. */
export function freshInput(): Input {
	const input = new Input();
	input.setFrame(frame());
	return input;
}

/** No surface open. */
export const NO_MENU: ObservationContext['menu'] = {
	surface: MenuSurface.NONE,
	inputMode: ContractInputMode.GAMEPLAY,
	cursorRegion: MenuCursorRegion.NONE,
	cursorRow: -1,
	cursorCol: -1,
	cursorSlot: -1,
	subMode: InventorySubMode.NONE,
	tab: -1,
	build: null,
};

/** The live adapter over the fixture room, with stub systems; `menu` and `dead` are the test's. */
export function liveSource(overrides: Partial<ObservationSystems> = {}) {
	const map = roomMapSystem();
	const world = new CollisionWorld(map);
	world.setActiveChunk(ROOM_CHUNK);
	gameStore.getState().setCurrentMap(ROOM_CHUNK.id);
	let menu: ObservedMenu = { ...NO_MENU };
	let dead = false;
	const systems: ObservationSystems = {
		input: freshInput(),
		mapSystem: map,
		collisionWorld: world,
		playerSystem: {
			getFacingDirection: () => Direction.DOWN,
			staminaFraction: 1,
			isRolling: false,
		} as unknown as ObservationSystems['playerSystem'],
		enemySystem: enemySystem(),
		dogSystem: {
			getDogs: () => [],
		} as unknown as ObservationSystems['dogSystem'],
		deerSystem: {
			getDeer: () => [],
		} as unknown as ObservationSystems['deerSystem'],
		rodentSystem: {
			getRodents: () => [],
		} as unknown as ObservationSystems['rodentSystem'],
		crowSystem: {
			getCrows: () => [],
		} as unknown as ObservationSystems['crowSystem'],
		batSystem: {
			getBats: () => [],
		} as unknown as ObservationSystems['batSystem'],
		itemSystem: {
			getGroundItems: () => [],
		} as unknown as ObservationSystems['itemSystem'],
		interactableSystem: {
			*observed() {},
		} as unknown as ObservationSystems['interactableSystem'],
		placingSystem: {
			getObservedCursor: () => null,
		} as unknown as ObservationSystems['placingSystem'],
		sleepSystem: {
			isSleeping: false,
			getSpotRects: () => [],
			getSleepSpotInRange: () => null,
		} as unknown as ObservationSystems['sleepSystem'],
		mountedWeaponSystem: { isMounted: () => false },
		menu: () => menu,
		isDead: () => dead,
		...overrides,
	};
	return {
		source: new ObservationSource(systems),
		systems,
		setMenu: (m: Partial<ObservedMenu>) => {
			menu = { ...menu, ...m };
		},
		die: () => {
			dead = true;
		},
	};
}
