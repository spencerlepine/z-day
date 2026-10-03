// Props: man-made tile scenery (shipping containers, and the street, junk and military props after
// them), placed against the structures a chunk has and beside its paths. Data in `CONFIG.props`.

import { isWaterGid } from './tiles.mjs';
import { Footing, PropAnchor } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { CARDINAL_OFFSETS, idx, inBounds } from './grid.mjs';
import { cellFooting, OBJECT_CATALOGUE, PROP_CATALOGUE } from './biome-objects.mjs';
import { floodReach, hashString, markAround, markApproaches } from './containers.mjs';

/**
 * ── What a prop is ──────────────────────────────────────────────────────────
 * An object-sheet object like a tree: a w×h rectangle of cells on the `objects` layer, its collider
 * only on its FOOTPRINT (the cells its box covers — a container's body on the ground), every other
 * cell a crown the player walks behind. Not an interactable: it can't be smashed or looted, so it is
 * tile art and nothing else. Which objects exist is read off the sheets (`PROP_CATALOGUE`), so a new
 * prop is a sheet plus a `CONFIG.props.families` entry — no code here.
 *
 * ── Where it goes ───────────────────────────────────────────────────────────
 * Each `PropAnchor` turns one kind of structure record (or the painted paths) into candidate cells
 * with a `normal` pointing away from what the prop stands against, exactly as the container sites
 * do. A wall anchor places the footprint FLUSH: its edge on the wall side lies along the wall, every
 * cell of that edge touching it — so a container lies along a warehouse's flank instead of poking
 * past its corner. An open anchor (`PATH`, `OPEN`) needs clear ground all round instead. A group's
 * kin follow along the wall (east on open ground), `groupGap` tiles apart, each a fresh object of the
 * family, until one doesn't fit.
 *
 * ── What a prop may never do ────────────────────────────────────────────────
 *  - **cut the route**: its footprint is taken out of a tile flood from the map's middle and every cell
 *    reached before must still be reached (bar the footprint) — so it can't strand a door, a crate
 *    yet to come, the spawn or the boss, whatever its size;
 *  - **squeeze a slot**: the ring of cells round its footprint stays walkable (the wall it stands
 *    against, and its own group's kin, excepted);
 *  - **stand on an approach**: a door's approach, an opening's trigger and arrival, a compound's gate,
 *    a pen's gap (`containers.doorApproach` / `clearance`), or `spawnClearance` round the map's middle;
 *  - **overlap anything**: every cell, crown included, is on dry, free ground inside the ring — no
 *    wall, water, object, interactable or earlier prop — and `spacing` tiles from any other group;
 *  - **stand on the wrong ground**: every footprint cell has one of the family's `footings`.
 *
 * Each family rolls its own seeded stream per chunk (`seedSalt`, the room index and its `name`), so a
 * new family moves no earlier one's rolls (only, possibly, the spots it then finds taken). Everything
 * after this pass — containers, signs, spawn, boss, biome objects — keeps off what it places through
 * `occupancy`, and the containers also never stand under a crown (`PROP_GIDS` in `containers.mjs`).
 */

const BLOCKING_OBJECT_GIDS = new Set([...OBJECT_CATALOGUE, ...PROP_CATALOGUE].flatMap((o) => o.cells.filter((c) => c.blocks).map((c) => c.gid)));
const OPEN_NORMAL = { dx: 0, dy: 0 };
const PROPS_BY_FAMILY = Object.fromEntries(CONFIG.props.families.map((f) => [f.name, PROP_CATALOGUE.filter((o) => o.family === f.name)]));

// Fail at load on a family that names nothing real, so a typo can't silently place nothing.
{
  const roomNames = new Set(CONFIG.rooms.map((r) => r.name));
  const anchors = new Set(Object.values(PropAnchor));
  const footings = new Set(Object.values(Footing));
  for (const f of CONFIG.props.families) {
    if (PROPS_BY_FAMILY[f.name].length === 0) throw new Error(`props.families.${f.name}: no object of ${f.sheet} matches ${f.match}`);
    for (const room of f.where.rooms ?? []) if (!roomNames.has(room)) throw new Error(`props.families.${f.name}: no room named "${room}"`);
    for (const a of Object.keys(f.anchors)) if (!anchors.has(a)) throw new Error(`props.families.${f.name}: "${a}" is not a PropAnchor`);
    for (const ft of f.footings) if (!footings.has(ft) || ft === Footing.WATER) throw new Error(`props.families.${f.name}: footing "${ft}" — a dry Footing only`);
  }
}

