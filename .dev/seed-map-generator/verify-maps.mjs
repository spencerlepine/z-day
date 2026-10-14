#!/usr/bin/env node
/**
 * Checks the V2 ground invariants on every generated map. Run after
 * generate-maps.mjs; exits non-zero if anything is violated.
 *
 *  1. `ground-base` is either a full grass tile (plain or a variant) or empty, and is never empty
 *     under a tile of any layer above it — no transparent gaps where it matters.
 *     (The base layer is a shell now, so the map corners are legitimately empty.)
 *  2. Every `ground-overlay` gid belongs to a known material sheet.
 *  3. No two DIFFERENT overlay materials are ever adjacent. This is the invariant
 *     that makes two ground layers sufficient (see MapSystem's layer docblock), so
 *     it is worth asserting rather than trusting.
 *  4. Nothing is stranded in water. Water is solid, so an interactable standing in it
 *     is unreachable and a spawn point in it wedges the player inside a collider.
 *  5. Water is built of rounded blocks and has no square corners: every water tile lies inside a
 *     full `WATER_MIN_WIDTH`² square of water with its four corner tiles cut off
 *     (`groundOverlay.waterMinWidth` / `roundedStamp` in the generator), so no lake grows a thin
 *     spike or channel; and no shore turns a right angle with straight arms of 2+ tiles, convex or
 *     concave.
 *  6. `ground-underlay` holds only sand and forest floor, the two never touch, and a shore never
 *     leaves a hairline of grass: no land underlay cell touches (8-way) a water cell without the
 *     same underlay material beneath it.
 *  7. The player cannot walk out of the map — past a WALL chunk's ring or a FOREST chunk's band of
 *     clusters alike, except through a forest opening's trigger — nor see past its ground from
 *     anywhere they can reach (`checkView`); and every door's `arrival` lands them inside. Checked in PIXEL space against the real sub-tile colliders, because the
 *     tile-level checks above cannot see this class of bug at all — see `checkContainment`.
 *
 *
 * Then, after the containment and door checks: no water crosses a chunk's border, and every
 * world river is drawn at its full width wherever it runs over a chunk's ground.
 *
 * Usage: node verify-maps.mjs
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import {
  areaProfile, BUILDING, chunkInterior, CONFIG, ContainerType, Footing, OBJECT_CATALOGUE, ObjectRole, isRiverWater, PAVED_MATERIALS, planWorld, PROP_CATALOGUE,
  riverCourse, WorldEffect,
} from './generate-maps.mjs';
import { sunkenKeyedCells, waterKey } from './lib/sunken-water.mjs';
import { GAME_ROOT, gamePlayerBox } from './lib/config.mjs';
import { STAIR_TYPES, stairsMismatch } from './lib/stairs.mjs';
import { PATH_SHEETS, pathPieceGid } from './lib/tiles.mjs';
import { SPRITES_DIR } from '../../content/servedPaths.ts';

const ASSETS_DIR = join(import.meta.dirname, '..', '..', 'src', 'assets');
const MAPS_DIR = join(ASSETS_DIR, 'maps');
const GROUND_DIR = join(GAME_ROOT, SPRITES_DIR, 'tiles', 'ground');
const OBJECTS_DIR = join(GAME_ROOT, SPRITES_DIR, 'tiles', 'objects');

const MATERIAL_FIRSTGID = {
  grass: 1001, dirt: 1021, gravel: 1041, water: 1061, sidewalk: 1121, 'dirt-road': 1141, 'dead-grass': 1161, bog: 1181,
  'swamp-water': 1201, 'concrete-floor': 1221, 'metal-grate': 1241, rock: 1261, snow: 1281, ash: 1301,
  'dirt-path': 2001, 'gravel-path': 2101, 'paved-road': 2201, 'rail-road': 2301, 'crop-rows': 2681, 'crop-rows-dead': 2861,
};
/** Sheets that draw water in another look (`WATER_SKINS` in lib/tiles.mjs): checked as water. */
const WATER_SKINS = new Set(['swamp-water']);
/** Gids reserved per ground sheet: 15 edge-sheet tiles, then the centre variants (row 3). */
const TILES_PER_SHEET = 20;
/** A path sheet (.claude/tools/art/world/terrain/paths) has as many as its tilesets.json `pieces`. */
const tilesOf = (material) => PATH_SHEETS[material]?.names.length ?? TILES_PER_SHEET;
/** Path-sheet centres dressed with a marking (`dressPathSheets`) — still the full tile underfoot. */
const MARKED_CENTRES = new Set(['LANE_DASH_NS', 'LANE_DASH_EW'].map((name) => pathPieceGid('paved-road', name)));
const GRASS_CENTER_GID = 1007;
/** Local index of the first centre variant, and how many there are — `CENTER_VARIANT_TILES` in the generator. */
const FIRST_VARIANT_TILE = 15;
const VARIANT_COUNT = 4;
const CENTER_TILE = GRASS_CENTER_GID - MATERIAL_FIRSTGID.grass;
/** Whether `gid` is the full centre tile of the sheet at `firstgid`, plain or any of its variants. */
const isFullTile = (gid, firstgid) => gid === firstgid + CENTER_TILE
  || (gid >= firstgid + FIRST_VARIANT_TILE && gid < firstgid + FIRST_VARIANT_TILE + VARIANT_COUNT)
  || (MARKED_CENTRES.has(gid) && firstgid === MATERIAL_FIRSTGID['paved-road']);
const SAND_FIRSTGID = 1081;
const FOREST_FLOOR_FIRSTGID = 1101;
const isSandGid = (gid) => gid >= SAND_FIRSTGID && gid < SAND_FIRSTGID + TILES_PER_SHEET;
const isForestFloorGid = (gid) => gid >= FOREST_FLOOR_FIRSTGID && gid < FOREST_FLOOR_FIRSTGID + TILES_PER_SHEET;
/** The underlay material of a gid: 'sand', 'forest-floor', or null. */
const underlayMaterialOf = (gid) => (isSandGid(gid) ? 'sand' : isForestFloorGid(gid) ? 'forest-floor' : null);
/** Must match `CONFIG.groundOverlay.waterMinWidth` in generate-maps.mjs. */
const WATER_MIN_WIDTH = 4;

/** Overworld chunks only — the `NNN_overworld.json` files, not their `NNN-NNN_room.json` interiors. */
const OVERWORLD_PATTERN = /^\d{3}_overworld\.json$/;

function materialOf(gid) {
  for (const [material, first] of Object.entries(MATERIAL_FIRSTGID)) {
    if (gid >= first && gid < first + tilesOf(material)) return WATER_SKINS.has(material) ? 'water' : material;
  }
  return null;
}

let problems = 0;

for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f))) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));

  const base = layers['ground-base'];
  const overlay = layers['ground-overlay'];
  if (!base || !overlay) {
    console.log(`${file}: missing a ground layer`);
    problems++;
    continue;
  }

  const wrongTile = base.filter((gid) => gid !== 0 && !isFullTile(gid, MATERIAL_FIRSTGID.grass)).length;
  if (wrongTile > 0) {
    console.log(`${file}: ${wrongTile} ground-base cells are neither full grass nor empty`);
    problems++;
  }

  // A tile on any layer above the base must have grass under it, or it floats over
  // the transparent background.
  let floating = 0;
  for (const layer of map.layers) {
    if (layer.name === 'ground-base') continue;
    for (let i = 0; i < base.length; i++) {
      if (layer.data[i] && !base[i]) floating++;
    }
  }
  if (floating > 0) {
    console.log(`${file}: ${floating} tiles sit above an empty ground-base cell`);
    problems++;
  }

  let adjacencies = 0;
  let unknown = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const gid = overlay[y * map.width + x];
      if (!gid) continue;
      const material = materialOf(gid);
      if (!material) { unknown++; continue; }

      // East and south only — every pair is then visited exactly once.
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= map.width || ny >= map.height) continue;
        const other = materialOf(overlay[ny * map.width + nx]);
        if (other && other !== material) adjacencies++;
      }
    }
  }

  if (adjacencies > 0) {
    console.log(`${file}: ${adjacencies} material-vs-material adjacencies`);
    problems++;
  }
  if (unknown > 0) {
    console.log(`${file}: ${unknown} overlay tiles with an unrecognized gid`);
    problems++;
  }

  const inWater = (x, y) => materialOf(overlay[y * map.width + x]) === 'water';

  const underlay = layers['ground-underlay'];
  if (!underlay) {
    console.log(`${file}: missing the ground-underlay layer`);
    problems++;
  } else {
    const unknownUnderlay = underlay.filter((gid) => gid !== 0 && underlayMaterialOf(gid) === null).length;
    if (unknownUnderlay > 0) {
      console.log(`${file}: ${unknownUnderlay} ground-underlay cells are neither sand nor forest floor`);
      problems++;
    }
    const inMap = (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height;
    const underAt = (x, y) => (inMap(x, y) ? underlayMaterialOf(underlay[y * map.width + x]) : null);
    const wetAt = (x, y) => inMap(x, y) && inWater(x, y);
    let seams = 0;
    let touching = 0;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const m = underAt(x, y);
        if (m === null) continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const other = underAt(x + dx, y + dy);
            if (other !== null && other !== m) touching++;
            if (!wetAt(x, y) && wetAt(x + dx, y + dy) && other !== m) seams++;
          }
        }
      }
    }
    if (seams > 0) {
      console.log(`${file}: ${seams} underlay cells meet water with grass beneath it — a grass seam`);
      problems++;
    }
    if (touching > 0) {
      console.log(`${file}: ${touching} sand / forest-floor adjacencies on ground-underlay`);
      problems++;
    }
  }

  if (inWater(map.spawnX, map.spawnY)) {
    console.log(`${file}: spawn point (${map.spawnX}, ${map.spawnY}) is in water`);
    problems++;
  }

  const drowned = (map.interactables ?? []).filter((it) => inWater(it.x, it.y));
  if (drowned.length > 0) {
    console.log(`${file}: ${drowned.length} interactables in water, e.g. ${drowned[0].id} (${drowned[0].type})`);
    problems++;
  }

  // Off-map counts as water, as it does in the generator, and so does a cell with no ground-base:
  // a world river grazing the margin lands only a sliver on the ground, the edge of a full river.
  const waterOrEdge = (x, y) => x < 0 || y < 0 || x >= map.width || y >= map.height
    || !base[y * map.width + x] || inWater(x, y);
  const last = WATER_MIN_WIDTH - 1;
  const stamp = [];
  for (let dy = 0; dy < WATER_MIN_WIDTH; dy++) {
    for (let dx = 0; dx < WATER_MIN_WIDTH; dx++) {
      if (!((dx === 0 || dx === last) && (dy === 0 || dy === last))) stamp.push([dx, dy]);
    }
  }
  const coveredByStamp = (x, y) => stamp.some(([cx, cy]) => {
    const ox = x - cx;
    const oy = y - cy;
    return stamp.every(([dx, dy]) => waterOrEdge(ox + dx, oy + dy));
  });
  let thinWater = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (inWater(x, y) && !coveredByStamp(x, y)) thinWater++;
    }
  }
  if (thinWater > 0) {
    console.log(`${file}: ${thinWater} water tiles not inside a full rounded ${WATER_MIN_WIDTH}x${WATER_MIN_WIDTH} block of water`);
    problems++;
  }

  // A square shore corner: a 2x2 block of one side (water, or dry ground) whose two outer sides are
  // straight runs of the other, three tiles each. `real` is water actually drawn on the ground.
  const real = (x, y) => x >= 0 && y >= 0 && x < map.width && y < map.height && base[y * map.width + x] && inWater(x, y);
  const dry = (x, y) => !waterOrEdge(x, y);
  let squareCorners = 0;
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
        const block = (is) => is(x, y) && is(x + sx, y) && is(x, y + sy) && is(x + sx, y + sy);
        const arms = (is) => is(x - sx, y) && is(x - sx, y + sy) && is(x, y - sy) && is(x + sx, y - sy) && is(x - sx, y - sy);
        if ((block(real) && arms(dry)) || (block(dry) && arms(real))) squareCorners++;
      }
    }
  }
  if (squareCorners > 0) {
    console.log(`${file}: ${squareCorners} square water corners (a right angle with straight 2+ tile arms)`);
    problems++;
  }
}

if (problems > 0) {
  console.log(`\n${problems} problem(s) found.`);
  process.exit(1);
}
console.log('All maps pass the V2 ground invariants.');

/**
 * Reachability — every interactable must be walkable-to from the spawn point.
 *
 * Making water solid introduced a new way for a map to break: a large enough blob,
 * or one lapping against the perimeter, can cut a room into pieces and strand loot
 * or a door behind it. Blocked = water, any non-zero `structures` tile, or an `objects` tile whose
 * collider covers its own cell — a biome object's footprint. A tree's crown cells carry the trunk's
 * box in their own coordinates, which lies in the cell below, so the player walks under a crown.
 * Deliberately conservative: walk-behind wall runs have only a 6px base collider but
 * are counted as fully blocking, so this over-reports rather than under-reports.
 */
/** Biome object and prop gids whose collider is NOT in their own cell (crowns); any other object gid blocks. */
const CROWN_GIDS = new Set([...OBJECT_CATALOGUE, ...PROP_CATALOGUE].flatMap((o) => o.cells.filter((c) => !c.blocks).map((c) => c.gid)));
const objectBlocksCell = (gid) => gid !== 0 && !CROWN_GIDS.has(gid);

function checkReachability(file, map) {
  const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));
  const overlay = layers['ground-overlay'];
  const structures = layers['structures'];
  const objects = layers['objects'];
  const { width, height } = map;

  const blocked = (i) => structures[i] !== 0 || objectBlocksCell(objects[i]) || materialOf(overlay[i]) === 'water';

  const seen = new Uint8Array(width * height);
  const start = map.spawnY * width + map.spawnX;
  if (blocked(start)) return 0;

  const queue = [start];
  seen[start] = 1;
  for (let qi = 0; qi < queue.length; qi++) {
    const i = queue[qi];
    const x = i % width;
    const y = (i - x) / width;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const ni = ny * width + nx;
      if (seen[ni] || blocked(ni)) continue;
      seen[ni] = 1;
      queue.push(ni);
    }
  }

  // Doors sit IN the perimeter wall, so they are expected to be unreachable by this
  // conservative walk; only their approach tile matters, and that is covered by the
  // rest of the region being reachable.
  const stranded = (map.interactables ?? []).filter(
    (it) => !it.destination && !seen[it.y * width + it.x]
  );
  if (stranded.length > 0) {
    console.log(`${file}: ${stranded.length} unreachable interactables, e.g. ${stranded[0].id} (${stranded[0].type}) at ${stranded[0].x},${stranded[0].y}`);
  }
  return stranded.length;
}

