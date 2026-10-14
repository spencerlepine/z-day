// Props: man-made tile scenery (shipping containers, and the street, junk and military props after
// them), placed against the structures a chunk has and beside its paths. Data in `CONFIG.props`.

import { isWaterGid } from './tiles.mjs';
import { DeckPiece, EmplacementShape, FencePiece, Footing, PropAnchor, WallGapPiece, WallPiece } from './vocabulary.mjs';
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
 * ── Afloat props (`footings: [Footing.WATER]`) ───────────────────────────────
 * A family whose only footing is water (a half-sunk boat) places collider-less objects on
 * `ground-decor` over bare water, at `PropAnchor.WATER_EDGE` only: flush against reached dry land,
 * so it is seen from the bank. Water is occupied and never walked, so for it "dry, free and reached"
 * reads "bare water", and its ring may be water or walkable ground; every other rule holds.
 *
 * ── Fenced yards (`PropAnchor.YARD`) ─────────────────────────────────────────
 * A `yard` family places a RUN of 1x1 fence pieces rather than one object: a U from beside a
 * building's south-west corner down `depth` rows, east along a row below its door approach and back
 * up beside its south-east corner, closed by the building's own wall. The gate is a broken gap in
 * line with the door (mid-run for a house with no door; the family's `yard.gate` piece, if it names
 * one, else a broken gap); `brokenChance` of the other straights are
 * broken gaps too. The run keeps the rules above bar the ring (a 20-cell run may touch a bin) —
 * dry, free, footed ground, off every approach and path (the gate excepted), and the route: the yard
 * stays reached through its gate, whose step in and out must be open — and every cell of it, and the
 * ground round the gate, is marked occupied so nothing after stands in a gap. A broken gap has no collider, so it is drawn on `ground-decor`.
 *
 * ── Emplacements (`emplacement` block) ──────────────────────────────────────
 * A family with an `emplacement` block places, per group, a RUN of 1x1 `WallPiece`s rather than one
 * object — a sandbag line, L or U (`EmplacementShape`) — at the family's ordinary anchor candidates.
 * Its front run is centred on the candidate and faces away from what the candidate stands beside (a
 * path), else a random way; flanks run back from the front's ends, and the far side stays open. Each
 * cell's piece follows from its run neighbours (`WallPiece`). It keeps every rule of a single prop,
 * applied to the whole run: the ring round every run cell walkable (the open U inside included),
 * `spacing` from other groups, and the route. With `gapChance`, that share of its straights become
 * walk-through gaps (`WallGapPiece`, on `ground-decor`) whose run neighbours then take end caps; a
 * gap only stands where every piece beside it still has a run neighbour, and its step in and out lie in
 * the walkable ring. The ground round each gap is marked occupied, as a yard's gate is, so nothing
 * after stands in it.
 *
 * Both run kinds share one check-and-commit (`tryRun`): only how the cells are laid out differs.
 *
 * ── Docks (`deck` block) ────────────────────────────────────────────────────
 * An afloat family with a `deck` block lays, per group, a RUN of 1x1 `DeckPiece`s straight out from a
 * `PropAnchor.WATER_EDGE` candidate (bare water flush against reached dry land) along its normal, into
 * the water: `length` cells, straights (`brokenChance` of the inner ones broken), an end cap at the
 * tip. With `turn`, `chance` of the docks are an L instead: `first` cells out, a corner turning to a
 * rolled side (the other side, then the straight run, where it doesn't fit), then `second` cells on to
 * the end cap. Each cell's piece follows from its run neighbours, the shore counting as one
 * (`DECK_PIECE_BY_JOIN`). Deck pieces are walkable over water in the game (`deck` tiles), so the run must change no
 * connectivity: every cell round it is the reached route already, or water whose every dry neighbour
 * is — so the player walks onto it from the shore and reaches nothing new from it (no crossing to an
 * unreached bank, no shortcut past a seal). It goes on `ground-decor`, and later passes keep off it
 * (`occupancy`); they never stand anything on it, so it is a spur, never the route.
 *
 * Each family rolls its own seeded stream per chunk (`seedSalt`, the room index and its `name`), so a
 * new family moves no earlier one's rolls (only, possibly, the spots it then finds taken). A family's
 * `chance` is that stream's first roll, so it gates the whole family per chunk; `orientByPath` keeps,
 * at a candidate beside a path, only the objects suffixed for that path's heading; `district` keeps
 * every anchor's candidates to that `CONFIG.districts` block's yard (the junkyard's aisles). Everything
 * after this pass — containers, signs, spawn, boss, biome objects — keeps off what it places through
 * `occupancy`, and the containers also never stand under a crown (`PROP_GIDS` in `containers.mjs`).
 */

const BLOCKING_OBJECT_GIDS = new Set([...OBJECT_CATALOGUE, ...PROP_CATALOGUE].flatMap((o) => o.cells.filter((c) => c.blocks).map((c) => c.gid)));
const OPEN_NORMAL = { dx: 0, dy: 0 };
// Rows below a building's south wall `PropAnchor.BUILDING_PATH` / `BUILDING_FRONT` look in.
const PROP_FRONT_DEPTH = 5;
// Tiles (Chebyshev) off a building's footprint a `buildings` family's `PropAnchor.WATER_EDGE` candidate may lie.
const PROP_SHORE_REACH = 4;
// A run cell's piece by which of its four neighbours are run cells (bits N=1, E=2, S=4, W=8).
const WALL_PIECE_BY_JOIN = {
  10: WallPiece.HORIZONTAL, 5: WallPiece.VERTICAL,
  3: WallPiece.CORNER_NE, 9: WallPiece.CORNER_NW, 6: WallPiece.CORNER_SE, 12: WallPiece.CORNER_SW,
  2: WallPiece.END_WEST, 8: WallPiece.END_EAST, 4: WallPiece.END_NORTH, 1: WallPiece.END_SOUTH,
};
// A dock cell's piece by which of its four neighbours are run cells or its shore (bits as above).
const DECK_PIECE_BY_JOIN = {
  10: DeckPiece.HORIZONTAL, 5: DeckPiece.VERTICAL,
  3: DeckPiece.CORNER_NE, 9: DeckPiece.CORNER_NW, 6: DeckPiece.CORNER_SE, 12: DeckPiece.CORNER_SW,
  2: DeckPiece.END_WEST, 8: DeckPiece.END_EAST, 4: DeckPiece.END_NORTH, 1: DeckPiece.END_SOUTH,
};
const DECK_BROKEN = { [DeckPiece.VERTICAL]: DeckPiece.BROKEN_VERTICAL, [DeckPiece.HORIZONTAL]: DeckPiece.BROKEN_HORIZONTAL };
const JOIN_OFFSETS = [{ dx: 0, dy: -1, bit: 1 }, { dx: 1, dy: 0, bit: 2 }, { dx: 0, dy: 1, bit: 4 }, { dx: -1, dy: 0, bit: 8 }];
// By `match`, not `o.family`: several families may draw the same objects, one per context (`where`).
const PROPS_BY_FAMILY = Object.fromEntries(CONFIG.props.families.map((f) => [f.name, PROP_CATALOGUE.filter((o) => o.sheet === f.sheet && f.match.test(o.name))]));

// Fail at load on a family that names nothing real, so a typo can't silently place nothing.
{
  const roomNames = new Set(CONFIG.rooms.map((r) => r.name));
  const anchors = new Set(Object.values(PropAnchor));
  const footings = new Set(Object.values(Footing));
  for (const f of CONFIG.props.families) {
    if (PROPS_BY_FAMILY[f.name].length === 0) throw new Error(`props.families.${f.name}: no object of ${f.sheet} matches ${f.match}`);
    for (const room of f.where.rooms ?? []) if (!roomNames.has(room)) throw new Error(`props.families.${f.name}: no room named "${room}"`);
    for (const sheet of f.buildings ?? []) if (!CONFIG.buildings.sheets[sheet]) throw new Error(`props.families.${f.name}: no building sheet "${sheet}"`);
    if (f.district && !CONFIG.districts[f.district]) throw new Error(`props.families.${f.name}: no district "${f.district}"`);
    for (const a of Object.keys(f.anchors)) if (!anchors.has(a)) throw new Error(`props.families.${f.name}: "${a}" is not a PropAnchor`);
    for (const ft of f.footings) if (!footings.has(ft)) throw new Error(`props.families.${f.name}: "${ft}" is not a Footing`);
    if (f.footings.includes(Footing.WATER) && (f.footings.length !== 1 || Object.keys(f.anchors).some((a) => a !== PropAnchor.WATER_EDGE) || f.emplacement)) {
      throw new Error(`props.families.${f.name}: Footing.WATER is an afloat family's only footing, and PropAnchor.WATER_EDGE its only anchor`);
    }
    if (f.footings.includes(Footing.WATER) && PROPS_BY_FAMILY[f.name].some((o) => !o.walkThrough)) throw new Error(`props.families.${f.name}: an afloat family's objects have no collider`);
    if ((PropAnchor.YARD in f.anchors) !== Boolean(f.yard)) throw new Error(`props.families.${f.name}: a \`yard\` block goes with PropAnchor.YARD, and only with it`);
    if (f.yard && Object.keys(f.anchors).length !== 1) throw new Error(`props.families.${f.name}: PropAnchor.YARD is a yard family's only anchor`);
    for (const piece of f.yard ? [...Object.values(FencePiece), ...(f.yard.gate ? [f.yard.gate] : [])] : []) {
      if (!PROPS_BY_FAMILY[f.name].some((o) => o.name === `${f.yard.style}-${piece}`)) throw new Error(`props.families.${f.name}: no "${f.yard.style}-${piece}" in ${f.sheet}`);
    }
    if ((PropAnchor.KIN in f.anchors) !== Boolean(f.kin?.length)) throw new Error(`props.families.${f.name}: a \`kin\` list goes with PropAnchor.KIN, and only with it`);
    if (f.yard && f.emplacement) throw new Error(`props.families.${f.name}: a \`yard\` or an \`emplacement\`, not both`);
    for (const piece of f.emplacement ? Object.values(WallPiece) : []) {
      if (!PROPS_BY_FAMILY[f.name].some((o) => o.name === `${f.emplacement.style}-${piece}`)) throw new Error(`props.families.${f.name}: no "${f.emplacement.style}-${piece}" in ${f.sheet}`);
    }
    for (const piece of f.emplacement?.gapChance ? Object.values(WallGapPiece) : []) {
      if (!PROPS_BY_FAMILY[f.name].some((o) => o.name === `${f.emplacement.style}-${piece}`)) throw new Error(`props.families.${f.name}: no "${f.emplacement.style}-${piece}" in ${f.sheet}`);
    }
    for (const shape of Object.keys(f.emplacement?.shapes ?? {})) if (!Object.values(EmplacementShape).includes(shape)) throw new Error(`props.families.${f.name}: "${shape}" is not an EmplacementShape`);
    if (f.emplacement && f.emplacement.length.min < 2) throw new Error(`props.families.${f.name}: an emplacement's front is at least 2 long`);
    if (f.emplacement && f.emplacement.depth.min < 2 && Object.keys(f.emplacement.shapes).some((k) => k !== EmplacementShape.LINE)) throw new Error(`props.families.${f.name}: an L or U emplacement is at least 2 deep`);
    const earlier = CONFIG.props.families.slice(0, CONFIG.props.families.indexOf(f)).map((e) => e.name);
    for (const k of f.kin ?? []) if (!earlier.includes(k)) throw new Error(`props.families.${f.name}: kin "${k}" is not an earlier family`);
    if (f.deck && (!f.footings.includes(Footing.WATER) || f.yard || f.emplacement || f.deck.length.min < 2)) throw new Error(`props.families.${f.name}: a \`deck\` is an afloat family's, at least 2 long, with no yard or emplacement`);
    if (f.deck?.turn && (f.deck.turn.first.min < 1 || f.deck.turn.second.min < 1)) throw new Error(`props.families.${f.name}: a deck turn's legs are at least 1 long`);
    for (const piece of f.deck ? Object.values(DeckPiece) : []) {
      if (!PROPS_BY_FAMILY[f.name].some((o) => o.name === `${f.deck.style}-${piece}` && o.deck)) throw new Error(`props.families.${f.name}: no deck "${f.deck.style}-${piece}" in ${f.sheet}`);
    }
    if (f.chance !== undefined && !(f.chance >= 0 && f.chance <= 1)) throw new Error(`props.families.${f.name}: chance ${f.chance} is not in 0..1`);
    for (const [heading, suffix] of Object.entries(f.orientByPath ?? {})) {
      if (heading !== 'ns' && heading !== 'ew') throw new Error(`props.families.${f.name}: orientByPath key "${heading}" is not 'ns' or 'ew'`);
      if (!PROPS_BY_FAMILY[f.name].some((o) => o.name.endsWith(`-${suffix}`))) throw new Error(`props.families.${f.name}: orientByPath "${suffix}" names no object of ${f.sheet}`);
    }
  }
}

/** Whether a family with a `chance` places anything in this chunk: one roll of its own stream, before any other. */
export function familyRollsIn(family, roll) {
  return family.chance === undefined || roll() < family.chance;
}

/**
 * 'ns', 'ew' or null: the axis the path `mask` runs along through cell (x, y) — the one whose
 * unbroken run of path cells through it is at least twice the other's (as `roadHeading`).
 */
export function pathHeading(mask, width, height, x, y) {
  const run = (dx, dy) => {
    let k = 1;
    for (const sign of [1, -1]) {
      for (let cx = x + sign * dx, cy = y + sign * dy; inBounds(cx, cy, width, height) && mask[idx(cx, cy, width)]; cx += sign * dx, cy += sign * dy) k++;
    }
    return k;
  };
  const ns = run(0, 1), ew = run(1, 0);
  if (ns >= 2 * ew) return 'ns';
  if (ew >= 2 * ns) return 'ew';
  return null;
}

/**
 * A family's objects for a path `heading` (`orientByPath`): an object named with any of its
 * suffixes stays only if it is the heading's; the rest (unsuffixed, or no heading) all stay.
 */
export function orientedObjects(family, objects, heading) {
  if (!family.orientByPath || !heading) return objects;
  const suffixes = Object.values(family.orientByPath);
  return objects.filter((o) => !suffixes.some((s) => o.name.endsWith(`-${s}`)) || o.name.endsWith(`-${family.orientByPath[heading]}`));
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

/** The bounding box of an object's footprint cells (every cell of a walk-through one), in offsets from its foot. */
function footprintBox(object) {
  const feet = object.walkThrough ? object.cells : object.cells.filter((c) => c.blocks);
  const minDx = Math.min(...feet.map((c) => c.dx));
  const minDy = Math.min(...feet.map((c) => c.dy));
  return { minDx, minDy, w: Math.max(...feet.map((c) => c.dx)) - minDx + 1, h: Math.max(...feet.map((c) => c.dy)) - minDy + 1 };
}

/**
 * The man-made props of one overworld chunk (`CONFIG.props`). Runs after every structure, the
 * finished water and `markUnreachableOccupied`, and before the containers (see the docblock above).
 * Writes `objects` (clearing `ground-decor` under it; a walk-through prop goes on `ground-decor`), marks `occupancy`, and returns
 * `{ placed, sheets }`: the count per family and the sheets drawn from (the chunk lists those in
 * `tilesets`).
 *
 * `waterReserve` marks the cells occupied only to keep structures off the planned water (a
 * `PropAnchor.WATER_EDGE` placement may stand there). `structures` are the structural passes' records: `compounds` (`{ yard, wall, gaps }`), `buildings`
 * (`{ x, y, side, depth }`), `pens` (`{ gap }`, kept clear only), `trails` (cell-index arrays) and
 * `path` (the plan's `path` mask) — the last two are what `PropAnchor.PATH` stands beside.
 */
export function placeChunkProps({ mapId, roomIdx, room, width, height, interior, layers, occupancy, waterReserve, interactables, structures }) {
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
  // Water with nothing on it yet; `wetFree` also bare of ground decor, for an afloat family's cells.
  const openWater = (i) => interior.mask[i] === 1 && baseLayer[i] !== 0 && structureLayer[i] === 0 && objectLayer[i] === 0 && isWaterGid(overlayLayer[i]);
  const wetFree = (i) => openWater(i) && decorLayer[i] === 0;
  const afloatOf = (family) => family.footings.includes(Footing.WATER);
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
  const groupFamily = [null]; // family name per group id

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
  // The buildings a family's building anchors stand by: only those of its `buildings` sheets, if it names any.
  const buildingsOf = (family) => (family.buildings ? buildings.filter((b) => family.buildings.includes(b.sheet)) : buildings);
  // In the strip `PROP_FRONT_DEPTH` rows deep south of one of those buildings, a tile wider each side.
  const inFront = (family) => (c) => buildingsOf(family).some((b) => c.x >= b.x - 1 && c.x <= b.x + b.side && c.y >= b.y + b.depth && c.y < b.y + b.depth + PROP_FRONT_DEPTH);
  const inRect = (b) => (x, y) => x >= b.x && x < b.x + b.side && y >= b.y && y < b.y + b.depth;
  const anchorCandidates = {
    // Two tiles (Chebyshev) from a kin prop's cell: the free tile between keeps both rings walkable.
    [PropAnchor.KIN]: (family) => {
      const kin = new Set(family.kin);
      const out = [];
      for (let i = 0; i < n; i++) {
        if (!walk[i] || propAt[i]) continue;
        const x = i % width;
        const y = (i - x) / width;
        let near = false;
        for (let dy = -2; dy <= 2 && !near; dy++) {
          for (let dx = -2; dx <= 2 && !near; dx++) {
            near = inBounds(x + dx, y + dy, width, height) && kin.has(groupFamily[propAt[idx(x + dx, y + dy, width)]]);
          }
        }
        if (near) out.push({ x, y, normal: OPEN_NORMAL, isWall: null, kin });
      }
      return out;
    },
    [PropAnchor.BUILDING_SIDE]: (family) => buildingsOf(family).flatMap((b) => {
      const out = [];
      // From the second row down: beside the roof's north edge would read as round the back.
      for (let y = b.y + 1; y < b.y + b.depth; y++) {
        out.push({ x: b.x - 1, y, normal: { dx: -1, dy: 0 }, isWall: inRect(b) }, { x: b.x + b.side, y, normal: { dx: 1, dy: 0 }, isWall: inRect(b) });
      }
      return out;
    }),
    [PropAnchor.BUILDING_SOUTH]: (family) => buildingsOf(family).flatMap((b) => {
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
        const toward = CARDINAL_OFFSETS.find(({ dx, dy }) => inBounds(x + dx, y + dy, width, height) && pathCells[idx(x + dx, y + dy, width)]);
        if (toward) out.push({ x, y, normal: OPEN_NORMAL, isWall: null, avoid: pathCells, toward });
      }
      return out;
    },
    [PropAnchor.BUILDING_PATH]: (family) => anchorCandidates[PropAnchor.PATH]().filter(inFront(family)),
    [PropAnchor.BUILDING_FRONT]: (family) => anchorCandidates[PropAnchor.OPEN]().filter(inFront(family)),
    // The shore: a dry family's cells beside open water, or an afloat family's beside reached dry land.
    // Its candidates may stand in `waterReserve` (the band kept for water before it was finished).
    // A family naming `buildings` keeps to the shore within `PROP_SHORE_REACH` of one (a pier by a boathouse).
    [PropAnchor.WATER_EDGE]: (family) => {
      const afloat = afloatOf(family);
      const cells = [];
      for (let i = 0; i < n; i++) if (afloat ? wetFree(i) : walk[i]) cells.push(i);
      const other = afloat ? (i) => walk[i] === 1 && reach[i] === 1 : openWater;
      const r = PROP_SHORE_REACH;
      const near = (c) => !family.buildings || buildingsOf(family).some((b) => c.x >= b.x - r && c.x < b.x + b.side + r && c.y >= b.y - r && c.y < b.y + b.depth + r);
      return againstWall(cells, (x, y) => inBounds(x, y, width, height) && other(idx(x, y, width))).filter(near).map((c) => ({ ...c, shore: true }));
    },
    [PropAnchor.OPEN]: () => {
      const out = [];
      for (let i = 0; i < n; i++) if (walk[i]) out.push({ x: i % width, y: Math.floor(i / width), normal: OPEN_NORMAL, isWall: null });
      return out;
    },
  };
  // A `district` family keeps to that district's yard (`CONFIG.districts`; its compound record's `yard`).
  for (const [anchor, candidates] of Object.entries(anchorCandidates)) {
    anchorCandidates[anchor] = (family) => {
      const out = candidates(family);
      if (!family?.district) return out;
      const yard = new Set(compounds.filter((c) => c.district === family.district).flatMap((c) => c.yard));
      return out.filter((c) => yard.has(idx(c.x, c.y, width)));
    };
  }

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
    // An afloat family stands on water, which is occupied and never walked: `wetFree` is its ground.
    const afloat = afloatOf(family);

    for (const c of cells) {
      if (!inBounds(c.x, c.y, width, height)) return null;
      const i = idx(c.x, c.y, width);
      if (!(afloat ? wetFree(i) : dryFree(i)) || objectLayer[i] !== 0 || interactableAt[i] || keepOut[i] || propAt[i] || wallAt(c.x, c.y) || avoided(i)) return null;
      if (occupancy[i] && !spacingRing[i] && !afloat && !(cand.shore && waterReserve[i])) return null;
      if ((c.blocks || object.walkThrough) && ((!afloat && (!walk[i] || !reach[i])) || !family.footings.includes(cellFooting(baseLayer[i], overlayLayer[i], underlayLayer[i])))) return null;
    }
    // Flush: every footprint cell on the wall side touches the wall.
    if (isWall !== null) {
      for (const c of cells) {
        if (!c.blocks && !object.walkThrough) continue;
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
          if (g && g !== group && !cand.kin?.has(groupFamily[g])) return null;
        }
      }
    }
    // The ring round the footprint: walkable, or the wall it stands against, or its own kin.
    for (let y = fy0 - 1; y <= fy0 + fp.h; y++) {
      for (let x = fx0 - 1; x <= fx0 + fp.w; x++) {
        if (x >= fx0 && x < fx0 + fp.w && y >= fy0 && y < fy0 + fp.h) continue;
        if (!inBounds(x, y, width, height)) return null;
        const i = idx(x, y, width);
        if (!walk[i] && !wallAt(x, y) && propAt[i] !== group && !(afloat && wetFree(i))) return null;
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
      objectLayer[i] = object.walkThrough ? 0 : c.gid;
      decorLayer[i] = object.walkThrough ? c.gid : 0;
      occupancy[i] = true;
      propAt[i] = group;
    }
    placed[family.name] = (placed[family.name] ?? 0) + 1;
    sheets.add(object.sheet);
    return { x: fx0, y: fy0, w: fp.w, h: fp.h };
  };

  /**
   * Checks a run of 1x1 pieces (`cells`: `{ x, y, object }`) against the rules (see the docblock) and,
   * if they hold, draws it as one new group of `family`; returns the group id, or 0. Per cell: dry,
   * free, footed and reached ground, off approaches (unless `keepOutOk`), paths (unless `pathOk`)
   * and earlier props, and `ok`. With `ring`, every cell round the run must be walkable too; with
   * `spacing`, no other group within it.
   */
  const tryRun = (family, cells, { keepOutOk = () => false, pathOk = () => false, ok = () => true, ring = false, spacing = 0 }) => {
    for (const c of cells) {
      if (!inBounds(c.x, c.y, width, height)) return 0;
      c.i = idx(c.x, c.y, width);
    }
    const inRun = new Set(cells.map((c) => c.i));
    for (const c of cells) {
      const { i } = c;
      if (!dryFree(i) || objectLayer[i] !== 0 || interactableAt[i] || (keepOut[i] && !keepOutOk(c)) || propAt[i]) return 0;
      if ((occupancy[i] && !spacingRing[i]) || (pathCells[i] && !pathOk(c)) || !walk[i] || !reach[i]) return 0;
      if (!family.footings.includes(cellFooting(baseLayer[i], overlayLayer[i], underlayLayer[i]))) return 0;
      if (!ok(c)) return 0;
      for (let dy = -Math.max(spacing, ring ? 1 : 0); dy <= Math.max(spacing, ring ? 1 : 0); dy++) {
        for (let dx = -Math.max(spacing, ring ? 1 : 0); dx <= Math.max(spacing, ring ? 1 : 0); dx++) {
          const x = c.x + dx;
          const y = c.y + dy;
          if (!inBounds(x, y, width, height)) { if (ring) return 0; continue; }
          const j = idx(x, y, width);
          if (inRun.has(j)) continue;
          if (ring && Math.abs(dx) <= 1 && Math.abs(dy) <= 1 && !walk[j]) return 0;
          if (Math.abs(dx) <= spacing && Math.abs(dy) <= spacing && propAt[j]) return 0;
        }
      }
    }
    const solid = cells.filter((c) => !c.object.walkThrough).map((c) => c.i);
    for (const i of solid) walk[i] = 0;
    const after = floodReach(walk, width, height, start);
    const count = after.reduce((a, b) => a + b, 0);
    if (count !== reached - solid.length) {
      for (const i of solid) walk[i] = 1;
      return 0;
    }
    reach = after;
    reached = count;
    const group = ++groupSerial;
    groupFamily[group] = family.name;
    for (const c of cells) {
      const { gid } = c.object.cells[0];
      objectLayer[c.i] = c.object.walkThrough ? 0 : gid;
      decorLayer[c.i] = c.object.walkThrough ? gid : 0;
      occupancy[c.i] = true;
      propAt[c.i] = group;
    }
    placed[family.name] = (placed[family.name] ?? 0) + 1;
    sheets.add(family.sheet);
    return group;
  };

  /**
   * Fences `b`'s front yard `depth` rows deep with `family`'s pieces (see the docblock) if every rule
   * holds, its side arms starting `inset` rows below the wall (0: closed against it); returns whether it did.
   */
  const tryYard = (family, b, depth, inset, roll) => {
    const piece = (name) => PROPS_BY_FAMILY[family.name].find((o) => o.name === `${family.yard.style}-${name}`);
    const wallY = b.y + b.depth - 1;
    const door = interactables.find((it) => it.destination && it.y === wallY && it.x >= b.x && it.x < b.x + b.side);
    const left = b.x - 1;
    const right = b.x + b.side;
    const south = wallY + depth + 1;
    const gateX = door ? door.x : b.x + Math.floor(b.side / 2);
    const run = [];
    for (let y = wallY + inset; y < south; y++) {
      for (const x of [left, right]) run.push({ x, y, piece: roll() < family.yard.brokenChance ? FencePiece.BROKEN_VERTICAL : FencePiece.VERTICAL });
    }
    run.push({ x: left, y: south, piece: FencePiece.CORNER_EAST_NORTH }, { x: right, y: south, piece: FencePiece.CORNER_WEST_NORTH });
    for (let x = left + 1; x < right; x++) {
      const broken = x === gateX || roll() < family.yard.brokenChance;
      const gap = x === gateX ? family.yard.gate ?? FencePiece.BROKEN_HORIZONTAL : FencePiece.BROKEN_HORIZONTAL;
      run.push({ x, y: south, piece: broken ? gap : FencePiece.HORIZONTAL, gate: x === gateX });
    }
    const cells = run.map((c) => ({ ...c, object: piece(c.piece) }));
    const group = tryRun(family, cells, {
      // The door's own approach may be crossed only well off its column: the yard is what it opens into.
      keepOutOk: (c) => door && Math.abs(c.x - door.x) >= 2 && c.y <= door.y + CONFIG.containers.doorApproach.depth,
      pathOk: (c) => c.gate,
      // The gate's step in and step out must be open ground (the run itself may touch anything).
      ok: (c) => !c.gate || [-1, 1].every((dy) => inBounds(c.x, c.y + dy, width, height) && walk[idx(c.x, c.y + dy, width)]),
    });
    if (!group) return false;
    for (const c of cells) if (c.gate) markAround(occupancy, width, height, c.x, c.y, 1);
    return true;
  };

  /**
   * Builds an emplacement of `family`'s `WallPiece`s at `cand` (see the docblock) if every rule
   * holds; returns whether it did.
   */
  const tryEmplacement = (family, cand, shape, length, depth, flank, roll) => {
    const { emplacement } = family;
    // Front faces `f` (toward what the candidate stands beside); `a` runs along it, `b` back from it.
    const f = cand.toward ?? CARDINAL_OFFSETS[Math.floor(roll() * CARDINAL_OFFSETS.length)];
    const a = { dx: Math.abs(f.dy), dy: Math.abs(f.dx) };
    const at = (u, v) => ({ x: cand.x + a.dx * (u - Math.floor(length / 2)) - f.dx * v, y: cand.y + a.dy * (u - Math.floor(length / 2)) - f.dy * v });
    const local = [];
    for (let u = 0; u < length; u++) local.push(at(u, 0));
    const flanks = shape === EmplacementShape.U ? [0, length - 1] : shape === EmplacementShape.L ? [flank ? 0 : length - 1] : [];
    for (const u of flanks) for (let v = 1; v < depth; v++) local.push(at(u, v));
    const inRun = new Set(local.map((c) => `${c.x},${c.y}`));
    const joinOf = (c, walls) => JOIN_OFFSETS.reduce((bits, o) => bits | (walls.has(`${c.x + o.dx},${c.y + o.dy}`) ? o.bit : 0), 0);
    const walls = new Set(inRun);
    const gaps = new Map();
    for (const c of local) {
      const key = `${c.x},${c.y}`;
      const straight = WALL_PIECE_BY_JOIN[joinOf(c, inRun)];
      if (!emplacement.gapChance || (straight !== WallPiece.HORIZONTAL && straight !== WallPiece.VERTICAL) || roll() >= emplacement.gapChance) continue;
      if (JOIN_OFFSETS.some((o) => gaps.has(`${c.x + o.dx},${c.y + o.dy}`))) continue;
      walls.delete(key);
      if (local.some((d) => walls.has(`${d.x},${d.y}`) && joinOf(d, walls) === 0)) walls.add(key);
      else gaps.set(key, straight === WallPiece.HORIZONTAL ? WallGapPiece.HORIZONTAL : WallGapPiece.VERTICAL);
    }
    const piece = (name) => PROPS_BY_FAMILY[family.name].find((o) => o.name === `${emplacement.style}-${name}`);
    const cells = local.map((c) => {
      const gap = gaps.get(`${c.x},${c.y}`);
      return { ...c, gap: Boolean(gap), object: piece(gap ?? WALL_PIECE_BY_JOIN[joinOf(c, walls)]) };
    });
    if (tryRun(family, cells, { ring: true, spacing: family.spacing }) === 0) return false;
    for (const c of cells) if (c.gap) markAround(occupancy, width, height, c.x, c.y, 1);
    return true;
  };

  /**
   * Lays a dock of `family`'s `DeckPiece`s from the shore cell `cand` (see the docblock) if every rule
   * holds; returns whether it did: `first` cells out along its normal, then, with a `side` (a
   * perpendicular offset), a corner and `second` cells on that way.
   */
  const tryDeck = (family, cand, first, side, second, roll) => {
    const { dx, dy } = cand.normal;
    const local = [];
    for (let k = 0; k < first; k++) local.push({ x: cand.x + dx * k, y: cand.y + dy * k });
    for (let k = 1; side && k <= second; k++) local.push({ x: cand.x + dx * (first - 1) + side.dx * k, y: cand.y + dy * (first - 1) + side.dy * k });
    // The shore behind the first cell joins it as a run neighbour, so it is a straight, not an end cap.
    const joined = new Set([...local, { x: cand.x - dx, y: cand.y - dy }].map((c) => `${c.x},${c.y}`));
    const cells = [];
    for (const [k, { x, y }] of local.entries()) {
      if (!inBounds(x, y, width, height)) return false;
      const i = idx(x, y, width);
      if (!wetFree(i) || interactableAt[i] || keepOut[i] || propAt[i] || !family.footings.includes(cellFooting(baseLayer[i], overlayLayer[i], underlayLayer[i]))) return false;
      const piece = DECK_PIECE_BY_JOIN[JOIN_OFFSETS.reduce((bits, o) => bits | (joined.has(`${x + o.dx},${y + o.dy}`) ? o.bit : 0), 0)];
      const broken = k > 0 && DECK_BROKEN[piece] && roll() < family.deck.brokenChance;
      cells.push({ i, x, y, object: PROPS_BY_FAMILY[family.name].find((o) => o.name === `${family.deck.style}-${broken ? DECK_BROKEN[piece] : piece}`) });
    }
    const inRun = new Set(cells.map((c) => c.i));
    const onRoute = (j) => walk[j] === 1 && reach[j] === 1;
    const around = (x, y, fn) => {
      for (let ey = -1; ey <= 1; ey++) for (let ex = -1; ex <= 1; ex++) if ((ex || ey) && !fn(x + ex, y + ey)) return false;
      return true;
    };
    // What the deck touches: the route, or bare water whose dry neighbours are all the route.
    const touchesRouteOnly = (x, y) => {
      if (!inBounds(x, y, width, height)) return false;
      const j = idx(x, y, width);
      if (inRun.has(j) || onRoute(j)) return true;
      if (!openWater(j) || interactableAt[j]) return false;
      return around(x, y, (mx, my) => inBounds(mx, my, width, height) && (isWaterGid(overlayLayer[idx(mx, my, width)]) || onRoute(idx(mx, my, width))));
    };
    if (!cells.every((c) => around(c.x, c.y, touchesRouteOnly))) return false;
    const { spacing } = family;
    for (const c of cells) {
      for (let ey = -spacing; ey <= spacing; ey++) {
        for (let ex = -spacing; ex <= spacing; ex++) if (inBounds(c.x + ex, c.y + ey, width, height) && propAt[idx(c.x + ex, c.y + ey, width)]) return false;
      }
    }
    const group = ++groupSerial;
    groupFamily[group] = family.name;
    for (const c of cells) {
      decorLayer[c.i] = c.object.cells[0].gid;
      occupancy[c.i] = true;
      propAt[c.i] = group;
    }
    placed[family.name] = (placed[family.name] ?? 0) + 1;
    sheets.add(family.sheet);
    return true;
  };

  // A candidate's objects, by the heading of the path it stands beside (`orientByPath`).
  const orientedAt = (family, objects, cand) => orientedObjects(family, objects, cand.toward ? pathHeading(pathCells, width, height, cand.x + cand.toward.dx, cand.y + cand.toward.dy) : null);

  for (const family of families) {
    const roll = createRng(rngSeed ^ Math.imul(roomIdx + 1, 0x85EBCA77) ^ CONFIG.props.seedSalt ^ hashString(family.name));
    const objects = PROPS_BY_FAMILY[family.name];
    if (!familyRollsIn(family, roll)) continue;
    if (family.yard) {
      const groups = family.groups.min + Math.floor(roll() * (family.groups.max - family.groups.min + 1));
      const depths = [];
      for (let d = family.yard.depth.min; d <= family.yard.depth.max; d++) depths.push(d);
      const insets = [];
      for (let k = 0; k <= (family.yard.inset ?? 0); k++) insets.push(k);
      let left = groups;
      for (const b of shuffled(roll, buildingsOf(family))) {
        if (left === 0) break;
        // The full yard first; a side arm stopped short of the wall only where none fits.
        const order = shuffled(roll, depths);
        if (insets.some((k) => order.some((d) => tryYard(family, b, d, k, roll)))) left--;
      }
      continue;
    }
    const candidatesOf = {};
    if (family.deck) {
      const { length, turn } = family.deck;
      const groups = family.groups.min + Math.floor(roll() * (family.groups.max - family.groups.min + 1));
      const span = (r) => r.min + Math.floor(roll() * (r.max - r.min + 1));
      for (let g = 0; g < groups; g++) {
        // The rolled length first, then shorter where it doesn't fit.
        const len = span(length);
        // An L: its legs and the side it turns to first (`flip`: anticlockwise of the normal).
        const l = turn && roll() < turn.chance ? { first: span(turn.first), second: span(turn.second), flip: roll() < 0.5 } : null;
        let done = false;
        for (const anchor of weightedOrder(roll, family.anchors)) {
          candidatesOf[anchor] ??= shuffled(roll, anchorCandidates[anchor](family));
          done = candidatesOf[anchor].some((cand) => {
            if (l) {
              const { dx, dy } = cand.normal;
              const sides = [{ dx: -dy, dy: dx }, { dx: dy, dy: -dx }];
              if ((l.flip ? sides.reverse() : sides).some((side) => tryDeck(family, cand, l.first, side, l.second, roll))) return true;
            }
            for (let n = len; n >= length.min; n--) if (tryDeck(family, cand, n, null, 0, roll)) return true;
            return false;
          });
          if (done) break;
        }
        if (!done) break;
      }
      continue;
    }
    if (family.emplacement) {
      const { shapes, length, depth } = family.emplacement;
      const groups = family.groups.min + Math.floor(roll() * (family.groups.max - family.groups.min + 1));
      for (let g = 0; g < groups; g++) {
        const shape = weightedOrder(roll, shapes)[0];
        const len = length.min + Math.floor(roll() * (length.max - length.min + 1));
        const dep = depth.min + Math.floor(roll() * (depth.max - depth.min + 1));
        const flank = roll() < 0.5;
        let done = false;
        for (const anchor of weightedOrder(roll, family.anchors)) {
          candidatesOf[anchor] ??= shuffled(roll, anchorCandidates[anchor](family));
          done = candidatesOf[anchor].some((cand) => tryEmplacement(family, cand, shape, len, dep, flank, roll));
          if (done) break;
        }
        if (!done) break;
      }
      continue;
    }
    const groups = family.groups.min + Math.floor(roll() * (family.groups.max - family.groups.min + 1));
    for (let g = 0; g < groups; g++) {
      const size = family.groupSize.min + Math.floor(roll() * (family.groupSize.max - family.groupSize.min + 1));
      const group = ++groupSerial;
      groupFamily[group] = family.name;
      let first = null;
      for (const anchor of weightedOrder(roll, family.anchors)) {
        candidatesOf[anchor] ??= shuffled(roll, anchorCandidates[anchor](family));
        for (const cand of candidatesOf[anchor]) {
          for (const object of shuffled(roll, orientedAt(family, objects, cand))) {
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
        for (const object of shuffled(roll, orientedAt(family, objects, next))) {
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
