// Indoor rooms: the `*_room` maps behind building doors.

import {
  BUILDING, DOOR_LOWER_STOREY_SPRITES, INDOOR_COLUMN, INDOOR_FLOOR, INDOOR_OPENINGS, INDOOR_PIERS,
  INDOOR_TILESET, INDOOR_WALLS, LayerName,
} from './tiles.mjs';
import { childMapId, ContainerSite, Facing } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { randInt, rng } from './rng.mjs';
import { createLayer, idx } from './grid.mjs';
import { planDoorApron } from './structures.mjs';
import { placeRoomContainers } from './containers.mjs';

// Indoor rooms
//
// The map graph has three kinds of edge, and all of them are the same mechanism — an interactable
// carrying a `destination` map id:
//
//   001_overworld      ->  002_overworld      a forest opening's `area_exit`, or a wall ring's north-arc door
//   001_overworld      ->  001-001_room       building door, in a building's south wall run
//   001-001_room       ->  001-001-001_room   a door deeper in
//   <any>_room         ->  its parent         the door back out
//
// Nothing in the engine distinguishes them: `TransitionSystem` takes a map id, and MapSystem
// fetches `/maps/<id>.json`. So a room needs no new runtime support — only a map file.
//
// Every door declares where a player coming in through it lands (`arrival`, off the door's own tile)
// and which way they face (`arrivalFacing`): the game looks it up on the destination's door back
// (`arrivalTile`), so walking out of a room arrives on the building's doorstep, not at the spawn.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Turns a building's cleared door cell into either a real door into a fresh interior, or back
 * into plain wall.
 *
 * `placeBuildings` clears every door cell it picks but does not know the interior budget, so the
 * decision lands here. A door with no interior behind it is worse than no door: it opens onto the
 * building's solid roof fill, so the player smashes it and walks into a wall. Those cells are
 * therefore SEALED with the south wall run piece rather than left as a hole.
 *
 * It is also where a door's ground apron is laid, since this is the pass that knows which doors are
 * real — worn ground in front of a sealed-up stretch of wall would advertise an entrance that is not
 * there.
 *
 * Returns the specs for the rooms that now need generating.
 */
export function attachBuildingInteriors(interactables, structureLayer, width, height, plan, doorCells, mapId, roomIdx, difficulty, name, idCounter, budget) {
  const specs = [];

  for (const cell of doorCells) {
    if (budget.remaining <= 0 || specs.length >= CONFIG.interiors.maxPerMap) {
      structureLayer[idx(cell.x, cell.y, width)] = cell.lowerStorey ? BUILDING.CENTER : BUILDING.B;
      budget.sealed++;
      continue;
    }
    budget.remaining--;
    if (rng() < CONFIG.structureGround.doorApronChance) planDoorApron(plan, width, height, cell.x, cell.y);

    const destId = childMapId(mapId, specs.length);
    interactables.push({
      id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
      type: CONFIG.interiors.doorType,
      x: cell.x,
      y: cell.y,
      destination: destId,
      // Stepping back out of the building: on the floor below its door, facing away from it.
      arrival: { x: cell.x, y: cell.y + 1 },
      arrivalFacing: Facing.DOWN,
      ...(cell.lowerStorey ? { sprites: DOOR_LOWER_STOREY_SPRITES } : {}),
    });
    specs.push({
      id: destId,
      parentId: mapId,
      depth: 1,
      difficulty,
      name: `${name} — Interior ${specs.length + 1}`,
      // Rooms are not on the world minimap (gen-minimap.mjs skips anything `indoor`), but the
      // field is part of the map format, so it inherits the parent's slot rather than defaulting
      // to a meaningless (0, 0).
      globalX: 0,
      globalY: 0,
    });
  }

  return specs;
}

