// Layers 3-5 and interactables: decor, mounted weapons, compounds, buildings, fences and doors.
// (Containers are placed from the records these leave — `lib/containers.mjs`.)

import { readFileSync } from 'fs';
import { join } from 'path';
import { BUILDING, gidFor, isWaterGid, Material, PERIMETER_MARK, Tile, WALL, WALL_FIRSTGID } from './tiles.mjs';
import { Facing } from './vocabulary.mjs';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { createRng, pick, randInt, rng, rngSeed, weightedPick } from './rng.mjs';
import { CARDINAL_OFFSETS, CORNER_SIGNS, idx, inBounds, isPlayable } from './grid.mjs';
import { autotileWallCells, footprintInside } from './perimeter.mjs';
import { planDryCorridor, planStructureGround, rollFloorMaterial } from './ground-plan.mjs';
import { weightedKey } from './biome-objects.mjs';
import { hashString } from './containers.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// Layers 3-5 — decor, objects, structures
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Layer 3 — scatter cosmetic rocks. No collision: the player draws on top of
 * these. Only `rocks.png` exists as decor art so far, so this is deliberately
 * thin; pebbles, flower patches and stairs land in the next pass.
 */
function generateDecor(decorLayer, width, height, structureLayer, occupancy, interior) {
  const { rockGid, density, clusterChance, clusterSize } = CONFIG.decor;

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (structureLayer[i] !== 0) continue;
      if (!interior.mask[i]) continue;
      if (occupancy[i]) continue;

      if (rng() < density) {
        decorLayer[i] = rockGid;

        if (rng() < clusterChance) {
          const cSize = randInt(clusterSize.min, clusterSize.max);
          for (let c = 0; c < cSize; c++) {
            const ncx = x + randInt(-2, 2);
            const ncy = y + randInt(-2, 2);
            if (!inBounds(ncx, ncy, width, height)) continue;
            const ni = idx(ncx, ncy, width);
            if (structureLayer[ni] !== 0 || !interior.mask[ni] || occupancy[ni]) continue;
            decorLayer[ni] = rockGid;
          }
        }
      }
    }
  }
}

/**
 * Marks every interior cell the player cannot walk to as occupied, so no later pass
 * places anything there.
 *
 * Water is solid and buildings are solid, so between them they can pinch off a pocket
 * of floor — a few tiles of grass with water on two sides and a wall run on the third.
 * A container dropped in one is loot nobody can ever reach. Rather than have each
 * placement pass reason about reachability, the unreachable region is folded into the
 * occupancy grid, which they all already respect; the spawn search reads it too.
 *
 * Conservative in the same way `verify-maps.mjs` is: a walk-behind run only blocks a 6px
 * strip in the real collision world, but is counted here as blocking its whole cell. That
 * can only over-report, which costs a little placement area and never strands anything.
 *
 * Must run after every solid-placing pass (buildings, wall runs, doors) and before the
 * first pass that places loot.
 */
export function markUnreachableOccupied(structureLayer, overlayLayer, occupancy, width, height, interior) {
  const free = (i) => interior.mask[i] === 1 && structureLayer[i] === 0 && !isWaterGid(overlayLayer[i]);

  // Seed from the free interior cell nearest the map center — the same place the spawn
  // search starts, so the region kept is the one the player actually wakes up in.
  let start = -1;
  let bestDist = Infinity;
  for (let x = interior.minX; x <= interior.maxX; x++) {
    for (let y = interior.minY; y <= interior.maxY; y++) {
      const i = idx(x, y, width);
      if (!free(i) || occupancy[i]) continue;
      const dx = x - width / 2;
      const dy = y - height / 2;
      const dist = dx * dx + dy * dy;
      if (dist < bestDist) { bestDist = dist; start = i; }
    }
  }
  if (start < 0) return 0;

  const seen = new Uint8Array(width * height);
  const queue = [start];
  seen[start] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    const x = i % width;
    const y = (i - x) / width;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (seen[ni] || !free(ni)) continue;
      seen[ni] = 1;
      queue.push(ni);
    }
  }

  let stranded = 0;
  for (let i = 0; i < width * height; i++) {
    if (!free(i) || seen[i] || occupancy[i]) continue;
    occupancy[i] = true;
    stranded++;
  }
  return stranded;
}

/**
 * Mounted guns for one chunk — see `CONFIG.mountedWeapons`. Each walled compound rolls once; one
 * that wins rolls its gun's kind by `types` (among those whose `typeRules` let it into this room),
 * then gets it on a random courtyard tile whose whole clearance rectangle passes the spawn
 * predicate (open, dry, unoccupied) and that is clear of every `keepClear` entry. A compound with no
 * such tile is skipped rather than retried elsewhere, which only makes guns rarer. A `coned` kind
 * (a sentry, which doesn't turntable) is also given a `facing`: toward the compound's centre.
 */
export function placeMountedWeapons(mapId, roomIdx, roomName, compoundRects, keepClear, isOpen) {
  const cfg = CONFIG.mountedWeapons;
  const roll = createRng(rngSeed ^ Math.imul(roomIdx + 1, 0x9E3779B1) ^ cfg.seedSalt);
  const types = Object.keys(cfg.types).filter((t) => cfg.typeRules[t]?.rooms?.includes(roomName) ?? true);
  const placed = [];
  for (const rect of compoundRects) {
    if (placed.length >= cfg.maxPerRoom) break;
    if (roll() >= cfg.chancePerCompound) continue;
    const type = weightedKey(cfg.types, types, roll());
    if (!type) continue;
    const clear = mountedWeaponClearance(type);
    // Inset past the wall ring and its corner cuts, so the gun sits in the yard, not in a gap.
    const tiles = [];
    for (let x = rect.x + 2 + clear.x; x < rect.x + rect.width - 2 - clear.x; x++) {
      for (let y = rect.y + 2 + clear.y; y < rect.y + rect.height - 2 - clear.y; y++) tiles.push({ x, y });
    }
    for (let i = tiles.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
    }
    const spot = tiles.find(({ x, y }) => {
      for (let dx = -clear.x; dx <= clear.x; dx++) {
        for (let dy = -clear.y; dy <= clear.y; dy++) {
          if (!isOpen(x + dx, y + dy)) return false;
        }
      }
      return keepClear.every((k) => Math.max(Math.abs(k.x - x), Math.abs(k.y - y)) > k.r + cfg.keepClearRadius - 1);
    });
    if (!spot) continue;
    const gun = { id: `${mapId}_mounted_${String(placed.length + 1).padStart(2, '0')}`, type, x: spot.x, y: spot.y };
    if (cfg.coned?.includes(type)) gun.facing = facingToward(spot, rect);
    placed.push(gun);
  }
  return placed;
}

/**
 * Water enemies for one chunk — see `CONFIG.waterEnemies`. Run after the water is skinned and before
 * its centre tiles are varied, so a full swamp-water cell is still the skin's plain CENTER gid. Candidates
 * are those cells within `maxShoreDistance` of dry land, shuffled, then taken while they keep
 * `minSpacing` from each other and `keepClearRadius` from every `keepClear` point. Only a chunk whose
 * water is the swamp skin gets any.
 */
export function placeWaterEnemies(mapId, roomIdx, overlayLayer, objectLayer, structureLayer, width, height, keepClear) {
  const cfg = CONFIG.waterEnemies;
  const center = gidFor(Material.SWAMP_WATER, Tile.CENTER);
  const dryNear = (x, y) => {
    for (let dy = -cfg.maxShoreDistance; dy <= cfg.maxShoreDistance; dy++) {
      for (let dx = -cfg.maxShoreDistance; dx <= cfg.maxShoreDistance; dx++) {
        if (inBounds(x + dx, y + dy, width, height) && !isWaterGid(overlayLayer[idx(x + dx, y + dy, width)])) return true;
      }
    }
    return false;
  };
  const tiles = [];
  let fullWater = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (overlayLayer[i] !== center || objectLayer[i] !== 0 || !isPlayable(x, y, width, height, structureLayer)) continue;
      fullWater++;
      if (dryNear(x, y)) tiles.push({ x, y });
    }
  }
  const want = Math.min(cfg.maxPerRoom, Math.floor(fullWater / cfg.tilesPerEnemy));
  if (want <= 0) return [];

  const roll = createRng(rngSeed ^ Math.imul(roomIdx + 1, 0x9E3779B1) ^ cfg.seedSalt);
  for (let i = tiles.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
  }
  const placed = [];
  for (const spot of tiles) {
    if (placed.length >= want) break;
    if (keepClear.some((k) => Math.max(Math.abs(k.x - spot.x), Math.abs(k.y - spot.y)) <= cfg.keepClearRadius)) continue;
    if (placed.some((p) => Math.max(Math.abs(p.x - spot.x), Math.abs(p.y - spot.y)) < cfg.minSpacing)) continue;
    placed.push({ id: `${mapId}_${cfg.type}_${String(placed.length + 1).padStart(2, '0')}`, type: cfg.type, x: spot.x, y: spot.y });
  }
  return placed;
}

