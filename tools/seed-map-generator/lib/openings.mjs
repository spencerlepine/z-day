// Openings: how a forest chunk is left — corridors through the border, their exits and trails.

import { Material, PERIMETER_MARK } from './tiles.mjs';
import { Flora, ObjectRole, Side, SIDE_AXES, TreeSize } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { BORDER_LATTICE, CELL_PX, OBJECTS_BY_ROLE } from './biome-objects.mjs';
import { cellHash } from './biome.mjs';
import { idx, inBounds } from './grid.mjs';
import { borderRegionOf } from './area-profile.mjs';
import { borderLeakTest, capBorderLeaks, placeForestBorder } from './forest-border.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// Openings — how a forest chunk is left (`border.forest.opening`)
//
// With no wall there is no door to put a link in. Each link is instead a straight corridor cut
// through the band on the side facing the neighbour, `width` lanes across, from the playable edge out
// to the edge of the map: the trees stop either side of it, a trail runs down it, and an invisible
// `area_exit` rectangle lies across it `trigger.inset` tiles past its mouth. Touching that is the
// transition; the trail and the trees carry on past it, so the player sees a path leading on, and is
// gone before they could reach the void. They come in on the neighbour's own trail back (`arrival`,
// read off that door by the game — see `arrivalTile` in src/entities/world/MapTransition.ts), so the
// two chunks need not touch: a trail out of one meets a trail into the next.
//
// The cut is described in a side's own axes (`Side`, `SIDE_AXES`): `lane` across the corridor, `u`
// outward along it. Only `clear` lanes are kept clear (the trail's and a strip beside it); the
// corridor's others (`beside`) take trees like any band cell, so the gap reads `clear` wide, whatever
// the cut took out. North and south corridors take whole lattice columns, which leaves the columns
// either side intact — their crown gaps open onto the corridor as dead ends. East and west ones cut
// across the columns, which can leave a pocket under the crowns running alongside the cut; the
// trigger reaches into the trees (`trigger.flank`) until it closes that too. Either way it is not
// argued: `placeForestOpenings` floods the border with every trigger plugged, and moves a corridor
// that leaks to its next bearing.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * The opening a link would take at `bearing` (radians from the chunk's centre, y down), or null when a
 * corridor there would miss the playable area. Pure geometry, in chunk cells:
 *
 *   side      the `Side` the bearing faces (the nearest of the four)
 *   lanes     the corridor's lanes, `width` of them, centred where a ray at `bearing` leaves the
 *             interior — whole lattice columns on a north or south side
 *   edges     per lane, `u` of its outermost interior cell; `mouth` is one past the largest, the first
 *             `u` clear of the playable area in every lane
 *   cells     the corridor: every lane's cells past its edge, out to the map's edge (indices)
 *   beside    the corridor's cells past its first `opening.clear` lanes, which trees may stand in;
 *             `cells` minus these is what is kept clear
 *   reach     the corridor's cells up to one past the trigger — what the player can get into
 *   trigger   `(flank)` → the trigger's rectangle `{ x, y, w, h }`, `flank` tiles wider each side
 *   inset     tiles past the mouth the trigger stands (`planOpenings` goes as far out as the ground allows)
 *   arrival   `arrival` tiles inside the edge, on the trail: the opening's anchor inside the ring
 *   landing   the cell a player coming in lands on: `trigger.landing` tiles short of the trigger, on the trail
 *   trail     per trail lane, its cells from `path.inward` inside the edge outward to the map's edge
 */
