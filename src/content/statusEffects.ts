import { DamageType } from '../entities/traits/DamageType';
import { StatMultiplier } from '../entities/traits/StatMultiplier';
import { loadEntries, loadMaps } from './yamlRegistry';

/** The stats a `stat` effect can name. The first three are `StatMultiplier`s; the stamina pair feed `StaminaPool.setModifiers`. */
export type StatusStat =
	'speed' | 'attack' | 'maxHealth' | 'staminaMax' | 'staminaDrain';

export type StatusEffect =
	| { type: 'stat'; stat: StatusStat; multiplier: number }
	| { type: 'tick'; amount: number; interval: number }
	| { type: 'resist'; damageType: DamageType; fraction: number }
	| { type: 'ability'; abilityId: string };

/** One entry of `content/data/status-effects/*.yaml`; the fields are documented in its `_common.yaml`. */
export interface StatusEffectDef {
	id: string;
	kind: 'buff' | 'debuff';
	nameKey: string;
	sprite: string;
	theme: { fill: string; border?: string };
	duration: number;
	damageType: DamageType | '';
	effects: StatusEffect[];
}

const MODULES = import.meta.glob<string>(
	'/content/data/status-effects/*.yaml',
	{
		query: '?raw',
		import: 'default',
		eager: true,
	},
);

/** Every buff and debuff by id. */
export const STATUS_EFFECTS = loadEntries<StatusEffectDef>(MODULES);

// The English strings, until a locale loader owns this. A def is declared with its nameKey, and shown with its name.
const LOCALES = import.meta.glob<string>('/content/locales/en.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});
const EN = loadMaps<Record<string, string>>(LOCALES).en;

/** The effect's display name, from the locale. */
export function statusEffectName(def: StatusEffectDef): string {
	const name = EN[def.nameKey];
	if (name === undefined) throw new Error(`missing locale key ${def.nameKey}`);
	return name;
}

const STAT_MULTIPLIERS: Partial<Record<StatusStat, StatMultiplier>> = {
	speed: StatMultiplier.SPEED,
	attack: StatMultiplier.ATTACK,
	maxHealth: StatMultiplier.HEALTH,
};

type StatEffect = Extract<StatusEffect, { type: 'stat' }>;
const statEffects = (def: StatusEffectDef) =>
	def.effects.filter((e): e is StatEffect => e.type === 'stat');

/** The effect's `stat` entries on `StatMultiplier`s, or undefined when it scales none. Duplicate stats multiply. */
export function statMultipliers(
	def: StatusEffectDef,
): Partial<Record<StatMultiplier, number>> | undefined {
	const out: Partial<Record<StatMultiplier, number>> = {};
	for (const { stat, multiplier } of statEffects(def)) {
		const key = STAT_MULTIPLIERS[stat];
		if (key) out[key] = (out[key] ?? 1) * multiplier;
	}
	return Object.keys(out).length ? out : undefined;
}

/** The product of the effect's `stat` entries for one stamina stat, or undefined when it does not touch it. */
export function staminaMultiplier(
	def: StatusEffectDef,
	stat: 'staminaMax' | 'staminaDrain',
): number | undefined {
	const hits = statEffects(def).filter((e) => e.stat === stat);
	return hits.length ? hits.reduce((p, e) => p * e.multiplier, 1) : undefined;
}

/** The ability ids the effect switches on, or undefined when it has none. */
export function abilitiesOf(def: StatusEffectDef): string[] | undefined {
	const ids = def.effects.flatMap((e) =>
		e.type === 'ability' ? [e.abilityId] : [],
	);
	return ids.length ? ids : undefined;
}