/** The cardinal `Facing` from `spot` across the compound `rect` to its centre: a coned gun's cone points into the yard. */
function facingToward(spot, rect) {
  const dx = rect.x + rect.width / 2 - spot.x;
  const dy = rect.y + rect.height / 2 - spot.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? Facing.RIGHT : Facing.LEFT;
  return dy >= 0 ? Facing.DOWN : Facing.UP;
}

/** A mounted gun kind's clear half-extents in tiles: its `typeRules` entry's, else the shared square. */
export function mountedWeaponClearance(type) {
  const cfg = CONFIG.mountedWeapons;
  return cfg.typeRules[type]?.clearance ?? { x: cfg.clearance, y: cfg.clearance };
}

/**
 * Layer 5 — walled compounds: large rectangular enclosures of the `walls` autotile, the
 * parking lots and fenced-off yards of the town. See `CONFIG.wallCompounds` for why the
 * unit of generation is an enclosure rather than a wall segment.
 *
 * Wall tiles go on the structures layer like any other solid tile; the engine derives both
 * the above-player draw order and the sub-tile base collider from the tile's tileset, so
 * nothing here is special-cased.
 *
 * The COURTYARD is left as free floor and is not marked occupied, so the later sign and enemy
 * passes fill it exactly as they fill open ground. Each compound is pushed onto `placedRects` as
 * its rectangle plus `yard`, `wall` and `gaps` (cell indices), the record the container pass puts
 * crates against the inside of the wall from (`ContainerSite.COMPOUND`), off the gates.
 */
export function placeWallCompounds(structureLayer, width, height, occupancy, interior, plan, perRoom, placedRects = []) {
  const { size, aspectSkew, spacing } = CONFIG.wallCompounds;
  const count = randInt(perRoom.min, perRoom.max);
  let placed = 0;

  for (let c = 0; c < count; c++) {
    const cw = randInt(size.min, size.max);
    // Squarish: the second side is drawn independently, then pulled back to within
    // `aspectSkew` of the first, so a compound is never a long thin corridor.
    const ch = Math.min(cw + aspectSkew, Math.max(cw - aspectSkew, randInt(size.min, size.max)));

    for (let attempt = 0; attempt < 80; attempt++) {
      const ox = randInt(interior.minX, Math.max(interior.minX, interior.maxX - cw));
      const oy = randInt(interior.minY, Math.max(interior.minY, interior.maxY - ch));

      // The footprint plus its spacing ring must all be free interior floor, so a compound
      // can never overlap a building, sit in water, or share a wall with another compound.
      if (!footprintInside(interior, width, height, ox - spacing, oy - spacing,
        cw + spacing * 2, ch + spacing * 2)) continue;

      let fits = true;
      for (let x = ox - spacing; x < ox + cw + spacing && fits; x++) {
        for (let y = oy - spacing; y < oy + ch + spacing && fits; y++) {
          const i = idx(x, y, width);
          if (structureLayer[i] !== 0 || occupancy[i]) fits = false;
        }
      }
      if (!fits) continue;

      const shape = stampWallCompound(structureLayer, width, height, occupancy, plan, ox, oy, cw, ch);
      placedRects.push({ x: ox, y: oy, width: cw, height: ch, ...shape });
      placed++;
      break;
    }
  }

  return placed;
}

/**
 * Stamps one compound: derives its wall ring from a rectilinear footprint, punches the
 * entrance gaps, and hands the survivors to `autotileWallCells` to be drawn.
 *
 * The ring is derived rather than written corner-by-corner because of the corner cut: once
 * the footprint is not a plain rectangle, "which piece goes here" is a question about
 * neighbours and step handedness, and that answer already exists in the autotiler that
 * draws the map perimeter. So this function's only job is the SHAPE — which cells are wall
 * and which are courtyard — and the art follows.
 *
 * It also records the compound's FLOOR on the ground plan, from that same footprint, which is what
 * makes a courtyard's surface follow its corner cut and its stepped corners instead of being a
 * rectangle laid under a non-rectangular wall. See `planStructureGround`.
 *
 * Returns the shape as cell indices: `{ yard, wall, gaps }`. `gates` (wall cell indices, a district's —
 * `lib/districts.mjs`) are cut as the entrances instead of the rolled ones, and the big corner cut is skipped.
 */
export function stampWallCompound(structureLayer, width, height, occupancy, plan, ox, oy, cw, ch, gates = null) {
  const { gapCounts, gapCountWeights, gapLength, cornerClearance,
    cornerCutChance, cornerCut, cornerRounding } = CONFIG.wallCompounds;

  // 1. Footprint. A full rectangle, optionally with one corner squared off — the only large
  //    irregularity allowed, since a property boundary stays rectilinear.
  const inFootprint = new Uint8Array(cw * ch).fill(1);

  /** Removes a `notchW`×`notchH` block from one corner of the footprint. */
  const notchCorner = (notchW, notchH, east, south) => {
    if (notchW <= 0 || notchH <= 0) return;
    for (let lx = 0; lx < notchW; lx++) {
      for (let ly = 0; ly < notchH; ly++) {
        const fx = east ? cw - 1 - lx : lx;
        const fy = south ? ch - 1 - ly : ly;
        inFootprint[fy * cw + fx] = 0;
      }
    }
  };

  const cutEast = rng() < 0.5;
  const cutSouth = rng() < 0.5;
  if (rng() < cornerCutChance && !gates) {
    // Bounded so the cut can never eat a whole side and leave an L of wall.
    notchCorner(Math.min(randInt(cornerCut.min, cornerCut.max), cw - cornerClearance - 2),
      Math.min(randInt(cornerCut.min, cornerCut.max), ch - cornerClearance - 2),
      cutEast, cutSouth);
  }

  // Corner rounding. Four perfectly square corners on every compound looks stamped, so a
  // corner sometimes loses a 1–2 tile block instead, which the autotile draws as a short
  // staircase — the wall bends round the corner rather than turning on a dime. Kept shallow
  // and rectilinear: a wall is poured, so it steps, it never curves.
  for (const corner of CORNER_SIGNS) {
    if (rng() >= cornerRounding.chance) continue;
    // Never the corner the big cut already took — it has no square corner left to round.
    if (corner.east === cutEast && corner.south === cutSouth) continue;
    const depth = randInt(cornerRounding.depth.min, cornerRounding.depth.max);
    notchCorner(depth, depth, corner.east, corner.south);
  }

  const has = (lx, ly) => lx >= 0 && ly >= 0 && lx < cw && ly < ch && inFootprint[ly * cw + lx] === 1;

  // 2. The wall is the footprint's edge; everything it encloses is courtyard.
  const wall = new Set();
  const yard = new Set();
  for (let lx = 0; lx < cw; lx++) {
    for (let ly = 0; ly < ch; ly++) {
      if (!has(lx, ly)) continue;
      const edge = CARDINAL_OFFSETS.some(({ dx, dy }) => !has(lx + dx, ly + dy));
      (edge ? wall : yard).add(idx(ox + lx, oy + ly, width));
    }
  }

  const isWall = (x, y) => wall.has(idx(x, y, width));
  const isYard = (x, y) => yard.has(idx(x, y, width));

  // Any notched corner leaves the two arms of the wall touching only at their corners, and
  // the autotile has no piece that joins a diagonal: each arm ends capped, 16px from the
  // other, which is the same ladder-of-disconnected-rails the map perimeter used to draw.
  // The elbow cell is taken from the COURTYARD, so the wall thickens inward at the step
  // rather than out over open ground. Same fix as `fillDiagonalElbows`, on a local mask.
  for (const i of [...wall]) {
    const x = i % width;
    const y = (i - x) / width;
    for (const dx of [-1, 1]) {
      for (const dy of [-1, 1]) {
        if (!isWall(x + dx, y + dy)) continue;
        if (isWall(x + dx, y) || isWall(x, y + dy)) continue;
        const elbow = isYard(x + dx, y) ? idx(x + dx, y, width)
          : isYard(x, y + dy) ? idx(x, y + dy, width) : -1;
        if (elbow < 0) continue;
        yard.delete(elbow);
        wall.add(elbow);
      }
    }
  }

  // 3. Entrances. Cut only from the middle of a STRAIGHT run — a chain of wall cells with
  //    no turn in it — so a gap never eats a corner or a step and the enclosure keeps its
  //    shape. Long walls, short openings: that is what reads as a gate rather than as a
  //    wall the generator forgot to finish.
  const runs = straightWallRuns(wall, isWall, width);
  const gapCount = gates ? 0 : weightedPick(gapCounts, gapCountWeights);
  const gaps = gates ? gates.filter((i) => wall.delete(i)) : [];
  for (let g = 0; g < gapCount; g++) {
    const length = randInt(gapLength.min, gapLength.max);
    const usable = runs.filter((run) => run.length >= length + cornerClearance * 2);
    if (usable.length === 0) break;
    const run = pick(usable);
    const start = randInt(cornerClearance, run.length - cornerClearance - length);
    for (let k = 0; k < length; k++) {
      wall.delete(run[start + k]);
      gaps.push(run[start + k]);
    }
    // One opening per run, so two gaps never merge into a missing side.
    runs.splice(runs.indexOf(run), 1);
  }

  // 4. Art. Autotiled against the COURTYARD, not the room: the south run has open floor on
  //    both sides, and only the yard says which side is inside.
  const bounds = { minX: ox, minY: oy, maxX: ox + cw - 1, maxY: oy + ch - 1 };
  const { resolved } = autotileWallCells(bounds, isWall, isYard, width);
  for (let k = 0; k < resolved.length; k += 2) {
    structureLayer[resolved[k]] = resolved[k + 1];
    occupancy[resolved[k]] = true;
  }

  // 5. The courtyard's surface, from the same footprint — courtyard, wall cells and entrance gaps
  //    alike. UNDER the wall too, deliberately: the wall art is a 3/4 view and its tile is part
  //    transparent, so leaving its cell grass would draw a stripe of grass hugging every wall, which
  //    is exactly the artefact this pass exists to remove. It also makes the floor's outline
  //    literally the compound's footprint, so a corner cut shows in the ground.
  const { apron } = CONFIG.structureGround;
  const material = rollFloorMaterial(plan, width, height, bounds, apron);
  planStructureGround(plan, width, height, bounds, apron, (x, y) => has(x - ox, y - oy), material, true);

  // The gate mouths are the one part of the floor that is never worn. Everywhere else the floor's
  // edge is under a wall tile, so a nibble there is a speck of grass at the wall's base; at an
  // entrance it is the one place the floor's edge is open ground the player walks over, and bare
  // grass across it is what makes a gap read as a hole in the wall rather than as a way in. The
  // neighbours go with it, or the floor could still be cut off a tile inside the opening.
  for (const i of gaps) {
    const gx = i % width;
    const gy = (i - gx) / width;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!inBounds(gx + dx, gy + dy, width, height)) continue;
        plan.wearable[idx(gx + dx, gy + dy, width)] = 0;
      }
    }
  }
  return { yard: [...yard], wall: [...wall], gaps };
}

