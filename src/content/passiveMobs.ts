import type { Range } from '../entities/actors/AiConfig';
import {
	DeathAnimationKind,
	type DeathAnimationSet,
} from '../entities/DeathAnimation';
import { aiFrameDurations } from './aiTypes';
import { loadEntries } from './yamlRegistry';

/**
 * Which behaviour drives a passive mob. Each value has a `content/data/ai-types/<aiType>.yaml` and a
 * system under `src/systems/actors/` that asks `passiveMobsFor` for its mobs.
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
	/** The loot table rolled when it is killed (`loot-tables/`); null = drops nothing. */
	lootTableId: string | null;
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

/** The hitbox fields a death sheet's ground row is read from. */
interface FeetBox {
	hitboxOffsetY: number;
	hitboxH: number;
}

const DEATH_ANIMATIONS = new Map<string, DeathAnimationSet | null>();

/**
 * The death animation a passive mob plays on the kill, or null for one that has no `death` in its
 * `animations` (vanishes as before). Built by convention, never written in the YAML: the sheet is
 * `<sprite>death.json`, its cadence the aiType's `frameDurations.death`, and the corpse stands on
 * the hitbox bottom (`hitboxOffsetY + hitboxH`). One shared object per mob, so the entity and
 * `DeathAnimationSystem` (which preloads every sheet) agree on it.
 */
export function deathAnimationsOf(
	mob: PassiveMobDef<object, object>,
): DeathAnimationSet | null {
	if (!DEATH_ANIMATIONS.has(mob.id)) {
		const feet = mob.stats as Partial<FeetBox>;
		DEATH_ANIMATIONS.set(
			mob.id,
			mob.animations.includes('death')
				? {
						[DeathAnimationKind.DEFAULT]: {
							atlas: `${mob.sprite}death.json`,
							animation: 'death',
							frameDuration: aiFrameDurations(mob.aiType).death,
							groundRowPx: (feet.hitboxOffsetY ?? 0) + (feet.hitboxH ?? 0),
						},
					}
				: null,
		);
	}
	return DEATH_ANIMATIONS.get(mob.id) ?? null;
}
