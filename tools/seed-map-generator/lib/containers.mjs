// Containers: crates, barrels and boxes, placed against the walls of the structures a map has.

import { isWaterGid } from './tiles.mjs';
import { ContainerSite, ContainerType } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { CARDINAL_OFFSETS, idx, inBounds } from './grid.mjs';
import { OBJECT_CATALOGUE, PROP_CATALOGUE } from './biome-objects.mjs';

/**
 * ── Where a container goes ──────────────────────────────────────────────────
 * Somewhere a person would have put it: against the fence inside a pen, against the wall inside a
 * compound's yard or an indoor room, against a building's side or south wall outside it — never its
 * north wall, which the camera cannot see behind. Each `ContainerSite` turns one kind of STRUCTURE
 * RECORD into the cells against its wall, each with the `normal` pointing away from the wall, and
 * `CONFIG.containers.sites` says how many groups a structure gets and how long a group runs along it.
 * So the count follows the structures: a chunk with none gets only the `TRAIL` and `OPEN` allowance.
 * A `CONFIG.containers.northWallTypes` type (a 1x2 piece drawn up over the wall face) stands only in a
 * room, against a wall to its north; every other cell rolls its site's weights without it.
 *
 * ── What a container may never do ───────────────────────────────────────────
 * A container is solid (its box leaves 1 px a side of its cell, against a 12 px player), so each one
 * is a one-tile wall, and every placement is held to four rules, tile by tile on a walkability grid:
 *
 *  - **reachable**: its cell is in the flood from the map's middle (a chunk) or the spawn (a room),
 *    with every fence, door, sign and container already placed counted solid;
 *  - **cuts nothing**: its cell is a SIMPLE point — the walkable cells round it form one 4-connected
 *    piece within its 3x3 — so whatever route ran through it runs round it instead, and nothing it
 *    could strand (a door, a crate, the spawn) can be stranded;
 *  - **leaves a lane**: `lane` walkable tiles straight out from the wall past it, so it never narrows a
 *    gap between a wall and the next thing to a slot (an open-ground container needs its whole ring
 *    walkable instead);
 *  - **keeps off an approach**: a door's approach and apron, an opening's trigger and arrival, a
 *    compound's gate, a pen's gap and a room's pier gaps (`keepOut`).
 *
 * A tile walkable here is walkable for the player at pixel level too (every blocker stays inside its
 * own cell), and `verify-maps.mjs` checks the result in pixels anyway: every container reachable, the
 * route unchanged by them, no approach blocked, none against a building's north wall.
 *
 * Each map rolls its own seeded stream (`seedSalt`), and a container's id is `<map>_container_NNN` —
 * a namespace of its own, so the save state keyed by it moves only when containers do.
 */

const BLOCKING_OBJECT_GIDS = new Set([...OBJECT_CATALOGUE, ...PROP_CATALOGUE].flatMap((o) => o.cells.filter((c) => c.blocks).map((c) => c.gid)));
/** Every cell of a man-made prop, crown included: no container stands under one, or on a walk-through one (`lib/props.mjs`). */
const PROP_GIDS = new Set(PROP_CATALOGUE.flatMap((o) => o.cells.map((c) => c.gid)));
const OPEN_NORMAL = { dx: 0, dy: 0 };
const NORTH_WALL_TYPES = new Set(CONFIG.containers.northWallTypes);

/**
 * The container types drawn in four facings, by their frame prefix in the `loot-containers` atlas
 * (`<prefix>-<closed|open>-<facing>`) and how many `variations` they come in (`<prefix>-variation-<n>-…`).
 * The def draws variation 1 facing south; a container against a wall faces away from it, and one
 * whose `normal` points elsewhere or whose variation (a hash of its tile, so no roll moves) isn't the
 * first gets a `sprites` override. Barrels are round, drawn only facing south, so they are absent, as
 * are the north-wall-only types (always facing south); an open-ground container (no normal) faces south.
 */
