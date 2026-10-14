// COMPLEX-network interiors: tunnels, junctions and chambers carved out of solid rock (`CONFIG.networks`).

import { INDOOR_FACES, INDOOR_FLOOR, INDOOR_MASS, INDOOR_OPENINGS, INDOOR_PIERS, LayerName } from './tiles.mjs';
import { childMapId, ContainerSite, Facing } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { createLayer } from './grid.mjs';
import { hashString, placeRoomContainers } from './containers.mjs';
import { weightedKey } from './biome-objects.mjs';
import { decalGid, isLiquidGid, paintZoneFloors } from './floors.mjs';
import { placeZoneFurniture } from './furniture.mjs';
import { doorSprites } from './door-art.mjs';
import { applyNibble, layoutHash, rollNibble } from './nibble-walls.mjs';
import { needsShapeDecor, placeWallSpill, rollWallShape } from './wall-shapes.mjs';
import { placeIndoorLedges } from './indoor-ledges.mjs';
import { indoorSheet, templatePieceNames, levelLink, levelLinkTypes, levelSpec, placedLevelLink, putFloorLink, skinInteriorWalls, splitWallDecals, WALL_DECALS_SHEET, withExtSheets } from './interiors.mjs';
import { paintInfectionFloor, placeInfectionObjects, rollInfection, infectCorners, infectDecor, infectedMaterial } from './infection.mjs';

const DIRS = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
const OPPOSITE = { n: 's', s: 'n', w: 'e', e: 'w' };
const CLS = { FLOOR: 0, CAP: 1, START: 2, END: 3, VOID: 4 };

/** A `CONFIG.networks` entry by name. */
function networkConfig(name) {
  const cfg = CONFIG.networks[name];
  if (!cfg) throw new Error(`unknown network "${name}" (CONFIG.networks)`);
  return cfg;
}

/** `list` shuffled in place by `roll`. */
function shuffle(list, roll) {
  for (let k = list.length - 1; k > 0; k--) {
    const r = Math.floor(roll() * (k + 1));
    [list[k], list[r]] = [list[r], list[k]];
  }
  return list;
}

const rollRange = (r, roll) => (typeof r === 'number' ? r : r.min + Math.floor(roll() * (r.max - r.min + 1)));

/**
 * Grows the network's graph on a `grid.cols` x `grid.rows` lattice of node slots `spacing` apart: from
 * the start node (a random column of row 0), each open node takes one piece by `pieces` weights —
 * `end` (no further exits), `straight` (on through), `corner` (a turn), `tee` (two exits), `cross`
 * (three) — among those its free neighbours allow, until `nodes` are placed (a branch is forced off a
 * placed node when every open one has ended). Then `loops` is the chance each unlinked pair of
 * neighbouring nodes is linked anyway, so the network has cycles. Returns `{ nodes: Map, start }`.
 */
function growGraph(cfg, roll) {
  const { cols, rows } = cfg.grid;
  const key = (i, j) => j * cols + i;
  const target = Math.min(cols * rows, rollRange(cfg.nodes, roll));
  const nodes = new Map();
  const add = (i, j, entry) => { const n = { i, j, entry, links: new Set() }; nodes.set(key(i, j), n); return n; };
  // `startLinks`: the only ways the start node may link (an authored arena on it keeping its other walls whole).
  const free = (n) => Object.keys(DIRS).filter((d) => {
    const i = n.i + DIRS[d][0];
    const j = n.j + DIRS[d][1];
    return i >= 0 && j >= 0 && i < cols && j < rows && !nodes.has(key(i, j)) && (n !== start || !cfg.startLinks || cfg.startLinks.includes(d));
  });
  let start = null;
  const link = (n, d) => {
    const m = add(n.i + DIRS[d][0], n.j + DIRS[d][1], OPPOSITE[d]);
    n.links.add(d);
    m.links.add(OPPOSITE[d]);
    return m;
  };
  start = add(Math.floor(roll() * cols), 0, null);
  const open = [start];
  const weights = cfg.pieces ?? { straight: 3, corner: 2, tee: 2, cross: 1, end: 1 };
  while (nodes.size < target) {
    if (!open.length) {
      const branchable = [...nodes.values()].filter((n) => free(n).length);
      if (!branchable.length) break;
      const n = branchable[Math.floor(roll() * branchable.length)];
      const ds = free(n);
      open.push(link(n, ds[Math.floor(roll() * ds.length)]));
      continue;
    }
    const n = open.splice(Math.floor(roll() * open.length), 1)[0];
    const ds = free(n);
    const ahead = n.entry ? OPPOSITE[n.entry] : null;
    const turns = ds.filter((d) => d !== ahead);
    const options = {
      end: n === start ? [] : [[]],
      straight: ahead && ds.includes(ahead) ? [[ahead]] : n.entry ? [] : ds.map((d) => [d]),
      corner: n.entry ? turns.map((d) => [d]) : [],
      tee: ds.length >= 2 ? [shuffle(ds.slice(), roll).slice(0, 2)] : [],
      cross: ds.length >= 3 ? [ds.slice(0, 3)] : [],
    };
    const kinds = Object.keys(options).filter((k) => options[k].length && (weights[k] ?? 0) > 0);
    const kind = weightedKey(weights, kinds, roll);
    if (!kind) continue;
    const exits = options[kind][Math.floor(roll() * options[kind].length)];
    for (const d of exits) if (nodes.size < target) open.push(link(n, d));
  }
  for (const n of nodes.values()) {
    for (const d of ['e', 's']) {
      const m = nodes.get(key(n.i + DIRS[d][0], n.j + DIRS[d][1]));
      const shut = cfg.startLinks && ((n === start && !cfg.startLinks.includes(d)) || (m === start && !cfg.startLinks.includes(OPPOSITE[d])));
      if (m && n.i + DIRS[d][0] < cols && !n.links.has(d) && roll() < (cfg.loops ?? 0) && !shut) {
        n.links.add(d);
        m.links.add(OPPOSITE[d]);
      }
    }
  }
  return { nodes, start };
}

/**
 * Carves the graph into a cell grid: each node a `w` x `w` square, each link a straight tunnel `w`
 * wide between two squares, a junction node (3+ links) a chamber of `chambers.size` with `chambers.chance`
 * (clamped so 3 rows of wall always stand between it and the next tunnel), a `channel` strip down the
 * middle of a 3-wide tunnel, and dead-end stubs (`alcoves`) off the side of a tunnel, each with the
 * clearance a wall face needs. Zones: `tunnel`, `junction` (3+ links, chambers), `alcove` (dead ends,
 * stubs), `channel`. `landings` nodes (the start's first) get at least a one-cell-larger chamber, so a
 * floor link has a cell it can take without cutting a tunnel. Cropped to the floor plus a `margin` of
 * wall. Returns `{ width, height, floor, zone, corridorWidth, start }`.
 */
