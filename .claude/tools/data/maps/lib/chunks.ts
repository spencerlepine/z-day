import fs from 'fs';
import path from 'path';
import groundTilesets from '../../../../../content/art/world/tilesets.json' with { type: 'json' };
import type { GameMap, Grid, Layer, Point, Rect } from './types.ts';
import { LAYER_NAMES, groundMaterialOf } from './tiles.ts';
import { objectSheetFiles } from './paths.ts';
import { BIOMES, LIQUIDS } from './config/biomes/index.ts';
import { sampleBiome } from './biome/voronoi.ts';
import { placeStaticEnemies, type PlacedEnemy } from './static-enemies.ts';
import { BOSS_OF } from './config/areas.ts';

// The overworld as the game streams it: the whole world grid, with every area's stamped content pasted
// back in, cut into CHUNK_SIZE-tile squares. The game reads `overworld/manifest.json` first (world size,
// the areas on it, which tile sheets each chunk needs) and then the chunks near the player.

const CHUNK_SIZE = 64;
const OVERWORLD_ID = 'overworld';
// Biome lookup resolution: one biome per BIOME_CELL x BIOME_CELL tiles, sampled at the cell's center. Coarse on
// purpose, it only drives ambient status effects (heat, cold), never terrain.
const BIOME_CELL = 8;

// Run-length encoded layer: [gid, run, gid, run, ...] over the chunk's tiles, row by row.
interface ChunkLayer {
  name: string;
  rle: number[];
}

interface Chunk {
  cx: number;
  cy: number;
  width: number;
  height: number;
  layers: ChunkLayer[];
}

// World-local rect (0,0 = the world's top-left tile) of an area, with what the game reads off it.
interface ManifestArea {
  id: string;
  name: string;
  rect: Rect;
  difficulty: string;
  ambientMusic: string;
  ambientBed?: string;
  ambientSounds?: string[];
  // The area's boss (content/data/maps/overworld.yaml): `id` keys its saved health and defeat (<map id>_<boss id>), `type` the
  // bosses entry, `zone` the circle it stands in, world-local tiles. Absent = none.
  boss?: { id: string; type: string; zone: { x: number; y: number; radius: number } };
}

interface Manifest {
  id: string;
  origin: Point; // the world tile at local (0,0)
  width: number;
  height: number;
  tileSize: number;
  chunkSize: number;
  layers: string[];
  spawnX: number; // the local tile of world (0,0), or the nearest open one
  spawnY: number;
  biomeCell: number; // tiles per biome cell side
  biomes: string[]; // biome ids; biomeGrid holds indices into this
  biomeGrid: number[]; // run-length encoded [index, run, ...] over the ceil(width / biomeCell) x ceil(height / biomeCell) cells, row by row
  chunks: { cx: number; cy: number; tilesets: string[] }[];
  areas: ManifestArea[];
  interactables: Record<string, unknown>[];
  placedEnemies: PlacedEnemy[]; // static enemies from the spawn tables (lib/static-enemies.ts), world-local tiles
}

// Every gid range a tile can come from: the ground registry, then each object sheet. Sorted by firstgid.
const RANGES: { name: string; first: number; last: number }[] = [];
for (const ts of groundTilesets.tilesets) RANGES.push({ name: ts.name, first: ts.firstgid, last: ts.firstgid + ts.columns * ts.rows - 1 });
for (const file of objectSheetFiles()) {
  const s = JSON.parse(fs.readFileSync(file, 'utf-8'));
  if (s.objects && typeof s.firstgid === 'number') RANGES.push({ name: s.name, first: s.firstgid, last: s.firstgid + s.size.x * s.size.y - 1 });
}
RANGES.sort((a, b) => a.first - b.first);

const sheetOfCache = new Map<number, string>();
function sheetOf(gid: number): string {
  let name = sheetOfCache.get(gid);
  if (name) return name;
  let lo = 0;
  let hi = RANGES.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (gid < RANGES[mid].first) hi = mid - 1;
    else if (gid > RANGES[mid].last) lo = mid + 1;
    else {
      name = RANGES[mid].name;
      break;
    }
  }
  if (!name) throw new Error(`chunks: gid ${gid} belongs to no tile sheet`);
  sheetOfCache.set(gid, name);
  return name;
}

