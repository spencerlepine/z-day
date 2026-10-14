// Chunk generation: `generateRoom`, center variants, biome object placement and the boss.

import {
  applyWaterSkin, CENTER_VARIANT_TILES, gidFor, isMaterialGid, isWaterGid, LayerName, Material, PERIMETER_MARK, Tile,
} from './tiles.mjs';
import { BorderKind, Footing, InteriorFloor, INWARD_FACING, overworldMapId, Region } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';
import { areaProfile } from './area-profile.mjs';
import { randInt, rng } from './rng.mjs';
import { CELL_PX, cellFooting, OBJECT_GRIDS, weightedKey } from './biome-objects.mjs';
import { biomeCellAt, biomeObjectCandidates, cellHash, clearOfOthers, isDesert } from './biome.mjs';
import { CARDINAL_OFFSETS, createLayer, idx, inBounds, isPlayable } from './grid.mjs';
import {
  borderKindOf, computeInterior, generateBaseAndPerimeter, resolveWallGids,
} from './perimeter.mjs';
import { borderRuns, borderZones, capCanopy } from './forest-border.mjs';
import { dressOpenings, placeForestOpenings, planBorderGround, planTrail } from './openings.mjs';
import { linkStyle } from './link-style.mjs';
import { doorSprites } from './door-art.mjs';
import { planLeadIn } from './trail-lead.mjs';
import { placeLedgeLink } from './link-ledge.mjs';
import { createGroundPlan } from './ground-plan.mjs';
import { generateGroundOverlay, pathCells, planPaths } from './ground-overlay.mjs';
import {
  generateGroundUnderlay, isDryLand, markPlannedWaterOccupied, markWaterOccupied, plannedWaterMask,
} from './ground-underlay.mjs';
import {
  doorwayRingCells, markUnreachableOccupied, pairCompoundWalls, placeBuildings, placeConnectionDoor,
  placeFenceEnclosure, mountedWeaponClearance, placeMountedWeapons, placeWallCompounds, placeWaterEnemies, skinWalls, squareDoorwayFlanks,
} from './structures.mjs';
import { attachBuildingInteriors, bunkersFor, placeBunker } from './interiors.mjs';
import { placeChunkContainers } from './containers.mjs';
import { placeChunkProps } from './props.mjs';
import { allowRiverInBand, layRiver, riverCourse, riverGuard, sealRiver } from './river.mjs';
import { placeGroves, planAreaTrail, planGroves } from './area-content.mjs';
import { placeWorldEffects } from './world-effects.mjs';
import { finishHoleFloors, placePlateaus, skinPlateaus } from './plateaus.mjs';
import { placeSunkenWater } from './sunken-water.mjs';
import { dressPathSheets, roadHeading } from './path-dressing.mjs';
import { planRail } from './rail.mjs';
import { paintRunwayMarkings, placeRunwayWreck, planRunway } from './runway.mjs';
import { districtsFor, placeDistricts, remainingArt } from './districts.mjs';
import { planStreets } from './streets.mjs';

/** `plan.forestFloor`'s value inside the ring, per `InteriorFloor` (see `createGroundPlan`). */
// The ground sheets every outdoor chunk lists; any other `Material` is listed only where the chunk draws it.
const ALWAYS_LISTED_GROUND = [
  Material.GRASS, Material.DIRT, Material.GRAVEL, Material.WATER, Material.SAND, Material.FOREST_FLOOR, Material.SIDEWALK,
  Material.DIRT_ROAD, Material.DEAD_GRASS, Material.BOG, Material.SWAMP_WATER, Material.CONCRETE_FLOOR, Material.METAL_GRATE,
];
const FOREST_FLOOR_RULE ={ [InteriorFloor.BIOME]: 0, [InteriorFloor.GRASS]: -1, [InteriorFloor.FOREST_FLOOR]: 1 };

// ─────────────────────────────────────────────────────────────────────────────
// Main generation
// ─────────────────────────────────────────────────────────────────────────────

/**
 * One overworld chunk. A street-lot chunk (`rooms[].lots`, else its area type's `structures.lots`) is
 * generated twice: first as it would be without street lots, silently, only to learn where that leaves the
 * shared `rng()` stream and the interior budget; then for real from the same start, after which both are put
 * back where the plain chunk left them. So opting a chunk in re-rolls that chunk alone, never the ones after it
 * (its interiors may then run the world's `interiors.maxTotal` over by the few more doors it opened). Should the
 * street-lot pass throw, the plain chunk is kept. A district chunk (`CONFIG.districts`) is generated the same way,
 * its plain run without its districts.
 */
export function generateRoom(roomConfig, allRooms, roomIdx, connections, interiorBudget, biome) {
  // A `place`d chunk (appended to a finished layout, `scatterRoomPositions`) puts the shared `rng()` stream back where it
  // found it, so the interiors after it roll as they did without it.
  if (roomConfig.place) {
    const start = rng.state();
    const map = generateChunk(roomConfig, allRooms, roomIdx, connections, interiorBudget, biome);
    rng.restore(start);
    return map;
  }
  // A chunk linked to a `place`d one is generated without that link first, silently, to learn where the chunk leaves the
  // stream and the interior budget without it; then for real, after which both are put back (as for street lots below).
  // So appending a chunk re-rolls only the one it hangs off.
  const appended = connections.filter(([a, b]) => (a === roomIdx || b === roomIdx) && allRooms[a === roomIdx ? b : a].place);
  if (!appended.length) return generateChunk(roomConfig, allRooms, roomIdx, connections, interiorBudget, biome);
  const start = rng.state();
  const plainBudget = { ...interiorBudget };
  const { log, warn } = console;
  console.log = console.warn = () => {};
  try {
    generateChunk(roomConfig, allRooms, roomIdx, connections.filter((c) => !appended.includes(c)), plainBudget, biome);
  } finally {
    console.log = log;
    console.warn = warn;
  }
  const end = rng.state();
  rng.restore(start);
  const map = generateChunk(roomConfig, allRooms, roomIdx, connections, interiorBudget, biome);
  Object.assign(interiorBudget, plainBudget);
  rng.restore(end);
  return map;
}

/** `generateRoom` for every chunk: street lots and districts as below. */
function generateChunk(roomConfig, allRooms, roomIdx, connections, interiorBudget, biome) {
  const lots = roomConfig.lots ?? areaProfile(roomConfig).structures.lots ?? null;
  if (!lots && !districtsFor(roomConfig).length) return buildRoom(roomConfig, allRooms, roomIdx, connections, interiorBudget, biome, null);
  const start = rng.state();
  const plainBudget = { ...interiorBudget };
  const { log, warn } = console;
  console.log = console.warn = () => {};
  let plain;
  try {
    plain = buildRoom(roomConfig, allRooms, roomIdx, connections, plainBudget, biome, null, false);
  } finally {
    console.log = log;
    console.warn = warn;
  }
  const end = rng.state();
  rng.restore(start);
  let map;
  try {
    map = buildRoom(roomConfig, allRooms, roomIdx, connections, interiorBudget, biome, lots);
  } catch (error) {
    console.warn(`  ${plain.id}: WARNING street lots / districts failed (${error.message}) — kept the chunk without them`);
    map = plain;
  }
  Object.assign(interiorBudget, plainBudget);
  rng.restore(end);
  return map;
}

