// Contract test. If this fails, the game change is wrong. Editing this file is a schema_version bump.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { Container } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { TILE_SIZE } from '../../constants';
import {
	DebuffCategory,
	EntityCategory,
	SleepRefusal,
	TileCategory,
} from '../../contract/Categories';
import { Button, Dpad } from '../../contract/ControllerFrame';
import { ContractEventType, drainEvents } from '../../contract/Events';
import { Dog } from '../../entities/actors/Dog';
import { passiveMobsById } from '../../content/passiveMobs';
import type { DogTypeDef } from '../../entities/actors/DogTypes';

const DOG_TYPES = passiveMobsById<DogTypeDef>('dog');
import { player } from '../../entities/actors/Player';
import { Direction } from '../../entities/Direction';
import { ItemCategory } from '../../entities/items/ItemCategory';
import { ItemId } from '../../entities/items/ItemId';
import { ITEM_REGISTRY, type ItemDef } from '../../entities/items/ItemRegistry';
import {
	applyDebuff,
	DebuffType,
	playerDebuffs,
} from '../../entities/traits/Debuffs';
import {
	DestroyedBehavior,
	INTERACTABLE_DEFS,
	InteractAction,
	type InteractableDef,
	type InteractableType,
	type MapInteractable,
} from '../../entities/world/InteractableRegistry';
import { MapObjectState } from '../../entities/world/MapObjectState';
import { isSleepTime } from '../../entities/world/SleepRegistry';
import { GAME_CONFIG } from '../../content/gameConfig';
import { gameStore } from '../../state/gameStore';
import { globalStore } from '../../state/globalStore';
import { DogSystem } from '../../systems/actors/DogSystem';
import { tickPlayerVitals } from '../../systems/actors/PlayerVitals';
import { InteractableSystem } from '../../systems/gameplay/InteractableSystem';
import { consumeInventoryItem } from '../../systems/gameplay/ItemConsumption';
import type { ItemSystem } from '../../systems/gameplay/ItemSystem';
import { SleepSystem } from '../../systems/gameplay/SleepSystem';
import type { PlayerSystem } from '../../systems/actors/PlayerSystem';
import type { TilesetSystem } from '../../systems/world/TilesetSystem';
import type { TransitionSystem } from '../../systems/world/TransitionSystem';
import type { MapChunk } from '../../systems/world/MapSystem';
import { DebuffType } from '../../entities/traits/Debuffs';
import {
	drained,
	DUMMY_FOOD,
	enemySystem,
	frame,
	freshGame,
	freshInput,
	liveSource,
	placePlayerAt,
	registerDummyItems,
	ROOM_CHUNK,
	roomMapSystem,
	stubAnimation,
	stubSound,
} from './fixtures';

const DUMMY_BANDAGE = 'contract_dummy_bandage';
const DUMMY_MEDICINE = 'contract_dummy_medicine';
const DUMMY_TOOL = 'contract_dummy_tool';
const DUMMY_KEY = 'contract_dummy_key';

function registerSupplies() {
	const registry = ITEM_REGISTRY as Record<string, ItemDef>;
	const base = {
		description: '',
		sprite: 'none',
		droppable: true,
		stackable: true,
		maxStack: 10,
	};
	registry[DUMMY_BANDAGE] = {
		...base,
		id: DUMMY_BANDAGE,
		name: 'B',
		category: ItemCategory.CONSUMABLE,
		consumable: true,
		metadata: { _cures: [DebuffType.BLEED] },
	};
	registry[DUMMY_MEDICINE] = {
		...base,
		id: DUMMY_MEDICINE,
		name: 'M',
		category: ItemCategory.CONSUMABLE,
		consumable: true,
		metadata: { healAmount: 20 },
	};
	registry[DUMMY_TOOL] = {
		...base,
		id: DUMMY_TOOL,
		name: 'T',
		category: ItemCategory.TOOL,
		consumable: false,
	};
	registry[DUMMY_KEY] = {
		...base,
		id: DUMMY_KEY,
		name: 'K',
		category: ItemCategory.MISC,
		consumable: false,
	};
}

