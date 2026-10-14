import { existsSync, readdirSync, readFileSync } from 'fs';
import { basename, dirname, join } from 'path';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { servedFile } from './servedPaths';

// Every content YAML file, relative to content/.
const CONTENT_DIR = __dirname;
const REPO_ROOT = join(__dirname, '..');
const yamlFiles = (readdirSync(CONTENT_DIR, { recursive: true }) as string[]).filter((f) => /\.ya?ml$/.test(f)).sort();
const load = (file: string): unknown => parse(readFileSync(join(CONTENT_DIR, file), 'utf8'));

// An asset reference is any string value that looks like a served asset path, e.g. /sfx/music/day-20.ogg or /sprites/hud/x.png.
const ASSET_PATH = /^\/[\w./-]+\.(png|json|ogg|mp3|wav)$/;

function assetPaths(value: unknown): string[] {
	if (typeof value === 'string') return ASSET_PATH.test(value) ? [value] : [];
	if (Array.isArray(value)) return value.flatMap(assetPaths);
	if (value && typeof value === 'object') return Object.values(value).flatMap(assetPaths);
	return [];
}

describe('content asset paths', () => {
	it.each(yamlFiles)('%s points only at assets that exist under src/assets', (file) => {
		const missing = [...new Set(assetPaths(load(file)))].filter((p) => !existsSync(join(REPO_ROOT, servedFile(p))));
		expect(missing).toEqual([]);
	});
});

// A _common.yaml is the schema for the other YAML files in its folder: each is a list of entries, and every
// entry has exactly the _common's fields, each value of the same kind as the _common's (null = a map or null).
type Kind = 'null' | 'list' | 'map' | 'string' | 'number' | 'boolean';
const kindOf = (v: unknown): Kind => (v === null ? 'null' : Array.isArray(v) ? 'list' : typeof v === 'object' ? 'map' : (typeof v as Kind));

function schemaProblems(file: string, schema: Record<string, unknown>, data: unknown): string[] {
	if (data === null) return []; // comments only, no entries yet
	if (!Array.isArray(data)) return [`${file}: expected a list of entries, got a ${kindOf(data)}`];
	return data.flatMap((entry, i) => {
		const at = `${file}[${(entry as { id?: string })?.id ?? i}]`;
		if (kindOf(entry) !== 'map') return [`${at}: expected a map, got a ${kindOf(entry)}`];
		const fields = entry as Record<string, unknown>;
		const missing = Object.keys(schema)
			.filter((key) => !(key in fields))
			.map((key) => `${at}: missing ${key}`);
		const wrong = Object.entries(fields).flatMap(([key, value]) => {
			if (!(key in schema)) return [`${at}: unknown field ${key}`];
			const want = kindOf(schema[key]);
			const got = kindOf(value);
			const ok = want === 'null' ? got === 'null' || got === 'map' : got === want;
			return ok ? [] : [`${at}.${key}: expected ${want === 'null' ? 'map or null' : want}, got ${got}`];
		});
		return [...missing, ...wrong];
	});
}

describe('_common schemas', () => {
	for (const common of yamlFiles.filter((f) => /^_common\.ya?ml$/.test(basename(f)))) {
		const schema = (load(common) ?? {}) as Record<string, unknown>;
		const siblings = yamlFiles.filter((f) => f !== common && dirname(f) === dirname(common));
		it.each(siblings)(`%s matches ${common}`, (file) => {
			expect(schemaProblems(file, schema, load(file))).toEqual([]);
		});
	}
});