let unreachable = 0;
for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f))) {
  unreachable += checkReachability(file, JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8')));
}
if (unreachable > 0) {
  console.log(`\n${unreachable} unreachable interactable(s).`);
  process.exit(1);
}
console.log('All interactables are reachable from their spawn point.');

// ─────────────────────────────────────────────────────────────────────────────
// Containment — can the player walk out of the map?
//
// Every check above works on whole tiles, so none of them can see this. Collision is
// SUB-TILE: a fence rail blocks 8px of its cell, a wall's side run 5px, a walk-behind
// top run only the 6px at its base. The player hitbox is 14px wide, so a one-course
// perimeter can be watertight tile-by-tile and still have a 10px slot at a corner where
// two pieces block different strips — and the tile-level reachability fill, which treats
// every structure cell as fully solid, reports it as sealed.
//
// So this runs the real thing: the actual collider boxes from tilesets.json and the object
// sheets, the actual interactable boxes, and a flood fill over PLAYER-SIZED positions.
// Escape means reaching the outermost 2 tiles of the map, or a tile with no `ground-base` (the void
// past the grass shell) — both well outside any room.
//
// The same check proves a FOREST border shut (`placeForestBorder` in the generator): its clusters'
// colliders are only their 2×2 foot, their crown rows are walkable, and two neighbours' boxes leave
// a 10-11 px slot, so whether the band holds is a pixel question too. A wall chunk's connection doors
// count as solid here (a door is a whole-tile interactable); a forest chunk's OPENINGS are the one way
// out — the fill stops at a box touching an `area_exit` (the player would be handed on there) and
// every one must be touched, so escaping anywhere else, or going round a trigger, still fails. Every
// door's `arrival` must be in the region the fill reached, clear for the player, and off every trigger.
// ─────────────────────────────────────────────────────────────────────────────

// The game's own collider (`PLAYER_STATS` in PlayerConfig.ts, 14×10), never a restated one: the band was
// once sealed and checked against 12×14 while the player was 14×10 — 4 px shorter, so it slipped
// sideways under every crown gap that 12×14 box couldn't, and walked out of 9 maps that all passed here.
const { w: PLAYER_W, h: PLAYER_H } = gamePlayerBox();
if (CONFIG.border.forest.player.w !== PLAYER_W || CONFIG.border.forest.player.h !== PLAYER_H) {
  throw new Error(`border.forest.player is ${CONFIG.border.forest.player.w}x${CONFIG.border.forest.player.h}, the game's player ${PLAYER_W}x${PLAYER_H}`);
}

/**
 * Transitions that are walked INTO rather than opened, and so draw no door: `doorway` (a threshold
 * tile), `area_exit` (a forest opening's invisible trigger, sized by its own `width`/`height`) and the
 * MULTI-LEVEL floor links (`CONFIG.interiors.levels`: a hole, a stair well, a ladder hole).
 * Neither blocks, neither faces anywhere. `alwaysOpen` in InteractableRegistry.ts, restated here.
 */
const THRESHOLD_TYPES = new Set(['doorway', 'area_exit', 'floor_hole', 'stairs_down', 'ladder_hole', 'ladder_hole_dirt', 'ladder_hole_grate', 'mine_ore_pass', 'mine_rope_descent',
  ...STAIR_TYPES.down, ...STAIR_TYPES.up]);
/** The tile rectangle an interactable covers: `width`×`height` from (x, y), one tile when unsized. */
const rectOf = (it) => ({ x: it.x, y: it.y, w: it.width ?? 1, h: it.height ?? 1 });
/** Positions are sampled every 2px. Finer only slows it down; the gaps that matter are >= 8px. */
const PROBE_STEP = 2;
const ESCAPE_MARGIN_TILES = 2;

/**
 * Frame name -> the boxes it blocks, READ from the atlas JSONs rather than restated here.
 * `solid` on a frame is the single authority at runtime too (SpriteAtlas.getFrameCollider),
 * so this cannot drift from what the game does — which the previous hand-copied table had
 * already managed to do.
 *
 * A frame with no `solid` is absent, and absent means it blocks its whole cell.
 */
const FRAME_COLLIDERS = new Map();
const ALL_FRAMES = new Set();
for (const entry of readdirSync(OBJECTS_DIR, { recursive: true })) {
  if (!entry.endsWith('.json')) continue;
  const sheet = JSON.parse(readFileSync(join(OBJECTS_DIR, entry), 'utf-8'));
  for (const [name, frame] of Object.entries(sheet.frames ?? {})) {
    ALL_FRAMES.add(name);
    if (frame.solid) FRAME_COLLIDERS.set(name, [frame.solid].flat());
  }
}

/**
 * Interactable type -> the atlas frame it draws when INTACT, which is the frame whose
 * `solid` applies. Only the types with a partial collider need an entry; anything absent
 * blocks its whole tile, which is the right answer for a door.
 *
 * This mapping is `sprites[INTACT]` in InteractableRegistry.ts. It is restated because that
 * is TypeScript and this is a plain script — but it is only NAMES, and the geometry that
 * actually gets tuned is read from the JSON above. An instance's own `sprites.intact` wins.
 */
const INTERACTABLE_FRAMES = {
  metal_box: 'metal-box-closed-south',
  wooden_crate: 'wooden-crate-closed-south',
  metal_crate: 'metal-crate-closed-south',
  wooden_barrel: 'wooden-barrel-closed-south',
  metal_barrel: 'metal-barrel-closed-south',
  ammo_crate_stack: 'ammo-crate-stack-variation-1-closed-south',
  supply_crate_stack: 'supply-crate-stack-variation-1-closed-south',
  toolbox: 'toolbox-closed-south',
  first_aid_kit: 'first-aid-kit-closed-south',
  bunker_hatch: 'bunker-hatch-closed',
  bunker_ladder: 'bunker-ladder-up',
  cellar_hatch: 'cellar-hatch-closed',
  manhole: 'manhole-closed',
  mine_adit: 'mine-adit-boarded',
  cellar_ladder: 'cellar-ladder-up',
  trapdoor: 'trapdoor-closed',
  floor_hole: 'floor-hole',
  stairs_down: 'stairs-down',
  stairs_up: 'stairs-up',
  // The floor stairs (InteractableRegistry `stairDefs`): the north flight of 2 down is `stairs-down`, the rest are their own `vertical-links` frames.
  ...Object.fromEntries([...STAIR_TYPES.down, ...STAIR_TYPES.up].map((t) => [t,
    t === 'stairs_down_n2' ? 'stairs-down' : `stairs-${t.slice('stairs_'.length).replace('_', '-')}`])),
  ladder_up: 'ladder-up',
  ladder_hole: 'ladder-hole',
  ladder_hole_dirt: 'ladder-hole-dirt',
  ladder_hole_grate: 'ladder-hole-grate',
  vent_shaft: 'vent-shaft-closed',
  wall_vent: 'wall-vent-closed',
  mine_ladder_up: 'mine-ladder-up',
  mine_ladder_hole: 'mine-ladder-hole-grated',
  mine_winze_hatch: 'mine-winze-hatch-closed',
  mine_ore_pass: 'mine-ore-pass',
  mine_cage_gate: 'mine-cage-gate-closed',
  mine_rope_descent: 'mine-rope-descent',
  mine_portal_timber: 'mine-portal-timber-boarded',
  mine_portal_concrete: 'mine-portal-concrete-closed',
  mine_portal_caved: 'mine-portal-caved',
  cave_mouth_rock: 'cave-rock-rock-ring-south',
  cave_mouth_sand: 'cave-sand-rock-ring-south',
  side_door: 'side-door-log-cabin-bevel-west',
  mine_shaft_collar: 'mine-shaft-collar-capped',
  mine_cliff_ladder: 'mine-cliff-ladder',
  mine_ground_hatch: 'mine-ground-hatch-closed',
  cardboard_box_pile: 'cardboard-box-pile-closed-south',
  wooden_chest: 'wooden-chest-closed-south',
  wooden_tall_cabinet: 'wooden-tall-cabinet-closed-south',
  metal_tall_cabinet: 'metal-tall-cabinet-closed-south',
  wooden_sign: 'sign-wooden',
  generator: 'generator-broken',
  ...Object.fromEntries(
    ['tl', 't', 'tr', 'l', 'c', 'r', 'bl', 'b', 'br'].map((v) => [
      `metal_fence_${v}`,
      `chain-link-fence-${v}`,
    ])
  ),
};

/**
 * GID -> collider rule, gathered the way TilesetSystem does it: the hand-authored
 * registry, plus every object sheet beside it (a tile's `solid`, as is — there is no
 * walk-behind row; depth comes from the box, see `getDepthBaseline`).
 *
 * A rule ends up either `true` (whole cell) or a LIST of boxes, so the consumers below
 * never have to care that a tile may declare one box or several — the wall autotile's
 * L-shaped step pieces need two. See `ColliderRule` in TilesetSystem.
 */
function loadColliderRules() {
  const rules = new Map();

  for (const ts of JSON.parse(readFileSync(join(GROUND_DIR, 'tilesets.json'), 'utf-8')).tilesets) {
    for (const [gid, rule] of Object.entries(ts.colliders ?? {})) {
      rules.set(Number(gid), rule === true ? true : [rule].flat());
    }
  }

  for (const entry of readdirSync(OBJECTS_DIR, { recursive: true })) {
    if (!entry.endsWith('.json')) continue;
    const sheet = JSON.parse(readFileSync(join(OBJECTS_DIR, entry), 'utf-8'));
    // Filtered by shape: `tiles/objects/` also holds sprite atlases, which have no `objects`.
    if (!sheet.objects || !sheet.firstgid) continue;

    // Exactly `objectSheetToTileset`: a tile's `solid` is its collider, with no walk-behind row.
    for (const object of Object.values(sheet.objects)) {
      for (const tile of Object.values(object.tiles)) {
        if (tile.solid === true) rules.set(tile.gid, true);
        else if (tile.solid) rules.set(tile.gid, [tile.solid].flat());
      }
    }
  }

  return rules;
}

/**
 * Gids of liquid ground (`liquid` sheets in tilesets.json) and of walkable decks (an object sheet
 * tile's `deck`): a cell holding a deck tile drops its liquid colliders, as `MapSystem.getSolidGrid` does.
 */
const LIQUID_GIDS = new Set(JSON.parse(readFileSync(join(GROUND_DIR, 'tilesets.json'), 'utf-8')).tilesets
  .filter((ts) => ts.liquid).flatMap((ts) => Object.keys(ts.colliders ?? {}).map(Number)));
const DECK_GIDS = new Set(readdirSync(OBJECTS_DIR, { recursive: true }).filter((e) => e.endsWith('.json'))
  .map((e) => JSON.parse(readFileSync(join(OBJECTS_DIR, e), 'utf-8')))
  .flatMap((sheet) => (sheet.objects && sheet.firstgid ? Object.values(sheet.objects).flatMap((o) => Object.values(o.tiles)) : []))
  .filter((tile) => tile.deck).map((tile) => tile.gid));

function checkContainment(file, map, rules) {
  const { width: W, height: H, tileSize: TS } = map;
  const pxW = W * TS;
  const pxH = H * TS;

  const blocked = new Uint8Array(pxW * pxH);
  const mark = (x, y, w, h) => {
    for (let py = Math.max(0, y); py < Math.min(pxH, y + h); py++) {
      blocked.fill(1, py * pxW + Math.max(0, x), py * pxW + Math.min(pxW, x + w));
    }
  };

  const onDeck = (i) => map.layers.some((l) => DECK_GIDS.has(l.data[i]));
  for (const layer of map.layers) {
    for (let i = 0; i < layer.data.length; i++) {
      const rule = rules.get(layer.data[i]);
      if (!rule || (LIQUID_GIDS.has(layer.data[i]) && onDeck(i))) continue;
      const tx = (i % W) * TS;
      const ty = Math.floor(i / W) * TS;
      if (rule === true) mark(tx, ty, TS, TS);
      else for (const box of rule) mark(tx + box.x, ty + box.y, box.width, box.height);
    }
  }

  // Interactables block too, and the connection doors are interactables — without them the
  // fill walks straight out through every doorway and every map looks broken. A threshold blocks
  // nothing; an area exit is where the fill stops instead (below).
  const exits = (map.interactables ?? []).filter((it) => it.type === 'area_exit').map((it) => {
    const r = rectOf(it);
    return { it, x0: r.x * TS, y0: r.y * TS, x1: (r.x + r.w) * TS, y1: (r.y + r.h) * TS, touched: false };
  });
  const exitAt = (x, y) => exits.find((e) => x < e.x1 && x + PLAYER_W > e.x0 && y < e.y1 && y + PLAYER_H > e.y0);
  for (const it of map.interactables ?? []) {
    if (THRESHOLD_TYPES.has(it.type)) continue;
    const tx = it.x * TS;
    const ty = it.y * TS;
    // A frame may declare several boxes — the L-shaped fence corners do.
    const shaped = FRAME_COLLIDERS.get(it.sprites?.intact ?? INTERACTABLE_FRAMES[it.type]);
    if (shaped) for (const box of shaped) mark(tx + box.x, ty + box.y, box.width, box.height);
    else mark(tx, ty, TS, TS);
  }

  // Summed-area table over blocked pixels, so testing a player-sized box is 4 lookups
  // instead of 168. Without it the fill is minutes rather than milliseconds.
  const sumW = pxW + 1;
  const sum = new Int32Array(sumW * (pxH + 1));
  for (let y = 0; y < pxH; y++) {
    let rowSum = 0;
    for (let x = 0; x < pxW; x++) {
      rowSum += blocked[y * pxW + x];
      sum[(y + 1) * sumW + (x + 1)] = sum[y * sumW + (x + 1)] + rowSum;
    }
  }
  const boxClear = (x, y) => {
    if (x < 0 || y < 0 || x + PLAYER_W > pxW || y + PLAYER_H > pxH) return false;
    const x2 = x + PLAYER_W;
    const y2 = y + PLAYER_H;
    return sum[y2 * sumW + x2] - sum[y * sumW + x2] - sum[y2 * sumW + x] + sum[y * sumW + x] === 0;
  };

  const startX = map.spawnX * TS + Math.floor((TS - PLAYER_W) / 2);
  const startY = map.spawnY * TS + Math.floor((TS - PLAYER_H) / 2);
  if (!boxClear(startX, startY)) {
    console.log(`${file}: spawn point (${map.spawnX}, ${map.spawnY}) is inside a collider`);
    return 1;
  }

  const cols = Math.ceil(pxW / PROBE_STEP);
  const seen = new Uint8Array(cols * Math.ceil(pxH / PROBE_STEP));
  const key = (x, y) => (y / PROBE_STEP) * cols + x / PROBE_STEP;
  const escapeX = ESCAPE_MARGIN_TILES * TS;
  const escapeY = ESCAPE_MARGIN_TILES * TS;
  const base = map.layers.find((l) => l.name === 'ground-base').data;
  const offGround = (x, y) => !base[Math.floor((y + PLAYER_H / 2) / TS) * W + Math.floor((x + PLAYER_W / 2) / TS)];

  const queue = [startX - (startX % PROBE_STEP), startY - (startY % PROBE_STEP)];
  seen[key(queue[0], queue[1])] = 1;

  for (let qi = 0; qi < queue.length; qi += 2) {
    const x = queue[qi];
    const y = queue[qi + 1];

    // Touching a trigger is leaving through it: the player is handed on before they can go further.
    const exit = exitAt(x, y);
    if (exit) { exit.touched = true; continue; }

    if (x < escapeX || y < escapeY || x + PLAYER_W > pxW - escapeX || y + PLAYER_H > pxH - escapeY || offGround(x, y)) {
      console.log(`${file}: the player can leave the map — reached tile (${Math.floor(x / TS)}, ${Math.floor(y / TS)})`);
      return 1;
    }

    for (const [dx, dy] of [[PROBE_STEP, 0], [-PROBE_STEP, 0], [0, PROBE_STEP], [0, -PROBE_STEP]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx + PLAYER_W > pxW || ny + PLAYER_H > pxH) continue;
      const k = key(nx, ny);
      if (seen[k] || !boxClear(nx, ny)) continue;
      seen[k] = 1;
      queue.push(nx, ny);
    }
  }

  for (const e of exits.filter((ex) => !ex.touched)) {
    console.log(`${file}: the opening toward ${e.it.destination} (${e.it.id}) can't be reached from the spawn`);
    return 1;
  }

  // Every tile the player's centre reached, for the view check below.
  const reached = new Set();
  for (let qi = 0; qi < queue.length; qi += 2) {
    reached.add(Math.floor((queue[qi + 1] + PLAYER_H / 2) / TS) * W + Math.floor((queue[qi] + PLAYER_W / 2) / TS));
  }
  reachedTiles.set(file, reached);

  // Arrivals — placed exactly as the game places them: the box's top-left on the tile's corner.
  for (const it of (map.interactables ?? []).filter((d) => d.arrival)) {
    const ax = it.arrival.x * TS;
    const ay = it.arrival.y * TS;
    const where = `${file}: the arrival from ${it.destination} at (${it.arrival.x}, ${it.arrival.y})`;
    if (!boxClear(ax, ay)) { console.log(`${where} is inside a collider`); return 1; }
    if (exitAt(ax, ay)) { console.log(`${where} overlaps a trigger — the player would bounce straight back`); return 1; }
    const r = rectOf(it);
    if (ax < (r.x + r.w) * TS && ax + PLAYER_W > r.x * TS && ay < (r.y + r.h) * TS && ay + PLAYER_H > r.y * TS) {
      console.log(`${where} overlaps its own door`); return 1;
    }
    if (!reached.has(Math.floor((ay + PLAYER_H / 2) / TS) * W + Math.floor((ax + PLAYER_W / 2) / TS))) {
      console.log(`${where} is outside the region the spawn reaches`); return 1;
    }
  }
  return 0;
}

/** `checkContainment`'s reachable tiles per overworld file, for `checkView`. */
const reachedTiles = new Map();

// ─────────────────────────────────────────────────────────────────────────────
// The view — can the player SEE past the map?
//
// The camera centres on the player and does not clamp to the map (Camera.follow), so whatever is
// round a reachable tile is on screen. `ViewportSystem` caps the view at 32×18 tiles on any canvas
// up to its MAX_SCALE (UI scale does not touch the world zoom), so half that, plus one tile for the
// player standing part-way into the next cell, the 4 px camera lag and the 3 px shake, is VIEW_HALF.
// Every tile in that window round every reachable tile must be on the map and have `ground-base`;
// an empty cell there is the void showing. Must match `border.forest.view` in the generator.
// ─────────────────────────────────────────────────────────────────────────────
const VIEW_HALF = { x: 17, y: 10 };

function checkView(file, map) {
  const { width: W, height: H } = map;
  const base = map.layers.find((l) => l.name === 'ground-base').data;
  // Summed count of void cells, so each window is 4 lookups.
  const sumW = W + 1;
  const sum = new Int32Array(sumW * (H + 1));
  for (let y = 0; y < H; y++) {
    let rowSum = 0;
    for (let x = 0; x < W; x++) {
      rowSum += base[y * W + x] ? 0 : 1;
      sum[(y + 1) * sumW + x + 1] = sum[y * sumW + x + 1] + rowSum;
    }
  }
  let bad = 0;
  let example = null;
  for (const i of reachedTiles.get(file) ?? []) {
    const x = i % W;
    const y = (i - x) / W;
    const x0 = x - VIEW_HALF.x;
    const y0 = y - VIEW_HALF.y;
    const x1 = x + VIEW_HALF.x + 1;
    const y1 = y + VIEW_HALF.y + 1;
    const offMap = x0 < 0 || y0 < 0 || x1 > W || y1 > H;
    const voids = offMap ? 1 : sum[y1 * sumW + x1] - sum[y0 * sumW + x1] - sum[y1 * sumW + x0] + sum[y0 * sumW + x0];
    if (voids > 0) { bad++; example ??= { x, y, offMap }; }
  }
  if (bad > 0) {
    console.log(`${file}: from ${bad} reachable tile(s) the view shows past the ground, e.g. (${example.x}, ${example.y})`
      + (example.offMap ? ' — off the map' : ' — an empty ground-base cell'));
  }
  return bad > 0 ? 1 : 0;
}

const colliderRules = loadColliderRules();
let escapes = 0;
for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f))) {
  escapes += checkContainment(file, JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8')), colliderRules);
}
if (escapes > 0) {
  console.log(`\n${escapes} map(s) the player can escape from.`);
  process.exit(1);
}
console.log('All maps contain the player.');

// ─────────────────────────────────────────────────────────────────────────────
// Ambient effects (`effects`, `CONFIG.worldEffects`) — walk-through and purely visual, but each must
// stand somewhere that makes sense: on the ground fill inside a reachable tile (`checkContainment`'s
// flood), off water, colliders, structures, `objects` gids, interactables and every door's approach;
// on one of its kind's `anchors` (steam on its grate); and spaced `minSpacing` from any other effect
// and its kind's `spacing` from its own. Interiors carry none.
// ─────────────────────────────────────────────────────────────────────────────
{
  const { kinds, minSpacing } = CONFIG.worldEffects;
  const { doorApproach, clearance } = CONFIG.containers;
  const knownTypes = new Set(Object.values(WorldEffect));
  const kindOf = (type) => kinds.find((k) => k.types.includes(type));
  const fullTileOf = (gid, material) => MATERIAL_FIRSTGID[material] !== undefined && isFullTile(gid, MATERIAL_FIRSTGID[material]);
  const anchorHolds = (anchor, overlayGid) => {
    if (anchor.material !== undefined) return fullTileOf(overlayGid, anchor.material);
    if (anchor.footing === Footing.FULL_DIRT) return fullTileOf(overlayGid, 'dirt');
    if (anchor.footing === Footing.PAVED) return PAVED_MATERIALS.some((m) => fullTileOf(overlayGid, m));
    return false;
  };
  let effectProblems = 0;
  const effectCounts = [];
  const seenIds = new Set();
  for (const file of readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('world-minimap'))) {
    const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
    const effects = map.effects ?? [];
    const fail = (msg) => { console.log(`${file}: ${msg}`); effectProblems++; };
    if (!effects.length) continue;
    if (!OVERWORLD_PATTERN.test(file)) { fail(`${effects.length} effect(s) in an interior`); continue; }
    const { width: W, height: H } = map;
    const layer = (name) => map.layers.find((l) => l.name === name).data;
    const base = layer('ground-base');
    const overlay = layer('ground-overlay');
    const objects = layer('objects');
    const structures = layer('structures');
    const reached = reachedTiles.get(file) ?? new Set();
    const keepOut = new Uint8Array(W * H);
    const markRect = (x0, y0, x1, y1) => {
      for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) keepOut[y * W + x] = 1;
    };
    for (const it of map.interactables ?? []) {
      const r = rectOf(it);
      markRect(r.x, r.y, r.x + r.w - 1, r.y + r.h - 1);
      if (!it.destination) continue;
      if (it.width || it.height || it.type === CONFIG.interiors.doorwayType) markRect(r.x - clearance, r.y - clearance, r.x + r.w - 1 + clearance, r.y + r.h - 1 + clearance);
      else markRect(it.x - doorApproach.halfWidth, it.y - 1, it.x + doorApproach.halfWidth, it.y + doorApproach.depth);
      if (it.arrival) markRect(it.arrival.x - clearance, it.arrival.y - clearance, it.arrival.x + clearance, it.arrival.y + clearance);
    }
    const byType = {};
    for (const fx of effects) {
      const at = `effect ${fx.id} (${fx.type}) at (${fx.x}, ${fx.y})`;
      if (seenIds.has(fx.id)) fail(`effect id ${fx.id} is used twice`);
      seenIds.add(fx.id);
      const kind = kindOf(fx.type);
      if (!knownTypes.has(fx.type) || !kind) { fail(`${at} has an unknown type`); continue; }
      if (!Number.isInteger(fx.x) || !Number.isInteger(fx.y) || fx.x < 0 || fx.y < 0 || fx.x >= W || fx.y >= H) { fail(`${at} is off the map`); continue; }
      byType[fx.type] = (byType[fx.type] ?? 0) + 1;
      const i = fx.y * W + fx.x;
      if (!base[i]) fail(`${at} is off the ground fill`);
      if (materialOf(overlay[i]) === 'water') fail(`${at} is in water`);
      if (structures[i] || objects[i]) fail(`${at} is on a structure or an object`);
      if (map.layers.some((l) => colliderRules.has(l.data[i]))) fail(`${at} is on a collider`);
      if (keepOut[i]) fail(`${at} is on an interactable or a door's approach`);
      if (!reached.has(i)) fail(`${at} can't be reached from the spawn`);
      if (!kind.anchors.some((a) => anchorHolds(a, overlay[i]))) fail(`${at} is not on any of its anchors`);
    }
    for (let a = 0; a < effects.length; a++) {
      for (let b = a + 1; b < effects.length; b++) {
        const [p, q] = [effects[a], effects[b]];
        const d = Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y));
        const sameKind = kindOf(p.type) === kindOf(q.type);
        if (d < minSpacing || (sameKind && d < kindOf(p.type).spacing)) fail(`effects ${p.id} and ${q.id} are only ${d} tile(s) apart`);
      }
    }
    effectCounts.push(`${file.replace(/\.json$/, '')}: ${Object.entries(byType).map(([t, n]) => `${n} ${t}`).join(', ')}`);
  }
  if (effectProblems > 0) {
    console.log(`\n${effectProblems} bad effect placement(s).`);
    process.exit(1);
  }
  console.log(`All effects stand on reachable, open anchor ground and keep their spacing:\n  ${effectCounts.join('\n  ') || 'none'}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// The playable mask — where the game lets enemies and dogs spawn, wander and flee.
//
// `MapSystem.getPlayableMask` floods TILES from the spawn, 4-connected, over every tile no layer
// gives a collider, with every transition (door, threshold, `area_exit` rectangle) a wall (`playableMask` in
// src/entities/world/MapTransition.ts). Recomputed here the same way: it must stay off the outer 2
// tiles and the void — a tile flood that leaks would put a wave out in the woods past a trigger — and
// every arrival must be in it.
// ─────────────────────────────────────────────────────────────────────────────
let maskLeaks = 0;
for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f))) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  const { width: W, height: H } = map;
  const base = map.layers.find((l) => l.name === 'ground-base').data;
  const solid = (i) => map.layers.some((l) => colliderRules.has(l.data[i]));
  const wall = new Uint8Array(W * H);
  for (const it of (map.interactables ?? []).filter((d) => d.destination)) {
    const r = rectOf(it);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) wall[y * W + x] = 1;
  }
  const mask = new Uint8Array(W * H);
  const queue = [map.spawnY * W + map.spawnX];
  mask[queue[0]] = 1;
  let leak = null;
  for (let q = 0; q < queue.length && !leak; q++) {
    const i = queue[q];
    const x = i % W;
    const y = (i - x) / W;
    if (x < ESCAPE_MARGIN_TILES || y < ESCAPE_MARGIN_TILES || x >= W - ESCAPE_MARGIN_TILES || y >= H - ESCAPE_MARGIN_TILES || !base[i]) leak = { x, y };
    for (const n of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) {
      if (n < 0 || n >= W * H || mask[n] || wall[n] || solid(n)) continue;
      mask[n] = 1;
      queue.push(n);
    }
  }
  if (leak) {
    console.log(`${file}: the playable mask leaks out of the map at tile (${leak.x}, ${leak.y}) — enemies could spawn outside`);
    maskLeaks++;
    continue;
  }
  for (const it of (map.interactables ?? []).filter((d) => d.arrival)) {
    if (!mask[it.arrival.y * W + it.arrival.x]) {
      console.log(`${file}: the arrival from ${it.destination} (${it.arrival.x}, ${it.arrival.y}) is outside the playable mask`);
      maskLeaks++;
    }
  }
}
if (maskLeaks > 0) {
  console.log(`\n${maskLeaks} playable-mask problem(s).`);
  process.exit(1);
}
console.log('Every playable mask stays inside its map, behind its triggers, and holds every arrival.');

// ─────────────────────────────────────────────────────────────────────────────
// Opening width — does a trail read as a 3-5 tile gap through the trees?
//
// For every `area_exit`, across the trail at each step from the one inside its trigger to 4 past it
// (the band; the step before it is the mouth row, where the playable area's own ground still runs
// alongside wherever the ring bulges out beside the corridor):
// the run of cells with nothing on `objects` (crowns cover a cell), outward both ways from the trail's
// middle lane (its `arrival` lane), is the open width the player sees. Measured, not eyeballed; at most
// `MAX_OPEN_WIDTH`, however many lattice clusters the cut took out.
// ─────────────────────────────────────────────────────────────────────────────
const MAX_OPEN_WIDTH = 5;
let tooWide = 0;
const widths = [];
for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f))) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  const { width: W, height: H } = map;
  const objects = map.layers.find((l) => l.name === 'objects').data;
  const open = (x, y) => x >= 0 && y >= 0 && x < W && y < H && objects[y * W + x] === 0;
  // A ledge link's trigger stands on a plateau's top, not in a corridor through the trees.
  for (const exit of (map.interactables ?? []).filter((it) => it.type === 'area_exit' && it.link !== 'ledge')) {
    const r = rectOf(exit);
    const eastWest = r.h > r.w;
    // Outward is from the arrival toward the trigger.
    const lane = eastWest ? exit.arrival.y : exit.arrival.x;
    const startU = eastWest ? (exit.arrival.x < r.x ? r.x : r.x + r.w - 1) : (exit.arrival.y < r.y ? r.y : r.y + r.h - 1);
    const step = eastWest ? Math.sign(r.x - exit.arrival.x) : Math.sign(r.y - exit.arrival.y);
    let worst = 0;
    for (let k = -1; k <= 4; k++) {
      const u = startU + k * step;
      const cell = (d) => (eastWest ? [u, lane + d] : [lane + d, u]);
      let run = 0;
      for (const dir of [-1, 1]) for (let d = dir === -1 ? 0 : 1; Math.abs(d) <= 10 && open(...cell(d)); d += dir) run++;
      worst = Math.max(worst, run);
    }
    widths.push(`${map.id}→${exit.destination.slice(0, 3)} ${worst}`);
    if (worst > MAX_OPEN_WIDTH) {
      console.log(`${file}: the opening toward ${exit.destination} is ${worst} tiles open across its trail — more than ${MAX_OPEN_WIDTH}`);
      tooWide++;
    }
  }
}
if (tooWide > 0) {
  console.log(`\n${tooWide} opening(s) too wide.`);
  process.exit(1);
}
console.log(`Every opening reads at most ${MAX_OPEN_WIDTH} tiles wide across its trail (widest open run per opening: ${widths.join(', ')}).`);

let seeOut = 0;
for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f))) {
  seeOut += checkView(file, JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8')));
}
if (seeOut > 0) {
  console.log(`\n${seeOut} map(s) where the player can see past the ground.`);
  process.exit(1);
}
console.log(`No reachable tile sees past the ground (a ${2 * VIEW_HALF.x + 1}x${2 * VIEW_HALF.y + 1}-tile view round each).`);

// ─────────────────────────────────────────────────────────────────────────────
// The canopy — can the player walk in under the trees?
//
// A tree blocks only its foot; its crown is walked under. A forest's lattice rows leave a corridor under
// their crowns, a 10 px-tall box slips along it, and the tile checks above close every object cell, so none
// of them sees a player wandering through a "solid" border or grove out of sight. From every tile the
// containment flood reaches, at least one cell within `border.forest.cap.canopy` tiles must hold no object.
// ─────────────────────────────────────────────────────────────────────────────
{
  const K = CONFIG.border.forest.cap.canopy;
  let buriedMaps = 0;
  for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f))) {
    const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
    const { width: W, height: H } = map;
    const objects = map.layers.find((l) => l.name === 'objects').data;
    const buried = [...(reachedTiles.get(file) ?? [])].filter((i) => {
      const x = i % W;
      const y = (i - x) / W;
      for (let dy = -K; dy <= K; dy++) {
        for (let dx = -K; dx <= K; dx++) {
          if (x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= H || !objects[(y + dy) * W + x + dx]) return false;
        }
      }
      return true;
    });
    if (buried.length > 0) {
      buriedMaps++;
      console.log(`${file}: the player walks ${K}+ tiles in under the trees at ${buried.length} tile(s), e.g. (${buried[0] % W}, ${Math.floor(buried[0] / W)})`);
    }
  }
  if (buriedMaps > 0) {
    console.log(`\n${buriedMaps} map(s) the player can walk into the trees on.`);
    process.exit(1);
  }
  console.log(`No reachable tile is ${K}+ tiles under the trees.`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Door orientation — is there walkable floor DIRECTLY BELOW every door?
//
// The door sprite is drawn face-on from the south, so the player stands on the cell BELOW a
// doorway to look at it. That makes "floor below" the one invariant every door placement has to
// satisfy, whether it sits in the map perimeter's north arc, a building's south wall run, or an
// indoor room's north edge row.
//
// Worth asserting rather than trusting, because getting it backwards is invisible to every other
// check here: a door on the ring's SOUTH arc is still reachable, still contained, still links to a
// real map. It just faces the wrong way — you meet its back from inside the room, and its face
// looks out over ground you can never stand on.
//
// A box collider does NOT count as blocking: a walk-behind wall top blocks only the 6px at its
// base, and the space above it is exactly where an entity is meant to stand.
// ─────────────────────────────────────────────────────────────────────────────
function checkDoorOrientation(file, map, rules) {
  const { width: W, height: H } = map;
  const layers = map.layers.map((l) => l.data);
  const overlay = Object.fromEntries(map.layers.map((l) => [l.name, l.data]))['ground-overlay'];

  const fullyBlocked = (i) => layers.some((data) => rules.get(data[i]) === true);
  const isWater = (i) => overlay && materialOf(overlay[i]) === 'water';

  let bad = 0;
  // A DOORWAY or an AREA_EXIT is a threshold, not a door: it draws no facing sprite and is walked onto
  // from whatever direction the passage runs, which is the entire reason it exists (see `alwaysOpen` in
  // InteractableRegistry). "Floor below it" is a rule about a south-facing sprite, so it does not apply
  // — and asserting it would forbid the east-west corridors and openings thresholds serve.
  const facing = (it) => it.destination && !THRESHOLD_TYPES.has(it.type);
  for (const door of (map.interactables ?? []).filter(facing)) {
    // A door's own frames (`CONFIG.doorArt`) must exist in an atlas, or it draws nothing.
    for (const frame of Object.values(door.sprites ?? {})) {
      if (ALL_FRAMES.has(frame)) continue;
      console.log(`${file}: door ${door.id} at (${door.x}, ${door.y}) draws unknown frame "${frame}"`);
      bad++;
    }
    // The door's own cell must be clear of tiles. A door draws its own sprite and owns a dynamic
    // collider, so a tile here both hides it and blocks the doorway permanently — which is what a
    // flanking run piece written over a neighbouring door would do.
    const self = door.y * W + door.x;
    if (layers.some((data) => data[self] !== 0 && rules.get(data[self]) !== undefined)) {
      console.log(`${file}: door ${door.id} at (${door.x}, ${door.y}) has a solid tile on its own cell — buried`);
      bad++;
      continue;
    }

    // A side door (east / west wall) is approached from the side: what must be walkable is its `arrival` tile, not the one below.
    if (door.type === 'side_door') {
      const a = door.arrival;
      const ai = a ? a.y * W + a.x : -1;
      if (!a || a.x < 0 || a.x >= W || a.y < 0 || a.y >= H || fullyBlocked(ai) || isWater(ai)) {
        console.log(`${file}: side door ${door.id} at (${door.x}, ${door.y}) has no walkable arrival tile beside it`);
        bad++;
      }
      continue;
    }

    const below = door.y + 1;
    if (below >= H) {
      console.log(`${file}: door ${door.id} at (${door.x}, ${door.y}) is on the last row — nothing below it to stand on`);
      bad++;
      continue;
    }
    const i = below * W + door.x;
    if (fullyBlocked(i) || isWater(i)) {
      console.log(`${file}: door ${door.id} at (${door.x}, ${door.y}) has no walkable tile below it — it faces somewhere the player cannot stand`);
      bad++;
    }
  }
  return bad;
}

let misfacing = 0;
for (const file of readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('world-minimap'))) {
  misfacing += checkDoorOrientation(file, JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8')), colliderRules);
}
if (misfacing > 0) {
  console.log(`\n${misfacing} door(s) with no floor below them.`);
  process.exit(1);
}
console.log('Every door has walkable floor below it.');

// ─────────────────────────────────────────────────────────────────────────────
// Listed tilesets — does every gid a map draws belong to a sheet it lists?
//
// TilesetSystem loads only the sheets a map's `tilesets` names (MapSystem.loadChunk), so a gid from
// an unlisted sheet draws nothing in game, while the minimap and render-chunk read the whole registry
// and show it fine.
// ─────────────────────────────────────────────────────────────────────────────
{
  const sheets = JSON.parse(readFileSync(join(GROUND_DIR, 'tilesets.json'), 'utf-8')).tilesets
    .map((ts) => ({ name: ts.name, firstgid: ts.firstgid, count: ts.columns * ts.rows }));
  for (const entry of readdirSync(OBJECTS_DIR, { recursive: true })) {
    if (!entry.endsWith('.json')) continue;
    const sheet = JSON.parse(readFileSync(join(OBJECTS_DIR, entry), 'utf-8'));
    if (sheet.objects && sheet.firstgid) sheets.push({ name: sheet.name, firstgid: sheet.firstgid, count: sheet.size.x * sheet.size.y });
  }
  const sheetOf = (gid) => sheets.find((s) => gid >= s.firstgid && gid < s.firstgid + s.count)?.name ?? null;
  let unlisted = 0;
  for (const file of readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('world-minimap'))) {
    const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
    const listed = new Set(map.tilesets ?? []);
    const missing = new Map();
    for (const layer of map.layers) {
      for (const gid of layer.data) {
        if (gid <= 0) continue;
        const name = sheetOf(gid) ?? `no sheet (gid ${gid})`;
        if (!listed.has(name)) missing.set(name, (missing.get(name) ?? 0) + 1);
      }
    }
    for (const [name, n] of missing) { console.log(`${file}: ${n} tile(s) from ${name}, not in its tilesets`); unlisted++; }
  }
  if (unlisted > 0) {
    console.log(`\n${unlisted} unlisted tileset(s) drawn.`);
    process.exit(1);
  }
  console.log('Every gid a map draws belongs to a tileset it lists.');
}

// ─────────────────────────────────────────────────────────────────────────────
// Door links — does every `destination` name a map that exists?
//
// Covers indoor rooms too, unlike every check above, because this is the one class of bug the
// room wiring can introduce: the graph of chunk -> building -> room -> nested room is built from
// map ids generated in three different places, and a typo or an exhausted interior budget turns
// a door into a transition that fades to black and fetches a 404. MapSystem.loadChunk swallows
// that failure and returns null, so in game it reads as a door that simply does nothing.
//
// Also flags rooms with no way out, since a room's exit door is what makes it not a trap, and any
// link without a door back: the generator places each side of a connection separately, so one
// side failing used to ship as a one-way door. And a link between two chunks must land the player on
// the far side's door back (its `arrival`), not on that chunk's spawn.
// ─────────────────────────────────────────────────────────────────────────────
const allMapFiles = readdirSync(MAPS_DIR).filter(
  (f) => f.endsWith('.json') && !f.startsWith('world-minimap')
);
const knownMapIds = new Set(allMapFiles.map((f) => f.replace(/\.json$/, '')));

const doorsByMap = new Map(allMapFiles.map((f) => {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, f), 'utf-8'));
  return [map.id, (map.interactables ?? []).filter((it) => it.destination)];
}));
const doorDestinations = new Map([...doorsByMap].map(([id, doors]) => [id, new Set(doors.map((it) => it.destination))]));

let linkProblems = 0;
for (const file of allMapFiles) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  const doors = (map.interactables ?? []).filter((it) => it.destination);

  for (const door of doors) {
    if (!knownMapIds.has(door.destination)) {
      console.log(`${file}: door ${door.id} points at "${door.destination}", which does not exist`);
      linkProblems++;
    } else if (!doorDestinations.get(door.destination).has(map.id)) {
      console.log(`${file}: door ${door.id} leads to ${door.destination}, which has no door back`);
      linkProblems++;
    } else if (OVERWORLD_PATTERN.test(file) && OVERWORLD_PATTERN.test(`${door.destination}.json`)
      && !doorsByMap.get(door.destination).some((back) => back.destination === map.id && back.arrival)) {
      console.log(`${file}: door ${door.id} leads to ${door.destination}, whose door back has no arrival — the player would land on its spawn`);
      linkProblems++;
    }
    for (const back of (doorsByMap.get(door.destination) ?? []).filter((it) => it.destination === map.id)) {
      if (!stairsMismatch(door.type, back.type)) continue;
      console.log(`${file}: ${door.type} ${door.id} leads to ${door.destination}, whose way back is a ${back.type} — stairs pair only with stairs`);
      linkProblems++;
    }
  }

  if (map.indoor && doors.length === 0) {
    console.log(`${file}: indoor room has no door out — the player would be trapped`);
    linkProblems++;
  }
}

if (linkProblems > 0) {
  console.log(`\n${linkProblems} broken door link(s).`);
  process.exit(1);
}
console.log(`All ${knownMapIds.size} maps' door links resolve, both ways.`);

// ─────────────────────────────────────────────────────────────────────────────
// The way back — can a player who walks through any door always walk back?
//
// Every transition A → B, on every map (chunks, rooms, rooms behind rooms): the player lands in B on
// the `arrival` of B's door back to A (or B's spawn, when it declares none — exactly as `arrivalTile`
// in src/entities/world/MapTransition.ts resolves it). From there a pixel flood with the real 14×10
// box must reach a door back to A, without passing a locked door. A door is locked when it needs a key
// (`requiresKey` on the instance, or a keyed type) that is not provably somewhere in the world — and the
// generator places no keys, so every keyed door counts as shut. Every other door and threshold is a
// way through: touching it is where the flood stops (that is the transition). Crates, fences and the
// rest are solid, as in the containment check. And no link between two chunks may need a key at all.
// ─────────────────────────────────────────────────────────────────────────────

/** Types whose def in InteractableRegistry.ts carries a `requiresKey` (restated: that file is TypeScript). */
const KEYED_TYPES = new Set(['industrial_door', 'vault_door', 'warehouse_door', 'lab_door']);
/** Keys that provably exist somewhere in the world. The generator places none, so: none. */
const KEYS_IN_WORLD = new Set();
const needsKey = (it) => !!it.requiresKey || KEYED_TYPES.has(it.type);
const locked = (it) => needsKey(it) && !(it.requiresKey && KEYS_IN_WORLD.has(it.requiresKey));

/**
 * Floods `map` from the player box at tile (tx, ty), placed as the game places it (top-left on the
 * tile's corner). Returns `{ error }` when the start is in a collider or on a transition, else
 * `{ doors, positions }` — every unlocked door or threshold the box can touch, and every box position
 * reached (flat x, y pairs, top-left in px). An interactable `solid` says no to blocks nothing.
 */
function doorsReachableFrom(map, rules, tx, ty, solid = () => true) {
  const { width: W, height: H, tileSize: TS } = map;
  const pxW = W * TS;
  const pxH = H * TS;
  // In box space: every top-left the player box may not take. The game tests a tile's boxes only against a box
  // touching that tile's cell (`MapSystem.getCollidersInRect` queries the cells under the box), so a sheet object's
  // box drawn from a cell far from the one it overhangs — a building's roof row, whose box is the whole footprint, over
  // its own empty door cell — blocks nothing there. An interactable's boxes are tested wherever they are.
  const SW = pxW - PLAYER_W + 1;
  const SH = pxH - PLAYER_H + 1;
  const diff = new Int32Array((SW + 1) * (SH + 1));
  const forbid = (x0, y0, x1, y1) => {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(SW - 1, x1); y1 = Math.min(SH - 1, y1);
    if (x0 > x1 || y0 > y1) return;
    diff[y0 * (SW + 1) + x0]++;
    diff[y0 * (SW + 1) + x1 + 1]--;
    diff[(y1 + 1) * (SW + 1) + x0]--;
    diff[(y1 + 1) * (SW + 1) + x1 + 1]++;
  };
  // Box positions overlapping (x, y, w, h); with a cell (cx, cy), only those whose query takes in that cell.
  const mark = (x, y, w, h, cx = null, cy = null) => {
    let [x0, x1, y0, y1] = [x - PLAYER_W + 1, x + w - 1, y - PLAYER_H + 1, y + h - 1];
    if (cx !== null) {
      x0 = Math.max(x0, cx * TS - PLAYER_W); x1 = Math.min(x1, cx * TS + TS - 1);
      y0 = Math.max(y0, cy * TS - PLAYER_H); y1 = Math.min(y1, cy * TS + TS - 1);
    }
    forbid(x0, y0, x1, y1);
  };
  for (const layer of map.layers) {
    for (let i = 0; i < layer.data.length; i++) {
      const rule = rules.get(layer.data[i]);
      if (!rule) continue;
      const cx = i % W;
      const cy = Math.floor(i / W);
      if (rule === true) mark(cx * TS, cy * TS, TS, TS, cx, cy);
      else for (const box of rule) mark(cx * TS + box.x, cy * TS + box.y, box.width, box.height, cx, cy);
    }
  }
  const zones = [];
  for (const it of map.interactables ?? []) {
    if (it.destination && !locked(it)) {
      const r = rectOf(it);
      zones.push({ it, x0: r.x * TS, y0: r.y * TS, x1: (r.x + r.w) * TS, y1: (r.y + r.h) * TS });
      continue;
    }
    if (!solid(it)) continue;
    const shaped = FRAME_COLLIDERS.get(it.sprites?.intact ?? INTERACTABLE_FRAMES[it.type]);
    if (shaped) for (const box of shaped) mark(it.x * TS + box.x, it.y * TS + box.y, box.width, box.height);
    else mark(it.x * TS, it.y * TS, TS, TS);
  }
  for (let y = 0; y < SH; y++) {
    for (let x = 0; x < SW; x++) {
      const k = y * (SW + 1) + x;
      diff[k] += (x > 0 ? diff[k - 1] : 0) + (y > 0 ? diff[k - SW - 1] : 0) - (x > 0 && y > 0 ? diff[k - SW - 2] : 0);
    }
  }
  const clear = (x, y) => x >= 0 && y >= 0 && x < SW && y < SH && diff[y * (SW + 1) + x] === 0;
  const touching = (x, y) => zones.filter((z) => x < z.x1 && x + PLAYER_W > z.x0 && y < z.y1 && y + PLAYER_H > z.y0);

  const sx = tx * TS;
  const sy = ty * TS;
  if (!clear(sx, sy)) return { error: 'is inside a collider' };
  if (touching(sx, sy).length > 0) return { error: `is on a transition (${touching(sx, sy)[0].it.id}) — the player would bounce straight back` };

  const doors = new Set();
  const cols = Math.ceil(pxW / PROBE_STEP);
  const seen = new Uint8Array(cols * Math.ceil(pxH / PROBE_STEP));
  const queue = [sx, sy];
  seen[(sy / PROBE_STEP) * cols + sx / PROBE_STEP] = 1;
  for (let qi = 0; qi < queue.length; qi += 2) {
    const x = queue[qi];
    const y = queue[qi + 1];
    const hit = touching(x, y);
    if (hit.length > 0) { for (const z of hit) doors.add(z.it); continue; }
    for (const [dx, dy] of [[PROBE_STEP, 0], [-PROBE_STEP, 0], [0, PROBE_STEP], [0, -PROBE_STEP]]) {
      const nx = x + dx;
      const ny = y + dy;
      const k = (ny / PROBE_STEP) * cols + nx / PROBE_STEP;
      if (nx < 0 || ny < 0 || seen[k] || !clear(nx, ny)) continue;
      seen[k] = 1;
      queue.push(nx, ny);
    }
  }
  return { doors, positions: queue };
}

const mapsById = new Map(allMapFiles.map((f) => {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, f), 'utf-8'));
  return [map.id, map];
}));
let noWayBack = 0;
let transitions = 0;
const floods = new Map();
for (const [fromId, from] of mapsById) {
  for (const door of (from.interactables ?? []).filter((it) => it.destination)) {
    transitions++;
    const to = mapsById.get(door.destination);
    if (OVERWORLD_PATTERN.test(`${fromId}.json`) && OVERWORLD_PATTERN.test(`${to.id}.json`) && needsKey(door)) {
      console.log(`${fromId}: the link ${door.id} to ${to.id} needs a key — a link between chunks must be keyless`);
      noWayBack++;
    }
    const back = (to.interactables ?? []).find((it) => it.destination === fromId && it.arrival);
    const at = back ? back.arrival : { x: to.spawnX, y: to.spawnY };
    const key = `${to.id}@${at.x},${at.y}`;
    if (!floods.has(key)) floods.set(key, doorsReachableFrom(to, colliderRules, at.x, at.y));
    const flood = floods.get(key);
    const where = `${fromId} → ${to.id}: arriving at (${at.x}, ${at.y})${back ? '' : ' (the spawn)'}`;
    if (flood.error) {
      console.log(`${where} ${flood.error}`);
      noWayBack++;
    } else if (![...flood.doors].some((it) => it.destination === fromId)) {
      console.log(`${where}, the player can't walk to an unlocked door back to ${fromId}`);
      noWayBack++;
    }
  }
}
if (noWayBack > 0) {
  console.log(`\n${noWayBack} transition(s) with no way back.`);
  process.exit(1);
}
console.log(`All ${transitions} transitions have a keyless way back from where they land, and no link between chunks needs a key.`);

