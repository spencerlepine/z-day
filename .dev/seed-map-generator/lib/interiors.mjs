// Indoor rooms: the `*_room` maps behind building doors.

import {
  BUILDING, INDOOR_COLUMN, INDOOR_FACES, INDOOR_FLOOR, INDOOR_MASS, INDOOR_OPENINGS, INDOOR_PIERS,
  INDOOR_WALLS, LayerName,
} from './tiles.mjs';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { childMapId, ContainerSite, Facing } from './vocabulary.mjs';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { createRng, randInt, rng, rngSeed } from './rng.mjs';
import { createLayer, idx } from './grid.mjs';
import { planDoorApron, planDoorWalk } from './structures.mjs';
import { hashString, placeRoomContainers } from './containers.mjs';
import { weightedKey } from './biome-objects.mjs';
import { isLiquidGid, paintFrontingMats, paintLinkDecals, paintZoneFloors, stampGid } from './floors.mjs';
import {
  houseConfig, houseDecorWeights, houseWallMaterials, isHouseChunk, paintHouseFloors, paintHouseLayout, placeHouseFurniture,
  rollHouse, rollHouseKind,
} from './houses.mjs';
import { generateNetworkRoom } from './networks.mjs';
import { placeIndoorLedges } from './indoor-ledges.mjs';
import { boardedSprites, doorSprites, lowerStoreySprites } from './door-art.mjs';
import { infectDecor, paintInfectionFloor, placeInfectionObjects } from './infection.mjs';
import { pairedStair, stairCandidates, stairFootprint, stairShape } from './stairs.mjs';
import { applyNibble, layoutHash, rollNibble } from './nibble-walls.mjs';
import { contextKey, extrasSheet, needsShapeDecor, placeWallSpill, rollWallShape, shapeAllowsDecor, shapeSheetName, shapeTable } from './wall-shapes.mjs';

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
export function attachBuildingInteriors(interactables, structureLayer, width, height, plan, doorCells, mapId, roomIdx, difficulty, name, idCounter, budget, interiorWalls, interiorLore = [], maxPerMap = CONFIG.interiors.maxPerMap) {
  const specs = [];
  // Its own stream, so rolling a material moves nothing else the shared `rng` draws.
  const materialRoll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.interiorMaterials.seedSalt);
  // Kinds this chunk's interiors already are, so `rollHouseKind` does not roll a second of a one-off
  // kind (`CONFIG.interiors.uniquePerMap`). Seeded with the explicit kinds of the doors that will open.
  const takenKinds = new Set(doorCells.slice(0, Math.min(maxPerMap, Math.max(0, budget.remaining)))
    .map((c) => c.interiorKind).filter(Boolean));

  for (const cell of doorCells) {
    if (budget.remaining <= 0 || specs.length >= maxPerMap) {
      // A side door's cell is open ground beside the wall, so there is nothing to seal: it just never gets its door.
      if (!cell.side) structureLayer[idx(cell.x, cell.y, width)] = cell.sealGid ?? (cell.lowerStorey ? BUILDING.CENTER : BUILDING.B);
      budget.sealed++;
      continue;
    }
    budget.remaining--;
    // A street lot's door (`walk`, `streetSpots`) gets its walk down to the road instead of an apron.
    const apron = rng() < CONFIG.structureGround.doorApronChance;
    if (cell.walk) planDoorWalk(plan, width, height, cell.walk);
    else if (apron && !cell.side) planDoorApron(plan, width, height, cell.x, cell.y);

    const destId = childMapId(mapId, specs.length);
    // A side door has no boarded frames, so it is never boarded up.
    const boarded = !cell.side && createRng(rngSeed ^ hashString(destId) ^ CONFIG.interiors.boardedDoorSeedSalt)() < CONFIG.interiors.boardedDoorChance;
    const doorType = cell.side ? CONFIG.interiors.sideDoorType : boarded ? CONFIG.interiors.boardedDoorType : CONFIG.interiors.doorType;
    const sideArrival = cell.side && sideArrivalOf(cell);
    interactables.push({
      id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
      type: doorType,
      x: cell.x,
      y: cell.y,
      destination: destId,
      // Stepping back out of the building: two tiles below its door, facing away from it — a tile clear
      // of the trigger, so a direction still held from the way in does not walk them straight back.
      // A side door's is the tile beside it, facing away (east door: east).
      arrival: sideArrival ? sideArrival.arrival : { x: cell.x, y: cell.y + 2 },
      arrivalFacing: sideArrival ? sideArrival.facing : Facing.DOWN,
      // A sheet building's door draws its own variant's frames (`placeSheetBuilding`), boarded up when it is a boarded door.
      ...(cell.sprites ? { sprites: boarded ? boardedSprites(cell.sprites) : cell.sprites } : cell.lowerStorey ? { sprites: lowerStoreySprites(doorType) } : {}),
    });
    specs.push({
      id: destId,
      parentId: mapId,
      depth: 1,
      difficulty,
      // A network door's level may carry its own name (`interiorNetworks[model].name`: the mines' upper galleries).
      name: cell.interiorName ? `${name} — ${cell.interiorName}` : `${name} — Interior ${specs.length + 1}`,
      // One material per building, inherited by the rooms nested behind it (`CONFIG.interiorMaterials`).
      material: rollInteriorMaterial(interiorWalls, materialRoll()),
      // The chunk's `rooms[].interiorLore` pins go in its first interior (see `resolveLorePins`).
      ...(specs.length === 0 && interiorLore.length ? { lore: interiorLore } : {}),
      // A residential chunk's interiors are houses (`CONFIG.houseInteriors`, lib/houses.mjs).
      // A sheet building may name its own (`CONFIG.buildings.sheets[].interiorKind`: a detached garage).
      // Or a COMPLEX network (`interiorNetwork`, lib/networks.mjs: the haunted church), the way back a door in its north wall.
      // A model's `interiorNetworks` entry names the way back (`interiorExit`) and a `shared` level it joins (`interiorShared`).
      ...(cell.interiorNetwork ? { network: cell.interiorNetwork, exit: { exitType: cell.interiorExit ?? CONFIG.interiors.doorType }, ...(cell.interiorShared ? { shared: cell.interiorShared } : {}) }
        : cell.interiorKind ? houseSpec(destId, cell.interiorKind)
        : isHouseChunk(name) ? houseSpec(destId, takeKind(takenKinds, rollHouseKind(destId, name, takenKinds))) : {}),
      // Rooms are not on the world minimap (gen-minimap.mjs skips anything `indoor`), but the
      // field is part of the map format, so it inherits the parent's slot rather than defaulting
      // to a meaningless (0, 0).
      globalX: 0,
      globalY: 0,
    });
  }

  return specs;
}

/** Where a player stepping back out of a side door lands: the tile beside it, facing away from the building. */
function sideArrivalOf(cell) {
  const east = cell.side === 'east';
  return { arrival: { x: cell.x + (east ? 1 : -1), y: cell.y }, facing: east ? Facing.RIGHT : Facing.LEFT };
}

/** Records `kind` as taken in this chunk and returns it. */
function takeKind(taken, kind) {
  taken.add(kind);
  return kind;
}

/**
 * A house interior's spec keys: the rolled house (`rollHouse`) on `spec.house`, an AUTHORED room
 * of its floorplan's size with a 1-high north wall (2-high for a kind with `northDepth` 1: a church) and no pier layout of its own (the floorplan is
 * its layout), and the living room's wall material as the room's.
 */
function houseSpec(destId, kind, inheritSkin = null) {
  const house = rollHouse(destId, kind, inheritSkin);
  return {
    house,
    material: house.wallMaterials.living ?? Object.values(house.wallMaterials)[0],
    authored: {
      width: house.width, height: house.height, northDepth: house.northDepth, layout: false, exitX: house.exitX,
      exitType: houseConfig(house).exitType,
      containers: houseConfig(house).containers, containerTypes: house.containerTypes ?? houseConfig(house).containerTypes,
    },
  };
}

/**
 * This chunk's `CONFIG.bunkers` entries as a list (one or several), each with its `template` from
 * `CONFIG.bunkerTemplates` resolved under its own keys.
 */
export function bunkersFor(roomIdx) {
  const entry = CONFIG.bunkers[roomIdx];
  if (!entry) return [];
  return (Array.isArray(entry) ? entry : [entry])
    .map((cfg) => (cfg.template ? { ...CONFIG.bunkerTemplates[cfg.template], ...cfg } : cfg));
}

/**
 * One authored bunker (a resolved `bunkersFor` entry): a hatch (`CONFIG.bunkerHatchType`)
 * on open ground near the spawn, and the spec of the room it leads down into. Returns null when there is none,
 * or when no tile near the requested one fits — a chunk with no bunker still plays.
 *
 * Placed like a boss: the requested tile is an offset from the spawn, then the nearest valid tile
 * outward from it, so terrain that varies per seed cannot drop it into a river or a wall. The tile
 * SOUTH of it must be valid too: the hatch is a door, and verify-maps holds every door to walkable
 * ground directly below it — which is also where a player climbing back OUT lands (`arrival`), off
 * the shaft, or walking out would hand them straight back down.
 *
 * The hatch never blocks, shut or open (InteractableRegistry `BUNKER_HATCH`); opening it by hand is
 * what makes it a way down. The room is AUTHORED (`spec.authored`):
 * fixed size, tall walls, no pier layout, no room deeper in, and its lore pinned rather than rolled.
 * It does not draw on the interior budget — like a boss, it is placed, not rolled.
 *
 * `ground` (a list of `Material`s, read through `groundAt(x, y, material)`): the hatch and the cell
 * below it must stand on one of them (a street manhole on the road or the sidewalk), searched out to
 * `groundRadius` (default `CONFIG.bunkerGroundSearchRadius`) and kept 2 cells from every door, opening
 * and arrival so it never sits on an apron; with none in reach it falls back to any open ground.
 * `difficulty` overrides the chunk's for the room below; `network` leads straight into a COMPLEX
 * network; `shared` joins every entry of that key into one level (`joinSharedLevels`).
 */
