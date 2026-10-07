/**
 * WeatherSystem — decides when it rains, on the day/night clock.
 *
 * Each day has a plan: no rain, or one shower at a window of the day (`RAIN_SCHEDULE`). A plan is
 * a pure function of `(seed, dayIndex)`, so anything holding the seed and the clock derives the
 * same weather. In multiplayer only the host runs `update`; it is the one that calls
 * `weatherRuntime.set`, and joiners follow that change instead of ticking this.
 *
 * The clock is `globalStore.timeOfDay`, the same one `LightingSystem` advances, so sleeping and
 * loading move the weather with the hour. `weatherRuntime.set` fires only when the scheduled
 * weather changes, so a manual override (the play-test hook) holds until the next window edge.
 */
import { RAIN_SCHEDULE } from '../../entities/world/LightingConfig';
import { Weather, weatherRuntime } from '../../entities/world/Weather';
import { globalStore } from '../../state/globalStore';
import { cosmeticRandom } from '../../Rng';

export interface RainPlan {
  /** Fractions of a day, `start < end`. */
  start: number;
  end: number;
}

/** mulberry32 — small seeded PRNG so a day's plan is reproducible. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The shower planned for `dayIndex`, or null for a dry day. */
export function planRain(seed: number, dayIndex: number): RainPlan | null {
  const random = seededRandom(Math.imul(seed ^ 0x9e3779b9, 31) + dayIndex * 0x85ebca6b);
  const { chancePerDay, minDuration, maxDuration, minStart, maxEnd } = RAIN_SCHEDULE;
  if (random() >= chancePerDay) return null;
  const duration = minDuration + random() * (maxDuration - minDuration);
  const start = minStart + random() * (maxEnd - duration - minStart);
  return { start, end: start + duration };
}

export class WeatherSystem {
  private plan: RainPlan | null;
  private lastTime: number;
  private scheduled: Weather | null = null;

  constructor(
    private readonly seed: number = Math.floor(cosmeticRandom() * 0x100000000),
    private dayIndex = 0,
  ) {
    this.lastTime = globalStore.getState().timeOfDay;
    this.plan = planRain(this.seed, this.dayIndex);
  }

  update(): void {
    const time = globalStore.getState().timeOfDay;
    // The clock only moves forward, so a drop means it wrapped past midnight (or a sleep did).
    if (time < this.lastTime) {
      this.dayIndex++;
      this.plan = planRain(this.seed, this.dayIndex);
    }
    this.lastTime = time;

    const raining = this.plan !== null && time >= this.plan.start && time < this.plan.end;
    const next = raining ? Weather.RAIN : Weather.CLEAR;
    if (next === this.scheduled) return;
    this.scheduled = next;
    weatherRuntime.set(next);
  }
}