/** `generateRoom`'s chunk, its street lots (`lots`, null for none) on, and its districts unless `withDistricts` is false. */
function buildRoom(roomConfig, allRooms, roomIdx, connections, interiorBudget, biome, lots, withDistricts = true) {
  const { width, height, difficulty, name, globalX, globalY } = roomConfig;
  const mapId = overworldMapId(roomIdx);

  const baseLayer = createLayer(width, height, 0);
  const underlayLayer = createLayer(width, height, 0);
  const overlayLayer = createLayer(width, height, 0);
  const decorLayer = createLayer(width, height, 0);
  const objectLayer = createLayer(width, height, 0);
  const structureLayer = createLayer(width, height, 0);
  const occupancy = new Array(width * height).fill(false);
  const interactables = [];
  const idCounter = [1];
  // What the chunk IS — its border, ground, objects, structures and containers (`CONFIG.areaTypes`).
  const profile = areaProfile(roomConfig);
  // What the structural passes below want from Layer 2. Layer 2 is built from it, after them.
  // The region's own ground on top (`CONFIG.regionGround`): its patches ahead of the area type's, and
  // its structure floors unless the room names its own (`rooms[].floors`); the room's own patches
  // (`rooms[].patches`) ahead of both.
  const regional = CONFIG.regionGround[roomConfig.region] ?? null;
  const plan = createGroundPlan(width, height, {
    ...profile.ground,
    // `rooms[].regionPatches: false` keeps the region's patches out (the airfield's drained ground: no swamp bog).
    patches: [...(roomConfig.patches ?? []), ...(roomConfig.regionPatches === false ? [] : regional?.patches ?? []), ...(profile.ground.patches ?? CONFIG.groundOverlay.patches)],
    floors: roomConfig.floors ?? regional?.floors ?? null,
  });

  // 1. Layer 1 — grass base fill, and the ring that is the playable area's edge (on Layer 5 while
  // the interior, and for a wall chunk the north arc, are read off it).
  const border = borderKindOf(roomConfig);
  generateBaseAndPerimeter(baseLayer, structureLayer, width, height, border);

  // Interior mask — every object and interactable is placed against this so
  // nothing lands on or outside the ring. Computed before doors are punched,
  // since an open door would let the outside flood-fill leak into the room.
  const interior = computeInterior(structureLayer, width, height);
  for (let i = 0; i < width * height; i++) if (interior.mask[i]) plan.forestFloor[i] = FOREST_FLOOR_RULE[profile.ground.floor];

  // WALL: door candidates are enumerated ONCE, from the intact ring, before any door is punched.
  // Punching clears ring cells, so re-deriving the arc per door would let the second door see the
  // first one's opening as a gap and disqualify the cells beside it. A forest chunk instead clears the
  // ring: its edge is drawn by trees, outside it.
  const doorArc = border === BorderKind.WALL ? doorwayRingCells(structureLayer, interior, width, height) : [];
  // Bar its `wall` runs (`borderRuns`), whose ring cells stay to be drawn as wall.
  if (border === BorderKind.FOREST) {
    const runAt = borderRuns(roomConfig);
    for (let i = 0; i < width * height; i++) {
      if (structureLayer[i] === PERIMETER_MARK && !runAt(i % width, Math.floor(i / width))?.spec.wall) structureLayer[i] = 0;
    }
  }

  // 2. The world biome's ground, where it falls in this chunk's footprint: lakes and rivers anywhere,
  // the outside ground's dirt and gravel in the grass margin only — so the view past the border
  // continues the world, and the world map shows no ring of bare grass around a chunk. Never where
  // `ground-base` is empty.
  const biomeGround = new Array(width * height).fill(null);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (baseLayer[i] === 0) continue;
      const cell = biomeCellAt(biome, globalX + x, globalY + y);
      if (isDesert(biome, globalX + x, globalY + y)) plan.desert[i] = 1;
      if (cell.water) biomeGround[i] = Material.WATER;
      else if (!interior.mask[i] && structureLayer[i] === 0) biomeGround[i] = cell.patch;
    }
  }

  // Walls are occupied ground for placement purposes.
  for (let i = 0; i < width * height; i++) {
    if (structureLayer[i] !== 0) occupancy[i] = true;
  }

  const placedDoors = [];
  const myConnections = connections.filter(([a, b]) => a === roomIdx || b === roomIdx);
  const linkOf = ([a, b]) => {
    const neighborIdx = a === roomIdx ? b : a;
    return { neighbor: allRooms[neighborIdx], destId: overworldMapId(neighborIdx) };
  };
  const zones = border === BorderKind.FOREST ? borderZones(interior, width, height) : null;

  // 2a. RIVER: the chunk's own river, on the plan with the rest of the biome's water — before the
  // openings, which keep off it, and the structures, which `markPlannedWaterOccupied` keeps off it.
  const bearings = myConnections.map((link) => {
    const { neighbor } = linkOf(link);
    return Math.atan2(neighbor.centerY - roomConfig.centerY, neighbor.centerX - roomConfig.centerX);
  });
  const course = riverCourse(roomConfig, bearings);
  const river = course ? layRiver(course, roomConfig, baseLayer, interior, zones, biomeGround, plan) : null;
  if (river) {
    console.log(`  ${mapId}: river at ${Math.round((course.angle * 180) / Math.PI)}°, ${river.water.length} water cells, `
      + `a ${river.ford.length}-cell ford`);
  }

  // 2b. FOREST: the border, its openings and its ground — before anything else claims a cell, since
  // its crowns may hang over the playable edge. Each link is an opening on the side facing its
  // neighbour, a trail down it and an `area_exit` across it; the cut is CHECKED shut, against the real
  // colliders, with the triggers as the only way out. See "Openings".
  let forestBorder = null;
  // Each opening's trail (`planTrail`): its material and its cells, which the containers read.
  const trailPlans = [];
  let openings = [];
  // Ledge links climbed in this chunk (lib/link-ledge.mjs): each one's plateau, trigger and arrival.
  const ledges = [];
  if (border === BorderKind.FOREST) {
    const { opening } = CONFIG.border.forest;
    const links = myConnections.map(linkOf);
    const neighborOf = new Map(links.map((l) => [l.destId, l.neighbor]));
    const myId = parseInt(mapId, 10);
    const styleOf = (destId) => linkStyle({ id: myId, trail: profile.ground.trail }, { id: parseInt(destId, 10), trail: areaProfile(neighborOf.get(destId)).ground.trail });
    // A ledge's plateau first, so the border is packed (and checked shut) round it and no opening's trail runs into
    // it. One that finds no room is a plain gap instead, which is what its other end already is — as is one in a
    // forest path (`trail`), whose groves are meant to leave only the trail open.
    for (const l of links) {
      const style = styleOf(l.destId);
      if (style.kind !== 'ledge' || style.climb !== myId || profile.trail) continue;
      const bearing = Math.atan2(l.neighbor.centerY - roomConfig.centerY, l.neighbor.centerX - roomConfig.centerX);
      const ledge = placeLedgeLink({ mapId, roomIdx, room: roomConfig, width, height, interior, occupancy, plan, baseLayer, objectLayer, decorLayer, structureLayer, biomeGround },
        l.destId, bearing);
      if (ledge) ledges.push({ ...ledge, destId: l.destId });
      else console.log(`  ${mapId}: no room for a ledge toward ${l.destId} — a plain gap instead`);
    }
    const reserved = new Set(ledges.flatMap((l) => [...l.cells]));
    const placed = placeForestOpenings(biome, roomConfig, { baseLayer, objectLayer, structureLayer }, occupancy, interior,
      zones, biomeGround, links.filter((l) => !ledges.some((e) => e.destId === l.destId)), mapId, river ? riverGuard(river, roomConfig, zones) : [], reserved);
    forestBorder = placed.border;
    openings = placed.openings;
    planBorderGround(plan, zones);
    if (river) allowRiverInBand(river, plan);
    for (const o of placed.openings) {
      const rect = o.triggerAt(placed.flank);
      interactables.push({
        id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
        type: opening.type, x: rect.x, y: rect.y, width: rect.w, height: rect.h,
        destination: o.destId, arrival: { x: o.landing.x, y: o.landing.y }, arrivalFacing: INWARD_FACING[o.side],
      });
      const style = styleOf(o.destId);
      // A gap (or a ledge's far end, or one that found no room) is the corridor on the ground as it is: no trail. Its
      // trail lanes still mark the way in, for the containers that stand beside one (`ContainerSite.TRAIL`).
      if (style.kind !== 'trail') {
        trailPlans.push({ material: null, cells: o.trail.flat().map((c) => idx(c.x, c.y, width)) });
        continue;
      }
      const trailPlan = planTrail(plan, o, biomeGround, baseLayer, width, height, style.material);
      // A forest path's own trail (`planAreaTrail`) carries the opening's on inside.
      if (!areaProfile(roomConfig).trail) trailPlan.cells.push(...planLeadIn(roomConfig, o, style, trailPlan.material, plan, occupancy, interior, biomeGround));
      trailPlans.push(trailPlan);
    }
    for (const l of ledges) {
      interactables.push({
        id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
        type: opening.type, x: l.trigger.x, y: l.trigger.y, width: l.trigger.w, height: l.trigger.h,
        destination: l.destId, arrival: l.arrival, arrivalFacing: INWARD_FACING[l.side], link: 'ledge',
      });
    }
    // After the trails, so their floors are planned before the dressing's ground keeps patches off.
    const dressing = dressOpenings(roomConfig, placed.openings, { baseLayer, objectLayer }, occupancy, zones, biomeGround, plan);
    for (const sheet of dressing.sheets) forestBorder.sheets.add(sheet);
    console.log(`  ${mapId}: forest border — ${forestBorder.runs} run pieces + ${forestBorder.seal} clusters + ${forestBorder.deep} deep-fill trees + ${forestBorder.placed.length - forestBorder.runs - forestBorder.seal - forestBorder.deep - forestBorder.capPieces} edge trees and bushes `
      + `+ ${forestBorder.caps} caps (${forestBorder.capPieces} logs and rocks), `
      + `shut against a ${CONFIG.border.forest.player.w}x${CONFIG.border.forest.player.h} box with ${placed.openings.length} opening(s): `
      + placed.openings.map((o, k) => `${o.side} toward ${o.destId} (${o.degrees}° off, trigger ${o.inset} out, ${trailPlans[k].material ? `${trailPlans[k].cells.length}-cell ${trailPlans[k].material} trail` : 'a plain gap'})`).join(', ')
      + ledges.map((l) => `, a ledge ${l.side} toward ${l.destId} (${l.degrees}° off)`).join('')
      + (placed.openings.length ? `; triggers flank ${placed.flank}, ${dressing.placed.length} trees and bushes dressing their flanks` : ''));
  }

  // 2c. The area type's own ground inside the ring: a forest path's trail and clearing, and the
  // groves' blobs — occupied now, so nothing below lands in them; their trees go in with the biome's.
  const trail = planAreaTrail(roomConfig, openings, plan, occupancy, interior, biomeGround);
  const openingCells = openings.flatMap((o) => [...o.cells, ...o.trail.flat().map((c) => idx(c.x, c.y, width)), idx(o.arrival.x, o.arrival.y, width)]);
  const groves = planGroves(roomConfig, plan, occupancy, interior, biomeGround, openingCells, trail);
  if (trail) console.log(`  ${mapId}: trail — ${trail.cells.size} trail cells, a ${trail.corridor.size}-cell corridor to the clearing at (${trail.hub.x}, ${trail.hub.y})`);
  // The room's railway, if it has one (`rooms[].rail`): planned like a trail, before anything is built.
  const rail = planRail(roomConfig, plan, occupancy, interior, biomeGround);
  if (rail) console.log(`  ${mapId}: railway — ${rail.cells.length} bed cells, turning at (${rail.turn.x}, ${rail.turn.y}) to the ${rail.turn.toward.join(' and ')}`);
  // An airfield's runway, taxiway and apron (`rooms[].runway`, lib/runway.mjs): planned the same way, and a path, so the
  // props that stand beside paths (its edge lights) line it.
  const runway = planRunway(roomConfig, plan, occupancy, interior, biomeGround);
  if (runway) {
    for (const i of runway.cells) plan.path[i] = 1;
    const { runway: r, apron: a } = runway;
    console.log(`  ${mapId}: runway — ${r.x1 - r.x0 + 1}x${r.y1 - r.y0 + 1} at (${r.x0}, ${r.y0}), ${a ? `a ${a.x1 - a.x0 + 1}x${a.y1 - a.y0 + 1} apron at (${a.x0}, ${a.y0})` : 'no apron'}`);
  }

  // 3. The water the structural passes have to keep out of. A pre-image, because Layer 2 is now
  // built AFTER them — see `markPlannedWaterOccupied` for why that inversion is necessary and what
  // it costs.
  const preWater = occupancy.slice();
  const plannedWater = markPlannedWaterOccupied(occupancy, width, height, interior, biomeGround, plan);
  // The dry cells only that reservation took: walk-through ground cover may still grow on them
  // (cattails and reeds live exactly there), since it blocks nothing a structure could need.
  const waterReserve = occupancy.map((o, i) => o && !preWater[i]);
  console.log(`  ${mapId}: ${plannedWater} cells reserved around planned water`);

  // 4. WALL: connection doors (interactables, punched through the ring's NORTH arc only — a door needs
  // floor below it, see `doorwayRingCells`). A forest chunk's links are its openings, above.
  const linkDoors = [];
  if (border === BorderKind.WALL) {
    for (const link of myConnections) {
      const { neighbor, destId } = linkOf(link);
      const ok = placeConnectionDoor(interactables, structureLayer, plan, width, height,
        roomConfig, neighbor, destId, mapId, idCounter, doorArc, placedDoors);
      if (!ok) {
        // `findConnections` caps every chunk at its `doorCapacity`, so this is a bug, not bad luck —
        // and the neighbour may already have placed its half, which would ship as a one-way door.
        throw new Error(`${mapId}: no usable north-arc wall run left for the link to ${destId}`);
      }
      linkDoors.push(interactables[interactables.length - 1]);
    }

    // Punching a door clears its cell plus two inward and can leave a one-cell fragment of
    // ring stranded beside it, which draws as a lone floating block. Only fully isolated cells
    // go — a door legitimately leaves TWO open ends, and pruning those would unravel the ring.
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = idx(x, y, width);
        if (structureLayer[i] !== PERIMETER_MARK) continue;
        const attached = CARDINAL_OFFSETS.some(({ dx, dy }) =>
          inBounds(x + dx, y + dy, width, height)
          && structureLayer[idx(x + dx, y + dy, width)] === PERIMETER_MARK);
        if (!attached) structureLayer[i] = 0;
      }
    }
    console.log(`  ${mapId}: ${placedDoors.length}/${myConnections.length} connection doors on a ${doorArc.length}-cell north arc`);
  }

  // 4b. Districts (`CONFIG.districts`, lib/districts.mjs): a planned block — its wall, lanes and buildings —
  // ahead of the plateaus and the chunk's own structures, which fill in round it; merged into their records below. Null, and no
  // draw, for a room with none.
  const districts = withDistricts ? placeDistricts({ mapId, room: roomConfig, width, height, interior, occupancy, plan,
    structureLayer, objectLayer, interactables, idCounter, openings, placedDoors }) : null;
  // 4b'. A city's street grid (`rooms[].streets`, lib/streets.mjs): the districts' lanes and the trails carried on across
  // the chunk, before every structure but the districts. Null, and nothing laid, for a room with none.
  const streets = planStreets(roomConfig, { width, height, interior, plan, occupancy, structureLayer, objectLayer, biomeGround, openings, districts });
  if (streets) console.log(`  ${mapId}: street grid — ${streets.cells.size} cells`);

  // 4c. Plateaus and holes (`CONFIG.plateaus`, `lib/plateaus.mjs`): raised ground with ledges and
  // stairs. Before the other structures — a plateau three levels high needs the most open ground of
  // anything placed, and finds none once the compounds and buildings are down — which then keep off
  // its ledges and stairs (occupied); its top and a hole's floor stay free. Before Layer 2, which the
  // plan keeps off them.
  const plateaus = placePlateaus({ mapId, roomIdx, room: roomConfig, width, height, interior, occupancy, plan,
    baseLayer, objectLayer, decorLayer, structureLayer });
  // With the ledge links' own, placed back at 2b.
  for (const l of ledges) {
    plateaus.placed.push(...l.placed);
    for (const sheet of l.sheets) plateaus.sheets.add(sheet);
  }

  // 5. Walled compounds. First of the structural passes, since they are the largest thing
  // placed and the least able to find a gap once the room is busy — a compound is several
  // times a building's footprint, so going second left most rooms with one or none.
  const compoundRects = [...(districts?.compounds ?? [])];
  const compoundCount = placeWallCompounds(structureLayer, width, height, occupancy, interior, plan, profile.structures.compounds, compoundRects);
  console.log(`  ${mapId}: ${compoundCount} wall compounds`);

  // 6. Buildings. After the compounds and before containers: still structural, but small
  // enough to find a spot in what is left — including inside a compound's courtyard, which
  // is what turns one into a walled yard rather than an empty lot.
  const buildingRects = [];
  const buildingSheets = new Set();
  // The ways in, for an `anchor: 'opening'` sheet (a checkpoint booth): each opening's trail inside the
  // playable edge and its arrival, the two cells punched below a wall door.
  const roads = [
    ...openings.flatMap((o) => [...o.trail.flat().filter((c) => interior.mask[idx(c.x, c.y, width)]), o.arrival]),
    ...placedDoors.flatMap((d) => [{ x: d.x, y: d.y + 1 }, { x: d.x, y: d.y + 2 }]),
  ];
  // Street lots (`rooms[].lots`): the paths drawn now rather than with Layer 2 (`planPaths`), so the buildings
  // know where the roads will run — every brushed cell nothing has claimed yet, plus the `roads` above.
  let street = null;
  if (lots) {
    plan.pathSpecs = planPaths(plan, width, height);
    const cells = new Map();
    for (const [i, material] of pathCells(plan.pathSpecs, width, height, interior, plan.desert)) {
      if (structureLayer[i] === 0 && plan.floor[i] === null && !plan.blocked[i] && biomeGround[i] !== Material.WATER) cells.set(i, material);
    }
    for (const c of roads) cells.set(idx(c.x, c.y, width), plan.floor[idx(c.x, c.y, width)]);
    // The runway and apron are streets too: the hangars and the terminal front them.
    for (const i of runway?.cells ?? []) cells.set(i, plan.floor[i]);
    // And the street grid: the city's blocks front it.
    for (const i of streets?.cells ?? []) cells.set(i, plan.floor[i]);
    street = { cells, sheets: lots === 'street' ? null : new Set(lots) };
  }
  const buildingDoorCells = placeBuildings(structureLayer, width, height, occupancy, interior, plan,
    { perRoom: roomConfig.buildings ?? profile.structures.buildings, art: remainingArt(districts, roomConfig.art ?? profile.structures.art), lots: trail?.lot ? [trail.lot] : [], landmarks: roomConfig.landmarks ?? [], roads, street,
      // A water-edge sheet's shore (`anchor` in `CONFIG.buildings.sheets`): the planned water and the margin reserved round it.
      shore: { wet: plannedWaterMask(width, height, interior, biomeGround, plan), reserve: waterReserve } }, buildingRects, buildingSheets);
  // The districts' buildings after the chunk's own, so a landmark keeps first call on the interiors.
  if (districts) {
    buildingDoorCells.push(...districts.doors);
    buildingRects.push(...districts.buildings);
    for (const sheet of districts.sheets) buildingSheets.add(sheet);
  }
  // `rooms[].interiorKinds` (sheet -> house kind): this chunk's doors of that sheet lead into that kind
  // (Southern Fields' homes are farmhouses).
  for (const cell of buildingDoorCells) {
    const kind = roomConfig.interiorKinds?.[cell.sheet];
    if (kind) cell.interiorKind = kind;
  }

  // 6b. Interiors behind those doors. Runs here, immediately after the buildings, because a
  // sealed-up door cell has to go back to being wall BEFORE `resolveWallGids` and the
  // reachability sweep read the final structure layer.
  const interiorSpecs = attachBuildingInteriors(interactables, structureLayer, width, height, plan,
    buildingDoorCells, mapId, roomIdx, difficulty, name, idCounter, interiorBudget,
    roomConfig.interiorWalls ?? CONFIG.interiorMaterials.byRegion[roomConfig.region], roomConfig.interiorLore, districts?.maxInteriors ?? roomConfig.maxInteriors);
  console.log(`  ${mapId}: ${buildingDoorCells.length} building doors — ${interiorSpecs.length} lead to interiors, `
    + `${buildingDoorCells.length - interiorSpecs.length} sealed`);
  if (street) console.log(`  ${mapId}: ${buildingRects.filter((b) => b.street).length} of ${buildingRects.length} buildings on street lots`);

  // 7. Fence enclosures. Last of the structural passes, and the last thing to write to the ground
  // plan — a pen is the only one small enough to pitch inside a compound's courtyard AND outside
  // every wall, so it is also the one most likely to want to adopt a surface rather than lay one.
  const fenceCount = randInt(profile.structures.pens.min, profile.structures.pens.max);
  const pens = [...(districts?.pens ?? [])];
  for (let f = 0; f < fenceCount; f++) {
    const pen = placeFenceEnclosure(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior, plan);
    if (pen) pens.push(pen);
  }
  // A fenced district's yard (the junkyard), kept clear of the structures above, is free again for its props and crates.
  for (const i of districts?.openYards ?? []) occupancy[i] = false;

  // 8. Layer 2 — dirt / gravel / water blobs and paths, LAST of the ground passes.
  //
  // It used to be step 2, which was the whole bug: the patches were finished and resolved to gids
  // before a single wall existed, so a blob ran straight through a compound and out the far side,
  // and a courtyard's surface was whatever noise happened to fall there. Now every structure has
  // already said what it wants of the ground (`plan`), so the free-form paint is clipped out of the
  // town and each enclosure is surfaced from its own footprint.
  const overlay = generateGroundOverlay(overlayLayer, width, height, interior, biomeGround, plan, baseLayer);
  console.log(`  ${mapId}: overlay — ${overlay.cells} cells, ${overlay.floored} structure floor, `
    + `${overlay.clipped} clipped by structures, ${overlay.worn} worn, ${overlay.erased} erased (undersized), `
    + `${overlay.separated} erased (material gap), ${overlay.thinned} erased (too thin), `
    + `${overlay.hardEdge} single-side fallback, ${overlay.ambiguousDiagonals} ambiguous diagonals, `
    + `${overlay.fords} fords`);
  // 8a. A hole's floor is the full dirt tile, never an edge (`finishHoleFloors`).
  finishHoleFloors(overlayLayer, plateaus.placed, width);

  // 8b. Layer 1b — sand and forest floor, from the finished overlay. Nothing below reads it but the
  // biome objects (nothing grows on sand), so where it lands moves no door, container or spawn.
  const underlay = generateGroundUnderlay(underlayLayer, overlayLayer, baseLayer, width, height, globalX, globalY, plan, biome);
  console.log(`  ${mapId}: underlay — ${underlay.cells} cells (${underlay.filled} desert/forest fill), `
    + `${underlay.erased} erased in clean-up, ${underlay.hardEdge} single-side fallback`);
  // And a plateau's pieces on forest floor take its ledge material, so its rim continues that ground.
  skinPlateaus(objectLayer, decorLayer, underlayLayer, plateaus.sheets);

  // 8c. Sunken water (`CONFIG.sunkenWater`, `lib/sunken-water.mjs`): the bigger ponds drawn below the
  // ground, behind a bank — from the finished water and shore ground, before the water is occupied.
  const sunken = placeSunkenWater({ mapId, roomIdx, room: roomConfig, width, height, interior, occupancy, waterReserve,
    interactables, baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer, skinned: Boolean(regional?.water) });

  // 9. Water blocks movement, so treat the FINISHED water as occupied — nothing below may be placed
  // in it, or it would be unreachable. The pre-image at step 3 covered the structural passes; this is
  // the real thing, and it is what the containers, signs, spawn point and boss are held to.
  const waterCells = markWaterOccupied(overlayLayer, occupancy);
  console.log(`  ${mapId}: ${waterCells} impassable water cells`);

  // Every arrival must be dry ground: water is solid, and a player landed in it is wedged.
  for (const it of interactables) {
    if (it.arrival && !isDryLand(overlayLayer, width, it.arrival.x, it.arrival.y)) {
      throw new Error(`${mapId}: the arrival (${it.arrival.x}, ${it.arrival.y}) from ${it.destination} ended up in water`);
    }
  }

  // 9b. RIVER: the band closed round the river's ends, against the finished ground and the real
  // colliders — before anything below could stand in a plug's way.
  const riverPlugs = river
    ? sealRiver(course, river, roomConfig, { baseLayer, underlayLayer, overlayLayer, objectLayer, structureLayer }, occupancy, interactables,
      new Set(openings.flatMap((o) => [...o.cells].filter((i) => !o.beside.has(i)))).union(new Set(openingCells)), zones, mapId)
    : null;
  if (riverPlugs) console.log(`  ${mapId}: river sealed with ${riverPlugs.placed.length} plug(s) round its ends`);

  // The runway, held free of structures until now, is open ground again for the props (the aircraft) and what follows.
  for (const i of runway?.cells ?? []) if (!isWaterGid(overlayLayer[i])) occupancy[i] = false;
  // So is the street grid (its abandoned buses and trucks).
  for (const i of streets?.cells ?? []) if (!isWaterGid(overlayLayer[i])) occupancy[i] = false;

  // 10. Seal off any floor the player cannot reach, so nothing below is placed there.
  const strandedCells = markUnreachableOccupied(structureLayer, overlayLayer, occupancy, width, height, interior);
  if (strandedCells > 0) console.log(`  ${mapId}: ${strandedCells} unreachable floor cells sealed`);

  // 10a. The runway's airliner wreck and paint (lib/runway.mjs), the wreck, thresholds and designators kept clear of the props.
  const runwayLayers = { width, overlayLayer, decorLayer, objectLayer, structureLayer, occupancy };
  const runwaySheets = [...placeRunwayWreck(runway, runwayLayers), ...paintRunwayMarkings(runway, runwayLayers)];

  // 10b. Man-made props (`CONFIG.props`): against the structures above and beside the paths — after
  // the finished water and the unreachable sweep, which they are held to, and before the containers
  // and everything after them, which keep off them. See `lib/props.mjs`.
  const props = placeChunkProps({
    mapId, roomIdx, room: roomConfig, width, height, interior, occupancy, waterReserve, interactables,
    layers: { baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer },
    structures: { compounds: compoundRects, buildings: buildingRects, pens, trails: [...trailPlans.map((t) => t.cells), ...(trail ? [[...trail.cells]] : [])], path: plan.path },
  });
  for (const sheet of runwaySheets) props.sheets.add(sheet);
  // A styled district fence's pieces and gate arches (`placeFenceRing`: the botanical garden's wrought iron).
  for (const sheet of districts?.propSheets ?? []) props.sheets.add(sheet);

  // 11. Containers, against the walls of the structures above (and a little open ground) — after
  // the finished water and the unreachable sweep, which they are held to, and before the signs, the
  // spawn, the boss and the biome's objects, which keep clear of them. See `lib/containers.mjs`.
  const containers = placeChunkContainers({
    mapId, roomIdx, width, height, interior, occupancy, interactables,
    layers: { baseLayer, overlayLayer, decorLayer, objectLayer, structureLayer },
    structures: { pens, compounds: compoundRects, buildings: buildingRects, trails: [...trailPlans.map((t) => t.cells), ...(trail ? [[...trail.cells]] : [])] },
    siteScale: { ...profile.containers, ...roomConfig.containers },
    siteTypes: roomConfig.containerTypes,
  });
  console.log(`  ${mapId}: ${Object.values(containers).reduce((a, b) => a + b, 0)} containers — `
    + Object.entries(containers).filter(([, k]) => k > 0).map(([site, k]) => `${k} ${site}`).join(', '));

  // 12. Signs
  const signCount = randInt(profile.structures.signs.min, profile.structures.signs.max);
  for (let s = 0; s < signCount; s++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const x = randInt(interior.minX, interior.maxX);
      const y = randInt(interior.minY, interior.maxY);
      if (isPlayable(x, y, width, height, structureLayer) && interior.mask[idx(x, y, width)] && !occupancy[idx(x, y, width)]) {
        // A hash, not the rng: picking the art leaves every later roll of the chunk where it was.
        const art = profile.structures.signs.art;
        const frame = weightedKey(art, Object.keys(art), cellHash(x, y, roomIdx));
        interactables.push({
          id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
          type: 'wooden_sign',
          x, y,
          dialog: { pages: [`You are in ${name}. Difficulty: ${difficulty}.`] },
          sprites: { intact: frame, damaged: frame, highlight: `${frame}-highlight` },
        });
        occupancy[idx(x, y, width)] = true;
        break;
      }
    }
  }

  if (border === BorderKind.WALL || structureLayer.includes(PERIMETER_MARK)) {
    // 13. Perimeter wall art (a forest border's `wall` runs too). Last of the structure passes: the piece each ring cell
    // needs depends on the final shape, after doors are punched and gaps sealed.
    const unresolvedWalls = resolveWallGids(structureLayer, interior, width, height);
    if (unresolvedWalls > 0) {
      console.log(`  ${mapId}: ${unresolvedWalls} wall cells with no drawable piece`);
    }

    // 13b. Squares up each doorway's neighbours. After the autotiler, which treats the punched cell
    // as a place the run stops and caps it — see `squareDoorwayFlanks`.
    squareDoorwayFlanks(structureLayer, placedDoors, width, height);
  }

  // 14. Layer 3 — cosmetic decor.
  // generateDecor(decorLayer, width, height, structureLayer, occupancy, interior); // disabled: rocks/pebbles look bad

  // 15. Spawn point. Must be dry land AND unoccupied — water is solid, so spawning in
  // it would wedge the player inside a collider on a fresh game.
  const isValidSpawn = (x, y) =>
    isPlayable(x, y, width, height, structureLayer)
    && !occupancy[idx(x, y, width)]
    && isDryLand(overlayLayer, width, x, y);

  let spawnX = Math.floor(width / 2);
  let spawnY = Math.floor(height / 2);
  let spawnFound = false;

  for (let r = 0; r < 10 && !spawnFound; r++) {
    const tx = spawnX + randInt(-r, r);
    const ty = spawnY + randInt(-r, r);
    if (!isValidSpawn(tx, ty)) continue;
    spawnX = tx;
    spawnY = ty;
    spawnFound = true;
  }

  // Fallback: the random probes above can all miss on a crowded map, and the map
  // center itself may be water or a container. Sweep the interior for the valid tile
  // nearest the center rather than shipping a spawn point inside a collider.
  if (!spawnFound) {
    let bestDist = Infinity;
    for (let y = interior.minY; y <= interior.maxY; y++) {
      for (let x = interior.minX; x <= interior.maxX; x++) {
        if (!isValidSpawn(x, y)) continue;
        const dx = x - width / 2;
        const dy = y - height / 2;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) { bestDist = dist; spawnX = x; spawnY = y; spawnFound = true; }
      }
    }
  }
  if (!spawnFound) console.warn(`  ${mapId}: WARNING no valid spawn tile found`);

  // The authored boss for this chunk, if CONFIG.bosses names one. Placed against the same
  // `isValidSpawn` predicate the player's arrival tile uses — a boss dropped into a collider
  // or a river wedges permanently, and its hitbox is the largest in the game.
  const boss = placeBoss(mapId, roomIdx, spawnX, spawnY, isValidSpawn);

  // The authored bunkers, if CONFIG.bunkers names any — placed like the boss, and before the keep-clear
  // list is built so everything after keeps off their hatches and the tiles a player climbs out onto.
  const groundAt = (x, y, material) => inBounds(x, y, width, height) && isMaterialGid(overlayLayer[idx(x, y, width)], material);
  for (const cfg of bunkersFor(roomIdx)) {
    const bunker = placeBunker(cfg, mapId, spawnX, spawnY, isValidSpawn, interactables, idCounter, difficulty, interiorSpecs.length, groundAt);
    if (!bunker) continue;
    interactables.push(bunker.entrance);
    interiorSpecs.push(bunker.spec);
  }

  // The biome's objects, LAST — every door, container, spawn and boss is fixed by now, so each one
  // only has to keep clear of what is already here, never of something placed after it. `r` is the
  // Chebyshev distance kept: 2 round the spawn, the boss and a door and its approach; 1 (not touching)
  // round a crate, sign or fence piece — the footprint ring already keeps those reachable, and a
  // fenced town at 2 tiles would leave no ground for a tree.
  const keepClear = [{ x: spawnX, y: spawnY, r: 2 }, ...(boss ? [{ x: boss.x, y: boss.y, r: 2 }] : [])];
  // An opening's corridor, trail and arrival are already occupied, so its trigger needs nothing here.
  for (const it of interactables) {
    if (it.type === 'area_exit') continue;
    // A 2-wide mine portal keeps clear round both its cells.
    for (let k = 1; k < (it.width ?? 1); k++) keepClear.push({ x: it.x + k, y: it.y, r: 2 }, { x: it.x + k, y: it.y + 2, r: 2 });
    keepClear.push({ x: it.x, y: it.y, r: it.destination ? 2 : 1 });
    if (it.destination) keepClear.push({ x: it.x, y: it.y + 2, r: 2 });
  }
  // Mounted guns, now that everything they must keep clear of is fixed, and before the biome's
  // trees, which then keep clear of them in turn.
  const mountedWeapons = placeMountedWeapons(mapId, roomIdx, roomConfig.name, compoundRects, keepClear, isValidSpawn);
  for (const gun of mountedWeapons) {
    const clear = mountedWeaponClearance(gun.type);
    keepClear.push({ x: gun.x, y: gun.y, r: Math.max(clear.x, clear.y) + 1 });
  }
  if (mountedWeapons.length) console.log(`  ${mapId}: ${mountedWeapons.length} mounted weapon(s)`);
  // The groves' trees first: everything they must not cut off is fixed, and the biome's own objects
  // then keep their walkable ring round them as round anything else.
  const groveTrees = groves
    ? placeGroves(groves, biome, roomConfig, { baseLayer, underlayLayer, overlayLayer, objectLayer, structureLayer }, occupancy, interior, keepClear,
      interactables, { x: spawnX, y: spawnY },
      [{ x: spawnX, y: spawnY }, ...(boss ? [boss] : []), ...interactables.filter((it) => it.arrival).map((it) => it.arrival), ...mountedWeapons])
    : null;
  if (groveTrees) {
    console.log(`  ${mapId}: groves — ${groveTrees.kept} kept, ${groveTrees.dropped} taken out (would cut something off), `
      + `${groveTrees.stranded} cells behind them, ${groveTrees.caps} caps; ${Object.entries(groveTrees.placed).map(([kind, k]) => `${k} ${kind}`).join(', ') || 'no trees'}`);
  }
  const insideChance = (role, wx, wy) => {
    const x = wx - globalX;
    const y = wy - globalY;
    return inBounds(x, y, width, height) && interior.mask[idx(x, y, width)] ? profile.objects.inside[role] : undefined;
  };
  const biomeObjects = placeBiomeObjects(biome, roomConfig, { baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer },
    occupancy, interior, keepClear, insideChance, waterReserve);
  console.log(`  ${mapId}: biome objects — ${Object.entries(biomeObjects.placed).map(([kind, n]) => `${n} ${kind}`).join(', ') || 'none'}`);
  // Last of the objects: no pocket the passes above closed over the player is left standing under the trees.
  const canopy = capCanopy(roomConfig, { baseLayer, underlayLayer, overlayLayer, objectLayer, structureLayer }, occupancy, interior, zones,
    interactables.filter((it) => it.destination).map((it) => ({
      x0: it.x * CELL_PX, y0: it.y * CELL_PX, x1: (it.x + (it.width ?? 1)) * CELL_PX, y1: (it.y + (it.height ?? 1)) * CELL_PX,
    })));
  for (const sheet of canopy.sheets) biomeObjects.sheets.add(sheet);
  if (canopy.caps) console.log(`  ${mapId}: ${canopy.caps} cap(s) where a later pass closed the canopy over the player`);

  // Ambient effects (`CONFIG.worldEffects`), after everything they must keep off; they occupy
  // nothing, so nothing after them needs to know. Before the texture variants, so footing reads
  // a full tile as its plain CENTER gid like every pass above.
  const effects = placeWorldEffects({
    mapId, room: roomConfig, width, height, interior, occupancy, interactables, keepClear, spawn: { x: spawnX, y: spawnY },
    layers: { baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer },
  });
  if (effects.length) {
    const byType = {};
    for (const fx of effects) byType[fx.type] = (byType[fx.type] ?? 0) + 1;
    console.log(`  ${mapId}: effects — ${Object.entries(byType).map(([type, n]) => `${n} ${type}`).join(', ')}`);
  }

  // Wall materials, once every pass that reads the structure layer is done (`CONFIG.wallMaterials`).
  const wallSheets = new Set();
  // A compound's wall after the building in its courtyard (`CONFIG.buildings.yardWalls`, `rooms[].yardWalls`).
  const pairedWalls = pairCompoundWalls(compoundRects, buildingRects, width, roomConfig.yardWalls);
  if (pairedWalls) console.log(`  ${mapId}: ${pairedWalls} compound wall(s) paired with the building inside`);
  const ring = {};
  const skinned = skinWalls(structureLayer, compoundRects, roomConfig.walls ?? profile.structures.walls, mapId, wallSheets, ring);
  // The links through the ring, drawn in the material it was skinned in (`CONFIG.doorArt`).
  for (const door of linkDoors) {
    const sprites = doorSprites(door.type, ring.material, 'outdoor');
    if (sprites) door.sprites = sprites;
  }
  console.log(`  ${mapId}: ${skinned} wall cells drawn in ${[...wallSheets].join(', ') || 'no material'}`);

  // Texture, LAST: every pass above reads a full tile as the plain CENTER gid, and none of them
  // needs to know variants exist. A salt per layer, so the grass under a dirt patch does not vary
  // in lockstep with it (only the top one shows, but the minimap averages all of them).
  if (regional?.water) console.log(`  ${mapId}: ${applyWaterSkin(overlayLayer, regional.water)} water tiles drawn as ${regional.water}`);
  // Swamp zombies, on the swamp skin's full tiles — before the centre variants below, which would hide them.
  const placedEnemies = regional?.water === Material.SWAMP_WATER
    ? placeWaterEnemies(mapId, roomIdx, overlayLayer, objectLayer, structureLayer, width, height,
      [{ x: spawnX, y: spawnY }, ...(boss ? [boss] : []), ...interactables.filter((it) => it.arrival).map((it) => it.arrival)])
    : [];
  if (placedEnemies.length) console.log(`  ${mapId}: ${placedEnemies.length} water enemy(ies)`);
  const { salt } = CONFIG.groundVariants;
  const dressed = dressPathSheets(overlayLayer, width, height, globalX, globalY, salt + 3);
  if (Object.values(dressed).some(Boolean)) {
    console.log(`  ${mapId}: path sheets — ${Object.entries(dressed).filter(([, n]) => n).map(([kind, n]) => `${n} ${kind}`).join(', ')}`);
  }
  const varied = applyCenterVariants(baseLayer, width, height, globalX, globalY, salt)
    + applyCenterVariants(underlayLayer, width, height, globalX, globalY, salt + 1)
    + applyCenterVariants(overlayLayer, width, height, globalX, globalY, salt + 2);
  console.log(`  ${mapId}: ${varied} full ground tiles given a texture variant`);

  return {
    interiorSpecs,
    id: mapId,
    globalPosistion: { x: globalX, y: globalY },
    name,
    width,
    height,
    tileSize: 16,
    difficulty,
    ...(roomConfig.spawn ? { spawn: roomConfig.spawn } : {}),
    // Always false here — this is an outdoor chunk. The interior rooms generated by
    // `generateInteriorRoom` set it true, which keeps them off the world minimap and opens them
    // in ROOM view (see MapOverlay.ts).
    indoor: false,
    spawnX,
    spawnY,
    tilesets: [
      ...ALWAYS_LISTED_GROUND,
      // Every other ground sheet this chunk drew (path sheets, crop rows, rock/snow/ash patches and plateau tops).
      ...Object.values(Material).filter((m) => !ALWAYS_LISTED_GROUND.includes(m)
        && [baseLayer, underlayLayer, overlayLayer].some((layer) => layer.some((gid) => isMaterialGid(gid, m)))),
      'rocks',
      // Nine-slice structure sheets. `walls` is the autotile a wall chunk's ring and the compounds are pieced from, and
      // `walls-<material>` the sheets `skinWalls` redrew them in; `building-and-door` supplies the door and sign frames. All are object
      // sheets, so they carry their own per-tile collision and overhead flags.
      'walls',
      ...wallSheets,
      'building-and-door',
      // And the building sheets it placed from (`CONFIG.buildings.sheets`).
      ...buildingSheets,
      // The biome object sheets this chunk actually placed from — a chunk loads only what it lists.
      ...CONFIG.biome.objects.sheets.filter((sheet) => [biomeObjects, forestBorder, groveTrees, riverPlugs].some((placed) => placed?.sheets.has(sheet))),
      // And the prop sheets it placed from (`CONFIG.props`).
      ...CONFIG.props.sheets.filter((sheet) => props.sheets.has(sheet) || forestBorder?.sheets.has(sheet)),
      // And the ledges, where it has a plateau.
      ...plateaus.sheets,
      // And the sunken water's banks, where a pond sank.
      ...sunken.sheets,
    ],
    layers: [
      { name: LayerName.GROUND_BASE, data: baseLayer },
      { name: LayerName.GROUND_UNDERLAY, data: underlayLayer },
      { name: LayerName.GROUND_OVERLAY, data: overlayLayer },
      { name: LayerName.GROUND_DECOR, data: decorLayer },
      { name: LayerName.OBJECTS, data: objectLayer },
      { name: LayerName.STRUCTURES, data: structureLayer },
    ],
    interactables,
    // Omitted entirely on the maps with no boss, so the field's absence stays the default —
    // the same sparse convention the persisted world-object state follows.
    ...(boss ? { boss } : {}),
    // Sparse likewise: only a swamp chunk with enough open water carries it.
    ...(placedEnemies.length ? { placedEnemies } : {}),
    // Sparse like `boss`: only the few maps that rolled a gun carry the field.
    ...(mountedWeapons.length ? { mountedWeapons } : {}),
    // Sparse likewise: ambient effects, absent on a chunk with none.
    ...(effects.length ? { effects } : {}),
    ...(CONFIG.cutscenes[roomIdx] ? { cutscene: CONFIG.cutscenes[roomIdx] } : {}),
    ...(CONFIG.regionAmbience[roomConfig.region] ?? CONFIG.regionAmbience[Region.FOREST]),
    ambientMusic: CONFIG.music.overworld[roomIdx],
  };
}