// ─────────────────────────────────────────────────────────────────────────────
// Containers — does every crate stand where it can be used and blocks nothing it shouldn't?
//
// A container is solid (its box leaves 1 px a side of its cell), so the generator places each one
// against a structure's wall under four rules (`lib/containers.mjs`); this measures them on every map,
// rooms included, with the same pixel flood as the way back, from the spawn:
//  - reachable: some position the player box reaches has its centre within `CONTAINER_REACH` px of the
//    container's centre (the game's swing / interact reach is 24 px);
//  - the route is unchanged: every open tile (nothing solid on it) the box's centre reaches with the
//    containers taken away is still reached with them in;
//  - no approach is blocked: none within a tile of a door's face (the two rows below it), of a
//    threshold or an opening's trigger, or of any arrival;
//  - none against a building's NORTH wall (directly above a building tile), which the camera can't
//    see behind.
// ─────────────────────────────────────────────────────────────────────────────
const CONTAINER_TYPES = new Set(Object.values(ContainerType));
const BUILDING_GIDS = new Set(Object.values(BUILDING));
const CONTAINER_REACH = 20;
let containerProblems = 0;
let containerTotal = 0;
const containerCounts = [];
for (const [id, map] of mapsById) {
  const { width: W, tileSize: TS } = map;
  const containers = (map.interactables ?? []).filter((it) => CONTAINER_TYPES.has(it.type));
  containerTotal += containers.length;
  containerCounts.push(`${id.replace(/_(overworld|room)$/, '')} ${containers.length}`);
  if (containers.length === 0) continue;
  const fail = (msg) => { console.log(`${id}: ${msg}`); containerProblems++; };

  const withAll = doorsReachableFrom(map, colliderRules, map.spawnX, map.spawnY);
  const without = doorsReachableFrom(map, colliderRules, map.spawnX, map.spawnY, (it) => !CONTAINER_TYPES.has(it.type));
  if (withAll.error || without.error) { fail(`the spawn ${withAll.error ?? without.error}`); continue; }
  const centreTiles = (positions) => {
    const tiles = new Set();
    for (let q = 0; q < positions.length; q += 2) {
      tiles.add(Math.floor((positions[q + 1] + PLAYER_H / 2) / TS) * W + Math.floor((positions[q] + PLAYER_W / 2) / TS));
    }
    return tiles;
  };
  const reached = centreTiles(withAll.positions);
  // Only tiles with nothing solid on them count: a box centre can stand in the open part of a part-
  // blocked tile (the face of a north wall run) from beside it, and a crate there is no lost route.
  const own = new Set(containers.map((c) => c.y * W + c.x));
  const taken = new Set((map.interactables ?? []).filter((it) => !THRESHOLD_TYPES.has(it.type)).map((it) => it.y * W + it.x));
  const open = (t) => !taken.has(t) && !own.has(t) && map.layers.every((l) => !colliderRules.has(l.data[t]));
  const cut = [...centreTiles(without.positions)].filter((t) => open(t) && !reached.has(t));
  if (cut.length > 0) fail(`the containers cut ${cut.length} tile(s) off the route, e.g. (${cut[0] % W}, ${Math.floor(cut[0] / W)})`);

  // Each container's centre, against every reached box centre within reach of it.
  const near = new Map(containers.map((c) => [c, false]));
  const byTile = new Map();
  for (const c of containers) byTile.set(c.y * W + c.x, c);
  for (let q = 0; q < withAll.positions.length; q += 2) {
    const px = withAll.positions[q] + PLAYER_W / 2;
    const py = withAll.positions[q + 1] + PLAYER_H / 2;
    const tx = Math.floor(px / TS);
    const ty = Math.floor(py / TS);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const c = byTile.get((ty + dy) * W + tx + dx);
        if (c && !near.get(c) && Math.hypot(c.x * TS + TS / 2 - px, c.y * TS + TS / 2 - py) <= CONTAINER_REACH) near.set(c, true);
      }
    }
  }
  for (const [c, ok] of near) if (!ok) fail(`container ${c.id} (${c.type}) at (${c.x}, ${c.y}) can't be reached`);

  const structures = map.layers.find((l) => l.name === 'structures').data;
  const blocks = (c) => {
    for (const it of (map.interactables ?? []).filter((d) => d.destination)) {
      const r = rectOf(it);
      const threshold = THRESHOLD_TYPES.has(it.type);
      // A door is used from the two rows below its face; a threshold or a trigger from any side.
      const x0 = r.x - 1;
      const x1 = r.x + r.w;
      const y0 = threshold ? r.y - 1 : r.y + 1;
      const y1 = threshold ? r.y + r.h : r.y + 2;
      if (c.x >= x0 && c.x <= x1 && c.y >= y0 && c.y <= y1) return `the approach to ${it.id}`;
      if (it.arrival && Math.max(Math.abs(c.x - it.arrival.x), Math.abs(c.y - it.arrival.y)) <= 1) return `the arrival from ${it.destination}`;
    }
    return null;
  };
  for (const c of containers) {
    const blocked = blocks(c);
    if (blocked) fail(`container ${c.id} at (${c.x}, ${c.y}) stands in ${blocked}`);
    if (BUILDING_GIDS.has(structures[(c.y + 1) * W + c.x])) fail(`container ${c.id} at (${c.x}, ${c.y}) is against a building's north wall`);
  }
}
if (containerProblems > 0) {
  console.log(`\n${containerProblems} container problem(s).`);
  process.exit(1);
}
console.log(`All ${containerTotal} containers are reachable, cut no route, keep off every approach and every building's north wall (${containerCounts.join(', ')}).`);