/**
 * Groups a compound's wall cells into maximal straight runs — horizontal or vertical
 * chains containing no turn — as ordered arrays of layer indices. Turn cells (a corner or
 * a step) belong to no run, which is what makes them uncuttable by the gap pass.
 */
function straightWallRuns(wall, isWall, width) {
  const straightDir = (i) => {
    const x = i % width;
    const y = (i - x) / width;
    const horizontal = isWall(x - 1, y) || isWall(x + 1, y);
    const vertical = isWall(x, y - 1) || isWall(x, y + 1);
    if (horizontal === vertical) return null; // a turn, or an isolated cell
    return horizontal ? { dx: 1, dy: 0 } : { dx: 0, dy: 1 };
  };

  const runs = [];
  const seen = new Set();

  for (const i of wall) {
    if (seen.has(i)) continue;
    const dir = straightDir(i);
    if (!dir) continue;

    const x = i % width;
    const y = (i - x) / width;
    // Walk back to the run's head first, so the run comes out in order and the gap pass can
    // measure `cornerClearance` from either end.
    let hx = x;
    let hy = y;
    while (isWall(hx - dir.dx, hy - dir.dy) && straightDir(idx(hx - dir.dx, hy - dir.dy, width))) {
      hx -= dir.dx;
      hy -= dir.dy;
    }

    const run = [];
    for (let cx = hx, cy = hy; isWall(cx, cy) && straightDir(idx(cx, cy, width)); cx += dir.dx, cy += dir.dy) {
      const ri = idx(cx, cy, width);
      run.push(ri);
      seen.add(ri);
    }
    runs.push(run);
  }

  return runs;
}

/**
 * Stamps square buildings from the `building-and-door` nine-slice.
 *
 * Square, and at least 3×3, because that is what the art can draw: every cell of a 3×3
 * is a corner or an edge piece, and a larger building is the same ring with the middle
 * row and column repeated. A non-square footprint would need no new art, but a 2-wide
 * one has no middle row at all, so the shell would be corners only.
 *
 * A building of N STOREYS is the same roof with N - 1 more rows of facade under it (`storeys`, weights
 * per count, from the chunk's area type). Each row is `BUILDING.CENTER` across the full width, corners
 * included. The roof fill is the same plain grey
 * as the 12px of facade under the roof's south edge, so it continues the wall seamlessly. (Repeating
 * `BUILDING.B` instead would draw its roof-edge strip a second time, mid-wall.) The door goes in the
 * lowest row as on every other building. Because the standard door art carries the roof-edge strip
 * in its top 4px, such a door is flagged `lowerStorey`, and `attachBuildingInteriors` gives it the
 * plain-topped `DOOR_LOWER_STOREY_SPRITES` instead.
 *
 * A building's door goes in its BOTTOM (south) wall run and nowhere else, because that is the
 * only face the door art is drawn for — the same rule the perimeter follows. It is no longer a
 * decorative tile: the cell is left EMPTY on the structures layer and a real door interactable
 * is placed on it by the caller, which is what lets the door open, block while closed, and carry
 * a `destination` into an interior room. The building's own `BUILDING.DOOR` tile survives in the
 * sheet only as the source of the `door-south-closed` frame the interactable draws.
 *
 * Returns the cells that want a door, in placement order, so `generateRoom` can decide which
 * ones get an interior wired up.
 *
 * A building asks the ground plan only to stay CLEAN — its roof is solid, so it needs no floor of
 * its own, and the one thing it wants from Layer 2 is that no patch runs under it and out the other
 * side. The ground in front of a surviving door is laid separately by `planDoorApron`, once
 * `attachBuildingInteriors` has decided which doors are real.
 *
 * Each building's shell is pushed onto `placedRects` as `{ x, y, side, depth }` — the record the
 * container pass stands barrels and crates against its side and south walls from.
 *
 * `perRoom` (`{ min, max }`) and `storeys` (storey count → weight) are the chunk's area type's, and so
 * is `art` (`structures.art`): weights per sheet in `CONFIG.buildings.sheets`, `building-and-door` for
 * this nine-slice. Each sheet a building was placed from is added to `sheets`, for the map's tilesets.
 * `lots` (optional, sprite corners `{ x, y }`, a forest path's `planAreaTrail` lot) pin the b-th sheet
 * building to that spot instead of a random one. `shore` (`{ wet, reserve }`: the planned water and the
 * margin `markPlannedWaterOccupied` reserved round it) is what a water-edge sheet (`anchor`) stands by.
 * `landmarks` (sheet names, `rooms[].landmarks`) are placed first, one each, before `art` rolls the rest
 * (the count is raised to fit them), so a one-off building (the lab's head-house) is always tried and its
 * door has first call on the chunk's interiors. `roads` (cells `{ x, y }`: the chunk's links' trails inside the
 * playable edge, below a wall door) is what an `anchor: 'opening'` sheet (a checkpoint booth) stands beside.
 * `street` (`{ cells, sheets }`, a `rooms[].lots: 'street'` chunk's: road cell index -> its material, and the
 * sheets that front them, null for every one) stands the sheets `art` rolls on a street lot (`streetSpots`), and
 * keeps every other building's `spacing` ring off the road cells too, so the roads stay open.
 */