/**
 * Swaps each plain CENTER tile of a `groundVariants` material in `layer` for that material's plain
 * centre or one of its `CENTER_VARIANT_TILES`, by `groundVariants.weights`, and returns how many
 * cells got a variant. The roll is `cellHash` of the WORLD tile, so it is fixed by the place: a
 * rerun, or a change to some other chunk, picks the same tile here.
 *
 * A material in `groundVariants.headings` has DIRECTIONAL variants (dirt-road's ruts): a roll for
 * either of them lays the one along the road's heading here (`roadHeading`), or the plain centre
 * at a junction, where the road runs both ways.
 */
function applyCenterVariants(layer, width, height, globalX, globalY, salt) {
  const { materials, weights, headings } = CONFIG.groundVariants;
  if (weights.length !== CENTER_VARIANT_TILES.length + 1) {
    throw new Error(`groundVariants.weights needs ${CENTER_VARIANT_TILES.length + 1} entries (plain + each variant)`);
  }
  const total = weights.reduce((a, b) => a + b, 0);
  const centres = new Map(materials.map((m) => [gidFor(m, Tile.CENTER), m]));
  let varied = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const material = centres.get(layer[i]);
      if (material === undefined) continue;
      let roll = cellHash(globalX + x, globalY + y, salt) * total;
      let pick = 0;
      while (pick < weights.length - 1 && roll >= weights[pick]) roll -= weights[pick++];
      const directional = headings[material];
      if (directional && Object.values(directional).includes(pick)) {
        const heading = roadHeading(layer, width, height, x, y, material);
        pick = heading ? directional[heading] : 0;
      }
      if (pick === 0) continue;
      layer[i] = gidFor(material, CENTER_VARIANT_TILES[pick - 1]);
      varied++;
    }
  }
  return varied;
}

