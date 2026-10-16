// Layer 8 — props, decor and interactables, anchored to sites and weighted by a signal field (MAP-V2 area
// design, "World Objects"). Open roads and door fronts are signal (walk here); alleys and back lots are noise.
//   signal  S(c) = 1 − dist(c, road ∪ door apron) / 6, clamped to [0, 1]
//   sites   building_side (flush with a footprint's east / west face), building_south (the row below a
//           footprint, off its door apron), compound (inside a compound wall, against it), pen (inside a pen;
//           else compound), trail (beside a road, not on it), open (free ground 3+ tiles from any structure)
//   interactables  each YAML rule rolls `count` groups (× the difficulty's loot factor); a group is 1–3 of its
//           types side by side along the site's wall, at the best of its sites (alleys, S < 0.2, preferred)
//   props   each YAML scatter rule rolls once per `block`² cell inside the town (E < 1.3) at `chance`, times
//           (1 − S) for clutter (junk, tyres, wrecks, trash), S for street furniture (lamps, hydrants, mail
//           boxes, benches), 1 otherwise; the YAML `signal` tag overrides the name
//   decals  likewise, on `ground-decor`, on the listed ground (`on`) when given; roads allowed
// Fit: every cell buildable on one level, free (not solid, drawn, a door apron, a lane, a road, a vista for
// clutter), blocking ones 1 tile clear of other solids; and the route check: a blocking cell must be a simple
// point of the walkable mask (its walkable 8-ring is one piece), so no object pinches a passage shut.
import { hashAt, seeded } from '../random.ts';
import { groundMaterialOf } from '../tiles.ts';
import { readContent, readEntries } from '../config/content.ts';
import { objectsMatching } from './buildings.ts';
import type { SheetObject } from './buildings.ts';
import { addInteractable, put } from './canvas.ts';
import type { Canvas } from './canvas.ts';
import type { Legal } from './legal.ts';
import type { Envelope } from './envelope.ts';
import type { StructureRecord } from './place-buildings.ts';
import type { Enclosure } from './walls.ts';
import type { AreaEntry, ScatterRule } from '../config/area-content.ts';

export interface Site {
  i: number;
  nx: number; // outward normal (the way the lane out runs)
  ny: number;
}

export interface PropContext {
  c: Canvas;
  L: Legal;
  env: Envelope;
  signal: Float32Array;
  keepClear: Uint8Array; // vista + sightline: no clutter
}

const SIGNAL_REACH = 6;
const CLUTTER = /^(junk|tire|tyre|scrap|trash|car-wreck|wreck|barrel|crate|pallet|debris|rubble|oil-drum|shopping-cart|cardboard)/;
const FURNITURE = /^(lamp|hydrant|fire-hydrant|mailbox|bench|newspaper|payphone|stop-sign|street-name|bus-stop|telephone-pole|trash-can|traffic-light|parking-meter)/;
// Interactables an area may place freely: breakables, containers and the generator. Hatches, ladders,
// portals and doors need a per-instance link (the transition task owns those); a sign needs its copy.
const PLACEABLE = new Set([
  ...readContent<{ id: string }[]>('world/props/breakables.yaml').map((e) => e.id),
  ...readEntries<{ id: string }>('containers').map((e) => e.id),
  'generator',
]);
// How many loot groups a tier's area rolls, on top of its YAML counts: richer deeper in (the loot is gated and guarded).
const LOOT: Record<string, number> = { safe: 0.8, moderate: 1, dangerous: 1, hostile: 1.1, nightmare: 1.2, hell: 1.3 };

// Per tile, S(c): 1 on a road or door apron, falling to 0 six tiles away (8-connected distance).
function signalField(c: Canvas): Float32Array {
  const { width: W, height: H } = c.area;
  const dist = new Float32Array(W * H).fill(Infinity);
  const queue: number[] = [];
  for (let i = 0; i < W * H; i++) if (c.way[i] || c.front[i] || c.lane[i]) (dist[i] = 0), queue.push(i);
  for (let k = 0; k < queue.length; k++) {
    const t = queue[k];
    if (dist[t] >= SIGNAL_REACH) continue;
    const [x, y] = [t % W, Math.floor(t / W)];
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || dist[ny * W + nx] <= dist[t] + 1) continue;
        dist[ny * W + nx] = dist[t] + 1;
        queue.push(ny * W + nx);
      }
    }
  }
  return Float32Array.from(dist, (d) => Math.max(0, 1 - d / SIGNAL_REACH));
}

const walkable = (c: Canvas, i: number) => !c.solid[i] && !c.water[i] && !c.objects[i] && !c.terrain.floor[i];
const occupied = (c: Canvas, i: number) => c.item[i] === 1;