/**
 * Draws a room: a one-tile wall ring, the floor inside it, and a pier layout subdividing that floor.
 *
 * EVERY WALL IS ONE TILE. The north run's sage side sits inside its own cell, so a single row is a
 * complete wall with visible height; there is no stacking, and the ring is exactly the outermost row
 * and column on each side.
 *
 * FLOOR IS LAID ONLY WHERE IT SHOULD SHOW, which is the one thing this differs from outdoors on. A
 * chunk fills `ground-base` under everything, margin included, so a transparent gap is impossible.
 * Here the ring's pieces are deliberately PART-transparent — a side run is a 7px stripe with 9px of
 * nothing beside it, the south run a 6px band with 10px of nothing below it — so floor laid under one
 * shows through that gap and draws interior floor OUTSIDE the room. The floor is therefore the
 * interior rectangle plus each doorway cell, and nothing else.
 *
 * `doorXs` are columns on row 0 left empty on `structures`. A door draws its own sprite and owns a
 * dynamic collider that clears when it opens, so a tile on its cell would both hide it and block the
 * doorway permanently. `checkDoorOrientation` in verify-maps.mjs asserts this on rooms.
 */
function paintRoomPerimeter(baseLayer, structureLayer, width, height, doorXs) {
  const { perimeter, scuffChance } = CONFIG.interiors;
  const doorSet = new Set(doorXs);
  const wall = (x, y, gid) => { structureLayer[y * width + x] = gid; };
  const last = { x: width - 1, y: height - 1 };

  // Corners first, so no run can overwrite one.
  wall(0, 0, INDOOR_WALLS.CORNER_NW);
  wall(last.x, 0, INDOOR_WALLS.CORNER_NE);
  wall(0, last.y, INDOOR_WALLS.CORNER_SW);
  wall(last.x, last.y, INDOOR_WALLS.CORNER_SE);

  for (let y = 1; y < last.y; y++) {
    const alt = rng() < perimeter.sideRunAltChance;
    wall(0, y, alt ? INDOOR_WALLS.RUN_W_ALT : INDOOR_WALLS.RUN_W);
    wall(last.x, y, alt ? INDOOR_WALLS.RUN_E_ALT : INDOOR_WALLS.RUN_E);
  }

  for (let x = 1; x < last.x; x++) {
    wall(x, last.y, INDOOR_WALLS.RUN_S);
    if (doorSet.has(x)) continue;
    // A cell beside a doorway needs the band closed on that edge, or the run shows raw sage where it
    // was cut. A neighbour that is a corner closes the band itself, so only doorways matter here.
    const cutE = doorSet.has(x + 1);
    const cutW = doorSet.has(x - 1);
    wall(x, 0, cutE ? INDOOR_WALLS.RUN_N_END_E : cutW ? INDOOR_WALLS.RUN_N_END_W : INDOOR_WALLS.RUN_N);
  }

  for (let y = 1; y < last.y; y++) {
    for (let x = 1; x < last.x; x++) {
      baseLayer[y * width + x] = rng() < scuffChance ? INDOOR_FLOOR.SCUFF : INDOOR_FLOOR.PLAIN;
    }
  }
  // A doorway is a hole in the north run, so it needs its own floor to stand on.
  for (const x of doorSet) baseLayer[x] = INDOOR_FLOOR.PLAIN;
}

/**
 * Subdivides a room's floor with vertical piers — two for a corridor with a room either side, one for
 * a plain partition — each broken by a gap so every region stays reachable.
 *
 * A pier is the only interior structure this sheet can draw without inventing art (see
 * `INDOOR_PIERS`), and it is what the reference room uses. Each one runs the full height of the room
 * in two segments: the upper hangs off the north wall and ends in open floor showing its side, the
 * lower rises from the south wall. The gap between them is the doorway, and because it is a GAP
 * rather than a door interactable it needs no wiring and can never be locked shut.
 *
 * A pier column may never be a door column: the pier would occupy the cell directly below the door,
 * which is the tile the player has to stand on to face it.
 *
 * Returns `{ columns, passages }`: the pier columns, and the cells of every way through the layout —
 * each pier's gap and the side room's doorway — which the containers keep off.
 */