/** Whether a family's `where` takes this chunk: every key it gives must list the room's value. */
function appliesTo(where, room) {
  return (!where.rooms || where.rooms.includes(room.name))
    && (!where.regions || where.regions.includes(room.region))
    && (!where.areas || where.areas.includes(room.area));
}

/** The keys of `weights` in a weighted random order (each pick without replacement). */
function weightedOrder(roll, weights) {
  const left = Object.entries(weights).filter(([, w]) => w > 0);
  const out = [];
  while (left.length) {
    let r = roll() * left.reduce((sum, [, w]) => sum + w, 0);
    let k = 0;
    while (k < left.length - 1 && (r -= left[k][1]) > 0) k++;
    out.push(left.splice(k, 1)[0][0]);
  }
  return out;
}

function shuffled(roll, items) {
  const out = items.slice();
  for (let k = out.length - 1; k > 0; k--) {
    const j = Math.floor(roll() * (k + 1));
    [out[k], out[j]] = [out[j], out[k]];
  }
  return out;
}

/** The bounding box of an object's footprint cells, in offsets from its foot. */
function footprintBox(object) {
  const feet = object.cells.filter((c) => c.blocks);
  const minDx = Math.min(...feet.map((c) => c.dx));
  const minDy = Math.min(...feet.map((c) => c.dy));
  return { minDx, minDy, w: Math.max(...feet.map((c) => c.dx)) - minDx + 1, h: Math.max(...feet.map((c) => c.dy)) - minDy + 1 };
}

/**
 * The man-made props of one overworld chunk (`CONFIG.props`). Runs after every structure, the
 * finished water and `markUnreachableOccupied`, and before the containers (see the docblock above).
 * Writes `objects` (clearing `ground-decor` under it), marks `occupancy`, and returns
 * `{ placed, sheets }`: the count per family and the sheets drawn from (the chunk lists those in
 * `tilesets`).
 *
 * `structures` are the structural passes' records: `compounds` (`{ yard, wall, gaps }`), `buildings`
 * (`{ x, y, side, depth }`), `pens` (`{ gap }`, kept clear only), `trails` (cell-index arrays) and
 * `path` (the plan's `path` mask) — the last two are what `PropAnchor.PATH` stands beside.
 */
