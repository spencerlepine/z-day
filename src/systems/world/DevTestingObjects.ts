/**
 * DEV_TESTING_WORLD_OBJECTS — stamps every object of every sheet under `tiles/objects/` onto the
 * dev testing world (`PLAY_TESTING_MAP_ID`), so all the art can be walked past in one place.
 *
 * The whole world is built here at load rather than read from a JSON, since a 1000x1000 map is
 * six million cells. Derived from the sheets themselves, like the other dev testing content, so a new object appears
 * the moment it is declared. Objects are packed column by column — down from tile 0,0 to the
 * bottom edge, then across — one tile apart, skipping the spawn area so the mounted weapons and
 * mobs placed there stay clear. Whatever no longer fits is left off and logged.
 */
import { PLAY_TESTING_MAP_ID, PLAY_TESTING_SPAWN } from '../../RunMode';
import type { MinimapManifest } from '../../ui/components/MapData';
import { getObjectSheets } from './TilesetSystem';
import type { MapChunk } from './MapSystem';

/** Side of the dev testing world, in tiles. */
export const DEV_TESTING_WORLD_SIZE = 1000;

/** The grass ground tiles, repeated by how common each is on the real maps. */
const GRASS_GIDS = [
	...Array(20).fill(1007),
	...Array(29).fill(1016),
	...Array(16).fill(1017),
	...Array(20).fill(1018),
	...Array(14).fill(1019),
];
const GRASS_COLOR = '445e4e';

/** The empty grass map `stampDevTestingWorldObjects` then fills. */
export function buildDevTestingWorld(): MapChunk {
	const size = DEV_TESTING_WORLD_SIZE;
	let seed = 1;
	const ground = Array.from({ length: size * size }, () => {
		seed = (seed * 1103515245 + 12345) % 2147483648;
		return GRASS_GIDS[seed % GRASS_GIDS.length];
	});
	const empty = () => Array<number>(size * size).fill(0);
	const chunk: MapChunk = {
		id: PLAY_TESTING_MAP_ID,
		name: 'Play Testing',
		width: size,
		height: size,
		tileSize: 16,
		indoor: false,
		spawnX: PLAY_TESTING_SPAWN.x,
		spawnY: PLAY_TESTING_SPAWN.y,
		tilesets: ['grass'],
		layers: [
			{ name: 'ground-base', data: ground },
			{ name: 'ground-underlay', data: empty() },
			{ name: 'ground-overlay', data: empty() },
			{ name: 'ground-decor', data: empty() },
			{ name: 'objects', data: empty() },
			{ name: 'structures', data: empty() },
		],
		interactables: [],
	};
	stampDevTestingWorldObjects(chunk);
	return chunk;
}

/** The minimap for it: flat grass terrain and one transparent room, so the HUD has a map to open. */
export function buildDevTestingMinimap(): MinimapManifest {
	const size = DEV_TESTING_WORLD_SIZE;
	return {
		worldId: PLAY_TESTING_MAP_ID,
		imageWidth: size,
		imageHeight: size,
		tilesPerPixel: 1,
		worldOrigin: { x: 0, y: 0 },
		terrain: {
			rect: { x: 0, y: 0, w: size, h: size },
			palette: [GRASS_COLOR],
			runs: [0, size * size],
		},
		rooms: [
			{
				mapId: PLAY_TESTING_MAP_ID,
				name: 'Play Testing',
				difficulty: 'safe',
				pinX: PLAY_TESTING_SPAWN.x,
				pinY: PLAY_TESTING_SPAWN.y,
				rect: { x: 0, y: 0, w: size, h: size },
				pixels: '',
				blocked: [],
				background: [],
			},
		],
		interiors: [],
	};
}

/** The spawn, the mounted weapon grid and the enemy box (tiles). */
const KEEP_OUT = { x: 22, y: 40, width: 52, height: 42 };

function stampDevTestingWorldObjects(chunk: MapChunk): void {
	const structures = chunk.layers.find((l) => l.name === 'structures');
	if (!structures) return;
	const { width, height } = chunk;
	const sheetsUsed = new Set<string>();
	let x = 0;
	let y = 0;
	let columnWidth = 0;
	let placed = 0;
	let total = 0;

	for (const sheet of getObjectSheets()) {
		for (const object of Object.values(sheet.objects)) {
			total++;
			const w = object.size.x;
			const h = object.size.y;
			let fits = false;
			while (x + w <= width) {
				if (y + h > height) {
					x += columnWidth + 1;
					y = 0;
					columnWidth = 0;
				} else if (
					x < KEEP_OUT.x + KEEP_OUT.width &&
					x + w > KEEP_OUT.x &&
					y < KEEP_OUT.y + KEEP_OUT.height &&
					y + h > KEEP_OUT.y
				) {
					y = KEEP_OUT.y + KEEP_OUT.height;
				} else {
					fits = true;
					break;
				}
			}
			if (!fits) continue;

			for (const tile of Object.values(object.tiles)) {
				if (tile.name?.startsWith('unused')) continue;
				const col = x + tile.position.x / sheet.tileWidth - object.position.x;
				const row = y + tile.position.y / sheet.tileHeight - object.position.y;
				if (col < 0 || row < 0 || col >= width || row >= height) continue;
				structures.data[row * width + col] = tile.gid;
			}
			sheetsUsed.add(sheet.name);
			placed++;
			y += h + 1;
			columnWidth = Math.max(columnWidth, w);
		}
	}

	chunk.tilesets = [...new Set([...chunk.tilesets, ...sheetsUsed])];
	if (placed < total)
		console.warn(
			`[DevTestingObjects] ${placed}/${total} objects fit on ${width}x${height}; ${total - placed} left off`,
		);
}
