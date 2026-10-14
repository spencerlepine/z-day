// Drawing the routes: each drawn tile of a route stamps its tier's width (plus edge bumps) of its material
// round it, onto tiles on the same level only (so a road on a plateau stops at the plateau's edge), never
// onto a stair or blocked art. Over water a route stamps its tier's bridge, and only where the route itself is on
// water. Then the ground is re-autotiled round every changed tile.
import { getLayer, addTileset } from '../world.ts';
import { paintGround, rankOf } from '../biome/autotile.ts';
import { ROADS } from '../config/roads.ts';
import { noise } from '../biome/noise.ts';
import { KIND, grow } from './walk.ts';
import type { Walk } from './walk.ts';
import type { Grid, RoadRoute } from '../types.ts';

// Offsets of a `width`-tile stamp, its corners rounded off from 4 wide.
function stamp(width: number): [number, number][] {
  const lo = -Math.floor((width - 1) / 2);
  const hi = Math.ceil((width - 1) / 2);
  const c = (lo + hi) / 2;
  const out: [number, number][] = [];
  for (let dy = lo; dy <= hi; dy++) {
    for (let dx = lo; dx <= hi; dx++) if (width < 4 || Math.hypot(dx - c, dy - c) <= width / 2 + 0.2) out.push([dx, dy]);
  }
  return out;
}

const EDGE = noise('roads:edge');
const WOBBLE = noise('roads:wobble');

// Where a route's k-th tile stamps from: the tile itself, or drifted up to `wobble` tiles to either side
// of the route's heading (a slow field along it), if that tile is open on the same level.
function centerOf(walk: Walk, grid: Grid, path: number[], k: number, wobble: number): [number, number] {
  const { w } = walk;
  const c = path[k]!;
  const cx = c % w;
  const cy = (c - cx) / w;
  if (!wobble) return [cx, cy];
  const a = path[Math.max(0, k - 3)]!;
  const b = path[Math.min(path.length - 1, k + 3)]!;
  const dx = (b % w) - (a % w);
  const dy = Math.floor(b / w) - Math.floor(a / w);
  const len = Math.hypot(dx, dy) || 1;
  const off = Math.round(wobble * (WOBBLE.field(grid.x + cx, grid.y + cy, ROADS.edgeScale * 5) * 2 - 1));
  const [x, y] = [cx + Math.round((-dy / len) * off), cy + Math.round((dx / len) * off)];
  const t = y * w + x;
  return x >= 0 && y >= 0 && x < w && y < walk.h && walk.kind[t] && !walk.stair[t] && walk.level[t] === walk.level[c] ? [x, y] : [cx, cy];
}

function paintRoads(grid: Grid, walk: Walk, materials: string[], routes: RoadRoute[]): { tiles: number; bridges: number; painted: Uint8Array } {
  const { w, h } = walk;
  const m = materials.slice();
  const changed = new Uint8Array(w * h);
  const stamps = new Map<number, [number, number][]>();
  const stampOf = (width: number) => (stamps.has(width) ? stamps : stamps.set(width, stamp(width))).get(width)!;
  for (const route of [...routes].sort((a, b) => a.tier - b.tier)) {
    const tier = ROADS.tiers[route.tier]!;
    const material = route.material ?? tier.materials[0];
    if (!material) continue;
    for (let k = route.span[0]; k <= route.span[1]; k++) {
      const c = route.path[k]!;
      const [cx, cy] = centerOf(walk, grid, route.path, k, tier.wobble);
      const offsets = stampOf(tier.width + Math.round(tier.edge * EDGE.field(grid.x + cx, grid.y + cy, ROADS.edgeScale)));
      for (const [dx, dy] of offsets) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const t = y * w + x;
        if (!walk.kind[t] || walk.stair[t] || walk.level[t] !== walk.level[c]) continue;
        const water = walk.kind[t] === KIND.water;
        if (water && walk.kind[c] !== KIND.water) continue;
        const mat = water ? tier.bridge : material;
        if (!mat || rankOf(mat) < rankOf(m[t]!)) continue;
        m[t] = mat;
        changed[t] = 1;
      }
    }
  }

  // A tile outside every 2x2 block of tiles at or above it has no edge piece: put it back.
  const r = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? Infinity : rankOf(m[y * w + x]!));
  for (let again = true, pass = 0; again && pass < 10; pass++) {
    again = false;
    for (let i = 0; i < m.length; i++) {
      if (!changed[i]) continue;
      const x = i % w;
      const y = (i - x) / w;
      const own = rankOf(m[i]!);
      const inBlock = ([[-1, -1], [0, -1], [-1, 0], [0, 0]] as const).some(
        ([ox, oy]) => r(x + ox, y + oy) >= own && r(x + ox + 1, y + oy) >= own && r(x + ox, y + oy + 1) >= own && r(x + ox + 1, y + oy + 1) >= own,
      );
      if (inBlock) continue;
      m[i] = materials[i]!;
      changed[i] = 0;
      again = true;
    }
  }

  // Re-autotile over a 1-tile margin (the grid's edge tiles repeated), keeping only tiles round a change.
  const pad = 1;
  const ww = w + 2 * pad;
  const wh = h + 2 * pad;
  const win = { w: ww, h: wh, pad, m: new Array<string>(ww * wh) };
  for (let y = 0; y < wh; y++) {
    for (let x = 0; x < ww; x++) win.m[y * ww + x] = m[Math.min(h - 1, Math.max(0, y - pad)) * w + Math.min(w - 1, Math.max(0, x - pad))]!;
  }
  const names = ['ground-base', 'ground-underlay', 'ground-overlay'] as const;
  const fresh = { base: new Array<number>(w * h).fill(0), underlay: new Array<number>(w * h).fill(0), overlay: new Array<number>(w * h).fill(0) };
  paintGround(grid, win, fresh);
  const near = grow(changed, w, h, 1.5);
  const objects = getLayer(grid, 'objects')!.data;
  const [base, underlay, overlay] = names.map((n) => getLayer(grid, n)!.data);
  let tiles = 0;
  let bridges = 0;
  for (let i = 0; i < m.length; i++) {
    if (changed[i]) {
      tiles++;
      if (walk.kind[i] === KIND.water) bridges++;
    }
    if (!near[i] || objects[i] || walk.stair[i]) continue;
    [base![i], underlay![i], overlay![i]] = [fresh.base[i]!, fresh.underlay[i]!, fresh.overlay[i]!];
  }
  for (const mat of new Set(m.filter((_, i) => changed[i]))) addTileset(grid, mat);
  return { tiles, bridges, painted: changed };
}

export { paintRoads };
