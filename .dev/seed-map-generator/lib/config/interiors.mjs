// `CONFIG.interiors`, `CONFIG.interiorMaterials` — the indoor maps, shared by every building interior.

import { Region } from '../vocabulary.mjs';
import { STAIR_TYPES, stairShape } from '../stairs.mjs';

/** A level style's stair frames: the classic three, plus every floor stair shape's `stairs-<kind>-<facing><length>-<style>`. */
function styleStairs(style) {
  const shapes = [...STAIR_TYPES.down, ...STAIR_TYPES.up].filter((t) => t !== 'stairs_down_n2');
  return {
    stairs_down: `stairs-down-${style}`, stairs_up: `stairs-up-${style}`, stairs_down_n2: `stairs-down-${style}`,
    ...Object.fromEntries(shapes.map((t) => [t, `stairs-${t.slice('stairs_'.length).replace('_', '-')}-${style}`])),
  };
}

// Indoor rooms — the interiors behind building doors.
//
// A room is a floor rectangle inside a closed wall perimeter, with a door back to its parent and
// sometimes one deeper in, so the graph of overworld chunk -> building -> room -> nested room is
// exercised end to end. The perimeter is uniform and there is no interior subdivision yet.

export const interiors = {
  size: { min: 10, max: 16 },

  // The wall perimeter — see `paintRoomPerimeter` and `INDOOR_WALLS`.
  perimeter: {
    // Floor tiles that must survive INSIDE the ring. The ring eats the outermost row and column
    // on all four sides, so a rolled size of N leaves an N-2 interior — and that interior still
    // has to hold two doors `doorSpacing` apart on the north run plus a spawn point clear of
    // them. 6 is that floor with a tile to spare; below it a room can roll small enough that a
    // door lands on a corner piece, where a wall tile would bury it.
    minInteriorSpan: 6,

    // A wall's sage side lives INSIDE its own cell (cap at y0-5, face at y6-15), so one row is a
    // complete wall with height. The NORTH wall may stand one row taller — `tallNorthWallChance`
    // that a room stacks an `INDOOR_FACES.END` row under it, as the reference room does. Two tiles
    // is the most any interior wall gets: taller and it hides the player walking behind it.
    //
    // The other three sides carry no depth variation: their only variation is the per-cell shading
    // roll on the side runs. A JOGGED perimeter would need a band that turns north and the
    // equivalent of the outdoor sheet's four `step_*` pieces, and this sheet has neither — see
    // `INDOOR_PIERS`. Room-to-room variety comes from the interior layout below instead.
    sideRunAltChance: 0.5,
    tallNorthWallChance: 0.5,
  },

  // INTERIOR LAYOUT — a hallway and the rooms either side of it.
  //
  // Built entirely from vertical PIERS, which is the one interior structure this sheet can express
  // cleanly and is exactly what the reference room does: a full-height wall broken by a gap, so
  // the two sides stay connected through it. Two piers give a corridor down the middle with a room
  // on each side; one gives a single partition.
  layout: {
    // Rooms narrow enough that a corridor plus a room either side would leave slivers get one
    // partition instead. Two piers need: floor, pier, corridor, pier, floor.
    minWidthForHallway: 13,
    corridorWidth: { min: 2, max: 3 },
    // Floor columns that must survive between a pier and the side wall, so a partition never
    // fences off a one-tile-wide strip.
    minSideRoomWidth: 3,
    // The passage through a pier. 2 is comfortable for a 12px-wide player; 1 would be a gap the
    // width of a single tile with wall either side, which snags.
    gapSize: { min: 2, max: 3 },
    // Rows the partitioned side room may be deep. Kept shallow so it reads as a room off the main
    // floor rather than as the room being halved — see `paintSideRoom`.
    sideRoomDepth: { min: 2, max: 3 },
    // The side room's partition stands as tall as the room's north wall (`perimeter.tallNorthWallChance`),
    // so a building's walls match. Piers already show a two-cell face at their open end.
    tallPartitions: true,
  },

  // Free-standing MASS walls — see `paintMasses` and `INDOOR_MASS`. Only in rooms at least
  // `minRoomWidth` wide whose north wall is tall (a mass's face is two cells): `chance` of one,
  // `secondChance` of another, each `width` cells across and `extraCapRows` deeper than the minimum
  // three rows, with `clearance` cells of open floor round it. `attempts` positions tried in all.
  masses: {
    chance: 0.35,
    secondChance: 0.25,
    minRoomWidth: 12,
    width: { min: 2, max: 4 },
    extraCapRows: { min: 0, max: 1 },
    // 1, as for a column: a one-tile ring is walkable, and the connectivity check backs it up. At 2
    // a pier layout almost never leaves a big enough patch of open floor.
    clearance: 1,
    attempts: 40,
  },

  // Free-standing columns — see `paintColumns`.
  columns: {
    count: { min: 0, max: 3 },
    // Open floor tiles that must surround a column on every side. 1 rather than 0 because a column
    // flush against a wall reads as a lump in it, and 1 rather than 2 because at 2 a typical room
    // has almost no qualifying cell left. Also what guarantees two columns are never adjacent, so
    // no pair can fence off a strip between them.
    clearance: 1,
  },

  // The DOORWAY threshold — the floor tile at the mouth of a passage through the perimeter, which is
  // how a room links to the one deeper in. It replaces what used to be a second south-facing door on
  // row 0: a threshold has no facing, so the passage can leave through the south wall OR either side
  // wall, and an east-west corridor can lead somewhere. See `openPerimeterPassage`.
  doorwayType: 'doorway',

  // Floor detail. 12% puts a wear mark on roughly one tile in eight, which reads as scattered
  // scuffing; at half the cells the marks land in a checker and read as a pattern instead.
  scuffChance: 0.12,
  // Total rooms across the whole world, counting nested ones. Building doors left over once it
  // is spent are sealed back up — see `attachBuildingInteriors`.
  // Sized for every chunk filling `maxPerMap` with room left for the nested ones.
  maxTotal: 120,
  // Interiors any ONE chunk may claim — one per building door, the rest sealed (a chunk's
  // `rooms[].maxInteriors` overrides it). This is what makes the global cap fair: chunks are
  // generated in order and drain the same budget, so without a per-map limit the first few
  // chunks took all of it — the last three got nothing and, because every depth-1 room is
  // queued before any nested one is processed, NO nested room was ever reached. Capping per
  // chunk leaves headroom for the deeper rooms.
  maxPerMap: 5,
  // Rolled kinds (`rollHouseKind`) a chunk holds at most one of, so its several buildings become
  // different places rather than two of the same shop. A building's explicit `interiorKind` keeps it.
  uniquePerMap: ['motel-office', 'kiosk', 'diner', 'gun-shop'],
  // Chance a room also holds a door to a DEEPER room, and how deep the chain may go.
  // Depth 1 is a room off the street; depth 2 is the back room behind it.
  nestedChance: 0.45,
  maxDepth: 2,
  // Doors open by themselves. A building's entrance is `boardedDoorType` instead with this chance:
  // smash it, or pry it with a crowbar.
  doorType: 'door',
  boardedDoorType: 'wooden_door',
  // The door in a turned building's side wall (`placeSheetBuilding`'s `side`): opens by itself, is never boarded, and its way
  // back out lands one tile off it, facing away (`sideArrival` in lib/interiors.mjs).
  sideDoorType: 'side_door',
  boardedDoorChance: 0.15,
  // Its own stream (as `interiorMaterials.seedSalt`), so rolling it moves nothing the shared `rng` draws.
  boardedDoorSeedSalt: 0xd00f,
  // Columns between the door back out and the door deeper in, so the two never touch.
  doorSpacing: 4,
  // MULTI-LEVEL: a level above or below a room is its own nested map one depth deeper, reached through
  // a vertical-link interactable instead of a wall door (`rollLevels` / `placeFloorLink` in
  // lib/interiors.mjs). A house kind's config block, or a `bunkerTemplates` entry, opts in with
  // `levels: [{ link, template | kind, zone?, chance?, name?, exitType?, backZone?, x?, style? }]`: `template` a
  // `bunkerTemplates` key, `kind` a house kind; `zone` the floorplan zone the link goes in (a floor
  // link falls back to any zone); `chance` (default 1); `name` appended to the room's name; `exitType`
  // overrides the child's way back (`links[].back`); `backZone` the child zone a floor exit goes in; `x` pins a
  // wall link's north-run column (a floorplan column, mirrored with the plan, or a plan key's name: `'level1X'`);
  // `windowless` (a house kind) no fake windows on the child's walls; `style` (`styles`) the stair
  // art both ends draw. `zone` may be a list, tried in order. A floor link may be pinned: `underLore` (a
  // decor) on the floor cell below that partition pin, `onStamp: { sheet, kind, cell: [col, row] }` on that
  // cell of a floor stamp; with nothing to pin to, the level is simply absent. A template's `minWidth` /
  // `minHeight` let it go below the usual room size (the service pit).
  // Each level draws one room from `maxTotal`; levels nest up to `maxDepth`.
  levels: {
    seedSalt: 0x1E7E1,
    maxDepth: 8,
    // `at`: 'floor', a free floor cell of the zone (the cell south of it is the arrival), or 'wall', a
    // slot cut through the zone's north run like a door. `back`: the child's exit type. `stairs` ('down' |
    // 'up'): a flight of floor stairs, whichever of its shapes fits (lib/stairs.mjs; a level's `stairShapes`,
    // e.g. ['n2', 'e1'], narrows them), the child's way back the paired flight — `type` / `back` then only name it.
    links: {
      trapdoor: { type: 'trapdoor', at: 'floor', back: 'ladder_up', name: 'Cellar' },
      hole: { type: 'floor_hole', at: 'floor', back: 'ladder_up', name: 'Below' },
      'stairs-down': { type: 'stairs_down', stairs: 'down', at: 'floor', back: 'stairs_up', name: 'Downstairs' },
      'stairs-up': { type: 'stairs_up', stairs: 'up', at: 'floor', back: 'stairs_down', name: 'Upstairs' },
      'ladder-up': { type: 'ladder_up', at: 'wall', back: 'ladder_hole', name: 'Loft' },
      // The indoor plank-floor ladder hole going DOWN (a loft's way back, used the other way), a ladder back up.
      'ladder-down': { type: 'ladder_hole', at: 'floor', back: 'ladder_up', name: 'Below' },
      'dirt-hole': { type: 'ladder_hole_dirt', at: 'floor', back: 'ladder_up', name: 'Below' },
      'grate-hole': { type: 'ladder_hole_grate', at: 'floor', back: 'ladder_up', name: 'Below' },
      // the bunker's riveted steel stairs: `stairs-down` in the `steel` style (a link's `style` is its levels' default)
      'bunker-stairs-down': { type: 'stairs_down', stairs: 'down', at: 'floor', back: 'stairs_up', name: 'Downstairs', style: 'steel' },
      // The vestibule's jammed-open blast door on to Level 1: an open threshold in the north-wall slot, both ways.
      'bunker-bulkhead': { type: 'doorway', at: 'wall', back: 'doorway', name: 'Level 1' },
      // The farmhouse kitchen's cellar door: an artless threshold on the floor at the foot of the
      // `cellar_door` decor (`underLore`), stairs back up.
      'cellar-door': { type: 'doorway', at: 'floor', back: 'stairs_up', name: 'Cellar' },
      // A pry-open wall vent (vent-links atlas) in the north-wall slot into the vent crawl network, a wall vent back out.
      'wall-vent': { type: 'wall_vent', at: 'wall', back: 'wall_vent', name: 'Vents' },
      // The mines' links down (mine-links atlas, config/mines.mjs): a grated ladder hole, a winze hatch, an ore-pass drop and a
      // rope tied off at a hole, each with the timber mine ladder back up in a north-wall slot.
      'mine-ladder-hole': { type: 'mine_ladder_hole', at: 'floor', back: 'mine_ladder_up', name: 'Below' },
      'mine-winze': { type: 'mine_winze_hatch', at: 'floor', back: 'mine_ladder_up', name: 'Below' },
      'mine-ore-pass': { type: 'mine_ore_pass', at: 'floor', back: 'mine_ladder_up', name: 'Below' },
      'mine-rope': { type: 'mine_rope_descent', at: 'floor', back: 'mine_ladder_up', name: 'Below' },
      // An adit's far end on into the galleries: an open threshold in the north-wall slot, both ways.
      'mine-drift': { type: 'doorway', at: 'wall', back: 'doorway', name: 'Galleries' },
    },
    // Exit types that sit on the floor rather than in the north wall, by the rows their art covers
    // (drawn up from the link's cell: the stair well's lower steps are the cell above).
    floorTypes: {
      trapdoor: 1, floor_hole: 1, stairs_down: 2, ladder_hole: 1, ladder_hole_dirt: 1, ladder_hole_grate: 1,
      mine_ladder_hole: 1, mine_winze_hatch: 1, mine_ore_pass: 1, mine_rope_descent: 1,
      // The floor stairs, every shape; their cells come from lib/stairs.mjs `stairFootprint`, not this count.
      ...Object.fromEntries([...STAIR_TYPES.down, ...STAIR_TYPES.up].map((t) => [t, stairShape(t).length])),
    },
    // Wall-slot types drawn two cells tall (`tileHeight: 2`: the mine ladder, the cage gate): a network stands the link on
    // its slot's lower cell, the art up over both (lib/networks.mjs `wallLink`).
    tallWallTypes: ['mine_ladder_up', 'mine_cage_gate'],
    // A level's `style`: the stair frames (vertical-links atlas) its link and the child's way back draw,
    // as a per-instance `sprites` override; absent, the wooden stairs.
    styles: {
      stone: styleStairs('stone'),
      concrete: styleStairs('concrete'),
      steel: styleStairs('steel'),
    },
  },
};

