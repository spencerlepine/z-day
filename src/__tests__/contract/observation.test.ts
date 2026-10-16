// Contract test. If this fails, the game change is wrong. Editing this file is a schema_version bump.
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
	get: vi.fn(async () => null),
	set: vi.fn(async () => undefined),
	del: vi.fn(async () => undefined),
}));

import { InputMode } from '../../components/Input';
import { TILE_SIZE } from '../../constants';
import {
	ContractInputMode,
	DebuffCategory,
	EntityCategory,
	InventorySubMode,
	ItemCategoryContract,
	MenuCursorRegion,
	MenuSurface,
	TileCategory,
} from '../../contract/Categories';
import {
	buildObservation,
	DEBUFF_FLAGS,
	ENTITY_SLOTS,
	INVENTORY_SLOTS,
	type Observation,
	type ObservationContext,
	type ObservedEntity,
	TILE_GRID,
	WEAPON_SLOTS,
} from '../../contract/Observation';
import { Direction } from '../../entities/Direction';
import { EquipType, ITEM_REGISTRY } from '../../entities/items/ItemRegistry';
import { BASE_INVENTORY_SLOTS } from '../../state/gameStore';
import { ENEMY_TYPES } from '../../content/enemies';
import type { EnemyType, EnemyTypeDef } from '../../entities/actors/EnemyTypes';
import {
	addEnemy,
	DUMMY_ENEMY,
	freshGame,
	liveSource,
	NO_MENU,
	placePlayerAt,
	registerDummyEnemies,
} from './fixtures';

registerDummyEnemies();
beforeEach(() => freshGame());

/** A hand-built context: the player on tile (20, 30) of an open field, a wall column at x = 23. */
function context(
	overrides: Partial<ObservationContext> = {},
): ObservationContext {
	return {
		tileSize: TILE_SIZE,
		worldTick: 12,
		frameIndex: 40,
		player: {
			centerX: 20.5 * TILE_SIZE,
			centerY: 30.5 * TILE_SIZE,
			facing: Direction.UP,
			weaponDamage: 10,
			speedTilesPerSecond: 4,
			hp: 60,
			hpMax: 100,
			hunger: 25,
			hungerMax: 100,
			staminaFraction: 0.5,
			debuffs: [DebuffCategory.BLEEDING],
			isRolling: false,
			isMounted: false,
			isSleeping: false,
		},
		world: {
			timeOfDay: 0.9,
			isNight: true,
			canSleepHere: false,
			roomId: 'room',
			roomsDiscovered: 3,
		},
		tileAt: (col) => (col === 23 ? TileCategory.WALL : TileCategory.FLOOR),
		entities: [],
		inventory: [
			{ itemId: 'bread', quantity: 2 },
			null,
			{ itemId: 'glock', quantity: 1 },
		],
		inventoryCapacity: BASE_INVENTORY_SLOTS,
		itemCategory: (id) =>
			id === 'bread' ? ItemCategoryContract.FOOD : ItemCategoryContract.FIREARM,
		equipped: {
			activeSlot: 1,
			weapons: [null, 'glock', null, null, null],
			headgear: null,
			armor: null,
			shoes: null,
			backpack: null,
		},
		menu: NO_MENU,
		dogs: { tamed: 0, cap: 1 },
		dead: false,
		...overrides,
	};
}

const entity = (
	category: EntityCategory,
	dxTiles: number,
	dyTiles: number,
	id: string,
	typeId = 't',
): ObservedEntity => ({
	category,
	centerX: (20.5 + dxTiles) * TILE_SIZE,
	centerY: (30.5 + dyTiles) * TILE_SIZE,
	hpFraction: 0.5,
	hostile: category === EntityCategory.ENEMY,
	alerted: false,
	typeId,
	id,
	vx: 0,
	vy: 0,
	health: 30,
	damagePerHit: 10,
	attackRangeTiles: 1,
	speedTilesPerSecond: 2,
});