export function placeChunkProps({ mapId, roomIdx, room, width, height, interior, layers, occupancy, interactables, structures }) {
  const placed = {};
  const sheets = new Set();
  const families = CONFIG.props.families.filter((f) => appliesTo(f.where, room));
  if (families.length === 0) return { placed, sheets };

  const { baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer } = layers;
  const { compounds, buildings, pens, trails, path } = structures;
  const n = width * height;

  // Every interactable's cells; `blocker` only the ones walked into rather than onto.
  const interactableAt = new Uint8Array(n);
  const blocker = new Uint8Array(n);
  for (const it of interactables) {
    const walkedOnto = Boolean(it.width || it.height || it.type === CONFIG.interiors.doorwayType);
    for (let y = it.y; y < it.y + (it.height ?? 1); y++) {
      for (let x = it.x; x < it.x + (it.width ?? 1); x++) {
        if (!inBounds(x, y, width, height)) continue;
        interactableAt[idx(x, y, width)] = 1;
        if (!walkedOnto) blocker[idx(x, y, width)] = 1;
      }
    }
  }
  const dryFree = (i) => interior.mask[i] === 1 && baseLayer[i] !== 0 && structureLayer[i] === 0 && !isWaterGid(overlayLayer[i]);
  const walk = new Uint8Array(n);
  for (let i = 0; i < n; i++) walk[i] = dryFree(i) && !BLOCKING_OBJECT_GIDS.has(objectLayer[i]) && !blocker[i] ? 1 : 0;

  // From the free cell nearest the map's middle — where the containers' flood and the spawn search start.
  let start = -1;
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    if (!walk[i] || occupancy[i]) continue;
    const x = i % width;
    const d = (x - width / 2) ** 2 + ((i - x) / width - height / 2) ** 2;
    if (d < best) { best = d; start = i; }
  }
  if (start < 0) return { placed, sheets };
  let reach = floodReach(walk, width, height, start);
  let reached = reach.reduce((a, b) => a + b, 0);

  // A building's spacing ring is occupied only to keep the next building off: a prop may stand in it.
  const spacingRing = new Uint8Array(n);
  for (const b of buildings) markAround(spacingRing, width, height, b.x, b.y, CONFIG.buildings.spacing, b.side, b.depth);
  const keepOut = new Uint8Array(n);
  markApproaches(keepOut, width, height, interactables);
  const { clearance } = CONFIG.containers;
  for (const c of compounds) for (const g of c.gaps) markAround(keepOut, width, height, g % width, Math.floor(g / width), clearance);
  for (const p of pens) markAround(keepOut, width, height, p.gap.x, p.gap.y, 1);
  const { spawnClearance } = CONFIG.props;
  markAround(keepOut, width, height, Math.floor(width / 2), Math.floor(height / 2), spawnClearance);

  // Group id per prop cell (1-based), so kin may touch while other groups keep `spacing`.
  const propAt = new Int32Array(n);
  let groupSerial = 0;

  const pathCells = new Uint8Array(n);
  for (let i = 0; i < n; i++) if (path[i] && overlayLayer[i] !== 0 && !isWaterGid(overlayLayer[i])) pathCells[i] = 1;
  for (const trail of trails) for (const i of trail) pathCells[i] = 1;

  /** Each anchor's candidates: `{ x, y, normal }` plus the anchor's `isWall` (null for an open anchor). */
  const againstWall = (cells, isWall) => {
    const out = [];
    for (const i of cells) {
      const x = i % width;
      const y = (i - x) / width;
      for (const { dx, dy } of CARDINAL_OFFSETS) if (isWall(x + dx, y + dy)) out.push({ x, y, normal: { dx: -dx, dy: -dy }, isWall });
    }
    return out;
  };
  const inRect = (b) => (x, y) => x >= b.x && x < b.x + b.side && y >= b.y && y < b.y + b.depth;
  const anchorCandidates = {
    [PropAnchor.BUILDING_SIDE]: () => buildings.flatMap((b) => {
      const out = [];
      // From the second row down: beside the roof's north edge would read as round the back.
      for (let y = b.y + 1; y < b.y + b.depth; y++) {
        out.push({ x: b.x - 1, y, normal: { dx: -1, dy: 0 }, isWall: inRect(b) }, { x: b.x + b.side, y, normal: { dx: 1, dy: 0 }, isWall: inRect(b) });
      }
      return out;
    }),
    [PropAnchor.BUILDING_SOUTH]: () => buildings.flatMap((b) => {
      const out = [];
      for (let x = b.x; x < b.x + b.side; x++) out.push({ x, y: b.y + b.depth, normal: { dx: 0, dy: 1 }, isWall: inRect(b) });
      return out;
    }),
    [PropAnchor.COMPOUND]: () => compounds.flatMap((c) => {
      const wall = new Set(c.wall);
      return againstWall(c.yard, (x, y) => inBounds(x, y, width, height) && wall.has(idx(x, y, width)));
    }),
    [PropAnchor.PATH]: () => {
      const out = [];
      for (let i = 0; i < n; i++) {
        if (pathCells[i] || !walk[i]) continue;
        const x = i % width;
        const y = (i - x) / width;
        if (CARDINAL_OFFSETS.some(({ dx, dy }) => inBounds(x + dx, y + dy, width, height) && pathCells[idx(x + dx, y + dy, width)])) {
          out.push({ x, y, normal: OPEN_NORMAL, isWall: null, avoid: pathCells });
        }
      }
      return out;
    },
    [PropAnchor.OPEN]: () => {
      const out = [];
      for (let i = 0; i < n; i++) if (walk[i]) out.push({ x: i % width, y: Math.floor(i / width), normal: OPEN_NORMAL, isWall: null });
      return out;
    },
  };

  /**
   * Places `object` with its footprint flush against `cand` (see the docblock) if every rule holds,
   * for group `group` of `family`; returns the footprint box placed, or null.
   */
  const tryPlace = (family, object, cand, group) => {
    const fp = footprintBox(object);
    const { normal, isWall } = cand;
    const fx0 = normal.dx === -1 ? cand.x - fp.w + 1 : cand.x;
    const fy0 = normal.dy === -1 ? cand.y - fp.h + 1 : cand.y;
    const footX = fx0 - fp.minDx;
    const footY = fy0 - fp.minDy;
    const cells = object.cells.map((c) => ({ x: footX + c.dx, y: footY + c.dy, gid: c.gid, blocks: c.blocks }));
    const wallAt = (x, y) => isWall !== null && isWall(x, y);
    const avoided = (i) => cand.avoid?.[i] === 1;

    for (const c of cells) {
      if (!inBounds(c.x, c.y, width, height)) return null;
      const i = idx(c.x, c.y, width);
      if (!dryFree(i) || objectLayer[i] !== 0 || interactableAt[i] || keepOut[i] || propAt[i] || wallAt(c.x, c.y) || avoided(i)) return null;
      if (occupancy[i] && !spacingRing[i]) return null;
      if (c.blocks && (!walk[i] || !reach[i] || !family.footings.includes(cellFooting(baseLayer[i], overlayLayer[i], underlayLayer[i])))) return null;
    }
    // Flush: every footprint cell on the wall side touches the wall.
    if (isWall !== null) {
      for (const c of cells) {
        if (!c.blocks) continue;
        const onEdge = (normal.dx === 1 && c.x === fx0) || (normal.dx === -1 && c.x === fx0 + fp.w - 1)
          || (normal.dy === 1 && c.y === fy0) || (normal.dy === -1 && c.y === fy0 + fp.h - 1);
        if (onEdge && !isWall(c.x - normal.dx, c.y - normal.dy)) return null;
      }
    }
    // `spacing` from every other group, crown cells included.
    const { spacing } = family;
    for (const c of cells) {
      for (let dy = -spacing; dy <= spacing; dy++) {
        for (let dx = -spacing; dx <= spacing; dx++) {
          if (!inBounds(c.x + dx, c.y + dy, width, height)) continue;
          const g = propAt[idx(c.x + dx, c.y + dy, width)];
          if (g && g !== group) return null;
        }
      }
    }
    // The ring round the footprint: walkable, or the wall it stands against, or its own kin.
    for (let y = fy0 - 1; y <= fy0 + fp.h; y++) {
      for (let x = fx0 - 1; x <= fx0 + fp.w; x++) {
        if (x >= fx0 && x < fx0 + fp.w && y >= fy0 && y < fy0 + fp.h) continue;
        if (!inBounds(x, y, width, height)) return null;
        const i = idx(x, y, width);
        if (!walk[i] && !wallAt(x, y) && propAt[i] !== group) return null;
      }
    }
    // The route: nothing reached before may be cut off.
    const feet = cells.filter((c) => c.blocks).map((c) => idx(c.x, c.y, width));
    for (const i of feet) walk[i] = 0;
    const after = floodReach(walk, width, height, start);
    const count = after.reduce((a, b) => a + b, 0);
    if (count !== reached - feet.length) {
      for (const i of feet) walk[i] = 1;
      return null;
    }
    reach = after;
    reached = count;
    for (const c of cells) {
      const i = idx(c.x, c.y, width);
      objectLayer[i] = c.gid;
      decorLayer[i] = 0;
      occupancy[i] = true;
      propAt[i] = group;
    }
    placed[family.name] = (placed[family.name] ?? 0) + 1;
    sheets.add(object.sheet);
    return { x: fx0, y: fy0, w: fp.w, h: fp.h };
  };

  for (const family of families) {
    const roll = createRng(rngSeed ^ Math.imul(roomIdx + 1, 0x85EBCA77) ^ CONFIG.props.seedSalt ^ hashString(family.name));
    const objects = PROPS_BY_FAMILY[family.name];
    const candidatesOf = {};
    const groups = family.groups.min + Math.floor(roll() * (family.groups.max - family.groups.min + 1));
    for (let g = 0; g < groups; g++) {
      const size = family.groupSize.min + Math.floor(roll() * (family.groupSize.max - family.groupSize.min + 1));
      const group = ++groupSerial;
      let first = null;
      for (const anchor of weightedOrder(roll, family.anchors)) {
        candidatesOf[anchor] ??= shuffled(roll, anchorCandidates[anchor]());
        for (const cand of candidatesOf[anchor]) {
          for (const object of shuffled(roll, objects)) {
            const box = tryPlace(family, object, cand, group);
            if (box) { first = { cand, box }; break; }
          }
          if (first) break;
        }
        if (first) break;
      }
      if (!first) break; // No spot left for a group: the rest won't find one either.
      // Kin: along the wall (down a side wall, east along a south or north one; east on open ground).
      let { cand, box } = first;
      for (let k = 1; k < size; k++) {
        const next = cand.normal.dx !== 0
          ? { ...cand, y: box.y + box.h + family.groupGap }
          : { ...cand, x: box.x + box.w + family.groupGap };
        let kin = null;
        for (const object of shuffled(roll, objects)) {
          kin = tryPlace(family, object, next, group);
          if (kin) break;
        }
        if (!kin) break;
        cand = next;
        box = kin;
      }
    }
  }
  console.log(`  ${mapId}: props — ${Object.entries(placed).map(([name, k]) => `${k} ${name}`).join(', ') || 'none'}`);
  return { placed, sheets };
}