const FACED_FRAMES = {
  [ContainerType.WOODEN_CRATE]: { prefix: 'wooden-crate', variations: 1 },
  [ContainerType.METAL_CRATE]: { prefix: 'metal-crate', variations: 1 },
  [ContainerType.METAL_BOX]: { prefix: 'metal-box', variations: 1 },
  [ContainerType.AMMO_CRATE_STACK]: { prefix: 'ammo-crate-stack', variations: 3 },
  [ContainerType.SUPPLY_CRATE_STACK]: { prefix: 'supply-crate-stack', variations: 3 },
  [ContainerType.TOOLBOX]: { prefix: 'toolbox', variations: 1 },
  [ContainerType.FIRST_AID_KIT]: { prefix: 'first-aid-kit', variations: 1 },
  [ContainerType.CARDBOARD_BOX_PILE]: { prefix: 'cardboard-box-pile', variations: 1 },
  [ContainerType.WOODEN_CHEST]: { prefix: 'wooden-chest', variations: 1 },
};

/** The facing a `normal` points: south for none, and for a wall to the north. */
function facingOf({ dx, dy }) {
  if (dx === 1) return 'east';
  if (dx === -1) return 'west';
  if (dy === -1) return 'north';
  return 'south';
}

/** The per-instance frames of a container at (x, y) facing along `normal`, or undefined when the def's do. */
function facedSprites(mapId, type, x, y, normal) {
  const art = FACED_FRAMES[type];
  if (!art) return undefined;
  const facing = facingOf(normal);
  const variation = 1 + (hashString(`${mapId}:${x},${y}`) % art.variations);
  if (facing === 'south' && variation === 1) return undefined;
  const name = art.variations > 1 ? `${art.prefix}-variation-${variation}` : art.prefix;
  return { intact: `${name}-closed-${facing}`, damaged: `${name}-open-${facing}` };
}

const rollInt = (roll, { min, max }) => min + Math.floor(roll() * (max - min + 1));

/** A key of `weights` (a `ContainerType` -> weight object), by one roll. */
function rollType(roll, weights) {
  const entries = Object.entries(weights);
  let r = roll() * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [type, w] of entries) {
    r -= w;
    if (r <= 0) return type;
  }
  return entries[entries.length - 1][0];
}

/** A stable 32-bit hash of a string (FNV-1a) — seeds a room's stream from its id. */
export function hashString(text) {
  let h = 0x811c9dc5;
  for (let k = 0; k < text.length; k++) h = Math.imul(h ^ text.charCodeAt(k), 0x01000193);
  return h >>> 0;
}

/** Tile flood over `walk` from `start`; 1 where reached. */
export function floodReach(walk, width, height, start) {
  const reach = new Uint8Array(width * height);
  if (start < 0 || !walk[start]) return reach;
  const queue = [start];
  reach[start] = 1;
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q];
    const x = i % width;
    const y = (i - x) / width;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      if (!inBounds(x + dx, y + dy, width, height)) continue;
      const n = idx(x + dx, y + dy, width);
      if (reach[n] || !walk[n]) continue;
      reach[n] = 1;
      queue.push(n);
    }
  }
  return reach;
}

/** Marks every cell within Chebyshev `r` of (x, y), or of the rectangle from (x, y) `w`×`h`. */
export function markAround(mask, width, height, x, y, r, w = 1, h = 1) {
  for (let yy = y - r; yy < y + h + r; yy++) {
    for (let xx = x - r; xx < x + w + r; xx++) if (inBounds(xx, yy, width, height)) mask[idx(xx, yy, width)] = 1;
  }
}

/** Every interactable's footprint — sized ones (an `area_exit`) by their own `width` / `height`. */
function forEachCell(it, fn) {
  for (let y = it.y; y < it.y + (it.height ?? 1); y++) for (let x = it.x; x < it.x + (it.width ?? 1); x++) fn(x, y);
}

/**
 * The approaches no container may stand on: below every door (`doorApproach` — a building's door
 * apron is inside it), round every threshold, trigger and arrival (`clearance`).
 */