function carveNetwork(cfg, roll, { nodes, start }, landings = 0) {
  const w = Math.max(1, Math.min(3, rollRange(cfg.corridorWidth ?? 2, roll)));
  const S = Math.max(cfg.spacing ?? 8, w + 4);
  const maxExt = Math.max(0, Math.floor((S - w - 3) / 2));
  const deepest = cfg.alcoves ? cfg.alcoves.depth?.max ?? cfg.alcoves.depth ?? 2 : 0;
  const mask = cfg.arena?.mask;
  const arenaMax = mask ? Math.max(mask.length, ...mask.map((r) => r.length))
    : cfg.arena ? Math.max(cfg.arena.size.w.max ?? cfg.arena.size.w, cfg.arena.size.h.max ?? cfg.arena.size.h) : 0;
  // `jitter`: each node's square shifted up to that many cells off its lattice slot (kept 3 rows of wall clear of
  // the next tunnel), so links between them run as 45-degree hallways (`route`) rather than one straight grid.
  const jit = Math.max(0, Math.min(cfg.jitter ?? 0, Math.floor((S - w - 3) / 2)));
  const pad = Math.max(4 + maxExt + deepest + jit, 4 + Math.ceil(arenaMax / 2));
  const W0 = 2 * pad + (cfg.grid.cols - 1) * S + w;
  const H0 = 2 * pad + (cfg.grid.rows - 1) * S + w;
  const floor = new Uint8Array(W0 * H0);
  const zone = new Array(W0 * H0).fill(null);
  const rect = (x, y, rw, rh, z) => {
    for (let yy = y; yy < y + rh; yy++) {
      for (let xx = x; xx < x + rw; xx++) {
        const i = yy * W0 + xx;
        floor[i] = 1;
        zone[i] = z;
      }
    }
  };
  const shift = new Map();
  for (const n of jit ? nodes.values() : []) shift.set(n, { x: Math.floor(roll() * (2 * jit + 1)) - jit, y: Math.floor(roll() * (2 * jit + 1)) - jit });
  const origin = (n) => ({ x: pad + n.i * S + (shift.get(n)?.x ?? 0), y: pad + n.j * S + (shift.get(n)?.y ?? 0) });
  let arenaRect = null;
  const segments = [];
  const routes = [];
  const linkTo = (n, m) => {
    const a = origin(n);
    const b = origin(m);
    if (a.y === b.y) segments.push({ x: Math.min(a.x, b.x) + w, y: a.y, w: Math.abs(b.x - a.x) - w, h: w, axis: 'h', a: n, b: m });
    else if (a.x === b.x) segments.push({ x: a.x, y: Math.min(a.y, b.y) + w, w, h: Math.abs(b.y - a.y) - w, axis: 'v', a: n, b: m });
    else routes.push({ a, b, ends: [n, m] });
  };
  for (const n of nodes.values()) {
    if (n.links.has('e')) linkTo(n, nodes.get(n.j * cfg.grid.cols + n.i + 1));
    if (n.links.has('s')) linkTo(n, nodes.get((n.j + 1) * cfg.grid.cols + n.i));
  }
  // `diagonals`: the chance any two diagonal neighbours both placed are linked
  // corner to corner as well (never both diagonals of one square, so they never cross), a 45-degree hallway.
  for (const n of cfg.diagonals ? nodes.values() : []) {
    for (const di of [-1, 1]) {
      const m = nodes.get((n.j + 1) * cfg.grid.cols + n.i + di);
      if (!m || n.i + di < 0 || n.i + di >= cfg.grid.cols || roll() >= cfg.diagonals || (cfg.startLinks && (n === start || m === start))) continue;
      const square = Math.min(n.i, n.i + di);
      if (routes.some((r) => r.square === `${square},${n.j}`)) continue;
      routes.push({ a: origin(n), b: origin(m), square: `${square},${n.j}` });
    }
  }
  const channel = cfg.channel && w === 3;
  // A route between two squares off one row or column: straight, then 45 degrees across, then straight again
  // (octilinear, the straight runs split either side), swept by a `w` x `w` brush. Never a channel or an alcove.
  // Cells of the start node's own links, which an arena's `seal` leaves open.
  const startCells = new Set();
  const mark = (x, y, on) => { if (on) for (let yy = y; yy < y + w; yy++) for (let xx = x; xx < x + w; xx++) startCells.add(yy * W0 + xx); };
  for (const { a, b, ends = [] } of routes) {
    const fromStart = ends.includes(start);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const sx = Math.sign(dx);
    const sy = Math.sign(dy);
    const diag = Math.min(Math.abs(dx), Math.abs(dy));
    const run = Math.abs(dx) > Math.abs(dy) ? [sx, 0] : [0, sy];
    const straight = Math.max(Math.abs(dx), Math.abs(dy)) - diag;
    const first = Math.floor(straight / 2);
    let { x, y } = a;
    rect(x, y, w, w, 'tunnel');
    mark(x, y, fromStart);
    for (let k = 0; k < straight + diag; k++) {
      const [mx, my] = k < first || k >= first + diag ? run : [sx, sy];
      // A 1-wide brush steps across a diagonal in two moves, so the hallway stays walkable edge to edge.
      if (w === 1 && mx && my) { rect(x + mx, y, 1, 1, 'tunnel'); mark(x + mx, y, fromStart); }
      x += mx; y += my;
      rect(x, y, w, w, 'tunnel');
      mark(x, y, fromStart);
    }
  }
  for (const s of segments) {
    if (s.a === start || s.b === start) for (let yy = s.y; yy < s.y + s.h; yy++) for (let xx = s.x; xx < s.x + s.w; xx++) startCells.add(yy * W0 + xx);
  }
  for (const s of segments) {
    rect(s.x, s.y, s.w, s.h, 'tunnel');
    if (channel && roll() < (cfg.channel.chance ?? 1)) {
      if (s.axis === 'h') rect(s.x, s.y + 1, s.w, 1, 'channel');
      else rect(s.x + 1, s.y, 1, s.h, 'channel');
    }
  }
  const chambers = cfg.chambers ?? {};
  const landing = new Set([start, ...shuffle([...nodes.values()].filter((n) => n !== start), roll)].slice(0, landings));
  // `entrance.chamber` ({ size, zone }): the start node is a chamber of its own zone (the bunker wing's guard post).
  const entry = cfg.entrance?.chamber;
  for (const n of nodes.values()) {
    const o = origin(n);
    const z = n === start && entry ? entry.zone ?? 'entry' : n.links.size >= 3 ? 'junction' : n.links.size === 1 ? 'alcove' : 'tunnel';
    const size = n === start && entry ? rollRange(entry.size, roll)
      : z === 'junction' && chambers.size && roll() < (chambers.chance ?? 1) ? rollRange(chambers.size, roll) : 0;
    if (size || landing.has(n)) {
      const e = Math.min(Math.max(0, maxExt - jit), Math.max(landing.has(n) ? 1 : 0, Math.floor((size - w) / 2)));
      const zz = size && z !== (entry?.zone ?? 'entry') ? 'junction' : z;
      // `chambers.chamfer`: a chamber's corners cut off at 45 degrees, that many cells along each side.
      const cut = size ? Math.min(chambers.chamfer ?? 0, e) : 0;
      const side = w + 2 * e;
      for (let yy = 0; yy < side; yy++) {
        for (let xx = 0; xx < side; xx++) {
          if (Math.min(xx, side - 1 - xx) + Math.min(yy, side - 1 - yy) < cut) continue;
          rect(o.x - e + xx, o.y - e + yy, 1, 1, zz);
        }
      }
    } else rect(o.x, o.y, w, w, z);
    // `bevel`: a two-link turn's inner corner filled in at 45 degrees, `bevel` cells along each tunnel's side.
    const turn = [...n.links];
    if (cfg.bevel && turn.length === 2 && DIRS[turn[0]][0] !== -DIRS[turn[1]][0] && DIRS[turn[0]][1] !== -DIRS[turn[1]][1]) {
      const hx = turn.includes('e') ? 1 : -1;
      const vy = turn.includes('s') ? 1 : -1;
      for (let p = 0; p < cfg.bevel; p++) {
        for (let q = 0; p + q < cfg.bevel; q++) {
          const cx = hx > 0 ? o.x + w + p : o.x - 1 - p;
          const cy = vy > 0 ? o.y + w + q : o.y - 1 - q;
          if (!floor[cy * W0 + cx]) rect(cx, cy, 1, 1, 'tunnel');
        }
      }
    }
  }
  // `arena` ({ size: { w, h }, node?: 'far' | 'start', bands: [{ zone, depth }], core, round? }): one node — the
  // farthest from the start by default — blown out into one big room in nested rectangular bands, outermost first,
  // the rest its `core` zone (the boss lair's sludge pool under its brink, arena floor and lab ring); `round`
  // gives the core's corners to the band round it. Carved over whatever it swallows; tunnels still run into it.
  const arena = cfg.arena;
  let arenaNode = null;
  const maskCells = new Set();
  if (arena) {
    const dist = new Map([[start, 0]]);
    for (const queue = [start]; queue.length;) {
      const n = queue.shift();
      for (const d of n.links) {
        const m = nodes.get((n.j + DIRS[d][1]) * cfg.grid.cols + n.i + DIRS[d][0]);
        if (m && !dist.has(m)) { dist.set(m, dist.get(n) + 1); queue.push(m); }
      }
    }
    arenaNode = arena.node === 'start' ? start : [...dist.keys()].reduce((a, b) => (dist.get(b) > dist.get(a) ? b : a));
    const o = origin(arenaNode);
    // `mask` (rows of characters, `legend` naming each one's zone, anything else rock): an authored floor plan instead
    // of the banded rectangle (the haunted church's T-shaped nave), its `anchor` cell [x, y] (default its middle) on the node.
    if (mask) {
      const mw = Math.max(...mask.map((r) => r.length));
      const [axm, aym] = arena.anchor ?? [Math.floor(mw / 2), Math.floor(mask.length / 2)];
      const mx = o.x + Math.floor(w / 2) - axm;
      const my = o.y + Math.floor(w / 2) - aym;
      mask.forEach((row, yy) => [...row].forEach((ch, xx) => {
        if (!arena.legend[ch]) return;
        rect(mx + xx, my + yy, 1, 1, arena.legend[ch]);
        maskCells.add((my + yy) * W0 + mx + xx);
      }));
      arenaRect = { x: mx, y: my, w: mw, h: mask.length };
    }
  }
  if (arena && !mask) {
    const node = arenaNode;
    const aw = rollRange(arena.size.w, roll);
    const ah = rollRange(arena.size.h, roll);
    const o = origin(node);
    const ax = o.x + Math.floor(w / 2) - Math.floor(aw / 2);
    const ay = o.y + Math.floor(w / 2) - Math.floor(ah / 2);
    const bands = arena.bands ?? [];
    const ring = bands.reduce((s, b) => s + b.depth, 0);
    for (let y = ay; y < ay + ah; y++) {
      for (let x = ax; x < ax + aw; x++) {
        const d = Math.min(x - ax, ax + aw - 1 - x, y - ay, ay + ah - 1 - y);
        // `chamfer`: the arena's corners cut off at 45 degrees, that many cells along each side.
        if (Math.min(x - ax, ax + aw - 1 - x) + Math.min(y - ay, ay + ah - 1 - y) < (arena.chamfer ?? 0)) continue;
        let z = arena.core ?? 'arena';
        for (let k = 0, s = 0; k < bands.length; k++) {
          s += bands[k].depth;
          if (d < s) { z = bands[k].zone; break; }
        }
        const cornerX = x === ax + ring || x === ax + aw - 1 - ring;
        const cornerY = y === ay + ring || y === ay + ah - 1 - ring;
        if (arena.round && bands.length && d >= ring && cornerX && cornerY) z = bands[bands.length - 1].zone;
        rect(x, y, 1, 1, z);
      }
    }
    arenaRect = { x: ax, y: ay, w: aw, h: ah };
  }
  // Stubs: perpendicular dead ends off a tunnel's side, every cell round them (3 rows above and below,
  // 2 columns either side) still rock, so their walls draw like any other.
  const alcoves = cfg.alcoves;
  for (const s of alcoves ? segments : []) {
    if (roll() >= (alcoves.chance ?? 0)) continue;
    const depth = rollRange(alcoves.depth ?? 2, roll);
    const sw = Math.min(alcoves.width ?? 2, w);
    const sides = s.axis === 'h' ? ['n', 's'] : ['w', 'e'];
    const side = sides[Math.floor(roll() * 2)];
    const along = s.axis === 'h' ? s.w : s.h;
    const spots = [];
    for (let k = 0; k + sw <= along; k++) spots.push(k);
    for (const k of shuffle(spots, roll)) {
      const r = s.axis === 'h'
        ? { x: s.x + k, y: side === 'n' ? s.y - depth : s.y + s.h, w: sw, h: depth }
        : { x: side === 'w' ? s.x - depth : s.x + s.w, y: s.y + k, w: depth, h: sw };
      let ok = true;
      for (let y = r.y - 3; y < r.y + r.h + 3 && ok; y++) {
        for (let x = r.x - 2; x < r.x + r.w + 2 && ok; x++) {
          const inSeg = x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
          ok = x >= 0 && y >= 0 && x < W0 && y < H0 && (inSeg || !floor[y * W0 + x]);
        }
      }
      if (!ok) continue;
      rect(r.x, r.y, r.w, r.h, 'alcove');
      break;
    }
  }
  fillThinWalls(floor, zone, W0, H0);
  // `arena.seal`: rock that many cells deep all round a `mask`, but for the start node's own links through it, so
  // no tunnel or chamber merges into the authored plan; then any floor that cut off from the start goes back to rock.
  if (maskCells.size && arena.seal) {
    for (const i of maskCells) {
      const x = i % W0;
      const y = Math.floor(i / W0);
      for (let dy = -arena.seal; dy <= arena.seal; dy++) {
        for (let dx = -arena.seal; dx <= arena.seal; dx++) {
          const j = (y + dy) * W0 + x + dx;
          if (!maskCells.has(j) && !startCells.has(j)) { floor[j] = 0; zone[j] = null; }
        }
      }
    }
    const so = origin(start);
    const reached = new Set([so.y * W0 + so.x]);
    for (const queue = [so.y * W0 + so.x]; queue.length;) {
      const i = queue.pop();
      for (const j of [i - 1, i + 1, i - W0, i + W0]) if (floor[j] && !reached.has(j)) { reached.add(j); queue.push(j); }
    }
    for (let i = 0; i < W0 * H0; i++) if (floor[i] && !reached.has(i)) { floor[i] = 0; zone[i] = null; }
  }

  // Crop to the floor's bounds: 3 rows of wall above (cap, face start, face end), 2 elsewhere.
  let x0 = W0;
  let y0 = H0;
  let x1 = 0;
  let y1 = 0;
  for (let i = 0; i < W0 * H0; i++) {
    if (!floor[i]) continue;
    const x = i % W0;
    const y = Math.floor(i / W0);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const margin = cfg.margin ?? 2;
  const cx = x0 - margin;
  const cy = y0 - Math.max(3, margin);
  const width = x1 - cx + 1 + margin;
  const height = y1 - cy + 1 + margin;
  const cropped = new Uint8Array(width * height);
  const zones = new Array(width * height).fill(null);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y + cy) * W0 + x + cx;
      cropped[y * width + x] = floor[i];
      zones[y * width + x] = zone[i];
    }
  }
  const so = origin(start);
  const squares = [...nodes.values()].map((n) => ({ node: n, x: origin(n).x - cx, y: origin(n).y - cy }));
  return {
    width, height, floor: cropped, zone: zones, corridorWidth: w, start: { x: so.x - cx + Math.floor(w / 2), y: so.y - cy },
    startNode: start, segments: segments.map((s) => ({ ...s, x: s.x - cx, y: s.y - cy })), squares,
    arena: arenaRect && { ...arenaRect, x: arenaRect.x - cx, y: arenaRect.y - cy },
  };
}