// True if turning tile i solid cannot cut a passage: its walkable 8-neighbours form one 4-connected arc.
function simplePoint(c: Canvas, i: number, extra?: Set<number>): boolean {
  const W = c.area.width;
  const [x, y] = [i % W, Math.floor(i / W)];
  const ring = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].map(([dx, dy]) => {
    const [nx, ny] = [x + dx, y + dy];
    if (nx < 0 || ny < 0 || nx >= W || ny >= c.area.height) return false;
    const n = ny * W + nx;
    return walkable(c, n) && !occupied(c, n) && !extra?.has(n);
  });
  // Diagonal cells only connect through an open orthogonal neighbour (4-connectivity).
  const open = ring.map((v, k) => v && (k % 2 === 0 || ring[(k + 7) % 8] || ring[(k + 1) % 8]));
  let arcs = 0;
  for (let k = 0; k < 8; k++) if (open[k] && !open[(k + 7) % 8]) arcs++;
  return arcs <= 1 && open.some(Boolean);
}

// True if filling `cells` would leave a neighbouring interactable with no walkable side to be opened from.
function starves(c: Canvas, cells: Set<number>): boolean {
  const W = c.area.width;
  const side = (n: number) => [n - 1, n + 1, n - W, n + W].filter((k) => k >= 0 && k < c.solid.length && Math.abs((k % W) - (n % W)) <= 1);
  for (const i of cells) {
    for (const n of side(i)) {
      if (!occupied(c, n)) continue;
      if (!side(n).some((k) => walkable(c, k) && !occupied(c, k) && !cells.has(k))) return true;
    }
  }
  return false;
}

// True if a 1-tile thing may stand at i (interactable or prop cell).
function freeCell(ctx: PropContext, i: number, clutter: boolean): boolean {
  const { c, L } = ctx;
  return (
    L.buildable[i] === 1 &&
    !c.solid[i] &&
    !c.visual[i] &&
    !c.front[i] &&
    !c.lane[i] &&
    !c.way[i] &&
    !c.structures[i] &&
    !c.decor[i] &&
    !occupied(c, i) &&
    !(clutter && ctx.keepClear[i])
  );
}

function sitesOf(ctx: PropContext, kind: string, records: StructureRecord[], enclosures: Enclosure[]): Site[] {
  const { c } = ctx;
  const { width: W, height: H } = c.area;
  const out: Site[] = [];
  const push = (x: number, y: number, nx: number, ny: number) => x >= 0 && y >= 0 && x < W && y < H && out.push({ i: y * W + x, nx, ny });
  if (kind === 'building_side') {
    for (const r of records) {
      const f = r.footprint;
      for (let y = f.y + 1; y < f.y + f.height; y++) {
        push(f.x - 1, y, -1, 0);
        push(f.x + f.width, y, 1, 0);
      }
    }
  } else if (kind === 'building_south') {
    for (const r of records) for (let x = r.footprint.x; x < r.footprint.x + r.footprint.width; x++) push(x, r.footprint.y + r.footprint.height, 0, 1);
  } else if (kind === 'compound' || kind === 'pen') {
    for (const e of enclosures) {
      if (e.kind !== 'compound') continue;
      const { x: x0, y: y0, width: w, height: h } = e.rect;
      for (let x = x0 + 1; x < x0 + w - 1; x++) {
        push(x, y0 + 1, 0, 1);
        push(x, y0 + h - 2, 0, -1);
      }
      for (let y = y0 + 2; y < y0 + h - 2; y++) {
        push(x0 + 1, y, 1, 0);
        push(x0 + w - 2, y, -1, 0);
      }
    }
  } else if (kind === 'trail') {
    for (let i = 0; i < W * H; i++) {
      if (c.way[i]) continue;
      const [x, y] = [i % W, Math.floor(i / W)];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && c.way[ny * W + nx]) {
          out.push({ i, nx: -dx, ny: -dy });
          break;
        }
      }
    }
  } else {
    // open: 3+ tiles from any solid, inside the town.
    for (let i = 0; i < W * H; i++) {
      if (!ctx.L.buildable[i] || ctx.env.E[i] > 1.3) continue;
      const [x, y] = [i % W, Math.floor(i / W)];
      let near = false;
      for (let dy = -2; dy <= 2 && !near; dy++) for (let dx = -2; dx <= 2 && !near; dx++) near = x + dx >= 0 && x + dx < W && y + dy >= 0 && y + dy < H && !!c.solid[(y + dy) * W + x + dx];
      if (!near) out.push({ i, nx: 0, ny: 1 });
    }
  }
  return out;
}

