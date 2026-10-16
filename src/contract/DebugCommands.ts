/**
 * DebugCommands — `window.__zdayAgent.debug.*`, the LLM QA agent's half of the API (`?mode=llm`,
 * dev server only — see `RunMode.ts`). The core contract plays the game as a person would; these
 * stage it: teleport, travel, spawn, set the clock and weather, skip a cutscene, walk to a tile.
 *
 * Positions are tiles (16 px), as `gameStore.playerPosition / TILE_SIZE` floors them. Commands that
 * advance time tick the game themselves, so they need the tick clock: they throw while
 * `debug.time.realtime(true)` has the browser loop running. Everything returns plain JSON except
 * `debug.internals()`, the unstable escape hatch.
 */
import { debugRuntime, lightingRuntime, TILE_SIZE } from '../constants';
import { player } from '../entities/actors/Player';
import { ENEMY_TYPES } from '../content/enemies';
import type { EnemyType } from '../entities/actors/EnemyTypes';
import { ItemId } from '../entities/items/ItemId';
import { BuffType } from '../entities/traits/Buffs';
import { DebuffType, playerDebuffs } from '../entities/traits/Debuffs';
import { Weather, weatherRuntime } from '../entities/world/Weather';
import { RunMode } from '../RunMode';
import { gameStore } from '../state/gameStore';
import { globalStore } from '../state/globalStore';
import { applyPlayerBuff } from '../systems/actors/PlayerBuffs';
import type { EnemySystem } from '../systems/actors/EnemySystem';
import { TileCategory } from './Categories';
import type { AgentBridge } from './AgentBridge';
import type { CommandSpec } from './Api';
import { Button, Dpad } from './ControllerFrame';
import type { ContractEvent, ContractEventType } from './Events';
import type { TickResult } from './CoreCommands';

export interface DebugContext {
	bridge: AgentBridge;
	tick: (n: number, options?: { render?: boolean }) => TickResult;
	realtime: { get(): boolean; set(on: boolean): void };
	/** Starts the fade-to-black travel to `mapId`, landing on its spawn. */
	travel: (mapId: string) => void;
	/** No transition running and the fade overlay fully clear. */
	transitionSettled: () => boolean;
	/** Snaps the camera onto the player, skipping the smooth follow. */
	snapCamera: () => void;
	enemySystem: EnemySystem;
	/** The loaded map, or null before the first one. `tileAt` is the observation's own categoriser. */
	map: () => {
		id: string;
		name: string | null;
		width: number;
		height: number;
		indoor: boolean;
		spawn: { x: number; y: number };
		interactables: {
			id: string;
			type: string;
			x: number;
			y: number;
			width: number;
			height: number;
			destination: string | null;
		}[];
		tileAt: (col: number, row: number) => TileCategory;
	} | null;
	/** Live engine objects for `debug.internals()`. */
	internals: Record<string, unknown>;
}

const LLM = [RunMode.LLM] as const;

/** Ticks a stuck walk waits out before giving up. */
const WALK_STUCK_TICKS = 60;
/** How close, in px, counts as arrived. */
const WALK_ARRIVE_PX = 2;
/** Ticks (and yields) a travel may take before it is called failed. */
const TRAVEL_MAX_TICKS = 3000;

const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));

function tileOf(px: number): number {
	return Math.floor(px / TILE_SIZE);
}

/** `debug.state.snapshot()`: what a QA agent checks after nearly every step. */
function snapshot(ctx: DebugContext) {
	const s = gameStore.getState();
	const g = globalStore.getState();
	return {
		map: s.currentMap,
		tile: { x: tileOf(s.playerPosition.x), y: tileOf(s.playerPosition.y) },
		px: { x: s.playerPosition.x, y: s.playerPosition.y },
		facing: player.direction,
		health: s.health,
		maxHealth: s.maxHealth,
		pendingScene: s.pendingSceneId,
		transitioning: !ctx.transitionSettled(),
		timeOfDay: +g.timeOfDay.toFixed(4),
		weather: weatherRuntime.weather,
		weatherHere: weatherRuntime.here,
		lighting: lightingRuntime.enabled,
		overlay: debugRuntime.overlayEnabled,
		enemies: ctx.enemySystem.getEnemies().length,
		realtime: ctx.realtime.get(),
	};
}

