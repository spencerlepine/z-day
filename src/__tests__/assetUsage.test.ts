import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative, dirname, posix } from 'path';
import {
	PUBLIC_DIR,
	SPRITE_MOUNTS,
	servedFile,
} from '../../content/servedPaths';

/**
 * Flags asset files under `src/assets/` and `content/art/` that no source file — or reachable asset
 * JSON — references, so the folder can't quietly accumulate leftovers.
 *
 * This test is written to need no maintenance. It does not hold a list of assets
 * or a list of references; it derives both by scanning, and it follows references
 * transitively:
 *
 *   source files (.ts/.css/.html/.mjs)  →  asset paths in string literals
 *   a reached asset .json               →  the paths IT names (`image`, tileset
 *                                          lists, sheet images, …)
 *
 * so a sprite sheet PNG counts as used because the atlas JSON that reached it
 * names it, and a map's tileset PNGs count because the map JSON does.
 *
 * Two shapes of reference beyond a plain literal are honoured deliberately:
 *
 *  - **A template literal** (`` `${folder}idle.json` ``, `` `/maps/${id}.json` ``)
 *    becomes a wildcard. This is what covers the per-animation sheets loaded from
 *    a computed folder and the map chunks fetched by id. A pattern that collapses
 *    to nothing but a wildcard plus an extension (`*.json`) is rejected as too
 *    broad to mean anything.
 *  - **A directory literal** (`'/art/world/characters/hostile/enemies/placeholder-zombie/'`, the `sprite`
 *    field of an `EnemyTypeDef`) marks that whole directory used. Referencing a
 *    folder IS how those sheets are consumed.
 *
 * Both `publicDir` forms resolve to the same tree: Vite serves `src/assets` as
 * the public root, so `/maps/x.json` and `/src/assets/maps/x.json` are one file.
 * Likewise the art in `content/art` is served at `/art/`, so `/art/x.png`
 * and `/content/art/x.png` are one file. Assets are keyed by their served
 * path (`maps/x.json`, `art/y.png`, `audio/sfx/z.ogg`), whichever tree holds them.
 */

const REPO_ROOT = join(__dirname, '..', '..');
const ASSETS_DIR = join(REPO_ROOT, PUBLIC_DIR);
/** Each sprite tree: its folder on disk, its repo-relative dir, and its served-path key prefix. */
const SPRITE_ROOTS = SPRITE_MOUNTS.map(({ url, dir }) => ({
	root: join(REPO_ROOT, dir),
	dir,
	key: url.slice(1),
}));

/** Extensions considered shipped assets — the things this test audits. */
const ASSET_EXTS = [
	'png',
	'jpg',
	'jpeg',
	'gif',
	'webp',
	'svg',
	'wav',
	'mp3',
	'ogg',
	'm4a',
	'ttf',
	'otf',
	'woff',
	'woff2',
	'json',
];

/** Files that are never referenced by path because the tooling reads them, not the game. */
const IGNORED = [
	/^maps\//, // TODO-HUMAN: v1 maps kept until the v2 migration is finished; delete with the v1 generator
	/(^|\/)\.DS_Store$/,
	/\.debug\.png$/,
	/(^|\/)_debugging-/,
	// TODO-HUMAN: content/art's per-folder placeholders are referenced through registries that don't exist yet
	// (content/art/world/TODO.txt); drop this once registry entries point at them.
	/(^|\/)sprite-placeholder\.(png|json)$/,
];

/** Directories scanned for references. Anything outside `src/assets` is a root referrer. */
const SOURCE_GLOBS = [
	{ dir: 'src', exts: ['.ts', '.css', '.html'] },
	// Registries that name the sprites and sounds the game loads. TODO_PENDING: widen to all of content/data
	// once the biome / overworld yamls stop pointing at audio that was never made (content.test.ts lists them).
	{ dir: 'content/data/passive-mobs', exts: ['.yaml'] },
	{ dir: 'content/data/items', exts: ['.yaml'] },
	{ dir: 'content/data/mounted-weapons', exts: ['.yaml'] },
	{ dir: 'content/data/projectiles', exts: ['.yaml'] },
	{ dir: 'content/data/world/props', exts: ['.yaml'] },
	{ dir: 'content/data/containers', exts: ['.yaml'] },
	{ dir: 'content/config', exts: ['.yaml'] },
	{ dir: 'tools', exts: ['.mjs', '.js', '.ts'] },
	{ dir: 'packaging/web', exts: ['.ts', '.js'] },
];
const ROOT_FILES = ['index.html', 'vite.config.ts'];

