import {
	AbilityKind,
	type EnemyAbility,
} from '../entities/actors/EnemyAbilities';
import type {
	BossDef,
	EnemyInventoryEntry,
	EnemyRole,
	EnemyStats,
	EnemyType,
	EnemyTypeDef,
	SubmergedConfig,
} from '../entities/actors/EnemyTypes';
import { DeathAnimationKind } from '../entities/DeathAnimation';
import type { DamageType } from '../entities/traits/DamageType';
import type { DebuffApplication } from '../entities/traits/Debuffs';
import type { SprintConfig, StaminaConfig } from '../entities/traits/Stamina';
import type {
	CharacterId,
	DialogSceneDef,
	StorySceneId,
} from '../entities/world/StoryScenes';
import { text } from './locales';
import { loadEntries } from './yamlRegistry';

/**
 * `content/data/hostile-mobs/` and `content/data/bosses/` as the game reads them: one `EnemyTypeDef`
 * per entry, keyed by id. Every field is documented in each folder's `_common.yaml`; this file only
 * turns the YAML's spelling into the def (locale keys resolved, `''` = none, the death sheet found by
 * the folder's naming scheme), so adding a mob is adding a file.
 */

/** A YAML sound path: `''` = silent. */
type SoundsYaml = Record<
	| 'attackSound'
	| 'hurtSound'
	| 'deathSound'
	| 'spawnSound'
	| 'walkSound'
	| 'idleSound'
	| 'spotSound',
	string
> & { idleSoundInterval: [number, number] };

/** One ability as the YAML spells it; `kind` and the per-kind fields are checked by `toAbility`. */
type AbilityYaml = Record<string, unknown> & { kind: string; id: string };

/** The fields hostile-mobs and bosses share. */
interface EnemyYaml {
	id: string;
	nameKey: string;
	descKey: string;
	sprite: string;
	sheetCell: number;
	animations: string[];
	attackSprite: string;
	portrait: string;
	sounds: SoundsYaml;
	stats: EnemyStats;
	run: { speed: number; frameDuration: number };
	death: { animation: string; frameDuration: number; groundRowPx: number };
	lootTableId: string | null;
	inventory: EnemyInventoryEntry[];
	abilities: AbilityYaml[];
	stamina: StaminaConfig | null;
}

interface HostileMobYaml extends EnemyYaml {
	role: Exclude<EnemyRole, 'boss'>;
	biteCausesBleed: number;
	sprint: SprintConfig | null;
	passive: { stopDistance: number; pauseDuration: number } | null;
	submerged:
		| (Omit<SubmergedConfig, 'emergeSound' | 'sinkSound'> &
				Record<'emergeSound' | 'sinkSound', string>)
		| null;
	wildlife: boolean;
}

interface BossYaml extends EnemyYaml {
	boss: Omit<BossDef, 'name'>;
	dialogScene: {
		id: string;
		lines: { speaker: string; textKey: string }[];
	} | null;
}

const glob = {
	hostile: import.meta.glob<string>('/content/data/hostile-mobs/*.yaml', {
		query: '?raw',
		import: 'default',
		eager: true,
	}),
	bosses: import.meta.glob<string>('/content/data/bosses/*.yaml', {
		query: '?raw',
		import: 'default',
		eager: true,
	}),
};

const orNull = (path: string): string | null => path || null;

/** URL of one animation atlas in a sprite folder named the `sheetCell` way: `<N>x<N>-<anim>-sheet.json`, or `<anim>.json` for 0. */
function atlasUrl(folder: string, sheetCell: number, anim: string): string {
	return sheetCell
		? `${folder}${sheetCell}x${sheetCell}-${anim}-sheet.json`
		: `${folder}${anim}.json`;
}

/** The ability kinds the YAML may name, as the engine's enum. */
const ABILITY_KINDS = new Set<string>(Object.values(AbilityKind));

/**
 * One YAML ability as the engine's `EnemyAbility`. The fields are the engine's own (see
 * `EnemyAbilities.ts`), so this only checks the kind and drops a `null` debuff; a throw's
 * `projectileId` is checked against `content/data/projectiles/` by the content tests.
 */
