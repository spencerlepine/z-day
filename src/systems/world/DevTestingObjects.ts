/**
 * The dev testing world (`PLAY_TESTING_MAP_ID`): a flat 100x100 grass map, built here at load rather
 * than read from a JSON. The mounted weapons and mobs are placed on it by their own systems.
 */
import { PLAY_TESTING_MAP_ID, PLAY_TESTING_SPAWN } from '../../RunMode';
import type { MinimapManifest } from '../../ui/components/MapData';
import type { MapChunk } from './MapSystem';

/** Side of the dev testing world, in tiles. */
export const DEV_TESTING_WORLD_SIZE = 100;

/** The grass ground tiles, repeated by how common each is on the real maps. */
const GRASS_GIDS = [
	...Array(20).fill(1007),
	...Array(29).fill(1016),
	...Array(16).fill(1017),
	...Array(20).fill(1018),
	...Array(14).fill(1019),
];
const GRASS_COLOR = '445e4e';

/** The empty grass map. */
export function buildDevTestingWorld(): MapChunk {
	const size = DEV_TESTING_WORLD_SIZE;
	let seed = 1;
	const ground = Array.from({ length: size * size }, () => {
		seed = (seed * 1103515245 + 12345) % 2147483648;
		return GRASS_GIDS[seed % GRASS_GIDS.length];
	});
	const empty = () => Array<number>(size * size).fill(0);
	return {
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
