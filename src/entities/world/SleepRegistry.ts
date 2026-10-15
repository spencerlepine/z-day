/**
 * SleepRegistry — when the player may sleep, and in what (`SleepSystem`). The tuning and the list of
 * sleep-spot objects are `sleep` in `content/config/game.yaml`.
 *
 * A sleep spot is either map furniture — an object-sheet object named in `sleep.spotObjects`, found on
 * the chunk's tiles, so a bed needs no interactable and no map-generator change — or a placed item
 * declaring `_sleepSpot` (the sleeping bag).
 */
import { GAME_CONFIG } from '../../content/gameConfig';

const SPOT_OBJECTS: ReadonlySet<string> = new Set(
	GAME_CONFIG.sleep.spotObjects,
);

/** Whether the object-sheet object `name` is something the player can sleep in. */
export function isSleepSpotObject(name: string): boolean {
	return SPOT_OBJECTS.has(name);
}

/** Whether the clock is in the night window (dusk until dawn, wrapping past midnight) sleep is allowed in. */
export function isSleepTime(timeOfDay: number): boolean {
	const { fromTimeOfDay, untilTimeOfDay } = GAME_CONFIG.sleep;
	return timeOfDay >= fromTimeOfDay || timeOfDay < untilTimeOfDay;
}