/**
 * Turns every run of rock between two floors too thin to draw — under 3 rows (a cap, then the two
 * face rows) — into floor, its zone the floor's above it. Repeats until nothing changes.
 */
function fillThinWalls(floor, zone, width, height) {
  for (let changed = true; changed;) {
    changed = false;
    for (let x = 0; x < width; x++) {
      for (let y = 1; y < height - 1; y++) {
        if (floor[y * width + x] || !floor[(y - 1) * width + x]) continue;
        let len = 0;
        while (y + len < height && !floor[(y + len) * width + x]) len++;
        if (y + len < height && len < 3) {
          for (let k = 0; k < len; k++) {
            floor[(y + k) * width + x] = 1;
            zone[(y + k) * width + x] = zone[(y - 1) * width + x];
          }
          changed = true;
        }
        y += len;
      }
    }
  }
}

/**
 * Each cell's role in the wall, read off the floor alone: rock right above floor is the face's END row,
 * the rock above that its START row (the reference room's two-cell face), rock within `rockDepth` of
 * floor or face is a mass cap, and anything further out is unlit VOID.
 */
function classify(floor, width, height, rockDepth) {
  const cls = new Uint8Array(width * height).fill(CLS.CAP);
  const f = (x, y) => x >= 0 && y >= 0 && x < width && y < height && floor[y * width + x] === 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (floor[i]) cls[i] = CLS.FLOOR;
      else if (f(x, y + 1)) cls[i] = CLS.END;
      else if (f(x, y + 2)) cls[i] = CLS.START;
    }
  }
  const seen = (x, y) => x >= 0 && y >= 0 && x < width && y < height && cls[y * width + x] !== CLS.CAP && cls[y * width + x] !== CLS.VOID;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (cls[y * width + x] !== CLS.CAP) continue;
      let near = false;
      for (let dy = -rockDepth; dy <= rockDepth && !near; dy++) for (let dx = -rockDepth; dx <= rockDepth && !near; dx++) near = seen(x + dx, y + dy);
      if (!near) cls[y * width + x] = CLS.VOID;
    }
  }
  return cls;
}