registerDummyItems();
registerSupplies();
beforeEach(() => freshGame());

/** Seconds of live play, in 60 Hz frames. */
function liveSeconds(seconds: number, system = enemySystem()) {
	for (let i = 0; i < Math.round(seconds * 60); i++)
		tickPlayerVitals(1 / 60, false, 0, system);
}

describe('hunger', () => {
	it('drains over world time, and eating restores it', () => {
		const start = gameStore.getState().hunger;
		liveSeconds(30);
		const hungry = gameStore.getState().hunger;
		expect(hungry).toBeLessThan(start);
		gameStore.getState().addToInventory(DUMMY_FOOD, 1);
		expect(consumeInventoryItem(DUMMY_FOOD, stubSound())).toBe(true);
		expect(gameStore.getState().hunger).toBeGreaterThan(hungry);
	});

	it('starves the player once empty, and food ends it', () => {
		gameStore.getState().modifyHunger(-1e9);
		const hp = gameStore.getState().health;
		liveSeconds(10);
		expect(gameStore.getState().health).toBeLessThan(hp);
		gameStore.getState().addToInventory(DUMMY_FOOD, 1);
		consumeInventoryItem(DUMMY_FOOD, stubSound());
		expect(playerDebuffs.remainingOf(DebuffType.STARVING)).toBe(0);
	});
});

describe('bleeding, bandages and medicine', () => {
	it('bleeding drains HP until a bandage cures it', () => {
		applyDebuff(player, { type: DebuffType.BLEED });
		const hp = gameStore.getState().health;
		liveSeconds(3);
		const bled = gameStore.getState().health;
		expect(bled).toBeLessThan(hp);
		expect(
			drained(ContractEventType.DEBUFF_ADDED).map((e) => e.data.debuff),
		).toContain(DebuffCategory.BLEEDING);

		gameStore.getState().addToInventory(DUMMY_BANDAGE, 1);
		expect(consumeInventoryItem(DUMMY_BANDAGE, stubSound())).toBe(true);
		expect(
			drained(ContractEventType.DEBUFF_REMOVED).map((e) => e.data.debuff),
		).toEqual([DebuffCategory.BLEEDING]);
		liveSeconds(3);
		expect(gameStore.getState().health).toBe(bled);
	});

	it('medicine heals, and reports how much', () => {
		enemySystem().damagePlayer(50, 0, 0, { source: 'test' });
		const hurt = gameStore.getState().health;
		drainEvents();
		gameStore.getState().addToInventory(DUMMY_MEDICINE, 1);
		consumeInventoryItem(DUMMY_MEDICINE, stubSound());
		expect(gameStore.getState().health).toBe(hurt + 20);
		expect(drained(ContractEventType.HEALED).map((e) => e.data)).toEqual([
			{ amount: 20, source: DUMMY_MEDICINE },
		]);
	});
});

/** A SleepSystem with one bed at tile (4, 2), its input fed by frames. */
function sleepHarness() {
	const bedName = GAME_CONFIG.sleep.spotObjects[0];
	const bed = { name: bedName, tileset: 'none', width: 1, height: 1 };
	const chunk = {
		...ROOM_CHUNK,
		layers: [
			{
				name: 'objects',
				data: Array.from({ length: 100 }, (_, i) => (i === 2 * 10 + 4 ? 1 : 0)),
			},
		],
	} as unknown as MapChunk;
	const input = freshInput();
	const sleep = new SleepSystem(
		new Container(),
		input,
		{
			getObjectAtOrigin: (gid: number) => (gid === 1 ? bed : null),
			getObjectByName: () => null,
		} as unknown as TilesetSystem,
		stubSound(),
		{
			fadeThrough: async (cb: () => void) => {
				cb();
			},
		} as unknown as TransitionSystem,
		{ syncSprite() {} } as unknown as PlayerSystem,
		{ isInCombat: () => false } as unknown as ReturnType<typeof enemySystem>,
	);
	sleep.spawnForChunk(chunk);
	placePlayerAt(4, 3);
	const pressA = () => {
		input.setFrame(frame(Dpad.NONE, Button.A));
		const claimed = sleep.trySleep();
		input.setFrame(frame());
		return claimed;
	};
	return { sleep, pressA };
}

