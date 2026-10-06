/**
 * RunMode — whether a person is playing this page, or an external script is driving it.
 *
 * `?record=1` hands the game to a script (the video recorder, AI training): a fresh game starts
 * with no title screens, the internal loop never starts and time advances only through the
 * bridge's `tick(n)`, and the save lives in memory so the player's IndexedDB save is never read
 * or written. `&live=1` is the same for AI play mode in a visible window: audio stays on and the
 * viewport follows the window instead of the recorder's fixed 1280×720.
 *
 * Both are ignored unless the agent bridge is in the bundle: dev builds, and `npm run bootstrap:ai-training-build`
 * (`VITE_AGENT_BRIDGE=1`, see `vite.config.ts`). A normal production build can't be put in either.
 *
 * Decided once, at import, because the store picks its storage when it is created.
 */
export enum RunMode {
  NORMAL = 'normal',
  RECORD = 'record',
  LIVE = 'live',
}

/** Whether this build carries `window.__zdayAgent`. */
export const AGENT_BRIDGE_AVAILABLE: boolean =
  import.meta.env.DEV || import.meta.env.VITE_AGENT_BRIDGE === '1';

/** The run mode a page with this query string gets. */
export function parseRunMode(search: string, bridgeAvailable: boolean): RunMode {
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