function openingAt(interior, width, height, globalX, bearing, inset = CONFIG.border.forest.opening.trigger.inset) {
  const { columnWidth, opening } = CONFIG.border.forest;
  const { width: across, trigger, arrival, path } = opening;
  const dx = Math.cos(bearing);
  const dy = Math.sin(bearing);
  const side = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? Side.EAST : Side.WEST) : (dy > 0 ? Side.SOUTH : Side.NORTH);
  const { toCell, toAxes } = SIDE_AXES[side];
  const inMap = (lane, u) => { const c = toCell(lane, u); return inBounds(c.x, c.y, width, height); };
  const at = (lane, u) => { const c = toCell(lane, u); return idx(c.x, c.y, width); };

  let hit = null;
  for (let t = 0; t < width + height; t += 0.5) {
    const x = Math.floor(width / 2 + dx * t);
    const y = Math.floor(height / 2 + dy * t);
    if (!inBounds(x, y, width, height)) break;
    if (interior.mask[idx(x, y, width)]) hit = { x, y };
  }
  if (!hit) return null;
  const centre = toAxes(hit.x, hit.y).lane;
  const first = side === Side.NORTH || side === Side.SOUTH
    ? Math.round((globalX + centre + 0.5 - across / 2) / columnWidth) * columnWidth - globalX
    : centre - Math.floor(across / 2);
  const lanes = Array.from({ length: across }, (_, k) => first + k);

  // Every u a lane has in the map, outward last. The map's u runs over [-size + 1, 0] on a north or
  // west side and [0, size - 1] otherwise.
  const span = side === Side.NORTH || side === Side.SOUTH ? height : width;
  const us = side === Side.NORTH || side === Side.WEST ? Array.from({ length: span }, (_, k) => k - span + 1) : Array.from({ length: span }, (_, k) => k);
  const edges = lanes.map((lane) => {
    let edge = null;
    for (const u of us) if (inMap(lane, u) && interior.mask[at(lane, u)]) edge = u;
    return edge;
  });
  if (edges.some((e) => e === null)) return null;
  const mouth = Math.max(...edges) + 1;

  const cells = new Set();
  const reach = new Set();
  const lastReach = mouth + inset + trigger.depth;
  lanes.forEach((lane, k) => {
    for (let u = edges[k] + 1; inMap(lane, u); u++) {
      cells.add(at(lane, u));
      if (u <= lastReach) reach.add(at(lane, u));
    }
  });
  if (!inMap(lanes[0], lastReach)) return null;

  const triggerAt = (flank) => {
    const a = toCell(first - flank, mouth + inset);
    const b = toCell(first + across - 1 + flank, mouth + inset + trigger.depth - 1);
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x) + 1, h: Math.abs(a.y - b.y) + 1 };
  };
  // Where the trail runs across the corridor: its middle north and south (lanes 1-2 of 4), its north
  // lanes east and west, against the footprints of the trees above it — the trees below it carry their
  // crowns up toward the trail, so the bare strip goes there, under them.
  const firstTrail = side === Side.EAST || side === Side.WEST ? 0 : Math.floor((across - path.width) / 2);
  const mid = firstTrail + Math.floor(path.width / 2);
  const arrivalCell = toCell(lanes[mid], edges[mid] - (arrival - 1));
  if (!inBounds(arrivalCell.x, arrivalCell.y, width, height) || !interior.mask[idx(arrivalCell.x, arrivalCell.y, width)]) return null;
  // Where a player coming in lands: `trigger.landing` tiles short of this trigger, on the trail.
  const landing = toCell(lanes[mid], mouth + inset - trigger.landing);

  // The corridor's cells past its first `clear` lanes (the trail's and the strip beside it). Trees may
  // stand in them — the cut is only kept clear that wide — so a cut reads as narrow as the trail plus whatever strip the trees leave, however many
  // lattice clusters it took out. Placing them can only shrink the walkable space, and the cut is
  // checked shut after (`placeForestOpenings`).
  if (firstTrail + path.width > opening.clear) throw new Error('border.forest.opening.clear must cover the trail\'s lanes');
  const beside = new Set();
  lanes.forEach((lane, k) => {
    if (k < opening.clear) return;
    for (let u = edges[k] + 1; inMap(lane, u); u++) beside.add(at(lane, u));
  });
  const trail = lanes.slice(firstTrail, firstTrail + path.width).map((lane) => {
    const k = lanes.indexOf(lane);
    const run = [];
    for (let u = edges[k] - path.inward + 1; inMap(lane, u); u++) run.push(toCell(lane, u));
    return run;
  });
  return { side, lanes, edges, mouth, inset, cells, beside, reach, triggerAt, arrival: arrivalCell, landing, trail, edgeOf: (cell) => edges[lanes.indexOf(toAxes(cell.x, cell.y).lane)], uOf: (cell) => toAxes(cell.x, cell.y).u };
}

/**
 * Picks every link's opening, in link order: the first bearing of `opening.sweep` (degrees off the
 * neighbour's own bearing) whose corridor is clear of world water up to past its trigger and round its
 * arrival and trail, and keeps `spacing` tiles from every opening already chosen. `skip[k]` sweep steps
 * are passed over for link k — how `placeForestOpenings` moves a corridor that leaks. Throws when a
 * link has nowhere left.
 */