export function markApproaches(keepOut, width, height, interactables) {
  const { doorApproach, clearance } = CONFIG.containers;
  for (const it of interactables) {
    if (!it.destination) continue;
    if (it.width || it.height || it.type === CONFIG.interiors.doorwayType) {
      markAround(keepOut, width, height, it.x, it.y, clearance, it.width ?? 1, it.height ?? 1);
    } else {
      for (let y = it.y - 1; y <= it.y + doorApproach.depth; y++) {
        for (let x = it.x - doorApproach.halfWidth; x <= it.x + doorApproach.halfWidth; x++) {
          if (inBounds(x, y, width, height)) keepOut[idx(x, y, width)] = 1;
        }
      }
    }
    if (it.arrival) markAround(keepOut, width, height, it.arrival.x, it.arrival.y, clearance);
  }
}

/**
 * The cells of a wall-backed site: every one of `cells` with a cardinal neighbour `isWall` says is
 * wall, once per such neighbour, its `normal` pointing away from it.
 */
function againstWall(cells, width, isWall) {
  const out = [];
  for (const i of cells) {
    const x = i % width;
    const y = (i - x) / width;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      if (isWall(x + dx, y + dy)) out.push({ x, y, normal: { dx: -dx, dy: -dy } });
    }
  }
  return out;
}

/**
 * The shared placer: owns the walkability grid and the four rules (see the file's docblock), and
 * fills each structure's candidates with groups. `walk` is updated as it places, so every later
 * container is held to the earlier ones.
 */
