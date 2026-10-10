// Drawing the topology with the ledge, water and void sheets.
//   resolve   every cell the art draws into → its piece by key; a feature with any key the sheets lack
//             (or art over a liquid) is flattened and the lookup rerun — never a gap or a wrong piece
//   paint     one ground per cluster of features, patched round them into the biome's material window,
//             hole floors dirt, ponds water; the ground repainted from it with plain centre tiles under
//             the art; edge, cliff and pond pieces on `objects`, stairs on `ground-decor`
import { art, levelKey, cliffKey, nearCliff, waterKey } from './art.ts';
import { cliffMarks } from './legal.ts';
import type { Pond } from './legal.ts';
import { stairCells } from './stairs.ts';
import type { Mask } from './morph.ts';
import { dilate, components } from './morph.ts';
import { DEPTH } from '../config/depth.ts';
import { LIQUIDS } from '../config/biomes/index.ts';
import { removeSlivers, paintGround } from '../biome/autotile.ts';
import type { Win } from '../biome/autotile.ts';
import { getLayer, addTileset } from '../world.ts';
import { groundCenterGid } from '../tiles.ts';
import type { DepthStair, Grid } from '../types.ts';

export const PIECE = { none: 0, edge: 1, cliff: 2, pond: 3 } as const;

export interface Pieces {
  kind: Int8Array;
  idx: Int32Array; // edge / cliff piece index, or pond piece position
  pond: Int32Array; // the pond a pond piece belongs to, else -1
  keyed: Mask; // every cell a feature's art looks up (drawn into, or keyed empty)
}

// Every keyed cell's piece. Returns the pieces and what could not be drawn: cells whose level / cliff
// key the sheet lacks, and ponds with a key it lacks or keyed cells shared with another feature.
function lookup(level: Int8Array, cliffs: Mask, ponds: Pond[], liquid: Mask, w: number, h: number) {
  const A = art();
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : level[y * w + x]!);
  const cl = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : cliffs[y * w + x]!);
  const p: Pieces = { kind: new Int8Array(w * h), idx: new Int32Array(w * h), pond: new Int32Array(w * h).fill(-1), keyed: new Uint8Array(w * h) };
  const missCells: number[] = [];
  const badPonds = new Map<number, 'miss' | 'overlap'>(); // why a pond can't be drawn

  // Level / cliff pieces: cells from a row above to 4 below, a column either side, of raised or sunk ground.
  for (let i = 0; i < level.length; i++) {
    if (!level[i]) continue;
    const x = i % w;
    const y = Math.floor(i / w);
    for (let dy = -1; dy <= 4; dy++) for (let dx = -1; dx <= 1; dx++) if (x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h) p.keyed[(y + dy) * w + x + dx] = 1;
  }
  for (let i = 0; i < level.length; i++) {
    if (!p.keyed[i]) continue;
    const x = i % w;
    const y = Math.floor(i / w);
    const near = nearCliff(cl, x, y);
    const hit = near ? A.ledges.cliff(cliffKey(at, cl, x, y)) : A.ledges.level(levelKey(at, x, y));
    if (hit === 'miss' || liquid[i]) missCells.push(i);
    else if (typeof hit === 'object') [p.kind[i], p.idx[i]] = [near ? PIECE.cliff : PIECE.edge, hit.piece];
  }

  // Pond pieces: the water and every shore cell beside it.
  ponds.forEach((pond, n) => {
    const water = new Set(pond.cells);
    const wat = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && water.has(y * w + x);
    const sheet = pond.floor === 2 ? A.void : A.water;
    const cells = new Set<number>();
    for (const i of pond.cells) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) cells.add(i + dy * w + dx);
    for (const i of cells) {
      const x = i % w;
      const y = Math.floor(i / w);
      if (p.keyed[i] || p.pond[i] >= 0 || (liquid[i] && !water.has(i))) {
        badPonds.set(n, 'overlap');
        continue;
      }
      p.pond[i] = n;
      const hit = sheet.lookup(waterKey(pond.kind, wat, x, y));
      if (hit === 'miss' && !badPonds.has(n)) badPonds.set(n, 'miss');
      else if (typeof hit === 'object') [p.kind[i], p.idx[i]] = [PIECE.pond, hit.piece];
    }
  });
  for (let i = 0; i < p.pond.length; i++) if (p.pond[i] >= 0) p.keyed[i] = 1;
  return { pieces: p, missCells, badPonds };
}