function planOpenings(links, roomConfig, interior, baseLayer, biomeGround, mapId, skip, cap, reserved) {
  const { width, height, globalX } = roomConfig;
  const { sweep, spacing, trigger } = CONFIG.border.forest.opening;
  const { view } = CONFIG.border.forest;
  const wetNear = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (inBounds(x + dx, y + dy, width, height) && biomeGround[idx(x + dx, y + dy, width)] === Material.WATER) return true;
      }
    }
    return false;
  };
  const cellOf = (i) => ({ x: i % width, y: Math.floor(i / width) });
  // Whether the ground (`ground-base`) reaches a view's width and height (and `slack` more) round every corner of `rect`.
  const groundAround = (rect, view, slack) => [rect.x, rect.x + rect.w - 1].every((cx) => [rect.y, rect.y + rect.h - 1].every((cy) => (
    [-1, 0, 1].every((sx) => [-1, 0, 1].every((sy) => {
      const x = cx + sx * (view.x + slack), y = cy + sy * (view.y + slack);
      return inBounds(x, y, width, height) && baseLayer[idx(x, y, width)] !== 0;
    }))
  )));
  const taken = new Uint8Array(width * height);
  const claim = (opening) => {
    const claimed = [...opening.cells, ...opening.trail.flat().map((c) => idx(c.x, c.y, width))];
    for (const i of claimed) {
      const { x, y } = cellOf(i);
      for (let dy = -spacing; dy <= spacing; dy++) {
        for (let dx = -spacing; dx <= spacing; dx++) if (inBounds(x + dx, y + dy, width, height)) taken[idx(x + dx, y + dy, width)] = 1;
      }
    }
  };
  return links.map(({ neighbor, destId }, k) => {
    const bearing = Math.atan2(neighbor.centerY - roomConfig.centerY, neighbor.centerX - roomConfig.centerX);
    let passed = 0;
    for (const degrees of sweep) {
      const at = bearing + (degrees * Math.PI) / 180;
      // The farthest trigger that keeps ground a whole view beyond it and the corridor dry; `trigger.inset` always stands.
      let opening = null;
      for (let inset = Math.min(cap[k], trigger.far); inset >= trigger.inset && !opening; inset--) {
        const candidate = openingAt(interior, width, height, globalX, at, inset);
        if (!candidate) continue;
        if (inset > trigger.inset && !groundAround(candidate.triggerAt(trigger.flank.at(-1)), view, trigger.slack)) continue;
        const trailInside = candidate.trail.flat().filter((c) => candidate.uOf(c) <= candidate.edgeOf(c));
        if ([...candidate.reach].some((i) => wetNear(cellOf(i).x, cellOf(i).y, 2))) continue;
        if ([candidate.arrival, candidate.landing, ...trailInside].some((c) => wetNear(c.x, c.y, 1))) continue;
        if ([candidate.arrival, candidate.landing, ...trailInside].some((c) => reserved.has(idx(c.x, c.y, width)))) continue;
        opening = candidate;
      }
      if (!opening) continue;
      if ([...opening.cells, ...opening.trail.flat().map((c) => idx(c.x, c.y, width))].some((i) => taken[i])) continue;
      if (passed++ < skip[k]) continue;
      claim(opening);
      return { ...opening, destId, degrees };
    }
    throw new Error(`${mapId}: no opening toward ${destId} within ±${Math.max(...sweep)}° of its bearing is clear of water `
      + `and ${spacing} tiles from the other openings${skip[k] ? `, and shuts the border (${skip[k]} leaked)` : ''} — widen border.forest.opening.sweep`);
  });
}

/**
 * The forest border and its openings, together: each link's opening (`planOpenings`), the band packed
 * round the corridors (`placeForestBorder`), and the cut CHECKED with `borderLeakTest`, the triggers
 * plugged as the only way out, at the narrowest `trigger.flank` that shuts it. If none does, the
 * corridor the box got out beside moves to its next bearing and the border is packed again; a leak
 * nowhere near a corridor is the lattice's own, and throws.
 *
 * Returns `{ border, openings, flank }` — the border as `placeForestBorder` returns it; per link the
 * opening (see `openingAt`) plus its `destId` and the `degrees` it was turned off its bearing; and the
 * flank its trigger takes. Nothing is written to the plan or the interactables yet. `occupancy` gains
 * every corridor, trail and arrival cell, so nothing later can be placed in them.
 *
 * `sealedLater` are cells the flood treats as solid because a later pass closes them for itself —
 * the band round a chunk river's ends, which `sealRiver` plugs (and checks) once the ground is final.
 * `reserved` are cells a ledge link's plateau stands in (lib/link-ledge.mjs): no trail or arrival goes there, and
 * the objects already on the map (its pieces) stay through every re-pack.
 */
