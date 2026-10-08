// A city's street grid (`rooms[].streets`, `CONFIG.streets`): straight paved roads across the playable area, laid
// after the districts (whose lanes they carry on) and before every other structure. No rng: the lines follow the
// districts' lanes and the openings' trails, so the chunk's stream is untouched.

import { CONFIG } from './config.mjs';
import { Material } from './tiles.mjs';
import { Side } from './vocabulary.mjs';
import { idx, inBounds } from './grid.mjs';

/**
 * Plans the room's street grid on the ground plan and returns `{ cells }` (cell indices, laid in `material`), or null
 * for a room with no `streets`. Horizontal lines run through every district lane laid east-west (`districts.streets`)
 * and vertical ones through every lane laid north-south and every north or south opening's trail (east / west ones:
 * a horizontal line), then every `spacing` tiles on from the first of each. A line is `width` cells across; a column
 * of it is laid only where all its cells are interior, free of structures, objects and planned water, outside every
 * district's block, floored with nothing or the street's own material and with no other material within a tile — and
 * only in runs of `minRun`+ columns. Laid cells are floor (never worn), a path (`plan.path`) and occupied, with a band
 * of grass kept round them as a lane's.
 */
export function planStreets(room, { width, height, interior, plan, occupancy, structureLayer, objectLayer, biomeGround, openings, districts }) {
  if (!room.streets) return null;
  const spec = { ...CONFIG.streets, ...(room.streets === true ? {} : room.streets) };
  const { material, width: w, spacing, minRun } = spec;
  const inBlock = new Uint8Array(width * height);
  for (const r of districts?.rects ?? []) {
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (inBounds(x, y, width, height)) inBlock[idx(x, y, width)] = 1;
  }
  const foreign = (i) => plan.floor[i] !== null && plan.floor[i] !== material;
  const free = (x, y) => {
    if (!inBounds(x, y, width, height)) return false;
    const i = idx(x, y, width);
    if (!interior.mask[i] || structureLayer[i] !== 0 || objectLayer[i] !== 0 || inBlock[i] || biomeGround[i] === Material.WATER || foreign(i)) return false;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) if (inBounds(x + dx, y + dy, width, height) && foreign(idx(x + dx, y + dy, width))) return false;
    }
    return true;
  };

  // The seed lines: the lanes, then the trails into the chunk (a north / south opening's runs north-south).
  const rows = [];
  const cols = [];
  for (const s of districts?.streets ?? []) (s.axis === 'h' ? rows : cols).push(s.at);
  for (const o of openings) {
    const cells = o.trail.flat().filter((c) => inBounds(c.x, c.y, width, height) && interior.mask[idx(c.x, c.y, width)]);
    if (!cells.length) continue;
    const vertical = o.side === Side.NORTH || o.side === Side.SOUTH;
    const lo = Math.min(...cells.map((c) => (vertical ? c.x : c.y)));
    const hi = Math.max(...cells.map((c) => (vertical ? c.x : c.y)));
    (vertical ? cols : rows).push(Math.round((lo + hi + 1 - w) / 2));
  }
  const grid = (seeds, lo, hi) => {
    const lines = [];
    const add = (at) => {
      if (at < lo || at + w - 1 > hi || lines.some((l) => Math.abs(l - at) < w + 2)) return;
      lines.push(at);
    };
    for (const s of seeds) add(s);
    const base = seeds[0] ?? Math.floor((lo + hi - w) / 2);
    for (let at = base - spacing; at >= lo; at -= spacing) add(at);
    for (let at = base + spacing; at + w - 1 <= hi; at += spacing) add(at);
    return lines;
  };

  const cells = new Set();
  // `access`: no grid — one road from every opening's trail to a district gate's lane (`accessRoad`).
  if (spec.access) {
    for (const i of accessRoad({ width, height, interior, plan, openings, districts, w, free })) cells.add(i);
    return layStreetCells(cells, material, plan, occupancy, width, height);
  }
  const lay = (horizontal, at) => {
    const [lo, hi] = horizontal ? [interior.minX, interior.maxX] : [interior.minY, interior.maxY];
    let run = [];
    const flush = () => {
      if (run.length >= minRun) for (const u of run) for (let k = 0; k < w; k++) cells.add(horizontal ? idx(u, at + k, width) : idx(at + k, u, width));
      run = [];
    };
    for (let u = lo; u <= hi; u++) {
      let ok = true;
      for (let k = 0; k < w && ok; k++) ok = horizontal ? free(u, at + k) : free(at + k, u);
      if (ok) run.push(u);
      else flush();
    }
    flush();
  };
  for (const at of grid(rows, interior.minY, interior.maxY)) lay(true, at);
  for (const at of grid(cols, interior.minX, interior.maxX)) lay(false, at);
  return layStreetCells(cells, material, plan, occupancy, width, height);
}

