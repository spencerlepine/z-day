// A chunk's own river (`areaTypes[area].river`): its course, its water and ford on the plan, and the
// plug of trees and logs that closes the band round its two ends.

import { gidFor, isWaterGid, Material, Tile } from './tiles.mjs';
import { Flora, Footing, ObjectRole } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { areaProfile, borderRegionOf } from './area-profile.mjs';
import { BORDER_LATTICE, OBJECTS_BY_ROLE } from './biome-objects.mjs';
import { cellHash } from './biome.mjs';
import { idx, inBounds } from './grid.mjs';
import { ringBaseRadius } from './perimeter.mjs';
import { createPixelWorld } from './collision.mjs';
import { createCapper } from './forest-border.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// The chunk river
//
// A RIVER chunk is cut in two by a river `width` tiles wide (too wide to wade, like a world river)
// that only its ford crosses. World rivers never enter a chunk, so this one is the chunk's own: it
// lives on the plan like a lake lapping in (`biomeGround`), and the minimap draws it from the chunk.
//
// Its COURSE (`riverCourse`) is pure geometry from the chunk's size and its links' bearings, so
// `verify-maps.mjs` recomputes it: a line through the chunk's middle turned as far from every link's
// bearing as it can get while keeping links on both banks, wobbled sideways, dry over `ford.width`
// tiles part way along. The water runs out past the ring `reach` tiles into the forest band, so the
// river disappears into the trees instead of stopping short of them.
//
// Where it runs into the band it is NOT shut by the band's lattice: the clusters keep two tiles off
// water, and even a tree standing right on the bank leaves a slot — a water edge tile blocks only its
// wet half, 8 px, and a tree's foot box sits 5-6 px inside its cell, which a 12 px player walks
// through. So `sealRiver` floods the finished chunk from one bank, with the ford plugged, against the
// real colliders, and wherever the box gets round an end it stands a cluster, a log or a rock across
// the route it took — then floods again, until no route is left.
// ─────────────────────────────────────────────────────────────────────────────

/** Tiles between the samples a river's course is drawn from. */
const SAMPLE = 0.5;

/**
 * The course of `room`'s river, or null when its area type has none. `bearings` are its links'
 * directions from its centre (radians, y down). Pure in its arguments.
 *
 * Returns `{ angle, halfWidth, ford: { from, to }, reach, at(x, y) }`: `at` gives cell (x, y)'s
 * `{ t, d, side }` — `t` the distance along the course from the middle (ends extended as straight
 * lines), `d` the distance from it, `side` ±1 the bank.
 */