export function placeForestOpenings(biome, roomConfig, layers, occupancy, interior, zones, biomeGround, links, mapId, sealedLater = [], reserved = new Set()) {
  const { width, height } = roomConfig;
  const objectsBefore = layers.objectLayer.slice();
  const { flank } = CONFIG.border.forest.opening.trigger;
  const occupancyBefore = occupancy.slice();
  const structuresBefore = layers.structureLayer.slice();
  const rectPx = (r) => ({ x0: r.x * CELL_PX, y0: r.y * CELL_PX, x1: (r.x + r.w) * CELL_PX, y1: (r.y + r.h) * CELL_PX });
  const skip = links.map(() => 0);
  // Per link, the farthest trigger tried: a corridor that leaks is first brought in a step, then turned to its next bearing.
  const cap = links.map(() => Infinity);
  const guard = sealedLater.map((i) => rectPx({ x: i % width, y: Math.floor(i / width), w: 1, h: 1 }));

  for (;;) {
    const openings = planOpenings(links, roomConfig, interior, layers.baseLayer, biomeGround, mapId, skip, cap, reserved);
    for (let i = 0; i < objectsBefore.length; i++) layers.objectLayer[i] = objectsBefore[i];
    for (let i = 0; i < occupancy.length; i++) occupancy[i] = occupancyBefore[i];
    const keepOut = new Set(openings.flatMap((o) => [...o.cells].filter((i) => !o.beside.has(i))));
    // A `wall` run's ring cells (`borderRuns`) give way to water and, within the dressing's reach, to every
    // corridor and its trail — trees flank an opening — and a cell the cut leaves alone goes too.
    for (let i = 0; i < structuresBefore.length; i++) layers.structureLayer[i] = structuresBefore[i];
    const { reach } = CONFIG.border.forest.opening.dressing;
    const cut = new Set([...openings.flatMap((o) => [...o.cells, ...o.trail.flat().map((c) => idx(c.x, c.y, width))]), ...sealedLater]);
    const near = (x, y, r, test) => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (inBounds(x + dx, y + dy, width, height) && test(idx(x + dx, y + dy, width))) return true;
      return false;
    };
    const unwall = (i) => { layers.structureLayer[i] = 0; occupancy[i] = false; };
    for (let i = 0; i < width * height; i++) {
      if (layers.structureLayer[i] !== PERIMETER_MARK) continue;
      const x = i % width;
      const y = (i - x) / width;
      if (near(x, y, reach, (j) => cut.has(j)) || near(x, y, 1, (j) => biomeGround[j] === Material.WATER)) unwall(i);
    }
    for (let i = 0; i < width * height; i++) {
      const x = i % width;
      const y = (i - x) / width;
      if (layers.structureLayer[i] === PERIMETER_MARK && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inBounds(x + dx, y + dy, width, height)
        && layers.structureLayer[idx(x + dx, y + dy, width)] === PERIMETER_MARK)) unwall(i);
    }
    for (const i of keepOut) occupancy[i] = true;
    for (const o of openings) {
      for (const c of o.trail.flat()) occupancy[idx(c.x, c.y, width)] = true;
      for (const at of [o.arrival, o.landing]) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) if (inBounds(at.x + dx, at.y + dy, width, height)) occupancy[idx(at.x + dx, at.y + dy, width)] = true;
        }
      }
    }
    const border = placeForestBorder(biome, roomConfig, layers, occupancy, zones, keepOut, biomeGround);
    const plugs = (f) => [...openings.map((o) => rectPx(o.triggerAt(f))), ...guard];

    // Caps first, with the narrowest triggers; a wider trigger only if the caps can't shut it.
    const corridors = new Set(openings.flatMap((o) => [...o.reach]));
    // No cap in the band `sealRiver` closes for itself: a piece by the river would dry its water out.
    let escape = capBorderLeaks(roomConfig, layers, occupancy, zones, keepOut.union(new Set(sealedLater)), biomeGround, border, plugs(flank[0]), corridors);
    if (!escape) return { border, openings, flank: flank[0] };
    const leak = borderLeakTest(width, height, layers, zones, biomeGround);
    for (const f of flank.slice(1)) {
      escape = leak(plugs(f));
      if (!escape) return { border, openings, flank: f };
    }
    // Blame the corridor the box got out beside. One nowhere near any is the lattice's own leak, which
    // no bearing would fix.
    const distance = (o) => Math.min(...[...o.cells].map((i) => Math.max(Math.abs((i % width) - escape.x), Math.abs(Math.floor(i / width) - escape.y))));
    const culprit = openings.reduce((best, o, k) => (best < 0 || distance(o) < distance(openings[best]) ? k : best), -1);
    if (culprit < 0 || distance(openings[culprit]) > 2 * CONFIG.border.forest.depth) {
      throw new Error(`${mapId}: the forest border leaks — a player-sized box gets out to (${escape.x}, ${escape.y}). `
        + 'Raise border.forest.depth, or check the region\'s lattice (bands / shift) in border.forest.regions');
    }
    const { trigger } = CONFIG.border.forest.opening;
    if (openings[culprit].inset > trigger.inset) {
      cap[culprit] = openings[culprit].inset - 1;
      continue;
    }
    console.log(`  ${mapId}: the opening toward ${openings[culprit].destId} at ${openings[culprit].degrees}° leaks past its trigger `
      + `at (${escape.x}, ${escape.y}) — trying the next bearing`);
    skip[culprit]++;
    cap[culprit] = Infinity;
  }
}