export function placeBuildings(structureLayer, width, height, occupancy, interior, plan, { perRoom, storeys, art, lots = [], shore = null, landmarks = [], roads = [], street = null }, placedRects = [], sheets = new Set()) {
  const { size, spacing, doorChance } = CONFIG.buildings;
  const count = Math.max(randInt(perRoom.min, perRoom.max), landmarks.length);
  const doorCells = [];
  const storeyCounts = Object.keys(storeys).map(Number);
  const storeyWeights = storeyCounts.map((n) => storeys[n]);
  // Sheets placed so far in this chunk, for a sheet's `perChunk` cap (a church: one per chunk).
  const placedPerSheet = {};
  const capped = (key) => (placedPerSheet[key] ?? 0) >= (CONFIG.buildings.sheets[key]?.perChunk ?? Infinity);

  for (let b = 0; b < count; b++) {
    // A sheet building where the area type's `art` rolls one. No `art`, no roll: the template only.
    // A landmark `{ sheet, models }` rolls its own models (the mines' headframe).
    const landmark = b < landmarks.length && typeof landmarks[b] === 'object' ? landmarks[b] : null;
    let sheet = landmark ? landmark.sheet : b < landmarks.length ? landmarks[b] : art ? weightedKey(art, Object.keys(art), rng()) : TEMPLATE_ART;
    // A capped sheet already placed re-rolls among the rest (no extra rng until a cap is reached).
    if (b >= landmarks.length && sheet !== TEMPLATE_ART && capped(sheet)) sheet = weightedKey(art, Object.keys(art).filter((k) => !capped(k)), rng()) ?? TEMPLATE_ART;
    if (sheet !== TEMPLATE_ART) {
      const companionDoors = [];
      // A landmark fronts a street only when its sheet is listed by name (`rooms[].lots`: the airfield's hangars).
      const front = Boolean(street) && (b >= landmarks.length ? !street.sheets || street.sheets.has(sheet) : Boolean(street.sheets?.has(sheet)));
      const door = placeSheetBuilding(structureLayer, width, height, occupancy, interior, plan, sheet, placedRects, sheets, null, lots[b], shore, companionDoors, roads,
        street && { cells: street.cells, front }, landmark?.models);
      if (door !== undefined) { sheets.add(sheet); placedPerSheet[sheet] = (placedPerSheet[sheet] ?? 0) + 1; }
      if (door) doorCells.push(door);
      // An enterable companion's door after its anchor's, so the anchor keeps first call on the chunk's interiors.
      doorCells.push(...companionDoors);
      continue;
    }
    const side = randInt(size.min, size.max);
    // Footprint depth: the square roof, plus a facade row per storey above the first.
    const depth = side + weightedPick(storeyCounts, storeyWeights) - 1;

    for (let attempt = 0; attempt < 60; attempt++) {
      const bx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - side));
      const by = randInt(interior.minY, Math.max(interior.minY, interior.maxY - depth));

      // The footprint plus its spacing ring must all be free interior floor, so a
      // building can never seal a corridor, overlap water or swallow a container.
      if (!footprintInside(interior, width, height, bx - spacing, by - spacing,
        side + spacing * 2, depth + spacing * 2)) continue;

      let fits = true;
      for (let x = bx - spacing; x < bx + side + spacing && fits; x++) {
        for (let y = by - spacing; y < by + depth + spacing && fits; y++) {
          const i = idx(x, y, width);
          if (structureLayer[i] !== 0 || occupancy[i] || street?.cells.has(i)) fits = false;
        }
      }
      if (!fits) continue;

      // One bottom-run cell becomes the door. Chosen before the stamp so the loop can
      // just look the gid up per cell rather than overwriting afterwards.
      const doorX = rng() < doorChance ? randInt(bx + 1, bx + side - 2) : -1;
      const doorY = by + depth - 1;

      for (let x = bx; x < bx + side; x++) {
        for (let y = by; y < by + depth; y++) {
          // The upper storeys' facade rows, below the roof's south edge.
          if (y >= by + side) {
            structureLayer[idx(x, y, width)] = x === doorX ? 0 : BUILDING.CENTER;
            continue;
          }
          const north = y === by;
          const south = y === by + side - 1;
          const west = x === bx;
          const east = x === bx + side - 1;

          let gid;
          if (north && west) gid = BUILDING.TL;
          else if (north && east) gid = BUILDING.TR;
          else if (south && west) gid = BUILDING.BL;
          else if (south && east) gid = BUILDING.BR;
          else if (north) gid = BUILDING.T;
          // The door cell stays EMPTY. A door is an interactable, so its collider is dynamic and
          // clears when it opens; a tile here would block forever behind it.
          else if (south) gid = x === doorX && y === doorY ? 0 : BUILDING.B;
          else if (west) gid = BUILDING.L;
          else if (east) gid = BUILDING.R;
          else gid = BUILDING.CENTER;

          structureLayer[idx(x, y, width)] = gid;
        }
      }

      // Reserve the spacing ring too, so the next building keeps its distance.
      for (let x = bx - spacing; x < bx + side + spacing; x++) {
        for (let y = by - spacing; y < by + depth + spacing; y++) {
          if (inBounds(x, y, width, height)) occupancy[idx(x, y, width)] = true;
        }
      }

      // Nothing on the ground under or beside the shell. `planStructureGround` leaves any floor
      // already planned here alone, so a building stamped in a compound's courtyard stands ON the
      // yard rather than punching a ring of grass out of it.
      planStructureGround(plan, width, height,
        { minX: bx, minY: by, maxX: bx + side - 1, maxY: by + depth - 1 },
        CONFIG.structureGround.apron, () => false, null);

      // Reported after the occupancy sweep, which marks the whole footprint including the
      // doorway — nothing else may spawn on a door cell and block the entrance.
      if (doorX >= 0) doorCells.push({ x: doorX, y: doorY, lowerStorey: depth > side });
      placedRects.push({ x: bx, y: by, side, depth });
      break;
    }
  }

  return doorCells;
}

/** `art` key for the `building-and-door` nine-slice, as opposed to a `CONFIG.buildings.sheets` sheet. */
const TEMPLATE_ART = 'building-and-door';

/** A `CONFIG.buildings.sheets` sheet's JSON, read once per sheet. */
const buildingSheets = new Map();
export function buildingSheet(name) {
  if (!buildingSheets.has(name)) {
    const file = join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static', `${name}.json`);
    buildingSheets.set(name, JSON.parse(readFileSync(file, 'utf-8')));
  }
  return buildingSheets.get(name);
}

/**
 * Stamps one building from a `tools/outdoor-building-generator` sheet (`CONFIG.buildings.sheets`): a
 * variant rolled by model, facing, height and condition, every cell the sheet's own tile — footprint
 * cells solid, the roof rows above them walk-behind. It fits as the template's square does: the
 * sprite's whole rectangle plus `spacing` must be free interior floor.
 *
 * A south facing's door cell is left EMPTY for the door interactable, which draws the variant's own
 * frames from the `<sheet>-doors` atlas (`sprites`); the sheet's door tile (`sealGid`) is what
 * `attachBuildingInteriors` puts back when it seals the door. Turned facings have no door.
 *
 * The record pushed onto `placedRects` is the footprint's bounds, not the sprite's, so the containers
 * and props line the walls rather than the open ground under the roof. Returns the door cell, null
 * for a building with no door, or undefined when no spot fitted.
 *
 * A `facade` variant keeps its door tile: no door cell, no interactable. A sheet's `companions`
 * (sheet -> chance) roll a small building beside this one (an outhouse by a cabin), `spacing` off its
 * sprite: placed before this one's spacing ring is reserved, so the two may stand that close. `near`
 * is that anchor's sprite rect; each sheet placed is added to `sheets`. An enterable companion's door cell
 * (an open mausoleum by a church) is pushed onto `doors`, which `placeBuildings` adds to its door cells after
 * the anchor's own. `at` (`{ x, y }`) is the only spot tried, for a reserved lot; as a function
 * (`(w, h, object, name) => { x, y }`, a district's) it is asked for the rolled variant's lot, and null gives up.
 *
 * A sheet with `anchor: 'water-north'` (a boathouse) stands on the shore instead: one of every spot
 * `shoreSpots` finds (`shore`, from `placeBuildings`), or nowhere when there is none — never a random
 * spot. Its ground plan keeps the water under it (`planShoreGround`). Other sheets draw no extra rng.
 *
 * A sheet with `anchor: 'opening'` (a guard shack) stands beside the way in: one of the spots
 * `openingSpots` finds by `roads`, or a random spot as any sheet's when there is none.
 *
 * `street` (`{ cells, front }`, a street-lot chunk's: road cell index -> material) keeps the sprite's ring off
 * the road cells, and with `front` stands an unanchored sheet on a street lot instead: one of the spots
 * `streetSpots` finds, picked with one draw, or a random spot when there is none. Its door cell carries the
 * `walk` from the door down to the road, which `attachBuildingInteriors` lays in place of the door apron.
 */