/** Lays `cells` as street in `material` (floor, never worn, a path, occupied) with a band of grass kept round them; returns `{ cells }`. */
function layStreetCells(cells, material, plan, occupancy, width, height) {
  for (const i of cells) {
    plan.floor[i] = material;
    plan.blocked[i] = 0;
    plan.wearable[i] = 0;
    plan.path[i] = 1;
    occupancy[i] = true;
  }
  for (const i of cells) {
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const n = idx(x + dx, y + dy, width);
        if (plan.floor[n] === null) plan.blocked[n] = 1;
      }
    }
  }
  return { cells };
}

/** The turn's extra cost on an access road's route, in steps: long straight legs and few corners, as a built road. */
const TURN_COST = 8;
const STEPS = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];

/**
 * `rooms[].streets.access`: the cells of one `w`-wide road from each opening's trail to the nearest district gate's lane,
 * where it leaves its block (a cluster district's lane, `districts.streets`): the cheapest route of a `w`x`w` brush whose
 * every cell is `free` (as a street's) or the trail's own, a corner costing `TURN_COST` steps — so it runs in long straight
 * legs round the block and anything in the way. Uniform-cost search, no rng. A trail no gate can be reached from adds nothing.
 */
function accessRoad({ width, height, plan, openings, districts, w, free }) {
  const n = width * height;
  const trail = new Uint8Array(n);
  for (const o of openings) for (const c of o.trail.flat()) if (inBounds(c.x, c.y, width, height)) trail[idx(c.x, c.y, width)] = 1;
  // A brush anchored at (x, y) covers x..x+w-1, y..y+w-1.
  const ok = new Uint8Array(n);
  for (let y = 0; y + w <= height; y++) {
    for (let x = 0; x + w <= width; x++) {
      let fits = true;
      for (let k = 0; k < w * w && fits; k++) {
        const cx = x + (k % w);
        const cy = y + Math.floor(k / w);
        fits = free(cx, cy) || trail[idx(cx, cy, width)] === 1;
      }
      ok[idx(x, y, width)] = fits ? 1 : 0;
    }
  }
  // Goals: the lane's cells just outside its block (the run-out past the gate), as `plan.path` laid them.
  const goal = new Uint8Array(n);
  for (const s of (districts?.streets ?? []).filter((t) => t.axis === 'v')) {
    for (const r of districts.rects.filter((b) => s.at >= b.x && s.at < b.x + b.w)) {
      for (const y of [r.y - 1, r.y + r.h]) {
        for (let k = 0; k < s.width; k++) if (inBounds(s.at + k, y, width, height) && plan.path[idx(s.at + k, y, width)]) goal[idx(s.at + k, y, width)] = 1;
      }
    }
  }
  const touches = (x, y, mask) => {
    for (let k = 0; k < w * w; k++) if (mask[idx(x + (k % w), y + Math.floor(k / w), width)]) return true;
    return false;
  };
  const cells = new Set();
  for (const o of openings) {
    const own = new Uint8Array(n);
    for (const c of o.trail.flat()) if (inBounds(c.x, c.y, width, height)) own[idx(c.x, c.y, width)] = 1;
    // States (anchor, heading); a bucket queue on the integer costs.
    const dist = new Float64Array(n * 4).fill(Infinity);
    const prev = new Int32Array(n * 4).fill(-1);
    const buckets = [];
    const push = (s, d) => { (buckets[d] ??= []).push(s); };
    for (let i = 0; i < n; i++) {
      if (!ok[i] || !touches(i % width, Math.floor(i / width), own)) continue;
      for (let h = 0; h < 4; h++) { dist[i * 4 + h] = 0; push(i * 4 + h, 0); }
    }
    let end = -1;
    for (let d = 0; d < buckets.length && end < 0; d++) {
      for (const s of buckets[d] ?? []) {
        if (dist[s] !== d) continue;
        const i = s >> 2;
        const x = i % width;
        const y = (i - x) / width;
        if (touches(x, y, goal)) { end = s; break; }
        for (let h = 0; h < 4; h++) {
          const nx = x + STEPS[h].dx;
          const ny = y + STEPS[h].dy;
          if (nx < 0 || ny < 0 || nx + w > width || ny + w > height || !ok[idx(nx, ny, width)]) continue;
          const t = idx(nx, ny, width) * 4 + h;
          const nd = d + 1 + (h === (s & 3) ? 0 : TURN_COST);
          if (nd < dist[t]) { dist[t] = nd; prev[t] = s; push(t, nd); }
        }
      }
    }
    for (let s = end; s >= 0; s = prev[s]) {
      const i = s >> 2;
      for (let k = 0; k < w * w; k++) {
        const c = idx((i % width) + (k % w), Math.floor(i / width) + Math.floor(k / w), width);
        if (!trail[c]) cells.add(c);
      }
    }
  }
  return cells;
}