// ─────────────────────────────────────────────────────────────────────────────
// World layout — do any two chunks' contents overlap on the world map?
//
// Chunks are laid out by `globalPosistion`, and their bare grass margins may overlap freely — the
// world-map composite paints background under everything. Anything ELSE (overlay, decor, objects,
// walls) landing on another chunk's content, or on a cell of its grass that sits inside its ring,
// means two places occupy the same spot on the map. The generator's scatter spaces wall rings
// apart by construction; this proves it on the output.
// ─────────────────────────────────────────────────────────────────────────────
const CONTENT_LAYERS = ['ground-underlay', 'ground-overlay', 'ground-decor', 'objects', 'structures'];
const worldContent = new Map();
let overlapCells = 0;
for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f)).sort()) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  const layers = map.layers.filter((l) => CONTENT_LAYERS.includes(l.name));
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const i = y * map.width + x;
      if (!layers.some((l) => l.data[i] > 0)) continue;
      const key = `${map.globalPosistion.x + x},${map.globalPosistion.y + y}`;
      const other = worldContent.get(key);
      if (other) {
        if (overlapCells < 10) console.log(`${map.id} overlaps ${other} at world tile ${key}`);
        overlapCells++;
      } else {
        worldContent.set(key, map.id);
      }
    }
  }
}
if (overlapCells > 0) {
  console.log(`\n${overlapCells} world tile(s) claimed by two chunks' content.`);
  process.exit(1);
}
console.log('No two chunks overlap on the world map.');