function walk(dir: string, out: string[] = []): string[] {
	let entries: string[];
	try {
		entries = readdirSync(dir);
	} catch {
		return out;
	}
	for (const entry of entries) {
		// `cdk.out`, `game-build` and `output` (playtest scratch) are gitignored output holding a stale COPY of the game —
		// scanning them would make deleted or renamed assets look like they're still referenced.
		if (
			entry === 'node_modules' ||
			entry === 'dist' ||
			entry === 'cdk.out' ||
			entry === 'game-build' ||
			entry === 'output'
		)
			continue;
		if (entry.startsWith('.')) continue;
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) walk(full, out);
		else out.push(full);
	}
	return out;
}

/** Every asset file, as its served path without the leading slash. */
function listAssets(): string[] {
	const under = (dir: string, prefix: string) =>
		walk(dir).map((f) => prefix + relative(dir, f).split(/[\\/]/).join('/'));
	return [
		...under(ASSETS_DIR, ''),
		...SPRITE_ROOTS.flatMap(({ root, key }) => under(root, key)),
	]
		.filter((f) => ASSET_EXTS.includes(f.split('.').pop()!.toLowerCase()))
		.filter((f) => !IGNORED.some((re) => re.test(f)));
}

/** Source files whose string literals count as references. */
function listSourceFiles(): string[] {
	const files = ROOT_FILES.map((f) => join(REPO_ROOT, f)).filter((f) => {
		try {
			return statSync(f).isFile();
		} catch {
			return false;
		}
	});
	for (const { dir, exts } of SOURCE_GLOBS) {
		for (const file of walk(join(REPO_ROOT, dir))) {
			if (
				file.startsWith(ASSETS_DIR) ||
				SPRITE_ROOTS.some(({ root }) => file.startsWith(root))
			)
				continue;
			if (exts.some((ext) => file.endsWith(ext))) files.push(file);
		}
	}
	return files;
}

/**
 * Splits a file into candidate path tokens. Deliberately coarse — it tokenizes rather
 * than parses, so a path nested inside a multi-line CSS template literal (`url(...)`
 * inside a backtick block) is found just as readily as a plain literal. Over-collecting
 * is harmless: a token that isn't a path fails the shape test in `toAssetGlob`.
 *
 * Comments are stripped first so the path examples in docblocks aren't mistaken for
 * live references.
 *
 * Whitespace is NOT a delimiter. No shipped asset has a space in its filename any more
 * (they are all lowercase-and-dashes), but keeping whitespace out of the delimiter set
 * costs nothing and means a re-introduced `16x16 Attack-Sheet.png` would still be seen.
 * Each token is additionally re-split on spaces as a fallback, and those fragments are
 * marked inexact so a half-a-filename fragment can mark a file used without being
 * reported as a missing file.
 */