// Interior wall materials — the `indoor-rooms-<material>` sheets from .claude/tools/art/world/structures/interior-walls,
// each the grayscale `indoor-rooms` layout re-skinned (piece k at firstgid + k, k = gid - 4201) plus
// baked DECOR variants of face pieces, by name (`wall_run_north_<decor>`). A room is painted in the
// template's gids and moved onto its material as its LAST pass (`skinInteriorWalls`), so no other
// pass needs to know materials exist.
//
// One material per BUILDING: rolled from the chunk's `rooms[].interiorWalls` if it has one, else its
// region's weights here, and inherited by every room nested behind it. `decor` is the chance a
// plain north-run cell (perimeter or partition) takes a decor variant, then which one; a material
// listed in `windowless` never rolls a `window_*` (no fake windows in a sewer or a bunker).
export const interiorMaterials = {
  seedSalt: 0x1D00,
  // WALL SHAPES (.claude/tools/art/world/structures/interior-walls `shapes/`, lib/wall-shapes.mjs): a room of one of these materials may
  // draw its walls in a shaped variant of the sheet, picked by weight (`flat-90` is the plain sheet). Only caves, mines,
  // sewers and catacombs roll one; every other room stays flat. `decals`: the only shapes that carry baked decor,
  // lore pins or decals (the rest are too bumpy for a flat overlay to read), so a room that needs decor rolls from these.
  // NIBBLE walls (lib/nibble-walls.mjs, .claude/tools/art/world/structures/interior-walls/smoothing): a mass-wall room with a baked patch steps its wall
  // corners in 8px instead of 16px with probability `chance` (own stream); `bevel` is the share of those that also chamfer the
  // steps with a lit/shaded rim. Such a room draws its walls flat, with no shape.
  nibble: { seedSalt: 0x71B1, chance: 0.6, bevel: 0.6, chanceByRoom: { '012-001_room': 1 }, bevelByRoom: { '012-001_room': 1 } },
  shapes: {
    seedSalt: 0x5A9E,
    decals: ['flat-90', 'rough-damaged'],
    // Lore pins that are scenery, not clues: on a shape without decor they are dropped, never forcing the room flat.
    optionalLore: ['mine_warning_sign', 'ore_vein', 'ore_vein_glint', 'water_seep', 'timber_frame'],
    // The chance a plain run cell takes one of its variants instead (split evenly between them).
    variantChance: 0.67,
    byMaterial: {
      'mine-rock': { 'flat-90': 0.1, 'rounded-top': 0.1, 'rough-damaged': 0.25, 'bumpy-varying': 0.25, 'rocky-low-poly': 0.3 },
      'mine-wet-rock': { 'flat-90': 0.1, 'rounded-top': 0.1, 'rough-damaged': 0.25, 'bumpy-varying': 0.25, 'rocky-low-poly': 0.3 },
      'mine-crystal': { 'flat-90': 0.1, 'rounded-top': 0.1, 'rough-damaged': 0.25, 'bumpy-varying': 0.25, 'rocky-low-poly': 0.3 },
      'tunnel-rock': { 'flat-90': 0.1, 'rounded-top': 0.1, 'rough-damaged': 0.25, 'bumpy-varying': 0.25, 'rocky-low-poly': 0.3 },
      'shored-earth': { 'flat-90': 0.2, 'rounded-top': 0.1, 'rough-damaged': 0.3, 'bumpy-varying': 0.2, 'rocky-low-poly': 0.2 },
      'ossuary-bone': { 'flat-90': 0.2, 'rounded-top': 0.1, 'rough-damaged': 0.3, 'bumpy-varying': 0.2, 'rocky-low-poly': 0.2 },
      'sewer-brick': { 'flat-90': 0.25, 'rounded-top': 0.15, 'bevel-chamfer': 0.3, 'rough-damaged': 0.3 },
      'sewer-brick-arch': { 'flat-90': 0.25, 'rounded-top': 0.15, 'bevel-chamfer': 0.3, 'rough-damaged': 0.3 },
      'crypt-stone': { 'flat-90': 0.2, 'rounded-top': 0.15, 'bevel-chamfer': 0.25, 'rough-damaged': 0.4 },
      stone: { 'flat-90': 0.2, 'rounded-top': 0.15, 'bevel-chamfer': 0.25, 'rough-damaged': 0.4 },
    },
  },
  byRegion: {
    [Region.FOREST]: { 'wood-panel': 0.45, drywall: 0.3, wallpaper: 0.25 },
    [Region.DOWNTOWN]: { drywall: 0.35, wallpaper: 0.2, cinderblock: 0.25, clinical: 0.1, concrete: 0.1 },
    [Region.SWAMP]: { 'wood-panel': 0.5, cinderblock: 0.3, stone: 0.2 },
  },
  fallback: { drywall: 1 },
  // `byMaterial` multiplies a kind's weight in that material (a bunker grows pipes, not posters).
  // Lore kinds — calendar, wall map, blood symbol — stay rare: they are plot clues, and clues
  // everywhere stop reading as clues.
  decor: {
    chance: 0.22,
    kinds: {
      window_curtain: 0.25, window_boarded: 0.25, window_dark: 0.15, poster: 0.15, vent: 0.1, stain: 0.1,
      pipe: 0.06, crack: 0.1, calendar: 0.02, wall_map: 0.02, blood_symbol: 0.03,
    },
    byMaterial: {
      concrete: { pipe: 4, vent: 2, crack: 2 },
      steel: { pipe: 4, vent: 2 },
      'bunker-steel': { pipe: 4, vent: 2 },
      'duct-steel': { poster: 0, calendar: 0, wall_map: 0, pipe: 0, crack: 0, vent: 3, stain: 2 },
      'bunker-concrete': { pipe: 3, vent: 2, crack: 2 },
      'tunnel-rock': { pipe: 3, crack: 2, stain: 2, vent: 0.5 },
      'sewer-brick': { pipe: 5, stain: 3, crack: 2 },
      'sewer-brick-arch': { pipe: 4, stain: 3, crack: 2, poster: 0.3 },
      cinderblock: { pipe: 2 },
      stone: { crack: 3, blood_symbol: 3 },
      'shored-earth': { stain: 3, pipe: 0, crack: 0, vent: 0.5 },
      'mine-rock': { stain: 2, crack: 2, pipe: 0, vent: 0, poster: 0 },
    },
    // A tall north wall's lower face row: the chance it takes its own low decor, and which. A pipe
    // is never rolled here — it only ever continues one coming down from the run above.
    lowChance: 0.15,
    lowKinds: { vent: 0.5, crack: 0.5 },
    // Run decor that carries on down into that face row (its `face_end_<kind>` tile): the pipe, and
    // the church's two-cell lancet windows, the motor pool's tall chain hoists and roll-up bay doors, the
    // fire station's turnout gear (bunker pants and boots under the coats), the command building's
    // briefing map and records-room research board, the pipe run's end drops (`decor.runs` ends), the experiment
    // labs' containment viewing windows and biomass creep, the sewers' grate gates, outfall pipe and rusted rungs.
    continueDown: ['pipe', 'stained_glass_tall', 'stained_glass_tall_shattered', 'stained_glass_tall_haunted', 'stained_glass_tall_haunted_shattered', 'wallpaper_torn', 'wall_chains', 'wax_drip_wall', 'ossuary_wall', 'hoist_chain_tall', 'hoist_chain_tall_hook',
      'rollup_door_tall_west', 'rollup_door_tall', 'rollup_door_tall_east', 'arch_rib', 'turnout_hooks', 'turnout_hooks_empty',
      'briefing_map_west', 'briefing_map', 'briefing_map_east', 'briefing_map_torn_west', 'briefing_map_torn', 'briefing_map_torn_east',
      'classified_board', 'classified_board_torn', 'pipe_run_west', 'pipe_run_east', 'pipe_run_single',
      'hanging_tackle', 'hanging_tackle_empty', 'fork_rack', 'fork_rack_empty', 'feed_chute',
      'blast_door_west', 'blast_door', 'blast_door_east', 'blast_door_dented_west', 'blast_door_dented', 'blast_door_dented_east',
      'blast_door_lockdown', 'freight_elevator', 'stair_rail_wall', 'stairwell_photo_row',
      'zombie_design_west', 'zombie_design', 'zombie_design_east', 'zombie_design_torn_west', 'zombie_design_torn', 'zombie_design_torn_east',
      'brain_diagram', 'brain_diagram_torn',
      'pipe_run_sludge_west', 'pipe_run_sludge_east', 'pipe_run_sludge_single', 'catwalk_ladder',
      'containment_window', 'containment_window_cracked', 'containment_window_breached', 'biomass_creep',
      'timber_support', 'timber_support_broken',
      'grate_gate', 'grate_gate_locked', 'grate_gate_pried', 'outfall_pipe', 'rusted_rungs',
      'tentacle_burst_large', 'biomass_corner_west', 'biomass_corner_east', 'ooze_drip', 'vein_spread'],
    // A network face START decor that carries on down the face END under it (`mass_face_start*_<k>` -> `face_end*_<k>`).
    continueDownMass: ['bulkhead_frame', 'stained_glass_tall', 'stained_glass_tall_shattered', 'stained_glass_tall_haunted', 'stained_glass_tall_haunted_shattered', 'wallpaper_torn', 'wall_chains', 'wax_drip_wall', 'ossuary_wall', 'biomass_creep', 'timber_support', 'timber_support_broken', 'timber_frame', 'pipe_run_sludge_west', 'pipe_run_sludge_east', 'pipe_run_sludge_single', 'duct_seam',
      'grate_gate', 'grate_gate_locked', 'grate_gate_pried', 'grate_gate_open', 'drip_pipe', 'outfall_pipe', 'rusted_rungs',
      'tentacle_burst_large', 'biomass_corner', 'ooze_drip', 'vein_spread',
      'boss_door_west', 'boss_door', 'boss_door_east', 'boss_door_half_west', 'boss_door_half', 'boss_door_half_east', 'boss_door_open',
      'vein_radiate', 'vein_radiate_awakened'],
  },
  // Chance a cell left plain is drawn as its weathered twin instead (`indoor-rooms-<material>` rows
  // 20-29), to break up long runs of one piece — walls, and (lower, or the floor reads dirty) floors.
  weathered: 0.2,
  weatheredFloor: 0.1,
  windowless: ['concrete', 'steel', 'sewer-brick', 'sewer-brick-arch', 'shored-earth', 'bunker-steel', 'bunker-concrete', 'mine-rock', 'duct-steel', 'tunnel-rock', 'bunker-infested'],
  // See-through walls carry no decor at all: a poster on cage bars or a glass pane reads as a bug.
  noDecor: ['cage', 'glass'],
  // Per ROOM material, the chance a room builds its interior partitions (piers, the side room's
  // wall) in another material — a cell block's bars, a lab's observation glass
  // (`rollPartitionMaterials`). One partition material per room; then each partition takes it with
  // `partitionShare`, at least one always. Chances, not weights: what they leave over is the room
  // not mixing. A material absent here never mixes.
  partitions: {
    concrete: { cage: 0.2, glass: 0.05 },
    steel: { cage: 0.2, glass: 0.15 },
    'bunker-steel': { cage: 0.2, glass: 0.1 },
    'bunker-concrete': { cage: 0.15, glass: 0.1 },
    cinderblock: { cage: 0.15, glass: 0.05 },
    clinical: { glass: 0.3, cage: 0.03 },
    drywall: { glass: 0.06 },
    stone: { cage: 0.12 },
  },
  partitionShare: 0.5,
};