/**
 * The template piece for every wall cell (`INDOOR_MASS` caps, `INDOOR_FACES` face ends, `INDOOR_PIERS`
 * where rock is one cell wide, `void_fill` beyond). An edge is closed (outlined) toward floor or a slot;
 * a cap's also toward a face beside it. `slots` (door and wall-link cells cut through a face) stay empty.
 */
function paintWalls(structureLayer, cls, slots, width, height, voidGid) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < width && y < height ? cls[y * width + x] : CLS.VOID);
  const open = (x, y) => at(x, y) === CLS.FLOOR || slots.has(y * width + x);
  const face = (x, y) => at(x, y) === CLS.START || at(x, y) === CLS.END;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (cls[i] === CLS.FLOOR || slots.has(i)) continue;
      const w = open(x - 1, y);
      const e = open(x + 1, y);
      let gid;
      if (cls[i] === CLS.VOID) gid = voidGid;
      else if (cls[i] === CLS.END) gid = w && e ? INDOOR_PIERS.FACE_END : w ? INDOOR_FACES.END_W : e ? INDOOR_FACES.END_E : INDOOR_FACES.END;
      else if (cls[i] === CLS.START) gid = w && e ? INDOOR_PIERS.FACE_START : w ? INDOOR_MASS.FACE_START_W : e ? INDOOR_MASS.FACE_START_E : INDOOR_MASS.FACE_START;
      else {
        const n = at(x, y - 1) === CLS.FLOOR;
        const cw = w || face(x - 1, y);
        const ce = e || face(x + 1, y);
        gid = cw && ce ? (n ? INDOOR_PIERS.NORTH_CAP : INDOOR_PIERS.RUN)
          : n ? (cw ? INDOOR_MASS.CAP_NW : ce ? INDOOR_MASS.CAP_NE : INDOOR_MASS.CAP_N)
            : cw ? INDOOR_MASS.W : ce ? INDOOR_MASS.E : INDOOR_MASS.INTERIOR;
      }
      structureLayer[i] = gid;
    }
  }
}

/**
 * Door cells a wall slot can be cut at: a face START cell over an END cell over non-liquid floor, with
 * the same two-cell face either side (so the slot's jambs close on a straight wall). `{ x, y, zone }`,
 * y the door's row; the arrival is the END cell below it.
 */
function slotCandidates(cls, zone, width, height) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < width && y < height ? cls[y * width + x] : CLS.VOID);
  const out = [];
  for (let y = 1; y < height - 2; y++) {
    for (let x = 1; x < width - 1; x++) {
      if ([x - 1, x, x + 1].some((xx) => at(xx, y) !== CLS.START || at(xx, y + 1) !== CLS.END)) continue;
      const z = zone[(y + 2) * width + x];
      if (at(x, y + 2) !== CLS.FLOOR || z === 'channel') continue;
      out.push({ x, y, zone: z });
    }
  }
  return out;
}

/**
 * The gap cell for an entrance through the SOUTH wall (`entrance.side: 'south'`): the cap row right under the
 * bottom of `zoneName`'s floor, with floor on both sides above it and rock clear of floor for two rows below, so
 * the `wall_south_opening_jamb_*` pair can close it. `{ x, y }` (y the gap's row), the one nearest the zone's
 * horizontal middle, or null.
 */
function southSlot(cls, zone, width, height, zoneName) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < width && y < height ? cls[y * width + x] : CLS.VOID);
  const xs = [];
  for (let i = 0; i < width * height; i++) if (zone[i] === zoneName && cls[i] === CLS.FLOOR) xs.push(i % width);
  if (!xs.length) return null;
  const mid = xs.reduce((a, b) => a + b, 0) / xs.length;
  let best = null;
  for (let y = 0; y < height - 3; y++) {
    for (let x = 2; x < width - 2; x++) {
      if ([x - 1, x, x + 1].some((xx) => at(xx, y - 1) !== CLS.FLOOR || zone[(y - 1) * width + xx] !== zoneName)) continue;
      if ([x - 2, x - 1, x, x + 1, x + 2].some((xx) => at(xx, y) === CLS.FLOOR || at(xx, y + 1) === CLS.FLOOR || at(xx, y + 2) === CLS.FLOOR)) continue;
      if (!best || Math.abs(x - mid) < Math.abs(best.x - mid) || (Math.abs(x - mid) === Math.abs(best.x - mid) && y > best.y)) best = { x, y };
    }
  }
  return best;
}

/**
 * Builds one COMPLEX-network interior (`spec.network`, a `CONFIG.networks` key) — the counterpart of
 * `generateInteriorRoom` for maps that are not a box: tunnels, junctions, chambers and alcoves carved
 * out of rock and walled with the shared interior pieces, so any wall material draws it. The way back
 * (`spec.exit.exitType`, else the network's `exitType`) is a slot in a tunnel's north wall nearest the
 * start node, or a floor link, and a shared level's `spec.surfaceExits` (`joinSharedLevels`) the same, spread far apart; `rooms` hang off the tunnels behind doors in their north walls (each a
 * nested room, rolled like a level); `exits` are `levels`. Floors, furniture, containers and wall decor
 * go through the shared zone passes. Returns `{ map, childSpecs }`.
 */