export function placeSheetBuilding(structureLayer, width, height, occupancy, interior, plan, sheetName, placedRects, sheets, near = null, at = null, shore = null, doors = null, roads = null, street = null, modelWeights = null) {
  // A district's block (`lib/districts.mjs`) stands its buildings closer: its sub-interior names the spacing.
  const spacing = interior.spacing ?? CONFIG.buildings.spacing;
  const { models: sheetModels, facings, heights, conditions, companions, anchor: sheetAnchor, anchors, layers, facades } = CONFIG.buildings.sheets[sheetName];
  // `modelWeights`: a `{ sheet, models }` landmark's own (`rooms[].landmarks`).
  const models = modelWeights ?? sheetModels;
  const sheet = buildingSheet(sheetName);
  // `layers`: the overflow sheet a full sheet's layer variants (fortified) were packed into; looked up second.
  const overflow = layers ? buildingSheet(layers) : null;
  const variant = (n) => sheet.objects[n] ?? overflow?.objects[n];
  const roll = (weights) => weightedKey(weights, Object.keys(weights), rng());
  // Re-roll when a model doesn't come in the rolled height / facing / condition (barns: small h2 only, medium h3
  // only; concrete foundations: h1 south only), often enough that a rare model still turns up.
  let name;
  let model;
  for (let tries = 0; tries < 100 && !variant(name); tries++) {
    model = roll(models);
    name = `${model}-${roll(facings).toLowerCase()}-h${roll(heights)}-${roll(conditions)}`;
  }
  const object = variant(name);
  if (!object) throw new Error(`${sheetName}: no variant "${name}" (CONFIG.buildings.sheets)`);
  // `anchors` (model -> anchor): one model of the sheet anchored apart from the rest (the airfield's gatehouse by the way in).
  const anchor = anchors?.[model] ?? sheetAnchor;
  // `facades` (model names): that model's door is art only, kept as its tile (the city bank's, over solid portico steps).
  const enterable = object.door && object.entry !== 'facade' && !facades?.includes(model);

  const { tileWidth: tw, tileHeight: th } = sheet;
  const { x: w, y: h } = object.size;
  if (typeof at === 'function' && !(at = at(w, h, object, name))) return undefined;
  const cells = Object.values(object.tiles).map((t) => ({
    cx: t.position.x / tw - object.position.x, cy: t.position.y / th - object.position.y, gid: t.gid,
  }));
  const foot = {
    x0: Math.min(...object.footprint.map((r) => r.x)) / tw,
    y0: Math.min(...object.footprint.map((r) => r.y)) / th,
    x1: Math.max(...object.footprint.map((r) => r.x + r.width)) / tw,
    y1: Math.max(...object.footprint.map((r) => r.y + r.height)) / th,
  };

  let spots = anchor === WATER_NORTH && !at && !near
    ? shoreSpots(structureLayer, width, height, occupancy, interior, plan, shore, w, h, foot, spacing) : null;
  if (spots && spots.length === 0) return undefined;
  const roadside = anchor === OPENING && !at && !near
    ? openingSpots(structureLayer, width, height, occupancy, interior, roads, w, h, spacing) : null;
  if (roadside?.length) spots = roadside;
  const streetside = street?.front && !anchor && !at && !near
    ? streetSpots(structureLayer, width, height, occupancy, interior, street.cells, w, h, foot, spacing,
      enterable ? object.door.cell[0] : null) : null;
  if (streetside?.length) spots = streetside;

  for (let attempt = 0; attempt < (at || spots ? 1 : 60); attempt++) {
    const { bx, by, core, walk } = at ? { bx: at.x, by: at.y } : spots ? spots[randInt(0, spots.length - 1)] : near ? besideSpot(near, w, h, spacing) : {
      bx: randInt(interior.minX, Math.max(interior.minX, interior.maxX - w)),
      by: randInt(interior.minY, Math.max(interior.minY, interior.maxY - h)),
    };

    if (!spots && !footprintInside(interior, width, height, bx - spacing, by - spacing, w + spacing * 2, h + spacing * 2)) continue;

    let fits = !spots;
    for (let x = bx - spacing; x < bx + w + spacing && fits; x++) {
      for (let y = by - spacing; y < by + h + spacing && fits; y++) {
        const i = idx(x, y, width);
        if (structureLayer[i] !== 0 || occupancy[i] || (!at && street?.cells.has(i))) fits = false;
      }
    }
    if (!fits && !spots) continue;

    const doorAt = enterable ? { x: bx + object.door.cell[0], y: by + object.door.cell[1] } : null;
    let sealGid = 0;
    for (const c of cells) {
      const x = bx + c.cx;
      const y = by + c.cy;
      if (doorAt && x === doorAt.x && y === doorAt.y) {
        sealGid = c.gid;
        continue;
      }
      structureLayer[idx(x, y, width)] = c.gid;
    }

    for (const [companion, chance] of Object.entries(companions ?? {})) {
      if (rng() >= chance) continue;
      const placed = placeSheetBuilding(structureLayer, width, height, occupancy, interior, plan, companion, placedRects,
        sheets, { x: bx, y: by, w, h }, null, null, doors, null, street && { cells: street.cells, front: false });
      if (placed !== undefined) sheets.add(companion);
      if (placed) doors?.push(placed);
    }

    for (let x = bx - spacing; x < bx + w + spacing; x++) {
      for (let y = by - spacing; y < by + h + spacing; y++) {
        if (inBounds(x, y, width, height)) occupancy[idx(x, y, width)] = true;
      }
    }

    if (core) planShoreGround(plan, width, height, shore.wet, bx, by, w, h, foot, core);
    else {
      planStructureGround(plan, width, height, { minX: bx, minY: by, maxX: bx + w - 1, maxY: by + h - 1 },
        CONFIG.structureGround.apron, () => false, null);
    }

    if (!sheet.objects[name]) sheets.add(layers);   // the map loads the overflow sheet's tileset too
    placedRects.push({ x: bx + foot.x0, y: by + foot.y0, side: foot.x1 - foot.x0, depth: foot.y1 - foot.y0, sheet: sheetName, ...(streetside?.length ? { street: true } : {}) });
    if (!doorAt) return null;
    const { closed, open, highlight } = object.door.frames;
    const { interiorKind: sheetKind, interiorKinds, heightKinds, interiorNetwork: sheetNetwork, interiorNetworks, interiorNames } = CONFIG.buildings.sheets[sheetName];
    // `heightKinds` (storeys -> house kind): a two-storey home's door leads into the two-story house.
    const interiorKind = interiorKinds?.[model] ?? heightKinds?.[/-h(\d+)-/.exec(name)?.[1]] ?? sheetKind;
    // `interiorNetworks` (model -> { network, exitType, shared }): that model's door straight into a network level (the
    // mines' headframe cage into L3), joined with every other way into it (`shared`, `joinSharedLevels`).
    const net = interiorNetworks?.[model];
    const interiorNetwork = net?.network ?? sheetNetwork;
    return { ...doorAt, sealGid, sheet: sheetName, sprites: { intact: closed, damaged: open, highlight }, ...(interiorKind && !net ? { interiorKind } : {}), ...(interiorNetwork ? { interiorNetwork } : {}),
      ...(net?.exitType ? { interiorExit: net.exitType } : {}), ...(net?.shared ? { interiorShared: net.shared } : {}),
      // `interiorNames` (model -> name): that model's interior is named for it (the botanical garden's palm house).
      ...(net?.name ?? interiorNames?.[model] ? { interiorName: net?.name ?? interiorNames[model] } : {}), ...(walk ? { walk } : {}) };
  }
  return undefined;
}

/** `CONFIG.buildings.sheets[*].anchor`: the footprint on the shore, water directly north of it (under the roof rows). */
const WATER_NORTH = 'water-north';
/** `CONFIG.buildings.sheets[*].anchor`: the sprite just off a link's road, inside the playable edge (a checkpoint). */
const OPENING = 'opening';

/**
 * Every sprite corner `{ bx, by }` an `opening` sheet's w x h sprite may stand at: the sprite and its
 * `spacing` ring free interior floor, the ring clear of every `roads` cell (so the way in stays open) and
 * the sprite no more than two cells past it (beside the road, not somewhere in the chunk).
 */
function openingSpots(structureLayer, width, height, occupancy, interior, roads, w, h, spacing) {
  if (!roads?.length) return [];
  const spots = [];
  for (let by = interior.minY; by <= interior.maxY - h + 1; by++) {
    for (let bx = interior.minX; bx <= interior.maxX - w + 1; bx++) {
      let gap = Infinity;
      for (const r of roads) {
        gap = Math.min(gap, Math.max(bx - r.x, r.x - (bx + w - 1), by - r.y, r.y - (by + h - 1)));
      }
      if (gap <= spacing || gap > spacing + 2) continue;
      if (!footprintInside(interior, width, height, bx - spacing, by - spacing, w + spacing * 2, h + spacing * 2)) continue;
      let ok = true;
      for (let x = bx - spacing; x < bx + w + spacing && ok; x++) {
        for (let y = by - spacing; y < by + h + spacing && ok; y++) {
          const i = idx(x, y, width);
          if (structureLayer[i] !== 0 || occupancy[i]) ok = false;
        }
      }
      if (ok) spots.push({ bx, by });
    }
  }
  return spots;
}