function paintRoomInterior(baseLayer, structureLayer, width, height, doorXs) {
  const { layout } = CONFIG.interiors;
  const doorSet = new Set(doorXs);
  const wall = (x, y, gid) => { structureLayer[y * width + x] = gid; };

  const columns = pierColumns(width, doorSet);
  for (const x of columns) {
    // Split the height into upper segment, gap, lower segment. The upper needs 3 rows minimum (the
    // tee it hangs from, then the two cells its side face takes) and the lower needs 2 (a cap and the
    // tee into the south wall), so the gap is placed inside what is left.
    const gap = randInt(layout.gapSize.min, layout.gapSize.max);
    const slack = height - 3 - gap - 2;
    if (slack < 0) continue;
    const upperEnd = 2 + randInt(0, slack);      // last row of the upper segment
    const lowerStart = upperEnd + gap + 1;       // first row of the lower segment

    wall(x, 0, INDOOR_PIERS.TEE_FROM_BAND);
    for (let y = 1; y < upperEnd - 1; y++) wall(x, y, INDOOR_PIERS.RUN);
    wall(x, upperEnd - 1, INDOOR_PIERS.FACE_START);
    wall(x, upperEnd, INDOOR_PIERS.FACE_END);

    wall(x, lowerStart, INDOOR_PIERS.NORTH_CAP);
    for (let y = lowerStart + 1; y < height - 1; y++) wall(x, y, INDOOR_PIERS.RUN);
    wall(x, height - 1, INDOOR_PIERS.SOUTH_TEE);
  }

  const passages = columns.length ? paintSideRoom(structureLayer, width, height, columns[0], doorSet) : [];
  for (const x of columns) {
    for (let y = 1; y < height - 1; y++) if (structureLayer[y * width + x] === 0) passages.push(y * width + x);
  }
  return { columns, passages };
}

/**
 * Partitions off a small room in the region west of the first pier, using one horizontal wall segment.
 *
 * The segment runs east from the west wall and STOPS SHORT of the pier, and that shortfall is the
 * room's doorway. Leaving a gap rather than meeting the pier is not a shortcut — it is the only way
 * this is expressible. A horizontal wall cornering into a vertical one needs a band that turns north,
 * and the sheet has none (see `INDOOR_PIERS`), so a wall that ran all the way to the pier would have
 * to fake its junction. The gap sidesteps that and doubles as the way in.
 *
 * Its west end needs no cap: the west wall's own stripe carries an outline down x15, which is the same
 * thing that joins the perimeter's north run to the corner.
 *
 * Returns the doorway's cells (empty when no partition was drawn).
 */
function paintSideRoom(structureLayer, width, height, pierX, doorSet) {
  const { layout } = CONFIG.interiors;
  const doorway = randInt(layout.gapSize.min, layout.gapSize.max);
  // Last column of the wall. Everything from here to the pier is the doorway.
  const endX = pierX - doorway - 1;
  if (endX < 2) return [];

  // Row 1 would sit directly under the north wall and could seal a doorway's approach tile, so the
  // partition starts at row 2. Kept in the top few rows so the room it encloses reads as a side room
  // rather than as the room being cut in half.
  const maxRow = Math.min(height - 4, 2 + layout.sideRoomDepth.max - 1);
  if (maxRow < 2) return [];
  const row = randInt(2, maxRow);
  for (let x = 1; x <= endX; x++) {
    if (doorSet.has(x) && row === 1) return [];
    structureLayer[row * width + x] = x === endX ? INDOOR_WALLS.RUN_N_END_E : INDOOR_WALLS.RUN_N;
  }
  const doorwayCells = [];
  for (let x = endX + 1; x < pierX; x++) doorwayCells.push(row * width + x);
  return doorwayCells;
}

/**
 * Picks the pier columns: two `corridorWidth` apart when the room is wide enough for a corridor plus
 * a room on each side, otherwise one near the middle. Door columns are excluded, and
 * `minSideRoomWidth` keeps a pier off the side walls so it can never fence off a one-tile strip.
 */
function pierColumns(width, doorSet) {
  const { layout } = CONFIG.interiors;
  const lo = layout.minSideRoomWidth;
  const hi = width - 1 - layout.minSideRoomWidth;
  // A pier may not sit ON a door column — it would occupy the tile the player stands on to face the
  // door — nor NEXT to one. The tee a pier hangs from carries white to both its cell edges with no
  // outline, so beside a doorway it leaves the cap band's cut edge raw instead of closed.
  const usable = (x) => x >= lo && x <= hi
    && !doorSet.has(x) && !doorSet.has(x - 1) && !doorSet.has(x + 1);

  if (width >= layout.minWidthForHallway) {
    const corridor = randInt(layout.corridorWidth.min, layout.corridorWidth.max);
    // Every left-hand column whose partner across the corridor is also usable.
    const starts = [];
    for (let x = lo; x <= hi; x++) if (usable(x) && usable(x + corridor + 1)) starts.push(x);
    if (starts.length) {
      const left = starts[randInt(0, starts.length - 1)];
      return [left, left + corridor + 1];
    }
  }
  const singles = [];
  for (let x = lo; x <= hi; x++) if (usable(x)) singles.push(x);
  return singles.length ? [singles[Math.floor(singles.length / 2)]] : [];
}