export function generateNetworkRoom(spec, budget) {
  const cfg = networkConfig(spec.network);
  const levelsCfg = CONFIG.interiors.levels;
  const roll = createRng(rngSeed ^ hashString(spec.id) ^ CONFIG.networks.seedSalt);
  const exitType = spec.exit?.exitType ?? cfg.exitType ?? CONFIG.interiors.doorType;
  const exitOnFloor = levelsCfg.floorTypes[exitType] !== undefined;

  // The exits rolled first: each floor one (and a floor way back) needs a landing chamber.
  const rolledExits = [...(cfg.exits ?? []), ...(cfg.levels ?? [])].filter((def) => roll() < (def.chance ?? 1));
  const landings = (exitOnFloor ? 1 : 0) + rolledExits.filter((def) => levelsCfg.links[def.link]?.at === 'floor').length;
  // A layout whose ways out need wall slots is re-rolled until it has enough.
  const joinType = cfg.joins?.type ?? exitType;
  // `entrance.side: 'south'`: the way back is a passage out through the bottom of the entrance zone, not a north-wall slot.
  const southEntrance = cfg.entrance?.side === 'south' && !exitOnFloor;
  const wallSlots = [...(southEntrance ? [] : [exitType]), ...(spec.surfaceExits ?? []).map((o) => o.exitType ?? exitType), ...Array(cfg.joins?.count ?? 0).fill(joinType)]
    .filter((t) => levelsCfg.floorTypes[t] === undefined).length;
  let net;
  let cls;
  let candidates;
  let south = null;
  for (let attempt = 0; ; attempt++) {
    net = carveNetwork(cfg, roll, growGraph(cfg, roll), landings);
    cls = classify(net.floor, net.width, net.height, cfg.rockDepth ?? 1);
    candidates = slotCandidates(cls, net.zone, net.width, net.height);
    south = southEntrance ? southSlot(cls, net.zone, net.width, net.height, cfg.entrance.zone) : null;
    if (candidates.length >= wallSlots && (!southEntrance || south)) break;
    if (attempt >= 20) throw new Error(`${spec.id}: network "${spec.network}" never rolled a north wall for its ${exitType}`);
  }
  const { width, height, zone } = net;
  const interactables = [];
  const idCounter = [1];
  const childSpecs = [];
  const slots = new Set();
  const passages = [];
  const taken = [];
  const signs = [];
  const cut = (c) => {
    slots.add(c.y * width + c.x);
    slots.add((c.y + 1) * width + c.x);
    zone[c.y * width + c.x] = zone[(c.y + 1) * width + c.x] = c.zone;
    passages.push(c.y * width + c.x, (c.y + 1) * width + c.x, (c.y + 2) * width + c.x);
    taken.push(c);
  };
  const freeSlot = (c) => taken.every((t) => Math.max(Math.abs(t.x - c.x), Math.abs(t.y - c.y)) >= 3);
  // A link in a north-wall slot `c`: on its upper cell, or for a two-cell-tall one (`levels.tallWallTypes`: the mine
  // ladder) on its lower cell, the art drawn up over both; either way the player lands on the floor below the slot.
  const tall = new Set(levelsCfg.tallWallTypes ?? []);
  const wallLink = (type, c, destination, style) => {
    if (!tall.has(type)) return levelLink(spec, idCounter, type, c.x, c.y, destination, style);
    return { ...levelLink(spec, idCounter, type, c.x, c.y + 1, destination, style), arrival: { x: c.x, y: c.y + 2 } };
  };
  const pickSlot = (zones, nearest = null) => {
    const pool = candidates.filter(freeSlot);
    for (const z of [...[zones ?? []].flat(), null]) {
      const cs = z ? pool.filter((c) => c.zone === z) : pool;
      if (!cs.length) continue;
      if (!nearest) return cs[Math.floor(roll() * cs.length)];
      const d = (c) => Math.abs(c.x - nearest.x) + Math.abs(c.y - nearest.y);
      return cs.reduce((a, b) => (d(b) < d(a) ? b : a));
    }
    return null;
  };

  if (southEntrance) {
    // A doorway threshold in the gap, arrival one tile in, facing north into the room.
    const g = south.y * width + south.x;
    slots.add(g);
    zone[g] = cfg.entrance.zone;
    passages.push(g, g - width);
    taken.push({ x: south.x, y: south.y - 2 });
    interactables.push({
      id: `${spec.id}_${String(idCounter[0]++).padStart(3, '0')}`,
      type: CONFIG.interiors.doorwayType,
      x: south.x,
      y: south.y,
      destination: spec.parentId,
      arrival: { x: south.x, y: south.y - 1 },
      arrivalFacing: Facing.UP,
      sprites: { intact: 'doorway-clear', damaged: 'doorway-clear' },
    });
  } else if (!exitOnFloor) {
    const c = pickSlot(spec.exit?.exitZone ?? cfg.entrance?.zone, net.start);
    cut(c);
    if (cfg.entrance?.sign) signs.push({ c, decor: cfg.entrance.sign });
    interactables.push(wallLink(exitType, c, spec.parentId, spec.exit?.exitStyle));
  }
  // A shared level's other ways up (`spec.surfaceExits`, `joinSharedLevels`), each to its own chunk: a wall
  // type in the north-wall slot farthest from every slot cut so far (so they spread along the network), a
  // floor type on a free floor cell once the floors are down.
  const floorExits = [];
  const farSlot = () => {
    const pool = candidates.filter(freeSlot);
    const zoned = pool.filter((c) => c.zone === (cfg.entrance?.zone ?? c.zone));
    const far = (c) => Math.min(...taken.map((t) => Math.abs(t.x - c.x) + Math.abs(t.y - c.y)), Infinity);
    return (zoned.length ? zoned : pool).reduce((a, b) => (a && far(a) >= far(b) ? a : b), null);
  };
  for (const out of spec.surfaceExits ?? []) {
    const type = out.exitType ?? exitType;
    if (levelsCfg.floorTypes[type] !== undefined) { floorExits.push({ ...out, type }); continue; }
    const c = farSlot();
    if (!c) throw new Error(`${spec.id}: network "${spec.network}" has no north-wall slot left for its ${type} up to ${out.destination}`);
    cut(c);
    interactables.push(wallLink(type, c, out.destination));
  }
  // `joins` ({ count, type }): spare wall slots, spread like the ways up, that a deeper level's link into this
  // shared network claims (`joinSharedNetwork`); one left unclaimed is one more way back to the parent.
  const joinSlots = [];
  for (let k = 0; k < (cfg.joins?.count ?? 0); k++) {
    const c = farSlot();
    if (!c) break;
    cut(c);
    const it = wallLink(joinType, c, spec.parentId);
    interactables.push(it);
    joinSlots.push(it);
  }

  // Rooms off the tunnels, then the levels: each a nested room one depth deeper, drawing on the budget.
  const children = [];
  // A `shared` level joins a network built once for all its parents, so it never draws on the budget.
  const canNest = (def) => spec.depth < levelsCfg.maxDepth && (def?.shared || budget.remaining > 0);
  for (const room of cfg.rooms ?? []) {
    if (roll() >= (room.chance ?? 1) || !canNest()) continue;
    const c = pickSlot(room.zone ?? 'tunnel');
    if (!c) { console.warn(`  ${spec.id}: WARNING no tunnel wall for a ${room.kind ?? room.template ?? room.network} room — skipped`); continue; }
    const door = room.door ?? cfg.roomDoor ?? CONFIG.interiors.doorType;
    const destId = childMapId(spec.id, children.length);
    cut(c);
    if (room.sign) signs.push({ c, decor: room.sign });
    interactables.push(wallLink(door, c, destId));
    budget.remaining--;
    children.push({ def: { name: 'Room', ...room }, link: { type: door, at: 'wall', back: room.exitType ?? door, name: 'Room' }, destId });
  }
  const floorLevels = [];
  for (const def of rolledExits) {
    if (!canNest(def)) continue;
    const link = levelsCfg.links[def.link];
    if (!link) throw new Error(`${spec.id}: unknown level link "${def.link}" (CONFIG.interiors.levels.links)`);
    const level = { def, link, destId: childMapId(spec.id, children.length) };
    if (link.at === 'wall') {
      const c = pickSlot(def.zone);
      if (!c) { console.warn(`  ${spec.id}: WARNING no tunnel wall for the ${def.link} — level skipped`); continue; }
      cut(c);
      if (def.sign) signs.push({ c, decor: def.sign });
      interactables.push(wallLink(link.type, c, level.destId, def.style ?? link.style));
    } else floorLevels.push(level);
    if (!def.shared) budget.remaining--;
    children.push(level);
  }

  const structureLayer = createLayer(width, height, 0);
  const baseLayer = createLayer(width, height, 0);
  const voidGid = indoorSheet(null).gidByName.get('void_fill');
  paintWalls(structureLayer, cls, slots, width, height, voidGid);
  for (let i = 0; i < width * height; i++) if (cls[i] === CLS.FLOOR || slots.has(i)) baseLayer[i] = INDOOR_FLOOR.PLAIN;
  if (southEntrance) {
    // The jamb pair closes the gap's cap row; the rock below it and beside the gap goes to void, so the passage runs off the map.
    structureLayer[south.y * width + south.x - 1] = INDOOR_OPENINGS.SOUTH_JAMB_W;
    structureLayer[south.y * width + south.x + 1] = INDOOR_OPENINGS.SOUTH_JAMB_E;
    for (let y = south.y + 1; y < height; y++) for (let x = south.x - 1; x <= south.x + 1; x++) structureLayer[y * width + x] = voidGid;
  }

  const objectLayer = createLayer(width, height, 0);
  const overlayLayer = createLayer(width, height, 0);
  const decorLayer = createLayer(width, height, 0);
  const zoneOf = (i) => zone[i] ?? null;
  const zones = {};
  for (let i = 0; i < width * height; i++) {
    const z = zone[i];
    if (!z || !baseLayer[i]) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    const r = zones[z] ??= { x, y, x1: x, y1: y };
    r.x = Math.min(r.x, x); r.y = Math.min(r.y, y); r.x1 = Math.max(r.x1, x); r.y1 = Math.max(r.y1, y);
  }
  for (const r of Object.values(zones)) { r.w = r.x1 - r.x + 1; r.h = r.y1 - r.y + 1; delete r.x1; delete r.y1; }
  const skin = cfg.skins ? weightedKey(cfg.skins, Object.keys(cfg.skins), roll()) : 'default';
  // The tentacle-infection level (0-3, `cfg.infection`, lib/infection.mjs), from its own stream.
  const infection = rollInfection(spec.id, cfg.infection, skin);
  const sheets = [];
  const addSheets = (names) => { for (const n of names) if (!sheets.includes(n)) sheets.push(n); };
  if (cfg.wayfinding) addSheets(paintWayfinding(cfg.wayfinding, net, skin, width, overlayLayer, passages, roll));
  if (cfg.floorSet) {
    // `floorsFromExit`: the floor set's door-led passes (the carpet `runner`) start at the way back's arrival.
    const start = cfg.floorsFromExit ? interactables.find((it) => it.destination === spec.parentId)?.arrival : undefined;
    addSheets(paintZoneFloors({
      setName: cfg.floorSet, skin, mapId: spec.id, width, height, baseLayer, overlayLayer, decorLayer, structureLayer, passages, zoneOf, zones, start,
    }));
  }

  // Floor links: the way back when it is one, then the floor-type exits.
  const linkCells = new Set();
  const linkCtx = { spec: { ...spec, house: { zoneGrid: zone } }, width, height, baseLayer, structureLayer, objectLayer, overlayLayer, passages, interactables };
  const putFloor = (types, z, destination, style, def = null) =>
    putFloorLink(linkCtx, types, z, roll, def, idCounter, destination, style, linkCells);
  if (exitOnFloor && !putFloor(exitType, spec.exit?.exitZone ?? cfg.entrance?.zone, spec.parentId, spec.exit?.exitStyle)) {
    throw new Error(`${spec.id}: no floor cell for its ${exitType} back to ${spec.parentId}`);
  }
  for (const out of floorExits) {
    if (!putFloor(out.type, cfg.entrance?.zone, out.destination)) throw new Error(`${spec.id}: no floor cell for its ${out.type} up to ${out.destination}`);
  }
  for (const level of floorLevels) {
    const placed = putFloor(levelLinkTypes(level, roll), level.def.zone, level.destId, level.def.style ?? level.link.style, level.def);
    if (!placed) {
      console.warn(`  ${spec.id}: WARNING no floor cell for the ${level.def.link} — level skipped`);
      if (!level.def.shared) budget.remaining++;
      children.splice(children.indexOf(level), 1);
    } else children[children.indexOf(level)] = placedLevelLink(level, placed);
  }
  if (infection) {
    addSheets(paintInfectionFloor({
      level: infection, mapId: spec.id, width, height, baseLayer, overlayLayer, decorLayer, structureLayer, passages, interactables, linkCells,
    }));
  }
  for (const child of children) {
    childSpecs.push(levelSpec(spec, child));
    console.log(`  ${spec.id}: ${child.def.link ?? child.link.type} -> ${child.destId} (${child.def.template ?? child.def.kind ?? child.def.network})`);
  }

  const back = interactables.find((it) => it.destination === spec.parentId);
  const spawn = back.arrival;
  const furnitureSheets = cfg.furnitureSet ? placeZoneFurniture({
    setName: cfg.furnitureSet, skin, mapId: spec.id, width, height, baseLayer, structureLayer, objectLayer, passages,
    zoneOf, zones, start: spawn, closed: linkCells, interactables, decorLayer,
  }) : [];
  addSheets(furnitureSheets);
  if (infection) {
    addSheets(placeInfectionObjects({
      level: infection, mapId: spec.id, width, height, baseLayer, structureLayer, objectLayer, passages,
      start: spawn, closed: linkCells, interactables, sheets: furnitureSheets,
    }));
  }
  const containers = placeRoomContainers({
    mapId: spec.id, width, height, baseLayer, structureLayer, interactables, passages, spawn,
    isWall: (x, y) => structureLayer[y * width + x] !== 0,
    siteScale: cfg.containers, siteTypes: cfg.containerTypes,
    zoneOf, zoneWeights: cfg.containerZones, zoneTypes: cfg.containerZoneTypes,
  });
  assertNetworkConnected({ baseLayer, structureLayer, objectLayer, width, height, interactables, spawn, mapId: spec.id });

  // Wall decor on the face START row (`mass_face_start_<kind>`), as lore pins, plus the config's own pins.
  // An infected level's walls may swap to the infested material (`CONFIG.infection.walls[level].material`, own stream).
  const material = infectedMaterial(typeof cfg.material === 'string' ? cfg.material : weightedKey(cfg.material, Object.keys(cfg.material), roll()), infection, spec.id);
  const own = facePins(cfg, skin, structureLayer, slots, taken, signs, width, material, roll, zoneOf);
  // The walls' SHAPE (lib/wall-shapes.mjs), from its own stream. A level with authored lore (a clue) takes only a shape that carries decor; its trims, strips and signs are scenery and drop.
  const nibble = rollNibble(spec.id);
  const wallShape = nibble ? null : rollWallShape(material, spec.id, { needsDecor: needsShapeDecor(cfg.lore ?? []) });
  // The level's doors, drawn in its walls: placed before the material rolled, so they take it here.
  for (const it of interactables) {
    const sprites = it.sprites ? undefined : doorSprites(it.type, material, 'indoor', wallShape);
    if (sprites) it.sprites = sprites;
  }
  // `skinDecor[skin]` ({ <kind>: multiplier }) retunes `decor.kinds` per skin, as a house kind's does.
  const boost = cfg.skinDecor?.[skin];
  const decor = cfg.decor && boost ? { ...cfg.decor, kinds: Object.fromEntries(Object.entries(cfg.decor.kinds).map(([k, w]) => [k, w * (boost[k] ?? 1)])) } : cfg.decor;
  // The infection's wall decor merged in (`infectDecor`), then biomass up the face START ends clear of a slot (`infectCorners`).
  const corners = infection ? structureLayer.flatMap((g, i) => ((g === INDOOR_MASS.FACE_START_W || g === INDOOR_MASS.FACE_START_E) && !slots.has(i - 1) && !slots.has(i + 1)
    ? [{ decor: 'biomass_corner', x: i % width, y: Math.floor(i / width) }] : [])) : [];
  const lore = [...own, ...(cfg.lore ?? []), ...rollFaceDecor(infectDecor(decor, infection), structureLayer, slots, width, material, roll, new Set(own.map((p) => p.y * width + p.x))),
    ...infectCorners(spec.id, infection, corners)];
  const pieces = nibble ? templatePieceNames(structureLayer) : null;
  const nibbleHash = nibble ? layoutHash(baseLayer, (i) => pieces[i], width, height) : null;
  const skinned = skinInteriorWalls(baseLayer, structureLayer, width, height, material, spec.id, lore, null, [], wallShape);
  // Half-height ledges (lib/indoor-ledges.mjs) in the open chambers, once the material is known: clear of the
  // furniture, containers, links and spawn already down, and only where the floor stays connected.
  const ledgeBlocked = new Set([...passages, ...linkCells, ...interactables.flatMap((it) => [it.y * width + it.x,
    ...(it.arrival ? [it.arrival.y * width + it.arrival.x] : [])])]);
  const ledgeHard = new Set([...linkCells, ...interactables.flatMap((it) => [it.y * width + it.x,
    ...(it.arrival ? [it.arrival.y * width + it.arrival.x] : [])])]);
  addSheets(placeIndoorLedges({
    spec, width, height, baseLayer, overlayLayer, decorLayer, objectLayer, structureLayer, blocked: ledgeBlocked, hard: ledgeHard,
    start: spawn, material,
  }).sheets);
  // The south entrance's floor sinks into the dark toward the map's edge (the material sheet's ext decor tile).
  const southFade = southEntrance && (skinned.mainSheet ?? indoorSheet(material)).gidByName.get('floor_plain_b_opening_south_fade');
  if (southFade) {
    // Nothing is laid over the gap (the floor passes' carpet runner starts at the arrival and would run on through it).
    const g = south.y * width + south.x;
    baseLayer[g] = southFade;
    overlayLayer[g] = decorLayer[g] = objectLayer[g] = 0;
  }
  console.log(`  ${spec.id}: network "${spec.network}" ${width}x${height}, ${net.corridorWidth}-wide tunnels, `
    + `${children.length} nested, ${containers[ContainerSite.INTERIOR_WALL]} containers, ${skinned.decor} decor (${skin}${infection ? `, infection ${infection}` : ''})`);

  const wallDecor = splitWallDecals(structureLayer);
  const wallSpill = skinned.shape ? placeWallSpill({ material, shape: skinned.shape, width, height, baseLayer, structureLayer, objectLayer, tile: (i) => skinned.shapedCells.get(i) }) : [];
  const nibbled = nibble ? applyNibble(nibble, { mapId: spec.id, hash: nibbleHash, material, width, height, baseLayer, structureLayer, objectLayer, wallDecor, interactables, spawn }) : null;
  const map = {
    id: spec.id,
    globalPosistion: { x: spec.globalX, y: spec.globalY },
    name: spec.name,
    width,
    height,
    tileSize: 16,
    difficulty: spec.difficulty,
    ...(spec.spawn ? { spawn: spec.spawn } : {}),
    indoor: true,
    ...(cfg._void ? { _void: true } : {}),
    spawnX: spawn.x,
    spawnY: spawn.y,
    tilesets: withExtSheets([...skinned.sheets, ...sheets]).concat(wallDecor ? [WALL_DECALS_SHEET] : []).concat(nibbled?.sheet ? [nibbled.sheet] : []),
    layers: [
      { name: LayerName.GROUND_BASE, data: baseLayer },
      { name: LayerName.GROUND_OVERLAY, data: overlayLayer },
      { name: LayerName.GROUND_DECOR, data: decorLayer },
      ...wallSpill,
      ...(nibbled?.spill ?? []),
      { name: LayerName.OBJECTS, data: objectLayer },
      { name: LayerName.STRUCTURES, data: structureLayer },
      ...(wallDecor ? [{ name: LayerName.WALL_DECOR, data: wallDecor }] : []),
    ],
    interactables,
    // `ambience`: the network's own bed and one-shots (the haunted church's), else every interior's.
    ...(cfg.ambience ?? CONFIG.interiorAmbience),
  };
  return { map, childSpecs, joinSlots };
}