// ─────────────────────────────────────────────────────────────────────────────
// Biome objects — is every object on `objects` whole, on its own ground, and alone in its cells?
//
// Every gid on the layer must be a cell of some object in the generator's catalogue (read from the
// sheet JSONs, so renumbering a sheet can't make this pass by accident). From that cell's offset the
// object's foot is found, and then:
//  - every cell of that object is present at its offset — no half trees. One gid per cell, so two
//    objects that overlap always leave one of them incomplete: this is the overlap check too;
//  - it is on its own layer: walk-through ground cover on `ground-decor`, everything else on `objects`;
//  - every footprint cell (the ones its collider covers) has a footing the object's kind allows —
//    full grass or forest floor (no overlay at all), or the dirt sheet's full CENTER tile;
//  - no cell, crown included, is over water — except floating flora (`ObjectRole.FLOATING`: lily
//    pads), every cell of which is over water with water on all eight sides, and afloat props;
//  - shore flora (`ObjectRole.SHORE`: cattails, reeds) has a footprint cell with water among its eight neighbours.
// Man-made props (`CONFIG.props`, `lib/props.mjs`) are checked the same way: whole, on `objects`, off
// water, every footprint cell on one of its family's footings (`Footing.PAVED` for a yard's floor) —
// so an afloat family's (`footings: [Footing.WATER]`, a half-sunk boat) every cell is on water, and
// one has dry land beside it.
// ─────────────────────────────────────────────────────────────────────────────
/** The `water-ledges` sheet: every gid, and per shore ground its key → gid (see "Sunken water" below). */
const BANKS = (() => {
  const sheet = JSON.parse(readFileSync(join(OBJECTS_DIR, 'static', 'water-ledges.json'), 'utf-8'));
  const keys = JSON.parse(readFileSync(join(GAME_ROOT, '.claude', 'tools', 'art', 'world', 'terrain', 'ledges', 'outdoor', 'water-ledges.keys.json'), 'utf-8'));
  const gids = new Set();
  const solidOf = new Map();
  for (const object of Object.values(sheet.objects)) {
    for (const tile of Object.values(object.tiles)) {
      gids.add(tile.gid);
      solidOf.set(tile.gid, tile.solid);
    }
  }
  const byKey = Object.fromEntries(Object.entries(keys.shores).map(([shore, tiles]) => [shore, new Map(tiles.flatMap((t) => t.keys.map((k) => [k, t.gid])))]));
  return { name: sheet.name, gids, solidOf, keys, byKey, empty: new Set(keys.emptyKeys) };
})();
/** The `ledges` sheets (`ledges` and any material's own): every gid, its sheet, and the stair pieces' facing by gid (see "Plateaus" below). */
const LEDGES = (() => {
  const keys = JSON.parse(readFileSync(join(GAME_ROOT, '.claude', 'tools', 'art', 'world', 'terrain', 'ledges', 'outdoor', 'ledges.keys.json'), 'utf-8'));
  const sheets = new Set(['ledges', ...Object.values(keys.sheets ?? {})]);
  const gids = new Set();
  const sheetOf = new Map();
  const stairFacing = new Map();
  const cliffGids = new Set();
  const solidOf = new Map();
  for (const sheet of [...sheets].map((s) => JSON.parse(readFileSync(join(OBJECTS_DIR, 'static', `${s}.json`), 'utf-8')))) {
    for (const [name, object] of Object.entries(sheet.objects)) {
      for (const tile of Object.values(object.tiles)) {
        gids.add(tile.gid);
        sheetOf.set(tile.gid, sheet.name);
        solidOf.set(tile.gid, tile.solid);
        if (name.endsWith('-cliffs')) cliffGids.add(tile.gid);
        const m = tile.name.match(/^(?:dirt-|log-)?stair-([a-z])-/);
        if (m) stairFacing.set(tile.gid, m[1]);
      }
    }
  }
  return { gids, sheetOf, stairFacing, cliffGids, solidOf };
})();
const objectCellOf = new Map();
for (const object of [...OBJECT_CATALOGUE, ...PROP_CATALOGUE]) {
  for (const cell of object.cells) objectCellOf.set(cell.gid, { object, cell });
}
/** `PAVED_MATERIALS` in lib/tiles.mjs: the hard floors whose full tile is `Footing.PAVED`. */
const PAVED_FIRSTGIDS = ['gravel', 'sidewalk', 'dirt-road', 'concrete-floor', 'metal-grate', 'gravel-path', 'paved-road'].map((m) => MATERIAL_FIRSTGID[m]);
const footingOf = (overlayGid, underlayGid) => {
  if (materialOf(overlayGid) === 'water') return Footing.WATER;
  if (overlayGid !== 0) {
    if (isFullTile(overlayGid, MATERIAL_FIRSTGID.dirt)) return Footing.FULL_DIRT;
    return PAVED_FIRSTGIDS.some((first) => isFullTile(overlayGid, first)) ? Footing.PAVED : Footing.NONE;
  }
  return underlayGid === 0 || isFullTile(underlayGid, FOREST_FLOOR_FIRSTGID) ? Footing.FULL_GRASS : Footing.NONE;
};

let misplacedObjects = 0;
let checkedObjects = 0;
for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f)).sort()) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));
  const overlay = layers['ground-overlay'];
  const underlay = layers['ground-underlay'];
  const report = (x, y, problem) => {
    if (misplacedObjects < 10) console.log(`${file}: ${problem} at ${x},${y}`);
    misplacedObjects++;
  };
  // `ground-decor` may hold other art too: only ground cover's gids are checked there.
  for (const [layerName, walkThrough] of [['objects', false], ['ground-decor', true]]) {
    const objects = layers[layerName];
    const at = (x, y) => (x >= 0 && y >= 0 && x < map.width && y < map.height ? y * map.width + x : -1);
    const footsChecked = new Set();
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const gid = objects[y * map.width + x];
        if (gid === 0) continue;
        const hit = objectCellOf.get(gid);
        if (walkThrough && !hit?.object.walkThrough) continue;
        if (!hit && LEDGES.gids.has(gid)) continue; // a plateau's ledge: checked under "Plateaus" below
        if (!hit && BANKS.gids.has(gid)) continue; // a sunken pond's bank: checked under "Sunken water" below
        if (!hit) { report(x, y, `gid ${gid} on objects is no biome object's or prop's cell`); continue; }
        const { object, cell } = hit;
        if (object.walkThrough !== walkThrough) { report(x, y, `${object.name} is on ${layerName}`); continue; }
        const footX = x - cell.dx;
        const footY = y - cell.dy;
        const key = `${footX},${footY}`;
        if (footsChecked.has(key)) continue;
        footsChecked.add(key);
        checkedObjects++;
        // Water among (x0, y0)'s eight neighbours — or, with `all`, on all eight of them.
        const besideWater = (x0, y0, all = false) => [-1, 0, 1][all ? 'every' : 'some']((dy) => [-1, 0, 1][all ? 'every' : 'some']((dx) => {
          const j = at(x0 + dx, y0 + dy);
          return (dx || dy) ? j >= 0 && materialOf(overlay[j]) === 'water' : all;
        }));
        for (const c of object.cells) {
          const i = at(footX + c.dx, footY + c.dy);
          if (i < 0 || objects[i] !== c.gid) {
            report(footX + c.dx, footY + c.dy, `${object.name} (foot ${key}) is missing a cell or overlapped by another object`);
            continue;
          }
          if ((materialOf(overlay[i]) === 'water') !== object.onWater) {
            report(footX + c.dx, footY + c.dy, object.onWater ? `${object.name} floats off the water` : `${object.name} has a cell over water`);
          }
          if (object.role === ObjectRole.FLOATING && !besideWater(footX + c.dx, footY + c.dy, true)) {
            report(footX + c.dx, footY + c.dy, `${object.name} floats beside the shore, not in open water`);
          }
          const footing = footingOf(overlay[i], underlay[i]);
          if (c.foot && !object.footings.includes(footing)) {
            report(footX + c.dx, footY + c.dy, `${object.name} footprint on ${footing} (allowed: ${object.footings.join(', ')})`);
          }
        }
        if (object.role === ObjectRole.SHORE && !object.cells.some((c) => c.foot && besideWater(footX + c.dx, footY + c.dy))) {
          report(footX, footY, `${object.name} is a shore kind with no water beside its footprint`);
        }
        // An afloat prop (its families' footing is water) lies at the bank: some cell beside dry land
        // — or, a dock piece (`deck`), beside another piece of its run.
        const besideLand = (x0, y0) => [[0, -1], [1, 0], [0, 1], [-1, 0]].some(([dx, dy]) => {
          const j = at(x0 + dx, y0 + dy);
          return j >= 0 && (materialOf(overlay[j]) !== 'water' || (object.deck && objectCellOf.get(objects[j])?.object.deck));
        });
        if (object.onWater && object.role !== ObjectRole.FLOATING && !object.cells.some((c) => besideLand(footX + c.dx, footY + c.dy))) {
          report(footX, footY, `${object.name} is afloat with no dry land beside it`);
        }
      }
    }
  }
}
if (misplacedObjects > 0) {
  console.log(`\n${misplacedObjects} biome object problem(s).`);
  process.exit(1);
}
console.log(`All ${checkedObjects} biome objects are whole, never overlap, and stand on ground their kind allows.`);

