/**
 * The weather — a leaf module because both `LightingSystem` (streaks, cool tint) and
 * `MusicSystem` (the rain beds and thunder) follow it.
 *
 * Transient and never persisted: a load starts clear, then `WeatherSystem` re-applies whatever
 * the day/night clock says. `weatherRuntime.set` is the single entry point (also used by the
 * play-test harness, via `window.__weather`).
 */
export enum Weather {
  CLEAR = 'clear',
  RAIN = 'rain',
}

export const weatherRuntime = {
  weather: Weather.CLEAR,
  _listeners: new Set<(weather: Weather) => void>(),

  /** Subscribes to every change. Returns an unsubscribe fn. */
  onChange(fn: (weather: Weather) => void): () => void {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  },
  set(weather: Weather) {
    if (weather === this.weather) return;
    this.weather = weather;
    for (const fn of this._listeners) fn(weather);
  },
};