/**
 * Scatters free-standing columns across the open floor.
 *
 * A column is two cells — `INDOOR_COLUMN.HEAD` over `BASE` — so it needs a clear cell and a clear cell
 * below it, and it must not touch anything already standing. `clearance` is what keeps one off a wall
 * or a pier: a column flush against a wall reads as a lump in it rather than as a pillar, and a column
 * one tile from a wall leaves a slot too narrow for a 12px player to enter, which is worse than either.
 *
 * Only the base blocks a whole tile; the head takes a narrow box and is walk-behind. Columns are never
 * placed adjacent to each other, so no pair can fence off a strip between them — which is what keeps
 * this from ever stranding floor. The reachability assertion in `generateInteriorRoom` is the backstop.
 */
function paintColumns(baseLayer, structureLayer, width, height) {
  const { columns } = CONFIG.interiors;
  const occupied = new Set();
  const free = (x, y) => x > 0 && y > 0 && x < width - 1 && y < height - 1
    && baseLayer[y * width + x] !== 0 && structureLayer[y * width + x] === 0;

  // A cell qualifies only if it and everything within `clearance` of it — plus the cell its base will
  // take — is open floor and unclaimed.
  const usable = (x, y) => {
    if (!free(x, y) || !free(x, y + 1)) return false;
    for (let dy = -columns.clearance; dy <= columns.clearance + 1; dy++) {
      for (let dx = -columns.clearance; dx <= columns.clearance; dx++) {
        if (!free(x + dx, y + dy) || occupied.has(`${x + dx},${y + dy}`)) return false;
      }
    }
    return true;
  };

  const spots = [];
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) if (usable(x, y)) spots.push({ x, y });

  const wanted = randInt(columns.count.min, columns.count.max);
  let placed = 0;
  while (placed < wanted && spots.length > 0) {
    const pick = spots.splice(randInt(0, spots.length - 1), 1)[0];
    if (!usable(pick.x, pick.y)) continue;
    structureLayer[pick.y * width + pick.x] = INDOOR_COLUMN.HEAD;
    structureLayer[(pick.y + 1) * width + pick.x] = INDOOR_COLUMN.BASE;
    for (let dy = -columns.clearance; dy <= columns.clearance + 1; dy++) {
      for (let dx = -columns.clearance; dx <= columns.clearance; dx++) occupied.add(`${pick.x + dx},${pick.y + dy}`);
    }
    placed++;
  }
  return placed;
}

/**
 * Opens a one-tile passage through the perimeter and returns the floor cell at its mouth, for a
 * DOORWAY threshold to sit on — with the step back `inward` from it and the `facing` into the room.
 * Returns null if no orientation fits.
 *
 * The threshold is the last floor tile before the map ends, so the passage reads as a corridor leading
 * out of the room into somewhere not drawn. Which is the point of a threshold over a door: it has no
 * facing, so the player can walk onto it heading south OR heading west, and an east-west corridor can
 * lead somewhere at all — a south-facing door sprite could never sit at the end of one.
 *
 * Both orientations reuse pieces the ring already uses. The south opening takes the jamb pair. The side
 * opening just stops the stripe run above the gap and restarts it below, with the same end caps the
 * corners are made of.
 */