// ─────────────────────────────────────────────────────────────────────────────
// Structure ground — does the overlay belong to the structures standing on it?
//
// The free-form patches are noise, and they used to be painted and resolved before a single wall
// existed: a blob would floor half a compound's courtyard, run out through its wall and keep going
// into the field, and a building would sit in the middle of one that passed it on three sides. The
// generator now surfaces each enclosure from its own footprint and clips the noise out of the town
// (`planStructureGround`), and these are the two consequences of that cheap enough to assert from
// the map JSON alone. Both are exception-free by construction, which is why they are worth pinning:
//
//  1. A FENCE PEN is floored, completely and in one material. A pen is 4-6 tiles across, right at
//     `minFeatureSize`, so it is the floor most likely to be nibbled away by the clean-up — and a
//     half-floored pen is the visible symptom.
//  2. A BUILDING's footprint is uniformly surfaced: every shell tile over the same material, or
//     every shell tile over bare grass. A building stands either on a compound's yard or on grass,
//     never half in a patch, because a patch that straddled its footprint is exactly a patch running
//     under and past it. Checked between cardinally adjacent shell cells, which gives uniformity per
//     building without having to work out where one building ends and the next begins.
// ─────────────────────────────────────────────────────────────────────────────

/** `building-and-door`'s nine-slice shell: `nineSlice(4161)` in generate-maps.mjs. The door frame at
 *  4170 is not included — a door cell is left EMPTY on `structures` and drawn as an interactable. */
const BUILDING_SHELL_FIRSTGID = 4161;
const BUILDING_SHELL_COUNT = 9;

let groundProblems = 0;
for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f)).sort()) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));
  const overlay = layers['ground-overlay'];
  const structures = layers['structures'];
  const { width, height } = map;
  const report = (problem) => {
    if (groundProblems < 10) console.log(`${file}: ${problem}`);
    groundProblems++;
  };

  // 1. Fence pens. A pen's cells are all marked occupied and the next pen keeps a free ring, so two
  // pens are never adjacent — which makes an 8-connected component of fence cells exactly one pen,
  // and its bounding box the pen's footprint. (The way in is a one-cell gap in the middle of the
  // south run, and the ring stays connected round the sides.)
  const fences = (map.interactables ?? []).filter((it) => it.type.startsWith('metal_fence_'));
  const fenceAt = new Set(fences.map((it) => it.y * width + it.x));
  const claimed = new Set();
  for (const start of fenceAt) {
    if (claimed.has(start)) continue;
    const pen = [start];
    claimed.add(start);
    for (let qi = 0; qi < pen.length; qi++) {
      const x = pen[qi] % width;
      const y = (pen[qi] - x) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const ni = (y + dy) * width + x + dx;
          if (fenceAt.has(ni) && !claimed.has(ni)) { claimed.add(ni); pen.push(ni); }
        }
      }
    }
    const xs = pen.map((i) => i % width);
    const ys = pen.map((i) => (i - (i % width)) / width);
    const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    const materials = new Set();
    let bare = 0;
    for (let y = box.minY; y <= box.maxY; y++) {
      for (let x = box.minX; x <= box.maxX; x++) {
        const material = materialOf(overlay[y * width + x]);
        if (material === null) bare++;
        else materials.add(material);
      }
    }
    if (bare > 0) report(`fence pen at ${box.minX},${box.minY} has ${bare} unfloored cell(s)`);
    if (materials.size > 1) report(`fence pen at ${box.minX},${box.minY} is floored in ${[...materials].join(' + ')}`);
  }

  // 2. Building shells.
  const isShell = (i) => structures[i] >= BUILDING_SHELL_FIRSTGID
    && structures[i] < BUILDING_SHELL_FIRSTGID + BUILDING_SHELL_COUNT;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!isShell(i)) continue;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        if (x + dx >= width || y + dy >= height) continue;
        const ni = (y + dy) * width + x + dx;
        if (!isShell(ni)) continue;
        if (materialOf(overlay[i]) === materialOf(overlay[ni])) continue;
        report(`building shell at ${x},${y} straddles a material edge `
          + `(${materialOf(overlay[i]) ?? 'grass'} / ${materialOf(overlay[ni]) ?? 'grass'})`);
      }
    }
  }
}
if (groundProblems > 0) {
  console.log(`\n${groundProblems} structure-ground problem(s).`);
  process.exit(1);
}
console.log('Every fence pen is floored in one material and no patch straddles a building.');

// ─────────────────────────────────────────────────────────────────────────────
// Boss placements — is every authored boss standing somewhere it can actually stand?
//
// A boss is placed on a hand-picked tile (CONFIG.bosses in generate-maps.mjs), and its hitbox is
// the largest in the game. A tile that reads as open can still have a neighbour's sub-tile
// collider reaching into it, and landing a pixel inside one wedges the boss permanently — so the
// test is the boss's own box against the pixel collider map, not tile solidity.
//
// Worth asserting here rather than only at runtime: EnemySystem refuses to spawn a boss inside a
// collider, which turns a bad authored tile into a boss that silently never appears. Catching it
// at generation time is the difference between a build-time error and a missing boss fight.
//
// Ids must also be unique across every map, since they key the defeated-forever flag and the
// persisted health — two maps sharing one id would have their bosses share a death.
// ─────────────────────────────────────────────────────────────────────────────

/** Widest boss hitbox in EnemyTypes.ts, plus the offsets its sprite is registered at. */
const BOSS_W = 18;
const BOSS_H = 20;

function checkBossPlacement(file, map, rules, seenIds) {
  const boss = map.boss;
  if (!boss) return 0;

  const { width: W, height: H, tileSize: TS } = map;
  let bad = 0;

  if (seenIds.has(boss.id)) {
    console.log(`${file}: boss id "${boss.id}" is already used by another map`);
    bad++;
  }
  seenIds.add(boss.id);

  if (boss.x < 0 || boss.y < 0 || boss.x >= W || boss.y >= H) {
    console.log(`${file}: boss "${boss.id}" at (${boss.x}, ${boss.y}) is outside the map`);
    return bad + 1;
  }

  // Only the tiles the box can touch are worth resolving — one tile of slack on each side, the
  // same margin CollisionWorld.isBoxClear queries with.
  const bx = boss.x * TS;
  const by = boss.y * TS;
  for (let ty = Math.floor(by / TS) - 1; ty <= Math.floor((by + BOSS_H) / TS) + 1; ty++) {
    for (let tx = Math.floor(bx / TS) - 1; tx <= Math.floor((bx + BOSS_W) / TS) + 1; tx++) {
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
      const i = ty * W + tx;
      for (const layer of map.layers) {
        const rule = rules.get(layer.data[i]);
        if (!rule) continue;
        const boxes = rule === true ? [{ x: 0, y: 0, width: TS, height: TS }] : rule;
        for (const box of boxes) {
          const cx = tx * TS + box.x;
          const cy = ty * TS + box.y;
          if (bx < cx + box.width && bx + BOSS_W > cx && by < cy + box.height && by + BOSS_H > cy) {
            console.log(`${file}: boss "${boss.id}" at (${boss.x}, ${boss.y}) overlaps a collider — it would never spawn`);
            return bad + 1;
          }
        }
      }
    }
  }

  return bad;
}

let bossProblems = 0;
const seenBossIds = new Set();
let bossCount = 0;
for (const file of allMapFiles) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  if (map.boss) bossCount++;
  bossProblems += checkBossPlacement(file, map, colliderRules, seenBossIds);
}

if (bossProblems > 0) {
  console.log(`\n${bossProblems} bad boss placement(s).`);
  process.exit(1);
}
console.log(`All ${bossCount} boss placement(s) are clear of colliders.`);

// ─────────────────────────────────────────────────────────────────────────────
// Placed enemies — does every authored water enemy stand on liquid, in bounds, with a unique id?
//
// `EnemySystem.spawnPlaced` refuses a `submerged` type that is not on a liquid tile, which turns a bad
// authored tile into a zombie that silently never appears.
// ─────────────────────────────────────────────────────────────────────────────
let placedProblems = 0;
let placedCount = 0;
const seenPlacedIds = new Set();
for (const file of allMapFiles) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  for (const placed of map.placedEnemies ?? []) {
    placedCount++;
    if (seenPlacedIds.has(placed.id)) {
      console.log(`${file}: placed enemy id "${placed.id}" is already used by another map`);
      placedProblems++;
    }
    seenPlacedIds.add(placed.id);
    if (placed.x < 0 || placed.y < 0 || placed.x >= map.width || placed.y >= map.height) {
      console.log(`${file}: placed enemy "${placed.id}" at (${placed.x}, ${placed.y}) is outside the map`);
      placedProblems++;
      continue;
    }
    const i = placed.y * map.width + placed.x;
    if (!map.layers.some((layer) => LIQUID_GIDS.has(layer.data[i]))) {
      console.log(`${file}: placed enemy "${placed.id}" at (${placed.x}, ${placed.y}) is not on a liquid tile`);
      placedProblems++;
    }
  }
}

if (placedProblems > 0) {
  console.log(`\n${placedProblems} bad placed enemy placement(s).`);
  process.exit(1);
}
console.log(`All ${placedCount} placed enemy(ies) stand on liquid.`);

// ─────────────────────────────────────────────────────────────────────────────
// Water vs the border, and river width
//
// A river is routed around every chunk's border (`routeRiver`) and a lake's widest shore keeps off
// one, so no water may sit under a border tile or touch it from both sides. The border is whatever
// blocks a whole tile at tile level — a wall ring's cells, a forest band's cluster footprints — and
// doors count as part of it: the outside is flood-filled from the map edge through everything that
// is none of those, and a border tile is a blocking one the outside reaches.
//
// And a river is a hard edge of the world — at least 5 wide, so it can't be crossed. The chunk's
// clean-up passes may not narrow it: every tile the world plan calls river, at least 2 tiles inside
// the drawn ground, must be water. (At the very edge of the ground a river can graze it in 1-tile
// teeth, and those are rightly erased.)
// ─────────────────────────────────────────────────────────────────────────────

const { biome } = planWorld();
let waterProblems = 0;
for (const file of allMapFiles.filter((f) => OVERWORLD_PATTERN.test(f))) {
  const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
  const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));
  const { width, height } = map;
  const base = layers['ground-base'];
  const overlay = layers['ground-overlay'];
  const structures = layers.structures;
  const isWater = (i) => materialOf(overlay[i]) === 'water';

  // An area exit's whole rectangle is part of the border too: the corridor past it is outside.
  const door = new Uint8Array(width * height);
  for (const it of map.interactables ?? []) {
    if (!/door/.test(it.type) && it.type !== 'area_exit') continue;
    const r = rectOf(it);
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) door[y * width + x] = 1;
  }
  const solid = (i) => structures[i] !== 0 || door[i] === 1 || objectBlocksCell(layers.objects[i]);
  const outside = new Uint8Array(width * height);
  const queue = [];
  const seed = (i) => { if (!solid(i) && !outside[i]) { outside[i] = 1; queue.push(i); } };
  for (let x = 0; x < width; x++) { seed(x); seed((height - 1) * width + x); }
  for (let y = 0; y < height; y++) { seed(y * width); seed(y * width + width - 1); }
  for (let q = 0; q < queue.length; q++) {
    const x = queue[q] % width;
    const y = (queue[q] - x) / width;
    if (x > 0) seed(queue[q] - 1);
    if (x < width - 1) seed(queue[q] + 1);
    if (y > 0) seed(queue[q] - width);
    if (y < height - 1) seed(queue[q] + width);
  }

  let crossing = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (!solid(i)) continue;
      let ring = false;
      let wetOutside = false;
      let wetInside = false;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if ((dx === 0 && dy === 0) || nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const j = ny * width + nx;
          if (solid(j)) continue;
          if (outside[j]) { ring = true; if (isWater(j)) wetOutside = true; } else if (isWater(j)) wetInside = true;
        }
      }
      if (ring && (isWater(i) || (wetOutside && wetInside))) crossing++;
    }
  }
  if (crossing > 0) {
    console.log(`${file}: ${crossing} border tiles have water under them or on both sides`);
    waterProblems++;
  }

  const onGround = (x, y) => {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || !base[ny * width + nx]) return false;
      }
    }
    return true;
  };
  let narrowed = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!onGround(x, y) || isWater(y * width + x)) continue;
      const gx = map.globalPosistion.x + x;
      const gy = map.globalPosistion.y + y;
      if (biome.rivers.some((r) => isRiverWater(r, gx, gy))) narrowed++;
    }
  }
  if (narrowed > 0) {
    console.log(`${file}: ${narrowed} river tiles were cleaned up to dry ground — the river is narrower than planned`);
    waterProblems++;
  }
}

if (waterProblems > 0) {
  console.log(`\n${waterProblems} water problem(s).`);
  process.exit(1);
}
const narrowest = Math.min(...biome.rivers.map((r) => r.width));
console.log(`No water crosses a chunk's border, and all ${biome.rivers.length} rivers keep their full width (narrowest ${narrowest}).`);