describe('sleep', () => {
	it('is allowed at night: full health, morning, and the events', async () => {
		const night = [0.75, 0.9, 0.05].find(isSleepTime)!;
		globalStore.getState().setTimeOfDay(night);
		enemySystem().damagePlayer(30, 0, 0, { source: 'test' });
		drainEvents();
		const { sleep, pressA } = sleepHarness();
		expect(pressA()).toBe(true);
		expect(sleep.isSleeping).toBe(true);
		await vi.waitFor(() => expect(sleep.isSleeping).toBe(false));
		const state = gameStore.getState();
		expect(state.health).toBe(state.maxHealth);
		expect(globalStore.getState().timeOfDay).toBe(
			GAME_CONFIG.sleep.wakeTimeOfDay,
		);
		const types = drainEvents().map((e) => e.type);
		expect(types).toEqual([
			ContractEventType.SLEEP_STARTED,
			ContractEventType.HEALED,
			ContractEventType.SLEEP_ENDED,
		]);
	});

	it('is refused by day', () => {
		const day = [0.3, 0.5, 0.6].find((t) => !isSleepTime(t))!;
		globalStore.getState().setTimeOfDay(day);
		const { sleep, pressA } = sleepHarness();
		expect(pressA()).toBe(true);
		expect(sleep.isSleeping).toBe(false);
		expect(drained(ContractEventType.SLEEP_REFUSED).map((e) => e.data)).toEqual(
			[{ reason: SleepRefusal.DAYTIME }],
		);
	});
});

const TOOL_DOOR = 'contract_tool_door' as InteractableType;
const KEY_DOOR = 'contract_key_door' as InteractableType;
const PLAIN_DOOR = 'contract_plain_door' as InteractableType;

/** Two synthetic locks: a door a tool pries open with A, and one a key opens with X. */
function registerDoors() {
	const base: Omit<InteractableDef, 'type'> = {
		durability: 100,
		minState: MapObjectState.DAMAGED,
		destroyedBehavior: DestroyedBehavior.PERSIST,
		removesColliderOnDamage: true,
		sprites: {
			[MapObjectState.INTACT]: 'none',
			[MapObjectState.DAMAGED]: 'none',
		},
		fallbackColor: { intact: 0, damaged: 0 },
		tileHeight: 1,
		interactSound: '',
	};
	const defs = INTERACTABLE_DEFS as Record<string, InteractableDef>;
	defs[TOOL_DOOR] = {
		...base,
		type: TOOL_DOOR,
		requiresInventory: DUMMY_TOOL,
		interactAction: InteractAction.ATTACK,
	};
	defs[KEY_DOOR] = {
		...base,
		type: KEY_DOOR,
		requiresKey: DUMMY_KEY,
		interactAction: InteractAction.CONSUME,
	};
	defs[PLAIN_DOOR] = {
		...base,
		type: PLAIN_DOOR,
		interactAction: InteractAction.AUTO_OPEN,
	};
}
registerDoors();

/** An InteractableSystem holding one door at (5, 4), the player beside it facing it. */
function doorHarness(type: InteractableType) {
	const input = freshInput();
	const itemSystem = {
		useKeyFreed: false,
		pickupHoldActive: false,
		hasLootInRange: () => false,
	} as unknown as ItemSystem;
	const doors = new InteractableSystem(
		new Container(),
		input,
		stubSound(),
		itemSystem,
		new Container(),
	);
	doors.setFacingGetter(() => Direction.RIGHT);
	const door: MapInteractable = {
		id: `door_${type}`,
		type,
		x: 5,
		y: 4,
		destination: 'elsewhere',
	};
	doors.spawnForChunk(ROOM_CHUNK.id, [door]);
	placePlayerAt(4, 4);
	const press = (button: Button) => {
		input.setFrame(frame(Dpad.NONE, button));
		doors.update(1 / 60);
		input.setFrame(frame());
		doors.update(1 / 60);
	};
	const state = () =>
		globalStore.getState().getMapObjectState(ROOM_CHUNK.id, door.id);
	return { doors, press, state };
}