// A site can take a blocking interactable: free, a simple point, the lane out along its normal walkable,
// and (open sites) its whole 8-ring walkable.
function siteFits(ctx: PropContext, s: Site, open: boolean, taken: Set<number>): boolean {
  const { c } = ctx;
  const W = c.area.width;
  if (!freeCell(ctx, s.i, true) || taken.has(s.i) || !simplePoint(c, s.i, taken) || starves(c, new Set([...taken, s.i]))) return false;
  const out = s.i + s.nx + s.ny * W;
  if (out < 0 || out >= c.solid.length || !walkable(c, out) || occupied(c, out) || taken.has(out)) return false;
  if (open) {
    const [x, y] = [s.i % W, Math.floor(s.i / W)];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && !walkable(c, (y + dy) * W + x + dx)) return false;
  }
  return true;
}

function pickWeighted(weights: [string, number][], roll: number): string | null {
  const total = weights.reduce((s, [, w]) => s + w, 0);
  if (total <= 0) return null;
  let r = roll * total;
  for (const [k, w] of weights) if ((r -= w) < 0) return k;
  return weights.at(-1)![0];
}

// Places a group of `n` interactables of `types` at the best fitting site; returns how many stood.
function placeGroup(ctx: PropContext, sites: Site[], types: [string, number][], n: number, salt: string, open: boolean, soft = false): number {
  const { c } = ctx;
  const W = c.area.width;
  const ranked = sites
    .map((s) => ({ s, v: hashAt(salt, s.i % W, Math.floor(s.i / W)) * (ctx.signal[s.i] < 0.2 ? 1.5 : 1) }))
    .sort((a, b) => b.v - a.v);
  for (const { s } of ranked) {
    const taken = new Set<number>();
    if (!siteFits(ctx, s, open, taken)) continue;
    // Kin side by side along the wall (perpendicular to the normal).
    const cells = [s.i];
    taken.add(s.i);
    const along = s.ny !== 0 ? 1 : W;
    for (const off of [1, -1, 2, -2]) {
      if (cells.length >= n) break;
      const i = s.i + off * along;
      if (!cells.includes(i - Math.sign(off) * along) || (along === 1 && Math.floor(i / W) !== Math.floor(s.i / W))) continue;
      if (!siteFits(ctx, { i, nx: s.nx, ny: s.ny }, open, taken)) continue;
      cells.push(i);
      taken.add(i);
    }
    cells.forEach((i, k) => {
      const type = pickWeighted(types, hashAt(`${salt}:type`, i, k))!;
      addInteractable(c, { type, x: i % W, y: Math.floor(i / W), ...(soft ? { soft } : {}) });
    });
    return cells.length;
  }
  return 0;
}

function placeInteractables(ctx: PropContext, entry: AreaEntry, records: StructureRecord[], enclosures: Enclosure[], difficulty: string) {
  const id = ctx.c.area.id;
  const rng = seeded(`${id}:interactables`);
  const factor = LOOT[difficulty] ?? 1;
  let placed = 0;
  let groups = 0;
  const cache = new Map<string, Site[]>();
  (entry.interactables ?? []).forEach((rule, k) => {
    const types = Object.entries(rule.types ?? {}).filter(([t]) => PLACEABLE.has(t));
    const [lo, hi] = [rule.count?.[0] ?? 0, rule.count?.[1] ?? rule.count?.[0] ?? 0];
    const count = Math.round(rng.int(lo, Math.max(lo, hi)) * factor);
    if (!types.length) return;
    const kinds = rule.at?.length ? rule.at : ['open'];
    for (let g = 0; g < count; g++) {
      const kind = kinds[Math.floor(rng.next() * kinds.length)];
      const order = kind === 'pen' ? ['pen', 'building_side'] : [kind, 'building_side', 'open'];
      const size = 1 + Math.floor(rng.next() * 3);
      for (const kk of order) {
        if (!cache.has(kk)) cache.set(kk, sitesOf(ctx, kk, records, enclosures));
        const n = placeGroup(ctx, cache.get(kk)!, types, size, `${id}:interactables:${k}:${g}`, kk === 'open');
        if (n) {
          placed += n;
          groups++;
          break;
        }
      }
    }
  });
  return { interactables: placed, interactableGroups: groups };
}

// The objects a scatter rule's pattern names, in the area's sheets (placeholder art left out).
function resolver(entry: AreaEntry) {
  const sheets = (entry.sheets ?? []).filter((u) => !u.endsWith('sprite-placeholder.json')).map((u) => u.split('/').pop()!.replace(/\.json$/, ''));
  const cache = new Map<string, SheetObject[]>();
  return (pattern: string): SheetObject[] => {
    if (!cache.has(pattern)) cache.set(pattern, sheets.flatMap((s) => objectsMatching(s, pattern)));
    return cache.get(pattern)!;
  };
}