// Looks every keyed cell up; flattens the features that can't be drawn until everything can.
function resolve(level: Int8Array, ponds: Pond[], liquid: Mask, w: number, h: number) {
  let dropped = 0;
  for (let round = 0; round < 50; round++) {
    const cliffs = cliffMarks(level, w, h);
    const { pieces, missCells, badPonds } = lookup(level, cliffs, ponds, liquid, w, h);
    if (process.env.DEPTH_DEBUG) {
      console.log(`depth resolve round ${round}: ${missCells.length} cells miss, ponds ${JSON.stringify([...badPonds])}`);
      for (const i of missCells.slice(0, 3)) {
        const x = i % w;
        const y = Math.floor(i / w);
        const at = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= w || cy >= h ? 0 : level[cy * w + cx]!);
        const cl = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= w || cy >= h ? 0 : cliffs[cy * w + cx]!);
        console.log(`  ${x},${y}${liquid[i] ? ' liquid' : ''} ${nearCliff(cl, x, y) ? cliffKey(at, cl, x, y) : levelKey(at, x, y)}`);
      }
    }
    if (!missCells.length && !badPonds.size) return { level, cliffs, ponds, pieces, dropped };
    // A pond whose 2-row cliff the sheet can't draw tries a half-height bank first; anything else is dropped.
    ponds = ponds.flatMap((pond, n) => {
      const why = badPonds.get(n);
      if (!why) return [pond];
      if (why === 'miss' && pond.kind !== 'b') return [{ ...pond, kind: 'b' as const }];
      dropped++;
      return [];
    });
    // A missing cell lowers (a hole: raises) by one level the highest (deepest) ground its key window reads,
    // a whole aligned block at a time so shapes stay ones the art was cut from. Late rounds flatten the
    // whole 8-connected feature instead.
    const S = DEPTH.art.block;
    const edits = new Map<number, number>();
    const flat = new Set<number>();
    for (const i of missCells) {
      const x = i % w;
      const y = Math.floor(i / w);
      let extreme = 0;
      for (let dy = -4; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const v = x + dx >= 0 && y + dy >= 0 && x + dx < w && y + dy < h ? level[(y + dy) * w + x + dx]! : 0;
        if (Math.abs(v) > Math.abs(extreme)) extreme = v;
      }
      if (!extreme) continue;
      if (round >= 30) flat.add(i);
      for (let by = Math.floor((y - 4) / S); by <= Math.floor((y + 2) / S); by++) {
        for (let bx = Math.floor((x - 2) / S); bx <= Math.floor((x + 2) / S); bx++) {
          for (let j = 0; j < S * S; j++) {
            const cx = bx * S + (j % S);
            const cy = by * S + Math.floor(j / S);
            if (cx >= 0 && cy >= 0 && cx < w && cy < h && level[cy * w + cx] === extreme) edits.set(cy * w + cx, extreme - Math.sign(extreme));
          }
        }
      }
    }
    for (const [i, v] of edits) level[i] = v;
    if (edits.size) dropped++;
    const todo = [...flat].flatMap((i) => {
      const out: number[] = [];
      for (let dy = -4; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) out.push(i + dy * w + dx);
      return out.filter((j) => j >= 0 && j < level.length);
    });
    while (todo.length) {
      const i = todo.pop()!;
      if (!level[i]) continue;
      level[i] = 0;
      const x = i % w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const j = i + dy * w + dx;
        if (x + dx >= 0 && x + dx < w && j >= 0 && j < level.length && level[j]) todo.push(j);
      }
    }
  }
  throw new Error('depth: features still undrawable after 50 rounds of flattening');
}

const ledgeMaterialOf = (ground: string) => DEPTH.art.ledgeMaterial[ground] ?? ground;