export function riverCourse(room, bearings) {
  const spec = areaProfile(room).river;
  if (!spec) return null;
  const { width, height, globalX, globalY } = room;
  const { angleStep, wobble, ford } = spec;

  // As far from every bearing as a line through the middle can get, with a bearing either side of
  // it when there are two or more.
  const turn = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  let angle = 0;
  let best = -1;
  for (let deg = 0; deg < 180; deg += angleStep) {
    const a = (deg * Math.PI) / 180;
    const sides = new Set(bearings.map((b) => Math.sign(Math.sin(b - a))));
    if (bearings.length >= 2 && sides.size < 2) continue;
    const score = Math.min(...bearings.map((b) => Math.min(turn(b - a), turn(b - a - Math.PI))));
    if (score > best) { best = score; angle = a; }
  }

  const cx = width / 2;
  const cy = height / 2;
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };
  const normal = { x: -dir.y, y: dir.x };
  const phase = cellHash(globalX, globalY, wobble.noiseOffset) * Math.PI * 2;
  const half = Math.hypot(width, height) / 2;
  const points = [];
  for (let t = -half; t <= half; t += SAMPLE) {
    const o = wobble.amplitude * Math.sin((Math.PI * 2 * t) / wobble.wavelength + phase);
    points.push({ t, x: cx + dir.x * t + normal.x * o, y: cy + dir.y * t + normal.y * o });
  }
  const fordAt = ford.offset * ringBaseRadius(width, height);

  const at = (x, y) => {
    const px = x + 0.5;
    const py = y + 0.5;
    let k = 0;
    let bestD = Infinity;
    for (let j = 0; j < points.length; j++) {
      const d = (points[j].x - px) ** 2 + (points[j].y - py) ** 2;
      if (d < bestD) { bestD = d; k = j; }
    }
    const p = points[k];
    // Along and across the local direction at the nearest sample, so past either end the bank is
    // still decided by the course carried straight on.
    const a = points[Math.max(0, k - 1)];
    const b = points[Math.min(points.length - 1, k + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const tx = (b.x - a.x) / len;
    const ty = (b.y - a.y) / len;
    const across = (px - p.x) * -ty + (py - p.y) * tx;
    return { t: p.t + (px - p.x) * tx + (py - p.y) * ty, d: Math.abs(across), side: across >= 0 ? 1 : -1 };
  };

  return {
    angle, halfWidth: spec.width / 2, reach: spec.reach,
    ford: { from: fordAt - ford.width / 2, to: fordAt + ford.width / 2 }, at,
  };
}

/**
 * Lays `course` on the chunk: water into `biomeGround` on every cell within its half-width that is
 * inside the ring or at most `reach` tiles out (`zones.distOut`), on the ground fill — and over the ford
 * span none, `plan.keepDry` instead, so the clean-up cannot flood it back. Returns the water cells
 * and the ford's cells (its span, across the river and a tile either bank), for `sealRiver`.
 */
export function layRiver(course, { width, height }, baseLayer, interior, zones, biomeGround, plan) {
  const water = [];
  const ford = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (baseLayer[i] === 0) continue;
      const inReach = interior.mask[i] === 1 || (zones && zones.distOut[i] <= course.reach);
      if (!inReach) continue;
      const { t, d } = course.at(x, y);
      if (d >= course.halfWidth + 1) continue;
      const fording = t >= course.ford.from && t < course.ford.to;
      if (fording) {
        ford.push(i);
        plan.keepDry[i] = 1;
      } else if (d < course.halfWidth) {
        biomeGround[i] = Material.WATER;
        water.push(i);
      } else {
        // Its bank stays grass: a path or patch painted across the river would otherwise touch the water,
        // and the material gap it needs erodes the river, not the path.
        plan.blocked[i] = 1;
      }
    }
  }
  return { water, ford };
}

/**
 * The band cells round the river — within `GUARD` tiles of its water, outside the ring — where the
 * border's own seal is broken and `sealRiver` closes it instead (`placeForestOpenings`' `sealedLater`).
 */
const GUARD = 3;
export function riverGuard(river, { width, height }, zones) {
  if (!zones) return [];
  const guard = new Set();
  for (const i of river.water) {
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -GUARD; dy <= GUARD; dy++) {
      for (let dx = -GUARD; dx <= GUARD; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const j = idx(x + dx, y + dy, width);
        if (zones.distOut[j] >= 1) guard.add(j);
      }
    }
  }
  return [...guard].sort((a, b) => a - b);
}

/**
 * After `planBorderGround`: the band bans water outright (so no pond can reach a cluster), and the
 * river is the one water allowed in it — it keeps clear of the clusters by their own two tiles.
 */
export function allowRiverInBand(river, plan) {
  for (const i of river.water) if (plan.floor[i] === null) plan.blocked[i] = 0;
}

/**
 * Closes the band round the river's two ends, once the chunk's ground is final — see the section
 * docblock. A flood of the player's box from the bank cells either side of the course's middle, the
 * ford plugged, every trigger and the void solid; while it reaches the other bank or gets further into
 * the band than `border.forest.pocketSlack` (as far as a chunk's map is sized to show), the cell of its
 * route nearest a river end that can take one gets an object across it: a cluster of the border's
 * families, else a log, a rock or a bush, whichever fits first with its footprint over that cell, on
 * a footing its kind allows, clear of water, the openings and every interactable. Throws when a route
 * is left that nothing fits across. Returns `{ placed, sheets }`.
 */
