import path from 'path';
import { servedFile, SPRITES_DIR } from '../../../content/servedPaths.ts';

const GAME_ROOT = path.resolve(import.meta.dirname, '../../..');
export const ASSETS_DIR = path.join(GAME_ROOT, 'src/assets');
export const SPRITES_ROOT = path.join(GAME_ROOT, SPRITES_DIR);
/** The file a served asset URL (`/sprites/x.png`, `/maps/y.json`) reads from. */
export const assetFile = (url: string) => path.join(GAME_ROOT, servedFile(url));

export const MAPS_DIR = path.join(ASSETS_DIR, 'maps');
export const GRAPH_FILE = 'world-graph.json';
export const MINIMAP_FILE = 'world-minimap.json';
export const MINIMAP_PNG = path.resolve(import.meta.dirname, '../preview/renders/world-minimap.png');
export const GROUND_TILESETS = path.join(SPRITES_ROOT, 'tiles/ground/tilesets.json');
export const OBJECTS_DIR = path.join(SPRITES_ROOT, 'tiles/objects');
export const LEDGE_KEYS = path.join(GAME_ROOT, '.claude/tools/art/world/terrain/ledges/outdoor/ledges.keys.json');