/**
 * A level link into a shared network already built (`spec.shared`, a `levels` def's `shared`, e.g. the bunker
 * levels' wall vents into the one vent crawl): the parent's link is repointed at `owner.map` and one of its spare
 * `joins` slots (`owner.joinSlots`) made the way back, so several levels open on to one network. `maps` the maps
 * built so far. Returns false when the owner has no slot left (the level is then built on its own).
 */
export function joinSharedNetwork(spec, owner, maps) {
  const parent = maps.find((m) => m.id === spec.parentId);
  const link = parent?.interactables.find((it) => it.destination === spec.id);
  if (!link || !owner.joinSlots.length) return false;
  const slot = owner.joinSlots.shift();
  link.destination = owner.map.id;
  slot.destination = parent.id;
  console.log(`  ${parent.id}: ${link.type} joins shared network "${spec.shared}" (${owner.map.id})`);
  return true;
}

/** `decor` ({ chance, kinds }) rolled over the plain face START cells clear of a slot, as `{ decor, x, y }` lore pins the material draws. */
function rollFaceDecor(decor, structureLayer, slots, width, material, roll, taken = new Set()) {
  if (!decor) return [];
  const sheet = indoorSheet(material);
  const names = { [INDOOR_MASS.FACE_START]: 'mass_face_start', [INDOOR_MASS.FACE_START_W]: 'mass_face_start_west', [INDOOR_MASS.FACE_START_E]: 'mass_face_start_east' };
  const pins = [];
  for (let i = 0; i < structureLayer.length; i++) {
    const piece = names[structureLayer[i]];
    if (!piece || slots.has(i - 1) || slots.has(i + 1) || taken.has(i) || roll() >= decor.chance) continue;
    const kinds = Object.keys(decor.kinds).filter((k) => sheet.gidByName.has(`${piece}_${k}`));
    const kind = weightedKey(decor.kinds, kinds, roll());
    if (kind) pins.push({ decor: kind, x: i % width, y: Math.floor(i / width) });
  }
  return pins;
}

