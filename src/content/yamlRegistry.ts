import { parse } from 'yaml';

/**
 * The pattern every `content/data/<folder>/` registry loads through. A folder is read with an eager
 * `import.meta.glob` (so the YAML is bundled into the build, never fetched) and handed here:
 *
 *   const MODULES = import.meta.glob<string>('/content/data/passive-mobs/*.yaml',
 *     { query: '?raw', import: 'default', eager: true });
 *   export const PASSIVE_MOBS = loadEntries<PassiveMobDef>(MODULES);
 *
 * The game never lists ids: it asks a registry for what it needs (by `aiType`, by table id, ...), so
 * adding a mob is adding a file under `content/data/`. The shape of each file is enforced by that
 * folder's `_common.yaml` and by `content/content.test.ts`, which is why no validation lives here
 * beyond what a lookup cannot survive without.
 */
export type RawYaml = Readonly<Record<string, string>>;

/** `/content/data/x/rat.yaml` -> `rat`. */
const fileName = (path: string) =>
	path.slice(path.lastIndexOf('/') + 1).replace(/\.ya?ml$/, '');

/** The files of a folder, `_common.yaml` (the schema, not content) left out, in path order. */
function contentFiles(modules: RawYaml): [string, unknown][] {
	return Object.keys(modules)
		.sort()
		.filter((path) => fileName(path) !== '_common')
		.map((path) => [path, parse(modules[path])]);
}

/** A folder of list files (one or many `id`ed entries each) as `id` -> entry. Duplicate ids throw. */
export function loadEntries<T extends { id: string }>(
	modules: RawYaml,
): Readonly<Record<string, T>> {
	const byId: Record<string, T> = {};
	for (const [path, list] of contentFiles(modules)) {
		for (const entry of (list ?? []) as T[]) {
			if (entry.id in byId)
				throw new Error(`${path}: duplicate id "${entry.id}" in its folder`);
			byId[entry.id] = entry;
		}
	}
	return byId;
}

/** A folder of one-map files as file name -> map (`ai-types/rodent.yaml` -> `rodent`). */
export function loadMaps<T>(modules: RawYaml): Readonly<Record<string, T>> {
	return Object.fromEntries(
		contentFiles(modules).map(([path, map]) => [fileName(path), map as T]),
	);
}