function createPlacer({ mapId, width, height, walk, canHold, keepOut, roll, interactables, occupancy, siteScale = {}, siteTypes = {}, northWall = false }) {
  const containerAt = new Uint8Array(width * height);
  const counts = Object.fromEntries(Object.values(ContainerSite).map((site) => [site, 0]));
  let serial = 1;
  const walkable = (x, y) => inBounds(x, y, width, height) && walk[idx(x, y, width)] === 1;

  /** Removing (x, y) from `walk` leaves its walkable neighbours one 4-connected piece within the 3x3. */
  const isSimplePoint = (x, y) => {
    // Ring order N, NE, E, SE, S, SW, W, NW: the edge cells are the even slots, and two consecutive
    // edges are joined round the corner between them when that corner is walkable.
    const ring = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]].map(([dx, dy]) => walkable(x + dx, y + dy));
    const parent = [0, 1, 2, 3];
    const find = (a) => (parent[a] === a ? a : (parent[a] = find(parent[a])));
    for (let e = 0; e < 4; e++) {
      const next = (e + 1) % 4;
      if (ring[e * 2] && ring[next * 2] && ring[e * 2 + 1]) parent[find(e)] = find(next);
    }
    const roots = new Set();
    for (let e = 0; e < 4; e++) if (ring[e * 2]) roots.add(find(e));
    return roots.size === 1;
  };

  /** Whether a container may stand at `cell` now; `group` is the run it would extend, which may touch it. */
  const fits = (cell, lane, group) => {
    const { x, y, normal } = cell;
    if (!inBounds(x, y, width, height)) return false;
    const i = idx(x, y, width);
    if (!walk[i] || keepOut[i] || !canHold(i)) return false;
    // `groupSpacing` free tiles from every other group.
    const { groupSpacing } = CONFIG.containers;
    for (let dy = -groupSpacing; dy <= groupSpacing; dy++) {
      for (let dx = -groupSpacing; dx <= groupSpacing; dx++) {
        if (!inBounds(x + dx, y + dy, width, height)) continue;
        const n = idx(x + dx, y + dy, width);
        if (containerAt[n] && !group.includes(n)) return false;
      }
    }
    if (normal.dx === 0 && normal.dy === 0) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx || dy) && !walkable(x + dx, y + dy)
            && !(inBounds(x + dx, y + dy, width, height) && group.includes(idx(x + dx, y + dy, width)))) return false;
        }
      }
    }
    for (let k = 1; k <= lane; k++) if (!walkable(x + normal.dx * k, y + normal.dy * k)) return false;
    return isSimplePoint(x, y);
  };

  /** `weights` at a cell facing `normal`: the north-wall-only types only where `northWall` allows them and the wall is north. */
  const weightsAt = (weights, normal) => (northWall && normal.dx === 0 && normal.dy === 1
    ? weights
    : Object.fromEntries(Object.entries(weights).filter(([type]) => !NORTH_WALL_TYPES.has(type))));

  const place = ({ x, y, normal }, site, type) => {
    const i = idx(x, y, width);
    walk[i] = 0;
    containerAt[i] = 1;
    if (occupancy) occupancy[i] = true;
    const sprites = facedSprites(mapId, type, x, y, normal);
    interactables.push({ id: `${mapId}_container_${String(serial++).padStart(3, '0')}`, type, x, y, ...(sprites && { sprites }) });
    counts[site]++;
  };

  /**
   * One structure's turn: at `chance` (times the area type's factor for the site), `groups` runs of `groupSize` containers, each starting on a
   * shuffled candidate and carried on along the wall (perpendicular to its normal) while the cells
   * stay candidates against the same wall. A run that can't be carried on stops short.
   */
  const fill = (site, candidates) => {
    const cfg = CONFIG.containers.sites[site];
    const types = siteTypes[site] ? { ...cfg.types, ...siteTypes[site] } : cfg.types;
    if (candidates.length === 0 || roll() >= cfg.chance * (siteScale[site] ?? 1)) return;
    const key = (x, y, normal) => `${x},${y},${normal.dx},${normal.dy}`;
    const offered = new Set(candidates.map((c) => key(c.x, c.y, c.normal)));
    let order = candidates.slice();
    if (order.some((c) => c.weight !== undefined)) {
      // A weighted shuffle (a room's `zoneWeights`): heavier candidates tend to come first, weight 0 never.
      order = order.filter((c) => (c.weight ?? 1) > 0)
        .map((c) => ({ c, k: roll() ** (1 / (c.weight ?? 1)) })).sort((a, b) => b.k - a.k).map(({ c }) => c);
    } else {
      for (let k = order.length - 1; k > 0; k--) {
        const j = Math.floor(roll() * (k + 1));
        [order[k], order[j]] = [order[j], order[k]];
      }
    }
    const groups = rollInt(roll, cfg.groups);
    let next = 0;
    for (let g = 0; g < groups; g++) {
      const size = rollInt(roll, cfg.groupSize);
      for (; next < order.length; next++) {
        const anchor = order[next];
        if (!fits(anchor, cfg.lane, [])) continue;
        const group = [idx(anchor.x, anchor.y, width)];
        place(anchor, site, rollType(roll, weightsAt(anchor.types ? { ...types, ...anchor.types } : types, anchor.normal)));
        // Along the wall; an open-ground run goes east.
        const along = anchor.normal.dx !== 0 ? { dx: 0, dy: 1 } : { dx: 1, dy: 0 };
        for (let k = 1; k < size; k++) {
          const cell = { x: anchor.x + along.dx * k, y: anchor.y + along.dy * k, normal: anchor.normal };
          if (!offered.has(key(cell.x, cell.y, cell.normal))) break;
          if (!fits(cell, cfg.lane, group)) break;
          group.push(idx(cell.x, cell.y, width));
          place(cell, site, rollType(roll, weightsAt(anchor.types ? { ...types, ...anchor.types } : types, cell.normal)));
        }
        next++;
        break;
      }
    }
  };

  return { fill, counts };
}

/**
 * The containers of one overworld chunk, from the structures it has. Runs after every structure, the
 * finished water and `markUnreachableOccupied`, and before signs, the spawn, the boss and the biome's
 * objects — which all keep clear of what it places (it marks `occupancy`). Appends to `interactables`
 * and returns the count per `ContainerSite`.
 *
 * `structures` is the records the structural passes leave (the chunk's area type decides which exist):
 *  - `pens`: `{ x, y, w, h, gap }` — the fence ring runs (x, y)..(x + w, y + h), `gap` its open cell;
 *  - `compounds`: `{ yard, wall, gaps }` — cell indices of the courtyard, the wall and the gates (and a
 *    district's `containerTypes`, per `ContainerType`, over the `COMPOUND` site's weights);
 *  - `buildings`: `{ x, y, side, depth }` — the shell, `depth` rows tall with a second storey;
 *  - `trails`: one array of cell indices per forest opening's trail.
 *
 * A building's spacing ring is occupied by `placeBuildings` to keep the next building off, so a cell
 * in one may still hold a building's container: nothing else can have claimed it but water and the
 * unreachable sweep, and both are tested here directly.
 *
 * `siteScale` is the area type's `containers`: a factor per `ContainerSite` on its `chance`; `siteTypes`
 * the room's `containerTypes`: per `ContainerSite`, type weights added to (or overriding) the site's.
 */