/**
 * The network's own face START pins, ahead of `decor`: `doorTrim` (a decor) on both jambs of every slot cut (the
 * bunker wing's bulkhead frames; the face row under it via `interiorMaterials.decor.continueDownMass`); a room's or
 * wall exit's `sign` two cells beside its slot (east first); `strips` ({ chance, kinds: per skin, minRun }) one kind
 * along each whole run of plain face START cells it rolls (the corridor's emergency-lighting strip), stopped at jambs.
 * `strips.runs[kind]` ({ west, east, single, inner?: { chance, kinds: per skin } }) gives a kind its end pieces and
 * middle variants, as a house's `decor.runs` (the sludge galleries' pipe: elbows down at the ends, valves, leaks).
 * `strips` may be a list, and `gates` ({ count, kinds: per skin } or a list) pins `count` three-cell runs
 * (`<kind>_west`, `<kind>`, `<kind>_east`: the boss lair's shutter doors) ahead of the strips; either's `zone`
 * (a zone or a list) keeps it to faces over that zone (the zone of the face cell, else of the floor under it).
 */
function facePins(cfg, skin, structureLayer, slots, taken, signs, width, material, roll, zoneOf = () => null) {
  const sheet = indoorSheet(material);
  const names = { [INDOOR_MASS.FACE_START]: 'mass_face_start', [INDOOR_MASS.FACE_START_W]: 'mass_face_start_west', [INDOOR_MASS.FACE_START_E]: 'mass_face_start_east' };
  const pins = [];
  const used = new Set();
  const pin = (x, y, decor, on = names, optional = false) => {
    const i = y * width + x;
    if (used.has(i) || slots.has(i) || !on[structureLayer[i]] || !sheet.gidByName.has(`${on[structureLayer[i]]}_${decor}`)) return false;
    used.add(i);
    pins.push(optional ? { decor, x, y, optional } : { decor, x, y });
    return true;
  };
  // A jamb may be a one-cell wall stub (a pier's face) where the slot sits beside a corner; one rolled into a cage /
  // glass partition goes unframed (`optional`).
  const jambs = { ...names, [INDOOR_PIERS.FACE_START]: 'pier_face_start' };
  if (cfg.doorTrim) for (const c of taken) { pin(c.x - 1, c.y, cfg.doorTrim, jambs, true); pin(c.x + 1, c.y, cfg.doorTrim, jambs, true); }
  // A `sign` may be per skin ({ <skin>: decor, default? }: the specimen hall's viewing window, breached when it is).
  for (const { c, decor } of signs) {
    const d = typeof decor === 'string' ? decor : decor[skin] ?? decor.default;
    if (d) [2, -2, 3, -3].some((dx) => pin(c.x + dx, c.y, d));
  }
  const inZone = (zone, i) => !zone || [zone].flat().includes(zoneOf(i) ?? zoneOf(i + width) ?? zoneOf(i + 2 * width));
  for (const gates of [cfg.gates ?? []].flat()) {
    const kinds = gates.kinds[skin] ?? gates.kinds.default;
    if (!kinds) continue;
    const open = (i) => structureLayer[i] === INDOOR_MASS.FACE_START && !used.has(i) && !slots.has(i) && !slots.has(i - 1) && !slots.has(i + 1) && inZone(gates.zone, i);
    const starts = [];
    for (let i = 1; i < structureLayer.length - 3; i++) if (i % width < width - 3 && open(i) && open(i + 1) && open(i + 2)) starts.push(i);
    for (let n = rollRange(gates.count, roll); n > 0 && starts.length; n--) {
      const i = starts.splice(Math.floor(roll() * starts.length), 1)[0];
      const kind = weightedKey(kinds, Object.keys(kinds), roll());
      const parts = [`${kind}_west`, kind, `${kind}_east`];
      if (![i, i + 1, i + 2].every(open) || !parts.every((d) => sheet.gidByName.has(`mass_face_start_${d}`))) { n++; continue; }
      parts.forEach((d, k) => pin((i + k) % width, Math.floor(i / width), d));
    }
  }
  for (const strips of [cfg.strips ?? []].flat()) {
    const kinds = strips.kinds[skin] ?? strips.kinds.default;
    if (!kinds) continue;
    const plain = (x, y) => x > 0 && x < width - 1 && names[structureLayer[y * width + x]] && !used.has(y * width + x)
      && !slots.has(y * width + x - 1) && !slots.has(y * width + x + 1) && inZone(strips.zone, y * width + x);
    for (let i = 0; i < structureLayer.length; i++) {
      const x = i % width;
      const y = Math.floor(i / width);
      if (!plain(x, y) || plain(x - 1, y)) continue;
      let n = 0;
      while (plain(x + n, y)) n++;
      if (n < (strips.minRun ?? 2) || roll() >= strips.chance) continue;
      const kind = weightedKey(kinds, Object.keys(kinds), roll());
      const run = strips.runs?.[kind];
      const inner = run?.inner && (run.inner.kinds[skin] ?? run.inner.kinds.default);
      for (let k = 0; k < n; k++) {
        const end = run && (n === 1 ? run.single : k === 0 ? run.west : k === n - 1 ? run.east : null);
        pin(x + k, y, end ?? (inner && roll() < run.inner.chance ? weightedKey(inner, Object.keys(inner), roll()) : kind));
      }
    }
  }
  return pins;
}

