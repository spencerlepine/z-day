import { Weather } from '../entities/world/Weather';
import { loadEntries } from './yamlRegistry';

/** When a weather comes, on the day/night clock. Fractions of a day. */
export interface WeatherSchedule {
	/** Chance a given day has a spell at all. */
	chancePerDay: number;
	/** One spell's length range. */
	minDuration: number;
	maxDuration: number;
	/** A spell never starts before this, nor ends after `maxEnd`. */
	minStart: number;
	maxEnd: number;
}

/** Rain's screen-space tuning, in CSS pixels at the canvas's own resolution (field docs in rain.yaml). */
export interface RainFx {
	dropCount: number;
	tint: number;
	fadeSeconds: number;
	minSpeed: number;
	maxSpeed: number;
	slant: number;
	minAlpha: number;
	maxAlpha: number;
	minScaleX: number;
	maxScaleX: number;
	minScaleY: number;
	maxScaleY: number;
	edgeMargin: number;
}

/** One entry of `content/data/weather/*.yaml`. */
export interface WeatherDef<Fx = unknown> {
	id: Weather;
	nameKey: string;
	schedule: WeatherSchedule | null;
	fx: Fx | null;
}

export const WEATHER = loadEntries<WeatherDef>(
	import.meta.glob<string>('/content/data/weather/*.yaml', {
		query: '?raw',
		import: 'default',
		eager: true,
	}),
);

// Every Weather the game knows must have its content entry: fail at load, not mid-game.
for (const id of Object.values(Weather))
	if (!WEATHER[id])
		throw new Error(`content/data/weather: no entry for "${id}"`);

const rain = WEATHER[Weather.RAIN] as WeatherDef<RainFx>;
if (!rain.schedule || !rain.fx)
	throw new Error(
		'content/data/weather/rain.yaml: rain needs a schedule and fx',
	);

/** When it rains: at most one shower a day. */
export const RAIN_SCHEDULE: Readonly<WeatherSchedule> = rain.schedule;
/** Rain's streaks and tint. */
export const RAIN: Readonly<RainFx> = rain.fx;
