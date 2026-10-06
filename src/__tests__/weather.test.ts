import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({
  get: vi.fn(async () => null),
  set: vi.fn(async () => undefined),
  del: vi.fn(async () => undefined),
}));

import { RAIN_SCHEDULE } from '../entities/world/LightingConfig';
import { Weather, weatherRuntime } from '../entities/world/Weather';
import { freshDefaultGlobalState, globalStore } from '../state/globalStore';
import { planRain, WeatherSystem } from '../systems/world/WeatherSystem';

describe('planRain', () => {
  it('is deterministic per seed and day', () => {
    expect(planRain(7, 3)).toEqual(planRain(7, 3));
  });

  it('rains on roughly chancePerDay of days, inside the day bounds', () => {
    let wet = 0;
    for (let d = 0; d < 1000; d++) {
      const plan = planRain(1234, d);
      if (!plan) continue;
      wet++;
      expect(plan.start).toBeGreaterThanOrEqual(RAIN_SCHEDULE.minStart);
      expect(plan.end).toBeLessThanOrEqual(RAIN_SCHEDULE.maxEnd);
      expect(plan.end - plan.start).toBeGreaterThanOrEqual(RAIN_SCHEDULE.minDuration - 1e-9);
      expect(plan.end - plan.start).toBeLessThanOrEqual(RAIN_SCHEDULE.maxDuration + 1e-9);
    }
    expect(wet / 1000).toBeGreaterThan(RAIN_SCHEDULE.chancePerDay - 0.07);
    expect(wet / 1000).toBeLessThan(RAIN_SCHEDULE.chancePerDay + 0.07);
  });
});

describe('WeatherSystem', () => {
  it('rains inside the planned window and clears outside it', () => {
    let seed = 0;
    while (!planRain(seed, 0)) seed++;
    const plan = planRain(seed, 0)!;
    globalStore.setState({ ...freshDefaultGlobalState(), timeOfDay: 0 });
    weatherRuntime.set(Weather.CLEAR);
    const system = new WeatherSystem(seed);

    system.update();
    expect(weatherRuntime.weather).toBe(Weather.CLEAR);
    globalStore.setState({ timeOfDay: (plan.start + plan.end) / 2 });
    system.update();
    expect(weatherRuntime.weather).toBe(Weather.RAIN);
    globalStore.setState({ timeOfDay: Math.min(plan.end + 0.01, 0.99) });
    system.update();
    expect(weatherRuntime.weather).toBe(Weather.CLEAR);
  });

  it('rolls the next day when the clock wraps', () => {
    let seed = 0;
    while (planRain(seed, 0) || !planRain(seed, 1)) seed++;
    const plan = planRain(seed, 1)!;
    globalStore.setState({ ...freshDefaultGlobalState(), timeOfDay: 0.99 });
    weatherRuntime.set(Weather.CLEAR);
    const system = new WeatherSystem(seed);
    system.update();
    globalStore.setState({ timeOfDay: (plan.start + plan.end) / 2 });
    system.update();
    expect(weatherRuntime.weather).toBe(Weather.RAIN);
  });
});