/**
 * The painted wayfinding lines (`wayfinding`: { sheet, prefix, colors, chance, worn } — chance / worn per skin):
 * each wing (the part of the network behind one of the start node's links) takes a colour, and its tunnels a
 * 1-cell line down their middle (`<prefix>_<colour>_ew` / `_ns`, `_worn` twins), on through straight two-link
 * nodes, stopping at corners and junctions. On `ground-overlay`; its cells join the passages (the walkway kept
 * clear). Returns the sheet names drawn from.
 */
function paintWayfinding(way, net, skin, width, overlayLayer, passages, roll) {
  const { startNode, segments, squares, corridorWidth: w } = net;
  const nodeAt = (i, j) => squares.find((q) => q.node.i === i && q.node.j === j)?.node;
  const colors = shuffle(way.colors.slice(), roll);
  const wing = new Map([[startNode, null]]);
  const queue = [];
  [...startNode.links].sort().forEach((d, k) => {
    const n = nodeAt(startNode.i + DIRS[d][0], startNode.j + DIRS[d][1]);
    if (n && !wing.has(n)) { wing.set(n, colors[k % colors.length]); queue.push(n); }
  });
  for (let qi = 0; qi < queue.length; qi++) {
    const n = queue[qi];
    for (const d of n.links) {
      const m = nodeAt(n.i + DIRS[d][0], n.j + DIRS[d][1]);
      if (m && !wing.has(m)) { wing.set(m, wing.get(n)); queue.push(m); }
    }
  }
  const chance = way.chance?.[skin] ?? way.chance?.default ?? 1;
  const worn = way.worn?.[skin] ?? way.worn?.default ?? 0;
  const mid = Math.floor(w / 2);
  let laid = 0;
  const lay = (x, y, color, axis) => {
    const i = y * width + x;
    if (overlayLayer[i]) return;
    overlayLayer[i] = decalGid(way.sheet, `${way.prefix}_${color}_${axis}${roll() < worn ? '_worn' : ''}`);
    passages.push(i);
    laid++;
  };
  const painted = new Set();
  for (const s of segments) {
    const color = wing.get(s.a) ?? wing.get(s.b);
    if (!color || roll() >= chance) continue;
    painted.add(s.a).add(s.b);
    for (let k = 0; k < (s.axis === 'h' ? s.w : s.h); k++) {
      if (s.axis === 'h') lay(s.x + k, s.y + mid, color, 'ew'); else lay(s.x + mid, s.y + k, color, 'ns');
    }
  }
  for (const { node, x, y } of squares) {
    const ls = [...node.links].sort().join('');
    if (!wing.get(node) || !painted.has(node) || (ls !== 'ew' && ls !== 'ns')) continue;
    for (let k = 0; k < w; k++) {
      if (ls === 'ew') lay(x + k, y + mid, wing.get(node), 'ew'); else lay(x + mid, y + k, wing.get(node), 'ns');
    }
  }
  return laid ? [way.sheet] : [];
}

/**
 * Asserts every walkable cell — floor, nothing on `structures` or `objects`, not liquid, not a solid
 * interactable — is reached from the spawn, and every door's approach (the cell below it) or floor
 * link's own cell with it.
 */
function assertNetworkConnected({ baseLayer, structureLayer, objectLayer, width, height, interactables, spawn, mapId }) {
  const solid = new Set(interactables.filter((it) => !it.destination).map((it) => it.y * width + it.x));
  const open = (i) => baseLayer[i] !== 0 && structureLayer[i] === 0 && !objectLayer[i] && !isLiquidGid(baseLayer[i]) && !solid.has(i);
  const seen = new Uint8Array(width * height);
  const queue = [spawn.y * width + spawn.x];
  seen[queue[0]] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    const x = i % width;
    for (const j of [i - width, i + width, x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1]) {
      if (j >= 0 && j < width * height && !seen[j] && open(j)) { seen[j] = 1; queue.push(j); }
    }
  }
  for (let i = 0; i < width * height; i++) {
    if (open(i) && !seen[i]) throw new Error(`${mapId}: network floor at (${i % width}, ${Math.floor(i / width)}) is cut off from the spawn`);
  }
  for (const it of interactables) {
    if (!it.destination) continue;
    const target = CONFIG.interiors.levels.floorTypes[it.type] !== undefined || it.type === CONFIG.interiors.doorwayType ? it.y * width + it.x : (it.y + 1) * width + it.x;
    if (!seen[target]) throw new Error(`${mapId}: ${it.type} ${it.id} at (${it.x}, ${it.y}) cannot be reached from the spawn`);
  }
}