/**
 * Every street lot `{ bx, by, walk }` a w x h sprite (footprint `foot`, door column `doorCol` in sprite cells,
 * null for none) may stand at, in scan order: the sprite and its `spacing` ring free interior floor and clear of
 * every `front` cell (road cell index -> material), so the road stays open, and a road cell no more than
 * `buildings.streetReach` rows past the ring, under the door (or anywhere along the footprint with no door).
 * So the footprint's south edge, where a door is, faces the road `spacing` + 1 to `spacing` + `streetReach` rows
 * off. `walk` (the door's, when the road there has a material): the 3-wide strip from the footprint down to
 * that road cell, every cell past the ring free too.
 */
function streetSpots(structureLayer, width, height, occupancy, interior, front, w, h, foot, spacing, doorCol) {
  const { streetReach } = CONFIG.buildings;
  const free = (x, y) => inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === 0 && !occupancy[idx(x, y, width)];
  const spots = [];
  for (let by = interior.minY; by <= interior.maxY - h + 1; by++) {
    for (let bx = interior.minX; bx <= interior.maxX - w + 1; bx++) {
      if (!footprintInside(interior, width, height, bx - spacing, by - spacing, w + spacing * 2, h + spacing * 2)) continue;
      let ok = true;
      for (let x = bx - spacing; x < bx + w + spacing && ok; x++) {
        for (let y = by - spacing; y < by + h + spacing && ok; y++) {
          if (!free(x, y) || front.has(idx(x, y, width))) ok = false;
        }
      }
      if (!ok) continue;
      const [x0, x1] = doorCol === null ? [bx + foot.x0, bx + foot.x1] : [bx + doorCol, bx + doorCol + 1];
      let road = -1;
      for (let y = by + h + spacing; y < by + h + spacing + streetReach && road < 0; y++) {
        for (let x = x0; x < x1 && road < 0; x++) if (inBounds(x, y, width, height) && front.has(idx(x, y, width))) road = idx(x, y, width);
      }
      if (road < 0) continue;
      const rx = road % width;
      const ry = (road - rx) / width;
      for (let y = by + h + spacing; y < ry && ok; y++) for (let x = rx - 1; x <= rx + 1 && ok; x++) if (!free(x, y)) ok = false;
      if (!ok) continue;
      const material = doorCol === null ? null : front.get(road);
      spots.push({ bx, by, walk: material ? { minX: rx - 1, maxX: rx + 1, minY: by + foot.y1, maxY: ry - 1, material } : null });
    }
  }
  return spots;
}

/**
 * Lays a street-lot door's `walk` (`streetSpots`) — the strip from the door down to the road, in the road's
 * material — as plan floor, joined to the road and so needing no grass gap from it: the door apron of a building
 * on a street lot, which a `planStructureGround` apron would cut the road with.
 */
export function planDoorWalk(plan, width, height, { minX, maxX, minY, maxY, material }) {
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (!inBounds(x, y, width, height)) continue;
      plan.floor[idx(x, y, width)] = material;
      plan.blocked[idx(x, y, width)] = 0;
    }
  }
}

/**
 * Every sprite corner `{ bx, by }` a `water-north` sheet's w x h sprite (footprint `foot`, sprite cells)
 * may stand at, in scan order. The building stands out over the water, on pilings: planned water
 * (`shore.wet`) right across the row north of the footprint, under the roof, inside a full
 * `waterMinCore`² square of it (`core`, its corner) — the size of pond the clean-up keeps; the
 * footprint's back rows may stand in it too, but its door row, and `spacing` rows south of it, are dry,
 * the way in. The sprite and its side / south ring are free interior floor (the planned-water margin,
 * `shore.reserve`, counts as free), off any `plan.keepDry` cell (a river's ford, a door's approach).
 */
function shoreSpots(structureLayer, width, height, occupancy, interior, plan, shore, w, h, foot, spacing) {
  if (!shore) return [];
  const { wet, reserve } = shore;
  const free = (x, y) => {
    if (!inBounds(x, y, width, height)) return false;
    const i = idx(x, y, width);
    return interior.mask[i] === 1 && structureLayer[i] === 0 && (!occupancy[i] || reserve[i]) && !plan.keepDry[i];
  };
  const water = (x, y) => inBounds(x, y, width, height) && wet[idx(x, y, width)] === 1;
  const core = CONFIG.groundOverlay.waterMinCore;
  // A core square, corner (x0, y0), all planned water and clear of structures.
  const coreAt = (x0, y0) => {
    for (let y = y0; y < y0 + core; y++) {
      for (let x = x0; x < x0 + core; x++) if (!water(x, y) || structureLayer[idx(x, y, width)] !== 0) return false;
    }
    return true;
  };
  const spots = [];
  for (let by = interior.minY; by <= interior.maxY - h + 1; by++) {
    for (let bx = interior.minX; bx <= interior.maxX - w + 1; bx++) {
      const fx0 = bx + foot.x0;
      const fx1 = bx + foot.x1;
      const fy0 = by + foot.y0;
      const fy1 = by + foot.y1;
      let ok = true;
      for (let x = fx0; x < fx1 && ok; x++) if (!water(x, fy0 - 1)) ok = false;
      for (let y = by; y < fy0 && ok; y++) for (let x = bx; x < bx + w && ok; x++) if (!free(x, y)) ok = false;
      for (let y = fy0; y < fy1 + spacing && ok; y++) {
        for (let x = fx0 - spacing; x < fx1 + spacing && ok; x++) {
          if (!free(x, y)) ok = false;
          else if (y >= fy1 - 1 && water(x, y)) ok = false;
        }
      }
      if (!ok) continue;
      // The core: it takes in the whole row north of the footprint and stops above the door row.
      let found = null;
      for (let y0 = fy0 - core; y0 <= fy1 - 1 - core && !found; y0++) {
        for (let x0 = fx1 - core; x0 <= fx0 && !found; x0++) if (coreAt(x0, y0)) found = { x: x0, y: y0 };
      }
      if (found) spots.push({ bx, by, core: found });
    }
  }
  return spots;
}

/**
 * A `water-north` building's ground: the footprint and its apron kept clean as `planStructureGround`
 * keeps any building's, except that planned water is never blocked, and the water under the sprite and
 * the spot's `core` square are laid as the cells' floor, so the clean-up cannot pull the shore back
 * from under the roof or erase the pond.
 */
function planShoreGround(plan, width, height, wet, bx, by, w, h, foot, core) {
  const { apron } = CONFIG.structureGround;
  const n = CONFIG.groundOverlay.waterMinCore;
  const pin = (x, y) => {
    const i = idx(x, y, width);
    if (!wet[i]) return;
    if (plan.floor[i] === null) plan.floor[i] = Material.WATER;
    plan.blocked[i] = 0;
  };
  for (let y = by; y < by + h; y++) for (let x = bx; x < bx + w; x++) pin(x, y);
  for (let y = core.y; y < core.y + n; y++) for (let x = core.x; x < core.x + n; x++) pin(x, y);
  const bounds = { minX: bx + foot.x0, minY: by + foot.y0, maxX: bx + foot.x1 - 1, maxY: by + foot.y1 - 1 };
  const kept = [];
  for (let y = bounds.minY - apron; y <= bounds.maxY + apron; y++) {
    for (let x = bounds.minX - apron; x <= bounds.maxX + apron; x++) {
      if (inBounds(x, y, width, height) && wet[idx(x, y, width)]) kept.push([idx(x, y, width), plan.blocked[idx(x, y, width)]]);
    }
  }
  planStructureGround(plan, width, height, bounds, apron, () => false, null);
  for (const [i, blocked] of kept) plan.blocked[i] = blocked;
}

/** A w x h spot `gap` cells off one side of `near` (west, east or behind it), aligned to its back or front. */
function besideSpot(near, w, h, gap) {
  const side = randInt(0, 2);
  if (side === 2) return { bx: randInt(near.x, near.x + near.w - w), by: near.y - gap - h };
  const bx = side === 0 ? near.x - gap - w : near.x + near.w + gap;
  return { bx, by: rng() < 0.5 ? near.y : near.y + near.h - h };
}

/**
 * Lays a patch of ground immediately in front of a building's door — the ground worn by people using
 * it, and the only floor a building ever gets.
 *
 * `doorApron.h` rows directly SOUTH of the door cell, centred on its column, because south is the
 * only face a door has (see `doorwayRingCells`) and therefore the only side anyone approaches from.
 * Sized at exactly `groundOverlay.minFeatureSize`, which is why it is never worn — one nibble and the
 * clean-up would erase the lot.
 *
 * The material is adopted where there is floor in reach, so a building standing in a compound's
 * courtyard simply keeps the yard's surface and this becomes a no-op, rather than laying a second
 * material inside a yard where there is no room for a grass gap between the two.
 */
