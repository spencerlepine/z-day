import path from 'path';

const GAME_ROOT = path.resolve(import.meta.dirname, '../../..');
export const ASSETS_DIR = path.join(GAME_ROOT, 'src/assets');

export const MAPS_DIR = path.join(ASSETS_DIR, 'maps');
export const GRAPH_FILE = 'world-graph.json';
export const MINIMAP_FILE = 'world-minimap.json';
export const MINIMAP_PNG = path.resolve(import.meta.dirname, '../preview/renders/world-minimap.png');
export const GROUND_TILESETS = path.join(ASSETS_DIR, 'sprites/tiles/ground/tilesets.json');
export const OBJECTS_DIR = path.join(ASSETS_DIR, 'sprites/tiles/objects');
export const LEDGE_KEYS = path.join(GAME_ROOT, '.claude/tools/art/world/terrain/ledges/outdoor/ledges.keys.json');