/**
 * Dresses both flanks of every opening, right up to the corridor, from the mouth out to the end of
 * the ground — so a trail reads as a gap `width` tiles wide through a forest wall, inside the band and
 * past it. The cut is what needs it: a corridor drops every lattice cluster it touches, and across the
 * columns (an east or west side) that takes whole clusters out on both flanks, leaving a clearing.
 *
 * Every free cell within `opening.dressing.reach` tiles of a corridor is a candidate foot, bottom row
 * first: the first of a cluster of the border's families, a large, medium or small tree, or a bush of
 * its `edge` families (each variant hashed from the world tile) that fits whole is placed — every cell
 * free, on the ground fill, off every trail lane (the corridor's lanes beside the trail take trees) and
 * 2+ tiles off world water, every footprint
 * outside the playable area with ground all round it. Dressing only: it adds colliders and never takes
 * one away, so the seal `placeForestOpenings` proved still holds, and the corridor itself stays clear.
 * Past the band, the ground under it is planned as the band's is (`blocked`, `borderFloor`, a tile
 * round), so every footprint is on a full tile. Returns `{ placed, sheets }`.
 */
export function dressOpenings(roomConfig, openings, layers, occupancy, zones, biomeGround, plan) {
  const { width, height, globalX, globalY } = roomConfig;
  const { baseLayer, objectLayer } = layers;
  const { reach } = CONFIG.border.forest.opening.dressing;
  const lattice = BORDER_LATTICE[borderRegionOf(roomConfig)];
  const salt = lattice.salt + 5;
  const corridor = new Set(openings.flatMap((o) => [...o.cells].filter((i) => !o.beside.has(i))));
  const near = new Uint8Array(width * height);
  for (const i of corridor) {
    const x = i % width;
    const y = (i - x) / width;
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) if (inBounds(x + dx, y + dy, width, height)) near[idx(x + dx, y + dy, width)] = 1;
    }
  }
  const onBase = (x, y) => inBounds(x, y, width, height) && baseLayer[idx(x, y, width)] !== 0;
  const wet = (x, y) => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        if (inBounds(x + dx, y + dy, width, height) && biomeGround[idx(x + dx, y + dy, width)] === Material.WATER) return true;
      }
    }
    return false;
  };
  const groundAround = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!onBase(x + dx, y + dy)) return false;
    return true;
  };
  const clusters = OBJECTS_BY_ROLE[ObjectRole.CLUSTER].filter((o) => (lattice.families[o.family] ?? 0) > 0);
  const trees = (size) => lattice.edgePool.filter((o) => o.role === ObjectRole.TREE && o.size === size);
  const pools = [clusters, trees(TreeSize.LARGE), trees(TreeSize.MEDIUM), trees(TreeSize.SMALL),
    lattice.edgePool.filter((o) => o.family === Flora.BUSH)].filter((p) => p.length > 0);

  const placed = [];
  const sheets = new Set();
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!near[i] || corridor.has(i) || objectLayer[i] !== 0 || occupancy[i]) continue;
      for (const [k, pool] of pools.entries()) {
        const object = pool[Math.floor(cellHash(globalX + x, globalY + y, salt + k) * pool.length)];
        const cells = object.cells.map((c) => ({ x: x + c.dx, y: y + c.dy, gid: c.gid, blocks: c.blocks }));
        const fits = cells.every((c) => {
          if (!onBase(c.x, c.y)) return false;
          const ci = idx(c.x, c.y, width);
          if (!near[ci] || corridor.has(ci) || objectLayer[ci] !== 0 || occupancy[ci] || wet(c.x, c.y)) return false;
          return !c.blocks || (zones.distOut[ci] >= 1 && groundAround(c.x, c.y));
        });
        if (!fits) continue;
        for (const c of cells) {
          const ci = idx(c.x, c.y, width);
          objectLayer[ci] = c.gid;
          occupancy[ci] = true;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if (!onBase(c.x + dx, c.y + dy)) continue;
              const ni = idx(c.x + dx, c.y + dy, width);
              if (plan.floor[ni] === null) plan.blocked[ni] = 1;
              plan.borderFloor[ni] = 1;
            }
          }
        }
        placed.push({ object, x, y });
        sheets.add(object.sheet);
        break;
      }
    }
  }
  return { placed, sheets };
}

