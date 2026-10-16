// Reachability, the gameplay check on an overworld area: the main region (where the spawn goes, lib/area.ts)
// and `leaks`, a flood from the spawn over walkable tiles, stopped by every transition and door, that should
// touch every transition — an exit a player cannot walk to is no exit.
import { LIQUIDS } from './config/biomes/index.ts';
import { groundMaterialOf } from './tiles.ts';
import { gidBlocks } from './areas/buildings.ts';
import type { Layer } from './types.ts';

const layerOf = (layers: Layer[], name: string) => layers.find((l) => l.name === name)!.data;
const GROUND = ['ground-base', 'ground-underlay', 'ground-overlay'];

// Per tile, 1 if the world shuts it: anything on `objects` (trees, rocks, ledge / cliff art), water, or a
// `structures` tile whose art collides in its own cell (a building's footprint, a wall, a fence, a blocking
// prop; a roof row or a wall top's collider sits lower, so the player walks behind it).
function blockedOf(width: number, height: number, layers: Layer[]): Uint8Array {
  const out = new Uint8Array(width * height);
  const objects = layerOf(layers, 'objects');
  const structures = layerOf(layers, 'structures');
  const ground = GROUND.map((n) => layerOf(layers, n));
  for (let i = 0; i < out.length; i++) {
    if (objects[i] || (structures[i] && gidBlocks(structures[i]!))) out[i] = 1;
    else if (ground.some((g) => g[i] && LIQUIDS.includes(groundMaterialOf(g[i]!) ?? ''))) out[i] = 1;
  }
  return out;
}

// A map in the game's contract, as `unreachable` reads it.
interface ReachMap {
  width: number;
  height: number;
  spawnX: number;
  spawnY: number;
  layers: Layer[];
  interactables: { type: string; x: number; y: number; width?: number; height?: number; destination?: string }[];
}

// The flood from the spawn over walkable tiles, stopped at every transition and door: the
// destinations whose transitions it never touches (an exit nobody can use).
function unreachable(m: ReachMap): string[] {
  const { width: w, height: h } = m;
  const blocked = blockedOf(w, h, m.layers);
  const stop = new Map<number, string>();
  for (const it of m.interactables) {
    // A crate or barrel stands in the way; a chain-link segment can be cut.
    if (!it.destination && it.type !== 'area_exit' && it.type !== 'door' && !/^(metal_fence_|fence_gate)/.test(it.type)) blocked[it.y * w + it.x] = 1;
    if (!it.destination) continue;
    for (let y = it.y; y < it.y + (it.height ?? 1); y++) for (let x = it.x; x < it.x + (it.width ?? 1); x++) stop.set(y * w + x, it.destination);
  }
  const seen = new Uint8Array(w * h);
  const touched = new Set<string>();
  const start = m.spawnY * w + m.spawnX;
  const queue = [start];
  seen[start] = 1;
  for (let k = 0; k < queue.length; k++) {
    const t = queue[k]!;
    const [x, y] = [t % w, Math.floor(t / w)];
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (stop.has(n)) touched.add(stop.get(n)!);
      if (seen[n] || blocked[n] || stop.has(n)) continue;
      seen[n] = 1;
      queue.push(n);
    }
  }
  const exits = new Set(m.interactables.filter((i) => i.type === 'area_exit').map((i) => i.destination!));
  return [...exits].filter((d) => !touched.has(d));
}

// The largest 4-connected piece of standable tiles (off `blocked` and the `skip` tiles), 1 per tile: where a
// player belongs.
function mainRegion(width: number, height: number, layers: Layer[], skip: Set<number>): Uint8Array {
  const blocked = blockedOf(width, height, layers);
  const comp = new Int32Array(width * height).fill(-1);
  let best = -1;
  let bestSize = 0;
  for (let s = 0, id = 0; s < comp.length; s++) {
    if (comp[s]! >= 0 || blocked[s] || skip.has(s)) continue;
    const q = [s];
    comp[s] = id;
    for (let k = 0; k < q.length; k++) {
      const t = q[k]!;
      const [x, y] = [t % width, Math.floor(t / width)];
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as const) {
        const n = ny * width + nx;
        if (nx >= 0 && ny >= 0 && nx < width && ny < height && comp[n]! < 0 && !blocked[n] && !skip.has(n)) {
          comp[n] = id;
          q.push(n);
        }
      }
    }
    if (q.length > bestSize) [best, bestSize] = [id, q.length];
    id++;
  }
  return Uint8Array.from(comp, (c) => (c === best ? 1 : 0));
}

export { unreachable, mainRegion };
