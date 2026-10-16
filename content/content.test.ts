import { existsSync, readdirSync, readFileSync } from 'fs';
import { basename, dirname, join } from 'path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { Difficulty } from '../src/entities/world/Difficulty';
import { GROUND_TILESETS, OBJECT_SHEET_DIRS, servedFile } from './servedPaths';

// Every content YAML file, relative to content/.
const CONTENT_DIR = __dirname;
const REPO_ROOT = join(__dirname, '..');
const yamlFiles = (readdirSync(CONTENT_DIR, { recursive: true }) as string[])
	.filter((f) => /\.ya?ml$/.test(f))
	.sort();
const load = (file: string): unknown =>
	parse(readFileSync(join(CONTENT_DIR, file), 'utf8'));

// An asset reference is any string value that looks like a served asset path, e.g. /audio/music/day-20.ogg or /art/ui/hud/x.png.
const ASSET_PATH = /^\/[\w./-]+\.(png|json|ogg|mp3|wav)$/;

function assetPaths(value: unknown): string[] {
	if (typeof value === 'string') return ASSET_PATH.test(value) ? [value] : [];
	if (Array.isArray(value)) return value.flatMap(assetPaths);
	if (value && typeof value === 'object')
		return Object.values(value).flatMap(assetPaths);
	return [];
}

describe('content asset paths', () => {
	it.each(yamlFiles)(
		'%s points only at assets that exist under src/assets',
		(file) => {
			const missing = [...new Set(assetPaths(load(file)))].filter(
				(p) => !existsSync(join(REPO_ROOT, servedFile(p))),
			);
			expect(missing).toEqual([]);
		},
	);
});

// Content is checked by the shape of its fields, never by folder: a new registry, entry or mob is covered the
// moment it follows the naming below, with no test to edit.
//   id                  an entry's own id; unique within its folder
//   <x>Id / <x>Ids      a reference to some entry's id (mobId, itemId, ...); must exist
//   <x>File / <x>Files  a repo-relative file (licenseFiles, ...); must exist
//   sprite + animations a served folder holding one <animation>.json per state (and death.animation); sheetCell N: <N>x<N>-<animation>-sheet.json
//   weight              > 0       chance / <x>Chance   0..1       count / <x>Range   [min, max], min <= max
//   minQuantity + maxQuantity     1 <= min <= max     minDifficulty   '' (every tier) or a Difficulty tier (entities/world/Difficulty.ts)
const contentEntries = yamlFiles
	.filter((f) => basename(f) !== '_common.yaml')
	.map((file) => ({ file, data: load(file) }));

type Field = { at: string; key: string; value: unknown; owner: Json };
type Json = Record<string, unknown>;
function fields(value: unknown, at: string, out: Field[] = []): Field[] {
	if (Array.isArray(value))
		value.forEach((v, i) => fields(v, `${at}[${i}]`, out));
	else if (value && typeof value === 'object')
		for (const [key, v] of Object.entries(value as Json)) {
			out.push({ at: `${at}.${key}`, key, value: v, owner: value as Json });
			fields(v, `${at}.${key}`, out);
		}
	return out;
}
const allFields = contentEntries.flatMap(({ file, data }) =>
	fields(data, file),
);
const listed = (v: unknown) => (Array.isArray(v) ? v : [v]);