/**
 * Lays an opening's trail on the ground plan: `path.material` (or `desertMaterial`, where any of it is
 * desert) down each trail lane, stopping short of world water and at the end of the ground, as a
 * structure FLOOR — so the overlay's shape passes leave it alone, and the band's ban on patches does
 * not apply to it — with every other cell within a tile of it blocked, keeping other ground off it.
 * Returns `{ material, cells }`, `cells` the trail's cell indices (a `ContainerSite.TRAIL` reads them).
 */
export function planTrail(plan, opening, biomeGround, baseLayer, width, height, override = null) {
  const { material, desertMaterial } = CONFIG.border.forest.opening.path;
  const wet = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (inBounds(x + dx, y + dy, width, height) && biomeGround[idx(x + dx, y + dy, width)] === Material.WATER) return true;
      }
    }
    return false;
  };
  const cells = opening.trail.map((run) => {
    const kept = [];
    for (const c of run) {
      if (baseLayer[idx(c.x, c.y, width)] === 0 || wet(c.x, c.y)) {
        if (opening.uOf(c) > opening.edgeOf(c)) break;
        kept.length = 0;
        continue;
      }
      kept.push(c);
    }
    return kept;
  }).flat();
  // `override`: the area type's own trail material (`ground.trail`: a city's trails are paved).
  const chosen = cells.some((c) => plan.desert[idx(c.x, c.y, width)]) ? desertMaterial : override ?? material;
  const onTrail = new Set(cells.map((c) => idx(c.x, c.y, width)));
  for (const i of onTrail) {
    plan.floor[i] = chosen;
    plan.blocked[i] = 0;
  }
  for (const c of cells) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(c.x + dx, c.y + dy, width, height)) continue;
        const i = idx(c.x + dx, c.y + dy, width);
        if (!onTrail.has(i) && plan.floor[i] === null) plan.blocked[i] = 1;
      }
    }
  }
  return { material: chosen, cells: [...onTrail] };
}

/**
 * Records what the forest border needs of the ground: `blocked` (no dirt, gravel or water) over the
 * band and its crowns' reach, and `clearInside` tiles into the playable area, so no pond or patch can
 * touch a cluster; and `borderFloor`, forest floor over the band plus one tile all round, so every
 * footprint cell is a FULL tile of it (`Footing.FULL_GRASS`) whatever the region — a desert's sand
 * included, which keeps a tile of grass off it (`generateGroundUnderlay`).
 */
export function planBorderGround(plan, zones) {
  const { depth, clearInside } = CONFIG.border.forest;
  for (let i = 0; i < plan.blocked.length; i++) {
    const out = zones.distOut[i];
    const inside = zones.distIn[i];
    if ((out >= 1 && out <= depth + 3) || (out === 0 && inside <= clearInside)) plan.blocked[i] = 1;
    if ((out >= 1 && out <= depth + 1) || (out === 0 && inside <= 1)) plan.borderFloor[i] = 1;
  }
}