function openPerimeterPassage(baseLayer, structureLayer, width, height, doorXs, pierCols) {
  const doorSet = new Set(doorXs);
  const piers = new Set(pierCols);
  const wall = (x, y, gid) => { structureLayer[y * width + x] = gid; };
  const last = { x: width - 1, y: height - 1 };

  // SOUTH: needs a column clear of the corners, of every door column (their approach tiles are on the
  // opposite side of the room but the jambs would land on a neighbouring pier), and of the piers, whose
  // SOUTH_TEE already occupies the south wall where they meet it.
  const southCols = [];
  for (let x = 2; x <= last.x - 2; x++) {
    if (doorSet.has(x) || piers.has(x) || piers.has(x - 1) || piers.has(x + 1)) continue;
    southCols.push(x);
  }

  // SIDE: the opening needs one cell of wall above it and one below, so it cannot sit against either
  // corner, and open floor inward on both sides — a side room's partition (`paintSideRoom`) runs from
  // the west wall, and a column may stand one tile in. West or east, chosen by coin flip.
  const sideRows = [];
  for (let y = 2; y <= last.y - 2; y++) {
    if (structureLayer[y * width + 1] === 0 && structureLayer[y * width + last.x - 1] === 0) sideRows.push(y);
  }

  const wantSouth = southCols.length > 0 && (sideRows.length === 0 || rng() < 0.5);
  if (wantSouth) {
    const x = southCols[randInt(0, southCols.length - 1)];
    wall(x, last.y, 0);
    wall(x - 1, last.y, INDOOR_OPENINGS.SOUTH_JAMB_W);
    wall(x + 1, last.y, INDOOR_OPENINGS.SOUTH_JAMB_E);
    baseLayer[last.y * width + x] = INDOOR_FLOOR.PLAIN;
    return { x, y: last.y, inward: { x: 0, y: -1 }, facing: Facing.UP };
  }
  if (sideRows.length === 0) return null;

  const y = sideRows[randInt(0, sideRows.length - 1)];
  const west = rng() < 0.5;
  const x = west ? 0 : last.x;
  wall(x, y, 0);
  wall(x, y - 1, west ? INDOOR_OPENINGS.ABOVE_W : INDOOR_OPENINGS.ABOVE_E);
  wall(x, y + 1, west ? INDOOR_OPENINGS.BELOW_W : INDOOR_OPENINGS.BELOW_E);
  baseLayer[y * width + x] = INDOOR_FLOOR.PLAIN;
  return { x, y, inward: { x: west ? 1 : -1, y: 0 }, facing: west ? Facing.RIGHT : Facing.LEFT };
}
/**
 * Finds a spawn tile by spiralling out from the room's middle to the nearest cell that has floor and
 * nothing on `structures`. Read off the painted layers rather than computed, because a pier can land
 * on the midpoint and a spawn inside a collider wedges the player.
 */
function findRoomSpawn(baseLayer, structureLayer, width, height, mapId) {
  const clear = (x, y) => x > 0 && y > 0 && x < width - 1 && y < height - 1
    && baseLayer[y * width + x] !== 0 && structureLayer[y * width + x] === 0;
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);

  for (let r = 0; r < Math.max(width, height); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        if (clear(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
      }
    }
  }
  throw new Error(`${mapId}: no clear floor tile to spawn on — the interior layout filled the room.`);
}

/**
 * Asserts every floor tile is reachable from the spawn, and every door has a reachable tile below it.
 * A container stands on floor and is solid, so its cell is not floor here, and its neighbours must
 * still be reached round it.
 *
 * A room's own generator is the only thing that checks this: verify-maps.mjs flood-fills overworld
 * chunks only. Conservative in the same way it is — any non-zero `structures` cell counts as blocking,
 * even the part-cell ring pieces — so it over-reports rather than letting a stranded region through.
 */