export function placeChunkContainers({ mapId, roomIdx, width, height, interior, layers, occupancy, interactables, structures, siteScale, siteTypes }) {
  const { baseLayer, overlayLayer, decorLayer, objectLayer, structureLayer } = layers;
  const { pens, compounds, buildings, trails } = structures;
  const n = width * height;

  const blocker = new Uint8Array(n);
  for (const it of interactables) {
    if (it.width || it.height || it.type === CONFIG.interiors.doorwayType) continue; // walked onto, not into
    forEachCell(it, (x, y) => { if (inBounds(x, y, width, height)) blocker[idx(x, y, width)] = 1; });
  }
  const walk = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    walk[i] = interior.mask[i] === 1 && baseLayer[i] !== 0 && structureLayer[i] === 0 && !isWaterGid(overlayLayer[i])
      && !BLOCKING_OBJECT_GIDS.has(objectLayer[i]) && !blocker[i] ? 1 : 0;
  }

  // From the free cell nearest the map's middle — where `markUnreachableOccupied` and the spawn search start.
  let start = -1;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    if (!walk[i] || occupancy[i]) continue;
    const x = i % width;
    const d = (x - width / 2) ** 2 + ((i - x) / width - height / 2) ** 2;
    if (d < best) { best = d; start = i; }
  }
  const reach = floodReach(walk, width, height, start);

  const spacingRing = new Uint8Array(n);
  const { spacing } = CONFIG.buildings;
  for (const b of buildings) {
    markAround(spacingRing, width, height, b.x, b.y, spacing, b.side, b.depth);
  }
  const canHold = (i) => reach[i] === 1 && (!occupancy[i] || spacingRing[i] === 1) && !PROP_GIDS.has(objectLayer[i]) && !PROP_GIDS.has(decorLayer[i]);

  const keepOut = new Uint8Array(n);
  markApproaches(keepOut, width, height, interactables);
  const { clearance } = CONFIG.containers;
  for (const c of compounds) {
    for (const g of c.gaps) markAround(keepOut, width, height, g % width, Math.floor(g / width), clearance);
  }
  for (const p of pens) markAround(keepOut, width, height, p.gap.x, p.gap.y, 1);

  const roll = createRng(rngSeed ^ Math.imul(roomIdx + 1, 0x85EBCA77) ^ CONFIG.containers.seedSalt);
  const { fill, counts } = createPlacer({ mapId, width, height, walk, canHold, keepOut, roll, interactables, occupancy, siteScale, siteTypes });

  for (const p of pens) {
    const inner = [];
    for (let y = p.y + 1; y < p.y + p.h; y++) for (let x = p.x + 1; x < p.x + p.w; x++) inner.push(idx(x, y, width));
    const isFence = (x, y) => x >= p.x && x <= p.x + p.w && y >= p.y && y <= p.y + p.h
      && (x === p.x || x === p.x + p.w || y === p.y || y === p.y + p.h);
    fill(ContainerSite.PEN, againstWall(inner, width, isFence));
  }
  for (const c of compounds) {
    const wall = new Set(c.wall);
    const sites = againstWall(c.yard, width, (x, y) => inBounds(x, y, width, height) && wall.has(idx(x, y, width)));
    // A district's `containerTypes` (the junkyard's toolboxes) weigh in over the site's own.
    fill(ContainerSite.COMPOUND, c.containerTypes ? sites.map((s) => ({ ...s, types: c.containerTypes })) : sites);
  }
  for (const b of buildings) {
    const sides = [];
    // From the second row down: beside the roof's north edge would read as round the back.
    for (let y = b.y + 1; y < b.y + b.depth; y++) {
      sides.push({ x: b.x - 1, y, normal: { dx: -1, dy: 0 } }, { x: b.x + b.side, y, normal: { dx: 1, dy: 0 } });
    }
    fill(ContainerSite.BUILDING_SIDE, sides);
  }
  for (const b of buildings) {
    const south = [];
    for (let x = b.x; x < b.x + b.side; x++) south.push({ x, y: b.y + b.depth, normal: { dx: 0, dy: 1 } });
    fill(ContainerSite.BUILDING_SOUTH, south);
  }
  const { trailReach } = CONFIG.containers;
  for (const trail of trails) {
    const onTrail = new Set(trail);
    const near = new Set();
    for (const t of trail) {
      const tx = t % width;
      const ty = (t - tx) / width;
      for (let dy = -trailReach; dy <= trailReach; dy++) {
        for (let dx = -trailReach; dx <= trailReach; dx++) {
          if (!inBounds(tx + dx, ty + dy, width, height)) continue;
          const i = idx(tx + dx, ty + dy, width);
          if (interior.mask[i] && !onTrail.has(i)) near.add(i);
        }
      }
    }
    fill(ContainerSite.TRAIL, [...near].sort((a, b) => a - b).map((i) => ({ x: i % width, y: Math.floor(i / width), normal: OPEN_NORMAL })));
  }
  const open = [];
  for (let i = 0; i < n; i++) if (walk[i] && canHold(i) && !occupancy[i]) open.push({ x: i % width, y: Math.floor(i / width), normal: OPEN_NORMAL });
  fill(ContainerSite.OPEN, open);

  return counts;
}