// The world grid with each area's finished layers (stamped buildings, paving, paths) pasted over it.
function compositeWorld(grid: Grid, areaMaps: GameMap[]): Layer[] {
  const layers = grid.layers.map((l) => ({ name: l.name, data: l.data.slice() }));
  for (const map of areaMaps) {
    for (const src of map.layers) {
      const dst = layers.find((l) => l.name === src.name);
      if (!dst) throw new Error(`chunks: world has no layer '${src.name}' (from ${map.id})`);
      for (let row = 0; row < map.height; row++) {
        const at = (map.globalPosistion.y - grid.y + row) * grid.width + (map.globalPosistion.x - grid.x);
        for (let col = 0; col < map.width; col++) dst.data[at + col] = src.data[row * map.width + col];
      }
    }
  }
  return layers;
}

function encodeRle(data: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < data.length; ) {
    let j = i + 1;
    while (j < data.length && data[j] === data[i]) j++;
    out.push(data[i], j - i);
    i = j;
  }
  return out;
}

function decodeRle(rle: number[], size: number): number[] {
  const out = new Array<number>(size);
  let at = 0;
  for (let i = 0; i < rle.length; i += 2) {
    out.fill(rle[i], at, at + rle[i + 1]);
    at += rle[i + 1];
  }
  if (at !== size) throw new Error(`chunks: rle covers ${at} tiles, expected ${size}`);
  return out;
}

// The world cut into chunks, plus the sheets each one's tiles come from.
function cutChunks(grid: Rect, layers: Layer[]): { chunks: Chunk[]; tilesets: string[][] } {
  const chunks: Chunk[] = [];
  const tilesets: string[][] = [];
  for (let cy = 0; cy * CHUNK_SIZE < grid.height; cy++) {
    for (let cx = 0; cx * CHUNK_SIZE < grid.width; cx++) {
      const width = Math.min(CHUNK_SIZE, grid.width - cx * CHUNK_SIZE);
      const height = Math.min(CHUNK_SIZE, grid.height - cy * CHUNK_SIZE);
      const sheets = new Set<string>();
      const out = layers.map((layer) => {
        const data: number[] = [];
        for (let row = 0; row < height; row++) {
          const start = (cy * CHUNK_SIZE + row) * grid.width + cx * CHUNK_SIZE;
          for (let col = 0; col < width; col++) data.push(layer.data[start + col]);
        }
        for (const gid of new Set(data)) if (gid) sheets.add(sheetOf(gid));
        return { name: layer.name, rle: encodeRle(data) };
      });
      chunks.push({ cx, cy, width, height, layers: out });
      tilesets.push([...sheets].sort());
    }
  }
  return { chunks, tilesets };
}

// World (0,0) in local tiles, or the nearest tile outside the buildings and water: on ground, with nothing
// standing on it. Rings outward, so the player starts as close to the origin as the map allows.
function findSpawn(grid: Rect, layers: Layer[], areaMaps: GameMap[]): Point {
  const home = { x: -grid.x, y: -grid.y };
  const by = (name: string) => layers.find((l) => l.name === name)!.data;
  const ground = LAYER_NAMES.filter((n) => n.startsWith('ground')).map(by);
  const blocking = ['ground-decor', 'objects', 'structures'].map(by);
  const lots = areaMaps.flatMap((m) =>
    (m.foundations ?? []).map((f) => ({ x: f.x + m.globalPosistion.x - grid.x, y: f.y + m.globalPosistion.y - grid.y, width: f.width, height: f.height })),
  );
  const open = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) return false;
    const i = y * grid.width + x;
    if (!ground.some((l) => l[i]) || blocking.some((l) => l[i])) return false;
    if (ground.some((l) => LIQUIDS.includes(groundMaterialOf(l[i]) ?? ''))) return false;
    return !lots.some((f) => x >= f.x && x < f.x + f.width && y >= f.y && y < f.y + f.height);
  };
  for (let r = 0; r < Math.max(grid.width, grid.height); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) === r && open(home.x + dx, home.y + dy)) return { x: home.x + dx, y: home.y + dy };
      }
    }
  }
  throw new Error('chunks: no open tile to spawn on');
}