// ─────────────────────────────────────────────────────────────────────────────
// Area types — does each chunk hold what its area type (`CONFIG.areaTypes`) says, in broad terms?
//
//  - Structures: no more walled compounds, buildings or fence pens than the profile's `max`, and at
//    least one of each kind its `min` asks for. A compound is a `walls` component the outside of the
//    map can't reach — a WALL chunk's ring, punched into pieces by its doors, is reached from outside.
//  - Groves: a profile with `groves` has dense clusters INSIDE the ring (`chunkInterior`, the same ring
//    the generator drew); one that takes clusters out (`inside` CLUSTER 0) and has no groves has none.
//  - FOREST_PATH (`trail`): the walkable area is a narrow trail — of the reached tiles whose 7×7 window
//    is all reached, at most 1% of the reached area lies outside the clearing round the spawn.
//  - DESERT (`ground.desert`): at least 85% of the reached ground inside the ring has sand beneath it.
//  - RIVER (`river`): water along the course (`riverCourse`, recomputed) wherever it crosses the ring,
//    off the ford; with the ford's cells blocked the pixel flood from the spawn stays on ONE bank, and
//    with it open (the containment flood) it reaches both — so the ford is the one crossing.
// ─────────────────────────────────────────────────────────────────────────────
{
  // Every wall sheet's gid range: the grayscale `walls` and each `walls-<material>` it is redrawn in.
  const WALL_RANGES = readdirSync(join(OBJECTS_DIR, 'static')).filter((f) => /^outdoor-walls(-.+)?\.json$/.test(f)).map((f) => {
    const sheet = JSON.parse(readFileSync(join(OBJECTS_DIR, 'static', f), 'utf-8'));
    return [sheet.firstgid, sheet.firstgid + sheet.size.x * sheet.size.y];
  });
  const { placedRooms, connections } = planWorld();
  let areaProblems = 0;
  const summary = [];
  const report = (id, problem) => { console.log(`${id}: ${problem}`); areaProblems++; };

  /** The pixel flood of `checkContainment`, from the spawn, stopping at triggers, with `extra` cells solid. Returns the reached tiles. */
  const floodWith = (map, rules, extra) => {
    const { width: W, height: H, tileSize: TS } = map;
    const pxW = W * TS;
    const pxH = H * TS;
    const blocked = new Uint8Array(pxW * pxH);
    const mark = (x, y, w, h) => {
      for (let py = Math.max(0, y); py < Math.min(pxH, y + h); py++) blocked.fill(1, py * pxW + Math.max(0, x), py * pxW + Math.min(pxW, x + w));
    };
    for (const layer of map.layers) {
      for (let i = 0; i < layer.data.length; i++) {
        const rule = rules.get(layer.data[i]);
        if (!rule) continue;
        const tx = (i % W) * TS;
        const ty = Math.floor(i / W) * TS;
        if (rule === true) mark(tx, ty, TS, TS);
        else for (const box of rule) mark(tx + box.x, ty + box.y, box.width, box.height);
      }
    }
    for (const it of map.interactables ?? []) {
      if (THRESHOLD_TYPES.has(it.type)) continue;
      const shaped = FRAME_COLLIDERS.get(it.sprites?.intact ?? INTERACTABLE_FRAMES[it.type]);
      if (shaped) for (const box of shaped) mark(it.x * TS + box.x, it.y * TS + box.y, box.width, box.height);
      else mark(it.x * TS, it.y * TS, TS, TS);
    }
    for (const i of extra) mark((i % W) * TS, Math.floor(i / W) * TS, TS, TS);
    const exits = (map.interactables ?? []).filter((it) => it.type === 'area_exit').map(rectOf);
    const onExit = (x, y) => exits.some((r) => x < (r.x + r.w) * TS && x + PLAYER_W > r.x * TS && y < (r.y + r.h) * TS && y + PLAYER_H > r.y * TS);
    const sumW = pxW + 1;
    const sum = new Int32Array(sumW * (pxH + 1));
    for (let y = 0; y < pxH; y++) {
      let rowSum = 0;
      for (let x = 0; x < pxW; x++) {
        rowSum += blocked[y * pxW + x];
        sum[(y + 1) * sumW + (x + 1)] = sum[y * sumW + (x + 1)] + rowSum;
      }
    }
    const boxClear = (x, y) => x >= 0 && y >= 0 && x + PLAYER_W <= pxW && y + PLAYER_H <= pxH
      && sum[(y + PLAYER_H) * sumW + x + PLAYER_W] - sum[y * sumW + x + PLAYER_W] - sum[(y + PLAYER_H) * sumW + x] + sum[y * sumW + x] === 0;
    const cols = Math.ceil(pxW / PROBE_STEP);
    const seen = new Uint8Array(cols * Math.ceil(pxH / PROBE_STEP));
    const sx = map.spawnX * TS + Math.floor((TS - PLAYER_W) / 2);
    const sy = map.spawnY * TS + Math.floor((TS - PLAYER_H) / 2);
    const queue = [sx - (sx % PROBE_STEP), sy - (sy % PROBE_STEP)];
    const reached = new Set();
    for (let q = 0; q < queue.length; q += 2) {
      const x = queue[q];
      const y = queue[q + 1];
      reached.add(Math.floor((y + PLAYER_H / 2) / TS) * W + Math.floor((x + PLAYER_W / 2) / TS));
      if (onExit(x, y)) continue;
      for (const [dx, dy] of [[PROBE_STEP, 0], [-PROBE_STEP, 0], [0, PROBE_STEP], [0, -PROBE_STEP]]) {
        const k = ((y + dy) / PROBE_STEP) * cols + (x + dx) / PROBE_STEP;
        if (!boxClear(x + dx, y + dy) || seen[k]) continue;
        seen[k] = 1;
        queue.push(x + dx, y + dy);
      }
    }
    return reached;
  };

  for (const [k, room] of placedRooms.entries()) {
    const id = `${String(k + 1).padStart(3, '0')}_overworld`;
    const map = mapsById.get(id);
    const profile = areaProfile(room);
    const { width: W, height: H } = map;
    const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));
    const structures = layers.structures;
    const interior = chunkInterior(room);
    const reached = reachedTiles.get(`${id}.json`);
    const facts = [];

    // Structures.
    const components = (isCell, diagonal) => {
      const seen = new Uint8Array(W * H);
      const found = [];
      for (let s = 0; s < W * H; s++) {
        if (!isCell(s) || seen[s]) continue;
        const cells = [s];
        seen[s] = 1;
        for (let q = 0; q < cells.length; q++) {
          const x = cells[q] % W;
          const y = (cells[q] - x) / W;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              if ((!diagonal && dx && dy) || x + dx < 0 || y + dy < 0 || x + dx >= W || y + dy >= H) continue;
              const j = (y + dy) * W + x + dx;
              if (isCell(j) && !seen[j]) { seen[j] = 1; cells.push(j); }
            }
          }
        }
        found.push(cells);
      }
      return found;
    };
    const isWall = (i) => WALL_RANGES.some(([first, end]) => structures[i] >= first && structures[i] < end);
    // A compound's entrances cut its wall into pieces: two pieces are one compound when a straight run
    // of one carries on, across a gap no longer than an entrance (`wallCompounds.gapLength.max`), into a
    // straight run of the other — or when their bounding boxes overlap.
    const pieces = components(isWall, false).filter((cells) => cells.every((i) => interior.mask[i]));
    const pieceOf = new Map(pieces.flatMap((cells, j) => cells.map((i) => [i, j])));
    const groupOf = pieces.map((_, j) => j);
    const find = (j) => (groupOf[j] === j ? j : (groupOf[j] = find(groupOf[j])));
    const gapMax = CONFIG.wallCompounds.gapLength.max;
    for (const [i, j] of pieceOf) {
      const x = i % W;
      for (const step of [1, W]) {
        if ((step === 1 && x === 0) || !pieceOf.has(i - step) || pieceOf.get(i - step) !== j) continue;
        for (let g = 2; g <= gapMax + 1; g++) {
          const k = i + step * g;
          if (step === 1 && (k % W) < x) break;
          if (isWall(k)) {
            if (pieceOf.has(k) && pieceOf.get(k + step) === pieceOf.get(k)) groupOf[find(j)] = find(pieceOf.get(k));
            break;
          }
        }
      }
    }
    const boxes = pieces.map((cells) => {
      const xs = cells.map((i) => i % W);
      const ys = cells.map((i) => Math.floor(i / W));
      return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    });
    for (let a = 0; a < boxes.length; a++) {
      for (let b = a + 1; b < boxes.length; b++) {
        const [p, q] = [boxes[a], boxes[b]];
        if (p.x0 <= q.x1 && q.x0 <= p.x1 && p.y0 <= q.y1 && q.y0 <= p.y1) groupOf[find(a)] = find(b);
      }
    }
    const compounds = new Set(pieces.map((_, j) => find(j))).size;
    const buildings = components((i) => structures[i] >= BUILDING_SHELL_FIRSTGID && structures[i] < BUILDING_SHELL_FIRSTGID + BUILDING_SHELL_COUNT, false).length;
    const fenceAt = new Map((map.interactables ?? []).filter((it) => it.type.startsWith('metal_fence_')).map((it) => [it.y * W + it.x, it.type]));
    // A pen is one piece of ring, all four corners, at most 6 tiles a side (`placeFenceEnclosure`): a bigger chain-link
    // run, or a piece missing a corner, is a fenced district's ring (`CONFIG.districts` `fence`: the junkyard, the
    // supermarket lot) or a piece of one its gates cut off, not a pen.
    const pens = components((i) => fenceAt.has(i), true).filter((cells) => {
      const xs = cells.map((i) => i % W);
      const ys = cells.map((i) => Math.floor(i / W));
      const corners = new Set(cells.map((i) => fenceAt.get(i)));
      return Math.max(...xs) - Math.min(...xs) <= 5 && Math.max(...ys) - Math.min(...ys) <= 5
        && ['tl', 'tr', 'bl', 'br'].every((c) => corners.has(`metal_fence_${c}`));
    }).length;
    for (const [kind, n] of [['compounds', compounds], ['buildings', buildings], ['pens', pens]]) {
      const { min, max } = profile.structures[kind];
      if (n > max) report(id, `${n} ${kind}, more than its ${room.area} profile's ${max}`);
      if (min > 0 && n === 0) report(id, `no ${kind}, though its ${room.area} profile asks for ${min}+`);
    }
    facts.push(`${compounds} compounds, ${buildings} buildings, ${pens} pens`);

    // Clusters inside the ring.
    let inRing = 0;
    for (let i = 0; i < W * H; i++) {
      const hit = objectCellOf.get(layers.objects[i]);
      if (hit && hit.object.role === ObjectRole.CLUSTER && hit.cell.dx === 0 && hit.cell.dy === 0 && interior.mask[i]) inRing++;
    }
    if (profile.objects.groves && inRing < 10) report(id, `only ${inRing} clusters inside the ring — its ${room.area} profile grows groves there`);
    if (!profile.objects.groves && profile.objects.inside[ObjectRole.CLUSTER] === 0 && inRing > 0) report(id, `${inRing} clusters inside the ring — its ${room.area} profile has none`);
    facts.push(`${inRing} clusters in the ring`);

    // A forest path is a narrow trail.
    if (profile.trail) {
      const wide = [...reached].filter((i) => {
        const x = i % W;
        const y = (i - x) / W;
        for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (!reached.has((y + dy) * W + x + dx)) return false;
        return true;
      });
      // The clearing is round the spawn (the free cell nearest the middle, as the trail's hub is), so
      // past `hub + 3` of it only a stray tile at a bend may be that open.
      const { hub } = profile.trail;
      const stray = wide.filter((i) => Math.max(Math.abs((i % W) - map.spawnX), Math.abs(Math.floor(i / W) - map.spawnY)) > hub + 3);
      if (stray.length > 0.01 * reached.size) {
        report(id, `${stray.length} reachable tiles outside the clearing have open ground 7+ tiles wide round them, e.g. `
          + `(${stray[0] % W}, ${Math.floor(stray[0] / W)}) — a forest path should be a narrow trail`);
      }
      facts.push(`${reached.size} reachable tiles, ${wide.length} of them in 7x7-open ground (${stray.length} outside the clearing)`);
    }

    // A desert's floor is sand.
    if (profile.ground.desert) {
      const inside = [...reached].filter((i) => interior.mask[i]);
      const sandy = inside.filter((i) => isSandGid(layers['ground-underlay'][i])).length;
      if (sandy < 0.85 * inside.length) report(id, `only ${sandy} of ${inside.length} reached tiles in the ring are on sand — a desert's floor is sand`);
      facts.push(`${Math.round((100 * sandy) / inside.length)}% sand`);
    }

    // A river crosses the chunk, and only its ford crosses the river.
    const bearings = connections.filter(([a, b]) => a === k || b === k).map(([a, b]) => {
      const other = placedRooms[a === k ? b : a];
      return Math.atan2(other.centerY - room.centerY, other.centerX - room.centerX);
    });
    const course = riverCourse(room, bearings);
    if (course) {
      const wet = (i) => materialOf(layers['ground-overlay'][i]) === 'water';
      let along = 0;
      let dry = 0;
      const ford = [];
      for (let i = 0; i < W * H; i++) {
        const { t, d } = course.at(i % W, Math.floor(i / W));
        if (t >= course.ford.from && t < course.ford.to && d < course.halfWidth + 1) ford.push(i);
        else if (interior.mask[i] && d < 1) { along++; if (!wet(i)) dry++; }
      }
      if (dry > 0.05 * along) report(id, `${dry} of the river's ${along} course tiles inside the ring are dry`);
      const banks = (tiles) => new Set([...tiles].filter((i) => interior.mask[i]).map((i) => course.at(i % W, Math.floor(i / W)))
        .filter((c) => c.d > course.halfWidth + 1).map((c) => c.side));
      const blockedFord = banks(floodWith(map, colliderRules, ford));
      const open = banks(reached);
      if (blockedFord.size !== 1) report(id, `with its ford blocked the river can still be crossed — the player reaches both banks`);
      if (open.size !== 2) report(id, `the ford does not cross the river — the player reaches only one bank`);
      facts.push(`river ${course.halfWidth * 2} wide, ${dry}/${along} dry on its course, ford ${ford.length} cells, banks reached ${open.size} (${blockedFord.size} without the ford)`);
    }
    summary.push(`  ${id} ${room.area}: ${facts.join('; ')}`);
  }
  if (areaProblems > 0) {
    console.log(`\n${areaProblems} area-type problem(s).`);
    process.exit(1);
  }
  console.log(`Every chunk holds what its area type says:\n${summary.join('\n')}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Plateaus — raised ground (`lib/plateaus.mjs`): ledges are solid, stairs are the only way up.
//
// Read back from the layers alone: a plateau (or hole, any number of levels) is an 8-connected group
// of `ledges` pieces (on `objects`) and stairs (on `ground-decor`). Each must have a stair; every stair
// faces south, east or west (one facing north would go down away from the camera) and stands with the
// level above on its uphill side (its LANDING) and clear ground below on its downhill side (its
// APPROACH). Then the rule the whole illusion rests on, per stair, in pixels against the real
// colliders: with every stair blocked its landing and its approach are apart — and with the stairs
// open, its approach reaches its landing. Vertical cliffs (the sheet's `-cliffs` objects) are ledges
// like any other here, so a cliff is climbable only by its stairs too; and no cliff piece is a wall
// on a cliff top's north edge (checked once, from the sheet's keys).
// ─────────────────────────────────────────────────────────────────────────────
{
  const STAIR_STEP = { s: [0, 1], e: [1, 0], w: [-1, 0] };

  /** A flood over `map` with `extra` tiles solid: (seeds) => the tiles a player-sized box reaches from them. */
  const makeFlood = (map, rules, extra) => {
    const { width: W, height: H, tileSize: TS } = map;
    const pxW = W * TS;
    const pxH = H * TS;
    const blocked = new Uint8Array(pxW * pxH);
    const mark = (x, y, w, h) => {
      for (let py = Math.max(0, y); py < Math.min(pxH, y + h); py++) blocked.fill(1, py * pxW + Math.max(0, x), py * pxW + Math.min(pxW, x + w));
    };
    for (const layer of map.layers) {
      for (let i = 0; i < layer.data.length; i++) {
        const rule = rules.get(layer.data[i]);
        if (!rule) continue;
        if (rule === true) mark((i % W) * TS, Math.floor(i / W) * TS, TS, TS);
        else for (const box of rule) mark((i % W) * TS + box.x, Math.floor(i / W) * TS + box.y, box.width, box.height);
      }
    }
    for (const it of map.interactables ?? []) {
      if (THRESHOLD_TYPES.has(it.type) || it.type === 'area_exit') continue;
      const shaped = FRAME_COLLIDERS.get(it.sprites?.intact ?? INTERACTABLE_FRAMES[it.type]);
      if (shaped) for (const box of shaped) mark(it.x * TS + box.x, it.y * TS + box.y, box.width, box.height);
      else mark(it.x * TS, it.y * TS, TS, TS);
    }
    for (const i of extra) mark((i % W) * TS, Math.floor(i / W) * TS, TS, TS);
    const sumW = pxW + 1;
    const sum = new Int32Array(sumW * (pxH + 1));
    for (let y = 0; y < pxH; y++) {
      let rowSum = 0;
      for (let x = 0; x < pxW; x++) {
        rowSum += blocked[y * pxW + x];
        sum[(y + 1) * sumW + (x + 1)] = sum[y * sumW + (x + 1)] + rowSum;
      }
    }
    const boxClear = (x, y) => x >= 0 && y >= 0 && x + PLAYER_W <= pxW && y + PLAYER_H <= pxH
      && sum[(y + PLAYER_H) * sumW + x + PLAYER_W] - sum[y * sumW + x + PLAYER_W] - sum[(y + PLAYER_H) * sumW + x] + sum[y * sumW + x] === 0;
    const cols = Math.ceil(pxW / PROBE_STEP);
    return (seeds) => {
    const seen = new Uint8Array(cols * Math.ceil(pxH / PROBE_STEP));
    const queue = [];
    for (const t of seeds) {
      const sx = (t % W) * TS + Math.floor((TS - PLAYER_W) / 2);
      const sy = Math.floor(t / W) * TS + Math.floor((TS - PLAYER_H) / 2);
      queue.push(sx - (sx % PROBE_STEP), sy - (sy % PROBE_STEP));
    }
    const reached = new Set();
    for (let q = 0; q < queue.length; q += 2) {
      const x = queue[q];
      const y = queue[q + 1];
      reached.add(Math.floor((y + PLAYER_H / 2) / TS) * W + Math.floor((x + PLAYER_W / 2) / TS));
      for (const [dx, dy] of [[PROBE_STEP, 0], [-PROBE_STEP, 0], [0, PROBE_STEP], [0, -PROBE_STEP]]) {
        const k = ((y + dy) / PROBE_STEP) * cols + (x + dx) / PROBE_STEP;
        if (!boxClear(x + dx, y + dy) || seen[k]) continue;
        seen[k] = 1;
        queue.push(x + dx, y + dy);
      }
    }
    return reached;
    };
  };

  let plateauProblems = 0;
  const plateauSummary = [];
  const report = (file, problem) => {
    if (plateauProblems < 10) console.log(`${file}: ${problem}`);
    plateauProblems++;
  };
  // Vertical cliffs face south and to the sides only: from the sheet's own keys, a cliff piece on the
  // plain north edge of a cliff top (the top either side of it and south of all three, lower open ground
  // north) is the grass rim — walk-behind, its box starting below the cell's top — never wall.
  {
    const keys = JSON.parse(readFileSync(join(GAME_ROOT, '.claude', 'tools', 'art', 'world', 'terrain', 'ledges', 'outdoor', 'ledges.keys.json'), 'utf-8'));
    const win = keys.cliffWindow;
    for (const tiles of Object.values(keys.materials)) {
      for (const tile of tiles) {
        for (const k of tile.cliffKeys ?? []) {
          const [lv, fl] = k.split(':');
          const at = (dx, dy) => (win.up + dy) * win.width + (win.width - 1) / 2 + dx;
          const c = at(0, 0);
          if (fl[c] === '.') continue;
          const edge = [-1, 0, 1].every((dx) => lv[at(dx, 0)] === lv[c] && fl[at(dx, 0)] !== '.' && lv[at(dx, -1)] < lv[c] && fl[at(dx, -1)] === '.'
            && lv[at(dx, 1)] === lv[c]);      // and nothing else in the cell: the top runs on south of it
          const solid = LEDGES.solidOf.get(tile.gid);
          if (edge && solid && [solid].flat().some((b) => b.y === 0)) report('ledges.keys.json', `cliff piece ${tile.name} draws a north-facing wall (key ${k})`);
        }
      }
    }
  }
  for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f)).sort()) {
    const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
    const { width: W, height: H } = map;
    const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));
    const objects = layers['objects'];
    const decor = layers['ground-decor'];
    const ledge = new Set();
    const stairOf = new Map();          // tile -> facing
    for (const l of map.layers) {
      for (let i = 0; i < l.data.length; i++) {
        const gid = l.data[i];
        if (!LEDGES.gids.has(gid)) continue;
        const facing = LEDGES.stairFacing.get(gid);
        if (facing && l.name !== 'ground-decor') report(file, `a stair piece on ${l.name} at ${i % W},${Math.floor(i / W)}`);
        if (!facing && l.name !== 'objects') report(file, `a ledge piece on ${l.name} at ${i % W},${Math.floor(i / W)}`);
        if (facing) stairOf.set(i, facing);
        else ledge.add(i);
      }
    }
    if (!ledge.size && !stairOf.size) continue;
    const cliffTiles = [...ledge].filter((i) => LEDGES.cliffGids.has(objects[i])).length;
    for (const sheet of new Set([...[...ledge].map((i) => objects[i]), ...[...stairOf.keys()].map((i) => decor[i])].map((g) => LEDGES.sheetOf.get(g)))) {
      if (!(map.tilesets ?? []).includes(sheet)) report(file, `places ledges but does not list the ${sheet} tileset`);
    }
    // Stairs: south, east or west only. A stair is a COLUMN of stair tiles down its facing — one tile,
    // or for a south stair climbing a stacked cliff one per level — with the top behind its first tile
    // (its LANDING) and clear ground past its last (its APPROACH).
    const stairs = [];
    for (const [i, facing] of stairOf) {
      if (!STAIR_STEP[facing]) { report(file, `a ${facing}-facing stair at ${i % W},${Math.floor(i / W)}: only south, east and west stairs exist`); continue; }
      const [dx, dy] = STAIR_STEP[facing];
      const step = dy * W + dx;
      if (stairOf.get(i - step) === facing) continue;          // not the column's first tile
      let last = i;
      while (stairOf.get(last + step) === facing) last += step;
      const x = i % W;
      const y = Math.floor(i / W);
      const landing = i - step;
      const approach = last + step;
      if (ledge.has(landing)) report(file, `the stair at ${x},${y} has a ledge, not the top, behind it`);
      if (objects[approach] !== 0 || stairOf.has(approach)) report(file, `the stair at ${x},${y} has no clear ground in front of it`);
      stairs.push({ i, facing, landing, approach });
    }
    // Plateaus (and holes): 8-connected groups of ledge and stair tiles; every one has a stair.
    const group = new Map();
    let groups = 0;
    for (const start of [...ledge, ...stairOf.keys()]) {
      if (group.has(start)) continue;
      const queue = [start];
      group.set(start, groups);
      for (let q = 0; q < queue.length; q++) {
        const t = queue[q];
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = (t % W) + dx;
            const ny = Math.floor(t / W) + dy;
            const n = ny * W + nx;
            if (nx < 0 || ny < 0 || nx >= W || ny >= H || group.has(n) || !(ledge.has(n) || stairOf.has(n))) continue;
            group.set(n, groups);
            queue.push(n);
          }
        }
      }
      groups++;
    }
    for (let g = 0; g < groups; g++) {
      if (!stairs.some((s) => group.get(s.i) === g)) report(file, `a plateau (at ${[...group].find(([, v]) => v === g)[0] % W},…) has no stair`);
    }
    // Stair-only access, in pixels, per stair: with every stair blocked, its top and its foot are
    // apart — so it is the way between them (on a terrace one stair's landing is another's approach,
    // which is why this is per stair, not per plateau) — and with the stairs open, it climbs.
    const blockedFlood = makeFlood(map, colliderRules, [...stairOf.keys()]);
    const openFlood = makeFlood(map, colliderRules, []);
    const regionOf = new Map();
    const region = (flood, seed, tag) => {
      const k = `${tag}:${seed}`;
      if (!regionOf.has(k)) regionOf.set(k, flood([seed]));
      return regionOf.get(k);
    };
    for (const s of stairs) {
      const x = s.i % W;
      const y = Math.floor(s.i / W);
      if (region(blockedFlood, s.landing, 'b').has(s.approach)) report(file, `the stair at ${x},${y}: its top and foot meet without it — climbable without a stair`);
      if (!region(openFlood, s.approach, 'o').has(s.landing)) report(file, `the stair at ${x},${y} cannot be climbed`);
    }
    plateauSummary.push(`  ${file.replace('.json', '')}: ${groups} plateau(s), stairs ${[...new Set(stairs.map((s) => s.facing))].join('/')} `
      + `(${stairs.length} stairs, ${stairOf.size} stair tiles), ${ledge.size} ledge tiles`
      + `${cliffTiles ? ` (${cliffTiles} of them cliff)` : ''}`);
  }
  if (plateauProblems > 0) {
    console.log(`\n${plateauProblems} plateau problem(s).`);
    process.exit(1);
  }
  console.log(`Every plateau has a south, east or west stair and can be climbed only by its stairs:\n${plateauSummary.join('\n') || '  (no plateaus)'}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Sunken water — ponds below the ground round them, behind a bank (`lib/sunken-water.mjs`).
//
// Read back from the layers: a sunken pond is a 4-connected body of water with `water-ledges` pieces
// round it (on `objects`, the sheet in the map's tilesets). Every one of its cells is a FULL water tile —
// solid all over, so it is never entered from the bank and no ragged edge lies under a piece — and,
// for one kind and one shore ground, every cell it draws into holds exactly the piece of its key (so
// the art is the model's, nothing missing or stray). From the sheet's keys: no piece on a plain south
// shore — the bank facing away from the camera — is solid from its top (it is the frayed edge only,
// walk-behind). Only the chunk's own ponds sink, never the world's lakes and rivers (which run on past
// the chunk's border): no pond with banks comes within reach of the map's edge. A river chunk has no
// ponds, so its river and ford are untouched.
// ─────────────────────────────────────────────────────────────────────────────
{
  let problems = 0;
  const summary = [];
  const report = (file, problem) => {
    if (problems < 10) console.log(`${file}: ${problem}`);
    problems++;
  };
  {
    const KR = (BANKS.keys.keyWindow - 1) / 2;
    for (const tiles of Object.values(BANKS.keys.shores)) {
      for (const tile of tiles) {
        for (const k of tile.keys) {
          const [kind, w] = k.split(':');
          const up = BANKS.keys.kinds[kind].rows ? BANKS.keys.cliffWindow.up : KR;
          const at = (dx, dy) => w[(up + dy) * (2 * KR + 1) + KR + dx];
          const southShore = [-1, 0, 1].every((dx) => at(dx, -1) === '~' && at(dx, 0) === '.' && at(dx, 1) === '.');
          const solid = BANKS.solidOf.get(tile.gid);
          if (southShore && solid && [solid].flat().some((b) => b.y === 0)) report(`${BANKS.name}.keys.json`, `${tile.name} draws a north-facing bank (key ${k})`);
        }
      }
    }
  }
  for (const file of readdirSync(MAPS_DIR).filter((f) => OVERWORLD_PATTERN.test(f)).sort()) {
    const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
    const { width: W, height: H } = map;
    const layers = Object.fromEntries(map.layers.map((l) => [l.name, l.data]));
    const banks = new Set();
    for (const l of map.layers) {
      for (let i = 0; i < l.data.length; i++) {
        if (!BANKS.gids.has(l.data[i])) continue;
        if (l.name !== 'objects') report(file, `a bank piece on ${l.name} at ${i % W},${Math.floor(i / W)}`);
        banks.add(i);
      }
    }
    if (!banks.size) continue;
    if (!map.tilesets.includes(BANKS.name)) report(file, `has bank pieces but no ${BANKS.name} tileset`);
    const overlay = layers['ground-overlay'];
    const wet = (x, y) => x >= 0 && y >= 0 && x < W && y < H && materialOf(overlay[y * W + x]) === 'water';
    const seen = new Set();
    const accounted = new Set();
    const kinds = [];
    for (let i0 = 0; i0 < W * H; i0++) {
      if (seen.has(i0) || !wet(i0 % W, Math.floor(i0 / W))) continue;
      const water = new Set();
      const cells = [];
      const todo = [i0];
      seen.add(i0);
      while (todo.length) {
        const i = todo.pop();
        const x = i % W;
        const y = Math.floor(i / W);
        water.add(`${x},${y}`);
        cells.push([x, y]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const j = (y + dy) * W + x + dx;
          if (wet(x + dx, y + dy) && !seen.has(j)) { seen.add(j); todo.push(j); }
        }
      }
      const ring = sunkenKeyedCells(water);
      if (!ring.some(([x, y]) => banks.has(y * W + x))) continue;
      const where = `the sunken pond at ${cells[0][0]},${cells[0][1]}`;
      const reach = BANKS.keys.cliffWindow.up + 1;
      if (cells.some(([x, y]) => x < reach || y < reach || x >= W - reach || y >= H - reach)) report(file, `${where} reaches the map's edge`);
      for (const [x, y] of cells) {
        if (colliderRules.get(overlay[y * W + x]) !== true) report(file, `${where}: ${x},${y} is not a full, solid water tile`);
      }
      const placedAt = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? layers.objects[y * W + x] : -1);
      const fit = Object.keys(BANKS.keys.kinds).flatMap((kind) => Object.keys(BANKS.byKey).map((shore) => [kind, shore]))
        .find(([kind, shore]) => ring.every(([x, y]) => {
          const k = waterKey(water, kind, x, y);
          const want = BANKS.empty.has(k) ? 0 : BANKS.byKey[shore].get(k);
          return want !== undefined && placedAt(x, y) === want;
        }));
      if (!fit) report(file, `${where}: its bank pieces are not the pieces of its shape (any kind, any shore)`);
      else kinds.push(`${cells.length}-cell ${fit[0]} on ${fit[1]}`);
      for (const [x, y] of ring) accounted.add(y * W + x);
    }
    for (const i of banks) if (!accounted.has(i)) report(file, `a bank piece at ${i % W},${Math.floor(i / W)} belongs to no pond`);
    summary.push(`  ${file.replace('.json', '')}: ${kinds.join('; ')}`);
  }
  if (problems > 0) {
    console.log(`\n${problems} sunken water problem(s).`);
    process.exit(1);
  }
  console.log(`Every sunken pond is full, solid water drawn with exactly its shape's bank pieces:\n${summary.join('\n') || '  (no sunken ponds)'}`);
}