// `CONFIG.interiorLedges` — half-height indoor ledges (lib/indoor-ledges.mjs, the `indoor-ledges-<material>` sheets
// of .claude/tools/art/world/terrain/ledges/indoor): raised platforms, indents, liquid pools, cliff pits. Conservative: one or two
// per eligible room. A room is eligible by its house kind (`kinds`), else, outside houses, by its material and open
// floor (`large`). Its own stream, so rolling it moves nothing else.
export const interiorLedges = {
  seedSalt: 0x1ED6E,
  attempts: 80,
  // Plain floor kept round every cell a placement draws into (so a ledge stands two cells clear of any wall).
  margin: 1,
  defaultMaterial: 'drywall',
  facings: ['s', 'e', 'w'],
  stairLength: [2, 3],
  // Corner styles, weighted; a material only rolls the ones its sheet ships.
  styles: { square: 3, chamfer: 1.5, round: 1, bevel: 1.5, rough: 1.5 },
  liquid: { water: 1 },
  // Chance a tall drop (pit, bay, block) takes the waist-high safety railing along its edges; per room as `railChance`.
  railChance: 0.5,
  shapes: {
    elevation: { size: { w: [4, 7], h: [3, 5] }, cutChance: 0.3, twoLevelChance: 0.35 },
    indent: { size: { w: [4, 7], h: [3, 5] }, cutChance: 0.3, twoLevelChance: 0.25 },
    pool: { size: { w: [3, 6], h: [3, 4] }, cutChance: 0.2 },
    pit: { size: { w: [3, 5], h: [3, 4] }, rows: [1, 2] },
    bay: { size: { w: [4, 6], h: [3, 4] }, rows: [1, 1] },
    block: { size: { w: [4, 7], h: [3, 4] }, rows: [1, 1] },
    // A network tunnel's section raised wall to wall, a stair each end (`placeStep`). Raised only: a sunk one's faces
    // would lie under the tunnel's north wall, leaving nothing but its stairs to see.
    step: { length: [3, 6], raiseChance: 1 },
  },
  kinds: {
    warehouse: { chance: 0.7, railChance: 0.85, count: { min: 1, max: 2 }, placements: { elevation: 3, indent: 1.5, pit: 0.7, bay: 0.8, block: 1.2 } },
    factory: { chance: 0.7, railChance: 0.85, count: { min: 1, max: 2 }, placements: { elevation: 2, indent: 2, pool: 1, pit: 0.5, block: 1 }, liquid: { water: 1, 'radioactive-sludge': 0.6 } },
    'power-plant': { chance: 0.8, railChance: 0.9, count: { min: 1, max: 2 }, placements: { pool: 3, indent: 1, elevation: 1 }, liquid: { 'radioactive-sludge': 1 } },
  },
  // Network levels, by `spec.network`: their open chambers (lib/networks.mjs).
  networks: {
    sewers: { chance: 0.6, count: { min: 1, max: 2 }, placements: { step: 3, pool: 2, indent: 1, pit: 0.5 }, liquid: { 'sewer-sludge': 1 } },
    'sewers-main': { chance: 0.6, count: { min: 1, max: 2 }, placements: { step: 3, pool: 2, indent: 1, pit: 0.6 }, liquid: { 'sewer-sludge': 1 } },
    'power-plant-galleries': { chance: 0.6, count: { min: 1, max: 2 }, placements: { step: 3, pool: 2, elevation: 1, block: 0.6 }, liquid: { 'radioactive-sludge': 1 } },
    'sludge-galleries': { chance: 0.6, count: { min: 1, max: 2 }, placements: { step: 3, pool: 2, pit: 1, indent: 0.6 }, liquid: { 'radioactive-sludge': 1 } },
    'bunker-l1': { chance: 0.5, count: { min: 1, max: 1 }, placements: { step: 3, elevation: 2, indent: 1, block: 1 } },
    'lab-l2': { chance: 0.4, count: { min: 1, max: 1 }, placements: { step: 3, elevation: 1, indent: 1 } },
    mine: { chance: 0.6, count: { min: 1, max: 2 }, placements: { step: 3, indent: 1.5, bay: 1.2, pit: 1, pool: 0.6 }, liquid: { water: 1 } },
    'mine-deep': { chance: 0.6, count: { min: 1, max: 2 }, placements: { step: 3, pit: 1.5, bay: 1, pool: 0.8 }, liquid: { water: 1 } },
    'mines-galleries': { chance: 0.6, count: { min: 1, max: 2 }, placements: { step: 3, indent: 1.5, bay: 1.2, pit: 1, block: 0.5 }, liquid: { water: 1 } },
    'mines-workings': { chance: 0.6, count: { min: 1, max: 2 }, placements: { step: 3, bay: 1.5, pit: 1.2, indent: 1, block: 0.6 } },
    'mines-flooded': { chance: 0.7, count: { min: 1, max: 2 }, placements: { step: 3, pool: 2.5, indent: 0.8 }, liquid: { water: 1 } },
    'mines-motherlode': { chance: 0.5, count: { min: 1, max: 1 }, placements: { step: 3, pit: 1, bay: 1 } },
  },
  large: {
    materials: ['concrete', 'bunker-concrete', 'bunker-steel', 'steel', 'corrugated', 'military-block', 'mine-rock', 'sewer-brick', 'sewer-brick-arch'],
    minFloorCells: 150,
    chance: 0.35,
    count: { min: 1, max: 1 },
    placements: { elevation: 2, indent: 2, pool: 0.6 },
    liquid: { water: 1, 'sewer-sludge': 0.6 },
  },
};