export function planDoorApron(plan, width, height, doorX, doorY) {
  const { apron, doorApron } = CONFIG.structureGround;
  const halfW = Math.floor((doorApron.w - 1) / 2);
  const bounds = {
    minX: doorX - halfW,
    minY: doorY + 1,
    maxX: doorX - halfW + doorApron.w - 1,
    maxY: doorY + doorApron.h,
  };
  const material = rollFloorMaterial(plan, width, height, bounds, apron);

  planStructureGround(plan, width, height, bounds, apron,
    (x, y) => x >= bounds.minX && x <= bounds.maxX && y >= bounds.minY && y <= bounds.maxY,
    material);
}

// ─────────────────────────────────────────────────────────────────────────────
// Interactables
//
// Chests, doors, fences and every other destructible stay in `interactables[]`,
// NOT on a tile layer. Their colliders are dynamic — smashing a fence clears its
// collider at runtime — whereas tile colliders are cached as static geometry in
// MapSystem. Moving a destructible onto Layer 4 would break smash-to-clear.
// Layer 4 (`objects`) is reserved for non-destructible tile colliders.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * A fenced pen: a ring of `metal_fence_*` interactables 4-6 tiles a side, open in the middle of its
 * south run, floored over its whole footprint. Returns its record — `{ x, y, w, h, gap }`, the ring
 * running (x, y)..(x + w, y + h) and `gap` the open cell — for the container pass, which puts the
 * pen's crates against the inside of the fence (`ContainerSite.PEN`); or null when no spot fitted.
 */
export function placeFenceEnclosure(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior, plan) {
  const fenceW = randInt(3, 5);
  const fenceH = randInt(3, 5);

  for (let attempt = 0; attempt < 40; attempt++) {
    const fx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - fenceW));
    const fy = randInt(interior.minY, Math.max(interior.minY, interior.maxY - fenceH));

    if (!footprintInside(interior, width, height, fx - 1, fy - 1, fenceW + 3, fenceH + 3)) continue;

    let fits = true;
    for (let x = fx - 1; x <= fx + fenceW + 1 && fits; x++) {
      for (let y = fy - 1; y <= fy + fenceH + 1 && fits; y++) {
        if (!isPlayable(x, y, width, height, structureLayer) || occupancy[idx(x, y, width)]) {
          fits = false;
        }
      }
    }
    if (!fits) continue;

    // The pen's floor, over the WHOLE footprint including the cells the posts stand on — a fence is
    // an interactable sitting on the ground rather than a tile replacing it, and a 4-6 tile pen whose
    // floor stopped at the posts would be a 2-tile square, below `groundOverlay.minFeatureSize`. The
    // apron is the pen's own 1-tile clearance ring, which is already `materialGap` wide.
    const { fenceApron } = CONFIG.structureGround;
    const bounds = { minX: fx, minY: fy, maxX: fx + fenceW, maxY: fy + fenceH };
    const floorMaterial = rollFloorMaterial(plan, width, height, bounds, fenceApron);
    planStructureGround(plan, width, height, bounds, fenceApron,
      (x, y) => x >= fx && x <= fx + fenceW && y >= fy && y <= fy + fenceH, floorMaterial);

    for (let x = fx; x <= fx + fenceW; x++) {
      for (let y = fy; y <= fy + fenceH; y++) {
        const isTop = y === fy;
        const isBot = y === fy + fenceH;
        const isLeft = x === fx;
        const isRight = x === fx + fenceW;

        if (!isTop && !isBot && !isLeft && !isRight) continue;

        let type;
        if (isTop && isLeft) type = 'metal_fence_tl';
        else if (isTop && isRight) type = 'metal_fence_tr';
        else if (isBot && isLeft) type = 'metal_fence_bl';
        else if (isBot && isRight) type = 'metal_fence_br';
        else if (isTop) type = 'metal_fence_t';
        else if (isBot) type = 'metal_fence_b';
        else if (isLeft) type = 'metal_fence_l';
        else if (isRight) type = 'metal_fence_r';

        // The middle of the south run is the way in, and it is left as an OPEN GAP rather
        // than a gate. There is no grayscale gate art and no open/close behaviour yet, so a
        // `fence_gate` here would draw as a section of fence that merely looks cuttable —
        // worse than an obvious doorway. Restore the line below once both exist:
        //
        //   if (isBot && x === fx + Math.floor(fenceW / 2)) type = 'fence_gate';
        //
        // The cell is still marked occupied so nothing spawns in the doorway and blocks it — nor on
        // the step outside it, the pen's only way in (a sign there shuts the pen).
        if (isBot && x === fx + Math.floor(fenceW / 2)) {
          occupancy[idx(x, y, width)] = true;
          occupancy[idx(x, y + 1, width)] = true;
          continue;
        }

        interactables.push({
          id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
          type, x, y,
        });
        occupancy[idx(x, y, width)] = true;
      }
    }

    return { x: fx, y: fy, w: fenceW, h: fenceH, gap: { x: fx + Math.floor(fenceW / 2), y: fy + fenceH } };
  }
  return null;
}

/**
 * Every cell of a WALL chunk's perimeter ring a door may be punched through, in map order. (A forest
 * chunk's links are openings, which have no art and so may take any side — `planOpenings`.)
 *
 * ── THE RULE: a door needs WALKABLE FLOOR DIRECTLY BELOW IT ──────────────────
 * There is one door sprite and it is drawn face-on, from the south. The player therefore has to
 * stand SOUTH of it to be looking at its face — so the cell below a doorway must be floor the
 * player can occupy. That single requirement decides every placement in the generator:
 *
 *   map perimeter, NORTH arc    floor below is the room interior          ✓ doors go here
 *   map perimeter, SOUTH arc    below is the world outside the wall       ✗
 *   building, SOUTH wall run    floor below is the open ground outside    ✓ doors go here
 *
 * The two that work look like opposite faces but they are the same thing: in both, the wall has
 * the space the player stands in on its south side. A door on the ring's south arc is the case
 * that reads wrong — you approach it from inside, so you only ever see its back, and there is no
 * standing room on the face it presents.
 *
 * ── ...AND A FLAT THREE-CELL RUN ─────────────────────────────────────────────
 * The door must also sit in the middle of a FLAT horizontal stretch of top run: three ring cells
 * side by side, all three with interior below and no ring above any of them.
 *
 * "Both my flanks are wall" is not enough, and was the bug. The ring is a noisy circle, so it
 * descends in STAIRCASES — at a step, a cell's left and right neighbours are both wall, but they
 * belong to VERTICAL arms of the staircase. The autotiler then correctly resolves them to vertical
 * side-run pieces (`middle_left_wall_edge` / `middle_right_wall_edge`), whose cream stroke is a
 * thin vertical line, and butting that against the doorway's horizontal band is the visible
 * mismatch: a vertical stroke meeting a horizontal one at the wrong offset. Requiring no ring
 * ABOVE the three cells is what excludes a rising arm and guarantees the flanks are genuine top
 * run — which is in turn what lets `squareDoorwayFlanks` carry the run straight through.
 *
 * Computed from PERIMETER_MARK, before `resolveWallGids` runs — at door-punching time the ring
 * has no real gids yet, so "which arc is this" has to come from the geometry, which is the same
 * thing the autotiler reads later.
 */
export function doorwayRingCells(structureLayer, interior, width, height) {
  const isRing = (x, y) => inBounds(x, y, width, height)
    && structureLayer[idx(x, y, width)] === PERIMETER_MARK;
  const isInterior = (x, y) => inBounds(x, y, width, height)
    && interior.mask[idx(x, y, width)] === 1;

  const cells = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Three ring cells in a row, the door in the middle.
      if (!isRing(x - 1, y) || !isRing(x, y) || !isRing(x + 1, y)) continue;
      // Interior BELOW all three — the tiles the player stands on to face the door. This is what
      // restricts doors to the ring's north arc.
      if (!isInterior(x - 1, y + 1) || !isInterior(x, y + 1) || !isInterior(x + 1, y + 1)) continue;
      // No ring ABOVE any of them: no vertical staircase arm rising out of the run, and no pinch
      // between two lobes of interior.
      if (isRing(x - 1, y - 1) || isRing(x, y - 1) || isRing(x + 1, y - 1)) continue;
      if (isInterior(x, y - 1)) continue;
      cells.push({ x, y });
    }
  }
  return cells;
}

/**
 * Forces the two cells flanking each doorway to the FULL `top_middle_wall_edge` piece, so the wall
 * run carries straight on through the opening.
 *
 * A door is a full-height segment set INTO a wall run, not a gap between two things. So its
 * neighbours must be the same full-height run piece it interrupts — then the door's mass lines up
 * with the wall's mass and the horizontal band reads as continuous, with a doorway in it.
 *
 * Left to itself the autotiler gives the flanks something else, because it sees the punched cell as
 * a place the run STOPS: a band-end cap, or a vertical side-run piece. Band ends exist for a run
 * that genuinely stops in open ground, and neither lines up with a door.
 *
 * Corner pieces were tried here and rejected — they turn the wall down on each side into a jamb,
 * which is a different (and louder) idea than a run with a door in it.
 *
 * Must run AFTER `resolveWallGids`, which would otherwise overwrite these with its own choice.
 */