export function debugCommands(ctx: DebugContext): CommandSpec[] {
	const needTicks = (path: string) => {
		if (ctx.realtime.get())
			throw new Error(
				`${path}: advances time itself, so it needs the tick clock — call debug.time.realtime(false) first`,
			);
	};
	/** Holds `frame` for `ticks`, then releases for one tick; the result carries every tick's events. */
	const holdThenRelease = (frame: unknown, ticks: number): TickResult => {
		ctx.bridge.setFrame(frame);
		const held = ctx.tick(ticks, { render: false });
		ctx.bridge.setFrame({ dpad: Dpad.NONE, pressed: [] });
		const released = ctx.tick(1);
		return { ...released, events: [...held.events, ...released.events] };
	};
	const tap = (button: Button, holdTicks: number) =>
		holdThenRelease({ dpad: Dpad.NONE, pressed: [button] }, holdTicks);
	const teleport = (x: number, y: number) => {
		gameStore.getState().updatePosition({ x: x * TILE_SIZE, y: y * TILE_SIZE });
		ctx.snapCamera();
	};

	return [
		// -- state ------------------------------------------------------------------------------
		{
			path: 'debug.state.snapshot',
			summary:
				'Map, player tile and health, pending cutscene, clock, weather, lighting and enemy count.',
			args: [],
			returns:
				'{ map, tile: {x,y}, px: {x,y}, facing, health, maxHealth, pendingScene, transitioning, timeOfDay, weather, lighting, overlay, enemies, realtime }',
			modes: LLM,
			run: () => snapshot(ctx),
		},

		// -- map --------------------------------------------------------------------------------
		{
			path: 'debug.map.info',
			summary:
				'The loaded map: id, size in tiles, spawn, whether indoor, and its doors and other interactables with their tile boxes. Tiles are 0-based, x right and y down.',
			args: [],
			returns:
				'{ id, name, width, height, indoor, spawn: {x,y}, interactables: { id, type, x, y, width, height, destination }[] }',
			modes: LLM,
			run: () => {
				const map = ctx.map();
				if (!map) throw new Error('debug.map.info: no map is loaded yet');
				return { ...map, tileAt: undefined };
			},
		},
		{
			path: 'debug.map.findTiles',
			summary:
				"Tiles of one category on the whole map, nearest the player first. Categories are the observation's: a building, tree or cliff is 'wall'; a door is 'door_open' or 'door_locked'. Use debug.map.info for doors and their destinations.",
			args: [
				{
					name: 'category',
					type: Object.values(TileCategory),
					summary: 'a TileCategory, see meta().tile_categories',
				},
				{
					name: 'limit',
					type: 'integer',
					optional: true,
					summary: 'default 200',
				},
			],
			returns: '{ x, y }[] (tile coordinates)',
			modes: LLM,
			run: ((category: TileCategory, limit = 200) => {
				const map = ctx.map();
				if (!map) throw new Error('debug.map.findTiles: no map is loaded yet');
				const p = gameStore.getState().playerPosition;
				const px = tileOf(p.x);
				const py = tileOf(p.y);
				const found: { x: number; y: number; d: number }[] = [];
				for (let y = 0; y < map.height; y++)
					for (let x = 0; x < map.width; x++)
						if (map.tileAt(x, y) === category)
							found.push({ x, y, d: (x - px) ** 2 + (y - py) ** 2 });
				found.sort((a, b) => a.d - b.d);
				return found.slice(0, limit).map(({ x, y }) => ({ x, y }));
			}) as never,
		},

		// -- player -----------------------------------------------------------------------------
		{
			path: 'debug.player.teleport',
			summary:
				'Moves the player to a tile on the current map, camera snapped. Walls are not checked.',
			args: [
				{ name: 'x', type: 'integer', summary: 'tile column' },
				{ name: 'y', type: 'integer', summary: 'tile row' },
			],
			returns: 'snapshot',
			modes: LLM,
			run: ((x: number, y: number) => {
				teleport(x, y);
				return snapshot(ctx);
			}) as never,
		},
		{
			path: 'debug.player.setHealth',
			summary: 'Sets health, clamped to 0..maxHealth. 0 kills the player.',
			args: [{ name: 'health', type: 'number', summary: 'new health' }],
			returns: 'number (the health it landed on)',
			modes: LLM,
			run: ((health: number) => {
				const s = gameStore.getState();
				s.modifyHealth(health - s.health);
				return gameStore.getState().health;
			}) as never,
		},
		{
			path: 'debug.player.give',
			summary: 'Adds an item to the inventory, as a pickup would.',
			args: [
				{
					name: 'itemId',
					type: Object.values(ItemId),
					summary: 'an ItemId',
				},
				{
					name: 'quantity',
					type: 'integer',
					optional: true,
					summary: 'default 1',
				},
			],
			returns: 'boolean (false when the inventory had no room)',
			modes: LLM,
			run: ((itemId: string, quantity = 1) =>
				gameStore.getState().addToInventory(itemId, quantity)) as never,
		},
		{
			path: 'debug.player.buff',
			summary: 'Applies a timed buff.',
			args: [
				{ name: 'type', type: Object.values(BuffType), summary: 'a BuffType' },
				{ name: 'seconds', type: 'number', summary: 'game-time duration' },
			],
			returns: 'void',
			modes: LLM,
			run: ((type: BuffType, seconds: number) =>
				applyPlayerBuff({ type, durationSeconds: seconds })) as never,
		},
		{
			path: 'debug.player.debuff',
			summary: 'Applies a debuff (burn, bleed, …).',
			args: [
				{
					name: 'type',
					type: Object.values(DebuffType),
					summary: 'a DebuffType',
				},
				{
					name: 'seconds',
					type: 'number',
					optional: true,
					summary: "default: the debuff's own duration",
				},
			],
			returns: 'void',
			modes: LLM,
			run: ((type: DebuffType, seconds?: number) =>
				playerDebuffs.apply({ type, durationSeconds: seconds })) as never,
		},

		// -- progress ---------------------------------------------------------------------------
		{
			path: 'debug.progress.recordKill',
			summary: 'Counts one kill of an enemy type, as the Monsterdex sees it.',
			args: [
				{
					name: 'type',
					type: Object.keys(ENEMY_TYPES),
					summary: 'an EnemyType',
				},
			],
			returns: 'void',
			modes: LLM,
			run: ((type: EnemyType) =>
				gameStore.getState().recordEnemyKill(type)) as never,
		},
		{
			path: 'debug.progress.completeScene',
			summary:
				'Marks a story scene as already seen, so it never plays (e.g. a boss taunt).',
			args: [{ name: 'sceneId', type: 'string', summary: 'a StorySceneId' }],
			returns: 'void',
			modes: LLM,
			run: ((sceneId: string) =>
				gameStore.getState().markSceneComplete(sceneId)) as never,
		},

		// -- world ------------------------------------------------------------------------------
		{
			path: 'debug.world.travel',
			summary:
				'Fades to another map and waits until it is fully in, then optionally teleports. A cutscene may open on arrival: check pendingScene.',
			args: [
				{ name: 'mapId', type: 'string', summary: "e.g. '001_overworld'" },
				{
					name: 'x',
					type: 'integer',
					optional: true,
					summary: "tile column; default the map's spawn",
				},
				{ name: 'y', type: 'integer', optional: true, summary: 'tile row' },
			],
			returns: 'Promise<snapshot>',
			modes: LLM,
			run: (async (mapId: string, x?: number, y?: number) => {
				needTicks('debug.world.travel');
				ctx.travel(mapId);
				for (let i = 0; i < TRAVEL_MAX_TICKS; i++) {
					await yieldToBrowser();
					if (
						i > 0 &&
						ctx.transitionSettled() &&
						gameStore.getState().currentMap === mapId
					)
						break;
					ctx.tick(1, { render: false });
				}
				if (gameStore.getState().currentMap !== mapId)
					throw new Error(
						`debug.world.travel('${mapId}'): never arrived; is the map id right?`,
					);
				if (x !== undefined && y !== undefined) teleport(x, y);
				ctx.tick(1);
				return snapshot(ctx);
			}) as never,
		},
		{
			path: 'debug.world.setTime',
			summary: 'Sets the clock: 0 midnight, 0.25 dawn, 0.5 noon, 0.75 dusk.',
			args: [{ name: 't', type: 'number', summary: '0..1' }],
			returns: 'void',
			modes: LLM,
			run: ((t: number) => globalStore.getState().setTimeOfDay(t)) as never,
		},
		{
			path: 'debug.world.setWeather',
			summary:
				'Sets the scheduled weather; rain fades in over a few seconds of game time, only where the biome lists it (state().weatherHere).',
			args: [
				{ name: 'weather', type: Object.values(Weather), summary: 'a Weather' },
			],
			returns: 'void',
			modes: LLM,
			run: ((weather: Weather) => weatherRuntime.set(weather)) as never,
		},
		{
			path: 'debug.world.setLighting',
			summary: 'Turns the day/night lighting pass on or off.',
			args: [{ name: 'on', type: 'boolean', summary: '' }],
			returns: 'void',
			modes: LLM,
			run: ((on: boolean) => lightingRuntime.setEnabled(on)) as never,
		},

		// -- enemies ----------------------------------------------------------------------------
		{
			path: 'debug.enemies.list',
			summary: 'Every live enemy on the map.',
			args: [],
			returns: '{ id, type, tile: {x,y}, health, state }[]',
			modes: LLM,
			run: () =>
				ctx.enemySystem.getEnemies().map((e) => ({
					id: e.id,
					type: e.typeName,
					tile: { x: tileOf(e.x), y: tileOf(e.y) },
					health: e.health,
					state: e.state,
				})),
		},
		{
			path: 'debug.enemies.spawn',
			summary:
				'Spawns an enemy at a tile, already risen and idle. Ignores the difficulty cap.',
			args: [
				{
					name: 'type',
					type: Object.keys(ENEMY_TYPES),
					summary: 'an EnemyType',
				},
				{ name: 'x', type: 'integer', summary: 'tile column' },
				{ name: 'y', type: 'integer', summary: 'tile row' },
			],
			returns: 'string (the enemy id)',
			modes: LLM,
			run: ((type: EnemyType, x: number, y: number) =>
				ctx.enemySystem.spawnAt(type, x * TILE_SIZE, y * TILE_SIZE)
					.id) as never,
		},
		{
			path: 'debug.enemies.kill',
			summary:
				'Kills one enemy by id, or every enemy, through the normal death path.',
			args: [
				{
					name: 'id',
					type: 'string',
					optional: true,
					summary: 'default: all of them',
				},
			],
			returns: 'number (how many died)',
			modes: LLM,
			run: ((id?: string) => {
				const es = ctx.enemySystem;
				let killed = 0;
				for (const e of [...es.getEnemies()]) {
					if (id !== undefined && e.id !== id) continue;
					const index = es.getEnemies().indexOf(e);
					if (index !== -1 && es.damageEnemy(index, 1e9).killed) killed++;
				}
				return killed;
			}) as never,
		},
		{
			path: 'debug.enemies.clear',
			summary:
				'Removes every enemy at once: no deaths, no loot, no kill counts.',
			args: [],
			returns: 'void',
			modes: LLM,
			run: () => ctx.enemySystem.clearAll(),
		},

		// -- scene ------------------------------------------------------------------------------
		{
			path: 'debug.scene.skip',
			summary:
				'Taps B until no cutscene is pending, the way a player skips one.',
			args: [
				{
					name: 'maxTaps',
					type: 'integer',
					optional: true,
					summary: 'default 20',
				},
			],
			returns: 'string | null (the scene still open, null when clear)',
			modes: LLM,
			run: ((maxTaps = 20) => {
				needTicks('debug.scene.skip');
				for (let i = 0; i < maxTaps && gameStore.getState().pendingSceneId; i++)
					tap(Button.B, 2);
				ctx.tick(1);
				return gameStore.getState().pendingSceneId;
			}) as never,
		},

		// -- input ------------------------------------------------------------------------------
		{
			path: 'debug.input.press',
			summary: 'Taps a button: held for holdTicks, then released for one tick.',
			args: [
				{ name: 'button', type: Object.values(Button), summary: 'a Button' },
				{
					name: 'holdTicks',
					type: 'integer',
					optional: true,
					summary: 'default 2',
				},
			],
			returns: 'TickResult (after the release; events from every tick)',
			modes: LLM,
			run: ((button: Button, holdTicks = 2) => {
				needTicks('debug.input.press');
				return tap(button, holdTicks);
			}) as never,
		},
		{
			path: 'debug.input.hold',
			summary:
				'Holds a d-pad direction (and optional buttons) for n ticks, then releases.',
			args: [
				{ name: 'dpad', type: Object.values(Dpad), summary: 'a Dpad' },
				{ name: 'ticks', type: 'integer', summary: '60 per second' },
				{
					name: 'buttons',
					type: 'object',
					optional: true,
					summary: "Button[] held alongside, e.g. ['ZR']",
				},
			],
			returns: 'TickResult (after the release; events from every tick)',
			modes: LLM,
			run: ((dpad: Dpad, ticks: number, buttons: unknown = []) => {
				needTicks('debug.input.hold');
				return holdThenRelease({ dpad, pressed: buttons }, ticks);
			}) as never,
		},
		{
			path: 'debug.input.walkTo',
			summary:
				'Walks to a tile on the d-pad, straight-line (no pathfinding); stops when there, or stuck for a second against a wall.',
			args: [
				{ name: 'x', type: 'integer', summary: 'tile column' },
				{ name: 'y', type: 'integer', summary: 'tile row' },
				{
					name: 'maxTicks',
					type: 'integer',
					optional: true,
					summary: 'default 1800 (30 s)',
				},
			],
			returns: '{ reached: boolean, tile: {x,y}, ticks: number }',
			modes: LLM,
			run: ((x: number, y: number, maxTicks = 1800) => {
				needTicks('debug.input.walkTo');
				// Aimed just inside the tile, so stopping within the arrive band never floors to its neighbour.
				const target = {
					x: x * TILE_SIZE + WALK_ARRIVE_PX,
					y: y * TILE_SIZE + WALK_ARRIVE_PX,
				};
				let ticks = 0;
				let stuck = 0;
				let reached = false;
				while (ticks < maxTicks && stuck < WALK_STUCK_TICKS) {
					const pos = gameStore.getState().playerPosition;
					const dx = target.x - pos.x;
					const dy = target.y - pos.y;
					if (
						Math.abs(dx) <= WALK_ARRIVE_PX &&
						Math.abs(dy) <= WALK_ARRIVE_PX
					) {
						reached = true;
						break;
					}
					const h =
						Math.abs(dx) > WALK_ARRIVE_PX ? (dx > 0 ? 'right' : 'left') : '';
					const v =
						Math.abs(dy) > WALK_ARRIVE_PX ? (dy > 0 ? 'down' : 'up') : '';
					ctx.bridge.setFrame({
						dpad: v && h ? `${v}_${h}` : v || h,
						pressed: [],
					});
					ctx.tick(1, { render: false });
					ticks++;
					const after = gameStore.getState().playerPosition;
					stuck = after.x === pos.x && after.y === pos.y ? stuck + 1 : 0;
				}
				ctx.bridge.setFrame({ dpad: Dpad.NONE, pressed: [] });
				ctx.tick(1);
				const pos = gameStore.getState().playerPosition;
				return { reached, tile: { x: tileOf(pos.x), y: tileOf(pos.y) }, ticks };
			}) as never,
		},

		{
			path: 'debug.input.walkUntilBlocked',
			summary:
				'Holds a d-pad direction until the player stops moving for a second (a wall, water, a map edge) or maxTicks pass, then releases.',
			args: [
				{ name: 'dpad', type: Object.values(Dpad), summary: 'a Dpad' },
				{
					name: 'maxTicks',
					type: 'integer',
					optional: true,
					summary: 'default 1800 (30 s)',
				},
			],
			returns:
				'{ blocked: boolean, from: {x,y}, tile: {x,y}, next: TileCategory | null, ticks: number } (next: the category of the tile ahead in a cardinal direction)',
			modes: LLM,
			run: ((dpad: Dpad, maxTicks = 1800) => {
				needTicks('debug.input.walkUntilBlocked');
				const at = () => gameStore.getState().playerPosition;
				const from = { x: tileOf(at().x), y: tileOf(at().y) };
				ctx.bridge.setFrame({ dpad, pressed: [] });
				let ticks = 0;
				let still = 0;
				while (ticks < maxTicks && still < WALK_STUCK_TICKS) {
					const before = at();
					ctx.tick(1, { render: false });
					ticks++;
					const after = at();
					still = after.x === before.x && after.y === before.y ? still + 1 : 0;
				}
				ctx.bridge.setFrame({ dpad: Dpad.NONE, pressed: [] });
				ctx.tick(1);
				const tile = { x: tileOf(at().x), y: tileOf(at().y) };
				const step = {
					right: [1, 0],
					left: [-1, 0],
					down: [0, 1],
					up: [0, -1],
				}[dpad as string];
				const map = ctx.map();
				return {
					blocked: still >= WALK_STUCK_TICKS,
					from,
					tile,
					next:
						map && step ? map.tileAt(tile.x + step[0], tile.y + step[1]) : null,
					ticks,
				};
			}) as never,
		},

		// -- time -------------------------------------------------------------------------------
		{
			path: 'debug.time.until',
			summary:
				'Ticks on the current frame until a contract event of this type fires, or maxTicks pass.',
			args: [
				{
					name: 'eventType',
					type: 'string',
					summary: 'a ContractEventType, see meta().event_types',
				},
				{
					name: 'maxTicks',
					type: 'integer',
					optional: true,
					summary: 'default 600 (10 s)',
				},
			],
			returns:
				'{ event: ContractEvent | null, ticks: number, events: ContractEvent[] }',
			modes: LLM,
			run: ((eventType: ContractEventType, maxTicks = 600) => {
				needTicks('debug.time.until');
				const events: ContractEvent[] = [];
				for (let ticks = 1; ticks <= maxTicks; ticks++) {
					const result = ctx.tick(1, { render: false });
					events.push(...result.events);
					const event = result.events.find((e) => e.type === eventType);
					if (event) {
						ctx.tick(1);
						return { event, ticks, events };
					}
				}
				ctx.tick(1);
				return { event: null, ticks: maxTicks, events };
			}) as never,
		},
		{
			path: 'debug.time.realtime',
			summary:
				"Runs the browser's own 60 Hz loop (on) or hands time back to tick(n) (off). On is for frame-rate and animation checks; tick() and every time-advancing debug command throw while it runs.",
			args: [{ name: 'on', type: 'boolean', summary: '' }],
			returns: 'void',
			modes: LLM,
			run: ((on: boolean) => ctx.realtime.set(on)) as never,
		},

		// -- view -------------------------------------------------------------------------------
		{
			path: 'debug.view.overlay',
			summary:
				'The debug overlay: colliders, the FPS readout, and the [DEBUG]/[PERF] console lines.',
			args: [{ name: 'on', type: 'boolean', summary: '' }],
			returns: 'void',
			modes: LLM,
			run: ((on: boolean) => debugRuntime.setOverlay(on)) as never,
		},

		// -- escape hatch -----------------------------------------------------------------------
		{
			path: 'debug.internals',
			summary:
				'UNSTABLE: live engine objects (stores, systems, the player) for what no command covers yet. In-page use only — not JSON. Prefer a command; add one when a script leans on this.',
			args: [],
			returns: `{ ${Object.keys(ctx.internals).join(', ')} }`,
			modes: LLM,
			run: () => ctx.internals,
		},
	];
}
