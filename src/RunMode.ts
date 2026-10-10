/**
 * RunMode — whether a person is playing this page, or an external script is driving it.
 *
 * `?record=1` hands the game to a script (the video recorder, AI training): a fresh game starts
 * with no title screens, the internal loop never starts and time advances only through the
 * bridge's `tick(n)`, and the save lives in memory so the player's IndexedDB save is never read
 * or written. `&live=1` is the same for AI play mode in a visible window: audio stays on and the
 * viewport follows the window instead of the recorder's fixed 1280×720.
 *
 * Both are ignored unless the agent bridge is in the bundle: dev builds, and `npm run build:ai-training-dist`
 * (`VITE_AGENT_BRIDGE=1`, see `vite.config.ts`). A normal production build can't be put in either.
 *
 * Decided once, at import, because the store picks its storage when it is created.
 */
import { TOGGLE_DEV_TESTING_WORLD } from './constants';

export enum RunMode {
	NORMAL = 'normal',
	RECORD = 'record',
	LIVE = 'live',
}

/** Whether this build carries `window.__zdayAgent`. */
export const AGENT_BRIDGE_AVAILABLE: boolean =
	import.meta.env.DEV || import.meta.env.VITE_AGENT_BRIDGE === '1';

/** The run mode a page with this query string gets. */
export function parseRunMode(
	search: string,
	bridgeAvailable: boolean,
): RunMode {
	if (!bridgeAvailable) return RunMode.NORMAL;
	const params = new URLSearchParams(search);
	if (params.get('record') !== '1') return RunMode.NORMAL;
	return params.get('live') === '1' ? RunMode.LIVE : RunMode.RECORD;
}

export const runMode: RunMode = parseRunMode(
	typeof location === 'undefined' ? '' : location.search,
	AGENT_BRIDGE_AVAILABLE,
);

/** True in both script-driven modes: fresh game, bridge-driven ticks, in-memory save. */
export const scriptDriven = runMode !== RunMode.NORMAL;

/**
 * TOGGLE_DEV_TESTING_WORLD's play-testing boot: no title screens, straight into the flat `debug_001` map on the
 * `play-testing` save slot, which is wiped on every page load. Never in a script-driven run or a test.
 */
export const isPlayTesting = (): boolean =>
	TOGGLE_DEV_TESTING_WORLD && !scriptDriven && import.meta.env.MODE !== 'test';

/** The empty 100x100 grass map a play-testing boot starts on. */
export const PLAY_TESTING_MAP_ID = 'debug_001';

/** Where the player spawns on it, in tiles; every dev-spawned mob stands here too. */
export const PLAY_TESTING_SPAWN = { x: 50, y: 50 };

const ENEMY_BOX_MIN = 60;
const ENEMY_BOX_SIZE = 11;

/** The `index`th hostile or boss's tile: spread over the 60-70 box, well clear of the player. */
export function playTestingEnemyTile(index: number): { x: number; y: number } {
	return {
		x: ENEMY_BOX_MIN + ((index * 4) % ENEMY_BOX_SIZE),
		y:
			ENEMY_BOX_MIN +
			((index * 7 + Math.floor(index / ENEMY_BOX_SIZE)) % ENEMY_BOX_SIZE),
	};
}