export function placeBunker(cfg, mapId, spawnX, spawnY, isValidSpawn, interactables, idCounter, difficulty, childIndex, groundAt = null) {
  if (!cfg) return null;
  const taken = (x, y) => interactables.some((it) => it.type !== 'area_exit' && x >= it.x && x < it.x + (it.width ?? 1) && it.y === y);
  // `hatchWidth` (a 2x2 mine portal, `tileWidth` 2): every cell of its bottom row and the row below free, the instance that wide.
  const span = cfg.hatchWidth ?? 1;
  const free = (x, y) => [...Array(span).keys()].every((k) => isValidSpawn(x + k, y) && !taken(x + k, y));
  const wantX = spawnX + cfg.offsetX;
  const wantY = spawnY + cfg.offsetY;
  const near = (x, y, p) => p && Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) <= 2;
  const offApron = (x, y) => !interactables.some((it) => it.destination && (near(x, y, it) || near(x, y, it.arrival)));
  const onGround = (x, y) => cfg.ground.some((m) => groundAt(x, y, m)) && cfg.ground.some((m) => groundAt(x, y + 1, m)) && offApron(x, y) && offApron(x, y + 1);
  const passes = cfg.ground && groundAt
    ? [{ radius: cfg.groundRadius ?? CONFIG.bunkerGroundSearchRadius, fits: onGround }, { radius: CONFIG.bossPlacementSearchRadius, fits: null }]
    : [{ radius: CONFIG.bossPlacementSearchRadius, fits: null }];

  for (const { radius, fits } of passes) for (let r = 0; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = wantX + dx;
        const y = wantY + dy;
        if (!free(x, y) || (x === spawnX && y === spawnY)) continue;
        if (!free(x, y + 1) || (span > 1 && !free(x, y - 1)) || (fits && !fits(x, y))) continue;
        // A cell clear of the shaft when there is room for one; else the cell below, as tight spots always had.
        const arrivalY = free(x, y + 2) && (!fits || fits(x, y + 1)) ? y + 2 : y + 1;
        const destId = childMapId(mapId, childIndex);
        console.log(`  ${mapId}: bunker "${cfg.name}" at (${x},${y})${r > 0 ? `, nudged ${r} from (${wantX},${wantY})` : ''}${fits ? ` on ${cfg.ground.join(' / ')}` : ''}`);
        return {
          entrance: {
            id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
            type: cfg.hatchType ?? CONFIG.bunkerHatchType,
            x,
            y,
            ...(span > 1 ? { width: span } : {}),
            destination: destId,
            arrival: { x, y: arrivalY },
            arrivalFacing: Facing.DOWN,
          },
          spec: {
            id: destId,
            parentId: mapId,
            depth: 1,
            difficulty: cfg.difficulty ?? difficulty,
            ...(cfg.spawn ? { spawn: cfg.spawn } : {}),
            name: cfg.name,
            material: cfg.material,
            // `network`: the hatch leads straight into a COMPLEX-network (`CONFIG.networks`), its ladder back `exitType`.
            ...(cfg.network ? { network: cfg.network, exit: { exitType: cfg.exitType } } : { authored: templateAuthored(cfg) }),
            ...(cfg.shared ? { shared: cfg.shared } : {}),
            ...(cfg.template ? { template: cfg.template } : {}),
            globalX: 0,
            globalY: 0,
          },
        };
      }
    }
  }
  console.warn(`  ${mapId}: WARNING no valid bunker tile within ${CONFIG.bossPlacementSearchRadius} of (${wantX},${wantY}) — no bunker placed`);
  return null;
}

/**
 * Joins the queued bunker levels that share a `shared` key (`CONFIG.bunkers` entries, or their template,
 * naming one) into ONE level under several chunks: the first queued (the lowest chunk) is built; every
 * other is dropped, its chunk's hatch repointed at the first, and that chunk added as one more way out
 * of it (`spec.surfaceExits`: `{ destination, exitType }`, placed by `generateNetworkRoom` like its way
 * back). Any hatch type joins the same way (a manhole, a grate ladder hole). Run once every chunk is
 * final, before the interiors; mutates `chunkMaps`' hatches and `queue`.
 */
export function joinSharedLevels(chunkMaps, queue) {
  const owners = new Map();
  for (let k = 0; k < queue.length; k++) {
    const spec = queue[k];
    if (!spec.shared) continue;
    const owner = owners.get(spec.shared);
    if (!owner) {
      if (!spec.network) throw new Error(`${spec.id}: shared level "${spec.shared}" must be a network (CONFIG.networks)`);
      owners.set(spec.shared, spec);
      spec.surfaceExits = [];
      continue;
    }
    const chunk = chunkMaps.find((m) => m.id === spec.parentId);
    const hatch = chunk?.interactables.find((it) => it.destination === spec.id);
    if (!hatch) throw new Error(`${spec.id}: no hatch on ${spec.parentId} for shared level "${spec.shared}"`);
    hatch.destination = owner.id;
    owner.surfaceExits.push({ destination: chunk.id, exitType: spec.exit?.exitType });
    queue.splice(k--, 1);
    console.log(`  ${chunk.id}: ${hatch.type} joins shared level "${spec.shared}" (${owner.id})`);
  }
}

/** A `CONFIG.bunkerTemplates`-shaped entry as a room's `spec.authored` (its `levels` lead deeper still). */
function templateAuthored(cfg) {
  return {
    width: cfg.width, height: cfg.height, northDepth: cfg.northDepth, layout: false,
    lore: cfg.lore ?? [], exitType: cfg.exitType, furniture: cfg.furniture ?? [],
    containers: cfg.containers, containerTypes: cfg.containerTypes, floorSet: cfg.floorSet,
    ...(cfg.minWidth ? { minWidth: cfg.minWidth } : {}), ...(cfg.minHeight ? { minHeight: cfg.minHeight } : {}),
    ...(cfg.levels ? { levels: cfg.levels } : {}),
  };
}

/**
 * MULTI-LEVEL: the levels this room links to (`CONFIG.interiors.levels`) — its house kind's `levels`
 * (`houseConfig`), else its authored room's (a bunker template's). Each is rolled on its own stream
 * (`chance`, default 1), needs `levels.maxDepth` headroom and draws one room from the budget. A
 * `wall` link (a staircase / ladder up) is placed now, as a slot in its zone's north run, so the
 * perimeter is painted round it; a `floor` link waits for the spawn (`placeFloorLink`).
 */
function rollLevels(spec, budget, interactables, idCounter, width, northDepth, firstChild) {
  const cfg = CONFIG.interiors.levels;
  const house = spec.house ?? null;
  const defs = (house ? houseConfig(house).levels : spec.authored?.levels) ?? [];
  if (!defs.length) return [];
  const roll = createRng(rngSeed ^ hashString(spec.id) ^ cfg.seedSalt);
  const out = [];
  for (const def of defs) {
    // A `shared` level joins a network built once for all its parents, so it never draws on the budget.
    if (roll() >= (def.chance ?? 1) || spec.depth >= cfg.maxDepth || (budget.remaining <= 0 && !def.shared)) continue;
    const link = cfg.links[def.link];
    if (!link) throw new Error(`${spec.id}: unknown level link "${def.link}" (CONFIG.interiors.levels.links)`);
    const level = { def, link, destId: childMapId(spec.id, firstChild + out.length) };
    if (link.at === 'wall') {
      // `x` pins the column (a floorplan column, mirrored with the plan; or a plan key: the vestibule's `level1X`).
      const px = typeof def.x === 'string' ? house?.columns?.[def.x] : def.x;
      const x = px !== undefined ? (house?.mirrored ? width - 1 - px : px)
        : levelWallColumn(spec, def.zone, interactables, width, northDepth, roll);
      if (x === null) {
        console.warn(`  ${spec.id}: WARNING no north-run column for the ${def.link} in "${def.zone ?? 'any'}" — level skipped`);
        continue;
      }
      interactables.push(levelLink(spec, idCounter, link.type, x, 0, level.destId, def.style ?? link.style));
    }
    if (!def.shared) budget.remaining--;
    out.push(level);
  }
  return out;
}

/** A column of `zone`'s north run (any, unzoned) a slot can be cut through: clear of the other slots, piers and pinned decor. */
function levelWallColumn(spec, zone, interactables, width, northDepth, roll) {
  // A list of zones is tried in order (the fire station's bay, else its bunk room).
  if (Array.isArray(zone)) {
    for (const z of zone) {
      const x = levelWallColumn(spec, z, interactables, width, northDepth, roll);
      if (x !== null) return x;
    }
    return null;
  }
  const house = spec.house ?? null;
  const r = house && zone ? house.zones[zone] : { x: 1, y: 1 + northDepth, w: width - 2 };
  if (!r || r.y !== 1 + northDepth) return null;
  const slots = interactables.filter((it) => it.y === 0).map((it) => it.x);
  const blocked = [...(house?.piers ?? []).map((p) => p.x), ...(house?.lore ?? []).filter((p) => p.y === undefined).map((p) => p.x),
    ...(spec.authored?.lore ?? []).map((p) => p.x)];
  const xs = [];
  for (let x = Math.max(2, r.x); x <= Math.min(width - 3, r.x + r.w - 1); x++) {
    if (slots.some((s) => Math.abs(s - x) < 3) || blocked.some((b) => Math.abs(b - x) < 2)) continue;
    xs.push(x);
  }
  return xs.length ? xs[Math.floor(roll() * xs.length)] : null;
}

/** One vertical-link interactable at (x, y): a player coming through it lands two cells below, facing south, a cell clear of its trigger. */
export function levelLink(spec, idCounter, type, x, y, destination, style) {
  const sprites = linkSprites(type, style);
  return {
    id: `${spec.id}_${String(idCounter[0]++).padStart(3, '0')}`,
    type, x, y, destination,
    arrival: { x, y: y + 2 },
    arrivalFacing: Facing.DOWN,
    ...(sprites ? { sprites } : {}),
  };
}

/** A level `style`'s frame for a link type (`CONFIG.interiors.levels.styles`: stone / concrete stairs), as a `sprites` override. */
function linkSprites(type, style) {
  if (!style) return undefined;
  const styles = CONFIG.interiors.levels.styles[style];
  if (!styles) throw new Error(`unknown level style "${style}" (CONFIG.interiors.levels.styles)`);
  return styles[type] ? { intact: styles[type], damaged: styles[type] } : undefined;
}

/**
 * A free floor cell for a floor link (trapdoor, hole, stair well, ladder hole) in `zone` (else
 * anywhere): open floor with nothing on it under the link and its approach (`floorLinkFootprint`);
 * off the passages, two cells from every other link and its arrival; and not cutting the floor in two
 * once it is a transition. Returns the link's near cell.
 */