describe('locked doors', () => {
	it('a tool door stays shut without the tool and opens with it', () => {
		const { press, state } = doorHarness(TOOL_DOOR);
		press(Button.A);
		expect(state()).toBe(MapObjectState.INTACT);
		expect(drained(ContractEventType.DOOR_UNLOCKED)).toHaveLength(0);
		gameStore.getState().addToInventory(DUMMY_TOOL, 1);
		press(Button.A);
		expect(state()).toBe(MapObjectState.DAMAGED);
		expect(drained(ContractEventType.DOOR_UNLOCKED).map((e) => e.data)).toEqual(
			[{ door_id: `door_${TOOL_DOOR}`, item_id: DUMMY_TOOL }],
		);
	});

	it('a key door stays shut without the key and opens with it', () => {
		const { press, state } = doorHarness(KEY_DOOR);
		press(Button.X);
		expect(state()).toBe(MapObjectState.INTACT);
		gameStore.getState().addToInventory(DUMMY_KEY, 1);
		press(Button.X);
		expect(state()).toBe(MapObjectState.DAMAGED);
		expect(
			drained(ContractEventType.DOOR_UNLOCKED).map((e) => e.data.item_id),
		).toEqual([DUMMY_KEY]);
	});

	it('a plain door opens on approach, with no button pressed', () => {
		const { doors, state } = doorHarness(PLAIN_DOOR);
		doors.update(1 / 60);
		expect(state()).toBe(MapObjectState.DAMAGED);
		expect(drained(ContractEventType.DOOR_UNLOCKED)).toHaveLength(0);
	});

	it('shows on the tile grid as locked, then open', () => {
		gameStore.getState().addToInventory(DUMMY_TOOL, 1);
		const { doors, press } = doorHarness(TOOL_DOOR);
		const live = liveSource({ interactableSystem: doors });
		const c = 7; // the grid's centre cell; the door is one tile right of the player
		expect(live.source.observe().tiles[c][c + 1]).toBe(
			TileCategory.DOOR_LOCKED,
		);
		press(Button.A);
		expect(live.source.observe().tiles[c][c + 1]).toBe(TileCategory.DOOR_OPEN);
	});
});

describe('taming', () => {
	it('turns a wild dog into a tamed one, in the observation and the events', () => {
		const map = roomMapSystem();
		const world = new CollisionWorld(map);
		world.setActiveChunk(ROOM_CHUNK);
		const input = freshInput();
		const dogs = new DogSystem(
			stubAnimation(),
			map,
			world,
			new Camera(320, 180),
			stubSound(),
			new Container(),
			new Container(),
			enemySystem(),
			input,
		);
		placePlayerAt(4, 4);
		const breed = Object.keys(DOG_TYPES)[0];
		dogs
			.getDogs()
			.push(
				new Dog(
					'dog_fixture',
					breed,
					DOG_TYPES[breed],
					5 * TILE_SIZE,
					4 * TILE_SIZE,
				),
			);
		const live = liveSource({ dogSystem: dogs });
		expect(live.source.observe().entities[0].category).toBe(
			EntityCategory.DOG_WILD,
		);

		gameStore.getState().addToInventory(ItemId.BONE, 1);
		input.setFrame(frame(Dpad.NONE, Button.X));
		expect(dogs.tryTameNearbyDog()).toBe(true);
		expect(live.source.observe().entities[0].category).toBe(
			EntityCategory.DOG_TAMED,
		);
		expect(live.source.observe().dogs.tamed).toBe(1);
		expect(drained(ContractEventType.DOG_TAMED)).toHaveLength(1);
	});
});
