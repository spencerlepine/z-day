import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import {
	GROUND_TILESETS,
	OBJECT_SHEET_DIRS,
	servedFile,
} from '../../content/servedPaths';

/**
 * Every tileset owns the gid block [firstgid, firstgid + columns * rows), and a map cell stores
 * only a gid — so two blocks that overlap make a map silently draw (and collide with) the wrong
 * tile. Blocks are allocated by hand (`firstgid` in each object sheet, `tilesets.json` for
 * terrain; the generated tree sheets' blocks are listed in .claude/tools/art/world/props/README.md),
 * which is exactly how an overlap gets in.
 *
 * Also pins that an object sheet's declared gids match its art: `TilesetSystem` finds a tile's
 * pixels from the gid alone (`local = gid - firstgid`, column/row from that), so a tile whose
 * `position` disagrees with its gid would render another tile's pixels.
 */

const REPO_ROOT = join(__dirname, '..', '..');

interface Block {
	name: string;
	first: number;
	count: number;
}

function objectSheets(): { file: string; sheet: any }[] {
	const out: { file: string; sheet: any }[] = [];
	for (const dir of OBJECT_SHEET_DIRS) {
		const files = (
			readdirSync(join(REPO_ROOT, dir), { recursive: true }) as string[]
		).filter((n) => n.endsWith('.json'));
		for (const f of files) {
			const sheet = JSON.parse(readFileSync(join(REPO_ROOT, dir, f), 'utf-8'));
			if (typeof sheet.firstgid === 'number' && sheet.objects)
				out.push({ file: f, sheet });
		}
	}
	return out;
}

function blocks(): Block[] {
	const out: Block[] = [];
	const terrain = JSON.parse(
		readFileSync(join(__dirname, '..', '..', GROUND_TILESETS), 'utf-8'),
	);
	for (const ts of terrain.tilesets ?? terrain) {
		out.push({
			name: `tilesets.json:${ts.name}`,
			first: ts.firstgid,
			count: ts.columns * ts.rows,
		});
	}
	for (const { file, sheet } of objectSheets()) {
		out.push({
			name: file,
			first: sheet.firstgid,
			count: sheet.size.x * sheet.size.y,
		});
	}
	return out;
}

describe('tile gid blocks', () => {
	it('never overlap', () => {
		const sorted = blocks().sort((a, b) => a.first - b.first);
		for (let i = 1; i < sorted.length; i++) {
			const prev = sorted[i - 1];
			expect(
				sorted[i].first,
				`${sorted[i].name} starts at ${sorted[i].first}, inside ${prev.name} [${prev.first}, ${prev.first + prev.count})`,
			).toBeGreaterThanOrEqual(prev.first + prev.count);
		}
	});

	// Ground terrain owns [1001, 4161): one 20-gid sheet per material (see "GID allocation" in
	// .claude/tools/data/maps/lib/tiles.mjs), so terrain can grow without ever running into an object
	// sheet. `rocks` is the legacy 64×64 decor sheet at 3205, not a terrain; its 3201-3220 slot stays its own.
	it('keep ground terrain inside its reserved block, and everything else out of it', () => {
		const GROUND = { first: 1001, end: 4161 };
		for (const b of blocks()) {
			if (b.name === 'tilesets.json:rocks') continue;
			const isTerrain = b.name.startsWith('tilesets.json:');
			const inside = b.first >= GROUND.first && b.first + b.count <= GROUND.end;
			const outside =
				b.first + b.count <= GROUND.first || b.first >= GROUND.end;
			expect(
				isTerrain ? inside : outside,
				`${b.name} [${b.first}, ${b.first + b.count})`,
			).toBe(true);
		}
	});

	// Thousands of tiles: collect mismatches and assert once (a per-tile `expect` is slow enough to time out).
	it("match each object tile's position in its sheet", () => {
		const mismatches: string[] = [];
		for (const { file, sheet } of objectSheets()) {
			for (const [objName, obj] of Object.entries<any>(sheet.objects)) {
				for (const [key, tile] of Object.entries<any>(obj.tiles)) {
					const col = tile.position.x / sheet.tileWidth;
					const row = tile.position.y / sheet.tileHeight;
					const expected = sheet.firstgid + row * sheet.size.x + col;
					if (tile.gid !== expected)
						mismatches.push(
							`${file} ${objName}.${key}: gid ${tile.gid}, position says ${expected}`,
						);
				}
			}
		}
		expect(mismatches).toEqual([]);
	});

	// `TilesetSystem` slices a terrain sheet at its image size / `columns` x `rows`, so a declared grid that
	// disagrees with the PNG samples every tile off by a few pixels (a regenerated sheet that shrank).
	it('declare the grid their terrain image actually has', () => {
		const terrain = JSON.parse(
			readFileSync(join(__dirname, '..', '..', GROUND_TILESETS), 'utf-8'),
		);
		const mismatches: string[] = [];
		for (const ts of terrain.tilesets ?? terrain) {
			const png = readFileSync(
				join(__dirname, '..', '..', servedFile(ts.image)),
			);
			const width = png.readUInt32BE(16);
			const height = png.readUInt32BE(20);
			if (
				width !== ts.columns * ts.tileWidth ||
				height !== ts.rows * ts.tileHeight
			) {
				mismatches.push(
					`${ts.name}: declares ${ts.columns}x${ts.rows}, image is ${width}x${height}px`,
				);
			}
		}
		expect(mismatches).toEqual([]);
	});
});
