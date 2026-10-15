import type { WorldEffectDef } from '../entities/world/WorldEffectRegistry';
import { loadEntries } from './yamlRegistry';

/** One entry of `content/data/world/effects/*.yaml`; the fields are documented in its `_common.yaml`. */
export interface WorldEffectEntry extends WorldEffectDef {
	id: string;
}

const MODULES = import.meta.glob<string>('/content/data/world/effects/*.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

/** Every ambient world effect by id (`WorldEffectType` value), as the `WorldEffectDef` the game draws. */
export const WORLD_EFFECTS: Readonly<Record<string, WorldEffectDef>> =
	Object.fromEntries(
		Object.values(loadEntries<WorldEffectEntry>(MODULES)).map(
			({ id, ...def }): [string, WorldEffectDef] => [id, def],
		),
	);
