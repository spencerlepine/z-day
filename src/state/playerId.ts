import { get, set } from 'idb-keyval';

const PLAYER_ID_KEY = 'player-id';

/**
 * The player's self-chosen id, kept in IndexedDB beside the saves but outside any save slot so it
 * survives "new game". Asked once per browser through the built-in prompt, with no validation;
 * dismissing the prompt saves nothing, so the next page load asks again.
 */
export async function ensurePlayerId(): Promise<string | null> {
  const existing = await get<string>(PLAYER_ID_KEY);
  if (existing) return existing;
  const entered = window.prompt('Enter your player ID')?.trim();
  if (!entered) return null;
  await set(PLAYER_ID_KEY, entered);
  return entered;
}