function assertRoomConnected(baseLayer, structureLayer, width, height, spawnX, spawnY, interactables, mapId) {
  const solid = new Set(interactables.filter((it) => !it.destination).map((it) => it.y * width + it.x));
  const open = (i) => baseLayer[i] !== 0 && structureLayer[i] === 0 && !solid.has(i);
  const seen = new Uint8Array(width * height);
  const queue = [spawnY * width + spawnX];
  seen[queue[0]] = 1;

  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    const x = i % width;
    const y = (i - x) / width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (seen[ni] || !open(ni)) continue;
      seen[ni] = 1;
      queue.push(ni);
    }
  }

  const stranded = [];
  for (let i = 0; i < width * height; i++) if (open(i) && !seen[i]) stranded.push(i);
  if (stranded.length > 0) {
    const x = stranded[0] % width;
    throw new Error(`${mapId}: ${stranded.length} floor tile(s) are cut off from the spawn, e.g. `
      + `(${x}, ${(stranded[0] - x) / width}). A pier gap is not lining up.`);
  }

  // A door SPRITE faces south, so it is used from the tile below it and that is the tile that has to be
  // reachable. A THRESHOLD has no facing and is walked onto directly, so for one the cell that matters
  // is its own — and its own cell is floor, which the fill above already walked.
  for (const door of interactables) {
    if (!door.destination) continue;
    const threshold = door.type === CONFIG.interiors.doorwayType;
    const target = threshold ? door.y * width + door.x : (door.y + 1) * width + door.x;
    if (!seen[target]) {
      throw new Error(`${mapId}: ${threshold ? 'threshold' : 'door'} ${door.id} at (${door.x}, `
        + `${door.y}) cannot be reached from the spawn.`);
    }
  }
}
/**
 * Builds one interior room: a floor rectangle inside a closed wall perimeter, with a door back to
 * its parent and, sometimes, a door deeper in.
 *
 * The floor goes on GROUND_BASE and the walls on STRUCTURES, both written by
 * `paintRoomPerimeter`. The other three layers are emitted empty to honour the five-layer contract
 * (`MapLayerName` in MapSystem.ts), not because anything is expected to fill them yet.
 *
 * Both doors sit on the room's NORTH edge row — row 0, which is the perimeter's north run —
 * because a door needs walkable floor DIRECTLY BELOW it for the player to stand on and face it,
 * exactly as outdoors (see `doorwayRingCells`). Row 1 is interior floor; the bottom row is the
 * south wall, so a door there would present its face to the void.
 *
 * The doors are chosen BEFORE the perimeter is painted and their columns handed to the painter to
 * skip, which is what keeps the north run from burying them. They sit between columns 1 and
 * width-2, so a door can never land on a corner piece.
 *
 * Returns the map plus the specs for any deeper room it just linked to.
 */