/** Every `_frac` field in an observation, by path. */
function fractions(obs: Observation): [string, number][] {
	const out: [string, number][] = [];
	const walk = (value: unknown, path: string) => {
		if (value && typeof value === 'object') {
			for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`);
		} else if (typeof value === 'number' && /_frac$/.test(path))
			out.push([path, value]);
	};
	walk(obs, 'obs');
	return out;
}

describe('fixed shape', () => {
	it('gives every array its exact fixed length', () => {
		const obs = buildObservation(context());
		expect(obs.tiles).toHaveLength(TILE_GRID);
		for (const row of obs.tiles) expect(row).toHaveLength(TILE_GRID);
		expect(obs.entities).toHaveLength(ENTITY_SLOTS);
		expect(obs.inventory).toHaveLength(INVENTORY_SLOTS);
		expect(obs.equipped.weapons).toHaveLength(WEAPON_SLOTS);
		expect(obs.player.debuffs).toHaveLength(DEBUFF_FLAGS);
	});

	it('keeps those lengths when the inputs overflow them', () => {
		const many = Array.from({ length: 40 }, (_, i) =>
			entity(EntityCategory.ENEMY, (i % 5) - 2, Math.floor(i / 5) - 4, `e${i}`),
		);
		const obs = buildObservation(
			context({
				entities: many,
				inventory: Array.from({ length: 300 }, () => ({
					itemId: 'bread',
					quantity: 1,
				})),
				inventoryCapacity: 300,
			}),
		);
		expect(obs.entities).toHaveLength(ENTITY_SLOTS);
		expect(obs.inventory).toHaveLength(INVENTORY_SLOTS);
		expect(obs.inventory_capacity).toBe(INVENTORY_SLOTS);
	});

	// TODO-DEV-TESTING-REENABLE THIS
	it.skip('covers the largest inventory any backpack gives', () => {
		const sizes = Object.values(ITEM_REGISTRY)
			.filter((d) => d.metadata?._equipType === EquipType.BACKPACK)
			.map((d) => d.metadata?.inventorySize ?? 0);
		expect(Math.max(BASE_INVENTORY_SLOTS, ...sizes)).toBeLessThanOrEqual(
			INVENTORY_SLOTS,
		);
	});

	it('pads empty slots with none, zeros and empty ids', () => {
		const obs = buildObservation(context());
		expect(
			obs.entities.every(
				(e) =>
					e.category === EntityCategory.NONE &&
					e.type_id === '' &&
					e.dist === 0,
			),
		).toBe(true);
		expect(obs.inventory[1]).toEqual({
			category: ItemCategoryContract.NONE,
			count: 0,
			item_id: '',
		});
		expect(obs.inventory[INVENTORY_SLOTS - 1]).toEqual({
			category: ItemCategoryContract.NONE,
			count: 0,
			item_id: '',
		});
		expect(obs.equipped.weapons[0]).toEqual({
			category: ItemCategoryContract.NONE,
			item_id: '',
		});
		expect(obs.equipped.weapons[1]).toEqual({
			category: ItemCategoryContract.FIREARM,
			item_id: 'glock',
		});
	});

	it('reports the player, the world and the inventory', () => {
		const obs = buildObservation(context());
		expect(obs.schema_version).toBe(1);
		expect(obs.player).toMatchObject({
			x: 20.5,
			y: 30.5,
			facing: Direction.UP,
			hp: 60,
			hp_max: 100,
			hp_frac: 0.6,
			hunger_frac: 0.25,
		});
		expect(obs.player.debuffs[0]).toBe(true);
		expect(obs.player.debuffs.slice(1).some(Boolean)).toBe(false);
		expect(obs.world).toEqual({
			time_of_day: 0.9,
			is_night: true,
			can_sleep_here: false,
			room_id: 'room',
			rooms_discovered: 3,
			world_tick: 12,
			frame_index: 40,
		});
		expect(obs.inventory[0]).toEqual({
			category: ItemCategoryContract.FOOD,
			count: 2,
			item_id: 'bread',
		});
		expect(obs.equipped.active_slot).toBe(1);
	});
});

describe('value ranges', () => {
	it('keeps every _frac in 0..1, even from out-of-range inputs', () => {
		const wild = context({
			player: {
				...context().player,
				hp: 250,
				hpMax: 100,
				hunger: -5,
				staminaFraction: 7,
			},
			entities: [{ ...entity(EntityCategory.ENEMY, 1, 0, 'e'), hpFraction: 3 }],
		});
		for (const obs of [buildObservation(context()), buildObservation(wild)]) {
			const fracs = fractions(obs);
			expect(fracs.length).toBeGreaterThan(0);
			for (const [path, v] of fracs) expect(v, path).toBeGreaterThanOrEqual(0);
			for (const [path, v] of fracs) expect(v, path).toBeLessThanOrEqual(1);
		}
	});

	it('draws every category from its enum', () => {
		const obs = buildObservation(
			context({ entities: [entity(EntityCategory.DOG_WILD, 1, 1, 'd')] }),
		);
		const tiles = new Set<string>(Object.values(TileCategory));
		for (const row of obs.tiles)
			for (const t of row) expect(tiles.has(t)).toBe(true);
		for (const e of obs.entities)
			expect(Object.values(EntityCategory)).toContain(e.category);
		for (const s of obs.inventory)
			expect(Object.values(ItemCategoryContract)).toContain(s.category);
		expect(Object.values(MenuSurface)).toContain(obs.menu.surface);
		expect(Object.values(ContractInputMode)).toContain(obs.menu.input_mode);
		expect(Object.values(Direction)).toContain(obs.player.facing);
	});
});

describe('entity slots', () => {
	it('orders nearest first, and equal distances the same way whatever the input order', () => {
		const ring = [
			entity(EntityCategory.ENEMY, 2, 0, 'east'),
			entity(EntityCategory.ENEMY, -2, 0, 'west'),
			entity(EntityCategory.ANIMAL, 0, 2, 'south'),
			entity(EntityCategory.GROUND_ITEM, 0, -2, 'north'),
			entity(EntityCategory.ENEMY, 1, 0, 'near'),
		];
		const reference = buildObservation(
			context({ entities: ring }),
		).entities.slice(0, 5);
		expect(reference[0].dist).toBe(1);
		for (let shift = 1; shift < ring.length; shift++) {
			const rotated = [...ring.slice(shift), ...ring.slice(0, shift)].reverse();
			expect(
				buildObservation(context({ entities: rotated })).entities.slice(0, 5),
			).toEqual(reference);
		}
	});

	it('reports positions relative to the player, in tiles', () => {
		const [slot] = buildObservation(
			context({
				entities: [entity(EntityCategory.ENEMY, 3, -2, 'e', DUMMY_ENEMY)],
			}),
		).entities;
		expect(slot).toMatchObject({
			category: EntityCategory.ENEMY,
			dx: 3,
			dy: -2,
			type_id: DUMMY_ENEMY,
			hostile: true,
		});
		expect(slot.dist).toBeCloseTo(Math.hypot(3, 2));
	});

	it('leaves out anything beyond the tile grid', () => {
		const far = entity(EntityCategory.ENEMY, (TILE_GRID + 1) / 2, 0, 'far');
		expect(
			buildObservation(context({ entities: [far] })).entities[0].category,
		).toBe(EntityCategory.NONE);
	});
});

describe('entity combat attributes', () => {
	const ATTRS = ['threat', 'toughness', 'reach', 'speed_ratio'] as const;

	it('gives every slot exactly the v1 fields', () => {
		const obs = buildObservation(
			context({ entities: [entity(EntityCategory.ENEMY, 1, 0, 'e')] }),
		);
		for (const slot of obs.entities) {
			expect(Object.keys(slot).sort()).toEqual([
				'alerted',
				'category',
				'dist',
				'dx',
				'dy',
				'hostile',
				'hp_frac',
				'reach',
				'speed_ratio',
				'threat',
				'toughness',
				'type_id',
				'vx',
				'vy',
			]);
		}
	});

	it('normalises against the player', () => {
		// Player: 100 HP max, 10 damage a hit, 4 tiles/s. Enemy: 25 damage, 45 HP, reach 3, speed 6.
		const e = {
			...entity(EntityCategory.ENEMY, 1, 0, 'e'),
			damagePerHit: 25,
			health: 45,
			attackRangeTiles: 3,
			speedTilesPerSecond: 6,
			vx: 1.5,
			vy: -2,
		};
		const [slot] = buildObservation(context({ entities: [e] })).entities;
		expect(slot.threat).toBeCloseTo(0.25);
		expect(slot.toughness).toBeCloseTo(5 / 20);
		expect(slot.reach).toBeCloseTo(3 / TILE_GRID);
		expect(slot.speed_ratio).toBeCloseTo(6 / 4 / 2);
		expect([slot.vx, slot.vy]).toEqual([1.5, -2]);
	});

	it('keeps every attribute in 0..1 for extreme stats, and 0 for what has none', () => {
		const extreme = {
			...entity(EntityCategory.BOSS, 1, 0, 'b'),
			damagePerHit: 1e6,
			health: 1e9,
			attackRangeTiles: 99,
			speedTilesPerSecond: 1e3,
		};
		const inert = {
			...entity(EntityCategory.GROUND_ITEM, 0, 1, 'i'),
			damagePerHit: 0,
			health: 0,
			attackRangeTiles: 0,
			speedTilesPerSecond: 0,
		};
		const unarmed = context({
			player: {
				...context().player,
				weaponDamage: 0,
				speedTilesPerSecond: 0,
				hpMax: 0,
			},
		});
		for (const ctx of [
			context({ entities: [extreme, inert] }),
			{ ...unarmed, entities: [extreme, inert] },
		]) {
			for (const slot of buildObservation(ctx).entities) {
				for (const attr of ATTRS) {
					expect(slot[attr], attr).toBeGreaterThanOrEqual(0);
					expect(slot[attr], attr).toBeLessThanOrEqual(1);
				}
				expect(Number.isFinite(slot.vx) && Number.isFinite(slot.vy)).toBe(true);
			}
		}
		const [boss, item] = buildObservation(
			context({ entities: [extreme, inert] }),
		).entities;
		expect(ATTRS.map((a) => boss[a])).toEqual([1, 1, 1, 1]);
		expect(ATTRS.map((a) => item[a])).toEqual([0, 0, 0, 0]);
	});

	it('derives them from the stat block, so a stronger new type reads as more dangerous', () => {
		const base = ENEMY_TYPES[DUMMY_ENEMY];
		const roster = ENEMY_TYPES as Record<string, EnemyTypeDef>;
		const WEAK = 'contract_weak_enemy' as EnemyType;
		const STRONG = 'contract_strong_enemy' as EnemyType;
		// No `abilities`, so both fight with the default melee built from their stats.
		roster[WEAK] = {
			...base,
			abilities: undefined,
			stats: {
				...base.stats,
				attack: 5,
				health: 20,
				attackRadius: 1,
				speed: 1,
			},
		};
		roster[STRONG] = {
			...base,
			abilities: undefined,
			stats: {
				...base.stats,
				attack: 40,
				health: 300,
				attackRadius: 2,
				speed: 5,
			},
		};
		placePlayerAt(2, 2);
		const { source, systems } = liveSource();
		addEnemy(systems.enemySystem, WEAK, 3, 2);
		addEnemy(systems.enemySystem, STRONG, 2, 4);
		const slots = source.observe().entities;
		const weak = slots.find((s) => s.type_id === WEAK)!;
		const strong = slots.find((s) => s.type_id === STRONG)!;
		expect(strong.threat).toBeGreaterThan(weak.threat);
		expect(strong.toughness).toBeGreaterThan(weak.toughness);
		expect(strong.reach).toBeGreaterThan(weak.reach);
		expect(strong.speed_ratio).toBeGreaterThan(weak.speed_ratio);
		for (const slot of [weak, strong])
			for (const attr of ATTRS) expect(slot[attr]).toBeGreaterThan(0);
	});

	it('reports velocity over the last simulated tick', () => {
		placePlayerAt(2, 2);
		const { source, systems } = liveSource();
		const enemy = addEnemy(systems.enemySystem, DUMMY_ENEMY, 3, 3);
		source.trackMotion(0.5);
		expect(source.observe().entities[0]).toMatchObject({ vx: 0, vy: 0 });
		enemy.x += TILE_SIZE;
		source.trackMotion(0.5);
		expect(source.observe().entities[0]).toMatchObject({ vx: 2, vy: 0 });
		// A paused world keeps the last velocity; the next still tick reads still.
		expect(source.observe().entities[0].vx).toBe(2);
		source.trackMotion(0.5);
		expect(source.observe().entities[0].vx).toBe(0);
	});
});

describe('tile grid', () => {
	it('is centred on the player tile', () => {
		const seen: [number, number][] = [];
		buildObservation(
			context({
				tileAt: (c, r) => {
					seen.push([c, r]);
					return TileCategory.FLOOR;
				},
			}),
		);
		const centre = (TILE_GRID - 1) / 2;
		expect(seen[0]).toEqual([20 - centre, 30 - centre]);
		expect(seen[seen.length - 1]).toEqual([20 + centre, 30 + centre]);
		// The fixture's wall column at x = 23 sits three cells right of centre in every row.
		for (const row of buildObservation(context()).tiles) {
			expect(row[centre + 3]).toBe(TileCategory.WALL);
			expect(row.filter((t) => t === TileCategory.WALL)).toHaveLength(1);
		}
	});
});

describe('menu and done', () => {
	for (const surface of Object.values(MenuSurface)) {
		it(`reports the ${surface} surface`, () => {
			const obs = buildObservation(context({ menu: { ...NO_MENU, surface } }));
			expect(obs.menu.surface).toBe(surface);
		});
	}

	it('reports the cursor, the inventory mode and build mode', () => {
		const obs = buildObservation(
			context({
				menu: {
					...NO_MENU,
					surface: MenuSurface.INVENTORY,
					inputMode: ContractInputMode.INVENTORY,
					cursorRegion: MenuCursorRegion.GRID,
					cursorRow: 1,
					cursorCol: 2,
					cursorSlot: 7,
					subMode: InventorySubMode.ITEM_ACTION,
					tab: 0,
				},
			}),
		);
		expect(obs.menu).toMatchObject({
			input_mode: ContractInputMode.INVENTORY,
			cursor_region: MenuCursorRegion.GRID,
			cursor: { row: 1, col: 2 },
			cursor_slot: 7,
			sub_mode: InventorySubMode.ITEM_ACTION,
			tab: 0,
			building: false,
		});
		const building = buildObservation(
			context({
				menu: {
					...NO_MENU,
					surface: MenuSurface.BUILD,
					build: { dx: 0, dy: 1, valid: true },
				},
			}),
		);
		expect(building.menu).toMatchObject({
			building: true,
			build_cursor: { dx: 0, dy: 1 },
			build_valid: true,
		});
	});

	it('sets done once the player is dead', () => {
		expect(buildObservation(context()).done).toBe(false);
		expect(
			buildObservation(
				context({
					dead: true,
					menu: { ...NO_MENU, surface: MenuSurface.DEAD },
				}),
			).done,
		).toBe(true);
	});
});

describe('the live observation of the fixture room', () => {
	it('centres the grid on the player and reads walls, water, floor and off-map', () => {
		placePlayerAt(2, 2);
		const { tiles } = liveSource().source.observe();
		const c = (TILE_GRID - 1) / 2;
		expect(tiles[c][c]).toBe(TileCategory.FLOOR);
		expect(tiles[c - 2][c]).toBe(TileCategory.WALL); // row 0 is the room's top wall
		expect(tiles[c][c - 2]).toBe(TileCategory.WALL); // col 0 is its left wall
		expect(tiles[c + 5][c + 4]).toBe(TileCategory.WATER); // (6, 7) is the pond
		expect(tiles[0][0]).toBe(TileCategory.UNKNOWN); // off the map
	});

	it('reports a dummy enemy as an enemy, and the input mode and surface it is given', () => {
		placePlayerAt(2, 2);
		const { source, systems, setMenu } = liveSource();
		addEnemy(systems.enemySystem, DUMMY_ENEMY, 4, 2).state = 'chase' as never;
		systems.input.setMode(InputMode.PAUSE);
		setMenu({
			surface: MenuSurface.PAUSE,
			cursorRegion: MenuCursorRegion.LIST,
			cursorRow: 2,
			cursorCol: 0,
		});
		const obs = source.observe();
		expect(obs.entities[0]).toMatchObject({
			category: EntityCategory.ENEMY,
			type_id: DUMMY_ENEMY,
			hostile: true,
			alerted: true,
		});
		expect(obs.menu).toMatchObject({
			surface: MenuSurface.PAUSE,
			input_mode: ContractInputMode.PAUSE,
			cursor_region: MenuCursorRegion.LIST,
			cursor: { row: 2, col: 0 },
		});
	});

	it('sets done after death', () => {
		const live = liveSource();
		expect(live.source.observe().done).toBe(false);
		live.die();
		expect(live.source.observe().done).toBe(true);
	});
});