// Paints the grid: patches and floors into the material window, ground repainted from it, then the
// pieces and stairs. `P` is the padding of the topology arrays round the grid.
function paint(grid: Grid, win: Win, P: number, r: ReturnType<typeof resolve>, pondFloor: Int8Array, stairs: DepthStair[], cropLevel: (x: number, y: number) => number) {
  const A = art();
  const pw = grid.width + 2 * P;
  const ph = grid.height + 2 * P;
  const { pieces, level, ponds } = r;
  // Window cell of padded cell i, or -1 outside the window.
  const winOf = (i: number) => {
    const x = (i % pw) - P + win.pad;
    const y = Math.floor(i / pw) - P + win.pad;
    return x < 0 || y < 0 || x >= win.w || y >= win.h ? -1 : y * win.w + x;
  };

  // Clusters of features whose patches touch share one ground: the commonest land ground under their art
  // that has a ledge sheet (and a pond shore, if a pond is among them).
  const feature: Mask = Uint8Array.from(pieces.keyed, (v, i) => (v || level[i] || pondFloor[i] ? 1 : 0));
  const patch = dilate(feature, pw, ph, DEPTH.art.patch);
  const { label, sizes } = components(patch, pw, ph);
  const votes = sizes.map(() => new Map<string, number>());
  for (let i = 0; i < feature.length; i++) {
    const k = winOf(i);
    if (!feature[i] || k < 0 || LIQUIDS.includes(win.m[k]!)) continue;
    votes[label[i]!]!.set(win.m[k]!, (votes[label[i]!]!.get(win.m[k]!) ?? 0) + 1);
  }
  const ok = (g: string) => ledgeMaterialOf(g) in A.ledges.materials && A.water.shores.includes(g) && A.void.shores.includes(g);
  const groundOf = votes.map((v) => [...v].filter(([g]) => ok(g)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0]?.[0] ?? 'grass');

  // Into the window: each cluster's ground round its features, dirt on hole floors, water in ponds.
  const forced = new Map<number, string>();
  for (let i = 0; i < patch.length; i++) {
    const k = winOf(i);
    if (!patch[i] || k < 0 || LIQUIDS.includes(win.m[k]!)) continue;
    const mat = level[i]! < 0 ? 'dirt' : pondFloor[i] === 1 ? 'water' : groundOf[label[i]!]!;
    win.m[k] = mat;
    if (feature[i]) forced.set(k, mat);
  }
  removeSlivers(win);
  for (const [k, mat] of forced) win.m[k] = mat;
  const layers = { base: getLayer(grid, 'ground-base')!.data, underlay: getLayer(grid, 'ground-underlay')!.data, overlay: getLayer(grid, 'ground-overlay')!.data };
  paintGround(grid, win, layers);
  for (const mat of new Set(win.m)) addTileset(grid, mat);

  // Plain centre tiles under the art, then the pieces.
  const objects = getLayer(grid, 'objects')!.data;
  const decor = getLayer(grid, 'ground-decor')!.data;
  let drawn = 0;
  for (let y = 0; y < grid.height; y++) {
    for (let x = 0; x < grid.width; x++) {
      const i = (y + P) * pw + x + P;
      if (!pieces.keyed[i]) continue;
      const g = y * grid.width + x;
      [layers.base[g], layers.underlay[g], layers.overlay[g]] = [groundCenterGid(forced.get(winOf(i)) ?? win.m[winOf(i)]!), 0, 0];
      const ground = groundOf[label[i]!]!;
      const kind = pieces.kind[i];
      if (kind === PIECE.none) continue;
      let gid: number;
      if (kind === PIECE.pond) {
        const pond = ponds[pieces.pond[i]!]!;
        const sheet = pond.floor === 2 ? A.void : A.water;
        gid = sheet.gid(ground, pieces.idx[i]!);
        addTileset(grid, sheet.sheetOf(ground));
      } else {
        const m = A.ledges.materials[ledgeMaterialOf(ground)]!;
        gid = (kind === PIECE.cliff ? m.cliffGid : m.edgeGid) + pieces.idx[i]!;
        addTileset(grid, m.sheet);
      }
      objects[g] = gid;
      drawn++;
    }
  }

  // Stairs replace their cells' pieces, and clear the rock sliver in front of them.
  for (const s of stairs) {
    const i0 = (s.y + P) * pw + s.x + P;
    const m = A.ledges.materials[ledgeMaterialOf(groundOf[label[i0]!] ?? 'grass')]!;
    for (const [x, y, name] of stairCells(s, cropLevel)) {
      if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) continue;
      decor[y * grid.width + x] = m.edgeGid + A.ledges.stairs[name]!;
      objects[y * grid.width + x] = 0;
      const [fx, fy] = s.dir === 's' ? [x, y + 1] : s.dir === 'e' ? [x + 1, y] : [x - 1, y];
      if (fx >= 0 && fy >= 0 && fx < grid.width && fy < grid.height && (s.dir !== 's' || y === s.y + s.rows - 1)) objects[fy * grid.width + fx] = 0;
    }
    addTileset(grid, m.sheet);
  }
  return { drawn };
}

export { resolve, paint };
