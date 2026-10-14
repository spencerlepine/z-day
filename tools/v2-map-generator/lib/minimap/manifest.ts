// The minimap manifest, in the game's schema (MinimapManifest in src/ui/components/MapData.ts):
//   terrain    the world grid (terrain + biome, gaps between areas included), palette run-length
//   rooms      each overworld area: its pixels and runs, placed on the world image by `rect`
//   interiors  each indoor room: same shape at 0,0, plus `entrance` — where on the world image its
//              building is entered
// led by `worldId`, a hash of the rest, so a save can tell when the world moved.
import { createHash } from 'crypto';
import path from 'path';

import { compositeTiles, downsample, encodeHexPixels, blockedRuns, backgroundRuns, encodePaletteRuns } from './encode.ts';
import { hash, codeHash, filesHash } from '../cache.ts';
import { ASSETS_DIR } from '../paths.ts';
import type { createCache } from '../cache.ts';
import type { createTileColors } from './colors.ts';
import type { GameMap, Grid, Point } from '../types.ts';

type Cache = ReturnType<typeof createCache>;
type Colors = ReturnType<typeof createTileColors>;
type Runs = number[][];
interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Entry {
  pixels: string;
  blocked: Runs;
  background: Runs;
}
export interface ManifestRoom extends Entry {
  mapId: string;
  name: string;
  difficulty: string;
  pinX: number;
  pinY: number;
  rect: PixelRect;
  entrance?: Point;
}
export interface Manifest {
  worldId: string;
  imageWidth: number;
  imageHeight: number;
  tilesPerPixel: number;
  worldOrigin: Point;
  terrain: { rect: PixelRect; palette: string[]; runs: number[] };
  rooms: ManifestRoom[];
  interiors: ManifestRoom[];
}

// One map's minimap pixels, cached on the map's content, the encoder + colour code, and the tile art.
function encoder(colors: Colors, tpp: number, cache: Cache) {
  const code = hash(codeHash(import.meta.resolve('./encode.ts')), codeHash(import.meta.resolve('./colors.ts')));
  const art = filesHash(path.join(ASSETS_DIR, 'sprites/tiles'));
  const pixelsOf = (map: Grid | GameMap) => downsample(map, compositeTiles(map, colors.colorOf), tpp);

  return {
    map: (map: GameMap) =>
      cache.step<{ w: number; h: number; entry: Entry }>('minimap-map', hash(code, art, tpp, map), () => {
        const { w, h, pixels } = pixelsOf(map);
        const entry: Entry = {
          pixels: encodeHexPixels(pixels),
          blocked: blockedRuns(map, tpp, colors.blockedGids),
          background: backgroundRuns(map, tpp),
        };
        return { w, h, entry };
      }),
    terrain: (grid: Grid) =>
      cache.step<{ w: number; h: number; palette: string[]; runs: number[] }>('minimap-terrain', hash(code, art, tpp, grid), () => {
        const { w, h, pixels } = pixelsOf(grid);
        return { w, h, ...encodePaletteRuns(pixels) };
      }),
  };
}

const header = (map: GameMap) => ({ mapId: map.id, name: map.name || map.id, difficulty: map.difficulty || 'safe' });

// Where a room's building is entered from outside, on the world image: the door on its home area
// into the cluster's ground-level room (`004-002-001_room` → `004-002_room`, entered from
// `004_overworld`). Until doors are placed on the maps, the home area's center stands in for it.
function entranceOf(room: GameMap, areasById: Map<string, GameMap>, placed: Map<string, PixelRect>, tpp: number): Point {
  const [home, top] = room.id.replace(/_room$/, '').split('-');
  const area = areasById.get(`${home}_overworld`)!;
  const rect = placed.get(area.id)!;
  const door = (area.interactables as { destination?: string; x: number; y: number }[]).find((it) => it.destination === `${home}-${top}_room`);
  const tile = door ? { x: door.x + 0.5, y: door.y + 0.5 } : { x: area.width / 2, y: area.height / 2 };
  return { x: rect.x + tile.x / tpp, y: rect.y + tile.y / tpp };
}

function buildManifest(
  { grid, areaMaps, roomMaps }: { grid: Grid; areaMaps: GameMap[]; roomMaps: GameMap[] },
  colors: Colors,
  tpp: number,
  cache: Cache,
): Manifest {
  const encode = encoder(colors, tpp, cache);
  const origin = { x: grid.x, y: grid.y };
  const terrain = encode.terrain(grid);

  const placed = new Map<string, PixelRect>();
  const rooms = areaMaps.map((map) => {
    const { w, h, entry } = encode.map(map);
    const ox = map.globalPosistion.x - origin.x;
    const oy = map.globalPosistion.y - origin.y;
    const rect = { x: Math.floor(ox / tpp), y: Math.floor(oy / tpp), w, h };
    placed.set(map.id, rect);
    const pin = { pinX: Math.floor((ox + map.width / 2) / tpp), pinY: Math.floor((oy + map.height / 2) / tpp) };
    return { ...header(map), ...pin, rect, ...entry };
  });

  const areasById = new Map(areaMaps.map((m) => [m.id, m]));
  const interiors = roomMaps.map((map) => {
    const { w, h, entry } = encode.map(map);
    const pin = { pinX: Math.floor(w / 2), pinY: Math.floor(h / 2) };
    const rect = { x: 0, y: 0, w, h };
    return { ...header(map), ...pin, rect, ...entry, entrance: entranceOf(map, areasById, placed, tpp) };
  });

  const manifest = {
    imageWidth: terrain.w,
    imageHeight: terrain.h,
    tilesPerPixel: tpp,
    worldOrigin: origin,
    terrain: { rect: { x: 0, y: 0, w: terrain.w, h: terrain.h }, palette: terrain.palette, runs: terrain.runs },
    rooms,
    interiors,
  };
  const worldId = createHash('sha256').update(JSON.stringify(manifest)).digest('hex').slice(0, 16);
  return { worldId, ...manifest };
}

export { buildManifest };