// ─────────────────────────────────────────────────────────────────────────────
// Wall decals: a `wall-decor` cell must sit on the wall piece the decal was drawn for (its `base`).
// ─────────────────────────────────────────────────────────────────────────────
{
  const staticDir = join(OBJECTS_DIR, 'static');
  const tileByGid = new Map();
  for (const f of readdirSync(staticDir).filter((n) => /^(indoor-rooms-.*|wall-decals)\.json$/.test(n))) {
    const sheet = JSON.parse(readFileSync(join(staticDir, f), 'utf-8'));
    for (const t of Object.values(Object.values(sheet.objects)[0].tiles)) tileByGid.set(t.gid, t);
  }
  let decalProblems = 0;
  let decalCells = 0;
  for (const file of readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('world-minimap'))) {
    const map = JSON.parse(readFileSync(join(MAPS_DIR, file), 'utf-8'));
    const decals = map.layers.find((l) => l.name === 'wall-decor');
    if (!decals) continue;
    const structures = map.layers.find((l) => l.name === 'structures').data;
    decals.data.forEach((gid, i) => {
      if (!gid) return;
      decalCells++;
      const decal = tileByGid.get(gid);
      const wall = tileByGid.get(structures[i]);
      if (!decal?.base || !wall || decal.base !== wall.name) {
        if (decalProblems++ < 10) console.log(`${file}: wall decal ${decal?.name ?? gid} at ${i % map.width},${Math.floor(i / map.width)} is not on its ${decal?.base ?? 'base'} wall (${wall?.name ?? 'nothing'})`);
      }
    });
  }
  if (decalProblems > 0) {
    console.log(`\n${decalProblems} wall decal problem(s).`);
    process.exit(1);
  }
  console.log(`Every wall decal sits on the wall piece it was drawn for (${decalCells} decal cell(s)).`);
}