/**
 * Takes the biome's objects (`biomeObjectCandidates`) that fall in this chunk, onto `objects` (walk-through
 * ground cover onto `ground-decor`, where it needs only free, open ground), and
 * returns `{ placed, sheets }`: how many of each family and role it kept, and the sheets they came
 * from (the chunk lists those in `tilesets`). Footing is read from this chunk's FINISHED ground — no
 * overlay over grass or a full forest-floor tile counts as full grass, the dirt CENTER tile is full
 * dirt, anything else (gravel, water, sand, every edge piece) holds nothing — and every footprint
 * cell of an object must have a footing its kind allows. Every cell, crown included, must be on the
 * ground fill, off water (on it, for `onWater` floating flora) and walls, free of other objects, clear of anything already placed (a
 * door's own cell in the ring included), and more than `r` tiles from everything in `keepClear` (spawn,
 * boss, interactables, each door's approach). A candidate that can't be placed is dropped rather
 * than moved. `chanceAt` is the area type's chance per role inside the ring (`objects.inside`; see
 * `biomeObjectCandidates`). `waterReserve` marks the cells occupied only by the structural passes'
 * planned-water margin (`markPlannedWaterOccupied`); walk-through ground cover ignores that margin,
 * so the shore keeps its reeds — everything that collides still keeps off it.
 *
 * - **Inside the ring** (any cell on the interior) an object is thinned to its role's
 *   `interiorDensity`, and its FOOTPRINT must keep a full
 *   ring of walkable interior floor — no wall, water, other object's footprint or anything placed;
 *   another object's crown is fine, the player walks under it. Removing an obstacle-free rectangle
 *   from open floor can't disconnect it, and the ring is 16px of clearance beside a foot box for a
 *   12px-wide player — so however dense the forest, it can't strand a door, a crate, the spawn or a
 *   boss. This is why clusters inside the ring come out as groves with alleys, not walls.
 * - **Outside it**, in the grass margin, an object is scenery the player only sees past the wall: it
 *   needs nothing more than the above and its role's `clearance`.
 */