/**
 * The containers of one indoor room — `INTERIOR_WALL` only: against the perimeter, a pier or a
 * partition (`isWall`; a free-standing column is not a wall), off the doors' approaches, the threshold,
 * the `passages` (the pier gaps and the side room's doorway, as cells) and the spawn. Runs once the
 * layout and the spawn are fixed; appends to `interactables` and returns the count per site.
 * `siteScale` / `siteTypes` as for a chunk (an authored room's `containers` / `containerTypes`).
 * Opt-in per zone (a house kind's `containerZones` / `containerZoneTypes`, by `zoneOf` the floor cell's
 * zone): a weight on how early its wall cells are tried (0 never, unlisted 1), and type weights over the site's.
 */
export function placeRoomContainers({ mapId, width, height, baseLayer, structureLayer, interactables, spawn, passages, isWall, siteScale, siteTypes, zoneOf, zoneWeights, zoneTypes }) {
  const n = width * height;
  const blocker = new Uint8Array(n);
  for (const it of interactables) if (it.type !== CONFIG.interiors.doorwayType) blocker[idx(it.x, it.y, width)] = 1;
  const walk = new Uint8Array(n);
  for (let i = 0; i < n; i++) walk[i] = baseLayer[i] !== 0 && structureLayer[i] === 0 && !blocker[i] ? 1 : 0;
  const reach = floodReach(walk, width, height, idx(spawn.x, spawn.y, width));

  const keepOut = new Uint8Array(n);
  markApproaches(keepOut, width, height, interactables);
  for (const i of passages) markAround(keepOut, width, height, i % width, Math.floor(i / width), 1);
  markAround(keepOut, width, height, spawn.x, spawn.y, 1);

  const roll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.containers.seedSalt);
  const { fill, counts } = createPlacer({ mapId, width, height, walk, canHold: (i) => reach[i] === 1, keepOut, roll, interactables, occupancy: null, siteScale, siteTypes, northWall: true });

  const floor = [];
  for (let i = 0; i < n; i++) if (walk[i]) floor.push(i);
  let candidates = againstWall(floor, width, (x, y) => inBounds(x, y, width, height) && isWall(x, y));
  if (zoneOf && (zoneWeights || zoneTypes)) {
    candidates = candidates.map((c) => {
      const zone = zoneOf(idx(c.x, c.y, width));
      return { ...c, weight: zoneWeights?.[zone] ?? 1, ...(zoneTypes?.[zone] && { types: zoneTypes[zone] }) };
    });
  }
  fill(ContainerSite.INTERIOR_WALL, candidates);
  return counts;
}
