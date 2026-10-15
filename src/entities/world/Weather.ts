/**
 * The weather — a leaf module because both `LightingSystem` (streaks, cool tint) and
 * `MusicSystem` (the rain beds and thunder) follow it.
 *
 * Two parts. `weather` is the world's scheduled weather: one for everyone, set by `WeatherSystem`
 * from the day/night clock (also `debug.world.setWeather`), and what multiplayer shares. `allowed`
 * is where this player stands: the weathers their biome lists (`content/data/biomes/`, set each
 * frame on the overworld), or null for no opinion (a room). `here` is what this player sees: the
 * scheduled weather if their biome lists it, else clear — a shower over the forest stays dry in
 * the desert. Listeners fire when `here` changes, from either side.
 *
 * Transient and never persisted: a load starts clear, then `WeatherSystem` re-applies whatever
 * the day/night clock says.
 */
export enum Weather {
	CLEAR = 'clear',
	RAIN = 'rain',
}

export const weatherRuntime = {
	weather: Weather.CLEAR,
	allowed: null as readonly string[] | null,
	_listeners: new Set<(weather: Weather) => void>(),

	/** The weather this player sees where they stand. */
	get here(): Weather {
		return this.allowed === null || this.allowed.includes(this.weather)
			? this.weather
			: Weather.CLEAR;
	},

	/** Subscribes to every change of `here`. Returns an unsubscribe fn. */
	onChange(fn: (weather: Weather) => void): () => void {
		this._listeners.add(fn);
		return () => this._listeners.delete(fn);
	},
	/** Sets the scheduled weather. */
	set(weather: Weather) {
		if (weather === this.weather) return;
		this.update(() => (this.weather = weather));
	},
	/** Sets the weathers the player's biome lists; null = no opinion. */
	setAllowed(allowed: readonly string[] | null) {
		if (allowed === this.allowed) return;
		this.update(() => (this.allowed = allowed));
	},
	update(change: () => void) {
		const before = this.here;
		change();
		const after = this.here;
		if (after !== before) for (const fn of this._listeners) fn(after);
	},
};