function placeBiomeObjects(biome, roomConfig, layers, occupancy, interior, keepClear, chanceAt, waterReserve) {
  const { width, height, globalX, globalY } = roomConfig;
  const { baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer } = layers;
  // What was here before any object — the ring test's "anything placed".
  const placedBefore = occupancy.slice();
  const footprint = new Uint8Array(width * height);
  // Dry ground — or, for `onWater` floating flora, water: either way on the fill and off structures.
  const onGround = (x, y, wet = false) => {
    if (!inBounds(x, y, width, height)) return false;
    const i = idx(x, y, width);
    return baseLayer[i] !== 0 && structureLayer[i] === 0 && isWaterGid(overlayLayer[i]) === wet;
  };
  const walkable = (x, y) => onGround(x, y) && interior.mask[idx(x, y, width)] === 1
    && !placedBefore[idx(x, y, width)] && !footprint[idx(x, y, width)];
  const footingAt = (wx, wy) => {
    const x = wx - globalX;
    const y = wy - globalY;
    if (!inBounds(x, y, width, height)) return Footing.NONE;
    const i = idx(x, y, width);
    return cellFooting(baseLayer[i], overlayLayer[i], underlayLayer[i]);
  };
  const taken = (wx, wy) => inBounds(wx - globalX, wy - globalY, width, height) && objectLayer[idx(wx - globalX, wy - globalY, width)] !== 0;
  const nearKept = (x, y) => keepClear.some((p) => Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) <= p.r);

  const placed = {};
  const sheets = new Set();
  for (const candidate of biomeObjectCandidates(biome, globalX, globalY, globalX + width - 1, globalY + height - 1, footingAt, chanceAt)) {
    const { object, role } = candidate;
    const fx = candidate.x - globalX;
    const fy = candidate.y - globalY;
    const cells = object.cells.map((c) => ({ x: fx + c.dx, y: fy + c.dy, gid: c.gid, blocks: c.blocks }));
    if (!cells.every((c) => onGround(c.x, c.y, object.onWater) && objectLayer[idx(c.x, c.y, width)] === 0)) continue;
    const heldBefore = (i) => placedBefore[i] && !(object.walkThrough && waterReserve[i]);
    if (cells.some((c) => heldBefore(idx(c.x, c.y, width)) || nearKept(c.x, c.y))) continue;
    if (!clearOfOthers(candidate, taken)) continue;

    // Walk-through ground cover blocks nothing: onto `ground-decor`, no ring, nothing marked occupied.
    if (object.walkThrough) {
      if (cells.some((c) => decorLayer[idx(c.x, c.y, width)] !== 0)) continue;
      if (cells.some((c) => interior.mask[idx(c.x, c.y, width)])
        && cellHash(candidate.x, candidate.y, biome.treeSalt + OBJECT_GRIDS[role].salt + 5) >= OBJECT_GRIDS[role].interiorDensity) continue;
      for (const c of cells) decorLayer[idx(c.x, c.y, width)] = c.gid;
    } else if (!placeBlocking(candidate, cells)) continue;
    const key = `${object.family} ${role}`;
    placed[key] = (placed[key] ?? 0) + 1;
    sheets.add(object.sheet);
  }
  return { placed, sheets };

  /** Keeps a colliding object if the interior's walkable ring round its footprint holds, and writes it to `objects`. */
  function placeBlocking(candidate, cells) {
    const { role } = candidate;
    if (cells.some((c) => interior.mask[idx(c.x, c.y, width)])) {
      if (cellHash(candidate.x, candidate.y, biome.treeSalt + OBJECT_GRIDS[role].salt + 5) >= OBJECT_GRIDS[role].interiorDensity) return false;
      const feet = cells.filter((c) => c.blocks);
      const minX = Math.min(...feet.map((c) => c.x));
      const maxX = Math.max(...feet.map((c) => c.x));
      const minY = Math.min(...feet.map((c) => c.y));
      const maxY = Math.max(...feet.map((c) => c.y));
      let ringClear = true;
      for (let ry = minY - 1; ringClear && ry <= maxY + 1; ry++) {
        for (let rx = minX - 1; ringClear && rx <= maxX + 1; rx++) {
          if (rx >= minX && rx <= maxX && ry >= minY && ry <= maxY) continue;
          ringClear = walkable(rx, ry);
        }
      }
      if (!ringClear) return false;
    }

    for (const c of cells) {
      const i = idx(c.x, c.y, width);
      objectLayer[i] = c.gid;
      decorLayer[i] = 0;
      occupancy[i] = true;
      if (c.blocks) footprint[i] = 1;
    }
    return true;
  }
}

