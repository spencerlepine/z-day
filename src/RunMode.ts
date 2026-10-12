/**
 * RunMode — whether a person is playing this page, or an external script is driving it.
 *
 * One build serves every mode; the query string picks it at page load:
 * - default: a person plays. Nothing is exposed on `window`.
 * - `?mode=ai`: the AI training tool (`tools/ai-player`) drives `window.__zdayAgent` with the
 *   frozen contract only — controller frames in, observations out. The AI is a normal player.
 * - `?mode=llm`: an LLM QA agent (`tools/browser-play-tester`) gets the same contract plus every
 *   `debug.*` command. Dev server only (`npm run dev`); a production build ignores it.
 *
 * Both script-driven modes start a fresh game with no title screens, the internal loop never
 * starts (time advances only through the bridge's `tick(n)`), and the save lives in memory so the
 * player's IndexedDB save is never read or written. They also mute audio and pin CSS animations
 * for a recorder's fixed 1280×720 viewport, unless `&live=1` asks for a visible window: audio on,
 * viewport following the window.
 *
 * `TOGGLE_DEV_TESTING_WORLD` (dev-test) is separate: a build-time switch that exposes nothing.
 *
 * Decided once, at import, because the store picks its storage when it is created.
 */
import { TOGGLE_DEV_TESTING_WORLD } from './constants';

export enum RunMode {
	DEFAULT = 'default',
	AI = 'ai',
	LLM = 'llm',
}

/** Whether `?mode=llm` is honored: the dev server only, so `debug.*` never ships. */
export const LLM_MODE_AVAILABLE: boolean = import.meta.env.DEV;

/** The run mode a page with this query string gets. */
export function parseRunMode(search: string, llmAvailable: boolean): RunMode {
	const mode = new URLSearchParams(search).get('mode');
	if (mode === RunMode.AI) return RunMode.AI;
	if (mode === RunMode.LLM && llmAvailable) return RunMode.LLM;
	return RunMode.DEFAULT;
}

const search = typeof location === 'undefined' ? '' : location.search;

export const runMode: RunMode = parseRunMode(search, LLM_MODE_AVAILABLE);

/** True in both script-driven modes: fresh game, bridge-driven ticks, in-memory save. */
export const scriptDriven = runMode !== RunMode.DEFAULT;

/** `&live=1` on a script-driven run: a visible window with audio, not a recorder's fixed frame. */
export const liveView =
	scriptDriven && new URLSearchParams(search).get('live') === '1';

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