export function placeFloorLink(ctx, type, zone, roll, def = null) {
  const { spec, width, height, baseLayer, structureLayer, objectLayer, passages, interactables } = ctx;
  const house = spec.house ?? null;
  const passage = new Set(passages);
  const open = (x, y) => x > 0 && y > 0 && x < width - 1 && y < height - 1 && baseLayer[y * width + x] !== 0
    && structureLayer[y * width + x] === 0 && !objectLayer[y * width + x] && !isLiquidGid(baseLayer[y * width + x]);
  const near = (x, y, p) => Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) < 2;
  const fits = (x, y, inZone, pinned = false) => {
    if (inZone && house && ![zone].flat().includes(house.zoneGrid[y * width + x])) return false;
    const { cells, clear } = floorLinkFootprint(type, x, y);
    for (const c of clear) if (!open(c.x, c.y) || (!pinned && passage.has(c.y * width + c.x))) return false;
    if (interactables.some((it) => cells.some((c) => near(c.x, c.y, it)) || (it.arrival && near(x, y, it.arrival)))) return false;
    return linkKeepsFloorConnected(open, cells.map((c) => c.y * width + c.x), width, height);
  };
  // A level pinned to a spot goes there or nowhere (`pinnedLinkCells`); a stamp's own cells may be passages.
  const pinned = pinnedLinkCells(ctx, def);
  if (pinned) {
    const cells = pinned.filter(({ x, y }) => fits(x, y, false, true));
    return cells.length ? cells[Math.floor(roll() * cells.length)] : null;
  }
  for (const inZone of zone && house ? [true, false] : [false]) {
    const cells = [];
    for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) if (fits(x, y, inZone)) cells.push({ x, y });
    if (cells.length) return cells[Math.floor(roll() * cells.length)];
  }
  return null;
}

/**
 * A floor link with its near cell on (x, y) — see `stairFootprint`, which floor stairs use. Any other type
 * covers its `floorTypes` rows up from (x, y), approached from the south: its arrival two cells below.
 */
export function floorLinkFootprint(type, x, y) {
  if (stairShape(type)) return stairFootprint(type, x, y);
  const rows = CONFIG.interiors.levels.floorTypes[type] ?? 1;
  const cells = Array.from({ length: rows }, (_, k) => ({ x, y: y - k }));
  return { cells, clear: [...cells, { x, y: y + 1 }, { x, y: y + 2 }], anchor: { x, y }, arrival: { x, y: y + 2 }, arrivalFacing: Facing.DOWN };
}

/**
 * Places a floor link (`placeFloorLink`) of the first of `types` that fits, its cells and approach joining
 * the passages and its own cells `linkCells`. Returns the type placed, else null. A level's link rolls its
 * candidates with `levelLinkTypes` and takes the placed one with `placedLevelLink`.
 */
export function putFloorLink(ctx, types, zone, roll, def, idCounter, destination, style, linkCells) {
  for (const type of [types].flat()) {
    const at = placeFloorLink(ctx, type, zone, roll, def);
    if (!at) continue;
    const { cells, clear, anchor, arrival, arrivalFacing } = floorLinkFootprint(type, at.x, at.y);
    ctx.interactables.push({ ...levelLink(ctx.spec, idCounter, type, anchor.x, anchor.y, destination, style), arrival, arrivalFacing });
    for (const c of clear) ctx.passages.push(c.y * ctx.width + c.x);
    for (const c of cells) linkCells.add(c.y * ctx.width + c.x);
    return type;
  }
  return null;
}

/** The types a level's floor link may be: a stair link's shapes (`link.stairs`, shuffled), else its one type. */
export function levelLinkTypes(level, roll) {
  return level.link.stairs ? stairCandidates(level.link.stairs, roll, level.def.stairShapes) : level.link.type;
}

/** A level's link once `type` is placed: a flight of stairs leads to the paired flight. */
export function placedLevelLink(level, type) {
  return stairShape(type) ? { ...level, link: { ...level.link, type, back: pairedStair(type) } } : level;
}

/**
 * The cells a pinned floor link may take, else null: `underLore` the floor cell below a partition pin of
 * that decor (the farmhouse kitchen's cellar door), `onStamp: { sheet, kind, cell: [col, row] }` that cell
 * of a floor stamp wherever it was laid (the auto shop's open service pit, the ruin's collapsed floor).
 */
function pinnedLinkCells({ spec, width, height, overlayLayer }, def) {
  if (def?.underLore) {
    return (spec.house?.lore ?? []).filter((p) => p.y !== undefined && [def.underLore].flat().includes(p.decor))
      .map((p) => ({ x: p.x, y: p.y + 1 }));
  }
  if (!def?.onStamp) return null;
  const gid = stampGid(def.onStamp.sheet, def.onStamp.kind, ...(def.onStamp.cell ?? [0, 0]));
  const cells = [];
  for (let i = 0; i < width * height; i++) if (overlayLayer[i] === gid) cells.push({ x: i % width, y: Math.floor(i / width) });
  return cells;
}

/** Whether every `open` cell but `cut` (a cell or a list: a stair well's two) is still one 4-connected region once `cut` is a wall. */
function linkKeepsFloorConnected(open, cut, width, height) {
  const cuts = new Set([cut].flat());
  const isOpen = (i) => !cuts.has(i) && open(i % width, Math.floor(i / width));
  let start = -1;
  let total = 0;
  for (let i = 0; i < width * height; i++) if (isOpen(i)) { total++; if (start < 0) start = i; }
  const seen = new Uint8Array(width * height);
  const stack = [start];
  seen[start] = 1;
  let reached = 0;
  while (stack.length) {
    const i = stack.pop();
    reached++;
    for (const j of [i - width, i + width, i % width > 0 ? i - 1 : -1, i % width < width - 1 ? i + 1 : -1]) {
      if (j >= 0 && j < width * height && !seen[j] && isOpen(j)) { seen[j] = 1; stack.push(j); }
    }
  }
  return reached === total;
}

/**
 * The room a level link leads to, one depth deeper: a `CONFIG.bunkerTemplates` entry (`template`) or
 * a house kind (`kind`), whose exit is the link's way back (`back`, or the level's own `exitType`) —
 * a wall type in its north-wall exit slot, a floor type on a free floor cell of `backZone`.
 */
export function levelSpec(spec, { def, link, destId }) {
  const base = {
    id: destId, parentId: spec.id, depth: spec.depth + 1, difficulty: def.difficulty ?? spec.difficulty, ...(def.spawn ? { spawn: def.spawn } : {}),
    name: `${spec.name} — ${def.name ?? link.name}`, globalX: spec.globalX, globalY: spec.globalY,
  };
  const exit = { exitType: def.exitType ?? link.back, ...(def.backZone ? { exitZone: def.backZone } : {}), ...((def.style ?? link.style) ? { exitStyle: def.style ?? link.style } : {}) };
  if (def.template) {
    const cfg = CONFIG.bunkerTemplates[def.template];
    if (!cfg) throw new Error(`${spec.id}: unknown level template "${def.template}" (CONFIG.bunkerTemplates)`);
    return { ...base, template: def.template, material: cfg.material, authored: { ...templateAuthored(cfg), ...exit } };
  }
  // A COMPLEX-network level (`CONFIG.networks`, lib/networks.mjs) takes its way back as `spec.exit`.
  if (def.network) return { ...base, network: def.network, exit, ...(def.shared ? { shared: def.shared } : {}) };
  const room = houseSpec(destId, def.kind, def.inheritSkin ? spec.house?.skin : null);
  // `windowless`: no fake windows on its walls whatever their material (a barracks underground).
  if (def.windowless) room.house.windowless = true;
  return { ...base, ...room, authored: { ...room.authored, ...exit } };
}

/**
 * Draws a room: a one-tile wall ring, the floor inside it, and a pier layout subdividing that floor.
 *
 * The ring is one tile thick on every side. The north run's sage side sits inside its own cell, so a
 * single row is a complete wall with visible height; a TALL north wall (`northDepth` 1) stacks one
 * more face row under it — RUN_N, then `INDOOR_FACES.END` — exactly as the reference room does, and
 * eats that row off the top of the floor. A doorway cuts through every row of the north wall, the
 * face closing on each side of the slot (`INDOOR_FACES` `_E` / `_W`), and the slot is floor.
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
function paintRoomPerimeter(baseLayer, structureLayer, width, height, doorXs, northDepth = 0) {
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
    // The tall wall's face rows: FILL down to the last, which is END. Beside a doorway the face closes
    // on the slot's side, the same way the band above it does.
    for (let y = 1; y <= northDepth; y++) {
      const end = y === northDepth;
      wall(x, y, cutE ? (end ? INDOOR_FACES.END_E : INDOOR_FACES.FILL_E)
        : cutW ? (end ? INDOOR_FACES.END_W : INDOOR_FACES.FILL_W)
          : end ? INDOOR_FACES.END : INDOOR_FACES.FILL);
    }
  }

  for (let y = 1; y < last.y; y++) {
    for (let x = 1; x < last.x; x++) {
      baseLayer[y * width + x] = rng() < scuffChance ? INDOOR_FLOOR.SCUFF : INDOOR_FLOOR.PLAIN;
    }
  }
  // A doorway is a hole in the north run, so it needs its own floor to stand on — the whole slot
  // through a tall wall.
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
function paintRoomInterior(baseLayer, structureLayer, width, height, doorXs, northDepth = 0) {
  const { layout } = CONFIG.interiors;
  const doorSet = new Set(doorXs);
  const wall = (x, y, gid) => { structureLayer[y * width + x] = gid; };

  const columns = pierColumns(width, doorSet);
  for (const x of columns) {
    // Split the height into upper segment, gap, lower segment. The upper needs 3 rows minimum (the
    // tee it hangs from, then the two cells its side face takes) and the lower needs 2 (a cap and the
    // tee into the south wall), so the gap is placed inside what is left. Under a tall north wall the
    // upper segment runs straight down through the face rows first (the pier's cells replace them, as
    // in the reference room), so its own side face starts below the wall's.
    const gap = randInt(layout.gapSize.min, layout.gapSize.max);
    const slack = height - 3 - gap - 2 - northDepth;
    if (slack < 0) continue;
    const upperEnd = 2 + northDepth + randInt(0, slack);      // last row of the upper segment
    const lowerStart = upperEnd + gap + 1;       // first row of the lower segment

    wall(x, 0, INDOOR_PIERS.TEE_FROM_BAND);
    for (let y = 1; y < upperEnd - 1; y++) wall(x, y, INDOOR_PIERS.RUN);
    wall(x, upperEnd - 1, INDOOR_PIERS.FACE_START);
    wall(x, upperEnd, INDOOR_PIERS.FACE_END);

    wall(x, lowerStart, INDOOR_PIERS.NORTH_CAP);
    for (let y = lowerStart + 1; y < height - 1; y++) wall(x, y, INDOOR_PIERS.RUN);
    wall(x, height - 1, INDOOR_PIERS.SOUTH_TEE);
  }

  const passages = columns.length ? paintSideRoom(structureLayer, width, height, columns[0], doorSet, northDepth) : [];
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
 * In a room whose north wall is tall (`northDepth` 1), the partition is too — the same RUN_N row with an
 * `INDOOR_FACES.END` row under it, END_E under its east end — so every wall in a building stands the same
 * height. The doorway then runs two rows deep, and both rows are passage.
 *
 * Returns the doorway's cells (empty when no partition was drawn).
 */