function toAbility(owner: string, a: AbilityYaml): EnemyAbility {
	if (!ABILITY_KINDS.has(a.kind))
		throw new Error(`${owner}: ability "${a.id}" has unknown kind "${a.kind}"`);
	if (a.kind === AbilityKind.THROW && typeof a.projectileId !== 'string')
		throw new Error(`${owner}: throw "${a.id}" names no projectileId`);
	const { debuff, damageType, ...rest } = a;
	return {
		...rest,
		...(debuff ? { debuff: debuff as DebuffApplication } : {}),
		...(damageType ? { damageType: damageType as DamageType } : {}),
	} as unknown as EnemyAbility;
}

function toDef(e: EnemyYaml, role: EnemyRole): EnemyTypeDef {
	const s = e.sounds;
	return {
		name: text(e.nameKey),
		description: text(e.descKey),
		role,
		sprite: e.sprite,
		sheetCell: e.sheetCell,
		animations: e.animations,
		attackSprite: e.attackSprite,
		portrait: e.portrait || undefined,
		sounds: {
			attackSound: s.attackSound,
			hurtSound: s.hurtSound,
			deathSound: orNull(s.deathSound),
			spawnSound: orNull(s.spawnSound),
			walkSound: orNull(s.walkSound),
			idleSound: orNull(s.idleSound),
			spotSound: orNull(s.spotSound),
			idleSoundInterval: s.idleSoundInterval,
		},
		stats: e.stats,
		run: e.run,
		lootTableId: e.lootTableId || null,
		inventory: e.inventory.length > 0 ? e.inventory : undefined,
		abilities:
			e.abilities.length > 0
				? e.abilities.map((a) => toAbility(e.id, a))
				: undefined,
		stamina: e.stamina ?? undefined,
		deathAnimations: {
			[DeathAnimationKind.DEFAULT]: {
				atlas: atlasUrl(e.sprite, e.sheetCell, e.death.animation),
				animation: e.death.animation,
				...(e.death.frameDuration
					? { frameDuration: e.death.frameDuration }
					: {}),
				groundRowPx: e.death.groundRowPx,
			},
		},
	};
}

function hostileDef(e: HostileMobYaml): EnemyTypeDef {
	const def = toDef(e, e.role);
	if (e.biteCausesBleed > 0) def.biteCausesBleed = e.biteCausesBleed;
	if (e.sprint) def.sprint = e.sprint;
	if (e.passive) def.passive = e.passive;
	if (e.submerged)
		def.submerged = {
			...e.submerged,
			emergeSound: orNull(e.submerged.emergeSound),
			sinkSound: orNull(e.submerged.sinkSound),
		};
	if (e.wildlife) def.wildlife = true;
	return def;
}

function bossDef(e: BossYaml): EnemyTypeDef {
	const def = toDef(e, 'boss');
	def.boss = { ...e.boss, name: def.name };
	if (e.dialogScene)
		def.dialogScene = {
			id: e.dialogScene.id as StorySceneId,
			lines: e.dialogScene.lines.map((line) => ({
				speaker: line.speaker as CharacterId,
				text: text(line.textKey),
			})),
		} as DialogSceneDef;
	return def;
}

/**
 * Every hostile mob and boss by id. Mutable on purpose: the AI-contract test fixtures register their
 * dummy types here (`__tests__/contract/fixtures.ts`).
 */
export const ENEMY_TYPES: Record<EnemyType, EnemyTypeDef> = {};
for (const e of Object.values(loadEntries<HostileMobYaml>(glob.hostile)))
	ENEMY_TYPES[e.id] = hostileDef(e);
for (const e of Object.values(loadEntries<BossYaml>(glob.bosses))) {
	if (e.id in ENEMY_TYPES)
		throw new Error(`bosses/${e.id}: id already used by a hostile mob`);
	ENEMY_TYPES[e.id] = bossDef(e);
}

/** Every distinct sprite folder across all enemy types, for bulk animation loading. */
export function enemySpriteFolders(): string[] {
	return [...new Set(Object.values(ENEMY_TYPES).map((def) => def.sprite))];
}

/** URL of one animation atlas inside an enemy sprite folder, by the naming scheme its types declare (`sheetCell`). */
export function enemyAnimAtlasUrl(folder: string, anim: string): string {
	const def = Object.values(ENEMY_TYPES).find((d) => d.sprite === folder);
	return atlasUrl(folder, def?.sheetCell ?? 0, anim);
}
