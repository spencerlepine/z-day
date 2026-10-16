import { get, set } from 'idb-keyval';
import { cosmeticRandom } from '../Rng';

const PLAYER_ID_KEY = 'player-id';

/**
 * The player's self-chosen id, kept in IndexedDB beside the saves but outside any save slot so it
 * survives "new game". Asked once per browser through the built-in prompt, with no validation;
 * dismissing the prompt saves nothing, so the next visit to Choose Slot asks again.
 */
export async function ensurePlayerId(): Promise<string | null> {
	const existing = await get<string>(PLAYER_ID_KEY);
	if (existing) return existing;
	// Pre-filled with a random placeholder, so OK alone is enough to play. `cosmeticRandom`, not
	// `simRandom`: the id sits outside every save and gameplay never reads it, so drawing it from the
	// sim stream would only shift the rolls after it.
	const placeholder = `user-${Math.floor(100000 + cosmeticRandom() * 900000)}`;
	const entered = window.prompt('Enter your player ID', placeholder)?.trim();
	if (!entered) return null;
	await set(PLAYER_ID_KEY, entered);
	return entered;
}