export function sealRiver(course, river, roomConfig, layers, occupancy, interactables, keepOut, zones, mapId) {
  const { width, height } = roomConfig;
  const { baseLayer, underlayLayer, overlayLayer, objectLayer, structureLayer } = layers;
  const lattice = BORDER_LATTICE[borderRegionOf(roomConfig)];
  const plugs = [
    ...OBJECTS_BY_ROLE[ObjectRole.CLUSTER].filter((o) => (lattice.families[o.family] ?? 0) > 0),
    // Then the widest boxes first: a log across a slot closes more of it than a rock.
    ...OBJECTS_BY_ROLE[ObjectRole.SCATTER].filter((o) => o.family !== Flora.BUSH)
      .sort((a, b) => b.boxes[0].width * b.boxes[0].height - a.boxes[0].width * a.boxes[0].height),
    ...OBJECTS_BY_ROLE[ObjectRole.SCATTER].filter((o) => o.family === Flora.BUSH),
  ];
  const interactableAt = new Uint8Array(width * height);
  for (const it of interactables) {
    for (let y = it.y; y < it.y + (it.height ?? 1); y++) {
      for (let x = it.x; x < it.x + (it.width ?? 1); x++) if (inBounds(x, y, width, height)) interactableAt[idx(x, y, width)] = 1;
    }
  }
  const fullDirt = gidFor(Material.DIRT, Tile.CENTER);
  const fullForestFloor = gidFor(Material.FOREST_FLOOR, Tile.CENTER);
  const footingAt = (i) => {
    if (overlayLayer[i] !== 0) return overlayLayer[i] === fullDirt ? Footing.FULL_DIRT : Footing.NONE;
    return underlayLayer[i] === 0 || underlayLayer[i] === fullForestFloor ? Footing.FULL_GRASS : Footing.NONE;
  };
  const free = (x, y) => {
    if (!inBounds(x, y, width, height)) return false;
    const i = idx(x, y, width);
    return baseLayer[i] !== 0 && structureLayer[i] === 0 && objectLayer[i] === 0 && !isWaterGid(overlayLayer[i])
      && !keepOut.has(i) && !interactableAt[i];
  };

  // Seeds: land on each bank beside the middle half of the course, off the ford.
  const fordCells = new Set(river.ford);
  const bankOf = new Int8Array(width * height);
  const seeds = { [1]: [], [-1]: [] };
  const span = ringBaseRadius(width, height) * 0.6;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (baseLayer[i] === 0 || structureLayer[i] !== 0 || isWaterGid(overlayLayer[i])) continue;
      const { t, d, side } = course.at(x, y);
      if (Math.abs(t) > span || d < course.halfWidth + 1 || d > course.halfWidth + 4) continue;
      if (t >= course.ford.from - 2 && t < course.ford.to + 2) continue;
      bankOf[i] = side;
      seeds[side].push({ x, y });
    }
  }
  if (seeds[1].length === 0 || seeds[-1].length === 0) throw new Error(`${mapId}: the river has no bank on one side`);

  // The cells a river end lies in: its water's farthest cells each way along the course.
  const ends = [Infinity, -Infinity].map((sign) => {
    let end = null;
    let far = -Infinity;
    for (const i of river.water) {
      const t = course.at(i % width, Math.floor(i / width)).t * Math.sign(sign);
      if (t > far) { far = t; end = { x: i % width, y: Math.floor(i / width) }; }
    }
    return end;
  });
  const toEnd = (c) => Math.min(...ends.map((e) => Math.max(Math.abs(e.x - c.x), Math.abs(e.y - c.y))));

  const placed = [];
  const sheets = new Set();
  const wet = Array.from(overlayLayer, (gid) => (isWaterGid(gid) ? Material.WATER : null));
  const capper = zones && createCapper(roomConfig, layers, occupancy, zones, keepOut, wet, { waterMargin: 0, dress: false });
  const candidatesUnder = (route) => (zones ? route.filter((c) => zones.distOut[idx(c.x, c.y, width)] >= 1).sort((a, b) => toEnd(a) - toEnd(b)) : []);
  for (let round = 0; ; round++) {
    const world = createPixelWorld(width, height);
    for (const layer of [overlayLayer, objectLayer, structureLayer]) world.blockLayer(layer);
    for (const i of fordCells) world.blockCells(i % width, Math.floor(i / width));
    for (const it of interactables.filter((d) => d.destination)) world.blockCells(it.x, it.y, it.width ?? 1, it.height ?? 1);
    for (let i = 0; i < width * height; i++) {
      const x = i % width;
      const y = (i - x) / width;
      if (baseLayer[i] === 0 || x < 2 || y < 2 || x >= width - 2 || y >= height - 2) world.blockCells(x, y);
    }
    // Out: further into the band than any pocket of it may reach — the map is only sized for that much
    // (`chunkMapSize`), so past it the camera would show the void. An opening's corridor (`keepOut`) runs out to its
    // trigger, which is plugged, and has ground a view beyond it.
    const { pocketSlack } = CONFIG.border.forest;
    const out = (x, y) => zones !== null && zones.distOut[idx(x, y, width)] > pocketSlack && !keepOut.has(idx(x, y, width));
    // Across from one bank, or out of the band from either.
    const route = world.flood(seeds[1], (x, y) => bankOf[idx(x, y, width)] === -1 || out(x, y)) ?? world.flood(seeds[-1], out);
    if (!route) break;
    if (round >= 200) throw new Error(`${mapId}: the river still leaks round an end after ${round} plugs`);

    const candidates = route.filter((c) => free(c.x, c.y)).sort((a, b) => toEnd(a) - toEnd(b));
    const plugFree = (cells) => {
      for (const cell of cells) {
        for (const object of plugs) {
          for (const foot of object.cells.filter((c) => c.blocks)) {
            const fx = cell.x - foot.dx;
            const fy = cell.y - foot.dy;
            const cells = object.cells.map((c) => ({ x: fx + c.dx, y: fy + c.dy, gid: c.gid, blocks: c.blocks }));
            if (!cells.every((c) => free(c.x, c.y))) continue;
            if (!cells.every((c) => !c.blocks || object.footings.includes(footingAt(idx(c.x, c.y, width))))) continue;
            for (const c of cells) {
              objectLayer[idx(c.x, c.y, width)] = c.gid;
              occupancy[idx(c.x, c.y, width)] = true;
            }
            placed.push({ object, x: fx, y: fy });
            sheets.add(object.sheet);
            return true;
          }
        }
      }
      return false;
    };
    // Under the band's crowns no cell of the route is free: cap the tree it runs beneath instead.
    const capUnder = () => {
      for (const cell of candidatesUnder(route)) {
        const pieces = capper.capObject(cell.x, cell.y);
        if (pieces.length === 0) continue;
        placed.push(...pieces);
        for (const sheet of capper.sheets) sheets.add(sheet);
        return true;
      }
      return false;
    };
    // In the band first, where a slot is narrow enough for one object to shut; open ground only failing that.
    const inBand = (c) => zones !== null && zones.distOut[idx(c.x, c.y, width)] >= 1;
    const plugged = plugFree(candidates.filter(inBand)) || capUnder() || plugFree(candidates.filter((c) => !inBand(c)));
    if (!plugged) {
      const at = route[Math.floor(route.length / 2)];
      throw new Error(`${mapId}: the river leaks round an end past (${at.x}, ${at.y}) and nothing fits across the route`);
    }
  }
  return { placed, sheets };
}