export function squareDoorwayFlanks(structureLayer, doors, width, height) {
  // `CONFIG.connections.minDoorGap` should already keep doors far enough apart for this never to
  // matter, but a wall tile written over a door cell would silently replace a map link with solid
  // wall — cheap enough to make impossible here rather than only unlikely upstream.
  const doorCells = new Set(doors.map((d) => idx(d.x, d.y, width)));

  for (const door of doors) {
    for (const dx of [-1, 1]) {
      if (!inBounds(door.x + dx, door.y, width, height)) continue;
      const i = idx(door.x + dx, door.y, width);
      if (doorCells.has(i)) continue;
      structureLayer[i] = WALL.T;
    }
  }
}

/**
 * Which north-arc cell (`doorwayRingCells`) the link to `neighbor` takes, or null when none is left.
 * The candidate nearest the neighbour's bearing wins, among those that keep the HARD spacing from
 * the doors in `used` — `connections.minDoorGap` on the same row (closer, and one door's flanking run
 * piece lands on the other) — preferring those also `connections.minSeparation` apart.
 */
function chooseDoorCell(width, room, neighbor, candidates, used) {
  // The neighbour's bearing in this map's tile space. Rooms sit far apart in world tiles, so
  // this routinely lands outside the map — clamped, it just means "as far that way as the arc
  // goes", which is the intent.
  const aimX = Math.max(0, Math.min(width - 1,
    Math.round(width / 2 + (neighbor.centerX - room.centerX))));

  const farEnough = (cell) => used.every((u) => Math.abs(u.x - cell.x) >= CONFIG.connections.minSeparation);

  const free = candidates.filter((c) => !used.some((u) => u.x === c.x && u.y === c.y));

  const gapSafe = free.filter((c) => used.every((u) => u.y !== c.y || Math.abs(u.x - c.x) >= CONFIG.connections.minDoorGap));
  if (gapSafe.length === 0) return null;

  // Then prefer a well-spaced cell, falling back to merely gap-safe rather than dropping the
  // link — a small room's north arc can be shorter than the spacing wants.
  const spaced = gapSafe.filter(farEnough);
  const pool = spaced.length > 0 ? spaced : gapSafe;

  let door = pool[0];
  for (const cell of pool) {
    if (Math.abs(cell.x - aimX) < Math.abs(door.x - aimX)) door = cell;
  }
  return door;
}

/**
 * Punch a door through the ring's north arc, linking this room to `neighbor`. WALL border only — a
 * forest chunk's links are openings instead (`placeForestOpenings`).
 *
 * Which SIDE is no longer a choice — a door needs floor below it, which only the north arc offers
 * (see `doorwayRingCells`) — so the only decision left is where along that arc. The candidate
 * nearest the neighbour's bearing wins, which keeps a link leaning toward the room it leads to
 * even though they all share one face. `used` carries the doors already placed on this map so two
 * links can neither land on the same cell nor crowd into one another.
 *
 * Returns true when a door was placed. False means the room had no usable south run left, which
 * is a dead connection and is reported by the caller.
 */
export function placeConnectionDoor(interactables, structureLayer, plan, width, height, room, neighbor, destId, mapId, idCounter, candidates, used) {
  const door = chooseDoorCell(width, room, neighbor, candidates, used);
  if (!door) return false;

  // Inward is SOUTH, always: the room is below a north-arc wall. No direction to derive now that
  // the arc is fixed.
  const inwardX = 0;
  const inwardY = 1;

  structureLayer[idx(door.x, door.y, width)] = 0;
  for (let step = 1; step <= 2; step++) {
    const py = door.y + inwardY * step;
    if (inBounds(door.x, py, width, height)) structureLayer[idx(door.x, py, width)] = 0;
  }

  // Water is solid, so a blob lapping over the doorway would make the connection a
  // dead end while still looking connected. Recorded on the ground plan rather than scrubbed out of
  // the layer, which does not exist yet — see `planDryCorridor`.
  planDryCorridor(plan, width, height, door.x, door.y, inwardX, inwardY);

  // No flanking wall is added. It made sense when the ring was three courses deep and clearing
  // the door left a ragged mouth; on a one-course ring the door already sits IN the wall, so a
  // flank is a spur hanging off the ring — and a spur is a dead end, which the art cannot cap
  // vertically. `verify-maps.mjs` proves the doorway still contains the player.

  interactables.push({
    id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
    type: CONFIG.connections.doorType,
    x: door.x,
    y: door.y,
    destination: destId,
    // A player coming in from `destId` lands two tiles below the door — the cells punched clear above —
    // off the door's own tile, so an opened door does not hand them straight back.
    arrival: { x: door.x, y: door.y + 2 },
    arrivalFacing: Facing.DOWN,
  });
  used.push(door);
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────

/** The `outdoor-walls-<material>` sheet JSON, read once per material. */
const wallSheets = new Map();
function wallSheet(material) {
  if (!wallSheets.has(material)) {
    const file = join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static', `outdoor-walls-${material}.json`);
    wallSheets.set(material, JSON.parse(readFileSync(file, 'utf-8')));
  }
  return wallSheets.get(material);
}

/**
 * Pairs each compound's wall with the building it encloses (`CONFIG.buildings.yardWalls`): the first sheet
 * building (`buildings[].sheet`) standing in its courtyard whose sheet has a pairing sets the compound's
 * `walls` to it — or to `override` (`rooms[].yardWalls`, one spec for every sheet building in the chunk).
 * `skinWalls` then rolls that compound's material from it rather than from the chunk's. Returns the count paired.
 */
export function pairCompoundWalls(compounds, buildings, width, override = null) {
  let paired = 0;
  for (const compound of compounds) {
    const yard = new Set(compound.yard);
    const building = buildings.find((b) => b.sheet && (override ?? CONFIG.buildings.yardWalls[b.sheet])
      && yard.has(idx(b.x + Math.floor(b.side / 2), b.y + Math.floor(b.depth / 2), width)));
    // A district's compound keeps the wall it names (`CONFIG.districts[*].walls`).
    if (!building || compound.walls) continue;
    compound.walls = override ?? CONFIG.buildings.yardWalls[building.sheet];
    paired++;
  }
  return paired;
}

/**
 * Redraws every grayscale `walls` piece in a material — see `CONFIG.wallMaterials`. One material per
 * wall: each compound (`compounds[].wall`) rolls its own — from its paired building's `walls`
 * (`pairCompoundWalls`; its `damage` and `overgrown` too, where given) or the chunk's — and every wall cell
 * left over is the chunk's perimeter ring and rolls one for all of it. Damage is rolled per cell, and only moves a cell to the
 * same piece in another block, so the autotiler's choice and the colliders stand. Last of the passes
 * that read the structure layer, so none of them needs to know a wall can be anything but `walls`.
 * Adds the sheets it drew from to `sheets`. Returns the count of cells redrawn.
 */
export function skinWalls(structureLayer, compounds, walls, mapId, sheets) {
  const cfg = CONFIG.wallMaterials;
  const levelOf = (damage) => {
    if (!cfg.levels[damage]) throw new Error(`${mapId}: wall damage "${damage}" is not a wallMaterials.levels key`);
    return cfg.levels[damage];
  };
  levelOf(walls.damage);
  const roll = createRng(rngSeed ^ hashString(mapId) ^ cfg.seedSalt);
  const isPiece = (gid) => gid >= WALL_FIRSTGID && gid < WALL_FIRSTGID + cfg.blockSize;
  let n = 0;

  const skin = (cells, paired = null) => {
    const materials = paired?.materials ?? walls.materials;
    const level = levelOf(paired?.damage ?? walls.damage);
    const overgrown = paired?.overgrown ?? walls.overgrown;
    const sheet = wallSheet(weightedKey(materials, Object.keys(materials), roll()));
    for (const i of cells) {
      if (!isPiece(structureLayer[i])) continue;
      const damaged = roll() < level.damaged && level.blocks.length > 0;
      const block = roll() < overgrown ? cfg.overgrownBlocks[damaged ? 'damaged' : 'intact']
        : damaged ? level.blocks[Math.floor(roll() * level.blocks.length)]
          : roll() < cfg.weathered ? 1 : 0;
      structureLayer[i] = sheet.firstgid + block * cfg.blockSize + structureLayer[i] - WALL_FIRSTGID;
      sheets.add(sheet.name);
      n++;
    }
  };

  for (const compound of compounds) skin(compound.wall, compound.walls);
  skin(structureLayer.keys());
  return n;
}