export function generateInteriorRoom(spec, budget) {
  const { size, nestedChance, maxDepth, doorType, doorSpacing, perimeter } = CONFIG.interiors;
  // The ring eats the outermost row and column on every side, so a rolled size is floor PLUS wall.
  // Raise a small roll rather than let the interior shrink below what the doors need. Height needs
  // more headroom than width, because the north wall can be several rows deep and eats them off the
  // top — so it is bounded by the deepest that wall can get plus the floor rows that must survive.
  const minWidth = perimeter.minInteriorSpan + 2;
  // Height is bounded by what a pier needs to split into two segments with a gap between them: three
  // rows for the upper, two for the lower, and the widest gap on top of that.
  const minHeight = Math.max(minWidth, 3 + CONFIG.interiors.layout.gapSize.max + 2);
  const width = Math.max(minWidth, randInt(size.min, size.max));
  const height = Math.max(minHeight, randInt(size.min, size.max));

  // Both start empty: `paintRoomPerimeter` lays the floor as well as the walls, because which cells
  // may carry floor depends on where the part-transparent wall pieces land.
  const baseLayer = createLayer(width, height, 0);
  const interactables = [];
  const idCounter = [1];
  const childSpecs = [];

  // Row 0 is the north wall run. Floor below it is what makes the door usable.
  const doorY = 0;
  const centerX = Math.floor(width / 2);

  // The way back out. Always present — a room with no exit is a trap.
  const exitX = Math.max(1, centerX - Math.floor(doorSpacing / 2));
  interactables.push({
    id: `${spec.id}_${String(idCounter[0]++).padStart(3, '0')}`,
    type: doorType,
    x: exitX,
    y: doorY,
    destination: spec.parentId,
    // Coming in from outside: the floor below this north-wall door, facing into the room (south).
    arrival: { x: exitX, y: doorY + 1 },
    arrivalFacing: Facing.DOWN,
  });

  // Is there a room deeper in? Decided BEFORE anything is painted, because the passage to it is cut
  // through the perimeter and the walls have to be drawn around it.
  const wantsChild = spec.depth < maxDepth && budget.remaining > 0 && rng() < nestedChance;
  let childId = null;
  if (wantsChild) {
    budget.remaining--;
    childId = childMapId(spec.id, 0);
  }

  // Painted last, so every door column on row 0 is known and can be left open.
  const structureLayer = createLayer(width, height, 0);
  const doorXs = interactables.map((it) => it.x);
  paintRoomPerimeter(baseLayer, structureLayer, width, height, doorXs);
  const { columns: pierCols, passages } = paintRoomInterior(baseLayer, structureLayer, width, height, doorXs);
  paintColumns(baseLayer, structureLayer, width, height);

  // The room deeper in is reached through a passage cut in the perimeter, with a DOORWAY threshold on
  // the floor tile at its mouth. A threshold rather than a second south-facing door, so the passage can
  // leave through a side wall as readily as through the south one.
  if (childId) {
    const mouth = openPerimeterPassage(baseLayer, structureLayer, width, height, doorXs, pierCols);
    if (mouth) {
      interactables.push({
        id: `${spec.id}_${String(idCounter[0]++).padStart(3, '0')}`,
        type: CONFIG.interiors.doorwayType,
        x: mouth.x,
        y: mouth.y,
        destination: childId,
        // Coming back from the room beyond: one tile in from the threshold, facing into this room.
        arrival: { x: mouth.x + mouth.inward.x, y: mouth.y + mouth.inward.y },
        arrivalFacing: mouth.facing,
      });
      childSpecs.push({
        id: childId,
        parentId: spec.id,
        depth: spec.depth + 1,
        difficulty: spec.difficulty,
        name: `${spec.name} — Back Room`,
        globalX: spec.globalX,
        globalY: spec.globalY,
      });
    } else {
      // No orientation fitted, so the child is never generated — hand its budget back rather than
      // leaving a threshold pointing at a map that will not exist.
      budget.remaining++;
    }
  }

  // The spawn is READ BACK off the painted layers rather than computed as the room's midpoint,
  // because a pier can land on that midpoint. Walk out from the middle to the nearest clear floor.
  const { x: spawnX, y: spawnY } = findRoomSpawn(baseLayer, structureLayer, width, height, spec.id);

  // Containers against the walls, once the layout, the doors and the spawn are fixed. A free-standing
  // column is not a wall: a crate against one reads as a lump, and would pinch the ring round it.
  const isColumn = (gid) => gid === INDOOR_COLUMN.HEAD || gid === INDOOR_COLUMN.BASE;
  const containers = placeRoomContainers({
    mapId: spec.id, width, height, baseLayer, structureLayer, interactables, passages,
    spawn: { x: spawnX, y: spawnY },
    isWall: (x, y) => structureLayer[y * width + x] !== 0 && !isColumn(structureLayer[y * width + x]),
  });
  console.log(`  ${spec.id}: ${containers[ContainerSite.INTERIOR_WALL]} containers against the walls`);

  // Reachability is an invariant, and nothing downstream checks it for a room: verify-maps.mjs runs
  // its flood fill on overworld chunks only. So the room asserts it here — every floor tile reachable
  // from the spawn, and every door approachable from it — which is what stops a pier gap that failed
  // to line up from shipping as a sealed-off half of a room.
  assertRoomConnected(baseLayer, structureLayer, width, height, spawnX, spawnY, interactables, spec.id);

  const map = {
    id: spec.id,
    globalPosistion: { x: spec.globalX, y: spec.globalY },
    name: spec.name,
    width,
    height,
    tileSize: 16,
    difficulty: spec.difficulty,
    // The flag that makes this a room rather than a chunk. MapOverlay opens an indoor map in
    // MapView.ROOM and refuses to escalate to WORLD view, and gen-minimap.mjs skips it, so a
    // room never appears as a green square on the world map.
    indoor: true,
    spawnX,
    spawnY,
    tilesets: [INDOOR_TILESET],
    layers: [
      { name: LayerName.GROUND_BASE, data: baseLayer },
      { name: LayerName.GROUND_OVERLAY, data: createLayer(width, height, 0) },
      { name: LayerName.GROUND_DECOR, data: createLayer(width, height, 0) },
      { name: LayerName.OBJECTS, data: createLayer(width, height, 0) },
      { name: LayerName.STRUCTURES, data: structureLayer },
    ],
    interactables,
    // TODO-HUMAN-ADD-SFX: reusing the outdoor night bed until an interior ambience exists.
    ambientMusic: CONFIG.ambientMusic,
    ambientSounds: CONFIG.ambientSounds,
  };

  return { map, childSpecs };
}
