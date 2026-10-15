import type { Range } from '../entities/actors/AiConfig';
import { loadEntries } from './yamlRegistry';

/**
 * Which behaviour drives a passive mob. Each value has a `content/data/ai-types/<aiType>.yaml` and a
 * system under `src/systems/actors/` that asks `passiveMobsFor` for its mobs. `deer` is not
 * migrated yet; see `content/data/ai-types/TODO.txt`.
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

/**
 * The passive mobs one AI drives, in file order, typed as that AI's own mob shape (`D`, a
 * `PassiveMobDef<Sounds, Stats>`; each `entities/actors/<Ai>Types.ts` exports its shape).
 */
export function passiveMobsFor<D extends PassiveMobDef<object, object>>(
	aiType: PassiveAiType,
): D[] {
	return Object.values(PASSIVE_MOBS).filter(
		(mob) => mob.aiType === aiType,
	) as unknown as D[];
}

/** `passiveMobsFor` keyed by mob id, for a system that looks its mobs up by the type it rolled or saved. */
export function passiveMobsById<D extends PassiveMobDef<object, object>>(
	aiType: PassiveAiType,
): Readonly<Record<string, D>> {
	return Object.fromEntries(
		passiveMobsFor<D>(aiType).map((mob) => [mob.id, mob]),
	);
}