/**
 * Resolves this chunk's authored boss placement into a concrete tile, or returns null when
 * CONFIG.bosses assigns none.
 *
 * The requested tile is `CONFIG.bosses[index]`'s offset from the map's spawn point. Terrain
 * varies per seed, so that tile can land in a wall or a river — hence the outward ring search
 * for the nearest valid one rather than trusting the offset. Returning null with a warning is
 * the right failure: a map with no boss still plays.
 */
function placeBoss(mapId, roomIdx, spawnX, spawnY, isValidSpawn) {
  const spec = CONFIG.bosses[roomIdx];
  if (!spec) return null;

  const wantX = spawnX + spec.offsetX;
  const wantY = spawnY + spec.offsetY;

  for (let r = 0; r <= CONFIG.bossPlacementSearchRadius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        // Ring only — the interior of this square was covered by a smaller r, so the first
        // hit is the nearest valid tile rather than merely a valid one.
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = wantX + dx;
        const y = wantY + dy;
        if (!isValidSpawn(x, y)) continue;
        if (r > 0) {
          console.log(`  ${mapId}: boss nudged ${r} tile(s) from (${wantX},${wantY}) to (${x},${y})`);
        }
        // The id must be unique across every map, since it keys the defeated-forever flag and
        // the persisted health — deriving it from the map id guarantees that.
        return { id: `${mapId}_boss`, type: spec.type, x, y };
      }
    }
  }

  console.warn(`  ${mapId}: WARNING no valid boss tile within ${CONFIG.bossPlacementSearchRadius} of (${wantX},${wantY}) — no boss placed`);
  return null;
}
