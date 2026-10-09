#!/usr/bin/env node
/**
 * World Map Generator for Z-Day — V2 layered ground system.
 *
 * Generates 15 interconnected map chunks with organic circular shapes, scattered
 * across the world like towns rather than a grid, plus the indoor `*_room` maps behind their
 * building doors (see the "Indoor rooms" section).
 *
 * ── Each chunk is closed in by a BORDER ──────────────────────────────────────
 * A noisy ring marks the playable area's edge (`generateBaseAndPerimeter`, `computeInterior`). A
 * FOREST chunk — the default — clears it and packs the band outside with tree clusters on a sealing
 * lattice (`placeForestBorder`), checked shut against a player-sized box (`borderLeakTest`); a WALL
 * chunk draws the ring itself with the `walls` autotile (`resolveWallGids`). `CONFIG.border` picks,
 * per chunk. Either way the only way out is a connection: a forest chunk's OPENINGS, a wall chunk's
 * doors.
 *
 * ── What a chunk holds is its AREA TYPE ─────────────────────────────────────
 * Each room's `area` (an `AreaType`) picks a profile in `CONFIG.areaTypes` — border, ground, objects,
 * structures, containers, and a river or a trail — that every pass reads its numbers from; its
 * `region` only places it and picks the species. See "Area types" in the README.
 *
 * ── A forest chunk is left by a trail ───────────────────────────────────────
 * Each link of a FOREST chunk is an opening on the side facing the neighbour (`planOpenings`): a
 * corridor cut through the band, a dirt trail down it, and an invisible `area_exit` rectangle across
 * it a few tiles out, which hands the player on the moment they touch it. They arrive on the
 * neighbour's trail back (`arrival`, read off the door back by the game).
 *
 * ── Doors face SOUTH, so they need FLOOR BELOW them ─────────────────────────
 * There is one door sprite and it is drawn face-on from the south, so the player stands on the
 * cell BELOW a doorway to face it. Every DOOR placement follows from that: a wall ring's NORTH arc
 * (`doorwayRingCells`, floor below is the room) or a building's SOUTH wall run (`placeBuildings`,
 * floor below is the open ground outside). Nothing places a door anywhere else. An opening has no
 * art to face anywhere, which is why only it may take any side.
 *
 * ── V2 layer model ──────────────────────────────────────────────────────────
 * Ground is TWO layers rather than one:
 *
 *   ground-base     grass center tile, filled out to `CONFIG.groundBase.outerMargin`
 *                   tiles past the ring and empty beyond that. Guarantees
 *                   the player can never see through the ground anywhere they can
 *                   stand, while leaving the map corners transparent so a room's
 *                   minimap footprint is its silhouette rather than a green square.
 *   ground-underlay sand, and only sand — patches, the odd beach, a desert's whole floor
 *                   (`generateGroundUnderlay`). Beneath the overlay, so every overlay edge
 *                   drawn over it shows sand rather than grass: that is how a beach meets
 *                   water, and gravel lies on a desert, with no grass seam between them.
 *   ground-overlay  dirt / gravel / water blobs and paths, drawn with the 15-tile
 *                   edge schema. Those tiles have transparent, deliberately ragged
 *                   border pixels, so the grass beneath shows through and the
 *                   transition reads as organic instead of as a stair-step.
 *
 * This replaces V1's single `ground` layer plus `applyGroundTransitions`, which
 * needed one hand-painted OPAQUE sheet per material *pair* (grass+dirt,
 * dirt+gravel, …) — O(n²) art, with a blocky fallback for every pair nobody had
 * painted yet. Each V2 material is self-contained on its own transparent sheet, so
 * any material blends over any other with O(n) art.
 *
 * The generator enforces a >= 1 tile grass gap between dirt, gravel and water
 * (see `separateMaterials`). That means the only transition that ever occurs is
 * material-over-grass (or over sand), so the layer beneath any overlay edge tile is
 * always the grass fill or the sand underlay. Sand is the one material that has to
 * TOUCH the others, which is why it has a layer of its own rather than a slot in the
 * overlay. There is deliberately no general n-layer blending engine here.
 *
 * Usage: node generate-maps.mjs
 * Output: ../../src/assets/maps/NNN_overworld.json (15 files) plus their NNN-NNN_room.json interiors
 */

import { readdirSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { Footing, GENERATED_MAP_PATTERN, overworldMapId } from './lib/vocabulary.mjs';
import { CONFIG } from './lib/config.mjs';
import { rng, rngSeed } from './lib/rng.mjs';
import { planWorld } from './lib/biome.mjs';
import { generateInteriorRoom, joinSharedLevels } from './lib/interiors.mjs';
import { generateRoom } from './lib/room.mjs';
import { joinSharedNetwork } from './lib/networks.mjs';
import { dropUnpairedWaysBack } from './lib/stairs.mjs';

// Re-exported so `verify-maps.mjs` and `gen-minimap.mjs` keep importing them from here.
export { linkCrossesBarrier } from './lib/world-layout.mjs';
export { loadObjectCatalogue, OBJECT_CATALOGUE, PROP_CATALOGUE } from './lib/biome-objects.mjs';
export { biomeTerrain, isRiverWater, planWorld } from './lib/biome.mjs';
export { BUILDING, PAVED_MATERIALS } from './lib/tiles.mjs';
export { ContainerType, ObjectRole, WorldEffect } from './lib/vocabulary.mjs';
export { chunkInterior } from './lib/perimeter.mjs';
export { riverCourse } from './lib/river.mjs';
export { areaProfile } from './lib/area-profile.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// Execute
//
// Only when run as a script: `verify-maps.mjs` imports `CONFIG` and `linkCrossesBarrier` from this
// module to check the output against the same world layout, and must not regenerate the maps.
// ─────────────────────────────────────────────────────────────────────────────

export { CONFIG, Footing };

/**
 * An interior's music (`CONFIG.music`): its network's, template's or house kind's own, else the room it
 * hangs off (`interiorMusicById`), else its chunk's, read off the chunk number at the front of its id.
 */
function interiorMusic(spec, interiorMusicById) {
  const { byNetwork, byTemplate, byKind, interior, overworld } = CONFIG.music;
  const chunk = parseInt(spec.id, 10) - 1;
  return byNetwork[spec.network] ?? byTemplate[spec.template] ?? byKind[spec.house?.kind]
    ?? interiorMusicById.get(spec.parentId) ?? interior[chunk] ?? overworld[chunk];
}

function main() {
  console.log(`Using seed: ${rngSeed}`);
  console.log(`Generating ${CONFIG.rooms.length} maps...`);
  console.log(`Output directory: ${CONFIG.outputDir}`);

  const { placedRooms, connections, biome } = planWorld();

  console.log(`\nRoom positions (scattered):`);
  placedRooms.forEach((r, i) => {
    console.log(`  [${i}] ${r.name} (${CONFIG.world.regions[r.region].name}): ${r.width}x${r.height} at global (${r.globalX}, ${r.globalY})`);
  });
  console.log(`\nConnections: ${connections.map(([a, b]) => `${a}<>${b}`).join(', ')}`);
  console.log(`Biome: ${biome.lakes.length} lakes, ${biome.rivers.length} rivers, ${biome.forests.length} forests`);

  // Every file is built in memory first and written only once generation has finished, so a run
  // that throws partway — an unplaceable chunk, an unreachable region — leaves the previous maps in
  // place rather than an empty folder the game can't load.
  const outputs = [];
  const generatedMaps = [];

  // Shared across every chunk, so `maxTotal` is a world-wide ceiling rather than a per-chunk one.
  const interiorBudget = { remaining: CONFIG.interiors.maxTotal, sealed: 0 };
  const interiorQueue = [];

  for (let i = 0; i < placedRooms.length; i++) {
    const roomConfig = placedRooms[i];
    const { interiorSpecs, ...mapData } = generateRoom(roomConfig, placedRooms, i, connections, interiorBudget, biome);
    generatedMaps.push(mapData);
    interiorQueue.push(...interiorSpecs);
    outputs.push(mapData);
  }
  // One level under several chunks (a sewer under every manhole): its hatches all lead into the first.
  joinSharedLevels(generatedMaps, interiorQueue);

  // Interiors, breadth-first. A room can queue a deeper room, so this drains rather than iterates
  // a fixed list; `interiorBudget` is what terminates it.
  console.log(`\nGenerating interior rooms (budget ${CONFIG.interiors.maxTotal})...`);
  const generatedRooms = [];
  // Shared networks built so far by `shared` key: a deeper level linking into one joins it instead (`joinSharedNetwork`).
  const sharedNetworks = new Map();
  // Each interior's music by map id, for the rooms nested behind it (`interiorMusic`).
  const interiorMusicById = new Map();
  // A `place`d chunk's rooms (appended to a finished layout, `scatterRoomPositions`) put the shared `rng()` stream back
  // where they found it, so every other chunk's rooms roll as they did before it was added.
  const appended = placedRooms.flatMap((r, i) => (r.place ? [`${overworldMapId(i).split('_')[0]}-`] : []));
  while (interiorQueue.length > 0) {
    const spec = interiorQueue.shift();
    const owner = spec.shared && sharedNetworks.get(spec.shared);
    if (owner && joinSharedNetwork(spec, owner, outputs)) continue;
    const isolated = appended.some((prefix) => spec.id.startsWith(prefix));
    const before = isolated ? rng.state() : null;
    const { map, childSpecs, joinSlots } = generateInteriorRoom(spec, interiorBudget);
    if (isolated) rng.restore(before);
    if (spec.shared && !owner) sharedNetworks.set(spec.shared, { map, joinSlots: joinSlots ?? [] });
    map.ambientMusic = interiorMusic(spec, interiorMusicById);
    interiorMusicById.set(spec.id, map.ambientMusic);
    generatedRooms.push(map);
    interiorQueue.push(...childSpecs);
    outputs.push(map);
  }

  // A spare join slot nobody claimed is one more way back to its parent: dropped where it is not the stairs' pair.
  dropUnpairedWaysBack(outputs);

  if (interiorBudget.sealed > 0) {
    console.log(`\n${interiorBudget.sealed} building door(s) sealed back into wall — capped by `
      + `CONFIG.interiors.maxPerMap (${CONFIG.interiors.maxPerMap}) or maxTotal `
      + `(${CONFIG.interiors.maxTotal}). Raise either for more interiors.`);
  }

  // Delete existing generated map files before writing. Rooms are matched too — their count and ids
  // depend on where buildings land, so a stale room from a previous seed would linger as an orphan
  // that no door points at.
  readdirSync(CONFIG.outputDir)
    .filter((f) => GENERATED_MAP_PATTERN.test(f))
    .forEach((f) => rmSync(join(CONFIG.outputDir, f)));
  for (const map of outputs) writeFileSync(join(CONFIG.outputDir, `${map.id}.json`), JSON.stringify(map));

  console.log(`\nDone! Wrote ${outputs.length} map files:`);
  generatedMaps.forEach(m => {
    console.log(`  ${m.id} — "${m.name}" at global (${m.globalPosistion.x}, ${m.globalPosistion.y}), size ${m.width}x${m.height}`);
  });
  generatedRooms.forEach(m => {
    console.log(`  ${m.id} — "${m.name}" (indoor), size ${m.width}x${m.height}`);
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