const tagOf = (rule: ScatterRule, pattern: string): 'clutter' | 'furniture' | 'neutral' => rule.signal ?? (CLUTTER.test(pattern) ? 'clutter' : FURNITURE.test(pattern) ? 'furniture' : 'neutral');

// One scatter pass (props or decals) over the town's blocks.
function scatter(ctx: PropContext, rules: ScatterRule[], resolve: (p: string) => SheetObject[], kind: 'props' | 'decals') {
  const { c, L, env } = ctx;
  const { width: W, height: H } = c.area;
  const id = c.area.id;
  const stats = { placed: 0, clutterOnSignal: 0, clutterOffSignal: 0 };
  rules.forEach((rule, k) => {
    const salt = `${id}:${kind}:${k}`;
    const entries = Object.entries(rule.objects ?? {}).filter(([p]) => resolve(p).length);
    if (!entries.length) return;
    const block = Math.max(2, rule.block || 6);
    for (const f of c.foundations) {
      for (let by = f.y; by < f.y + f.height; by += block) {
        for (let bx = f.x; bx < f.x + f.width; bx += block) {
          const pattern = pickWeighted(entries, hashAt(`${salt}:pick`, bx, by))!;
          const x = bx + Math.floor(hashAt(`${salt}:x`, bx, by) * block);
          const y = by + Math.floor(hashAt(`${salt}:y`, bx, by) * block);
          if (x >= W || y >= H) continue;
          const i0 = y * W + x;
          if (env.E[i0] > 1.3) continue;
          const tag = tagOf(rule, pattern);
          const S = ctx.signal[i0];
          const chance = rule.chance * (tag === 'clutter' ? 1 - S : tag === 'furniture' ? S : 1);
          if (hashAt(`${salt}:roll`, bx, by) >= chance) continue;
          const options = resolve(pattern);
          const o = options[Math.floor(hashAt(`${salt}:obj`, bx, by) * options.length)];
          if (kind === 'decals' ? !fitsDecal(ctx, o, x, y, rule.on) : !fitsProp(ctx, o, x, y, tag === 'clutter')) continue;
          put(c, o, x, y);
          stats.placed++;
          if (tag === 'clutter') S > 0.5 ? stats.clutterOnSignal++ : stats.clutterOffSignal++;
        }
      }
    }
  });
  return stats;
}

function fitsProp(ctx: PropContext, o: SheetObject, x: number, y: number, clutter: boolean): boolean {
  const { c, L } = ctx;
  const W = c.area.width;
  if (x < 0 || y < 0 || x + o.w > W || y + o.h > c.area.height) return false;
  const level = L.level[y * W + x];
  const cells = o.cells.map((cell) => (y + cell.dy) * W + x + cell.dx);
  for (const i of cells) if (!freeCell(ctx, i, clutter) || L.level[i] !== level) return false;
  if (!o.blocking) return true;
  const blocks = new Set(o.cells.filter((cell) => cell.blocks).map((cell) => (y + cell.dy) * W + x + cell.dx));
  for (const i of blocks) {
    const [bx, by] = [i % W, Math.floor(i / W)];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!blocks.has(i + dx + dy * W) && c.solid[(by + dy) * W + bx + dx]) return false;
    if (!simplePoint(c, i, blocks)) return false;
  }
  return !starves(c, blocks);
}

function fitsDecal(ctx: PropContext, o: SheetObject, x: number, y: number, on?: string[]): boolean {
  const { c, L } = ctx;
  const W = c.area.width;
  if (x < 0 || y < 0 || x + o.w > W || y + o.h > c.area.height) return false;
  for (const cell of o.cells) {
    const i = (y + cell.dy) * W + x + cell.dx;
    if (!L.buildable[i] || c.solid[i] || c.sprite[i] || c.structures[i] || c.decor[i] || occupied(c, i)) return false;
    const material = c.ground.get(i) ?? groundMaterialOf(c.over[i] || c.under[i] || c.base[i]) ?? '';
    if (on?.length && !on.includes(material)) return false;
  }
  return true;
}

function placeProps(ctx: PropContext, entry: AreaEntry) {
  const resolve = resolver(entry);
  const props = scatter(ctx, entry.props ?? [], resolve, 'props');
  const decals = scatter(ctx, entry.decals ?? [], resolve, 'decals');
  return { props: props.placed, decals: decals.placed, clutterOnSignal: props.clutterOnSignal, clutterOffSignal: props.clutterOffSignal };
}

export { signalField, placeInteractables, placeProps, placeGroup, sitesOf, simplePoint, starves, freeCell, walkable, PLACEABLE, LOOT, pickWeighted };