function paintSideRoom(structureLayer, width, height, pierX, doorSet, northDepth = 0) {
  const { layout } = CONFIG.interiors;
  const doorway = randInt(layout.gapSize.min, layout.gapSize.max);
  // Last column of the wall. Everything from here to the pier is the doorway.
  const endX = pierX - doorway - 1;
  if (endX < 2) return [];

  // The first floor row would sit directly under the north wall and could seal a doorway's approach
  // tile, so the partition starts one row below it. Kept in the top few rows so the room it encloses
  // reads as a side room rather than as the room being cut in half.
  const tall = layout.tallPartitions && northDepth > 0 ? 1 : 0;
  const minRow = 2 + northDepth;
  const maxRow = Math.min(height - 4 - tall, minRow + layout.sideRoomDepth.max - 1);
  if (maxRow < minRow) return [];
  const row = randInt(minRow, maxRow);
  for (let x = 1; x <= endX; x++) {
    if (doorSet.has(x) && row === 1) return [];
    structureLayer[row * width + x] = x === endX ? INDOOR_WALLS.RUN_N_END_E : INDOOR_WALLS.RUN_N;
    if (tall) structureLayer[(row + 1) * width + x] = x === endX ? INDOOR_FACES.END_E : INDOOR_FACES.END;
  }
  const doorwayCells = [];
  for (let y = row; y <= row + tall; y++) for (let x = endX + 1; x < pierX; x++) doorwayCells.push(y * width + x);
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
function openPerimeterPassage(baseLayer, structureLayer, width, height, doorXs, pierCols, northDepth = 0) {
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
  for (let y = 2 + northDepth; y <= last.y - 2; y++) {
    if (structureLayer[y * width + 1] === 0 && structureLayer[y * width + last.x - 1] === 0) sideRows.push(y);
  }

  const wantSouth = southCols.length > 0 && (sideRows.length === 0 || rng() < 0.5);
  if (wantSouth) {
    const x = southCols[randInt(0, southCols.length - 1)];
    wall(x, last.y, 0);
    wall(x - 1, last.y, INDOOR_OPENINGS.SOUTH_JAMB_W);
    wall(x + 1, last.y, INDOOR_OPENINGS.SOUTH_JAMB_E);
    baseLayer[last.y * width + x] = INDOOR_FLOOR.PLAIN;
    return { x, y: last.y, inward: { x: 0, y: -1 }, facing: Facing.UP, south: true };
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
 * nothing on `structures` (or on `objects`: furniture). Read off the painted layers rather than computed, because a pier can land
 * on the midpoint and a spawn inside a collider wedges the player.
 */
function findRoomSpawn(baseLayer, structureLayer, width, height, mapId, objectLayer = null, taken = null) {
  const clear = (x, y) => x > 0 && y > 0 && x < width - 1 && y < height - 1
    && baseLayer[y * width + x] !== 0 && structureLayer[y * width + x] === 0 && !objectLayer?.[y * width + x] && !taken?.has(y * width + x)
    && !isLiquidGid(baseLayer[y * width + x]);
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
  // reachable. A THRESHOLD or floor link has no facing and is walked onto directly, so for one the cell
  // that matters is its own — and its own cell is floor, which the fill above already walked.
  for (const door of interactables) {
    if (!door.destination) continue;
    const threshold = door.type === CONFIG.interiors.doorwayType || CONFIG.interiors.levels.floorTypes[door.type] !== undefined;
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
 * (`MapLayerName` in MapSystem.ts), not because anything is expected to fill them yet. A sixth, `wall-decor`,
 * is emitted only when a wall wears a decal.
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
  if (spec.network) return generateNetworkRoom(spec, budget);
  const { size, nestedChance, maxDepth, doorType, doorSpacing, perimeter } = CONFIG.interiors;
  // An AUTHORED room (`spec.authored`, e.g. a bunker from `CONFIG.bunkers`) fixes its own size, wall
  // depth and lore, takes no pier layout when `layout` is false, and never leads deeper.
  const authored = spec.authored ?? null;
  // Its own stream, so a tall wall moves nothing else the shared `rng` draws.
  const depthRoll = createRng(rngSeed ^ hashString(spec.id) ^ CONFIG.interiorMaterials.seedSalt ^ 0x7A11);
  const northDepth = authored?.northDepth ?? (depthRoll() < perimeter.tallNorthWallChance ? 1 : 0);
  // The ring eats the outermost row and column on every side, so a rolled size is floor PLUS wall.
  // Raise a small roll rather than let the interior shrink below what the doors need. Height needs
  // more headroom than width, because the north wall can be several rows deep and eats them off the
  // top — so it is bounded by the deepest that wall can get plus the floor rows that must survive.
  // A template may go narrower (`minWidth` / `minHeight`: the auto shop's one-wide service pit).
  const minWidth = authored?.minWidth ?? perimeter.minInteriorSpan + 2;
  // Height is bounded by what a pier needs to split into two segments with a gap between them: three
  // rows for the upper, two for the lower, and the widest gap on top of that.
  // A tall north wall eats its extra row off the top on top of that.
  // An authored room with no pier layout of its own (a trailer's long thin strip) sets its own height.
  const minHeight = authored?.minHeight ?? (authored?.layout === false ? 5 + northDepth
    : Math.max(minWidth, 3 + CONFIG.interiors.layout.gapSize.max + 2) + northDepth);
  const width = Math.max(minWidth, authored?.width ?? randInt(size.min, size.max));
  const height = Math.max(minHeight, authored?.height ?? randInt(size.min, size.max));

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
  const exitX = authored?.exitX ?? Math.max(1, centerX - Math.floor(doorSpacing / 2));
  // A level above its parent leaves DOWN, through a floor link (`CONFIG.interiors.levels.floorTypes`),
  // placed once the spawn is known instead of in the north wall.
  const exitType = authored?.exitType ?? doorType;
  const exitOnFloor = CONFIG.interiors.levels.floorTypes[exitType] !== undefined;
  // A stair-style link's frames, else a door drawn in this room's walls (`CONFIG.doorArt`).
  // The walls' SHAPE (lib/wall-shapes.mjs): its own roll, so the material, the layout and every other stream are untouched.
  const nibble = rollNibble(spec.id);
  const wallShape = nibble ? null : rollWallShape(spec.material, spec.id, { house: spec.house, needsDecor: needsShapeDecor([...(authored?.lore ?? []), ...(spec.lore ?? [])]) });
  const exitSprites = linkSprites(exitType, authored?.exitStyle) ?? doorSprites(exitType, spec.material, 'indoor', wallShape);
  if (!exitOnFloor) {
    interactables.push({
      id: `${spec.id}_${String(idCounter[0]++).padStart(3, '0')}`,
      // An authored room may leave some other way — a bunker climbs out by its ladder.
      type: exitType,
      x: exitX,
      y: doorY,
      destination: spec.parentId,
      // Coming in from outside: two cells below this north-wall door, facing into the room (south).
      arrival: { x: exitX, y: doorY + 2 },
      arrivalFacing: Facing.DOWN,
      ...(exitSprites ? { sprites: exitSprites } : {}),
    });
  }

  // Is there a room deeper in? Decided BEFORE anything is painted, because the passage to it is cut
  // through the perimeter and the walls have to be drawn around it.
  const wantsChild = !authored && spec.depth < maxDepth && budget.remaining > 0 && rng() < nestedChance;
  let childId = null;
  if (wantsChild) {
    budget.remaining--;
    childId = childMapId(spec.id, 0);
  }
  // MULTI-LEVEL links (`rollLevels`): a wall one joins the door columns below, a floor one waits for the spawn.
  const levels = rollLevels(spec, budget, interactables, idCounter, width, northDepth, childId ? 1 : 0);

  // Painted last, so every door column on row 0 is known and can be left open.
  const structureLayer = createLayer(width, height, 0);
  const doorXs = interactables.map((it) => it.x);
  paintRoomPerimeter(baseLayer, structureLayer, width, height, doorXs, northDepth);
  const withLayout = authored?.layout !== false;
  const { columns: pierCols, passages } = withLayout
    ? paintRoomInterior(baseLayer, structureLayer, width, height, doorXs, northDepth)
    : { columns: [], passages: [] };
  if (withLayout) paintColumns(baseLayer, structureLayer, width, height);
  // A house draws its floorplan's partitions instead (lib/houses.mjs); its doorways are passages.
  const house = spec.house ?? null;
  if (house) passages.push(...paintHouseLayout(structureLayer, width, height, house));
  // A door through a tall wall is reached up a slot; keep its mouth clear as well as the slot itself.
  for (const x of doorXs) for (let y = 1; y <= northDepth + 2; y++) passages.push(y * width + x);
  if (withLayout && northDepth > 0) paintMasses(baseLayer, structureLayer, width, height, passages, spec.id);
  // An authored room's furniture, on the objects layer; its cells join the passages, so no container
  // lands on a desk.
  const objectLayer = createLayer(width, height, 0);
  const overlayLayer = createLayer(width, height, 0);
  const decorLayer = createLayer(width, height, 0);
  // The floor links — a level's trapdoor / hole / stair well, and a level's own floor exit — once the
  // floor is laid and before furniture, on cells `placeFloorLink` finds; their cells and arrivals join
  // the passages, so furniture, containers and the spawn keep off them.
  const linkCells = new Set();
  const placeFloorLinks = () => {
    const linkRoll = createRng(rngSeed ^ hashString(spec.id) ^ CONFIG.interiors.levels.seedSalt ^ 0xF100);
    const linkCtx = { spec, width, height, baseLayer, structureLayer, objectLayer, overlayLayer, passages, interactables };
    const put = (types, zone, destination, style, def = null) =>
      putFloorLink(linkCtx, types, zone, linkRoll, def, idCounter, destination, style, linkCells);
    if (exitOnFloor && !put(exitType, authored?.exitZone, spec.parentId, authored?.exitStyle)) {
      throw new Error(`${spec.id}: no floor cell for its ${exitType} back to ${spec.parentId}`);
    }
    for (let level of levels) {
      if (level.link.at === 'floor') {
        const placed = put(levelLinkTypes(level, linkRoll), level.def.zone, level.destId, level.def.style ?? level.link.style, level.def);
        if (!placed) {
          // A pinned level whose stamp / pin never got laid is simply absent.
          if (!level.def.onStamp && !level.def.underLore) console.warn(`  ${spec.id}: WARNING no floor cell for the ${level.def.link} — level skipped`);
          if (!level.def.shared) budget.remaining++;
          continue;
        }
        level = placedLevelLink(level, placed);
      }
      childSpecs.push(levelSpec(spec, level));
      console.log(`  ${spec.id}: ${level.def.link} -> ${level.destId} (${level.def.template ?? level.def.kind})`);
    }
  };
  const furnitureSheets = placeFurniture(objectLayer, baseLayer, structureLayer, width, height, authored?.furniture ?? [], passages, spec.id, interactables);
  // Half-height ledges (lib/indoor-ledges.mjs): architecture, so after the floor links and before a house's
  // furniture, clear of every passage, door and link; furniture, the spawn and containers then keep off them.
  const placeLedges = () => {
    const blocked = new Set([...passages, ...linkCells, ...interactables.flatMap((it) => [it.y * width + it.x,
      ...(it.arrival ? [it.arrival.y * width + it.arrival.x] : [])])]);
    const ledges = placeIndoorLedges({
      spec, width, height, baseLayer, overlayLayer, decorLayer, objectLayer, structureLayer, blocked,
      start: interactables.find((it) => it.destination === spec.parentId)?.arrival ?? null,
    });
    for (const name of ledges.sheets) if (!furnitureSheets.includes(name)) furnitureSheets.push(name);
    for (const i of blocked) { passages.push(i); linkCells.add(i); }
  };
  // A house's per-zone floors and furniture (`spec.house.zones` / `zoneGrid`), before anything is skinned.
  if (house) {
    const ctx = { spec, house, width, height, baseLayer, overlayLayer, decorLayer, objectLayer, structureLayer, passages, linkCells, interactables };
    furnitureSheets.push(...paintHouseFloors(ctx));
    placeFloorLinks();
    placeLedges();
    // A room left down a floor link reaches its furniture from that link's arrival, not a front door.
    if (exitOnFloor) ctx.start = interactables.find((it) => it.destination === spec.parentId).arrival;
    const placed = placeHouseFurniture(ctx);
    furnitureSheets.push(...placed);
    if (house.infection) {
      for (const name of placeInfectionObjects({
        ...ctx, level: house.infection, mapId: spec.id, start: ctx.start ?? { x: house.exitX, y: 1 }, closed: linkCells, sheets: placed,
      })) if (!furnitureSheets.includes(name)) furnitureSheets.push(name);
    }
    for (const name of paintLinkDecals({ ...ctx, linkDecals: houseConfig(house).linkDecals, skin: house.skin, mapId: spec.id })) {
      if (!furnitureSheets.includes(name)) furnitureSheets.push(name);
    }
    for (const name of paintFrontingMats({ ...ctx, setName: houseConfig(house).floorSet, skin: house.skin, mapId: spec.id })) {
      if (!furnitureSheets.includes(name)) furnitureSheets.push(name);
    }
    for (const name of house.infection ? paintInfectionFloor({ ...ctx, level: house.infection, mapId: spec.id }) : []) {
      if (!furnitureSheets.includes(name)) furnitureSheets.push(name);
    }
  }
  if (!house) { placeFloorLinks(); placeLedges(); }
  // An authored room's floor set (`authored.floorSet`): the whole interior is one `floor` zone.
  if (authored?.floorSet) {
    const zone = { x: 1, y: 1 + northDepth, w: width - 2, h: height - 2 - northDepth };
    furnitureSheets.push(...paintZoneFloors({
      setName: authored.floorSet, skin: 'default', mapId: spec.id, width, height,
      baseLayer, overlayLayer, decorLayer, structureLayer, passages,
      zoneOf: () => 'floor', zones: { floor: zone },
    }));
  }

  // The room deeper in is reached through a passage cut in the perimeter, with a DOORWAY threshold on
  // the floor tile at its mouth. A threshold rather than a second south-facing door, so the passage can
  // leave through a side wall as readily as through the south one.
  let southMouth = null;
  if (childId) {
    const mouth = openPerimeterPassage(baseLayer, structureLayer, width, height, doorXs, pierCols, northDepth);
    if (mouth) {
      // A south passage in a skinned room draws its own floor (`opening_south_fade`), so its threshold's floor-copy frame is cleared.
      if (mouth.south && spec.material) southMouth = mouth;
      interactables.push({
        id: `${spec.id}_${String(idCounter[0]++).padStart(3, '0')}`,
        type: CONFIG.interiors.doorwayType,
        x: mouth.x,
        y: mouth.y,
        destination: childId,
        // Coming back from the room beyond: one tile in from the threshold, facing into this room.
        arrival: { x: mouth.x + mouth.inward.x, y: mouth.y + mouth.inward.y },
        arrivalFacing: mouth.facing,
        ...(southMouth ? { sprites: { intact: 'doorway-clear', damaged: 'doorway-clear' } } : {}),
      });
      childSpecs.push({
        id: childId,
        parentId: spec.id,
        depth: spec.depth + 1,
        difficulty: spec.difficulty,
        name: `${spec.name} — Back Room`,
        material: spec.material,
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
  const { x: spawnX, y: spawnY } = findRoomSpawn(baseLayer, structureLayer, width, height, spec.id, objectLayer, linkCells);

  // Containers against the walls, once the layout, the doors and the spawn are fixed. A free-standing
  // column is not a wall: a crate against one reads as a lump, and would pinch the ring round it.
  const isColumn = (gid) => gid === INDOOR_COLUMN.HEAD || gid === INDOOR_COLUMN.BASE;
  const containers = placeRoomContainers({
    mapId: spec.id, width, height, baseLayer, structureLayer, interactables, passages,
    spawn: { x: spawnX, y: spawnY },
    isWall: (x, y) => structureLayer[y * width + x] !== 0 && !isColumn(structureLayer[y * width + x]),
    siteScale: authored?.containers, siteTypes: authored?.containerTypes,
    ...(house && {
      zoneOf: (i) => house.zoneGrid[i] ?? null,
      zoneWeights: houseConfig(house).containerZones, zoneTypes: houseConfig(house).containerZoneTypes,
    }),
  });
  console.log(`  ${spec.id}: ${containers[ContainerSite.INTERIOR_WALL]} containers against the walls`);

  // Reachability is an invariant, and nothing downstream checks it for a room: verify-maps.mjs runs
  // its flood fill on overworld chunks only. So the room asserts it here — every floor tile reachable
  // from the spawn, and every door approachable from it — which is what stops a pier gap that failed
  // to line up from shipping as a sealed-off half of a room.
  assertRoomConnected(baseLayer, structureLayer, width, height, spawnX, spawnY, interactables, spec.id);

  // Material and decor LAST, once every pass that compares against the template gids is done.
  const lore = [...(authored?.lore ?? []), ...(spec.lore ?? []), ...(house?.lore ?? [])];
  const linkXs = interactables.filter((it) => it.y === 0 && it.destination !== spec.parentId).map((it) => it.x);
  const pieces = nibble ? templatePieceNames(structureLayer) : null;
  const nibbleHash = nibble ? layoutHash(baseLayer, (i) => pieces[i], width, height) : null;
  const skin = skinInteriorWalls(baseLayer, structureLayer, width, height, spec.material, spec.id, lore, house, linkXs, wallShape);
  // The south passage's floor sinks into the dark toward the map's edge (the material sheet's ext decor tile).
  const southFade = southMouth && (skin.mainSheet ?? indoorSheet(spec.material)).gidByName.get('floor_plain_b_opening_south_fade');
  if (southFade) baseLayer[southMouth.y * width + southMouth.x] = southFade;
  if (house) console.log(`  ${spec.id}: ${house.kind} "${house.floorplan}"${house.mirrored ? ' (mirrored)' : ''}, ${house.skin}`);
  console.log(`  ${spec.id}: ${skin.cells} cells drawn in ${skin.sheets.join(' + ')} (north wall ${northDepth + 1} high), `
    + `${skin.decor} decor, ${skin.weathered} weathered`
    + (skin.partitions.length ? `, ${skin.partitions.join(', ')} partition(s)` : ''));

  const wallDecor = splitWallDecals(structureLayer);
  const wallSpill = skin.shape ? placeWallSpill({ material: spec.material, shape: skin.shape, width, height, baseLayer, structureLayer, objectLayer, tile: (i) => skin.shapedCells.get(i) }) : [];
  const nibbled = nibble ? applyNibble(nibble, { mapId: spec.id, hash: nibbleHash, material: spec.material, width, height, baseLayer, structureLayer, objectLayer, wallDecor, interactables, spawn: { x: spawnX, y: spawnY } }) : null;
  const map = {
    id: spec.id,
    globalPosistion: { x: spec.globalX, y: spec.globalY },
    name: spec.name,
    width,
    height,
    tileSize: 16,
    difficulty: spec.difficulty,
    // The map's own wave override (`MapSpawnOverride`) — set per level/bunker, never inherited.
    ...(spec.spawn ? { spawn: spec.spawn } : {}),
    // The flag that makes this a room rather than a chunk. MapOverlay opens an indoor map in
    // MapView.ROOM and refuses to escalate to WORLD view, and gen-minimap.mjs skips it, so a
    // room never appears as a green square on the world map.
    indoor: true,
    spawnX,
    spawnY,
    tilesets: withExtSheets([...skin.sheets, ...furnitureSheets]).concat(wallDecor ? [WALL_DECALS_SHEET] : []).concat(nibbled?.sheet ? [nibbled.sheet] : []),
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
    // A house kind's own `ambience` (the haunted church's side rooms), else every interior's.
    ...((house && houseConfig(house).ambience) ?? CONFIG.interiorAmbience),
  };

  return { map, childSpecs };
}

/**
 * Free-standing MASS walls — a block of wall standing in the open floor, several cells deep in plan,
 * built from the template's `mass_*` family (see `INDOOR_MASS`): a cap row, `rows` more cap rows, the
 * row where its side face starts, and the face's end. That face is two cells, so a mass only goes in a
 * room whose north wall is tall too, and a building's walls all stand the same height.
 *
 * Placed like a column (`paintColumns`), and as cautiously: every cell of the block and everything
 * within `clearance` of it must be open floor, off every passage (pier gaps, the side room's doorway,
 * a door slot). Then the floor must still be one connected region — a block that would cut any of it
 * off is taken back up — so `assertRoomConnected` never sees a mass strand anything.
 *
 * Returns the count placed.
 */
function paintMasses(baseLayer, structureLayer, width, height, passages, mapId) {
  const cfg = CONFIG.interiors.masses;
  if (width < cfg.minRoomWidth) return 0;
  const roll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.interiorMaterials.seedSalt ^ 0x3A55);
  const blocked = new Set(passages);
  const free = (x, y) => x > 0 && y > 0 && x < width - 1 && y < height - 1
    && baseLayer[y * width + x] !== 0 && structureLayer[y * width + x] === 0 && !blocked.has(y * width + x);
  let placed = 0;
  const wanted = roll() < cfg.chance ? 1 + (roll() < cfg.secondChance ? 1 : 0) : 0;

  for (let attempt = 0; placed < wanted && attempt < cfg.attempts; attempt++) {
    const w = cfg.width.min + Math.floor(roll() * (cfg.width.max - cfg.width.min + 1));
    const deep = cfg.extraCapRows.min + Math.floor(roll() * (cfg.extraCapRows.max - cfg.extraCapRows.min + 1));
    const h = 3 + deep;
    const x0 = 1 + Math.floor(roll() * Math.max(1, width - 2 - w));
    const y0 = 1 + Math.floor(roll() * Math.max(1, height - 2 - h));
    let ok = true;
    for (let y = y0 - cfg.clearance; y < y0 + h + cfg.clearance && ok; y++) {
      for (let x = x0 - cfg.clearance; x < x0 + w + cfg.clearance; x++) if (!free(x, y)) { ok = false; break; }
    }
    if (!ok) continue;

    const before = [];
    const row = (y, west, mid, east) => {
      for (let x = x0; x < x0 + w; x++) {
        before.push([y * width + x, structureLayer[y * width + x]]);
        structureLayer[y * width + x] = x === x0 ? west : x === x0 + w - 1 ? east : mid;
      }
    };
    row(y0, INDOOR_MASS.CAP_NW, INDOOR_MASS.CAP_N, INDOOR_MASS.CAP_NE);
    for (let d = 1; d <= deep; d++) row(y0 + d, INDOOR_MASS.W, INDOOR_MASS.INTERIOR, INDOOR_MASS.E);
    row(y0 + deep + 1, INDOOR_MASS.FACE_START_W, INDOOR_MASS.FACE_START, INDOOR_MASS.FACE_START_E);
    row(y0 + deep + 2, INDOOR_FACES.END_W, INDOOR_FACES.END, INDOOR_FACES.END_E);

    if (!floorConnected(baseLayer, structureLayer, width, height)) {
      for (const [i, gid] of before) structureLayer[i] = gid;
      continue;
    }
    for (let y = y0 - cfg.clearance; y < y0 + h + cfg.clearance; y++) {
      for (let x = x0 - cfg.clearance; x < x0 + w + cfg.clearance; x++) blocked.add(y * width + x);
    }
    placed++;
  }
  if (placed) console.log(`  ${mapId}: ${placed} mass wall(s)`);
  return placed;
}

/** Whether every open floor cell (floor, nothing on `structures`) is one 4-connected region. */
function floorConnected(baseLayer, structureLayer, width, height) {
  const open = (i) => baseLayer[i] !== 0 && structureLayer[i] === 0;
  let start = -1;
  let total = 0;
  for (let i = 0; i < width * height; i++) if (open(i)) { total++; if (start < 0) start = i; }
  if (start < 0) return true;
  const seen = new Uint8Array(width * height);
  const stack = [start];
  seen[start] = 1;
  let reached = 0;
  while (stack.length) {
    const i = stack.pop();
    reached++;
    const x = i % width;
    for (const j of [i - width, i + width, x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1]) {
      if (j >= 0 && j < width * height && !seen[j] && open(j)) { seen[j] = 1; stack.push(j); }
    }
  }
  return reached === total;
}

/** A static object sheet's JSON by sheet name, with each object's cells: `{ gid, dx, dy, solid }`. */
const objectSheets = new Map();
function objectSheet(name) {
  if (!objectSheets.has(name)) {
    const sheet = JSON.parse(readFileSync(join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static', `${name}.json`), 'utf-8'));
    sheet.cellsOf = new Map(Object.entries(sheet.objects).map(([object, o]) => {
      const tiles = Object.values(o.tiles);
      const x0 = Math.min(...tiles.map((t) => t.position.x));
      const y0 = Math.min(...tiles.map((t) => t.position.y));
      return [object, tiles.map((t) => ({ gid: t.gid, dx: (t.position.x - x0) / 16, dy: (t.position.y - y0) / 16, solid: t.solid }))];
    }));
    objectSheets.set(name, sheet);
  }
  return objectSheets.get(name);
}

/**
 * An authored room's furniture (`spec.authored.furniture`: `{ sheet, object, x, y }`, the object's
 * top-left cell; or `{ container, sprites, x, y }`, a lootable container of that `InteractableType`
 * on that cell, drawn from the `sprites` frames, which is added to `interactables` instead). Each piece goes on the objects layer whole or not at all: every cell must be open
 * floor, off every passage and off another piece — a piece that does not fit is skipped with a
 * warning rather than half-drawn. Its cells then join `passages`, so no container lands on it.
 * Returns the sheets drawn from, for the room's `tilesets`.
 */
function placeFurniture(objectLayer, baseLayer, structureLayer, width, height, furniture, passages, mapId, interactables) {
  const sheets = new Set();
  let serial = 1;
  const blocked = new Set(passages);
  for (const piece of furniture) {
    if (piece.container) {
      const i = piece.y * width + piece.x;
      if (baseLayer[i] === 0 || structureLayer[i] !== 0 || objectLayer[i] !== 0 || blocked.has(i)) {
        console.warn(`  ${mapId}: WARNING container "${piece.container}" does not fit at (${piece.x},${piece.y}) — skipped`);
        continue;
      }
      interactables.push({ id: `${mapId}_fixed_${String(serial++).padStart(3, '0')}`, type: piece.container, x: piece.x, y: piece.y, sprites: piece.sprites });
      passages.push(i);
      blocked.add(i);
      continue;
    }
    const sheet = objectSheet(piece.sheet);
    const cells = sheet.cellsOf.get(piece.object);
    if (!cells) throw new Error(`${mapId}: furniture "${piece.object}" is not an object in ${piece.sheet}.json`);
    const at = cells.map((c) => ({ ...c, i: (piece.y + c.dy) * width + piece.x + c.dx, x: piece.x + c.dx, y: piece.y + c.dy }));
    const fits = at.every((c) => c.x > 0 && c.y > 0 && c.x < width - 1 && c.y < height - 1
      && baseLayer[c.i] !== 0 && structureLayer[c.i] === 0 && objectLayer[c.i] === 0 && !blocked.has(c.i));
    if (!fits) {
      console.warn(`  ${mapId}: WARNING furniture "${piece.object}" does not fit at (${piece.x},${piece.y}) — skipped`);
      continue;
    }
    for (const c of at) {
      objectLayer[c.i] = c.gid;
      passages.push(c.i);
      blocked.add(c.i);
    }
    sheets.add(sheet.name);
  }
  return [...sheets];
}

/**
 * Wall decals live in their own sheet (`wall-decals`, .claude/tools/art/world/decals) on their own layer over the
 * wall. The skin above still picks decor by name from the material sheets (the baked decor rows), so the split
 * happens last: a baked decor gid becomes its base piece's gid on `structures` plus the decal's gid on a new
 * `wall-decor` layer. The baked name `<piece>_<decor>` is the decal's name too, and the decal's `base` is the piece.
 */
export const WALL_DECALS_SHEET = 'wall-decals';
let decalSplit = null;
function wallDecalSplit() {
  if (decalSplit) return decalSplit;
  const dir = join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static');
  const tilesOf = (file) => Object.values(Object.values(JSON.parse(readFileSync(join(dir, file), 'utf-8')).objects)[0].tiles);
  decalSplit = new Map();
  if (!existsSync(join(dir, `${WALL_DECALS_SHEET}.json`))) return decalSplit;
  const decals = new Map(tilesOf(`${WALL_DECALS_SHEET}.json`).map((t) => [t.name, t]));
  const files = readdirSync(dir).filter((f) => /^indoor-rooms-.+\.json$/.test(f));
  for (const file of files.filter((f) => !f.endsWith('-ext.json'))) {
    const tiles = tilesOf(file);
    const ext = file.replace(/\.json$/, '-ext.json');
    const named = new Map([...tiles, ...(files.includes(ext) ? tilesOf(ext) : [])].map((t) => [t.name, t.gid]));
    for (const [name, gid] of named) {
      const decal = decals.get(name);
      if (decal && named.has(decal.base)) decalSplit.set(gid, { base: named.get(decal.base), decal: decal.gid });
    }
  }
  return decalSplit;
}

/** Splits baked decor out of `structureLayer` in place; returns the wall-decor layer (null when none). */
export function splitWallDecals(structureLayer) {
  const split = wallDecalSplit();
  const decals = createLayer(structureLayer.length, 1);
  let used = 0;
  for (let i = 0; i < structureLayer.length; i++) {
    const s = split.get(structureLayer[i]);
    if (!s) continue;
    structureLayer[i] = s.base;
    decals[i] = s.decal;
    used++;
  }
  return used ? decals : null;
}

/**
 * The `indoor-rooms` sheet JSON (or `indoor-rooms-<material>`), read once each. A material's decor
 * slots 1000+ live in its `indoor-rooms-<material>-ext` sheet: its tiles join `gidByName`, and
 * `extName` names it for `withExtSheets`.
 */
const indoorSheets = new Map();

/** Each cell's template piece name before the skin (null where none), for `layoutHash` (lib/nibble-walls.mjs). */
export function templatePieceNames(structureLayer) {
  const base = indoorSheet(null);
  const span = Object.keys(Object.values(base.objects)[0].tiles).length;
  return structureLayer.map((g) => (g >= base.firstgid && g < base.firstgid + span ? pieceName(base, g) ?? null : null));
}
export function indoorSheet(material) {
  const key = material ?? '';
  if (!indoorSheets.has(key)) {
    const dir = join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static');
    const read = (file) => JSON.parse(readFileSync(join(dir, file), 'utf-8'));
    const tilesOf = (s) => Object.values(Object.values(s.objects)[0].tiles);
    const sheet = read(material ? `indoor-rooms-${material}.json` : '16x16-indoor-rooms.json');
    sheet.gidByName = new Map(tilesOf(sheet).map((t) => [t.name, t.gid]));
    if (material && existsSync(join(dir, `indoor-rooms-${material}-ext.json`))) {
      const ext = read(`indoor-rooms-${material}-ext.json`);
      for (const t of tilesOf(ext)) sheet.gidByName.set(t.name, t.gid);
      sheet.extName = ext.name;
    }
    indoorSheets.set(key, sheet);
  }
  return indoorSheets.get(key);
}

/** `names` (a map's tileset list) with each material sheet's extension sheet after it. */
export function withExtSheets(names) {
  const extOf = new Map([...indoorSheets.values()].filter((s) => s.extName).map((s) => [s.name, s.extName]));
  return [...new Set(names.flatMap((n) => (extOf.has(n) ? [n, extOf.get(n)] : [n])))];
}

/**
 * A building's interior material: a key of `weights` (the chunk's `rooms[].interiorWalls`, else its
 * region's `CONFIG.interiorMaterials.byRegion` entry), else `fallback`.
 */
function rollInteriorMaterial(weights, roll) {
  const pool = weights ?? CONFIG.interiorMaterials.fallback;
  return weightedKey(pool, Object.keys(pool), roll);
}

/**
 * Moves every `indoor-rooms` gid of a room onto the same piece of its material's sheet, and gives some
 * plain north-run cells a decor variant (`CONFIG.interiorMaterials`). A decor variant shares its base
 * piece's silhouette, connecting edges and collider, so it can stand on any cell the base piece did.
 *
 * On a TALL north wall the face row under the run decorates too: a pipe on the run carries on down
 * into it (`face_end_pipe`), and otherwise it may roll its own low decor (`decor.lowKinds`). `lore`
 * pins decor by hand, on the north run, a partition or a mass wall — see `resolveLorePins` — and a
 * room with any lore rolls no other run decor, so a clue is never drowned out by posters. Any cell
 * left plain may then take its WEATHERED twin (`weathered`), the same piece 200 gids on, which joins
 * exactly as the plain one does.
 *
 * Rolled from the room's own stream, so the shared `rng` draws nothing here. A room with no material
 * stays on the base sheet. Returns `{ sheets, cells, decor, weathered, partitions }`.
 */
export function skinInteriorWalls(baseLayer, structureLayer, width, height, material, mapId, lore = [], house = null, linkXs = [], wallShape = null) {
  const cfg = CONFIG.interiorMaterials;
  const base = indoorSheet(null);
  if (!material) return { sheets: [base.name], cells: 0, decor: 0, partitions: [] };
  // A WALL SHAPE (lib/wall-shapes.mjs): the same layout in `<material>--<shape>`, plus extra tiles picked by a cell's surroundings.
  const shape = wallShape && !house ? wallShape : null;
  const shaped = shape ? { table: shapeTable(shape), extras: extrasSheet(material, shape) } : null;
  const sheet = indoorSheet(shape ? shapeSheetName(material, shape) : material);
  // A shape that carries no decor drops the random decor pins a network rolled against the flat sheet.
  if (shape && !shapeAllowsDecor(shape)) lore = lore.map((p) => ({ ...p, optional: true }));
  const span = Object.keys(Object.values(base.objects)[0].tiles).length;
  const isPiece = (gid) => gid >= base.firstgid && gid < base.firstgid + span;
  const roll = createRng(rngSeed ^ hashString(mapId) ^ cfg.seedSalt ^ 0x5EED);
  const runN = INDOOR_WALLS.RUN_N;
  const boost = cfg.decor.byMaterial[material] ?? {};
  // An infected house kind's walls take the infection's decor too (`infectDecor`, `house.infection`).
  const infected = house?.infection ? infectDecor({ chance: houseConfig(house).decor.chance, kinds: houseDecorWeights(house) }, house.infection) : null;
  const weights = infected ? infected.kinds : house ? houseDecorWeights(house)
    : Object.fromEntries(Object.entries(cfg.decor.kinds).map(([k, w]) => [k, w * (boost[k] ?? 1)]));
  const kinds = cfg.noDecor.includes(material) ? [] : Object.keys(weights)
    .filter((k) => !((cfg.windowless.includes(material) || house?.windowless) && k.startsWith('window_')))
    .filter((k) => sheet.gidByName.has(`wall_run_north_${k}`));
  const lowKinds = kinds.length === 0 ? [] : Object.keys(cfg.decor.lowKinds)
    .filter((k) => sheet.gidByName.has(`face_end_${k}`));
  // A house draws each zone's walls (and, until a floor pass paints over it, its floor) in that
  // zone's material, and decorates them all; anything else may mix in a partition material.
  const { cellSheet, partitions } = house ? { cellSheet: new Map(), partitions: [] }
    : rollPartitionMaterials(structureLayer, width, height, material, mapId);
  const zoneSheet = new Map();
  if (house) {
    for (const [i, m] of houseWallMaterials(structureLayer, width, height, house)) zoneSheet.set(i, indoorSheet(m));
  }
  const floorSheet = (i) => (house?.zoneGrid[i] ? indoorSheet(house.wallMaterials[house.zoneGrid[i]]) : null);
  const houseCfg = houseConfig(house);
  const decorChance = infected ? infected.chance : house ? houseCfg.decor.chance : cfg.decor.chance;
  const weatherChance = house ? houseCfg.weathered[house.skin] : cfg.weathered;
  const weatherFloorChance = house ? houseCfg.weatheredFloor[house.skin] : cfg.weatheredFloor;
  const quiet = lore.length > 0 && !house;
  // `doorTrim`: true for `door_trim`, or the decor to draw there instead (a garage's `rollup_track`),
  // or `{ front, partition }`: one for the north wall's doorway jambs, one for the inner doorways'.
  // Under a tall wall (`northDepth`) the face row's cut ends carry the trim on down (the church's arch).
  const trimMap = (k) => (house && k
    ? new Map([[INDOOR_WALLS.RUN_N_END_E, `wall_run_north_end_east_${k === true ? 'door_trim' : k}`], [INDOOR_WALLS.RUN_N_END_W, `wall_run_north_west_end_faced_${k === true ? 'door_trim' : k}`],
      ...(house.northDepth > 0 ? [[INDOOR_FACES.END_E, `face_end_east_${k === true ? 'door_trim' : k}`], [INDOOR_FACES.END_W, `face_end_west_${k === true ? 'door_trim' : k}`]] : [])])
    : new Map());
  const tallRows = house?.northDepth ?? 0;
  const trimSpec = houseCfg?.doorTrim;
  const [frontTrims, trims] = trimSpec && typeof trimSpec === 'object'
    ? [trimMap(trimSpec.front), trimMap(trimSpec.partition)] : [trimMap(trimSpec), trimMap(trimSpec)];
  // `doorTrim.link`: the jambs of a level link's north-wall slot (a staircase up) instead of the front door's.
  const linkTrims = trimSpec?.link ? trimMap(trimSpec.link) : null;
  const tallTrims = (x) => (linkTrims && linkXs.some((lx) => Math.abs(lx - x) === 1) ? linkTrims : frontTrims);
  // `doorTrim.pier`: the decor on a pier's end beside its gap (the diner's swinging kitchen door).
  if (house && trimSpec?.pier) {
    trims.set(INDOOR_PIERS.FACE_START, `pier_face_start_${trimSpec.pier}`);
    trims.set(INDOOR_PIERS.FACE_END, `pier_face_end_${trimSpec.pier}`);
  }
  // `doorTrim.zones` ({ <zone>: { pier?, partition? } }): one zone's own inner-door trims — a pier end beside
  // that zone's floor, a partition's cut end over it (the clinic's OR doors and pharmacy shutter).
  const zoneTrim = (i, gid) => {
    const z = house && trimSpec?.zones;
    if (!z) return null;
    if (gid === INDOOR_PIERS.FACE_START || gid === INDOOR_PIERS.FACE_END) {
      const k = [house.zoneGrid[i - 1], house.zoneGrid[i + 1]].map((n) => z[n]?.pier).find(Boolean);
      return k ? `${gid === INDOOR_PIERS.FACE_START ? 'pier_face_start' : 'pier_face_end'}_${k}` : null;
    }
    const k = trims.has(gid) && z[house.zoneGrid[i + width]]?.partition;
    return k ? trimMap(k).get(gid) ?? null : null;
  };
  // A house's `decor.zones[zone]` ({ chance, kinds: multipliers }) retunes the runs facing that zone.
  const zoneDecor = new Map();
  const decorFor = (i) => {
    // A tall wall's run faces the floor under its face row.
    const zone = house && houseCfg.decor.zones ? house.zoneGrid[i + width] ?? (tallRows ? house.zoneGrid[i + 2 * width] : null) ?? null : null;
    if (!zone) return { weights, kinds, chance: decorChance };
    if (!zoneDecor.has(zone)) {
      const z = infectDecor({ chance: houseCfg.decor.zones[zone]?.chance ?? houseCfg.decor.chance, kinds: houseDecorWeights(house, zone) }, house.infection);
      zoneDecor.set(zone, { weights: z.kinds, kinds: kinds.filter((k) => z.kinds[k] > 0), chance: z.chance });
    }
    return zoneDecor.get(zone);
  };
  const pinned = resolveLorePins(lore, structureLayer, width, sheet, base, cellSheet, mapId);
  const sheets = new Set([sheet.name, ...(shaped ? [shaped.extras.name] : [])]);
  // Shaped walls, read off the template gids before anything is skinned: each wall cell's tile by its surroundings.
  const shapedCells = new Map();
  const ctxTile = new Map();
  const shapeRoll = createRng(rngSeed ^ hashString(mapId) ^ cfg.shapes.seedSalt ^ 0x5A9F);
  if (shaped) {
    const pieceAt = (i) => {
      const name = isPiece(structureLayer[i]) ? pieceName(base, structureLayer[i]) : null;
      return name && !name.startsWith('floor_') && !name.startsWith('unused_') ? name : null;
    };
    const names = Array.from({ length: structureLayer.length }, (_, i) => pieceAt(i));
    const floor = baseLayer.map((g) => (g === 0 ? 0 : 1));
    for (let i = 0; i < names.length; i++) {
      if (!names[i]) continue;
      const key = contextKey(floor, (j) => names[j], width, height, i % width, Math.floor(i / width));
      if (shaped.table.ctx[key] !== undefined) ctxTile.set(i, shaped.table.ctx[key]);
    }
  }
  const decorAt = new Map();
  // A house's `decor.runs` ([{ kinds, extend, west, east, single, inner? }]): a run kind rolled on the north run
  // carries on into the next plain run cell with chance `extend`, then each stretch takes its end pieces
  // (the comms hut's cable tray) — read off its neighbours, so mirroring needs nothing.
  const runSpecs = house ? houseCfg.decor.runs ?? [] : [];
  const runOf = (k) => runSpecs.find((r) => r.kinds.some((n) => k === `wall_run_north_${n}`));
  const runCells = new Map();
  const faceEnds = new Map();
  let cells = 0;
  let decor = 0;
  let weathered = 0;
  // A network face START decor in `decor.continueDownMass` carries on down the face END cell under it (a bulkhead's jamb).
  const ends = new Set([INDOOR_FACES.END, INDOOR_FACES.END_E, INDOOR_FACES.END_W, INDOOR_PIERS.FACE_END]);
  const massDown = (i, gid, target) => {
    const m = ends.has(gid) && /^(?:mass_face_start(?:_west|_east)?|pier_face_start)_(.+)$/.exec(decorAt.get(i - width) ?? '');
    const name = m && cfg.decor.continueDownMass?.includes(m[1]) && `${pieceName(base, gid)}_${m[1]}`;
    return name && target.gidByName.has(name) ? name : null;
  };

  for (const layer of [baseLayer, structureLayer]) {
    const onStructures = layer === structureLayer;
    for (let i = 0; i < layer.length; i++) {
      const gid = layer[i];
      if (!isPiece(gid)) continue;
      const own = onStructures ? cellSheet.get(i) ?? zoneSheet.get(i) : floorSheet(i);
      const target = own ?? sheet;
      let to = target.firstgid + gid - base.firstgid;
      let kind = null;
      if (onStructures && gid === INDOOR_FACES.END && !cellSheet.has(i)) faceEnds.set(i, target);
      // A shaped cell whose surroundings change its edges takes that tile, plain: decor and weathering would not join.
      const ctxIdx = shaped && onStructures && !own ? ctxTile.get(i) : undefined;
      if (ctxIdx !== undefined) {
        layer[i] = shaped.extras.firstgid + ctxIdx;
        shapedCells.set(i, { name: pieceName(base, gid), variant: 0 });
        cells++;
        continue;
      }
      if (onStructures && !cellSheet.has(i)) {
        const x = i % width;
        const y = Math.floor(i / width);
        if (pinned.has(i)) kind = pinned.get(i);
        else if (massDown(i, gid, target)) kind = massDown(i, gid, target);
        else if (y > tallRows && zoneTrim(i, gid)) kind = zoneTrim(i, gid);
        else if ((y <= tallRows ? tallTrims(x) : trims).has(gid)) kind = (y <= tallRows ? tallTrims(x) : trims).get(gid);
        else if (gid === runN && runCells.has(i - 1) && roll() < runCells.get(i - 1).spec.extend) kind = decorAt.get(i - 1);
        else if (gid === runN && !quiet && decorFor(i).kinds.length && roll() < decorFor(i).chance) {
          kind = `wall_run_north_${weightedKey(decorFor(i).weights, decorFor(i).kinds, roll())}`;
        } else if (gid === INDOOR_FACES.END && y > 0 && layer[i - width] !== undefined) {
          // Under a tall wall's run (already skinned — the row above came first).
          const above = decorAt.get(i - width);
          if (above?.startsWith('wall_run_north_') && cfg.decor.continueDown.includes(above.slice('wall_run_north_'.length))) {
            kind = `face_end_${above.slice('wall_run_north_'.length)}`;
          }
          else if (lowKinds.length && roll() < cfg.decor.lowChance) kind = `face_end_${weightedKey(cfg.decor.lowKinds, lowKinds, roll())}`;
        }
        if (kind && !target.gidByName.has(kind)) {
          console.warn(`  ${mapId}: ${target.name} has no decor "${kind}" — left plain`);
          kind = null;
        }
      }
      if (kind) {
        to = target.gidByName.get(kind);
        decorAt.set(i, kind);
        decor++;
        if (onStructures && runOf(kind)) runCells.set(i, { target, spec: runOf(kind) });
      } else if (roll() < (onStructures ? weatherChance : weatherFloorChance)) {
        const twin = target.gidByName.get(`${pieceName(base, gid)}_weathered`);
        if (twin) { to = twin; weathered++; }
      }
      if (shaped && onStructures && !own) {
        // A plain run cell may take one of its piece's interchangeable variants (own stream: no other roll moves).
        const name = pieceName(base, gid);
        const variants = shaped.table.variants[name];
        let variant = 0;
        if (variants && to === target.firstgid + gid - base.firstgid && shapeRoll() < cfg.shapes.variantChance) {
          variant = 1 + Math.floor(shapeRoll() * variants.length);
          to = shaped.extras.firstgid + variants[variant - 1];
        }
        shapedCells.set(i, { name, variant });
      }
      layer[i] = to;
      sheets.add(target.name);
      cells++;
    }
  }
  for (const [i, { target, spec }] of runCells) {
    const w = runCells.get(i - 1)?.spec === spec;
    const e = runCells.get(i + 1)?.spec === spec;
    const end = w && e ? null : w ? spec.east : e ? spec.west : spec.single;
    // `inner` ({ chance, kinds }): a stretch's middle cell may swap to a variant (the pump house's valve),
    // its weights scaled by the skin's `skinDecor`.
    const inner = !end && spec.inner && roll() < spec.inner.chance
      ? weightedKey(Object.fromEntries(Object.entries(spec.inner.kinds).map(([k, v]) => [k, v * (houseCfg.skinDecor?.[house.skin]?.[k] ?? 1)])),
        Object.keys(spec.inner.kinds), roll())
      : null;
    const name = (end ?? inner) && `wall_run_north_${end ?? inner}`;
    if (name && target.gidByName.has(name)) {
      structureLayer[i] = target.gidByName.get(name);
      decorAt.set(i, name);
      // A run end on a tall wall carries on down the face row under it (`decor.continueDown`: the pipe run's drop).
      const down = end && faceEnds.get(i + width) === target && !pinned.has(i + width) && cfg.decor.continueDown.includes(end) && `face_end_${end}`;
      if (down && target.gidByName.has(down)) {
        structureLayer[i + width] = target.gidByName.get(down);
        decorAt.set(i + width, down);
      }
    }
  }
  return { sheets: [...sheets], cells, decor, weathered, partitions, shape, mainSheet: sheet, shapedCells };
}

/**
 * Where a room's `lore` goes: structure index -> the decor tile to draw there. A pin is one of
 *
 *   { decor, x }          the north run at column x (the original form, e.g. the bunker's calendar)
 *   { decor, x, y }       exactly that cell — a north run, a partition's run or a mass's face-start row
 *   { decor, on: [...] }  the first kind of wall in `on` that has room for it — `north`, `partition`
 *                         (a side room's wall) or `mass` (a free-standing block's face) — at a cell
 *                         picked by seed, so a chunk can ask for "a blood symbol on a partition, else a
 *                         mass, else the north wall" without knowing the layout its room will roll.
 *
 * Read off the template gids before anything is skinned. A cell in another material (a cage or glass
 * partition) never takes lore, nor does a cell already pinned. A pin that finds nowhere it fits is
 * dropped with a warning, never forced.
 */
function resolveLorePins(lore, structureLayer, width, sheet, base, cellSheet, mapId) {
  const pins = new Map();
  if (!lore.length) return pins;
  const roll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.interiorMaterials.seedSalt ^ 0x10E5);
  const massFace = new Set([INDOOR_MASS.FACE_START_W, INDOOR_MASS.FACE_START, INDOOR_MASS.FACE_START_E, INDOOR_PIERS.FACE_START]);
  const kindOf = (i) => {
    const gid = structureLayer[i];
    if (gid === INDOOR_WALLS.RUN_N) return i < width ? 'north' : 'partition';
    return massFace.has(gid) ? 'mass' : null;
  };
  // The tile a pin would draw at `i`, if that cell can take it.
  const tileAt = (i, decor) => {
    if (pins.has(i) || cellSheet.has(i) || !kindOf(i)) return null;
    const name = `${pieceName(base, structureLayer[i])}_${decor}`;
    return sheet.gidByName.has(name) ? name : null;
  };
  const byKind = { north: [], partition: [], mass: [] };
  for (let i = 0; i < structureLayer.length; i++) { const k = kindOf(i); if (k) byKind[k].push(i); }

  for (const pin of lore) {
    let at = null;
    if (pin.on) {
      for (const kind of [pin.on].flat()) {
        const open = (byKind[kind] ?? []).filter((i) => tileAt(i, pin.decor));
        if (open.length) { at = open[Math.floor(roll() * open.length)]; break; }
      }
    } else {
      const i = (pin.y ?? 0) * width + pin.x;
      if (tileAt(i, pin.decor)) at = i;
    }
    if (at === null) {
      if (pin.optional) continue;
      const where = pin.on ? `on ${[pin.on].flat().join(' / ')}` : `at (${pin.x},${pin.y ?? 0})`;
      console.warn(`  ${mapId}: WARNING lore "${pin.decor}" ${where} has no plain wall to go on — not placed`);
      continue;
    }
    pins.set(at, tileAt(at, pin.decor));
  }
  return pins;
}

/** A base-sheet gid's piece name. */
function pieceName(base, gid) {
  if (!base.nameByGid) base.nameByGid = new Map([...base.gidByName].map(([name, g]) => [g, name]));
  return base.nameByGid.get(gid);
}

/**
 * Picks which of a room's interior walls stand in a different material — a cage or glass PARTITION
 * in a room of concrete or clinical tile (`CONFIG.interiorMaterials.partitions`). Each partition rolls
 * on its own: every pier column is one, and the side room's horizontal wall is one.
 *
 * Only a partition's BODY changes material. The cells where it meets the ring — a pier's tee from the
 * north band and its tee into the south wall — stay in the room's material, so the seam between two
 * materials always falls between a wall and its own partition, never across the ring.
 *
 * Read off the painted template gids rather than handed down from the layout pass, so nothing upstream
 * changes. A column's base shares its gid with a pier's face end; the cell above tells them apart.
 * Returns `{ cellSheet: Map<structure index, sheet>, partitions: [material names] }`.
 */
function rollPartitionMaterials(structureLayer, width, height, material, mapId) {
  const table = CONFIG.interiorMaterials.partitions[material];
  const cellSheet = new Map();
  const partitions = [];
  if (!table) return { cellSheet, partitions };
  const roll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.interiorMaterials.seedSalt ^ 0xCA6E);
  const at = (x, y) => structureLayer[y * width + x];
  const pierBody = new Set([INDOOR_PIERS.RUN, INDOOR_PIERS.NORTH_CAP, INDOOR_PIERS.FACE_START, INDOOR_PIERS.FACE_END]);
  const sideWall = new Set([INDOOR_WALLS.RUN_N, INDOOR_WALLS.RUN_N_END_E]);
  const sideFace = new Set([INDOOR_FACES.END, INDOOR_FACES.END_E]);

  const groups = new Map();
  const add = (key, i) => { if (!groups.has(key)) groups.set(key, []); groups.get(key).push(i); };
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const gid = at(x, y);
      if (pierBody.has(gid) && !(gid === INDOOR_COLUMN.BASE && at(x, y - 1) === INDOOR_COLUMN.HEAD)) add(`pier-${x}`, y * width + x);
      else if (sideWall.has(gid)) add(`side-${y}`, y * width + x);
      // A tall partition's face row, under a side-wall cell (never the perimeter's: row 0 is no group).
      else if (sideFace.has(gid) && sideWall.has(at(x, y - 1)) && y - 1 >= 1) add(`side-${y - 1}`, y * width + x);
    }
  }

  // ONE partition material per room, rolled once — a cell block is bars, not bars and glass. `table`
  // values are chances in [0, 1]; what they leave over is the room not mixing at all.
  if (groups.size === 0) return { cellSheet, partitions };
  let left = roll();
  const pick = Object.keys(table).find((k) => (left -= table[k]) < 0);
  if (!pick) return { cellSheet, partitions };
  const partSheet = indoorSheet(pick);
  const all = [...groups.values()];
  // Then each partition takes it on its own chance, and at least one always does.
  const chosen = all.filter(() => roll() < CONFIG.interiorMaterials.partitionShare);
  if (chosen.length === 0) chosen.push(all[Math.floor(roll() * all.length)]);
  for (const cells of chosen) {
    for (const i of cells) cellSheet.set(i, partSheet);
    partitions.push(pick);
  }
  return { cellSheet, partitions };
}