// An area's door / exit / container, moved from area-local to world-local tiles.
function toWorldLocal(item: Record<string, unknown>, dx: number, dy: number): Record<string, unknown> {
  const moved: Record<string, unknown> = { ...item, x: (item.x as number) + dx, y: (item.y as number) + dy };
  if (item.arrival) {
    const a = item.arrival as Point;
    moved.arrival = { x: a.x + dx, y: a.y + dy };
  }
  return moved;
}

// The biome under each cell of the world, as the terrain step chose it (sampleBiome is seeded, so this
// matches what was painted). Needs ensureBiomeCoverage to have run, which build.ts always does first.
function biomeCells(grid: Rect): { biomes: string[]; biomeGrid: number[] } {
  const biomes = BIOMES.map((b) => b.id);
  const cols = Math.ceil(grid.width / BIOME_CELL);
  const rows = Math.ceil(grid.height / BIOME_CELL);
  const cells: number[] = [];
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      const x = grid.x + Math.min(cx * BIOME_CELL + BIOME_CELL / 2, grid.width - 1);
      const y = grid.y + Math.min(cy * BIOME_CELL + BIOME_CELL / 2, grid.height - 1);
      cells.push(biomes.indexOf(sampleBiome(Math.floor(x), Math.floor(y)).biome.id));
    }
  }
  return { biomes, biomeGrid: encodeRle(cells) };
}

function buildOverworld(grid: Grid, areaMaps: GameMap[]) {
  const layers = compositeWorld(grid, areaMaps);
  const { chunks, tilesets } = cutChunks(grid, layers);
  const spawn = findSpawn(grid, layers, areaMaps);
  const areas: ManifestArea[] = [];
  const interactables: Record<string, unknown>[] = [];
  for (const map of areaMaps) {
    const dx = map.globalPosistion.x - grid.x;
    const dy = map.globalPosistion.y - grid.y;
    const boss = BOSS_OF.get(map.id);
    areas.push({
      id: map.id,
      name: map.name,
      rect: { x: dx, y: dy, width: map.width, height: map.height },
      difficulty: map.difficulty,
      ambientMusic: map.ambientMusic,
      ...(boss && {
        boss: {
          id: `${map.id}_${boss.bossId}`,
          type: boss.bossId,
          zone: { x: dx + boss.zone.x, y: dy + boss.zone.y, radius: boss.zone.radius },
        },
      }),
    });
    for (const item of map.interactables) interactables.push(toWorldLocal(item as Record<string, unknown>, dx, dy));
  }
  const manifest: Manifest = {
    id: OVERWORLD_ID,
    origin: { x: grid.x, y: grid.y },
    width: grid.width,
    height: grid.height,
    tileSize: 16,
    chunkSize: CHUNK_SIZE,
    layers: layers.map((l) => l.name),
    spawnX: spawn.x,
    spawnY: spawn.y,
    biomeCell: BIOME_CELL,
    ...biomeCells(grid),
    chunks: chunks.map((c, i) => ({ cx: c.cx, cy: c.cy, tilesets: tilesets[i] })),
    areas,
    interactables,
    placedEnemies: placeStaticEnemies(grid, layers, areas.map((a) => a.rect)),
  };
  return { manifest, chunks, layers };
}

// Writes manifest.json and one <cx>_<cy>.json per chunk under `dir`, clearing what was there.
function writeOverworld(dir: string, { manifest, chunks }: { manifest: Manifest; chunks: Chunk[] }): void {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest) + '\n');
  for (const c of chunks) fs.writeFileSync(path.join(dir, `${c.cx}_${c.cy}.json`), JSON.stringify(c) + '\n');
}

export { CHUNK_SIZE, OVERWORLD_ID, buildOverworld, writeOverworld, decodeRle, sheetOf };
export type { Chunk, Manifest, ManifestArea };
