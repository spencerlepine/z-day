// Static enemies: the hostile mobs that hold a fixed spot instead of arriving with the game's waves (a swamp lurker waiting in
// swamp water). Each is placed from a spawn table with a `placement` (content/data/spawn-tables/*.yaml, schema in its _common.yaml):
// on a tile of the table's `surface`, in a biome that lists the table in its `spawnTables`, never inside an area, on `chance` of the
// tiles that qualify and at least `placement.spacing` apart. Every roll is `hashAt` of the tile's world position, so a spot is the
// same on every run of the same seed and retuning one table moves nothing else. Written to overworld/manifest.json `placedEnemies`
// (world-local tiles); the game brings each up near the player (EnemySystem.updateStatic) and keeps a killed one dead for
// `placement.respawnDelay`, by the spot's id.
import type { Layer, Point, Rect } from './types.ts';
import { readEntries } from './config/content.ts';
import { sampleBiome } from './biome/voronoi.ts';
import { hashAt } from './random.ts';
import { CENTER_VARIANTS, Piece, groundGid, groundMaterialOf } from './tiles.ts';

interface SpawnTableYaml {
  id: string;
  chance: number;
  count: [number, number];
  surface: string;
  entries: { mobId: string; weight: number }[];
  placement: { spacing: number; shoreDistance: number; respawnDelay: number } | null;
}

// One placed enemy, as the game's MapPlacedEnemy (src/systems/world/MapSystem.ts) reads it.
interface PlacedEnemy {
  id: string;
  type: string;
  x: number;
  y: number;
  tableId: string;
}

// The water materials a `surface: water` spot may be (lava is a liquid, not water).
const WATER = new Set(['water', 'swamp-water']);
// Pieces of a ground sheet that fill their whole tile: the plain center and its texture variants. An edge piece is half shore.
const FULL_PIECES = new Set([Piece.CENTER, ...CENTER_VARIANTS]);
// Layers whose gid on a tile means something stands there, so no mob can.
const BLOCKING = ['objects', 'structures'];

// Every static table, and the biomes that list each.
function staticTables(): { table: SpawnTableYaml; biomes: Set<string> }[] {
  const biomes = readEntries<{ id: string; spawnTables: string[] }>('biomes');
  return readEntries<SpawnTableYaml>('spawn-tables')
    .filter((t) => t.placement)
    .map((table) => ({ table, biomes: new Set(biomes.filter((b) => b.spawnTables.includes(table.id)).map((b) => b.id)) }));
}

// The table's mob for a spot: one of its entries, by weight, from the spot's own roll.
function pickEntry(table: SpawnTableYaml, x: number, y: number): string {
  const total = table.entries.reduce((sum, e) => sum + e.weight, 0);
  let r = hashAt(`static-pick:${table.id}`, x, y) * total;
  for (const e of table.entries) {
    r -= e.weight;
    if (r < 0) return e.mobId;
  }
  return table.entries[table.entries.length - 1].mobId;
}

// The static enemies of the whole world. `grid` is the world rect (world tiles), `layers` the composited world, `areas` every area's
// world-local rect. Throws on a table this generator cannot place (a surface it does not know).
function placeStaticEnemies(grid: Rect, layers: Layer[], areas: Rect[]): PlacedEnemy[] {
  const { width, height } = grid;
  const size = width * height;
  const water = new Uint8Array(size); // 1 = any water piece, 2 = a full water tile with nothing on it
  const ground = layers.filter((l) => !BLOCKING.includes(l.name));
  const blocking = layers.filter((l) => BLOCKING.includes(l.name));
  for (let i = 0; i < size; i++) {
    for (const layer of ground) {
      const gid = layer.data[i];
      const material = gid ? groundMaterialOf(gid) : null;
      if (!material || !WATER.has(material)) continue;
      water[i] = FULL_PIECES.has(gid - groundGid(material, 0)) && blocking.every((l) => !l.data[i]) ? 2 : Math.max(water[i], 1);
    }
  }
  const inArea = new Uint8Array(size);
  for (const a of areas) for (let y = a.y; y < a.y + a.height; y++) inArea.fill(1, y * width + a.x, y * width + a.x + a.width);

  const placed: PlacedEnemy[] = [];
  for (const { table, biomes } of staticTables()) {
    if (table.surface !== 'water') throw new Error(`static-enemies: ${table.id} has surface '${table.surface}'; only water is placed`);
    if (table.count[0] !== 1 || table.count[1] !== 1) throw new Error(`static-enemies: ${table.id} has count ${table.count}; a spot holds one mob`);
    const { spacing, shoreDistance } = table.placement!;
    const mine: Point[] = [];
    const nearShore = (x: number, y: number) => {
      for (let dy = -shoreDistance; dy <= shoreDistance; dy++)
        for (let dx = -shoreDistance; dx <= shoreDistance; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height && !water[ny * width + nx]) return true;
        }
      return false;
    };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (water[i] !== 2 || inArea[i]) continue;
        const wx = grid.x + x;
        const wy = grid.y + y;
        if (hashAt(`static:${table.id}`, wx, wy) >= table.chance) continue;
        if (!biomes.has(sampleBiome(wx, wy).biome.id)) continue;
        if (!nearShore(x, y)) continue;
        if (mine.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) < spacing)) continue;
        mine.push({ x, y });
        placed.push({ id: `${table.id}_${wx}_${wy}`, type: pickEntry(table, wx, wy), x, y, tableId: table.id });
      }
    }
  }
  return placed;
}

export { placeStaticEnemies };
export type { PlacedEnemy };
