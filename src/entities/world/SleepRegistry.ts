/**
 * SleepRegistry — what the player can sleep in, and the tuning for a night's sleep (`SleepSystem`).
 *
 * A sleep spot is either map furniture — an object-sheet object named here, found on the chunk's
 * tiles, so a bed needs no interactable and no map-generator change — or a placed item declaring
 * `_sleepSpot` (the sleeping bag). A new bed is one name in this set. Wrecked variants (the torn
 * bag, the collapsed cot, the cot with a skeleton on it) are deliberately left out.
 */

export const SLEEP_SPOT_OBJECTS: ReadonlySet<string> = new Set([
  'sleeping-bag-vertical',
  'sleeping-bag-tan-vertical',
  'cot-vertical',
  'cot-bare-vertical',
  'triage-cot-vertical',
  'triage-cot-bloodied-vertical',
  'single-bed-vertical',
  'single-bed-ransacked-vertical',
  'narrow-bed-vertical',
  'narrow-bed-ransacked-vertical',
  'double-bed-vertical',
  'double-bed-ransacked-vertical',
  'bunk-bed-vertical',
  'bunk-bed-head-south-vertical',
  'bunk-bed-stripped-vertical',
  'bunk-bed-stripped-head-south-vertical',
]);

/**
 * Pixels between the player's centre and a spot's rectangle within which a use press sleeps —
 * zero when standing on a sleeping bag, and close enough to reach a solid bed from its side.
 */
export const SLEEP_RANGE_PX = 10;

/**
 * When sleep is allowed: from dusk until dawn (`LIGHTING_CYCLE`), wrapping past midnight. Outside
 * it a press is refused, so the clock can't be spun back to morning over and over in daylight.
 */
export const SLEEP_FROM_TIME_OF_DAY = 0.70;
export const SLEEP_UNTIL_TIME_OF_DAY = 0.22;

export function isSleepTime(timeOfDay: number): boolean {
  return timeOfDay >= SLEEP_FROM_TIME_OF_DAY || timeOfDay < SLEEP_UNTIL_TIME_OF_DAY;
}

/** The clock on waking: the morning keyframe of `LIGHTING_CYCLE`, where a new game starts too. */
export const WAKE_TIME_OF_DAY = 0.32;

/** Milliseconds the screen holds black between the fade out and the fade back in. */
export const SLEEP_HOLD_MS = 900;

export const SLEEP_SOUND = '/sfx/world/sleep.ogg';
