import type { MountedWeaponDef } from '../entities/world/MountedWeaponRegistry';
import { text } from './locales';
import { loadEntries } from './yamlRegistry';

/**
 * The optional fields an entry of `content/data/mounted-weapons/*.yaml` writes as its empty value ('', 0 or
 * null) when they do not apply. The def leaves them unset, which is what the game tests for: `_coneDegreeSize`
 * of 0 would be a zero-width cone, a `_shakeExplosion` of 0 would still shake (at nothing).
 */
const UNSET_WHEN_EMPTY = [
	'hull',
	'gunnerCropBottom',
	'gunnerLift',
	'gunnerOffset',
	'tracerSprite',
	'round',
	'_directionFacing',
	'_coneDegreeSize',
	'_shakeExplosion',
] as const;

type Optional = (typeof UNSET_WHEN_EMPTY)[number];

/**
 * One entry of `content/data/mounted-weapons/*.yaml`; the fields are documented in its `_common.yaml`. The same
 * shape as `MountedWeaponDef` except that the name is a locale key and every optional field is written out.
 */
export type MountedWeaponEntry = Omit<MountedWeaponDef, 'name' | Optional> & {
	nameKey: string;
} & {
	[K in Optional]: NonNullable<MountedWeaponDef[K]> | '' | 0 | null;
};

const MODULES = import.meta.glob<string>(
	'/content/data/mounted-weapons/*.yaml',
	{
		query: '?raw',
		import: 'default',
		eager: true,
	},
);

function toDef({ nameKey, ...entry }: MountedWeaponEntry): MountedWeaponDef {
	const def: Record<string, unknown> = { ...entry, name: text(nameKey) };
	for (const key of UNSET_WHEN_EMPTY)
		if (def[key] === '' || def[key] === 0 || def[key] === null) delete def[key];
	return def as unknown as MountedWeaponDef;
}

/** Every mounted gun by id, in file order (guns, launchers, sentries, vehicles), as the game's `MountedWeaponDef`. */
export const MOUNTED_WEAPONS: Readonly<Record<string, MountedWeaponDef>> =
	Object.fromEntries(
		Object.values(loadEntries<MountedWeaponEntry>(MODULES)).map(
			(entry): [string, MountedWeaponDef] => [entry.id, toDef(entry)],
		),
	);