function extractTokens(text: string): Array<{ value: string; exact: boolean }> {
	const code = text
		// The `(?![./])` is what keeps a glob out of the comment stripper: `sprites/items/*.json`
		// contains a literal `/*`, and without the guard everything from there to the next `*/` in
		// the file — including the `import.meta.glob` list that discovers every sprite atlas — was
		// swallowed as if it were a comment. A real block comment is never followed by `.` or `/`.
		.replace(/\/\*(?![./])[\s\S]*?\*\//g, ' ')
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/(^|[^:])\/\/[^\n]*/g, '$1')
		// A `${expr}` is an unknown path segment: collapse it to a wildcard before tokenizing.
		.replace(/\$\{[^}]*\}/g, '**');

	const out: Array<{ value: string; exact: boolean }> = [];
	for (const raw of code.split(/[\n\r'"`;=<>[\]{}|&?:]+/)) {
		const token = raw.trim();
		if (!token) continue;
		out.push({ value: token, exact: true });
		if (token.includes(' ')) {
			for (const part of token.split(/\s+/))
				if (part) out.push({ value: part, exact: false });
		}
	}
	return out;
}

const ASSET_EXT_RE = new RegExp(`\\.(${ASSET_EXTS.join('|')})$`, 'i');

interface AssetRef {
	/** Glob over served paths (no leading slash), forward-slashed. */
	glob: string;
	/**
	 * True when the token was an unambiguous, fully-rooted path (`/art/x.png`) — the
	 * only kind we can assert a file exists for. A bare or relative token may legitimately
	 * mean something else entirely, so it can mark a file used but never report one missing.
	 */
	rooted: boolean;
}

/**
 * Turns a candidate token into an asset glob, or `null` if it isn't an asset reference.
 * `baseDir` is set when the token came from an asset JSON, so a sibling-relative
 * `"image": "fences.png"` resolves against that JSON's own folder.
 */
function toAssetGlob(
	raw: string,
	baseDir: string | null,
	exact: boolean,
): AssetRef | null {
	let value = raw;
	if (!value) return null;

	let rooted = exact;
	const tree = SPRITE_ROOTS.find(
		({ dir }) => value.startsWith(`/${dir}/`) || value.startsWith(`${dir}/`),
	);
	if (tree)
		value =
			tree.key + value.slice(value.indexOf(tree.dir) + tree.dir.length + 1);
	else if (value.startsWith('/src/assets/'))
		value = value.slice('/src/assets/'.length);
	else if (value.startsWith('src/assets/'))
		value = value.slice('src/assets/'.length);
	else if (value.startsWith('/'))
		value = value.slice(1); // Vite serves src/assets as the root
	else if (baseDir !== null)
		value = posix.normalize(posix.join(baseDir, value.replace(/^\.\//, '')));
	else {
		// `index.html` sits beside the served root, so `./favicon.svg` is `src/assets/favicon.svg`.
		value = value.replace(/^\.\//, '');
		rooted = false;
	}
	if (value.startsWith('..') || value.startsWith('/')) return null;

	const isDir = value.endsWith('/');
	if (!isDir && !ASSET_EXT_RE.test(value.replace(/\*+$/, 'x'))) return null;

	const glob = isDir ? `${value}**` : value;
	// Reject patterns with no literal content — `**.json` would match every JSON there is.
	const literal = glob.replace(/\*/g, '').replace(ASSET_EXT_RE, '');
	if (!/[a-z0-9]/i.test(literal)) return null;
	return { glob, rooted };
}

function globToRegExp(glob: string): RegExp {
	const source = glob
		.split('**')
		.map((part) =>
			part
				.split('*')
				.map((seg) => seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
				.join('[^/]*'),
		)
		.join('.*');
	return new RegExp(`^${source}$`);
}

/** Resolves the set of asset files reachable from source, following asset JSONs transitively. */
function computeReachable(assets: string[]): {
	used: Set<string>;
	refs: AssetRef[];
} {
	const refs: AssetRef[] = [];
	const used = new Set<string>();
	const scanned = new Set<string>();

	const addFrom = (text: string, baseDir: string | null) => {
		for (const { value, exact } of extractTokens(text)) {
			const ref = toAssetGlob(value, baseDir, exact);
			if (!ref) continue;
			refs.push(ref);
			const re = globToRegExp(ref.glob);
			for (const asset of assets) if (re.test(asset)) used.add(asset);
		}
	};

	for (const file of listSourceFiles())
		addFrom(readFileSync(file, 'utf8'), null);

	// A reached JSON is itself a referrer (atlas → image, map → tilesets). Repeat until stable.
	for (;;) {
		const pending = [...used].filter(
			(a) => a.endsWith('.json') && !scanned.has(a),
		);
		if (pending.length === 0) break;
		for (const asset of pending) {
			scanned.add(asset);
			addFrom(
				readFileSync(join(REPO_ROOT, servedFile(`/${asset}`)), 'utf8'),
				dirname(asset),
			);
		}
	}

	return { used, refs };
}

describe('asset folder hygiene', () => {
	const assets = listAssets();
	const { used, refs } = computeReachable(assets);

	it('finds assets and references to scan', () => {
		expect(assets.length).toBeGreaterThan(0);
		expect(refs.length).toBeGreaterThan(0);
	});

	// Warning only: unused assets are often art/audio landed ahead of the code that uses them.
	it('has no unreferenced files under src/assets', async ({ annotate }) => {
		const unused = assets.filter((a) => !used.has(a)).sort();
		if (unused.length === 0) return;
		await annotate(
			`${unused.length} asset(s) under src/assets/ are not referenced by any source file or ` +
				`reachable asset JSON. Delete them, or wire them up:\n  ` +
				unused.join('\n  '),
			'warning',
		);
	});

	it('has no references to missing asset files', () => {
		const existing = new Set(assets);
		const missing = refs
			.filter((r) => r.rooted && !r.glob.includes('*'))
			.map((r) => r.glob)
			.filter((p) => !existing.has(p))
			.filter((p) => !IGNORED.some((re) => re.test(p)));
		expect(
			[...new Set(missing)].sort(),
			'Source references an asset path that does not exist under src/assets/:',
		).toEqual([]);
	});
});
