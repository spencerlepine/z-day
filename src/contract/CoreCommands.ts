/**
 * CoreCommands — the frozen AI contract on `window.__zdayAgent`: what both script-driven modes
 * carry (`RunMode.ts`). A controller frame is the only input and an observation the only output,
 * so a driver here plays exactly as a person would. `tools/ai-player` is written against these.
 */
import { RunMode } from '../RunMode';
import type { AgentBridge } from './AgentBridge';
import type { CommandSpec } from './Api';
import type { ContractEvent } from './Events';
import { meta } from './meta';
import type { Observation } from './Observation';

/** What `tick(n)` hands back: the observation after the last tick and every event of the `n`. */
export interface TickResult {
	observation: Observation;
	events: ContractEvent[];
	done: boolean;
}

export interface CoreContext {
	bridge: AgentBridge;
	ready: () => Promise<void>;
	observe: () => Observation;
	/** Runs `n` ticks on the current frame, then renders once unless `render` is false. */
	tick: (n: number, options?: { render?: boolean }) => TickResult;
}

const BOTH = [RunMode.AI, RunMode.LLM] as const;

export function coreCommands(ctx: CoreContext): CommandSpec[] {
	return [
		{
			path: 'ready',
			summary:
				'Resolves once assets are loaded and the first tick can run. Await it before anything else.',
			args: [],
			returns: 'Promise<void>',
			modes: BOTH,
			run: ctx.ready,
		},
		{
			path: 'meta',
			summary:
				'Schema version, tick rate and every enum list, in one-hot order (contract/meta.ts).',
			args: [],
			returns: 'ContractMeta',
			modes: BOTH,
			run: meta,
		},
		{
			path: 'setFrame',
			summary:
				'Queues one controller frame; each tick takes the next, and the last one is held once the queue is empty. setFrame(A) then setFrame(none) is a one-tick tap.',
			args: [
				{
					name: 'frame',
					type: 'object',
					summary:
						"{ dpad: Dpad, pressed: Button[] } — both keys required. Dpad values: meta().dpad; Button values: meta().buttons. e.g. { dpad: 'up', pressed: ['A'] } or { dpad: 'none', pressed: [] } to release",
				},
			],
			returns: 'void',
			modes: BOTH,
			run: ((frame: unknown) => ctx.bridge.setFrame(frame)) as never,
		},
		{
			path: 'tick',
			summary:
				'Advances the game n ticks (60 per second) on the queued frames. The only clock a script-driven run has.',
			args: [
				{ name: 'n', type: 'integer', summary: 'ticks to run, at least 1' },
				{
					name: 'options',
					type: 'object',
					optional: true,
					summary:
						'{ render?: boolean } — render once at the end (default true); false is faster',
				},
			],
			returns:
				'{ observation: Observation, events: ContractEvent[], done: boolean }',
			modes: BOTH,
			run: ctx.tick as never,
		},
		{
			path: 'observe',
			summary:
				"The current observation (contract/Observation.ts). Key parts: player {x, y (float tiles), facing, hp, …}; tiles[row][col], a 15x15 grid of tile categories centred on the player (tiles[7][7]), rows are y and columns are x, 'unknown' is off the map; entities (nearest slots); inventory; menu {surface, …}; world {room_id, time_of_day, …}. Tile categories: see meta().tile_categories.",
			args: [],
			returns: 'Observation',
			modes: BOTH,
			run: ctx.observe,
		},
		{
			path: 'drainEvents',
			summary:
				'Every contract event since the last drain (or tick), oldest first; capped at 10 000.',
			args: [],
			returns: 'ContractEvent[]',
			modes: BOTH,
			run: () => ctx.bridge.drainEvents(),
		},
	];
}