describe('content fields', () => {
	it('give each entry an id that is unique in its folder', () => {
		const seen = new Map<string, string>();
		const dupes: string[] = [];
		for (const { file, data } of contentEntries)
			for (const entry of Array.isArray(data) ? data : []) {
				const id = (entry as { id?: unknown })?.id;
				if (typeof id !== 'string') continue;
				const key = `${dirname(file)}/${id}`;
				if (seen.has(key)) dupes.push(`${file}: ${id} (also ${seen.get(key)})`);
				seen.set(key, file);
			}
		expect(dupes).toEqual([]);
	});

	it('reference ids that exist', () => {
		const ids = new Set(
			contentEntries.flatMap(({ data }) =>
				(Array.isArray(data) ? data : []).map((e) => (e as Json)?.id),
			),
		);
		const missing = allFields
			.filter(({ key }) => /.Ids?$/.test(key))
			.flatMap(({ at, value }) =>
				listed(value)
					.filter((v) => typeof v === 'string' && !ids.has(v))
					.map((v) => `${at}: ${v}`),
			);
		expect(missing).toEqual([]);
	});

	it('list only status effects that exist as `effects`', () => {
		const effectIds = new Set(
			contentEntries
				.filter(({ file }) => file.startsWith('data/status-effects/'))
				.flatMap(({ data }) =>
					(Array.isArray(data) ? data : []).map((e) => (e as Json)?.id),
				),
		);
		const missing = allFields
			.filter(({ key }) => key === 'effects')
			.flatMap(({ at, value }) =>
				listed(value)
					.filter((v) => typeof v === 'string' && !effectIds.has(v))
					.map((v) => `${at}: ${v}`),
			);
		expect(missing).toEqual([]);
	});

	// Fields that name entries of other folders by their bare id: a list of ids, or a map keyed by id (weights). The field is matched
	// by its path's tail (`.spawnTables`, or `.interactables[2].types`), so a `types` map means different folders under different rules.
	const FOLDER_REFS: Record<string, string[]> = {
		'.spawnTables': ['data/spawn-tables/'],
		'.weather': ['data/weather/'],
		'.fences': ['data/world/props/'],
		'.mountedWeapons': ['data/mounted-weapons/'],
		'.interactables[N].types': ['data/world/props/', 'data/containers/'],
		'.worldEffects[N].types': ['data/world/effects/'],
	};
	const tailOf = (at: string, depth: number) =>
		at
			.replace(/\[\d+\]/g, '[N]')
			.split(/(?=[.[])/)
			.slice(-depth)
			.join('');
	it.each(Object.entries(FOLDER_REFS))(
		'list only %s that exist in their folder',
		(tail, folders) => {
			const depth = tail.split(/(?=[.[])/).length;
			const ids = new Set(
				contentEntries
					.filter(({ file }) =>
						folders.some((folder) => file.startsWith(folder)),
					)
					.flatMap(({ data }) =>
						(Array.isArray(data) ? data : []).map((e) => (e as Json)?.id),
					),
			);
			const missing = allFields
				.filter(
					(f) =>
						tailOf(f.at, depth) === tail &&
						!folders.some((folder) => f.at.startsWith(folder)),
				)
				.flatMap(({ at, value }) =>
					(Array.isArray(value)
						? value
						: value && typeof value === 'object'
							? Object.keys(value)
							: [value]
					)
						.filter((v) => typeof v === 'string' && !ids.has(v))
						.map((v) => `${at}: ${v}`),
				);
			expect(missing).toEqual([]);
		},
	);

	it('name files that exist', () => {
		const missing = allFields
			.filter(({ key }) => /.Files?$/.test(key))
			.flatMap(({ at, value }) =>
				listed(value)
					.filter(
						(v) => typeof v === 'string' && !existsSync(join(REPO_ROOT, v)),
					)
					.map((v) => `${at}: ${v}`),
			);
		expect(missing).toEqual([]);
	});

	it('keep every sprite folder complete: one <animation>.json per state the entry lists', () => {
		// A `sprite` / `<x>Sprite` folder anywhere in an entry (a dog's tamedSprite, say) holds the entry's `animations`, and the sheet
		// its `death.animation` names. An entry with `sheetCell: N` names its sheets <N>x<N>-<animation>-sheet.json instead.
		const missing = contentEntries.flatMap(({ file, data }) =>
			(Array.isArray(data) ? data : []).flatMap((entry, i) => {
				const animations = (entry as Json)?.animations;
				if (!Array.isArray(animations)) return [];
				const death = ((entry as Json).death as Json | null)?.animation;
				const states = [
					...(animations as string[]),
					...(typeof death === 'string' ? [death] : []),
				];
				const cell = (entry as Json).sheetCell;
				const sheet = (anim: string) =>
					typeof cell === 'number' && cell > 0
						? `${cell}x${cell}-${anim}-sheet.json`
						: `${anim}.json`;
				return fields(entry, `${file}[${i}]`)
					.filter(
						({ key, value }) =>
							/[sS]prite$/.test(key) &&
							typeof value === 'string' &&
							value.endsWith('/'),
					)
					.flatMap(({ at, value }) =>
						states
							.map((anim) => `${value}${sheet(anim)}`)
							.filter((url) => !existsSync(join(REPO_ROOT, servedFile(url))))
							.map((url) => `${at}: ${url}`),
					);
			}),
		);
		expect(missing).toEqual([]);
	});

	it('keep weights, odds and ranges sane', () => {
		const bad = allFields.flatMap(({ at, key, value, owner }) => {
			if (key === 'weight' && !(typeof value === 'number' && value > 0))
				return [`${at}: weight must be > 0`];
			if (
				/(^c|C)hance$/.test(key) &&
				!(typeof value === 'number' && value >= 0 && value <= 1)
			)
				return [`${at}: must be 0..1`];
			if (
				(key === 'count' || /Range$/.test(key)) &&
				Array.isArray(value) &&
				value[0] > value[1]
			)
				return [`${at}: min > max`];
			if (
				key === 'maxQuantity' &&
				!(
					typeof value === 'number' &&
					typeof owner.minQuantity === 'number' &&
					owner.minQuantity >= 1 &&
					owner.minQuantity <= value
				)
			)
				return [`${at}: needs 1 <= minQuantity <= maxQuantity`];
			return [];
		});
		expect(bad).toEqual([]);
	});

	it('gate loot only on map difficulties that exist', () => {
		const tiers = new Set<unknown>(['', ...Object.values(Difficulty)]);
		const bad = allFields
			.filter(({ key, value }) => key === 'minDifficulty' && !tiers.has(value))
			.map(({ at, value }) => `${at}: ${String(value)}`);
		expect(bad).toEqual([]);
	});
});

// A _common.yaml is the schema for the other YAML files in its folder: each is a list of entries, and every
// entry has exactly the _common's fields, each value of the same kind as the _common's (null = a map or null; an <x>Id may be null).
type Kind = 'null' | 'list' | 'map' | 'string' | 'number' | 'boolean';
const kindOf = (v: unknown): Kind =>
	v === null
		? 'null'
		: Array.isArray(v)
			? 'list'
			: typeof v === 'object'
				? 'map'
				: (typeof v as Kind);

function schemaProblems(
	file: string,
	schema: Record<string, unknown>,
	data: unknown,
): string[] {
	if (data === null) return []; // comments only, no entries yet
	if (!Array.isArray(data))
		return [`${file}: expected a list of entries, got a ${kindOf(data)}`];
	return data.flatMap((entry, i) => {
		const at = `${file}[${(entry as { id?: string })?.id ?? i}]`;
		if (kindOf(entry) !== 'map')
			return [`${at}: expected a map, got a ${kindOf(entry)}`];
		return mapProblems(at, schema, entry as Record<string, unknown>);
	});
}

// A non-empty map in a _common is a nested schema (`sprites: {intact: '', damaged: ''}`): the entry holds that block
// with exactly its fields, or null when it has none. A list holding one map is the schema of every element
// (`entries: [{itemId: '', ...}]`). Every other value is just the field's kind, as above.
function mapProblems(
	at: string,
	schema: Record<string, unknown>,
	fields: Record<string, unknown>,
): string[] {
	const missing = Object.keys(schema)
		.filter((key) => !(key in fields))
		.map((key) => `${at}: missing ${key}`);
	const wrong = Object.entries(fields).flatMap(([key, value]) => {
		if (!(key in schema)) return [`${at}: unknown field ${key}`];
		const nested = schema[key];
		if (kindOf(nested) === 'map' && Object.keys(nested as Json).length) {
			if (value === null) return [];
			return kindOf(value) === 'map'
				? mapProblems(`${at}.${key}`, nested as Json, value as Json)
				: [`${at}.${key}: expected map or null, got ${kindOf(value)}`];
		}
		if (
			Array.isArray(nested) &&
			nested.length === 1 &&
			kindOf(nested[0]) === 'map'
		) {
			if (!Array.isArray(value))
				return [`${at}.${key}: expected list, got ${kindOf(value)}`];
			return value.flatMap((el, i) =>
				kindOf(el) === 'map'
					? mapProblems(`${at}.${key}[${i}]`, nested[0] as Json, el as Json)
					: [`${at}.${key}[${i}]: expected a map, got a ${kindOf(el)}`],
			);
		}
		const want = kindOf(nested);
		const got = kindOf(value);
		// An id reference may be null: `lootTableId: null` = none.
		const ok =
			want === 'null'
				? got === 'null' || got === 'map'
				: got === want || (/.Id$/.test(key) && got === 'null');
		return ok
			? []
			: [
					`${at}.${key}: expected ${want === 'null' ? 'map or null' : want}, got ${got}`,
				];
	});
	return [...missing, ...wrong];
}

describe('_common schemas', () => {
	for (const common of yamlFiles.filter((f) =>
		/^_common\.ya?ml$/.test(basename(f)),
	)) {
		const schema = (load(common) ?? {}) as Record<string, unknown>;
		const siblings = yamlFiles.filter(
			(f) => f !== common && dirname(f) === dirname(common),
		);
		it.each(siblings)(`%s matches ${common}`, (file) => {
			expect(schemaProblems(file, schema, load(file))).toEqual([]);
		});
	}
});

// ---------------------------------------------------------------------------------------------
// Content -> art -> game. The YAML names art three ways: a ground `material` (an entry of the ground
// registry, content/art/world/tilesets.json), a sheet in `sheets` (the served path of a ground PNG or of an
// object sheet JSON), and an object name in `props` / `decals` / `forest` (an object inside one of those
// listed sheets). The map generator turns that into maps that store gids, and the game turns a gid back
// into art through the same registry and object sheets. These tests hold each link.

type Json = Record<string, unknown>;
interface ObjectSheet {
	name: string;
	image: string;
	firstgid: number;
	size: { x: number; y: number };
	objects: Json;
}
interface GroundSheet {
	name: string;
	image: string;
	firstgid: number;
	columns: number;
	rows: number;
}

const readJson = (file: string): Json => JSON.parse(readFileSync(file, 'utf8'));
const isObjectSheet = (s: Json): boolean =>
	typeof s.firstgid === 'number' && !!s.objects;
const ground: GroundSheet[] = (
	readJson(join(REPO_ROOT, GROUND_TILESETS)) as { tilesets: GroundSheet[] }
).tilesets;
const groundByName = new Map(ground.map((g) => [g.name, g]));

// Every object sheet the game can load, by its served URL (what `sheets` lists) and by name.
const objectSheetFiles = OBJECT_SHEET_DIRS.flatMap((dir) =>
	(readdirSync(join(REPO_ROOT, dir), { recursive: true }) as string[])
		.filter(
			(f) => f.endsWith('.json') && basename(f) !== 'sprite-placeholder.json',
		)
		.map((f) => ({ dir, rel: f.split(/[\\/]/).join('/') })),
).filter(({ dir, rel }) => isObjectSheet(readJson(join(REPO_ROOT, dir, rel))));
const sheetByUrl = new Map(
	objectSheetFiles.map(({ dir, rel }) => [
		`/art/${dir.replace(/^content\/art\/?/, '')}/${rel}`.replace('//', '/'),
		readJson(join(REPO_ROOT, dir, rel)) as unknown as ObjectSheet,
	]),
);
const sheetUrlByName = new Map(
	[...sheetByUrl].map(([url, sheet]) => [sheet.name, url]),
);

/** Biomes and areas: every entry of every YAML file in those folders. */
const entriesOf = (folder: string): { file: string; entry: Json }[] =>
	yamlFiles
		.filter((f) => dirname(f) === folder && basename(f) !== '_common.yaml')
		.flatMap((file) =>
			((load(file) as Json[] | null) ?? []).map((entry) => ({ file, entry })),
		);
const placers = [...entriesOf('data/biomes'), ...entriesOf('data/world/areas')];
const at = (file: string, entry: Json) => `${file}[${String(entry.id)}]`;

/** Object names (or `*` patterns) an entry places: props, decals, and explicit forest tiers. */
function objectNames(entry: Json): string[] {
	const weights = (m: unknown): string[] =>
		m && typeof m === 'object' ? Object.keys(m) : [];
	const rules = [
		...((entry.props as Json[]) ?? []),
		...((entry.decals as Json[]) ?? []),
	];
	const forest = (entry.forest ?? {}) as { trees?: Json; fill?: Json };
	return [
		...rules.flatMap((r) => weights(r.objects)),
		...Object.values(forest.trees ?? {}).flatMap(weights),
		...weights(forest.fill),
	];
}
const patternRe = (p: string) =>
	new RegExp(
		`^${p
			.split('*')
			.map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
			.join('.*')}$`,
	);

describe('content -> art', () => {
	it('gives every entry an id unique within its folder', () => {
		const listFolders = yamlFiles
			.filter((f) => basename(f) === '_common.yaml')
			.map(dirname);
		const dupes = listFolders.flatMap((folder) => {
			const ids = entriesOf(folder)
				.map(({ entry }) => entry.id)
				.filter((id) => typeof id === 'string');
			return [...new Set(ids.filter((id, i) => ids.indexOf(id) !== i))].map(
				(id) => `${folder}: ${id}`,
			);
		});
		expect(dupes).toEqual([]);
	});

	it.each(placers.map(({ file, entry }) => [at(file, entry), entry] as const))(
		'%s: ground and path materials are registered ground sheets, and listed in sheets',
		(_, entry) => {
			const sheets = new Set((entry.sheets as string[]) ?? []);
			const materials = [
				...((entry.ground as { material: string }[]) ?? []).map(
					(g) => g.material,
				),
				...(entry.paths
					? [(entry.paths as { material: string }).material]
					: []),
			];
			const problems = materials.flatMap((m) => {
				const sheet = groundByName.get(m);
				if (!sheet)
					return [`${m}: no ground sheet named ${m} in ${GROUND_TILESETS}`];
				// Areas draw their paths on top of the biome's sheets; only a biome must list its own ground.
				return entry.ground && !sheets.has(sheet.image)
					? [`${m}: ${sheet.image} not in sheets`]
					: [];
			});
			expect(problems).toEqual([]);
		},
	);

	it.each(placers.map(({ file, entry }) => [at(file, entry), entry] as const))(
		'%s: every sheet it lists is a ground sheet or an object sheet',
		(_, entry) => {
			const groundImages = new Set(ground.map((g) => g.image));
			const problems = ((entry.sheets as string[]) ?? [])
				.filter((url) => existsSync(join(REPO_ROOT, servedFile(url)))) // a missing file is the asset-path test's failure
				.filter((url) => basename(url) !== 'sprite-placeholder.json') // a stand-in for art not drawn yet (placeholders report)
				.filter((url) =>
					url.endsWith('.png') ? !groundImages.has(url) : !sheetByUrl.has(url),
				);
			expect(problems).toEqual([]);
		},
	);

	/** The object names a YAML file excuses from the sheet check: each named on a line carrying a `TODO(art)` note. */
	const todoArtNames = (file: string) =>
		readFileSync(join(CONTENT_DIR, file), 'utf8')
			.split('\n')
			.filter((line) => line.includes('TODO(art)'))
			.join('\n');
	const excusedByTodo = (file: string, name: string) =>
		todoArtNames(file).includes(name);

	it.each(
		placers.map(({ file, entry }) => [at(file, entry), file, entry] as const),
	)(
		'%s: every object it places is in exactly one of its listed sheets',
		(_, file, entry) => {
			const listed = ((entry.sheets as string[]) ?? []).filter((url) =>
				url.endsWith('.json'),
			);
			const loaded = listed.flatMap((url) =>
				sheetByUrl.has(url) ? [sheetByUrl.get(url)!] : [],
			);
			// A listed real sheet that does not exist yet (the asset-path test already fails on it) excuses every unresolved
			// name, as before. A listed sprite-placeholder.json excuses only the objects the file marks with a TODO(art)
			// note, so a placeholder never hides a misspelt object of a real sheet.
			const isPlaceholder = (url: string) =>
				basename(url) === 'sprite-placeholder.json';
			const someMissing = listed.some(
				(url) => !sheetByUrl.has(url) && !isPlaceholder(url),
			);
			const hasPlaceholder = listed.some(isPlaceholder);
			const forest = (entry.forest ?? {}) as { species?: string[] };
			const speciesSheets = (forest.species ?? []).map((s) => `${s}-trees`);
			const problems = [
				...speciesSheets.flatMap((name) => {
					const url = sheetUrlByName.get(name);
					if (!url) return [`forest species sheet ${name} does not exist`];
					return listed.includes(url)
						? []
						: [`forest species sheet ${url} not in sheets`];
				}),
				...objectNames(entry).flatMap((name) => {
					const re = patternRe(name);
					const owners = loaded.filter((s) =>
						Object.keys(s.objects).some((o) => re.test(o)),
					);
					if (owners.length === 0)
						return someMissing || (hasPlaceholder && excusedByTodo(file, name))
							? []
							: [`${name}: in none of its sheets`];
					return !name.includes('*') && owners.length > 1
						? [
								`${name}: ambiguous, in ${owners.map((s) => s.name).join(' and ')}`,
							]
						: [];
				}),
			];
			expect(problems).toEqual([]);
		},
	);

	// The new area fields name art and ground by id: wall materials are outdoor-walls-<material> sheets, roads and the
	// ground a world effect stands on are registered ground sheets.
	const WALL_SHEETS = 'content/art/world/outdoor/structures/walls-fence';
	it.each(
		entriesOf('data/world/areas').map(
			({ file, entry }) => [at(file, entry), entry] as const,
		),
	)('%s: walls, roads and world effects name art that exists', (_, entry) => {
		const walls = (entry.walls ?? null) as { materials: Json } | null;
		const roads = (entry.roads ?? {}) as Json;
		const fx = (entry.worldEffects ?? []) as { on: string[] }[];
		const problems = [
			...Object.keys(walls?.materials ?? {})
				.filter(
					(m) =>
						!existsSync(
							join(REPO_ROOT, WALL_SHEETS, `outdoor-walls-${m}.json`),
						),
				)
				.map(
					(m) => `walls.materials: no ${WALL_SHEETS}/outdoor-walls-${m}.json`,
				),
			...Object.keys(roads)
				.filter((m) => !groundByName.has(m))
				.map((m) => `roads: no ground sheet named ${m} in ${GROUND_TILESETS}`),
			...fx
				.flatMap((rule) => rule.on ?? [])
				.filter((m) => !groundByName.has(m))
				.map(
					(m) =>
						`worldEffects.on: no ground sheet named ${m} in ${GROUND_TILESETS}`,
				),
		];
		expect(problems).toEqual([]);
	});

	// A decor prop (world/props, `interactable: null`) draws `object` out of `sheet`: the sheet is a real object sheet holding
	// that object (or something its `*` pattern matches), or the placeholder of the folder the art will live in, the line noted TODO(art).
	it.each(
		entriesOf('data/world/props')
			.filter(({ entry }) => entry.interactable === null)
			.map(({ file, entry }) => [at(file, entry), file, entry] as const),
	)('%s: decor draws an object that is in its sheet', (_, file, entry) => {
		const sheet = String(entry.sheet);
		const object = String(entry.object);
		const problems: string[] = [];
		if (!sheet || !object) problems.push('decor needs a sheet and an object');
		else if (basename(sheet) === 'sprite-placeholder.json') {
			if (!existsSync(join(REPO_ROOT, servedFile(sheet))))
				problems.push(`${sheet}: no such placeholder`);
			if (!excusedByTodo(file, object))
				problems.push(
					`${object}: a placeholder needs a TODO(art) note naming it`,
				);
		} else if (!sheetByUrl.has(sheet))
			problems.push(`${sheet}: not an object sheet`);
		else {
			// `a-*|b` lists several names or patterns; every one must be in the sheet.
			const names = Object.keys(sheetByUrl.get(sheet)!.objects);
			for (const alt of object.split('|')) {
				const re = patternRe(alt);
				if (!names.some((o) => re.test(o)))
					problems.push(`${alt}: not in ${sheet}`);
			}
		}
		expect(problems).toEqual([]);
	});
});

// The game loads every object sheet through TilesetSystem's glob, which reaches two and three folders
// below content/art/world. A sheet anywhere else ships but never loads: its gids draw nothing.
describe('art -> game', () => {
	it('keeps every object sheet where the TilesetSystem glob finds it', () => {
		const misplaced = objectSheetFiles
			.map(({ rel }) => rel)
			.filter((rel) => ![3, 4].includes(rel.split('/').length));
		expect(misplaced).toEqual([]);
	});

	it('gives every ground and object sheet its own gid range', () => {
		const ranges = [
			...ground.map((g) => ({
				name: g.name,
				first: g.firstgid,
				count: g.columns * g.rows,
			})),
			...[...sheetByUrl.values()].map((s) => ({
				name: s.name,
				first: s.firstgid,
				count: s.size.x * s.size.y,
			})),
		].sort((a, b) => a.first - b.first);
		const overlaps = ranges.flatMap((r, i) =>
			i > 0 && r.first < ranges[i - 1].first + ranges[i - 1].count
				? [`${ranges[i - 1].name} / ${r.name}`]
				: [],
		);
		expect(overlaps).toEqual([]);
	});

	it('draws every generated map only from sheets the game loads', () => {
		const ranges = [
			...ground.map((g) => ({
				name: g.name,
				first: g.firstgid,
				count: g.columns * g.rows,
			})),
			...[...sheetByUrl.values()].map((s) => ({
				name: s.name,
				first: s.firstgid,
				count: s.size.x * s.size.y,
			})),
		];
		const owner = (gid: number) =>
			ranges.find((r) => gid >= r.first && gid < r.first + r.count)?.name;
		const mapsDir = join(REPO_ROOT, 'src', 'assets', 'maps');
		const problems = readdirSync(mapsDir)
			.filter((f) => f.endsWith('.json'))
			.map((f) => ({ f, map: readJson(join(mapsDir, f)) }))
			.filter(({ map }) => Array.isArray(map.layers))
			.flatMap(({ f, map }) => {
				const listed = new Set(map.tilesets as string[]);
				const unknownSheets = [...listed].filter(
					(n) => !groundByName.has(n) && !sheetUrlByName.has(n),
				);
				const gids = new Set(
					(map.layers as { data?: number[] }[])
						.flatMap((l) => l.data ?? [])
						.filter((g) => g > 0),
				);
				const orphan = [...gids].filter((g) => !owner(g));
				const unlisted = [
					...new Set(
						[...gids]
							.map(owner)
							.filter((n): n is string => !!n && !listed.has(n)),
					),
				];
				return [
					...unknownSheets.map((n) => `${f}: lists unknown sheet ${n}`),
					...(orphan.length
						? [`${f}: ${orphan.length} gid(s) in no sheet, e.g. ${orphan[0]}`]
						: []),
					...unlisted.map(
						(n) => `${f}: draws from ${n} but does not list it in tilesets`,
					),
				];
			});
		expect(problems).toEqual([]);
	});
});

// Buildings: world/buildings/*.yaml registers each building model by id; its variants are the art's objects
// named <id>-<facing>-h<height>-<condition>. An area's `buildings` slots pick variants by building id.
const VARIANT =
	/^(?<id>.+)-(?<facing>[nesw])-h(?<height>\d+)-(?<condition>[a-z]+(?:-\d+)?)$/;
interface Variant {
	id: string;
	facing: string;
	height: number;
	condition: string;
}
const buildings = entriesOf('data/world/buildings').map(
	({ entry }) =>
		entry as unknown as { id: string; sheets: string[]; enters: string[] },
);
function variantsOf(building: { id: string; sheets: string[] }): Variant[] {
	return building.sheets
		.flatMap((url) => Object.keys(sheetByUrl.get(url)?.objects ?? {}))
		.flatMap((name) => {
			const g = VARIANT.exec(name)?.groups;
			return g && g.id === building.id
				? [
						{
							id: g.id,
							facing: g.facing,
							height: Number(g.height),
							condition: g.condition,
						},
					]
				: [];
		});
}
const buildingById = new Map(buildings.map((b) => [b.id, b]));
type PickItem = {
	building: string | string[];
	facing: string | string[];
	height: number | number[];
	condition: string | string[];
};
const asList = <T>(v: T | T[]): T[] => (Array.isArray(v) ? v : [v]);

describe('sleep (config/game.yaml)', () => {
	const sleep = (load('config/game.yaml') as { sleep: Json }).sleep;
	it('names only sleep spots that a shipped object sheet holds', () => {
		const objects = new Set(
			[...sheetByUrl.values()].flatMap((sheet) => Object.keys(sheet.objects)),
		);
		const missing = (sleep.spotObjects as string[]).filter(
			(name) => !objects.has(name),
		);
		expect(missing).toEqual([]);
	});

	it('plays a served sound', () => {
		expect(sleep.sound).toMatch(ASSET_PATH);
		expect(existsSync(join(REPO_ROOT, servedFile(sleep.sound as string)))).toBe(
			true,
		);
	});
});

describe('buildings', () => {
	it.each(buildings.map((b) => [b.id, b] as const))(
		'%s has art variants in every sheet it lists',
		(_, building) => {
			const problems = building.sheets.flatMap((url) => {
				if (!sheetByUrl.has(url)) return [`${url} is not an object sheet`];
				const names = Object.keys(sheetByUrl.get(url)!.objects);
				return names.some((n) => VARIANT.exec(n)?.groups?.id === building.id)
					? []
					: [`${url} has no ${building.id} variant`];
			});
			expect(problems).toEqual([]);
		},
	);

	it.each(
		entriesOf('data/world/areas').map(
			({ file, entry }) => [at(file, entry), entry] as const,
		),
	)(
		'%s: every building slot picks registered buildings, and every pick matches a variant',
		(_, entry) => {
			const slots = (entry.buildings as { pick: PickItem[] }[]) ?? [];
			const problems = slots.flatMap((slot, i) =>
				slot.pick.flatMap((item) =>
					asList(item.building).flatMap((id) => {
						const building = buildingById.get(id);
						if (!building)
							return [`slot ${i}: no building ${id} in world/buildings`];
						const match = variantsOf(building).filter(
							(v) =>
								asList(item.facing).includes(v.facing) &&
								asList(item.height).includes(v.height) &&
								asList(item.condition).includes(v.condition),
						);
						return match.length
							? []
							: [`slot ${i}: ${id} has no ${JSON.stringify(item)} variant`];
					}),
				),
			);
			expect(problems).toEqual([]);
		},
	);
});

// Indoor rooms (data/world/rooms, schema in its _common.yaml): `plan` names one of the map generator's shape
// builders or is '' (infer), and a map root with an explicit `plan: division` gives every zone of its map a
// `size`. A map root is a room entered by anything but a doorway (or by a doorway from another depth); its
// zones are the rooms reached from it through doorways at the same depth (.claude/tools/data/maps lib/rooms/load.ts).
describe('rooms', () => {
	const PLANS = ['', 'division', 'box', 'bsp', 'cave', 'mine', 'network'];
	const rooms = entriesOf('data/world/rooms');
	const byId = new Map(rooms.map(({ entry }) => [String(entry.id), entry]));
	const isRoot = (room: Json) => {
		const parent = byId.get(String(room.parent));
		return room.entry !== 'doorway' || !parent || parent.depth !== room.depth;
	};
	const rootOf = (room: Json): Json => {
		const seen = new Set<Json>();
		let at = room;
		while (!isRoot(at) && !seen.has(at)) {
			seen.add(at);
			at = byId.get(String(at.parent))!;
		}
		return at;
	};

	it.each(rooms.map(({ file, entry }) => [at(file, entry), entry] as const))(
		'%s has a known plan',
		(_, room) => {
			expect(PLANS).toContain(room.plan);
		},
	);

	it('gives every zone of a plan: division map a size', () => {
		const unsized = rooms
			.map(({ entry }) => entry)
			.filter((room) => {
				const root = rootOf(room);
				return root.plan === 'division' && isRoot(root) && !room.size;
			})
			.map((room) => `${String(rootOf(room).id)}: ${String(room.id)}`);
		expect(unsized).toEqual([]);
	});

	// world/buildings `enters`: room ids of maps entered off their area's overworld.
	it('has every building `enters` name a room entered off the overworld', () => {
		const bad = buildings
			.flatMap((b) => b.enters.map((id) => [b.id, id] as const))
			.filter(([, id]) => {
				const room = byId.get(id);
				return !room || room.parent !== '' || !isRoot(room);
			})
			.map(([building, id]) => `${building}: ${id}`);
		expect(bad).toEqual([]);
	});
});

// Placeholders: art that stands in until the real art is drawn. Allowed, so this never fails; it prints
// every place still using one so nothing is forgotten. Placeholder art is any `sprite-placeholder` file
// (each art folder has one), the `placeholder-trees` sheet and its `placeholder-tree` object; a YAML
// `TODO(art)` note marks a stand-in made of real art (dirt drawn where clay is meant).
// Every mob dies on a death sheet of its own: a passive mob lists `death` in its animations (the sheet in its sprite folder), a hostile
// mob or boss names its `death` sheet in a folder of its own (not a shared placeholder-* folder, and a sheet drawn as a death, not its
// sink or emerge). Until one has, its file carries a `TODO(art)` note saying so, which the placeholder report below lists, so a missing
// death sheet is never silent.
describe('death sheets', () => {
	const mobFiles = yamlFiles.filter(
		(f) =>
			/^data\/(passive-mobs|hostile-mobs|bosses)\//.test(f) &&
			basename(f) !== '_common.yaml',
	);
	const ownDeath = (entry: Json): boolean => {
		const death = entry.death as Json | null | undefined;
		if (death === undefined)
			return ((entry.animations as string[]) ?? []).includes('death');
		const folder = String(entry.sprite).replace(/\/+$/, '').split('/').pop()!;
		return death?.animation === 'death' && !folder.startsWith('placeholder-');
	};
	it.each(mobFiles)(
		'%s dies on its own death sheet, or says it does not',
		(file) => {
			const text = readFileSync(join(CONTENT_DIR, file), 'utf8');
			for (const entry of (load(file) as Json[] | null) ?? [])
				if (!ownDeath(entry))
					expect(
						/TODO\(art\)[^\n]*death/.test(text),
						`${file}[${String(entry.id)}] has no death sheet of its own: add one, or a "# TODO(art): ... death sheet" note`,
					).toBe(true);
		},
	);
});

describe('placeholders (informational)', () => {
	// The sprite-placeholder sheets, the placeholder trees, and the shared placeholder character folders (placeholder-zombie, -boss).
	const PLACEHOLDER =
		/sprite-placeholder|placeholder-trees?\b|\/placeholder-[\w-]+\//;
	const strings = (value: unknown): string[] =>
		typeof value === 'string'
			? [value]
			: Array.isArray(value)
				? value.flatMap(strings)
				: value && typeof value === 'object'
					? Object.entries(value).flatMap(([k, v]) => [k, ...strings(v)])
					: [];

	it('lists everything still drawn from placeholder art', ({ annotate }) => {
		const inContent = yamlFiles.flatMap((file) => {
			const data = load(file);
			const entries = Array.isArray(data) ? (data as Json[]) : [data as Json];
			return entries.flatMap((entry) => {
				const hits = [
					...new Set(strings(entry).filter((s) => PLACEHOLDER.test(s))),
				];
				return hits.length
					? [`${file}[${String(entry?.id ?? '')}]: ${hits.join(', ')}`]
					: [];
			});
		});
		const notes = yamlFiles.flatMap((file) =>
			readFileSync(join(CONTENT_DIR, file), 'utf8')
				.split('\n')
				.flatMap((line, i) =>
					line.includes('TODO(art)')
						? [`${file}:${i + 1}: ${line.trim().replace(/^#\s*/, '')}`]
						: [],
				),
		);
		const srcDir = join(REPO_ROOT, 'src');
		const inCode = (readdirSync(srcDir, { recursive: true }) as string[])
			.filter((f) => f.endsWith('.ts') && !f.includes('__tests__'))
			.flatMap((f) => {
				// A quoted path or the placeholder's frame name; `!` glob exclusions and comments are not uses.
				const source = readFileSync(join(srcDir, f), 'utf8');
				const hits = [
					...source.matchAll(
						/(['"`])(?!!)([^'"`\n]*(?:sprite-placeholder|PLACEHOLDER-SLUG)[^'"`\n]*)\1/g,
					),
				].map((m) => m[2]);
				return hits.length
					? [`src/${f}: ${[...new Set(hits)].join(', ')}`]
					: [];
			});
		const report = [
			`content entries drawn from placeholder art (${inContent.length}):`,
			...inContent.map((l) => `  ${l}`),
			`stand-ins waiting on art, TODO(art) in content (${notes.length}):`,
			...notes.map((l) => `  ${l}`),
			`game code using a sprite-placeholder (${inCode.length}):`,
			...inCode.map((l) => `  ${l}`),
		];
		if (inContent.length || notes.length || inCode.length)
			annotate(`PLACEHOLDERS\n${report.join('\n')}`, 'warning');
		expect(true).toBe(true);
	});
});
