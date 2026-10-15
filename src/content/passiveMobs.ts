import type { Range } from '../entities/actors/AiConfig';
import { loadEntries } from './yamlRegistry';

/**
 * Which behaviour drives a passive mob. Each value has a `content/data/ai-types/<aiType>.yaml` and a
 * system under `src/systems/actors/` that asks `passiveMobsFor` for its mobs. Only `rodent` is
 * migrated so far; see `content/data/ai-types/TODO.txt` for the rest.
 */
export type PassiveAiType = 'rodent' | 'crow' | 'bat' | 'deer' | 'dog';

/** One entry of `content/data/passive-mobs/*.yaml`; `sounds` and `stats` take their keys from the aiType. */
export interface PassiveMobDef<
	Sounds = Record<string, string | Range | null>,
	Stats = Record<string, unknown>,
> {
	id: string;
	aiType: PassiveAiType;
	/** Served folder holding one `<animation>.json` + strip png per entry of `animations`. */
	sprite: string;
	animations: string[];
	sounds: Sounds;
	stats: Stats;
}

const MODULES = import.meta.glob<string>('/content/data/passive-mobs/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/** Every passive mob by id. */
export const PASSIVE_MOBS = loadEntries<PassiveMobDef>(MODULES);

/** The passive mobs one AI drives, in file order, typed by that AI's own sounds/stats. */
export function passiveMobsFor<Sounds, Stats>(
	aiType: PassiveAiType,
): PassiveMobDef<Sounds, Stats>[] {
	return Object.values(PASSIVE_MOBS).filter(
		(mob) => mob.aiType === aiType,
	) as unknown as PassiveMobDef<Sounds, Stats>[];
}
