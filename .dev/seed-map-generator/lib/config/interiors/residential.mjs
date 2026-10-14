// Building interiors — houses, farmhouse, trailer, cabin, ranger station, basement.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

/**
 * THE shared house wall set (.claude/tools/art/world/structures/interior-walls): the wall materials per house zone, as
 * weights — 90s wallpapers and painted drywall in the living spaces, plain drywall and tile in the
 * kitchen and bathroom. Reused by every house-like interior (`CONFIG.houseInteriors.walls`).
 */
const HOUSE_WALL_SET = {
  living: { wallpaper: 0.3, 'wallpaper-floral': 0.3, 'wallpaper-trellis': 0.15, 'drywall-painted': 0.15, 'wood-panel': 0.1 },
  bedroom: { 'wallpaper-floral': 0.35, wallpaper: 0.25, 'wallpaper-trellis': 0.2, 'drywall-painted': 0.2 },
  kitchen: { drywall: 0.4, 'drywall-painted': 0.35, 'wallpaper-trellis': 0.25 },
  bathroom: { clinical: 0.6, 'drywall-painted': 0.4 },
  hall: { drywall: 0.5, 'drywall-painted': 0.3, wallpaper: 0.2 },
};
/**
 * THE shared house floorplans (`CONFIG.houseInteriors.floorplans`): reused by the farmhouse
 * (`CONFIG.farmhouseInteriors`).
 */
const HOUSE_FLOORPLANS = [
  // Bedroom over bathroom west of a hall pier, living room over kitchen east of it.
  {
    name: 'split', width: 14, height: 10, exitX: 10,
    piers: [{ x: 6, gap: [3, 4] }],
    partitions: [{ row: 5, from: 'west', to: 3 }, { row: 5, from: 'east', to: 9 }],
    zones: {
      bedroom: { x: 1, y: 1, w: 5, h: 4 }, bathroom: { x: 1, y: 5, w: 5, h: 4 },
      living: { x: 7, y: 1, w: 6, h: 4 }, kitchen: { x: 7, y: 5, w: 6, h: 4 },
    },
  },
  // The small one: the same bones in 12 x 9.
  {
    name: 'compact', width: 12, height: 9, exitX: 8,
    piers: [{ x: 5, gap: [4, 5] }],
    partitions: [{ row: 4, from: 'west', to: 2 }, { row: 4, from: 'east', to: 8 }],
    zones: {
      bedroom: { x: 1, y: 1, w: 4, h: 3 }, bathroom: { x: 1, y: 4, w: 4, h: 4 },
      living: { x: 6, y: 1, w: 5, h: 3 }, kitchen: { x: 6, y: 4, w: 5, h: 4 },
    },
  },
  // A hallway down the middle from the front door: bedroom + en-suite bath one side, living
  // room + kitchen the other.
  {
    name: 'hall', width: 15, height: 10, exitX: 7,
    piers: [{ x: 5, gap: [3, 4] }, { x: 9, gap: [3, 4] }],
    partitions: [{ row: 5, from: 'west', to: 2 }, { row: 5, from: 'east', to: 12 }],
    zones: {
      hall: { x: 6, y: 1, w: 3, h: 8 },
      bedroom: { x: 1, y: 1, w: 4, h: 4 }, bathroom: { x: 1, y: 5, w: 4, h: 4 },
      living: { x: 10, y: 1, w: 4, h: 4 }, kitchen: { x: 10, y: 5, w: 4, h: 4 },
    },
  },
];

// House interiors — a single-story FLAT-suite (`lib/houses.mjs`): the building interiors of the
// chunks in `rooms` are a floorplan from `floorplans` (maybe mirrored east-west), with zones
// `living`, `kitchen`, `bedroom`, `bathroom` (and maybe `hall`) linked by gaps in the partitions,
// and a `skin` per house. `spec.house` carries the rolled plan (zone rects, `zoneGrid`, skin, wall
// materials) to the per-zone floor and furniture passes (`paintHouseFloors`, `placeHouseFurniture`).
//
// A floorplan is authored in tiles, ring included: `piers` are vertical walls hanging from the
// north band and rising from the south, `gap` the doorway rows between (g0 >= 3, g1 <= height - 3);
// `partitions` horizontal walls run `from` the west or east wall to column `to`, the rest of the row
// up to the next wall the doorway (never touching a pier: the sheet has no junction for it). `exitX`
// is the front door, on the north wall, never on or beside a pier.
export const houseInteriors = {
  seedSalt: 0x4A05,
  rooms: ['Residential South'],
  mirrorChance: 0.5,
  // abandoned = baseline; ransacked = stains, cracks, blood; boarded = boarded windows dominate.
  skins: { abandoned: 0.45, ransacked: 0.35, boarded: 0.2 },
  walls: HOUSE_WALL_SET,
  // The zone floors, rugs and floor decals: a `floorSets` entry (lib/floors.mjs), keyed by `skin`.
  floorSet: 'house',
  // The zone furniture: a `furnitureSets` entry (lib/furniture.mjs), its swaps keyed by `skin`.
  furnitureSet: 'house',
  // MULTI-LEVEL (`interiors.levels`): the basement down a stair well in the kitchen, the stairs back up.
  levels: [{ link: 'stairs-down', kind: 'basement', zone: 'kitchen', chance: 0.35, name: 'Basement' }],
  // Chance per plain north-run cell (perimeter or partition), then which decor. Houses keep their
  // decor even under a lore pin: a family photo is not a clue that drowns one out.
  decor: {
    chance: 0.3,
    kinds: {
      window_curtain: 0.3, window_boarded: 0.15, window_dark: 0.1, photo_frame: 0.2, light_switch: 0.1,
      outlet: 0.08, poster: 0.04, stain: 0.08, crack: 0.06, blood_symbol: 0.01,
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 4, crack: 4, blood_symbol: 6, photo_frame: 0.6, window_dark: 2, window_curtain: 0.6 },
    boarded: { window_boarded: 8, window_curtain: 0.1, window_dark: 0.2 },
  },
  // Weathered-twin chance per skin, walls and floor.
  weathered: { abandoned: 0.2, ransacked: 0.35, boarded: 0.25 },
  weatheredFloor: { abandoned: 0.1, ransacked: 0.2, boarded: 0.12 },
  // Interior door frames: every cut end of a band (a doorway's jamb) takes `door_trim`.
  doorTrim: true,
  floorplans: HOUSE_FLOORPLANS,
};

// Two-story house, ground floor (MULTI-LEVEL): a house kind no chunk rolls — a two-storey home's
// door leads into one (`CONFIG.buildings.sheets[].heightKinds`: the h2 `buildings-homes` /
// `buildings-homes-2` variants). The house sets on 2-high walls (`northDepth` 1): a stair `hall`, the
// living room, the kitchen and a half bath; the staircase stands in a slot cut through the hall's
// north run (`levels` `stairs-up`) up to the `house-upstairs` kind, which keeps this floor's skin.
export const house2StoryInteriors = {
  seedSalt: 0x2F10,
  rooms: [],
  mirrorChance: 0.5,
  northDepth: 1,
  skins: { abandoned: 0.45, ransacked: 0.35, boarded: 0.2 },
  walls: HOUSE_WALL_SET,
  floorSet: 'house',
  furnitureSet: 'house',
  levels: [{ link: 'stairs-up', kind: 'house-upstairs', zone: 'hall', name: 'Upstairs', backZone: 'landing', inheritSkin: true }],
  // The staircase's bottom steps in its wall slot, a mat (or dust) at its foot.
  linkDecals: {
    stairs_up: [{
      dx: 0, dy: 1, sheet: 'stair-floor-decals',
      kind: {
        default: { stair_bottom_steps_runner: 0.6, stair_bottom_steps: 0.4 },
        ransacked: { stair_bottom_steps_broken: 0.45, stair_bottom_steps_runner: 0.3, stair_bottom_steps: 0.25 },
        boarded: { stair_bottom_steps: 0.6, stair_bottom_steps_runner: 0.4 },
      },
    }, {
      dx: 0, dy: 2, sheet: 'stair-floor-decals',
      kind: {
        default: { stair_mat: 0.7, stair_dust_prints: 0.3 },
        ransacked: { stair_mat_torn: 0.65, stair_dust_prints: 0.35 },
        boarded: { stair_dust_prints: 0.6, stair_mat: 0.4 },
      },
    }],
  },
  decor: {
    chance: 0.3,
    kinds: {
      window_curtain: 0.3, window_boarded: 0.15, window_dark: 0.1, photo_frame: 0.2, light_switch: 0.1,
      outlet: 0.08, poster: 0.04, stain: 0.08, crack: 0.06, blood_symbol: 0.01,
      stair_rail_wall: 0.03, stairwell_photo_row: 0.06,
    },
    // The stair hall's handrail under its sconce and the photos up the stairs (both 2 cells, `continueDown`).
    zones: {
      hall: { chance: 0.6, kinds: { stair_rail_wall: 8, stairwell_photo_row: 4, window_curtain: 0.3, window_boarded: 0.5 } },
      living: { kinds: { stair_rail_wall: 0.3, stairwell_photo_row: 1.5 } },
      kitchen: { kinds: { stair_rail_wall: 0, stairwell_photo_row: 0 } },
      bathroom: { kinds: { stair_rail_wall: 0, stairwell_photo_row: 0 } },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 4, crack: 4, blood_symbol: 6, photo_frame: 0.6, window_dark: 2, window_curtain: 0.6, stairwell_photo_row: 0.6 },
    boarded: { window_boarded: 8, window_curtain: 0.1, window_dark: 0.2 },
  },
  weathered: { abandoned: 0.2, ransacked: 0.35, boarded: 0.25 },
  weatheredFloor: { abandoned: 0.1, ransacked: 0.2, boarded: 0.12 },
  // The staircase slot's jambs take the newel post and banister (`doorTrim.link`).
  doorTrim: { front: 'door_trim', partition: 'door_trim', link: 'stair_trim' },
  // The stair `hall` is 3 wide on the west (east when mirrored), the staircase on its column 2 (the
  // side plan's on 11), at least 3 columns from the front door; its zone top row is row 2 (`northDepth`).
  floorplans: [
    { name: 'stair-hall', width: 15, height: 12, exitX: 10,
      piers: [{ x: 4, gap: [4, 5] }], partitions: [{ row: 7, from: 'west', to: 1 }, { row: 6, from: 'east', to: 9 }],
      zones: { hall: { x: 1, y: 2, w: 3, h: 5 }, bathroom: { x: 1, y: 7, w: 3, h: 4 }, living: { x: 5, y: 2, w: 9, h: 4 }, kitchen: { x: 5, y: 6, w: 9, h: 5 } } },
    { name: 'stair-hall-compact', width: 13, height: 11, exitX: 9,
      piers: [{ x: 4, gap: [4, 5] }], partitions: [{ row: 6, from: 'west', to: 1 }, { row: 5, from: 'east', to: 8 }],
      zones: { hall: { x: 1, y: 2, w: 3, h: 4 }, bathroom: { x: 1, y: 6, w: 3, h: 4 }, living: { x: 5, y: 2, w: 7, h: 3 }, kitchen: { x: 5, y: 5, w: 7, h: 5 } } },
    { name: 'side-stair', width: 14, height: 11, exitX: 3,
      piers: [{ x: 9, gap: [4, 5] }], partitions: [{ row: 6, from: 'west', to: 4 }, { row: 6, from: 'east', to: 11 }],
      zones: { living: { x: 1, y: 2, w: 8, h: 4 }, kitchen: { x: 1, y: 6, w: 8, h: 4 }, hall: { x: 10, y: 2, w: 3, h: 4 }, bathroom: { x: 10, y: 6, w: 3, h: 4 } } },
  ],
};

// Two-story house, upstairs: the `house-2story` kind's `stairs-up` level (never rolled by a chunk).
// 1-high walls; the `landing` strip down the middle holds the stair well back down (`stairs_down`, a
// floor link: no front door, so no doormat), the master `bedroom`, the `kids` bedroom and the bathroom.
export const houseUpstairsInteriors = {
  seedSalt: 0x2F11,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, ransacked: 0.35, boarded: 0.2 },
  walls: { landing: HOUSE_WALL_SET.hall, bedroom: HOUSE_WALL_SET.bedroom, kids: HOUSE_WALL_SET.bedroom, bathroom: HOUSE_WALL_SET.bathroom },
  floorSet: 'house-upstairs',
  furnitureSet: 'house-upstairs',
  // The banister round the stair well (west / east of it, `_top` beside its upper cell, across its head),
  // snapped when ransacked; a mat at its top step. Drawn for the north-facing flight of 2 only.
  linkDecals: {
    stairs_down_n2: [
      { dx: -1, dy: 0, sheet: 'stair-floor-decals', kind: { default: { stairwell_rail_west: 1 }, ransacked: { stairwell_rail_west: 0.55, stairwell_rail_west_broken: 0.45 } } },
      { dx: 1, dy: 0, sheet: 'stair-floor-decals', kind: { default: { stairwell_rail_east: 1 }, ransacked: { stairwell_rail_east: 0.55, stairwell_rail_east_broken: 0.45 } } },
      { dx: -1, dy: -1, sheet: 'stair-floor-decals', kind: { default: { stairwell_rail_west_top: 1 }, ransacked: { stairwell_rail_west_top: 0.6, stairwell_rail_west_broken: 0.4 } } },
      { dx: 1, dy: -1, sheet: 'stair-floor-decals', kind: { default: { stairwell_rail_east_top: 1 }, ransacked: { stairwell_rail_east_top: 0.6, stairwell_rail_east_broken: 0.4 } } },
      { dx: 0, dy: -2, sheet: 'stair-floor-decals', kind: 'stairwell_rail_north' },
      { dx: 0, dy: 1, sheet: 'stair-floor-decals', kind: { default: { stair_mat: 0.75, stair_dust_prints: 0.25 }, ransacked: { stair_mat_torn: 0.7, stair_dust_prints: 0.3 }, boarded: { stair_dust_prints: 0.6, stair_mat: 0.4 } } },
    ],
  },
  decor: {
    chance: 0.3,
    kinds: {
      window_curtain: 0.3, window_boarded: 0.15, window_dark: 0.1, photo_frame: 0.2, light_switch: 0.1,
      outlet: 0.08, poster: 0.04, stain: 0.08, crack: 0.06, blood_symbol: 0.01,
      banister_rail: 0.1, attic_hatch_cord: 0.02, stairwell_photo_row: 0.05, kid_drawings: 0.05, growth_chart: 0.03,
      kid_poster: 0.05, kid_poster_torn: 0.01, glow_stars: 0.04,
    },
    // The landing's railing over the stair well runs on along its north run, newel posts at its ends, a
    // stretch now and then kicked through.
    runs: [{
      kinds: ['banister_rail'], extend: 0.9, west: 'banister_rail_west', east: 'banister_rail_east', single: 'banister_rail_single',
      inner: { chance: 0.2, kinds: { banister_rail_broken: 1 } },
    }],
    zones: {
      landing: {
        chance: 0.75,
        kinds: {
          banister_rail: 20, attic_hatch_cord: 12, stairwell_photo_row: 3, kid_drawings: 0, growth_chart: 0.5, kid_poster: 0,
          kid_poster_torn: 0, glow_stars: 0, window_curtain: 0.4, window_boarded: 0.4, window_dark: 0.4, outlet: 0.5,
        },
      },
      kids: {
        chance: 0.5,
        kinds: {
          kid_drawings: 10, growth_chart: 8, kid_poster: 8, kid_poster_torn: 4, glow_stars: 8, photo_frame: 0.4,
          banister_rail: 0, attic_hatch_cord: 0, stairwell_photo_row: 0,
        },
      },
      bedroom: {
        kinds: { banister_rail: 0, attic_hatch_cord: 0.5, stairwell_photo_row: 0.5, kid_drawings: 0, growth_chart: 0, kid_poster: 0, kid_poster_torn: 0, glow_stars: 0 },
      },
      bathroom: {
        kinds: { banister_rail: 0, attic_hatch_cord: 0, stairwell_photo_row: 0, kid_drawings: 0, growth_chart: 0, kid_poster: 0, kid_poster_torn: 0, glow_stars: 0 },
      },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 4, crack: 4, blood_symbol: 6, photo_frame: 0.6, window_dark: 2, window_curtain: 0.6, kid_poster: 0.4, kid_poster_torn: 10,
      kid_drawings: 0.6,
    },
    boarded: { window_boarded: 8, window_curtain: 0.1, window_dark: 0.2 },
  },
  weathered: { abandoned: 0.2, ransacked: 0.35, boarded: 0.25 },
  weatheredFloor: { abandoned: 0.1, ransacked: 0.2, boarded: 0.12 },
  doorTrim: true,
  // `exitX` is only the column lore pins keep clear of: the way down is the landing's stair well.
  floorplans: [
    { name: 'upstairs', width: 15, height: 10, exitX: 7,
      piers: [{ x: 5, gap: [3, 4] }, { x: 9, gap: [3, 4] }], partitions: [{ row: 5, from: 'west', to: 2 }],
      zones: { kids: { x: 1, y: 1, w: 4, h: 4 }, bathroom: { x: 1, y: 5, w: 4, h: 4 }, landing: { x: 6, y: 1, w: 3, h: 8 }, bedroom: { x: 10, y: 1, w: 4, h: 8 } } },
    { name: 'upstairs-compact', width: 13, height: 9, exitX: 6,
      piers: [{ x: 4, gap: [3, 4] }, { x: 8, gap: [3, 4] }], partitions: [{ row: 5, from: 'west', to: 1 }],
      zones: { kids: { x: 1, y: 1, w: 3, h: 4 }, bathroom: { x: 1, y: 5, w: 3, h: 3 }, landing: { x: 5, y: 1, w: 3, h: 7 }, bedroom: { x: 9, y: 1, w: 3, h: 7 } } },
  ],
};

// Farmhouse interiors (Farm): a house kind no chunk rolls — Southern Fields' homes lead into one
// (`rooms[].interiorKinds`), as will a farmhouse sheet building (`interiorKind: 'farmhouse'`). The
// house floorplans with farm dressing: plank-heavy floors, mud tracked in, cross-stitch and a shotgun
// rack on the walls, the root-cellar door pinned on the kitchen's partition (decor only: no nested
// cellar map yet), the big farmhouse table, wood stove and canning shelves.
export const farmhouseInteriors = {
  seedSalt: 0xFA4E,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.35, boarded: 0.15 },
  walls: {
    living: { 'wallpaper-floral': 0.35, 'wood-panel': 0.3, 'wallpaper-trellis': 0.2, 'drywall-painted': 0.15 },
    bedroom: { 'wallpaper-floral': 0.45, 'wallpaper-trellis': 0.3, 'drywall-painted': 0.25 },
    kitchen: { 'drywall-painted': 0.45, 'wallpaper-trellis': 0.35, 'wood-panel': 0.2 },
    bathroom: { 'drywall-painted': 0.6, clinical: 0.4 },
    hall: { 'wood-panel': 0.5, 'drywall-painted': 0.3, 'wallpaper-floral': 0.2 },
  },
  floorSet: 'farmhouse',
  furnitureSet: 'farmhouse',
  // The kitchen's `cellar_door` (its partition pin below) opens onto the root cellar: a threshold at its
  // foot (`underLore`), stairs back up.
  levels: [
    { link: 'stairs-down', kind: 'basement', zone: 'kitchen', chance: 0.45, name: 'Basement' },
    { link: 'cellar-door', template: 'root-cellar', underLore: 'cellar_door', chance: 0.8, name: 'Root Cellar' },
  ],
  lore: [{ decor: 'cellar_door', zone: 'kitchen', wall: 'partition', keepClear: true }],
  decor: {
    chance: 0.3,
    kinds: {
      window_curtain: 0.25, window_shuttered: 0.15, window_boarded: 0.1, window_dark: 0.05, cross_stitch: 0.15,
      cross_stitch_crooked: 0.02, photo_frame: 0.12, shotgun_rack: 0.06, shotgun_rack_empty: 0.02, antlers: 0.04,
      light_switch: 0.06, outlet: 0.05, stain: 0.08, crack: 0.06, blood_symbol: 0.01,
    },
    zones: {
      bathroom: { kinds: { shotgun_rack: 0, shotgun_rack_empty: 0, antlers: 0, window_shuttered: 0.5 } },
      kitchen: { kinds: { cross_stitch: 1.5, antlers: 0 } },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 4, crack: 4, blood_symbol: 6, photo_frame: 0.6, cross_stitch: 0.4, cross_stitch_crooked: 12,
      shotgun_rack: 0.3, shotgun_rack_empty: 6, window_dark: 2, window_curtain: 0.6,
    },
    boarded: { window_boarded: 8, window_curtain: 0.1, window_shuttered: 0.3, window_dark: 0.2 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4, boarded: 0.3 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.22, boarded: 0.15 },
  doorTrim: true,
  // The kitchen's canning stores: wooden crates and barrels against the walls, no metal.
  containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.WOODEN_CRATE]: 1.5, [ContainerType.WOODEN_BARREL]: 1, [ContainerType.METAL_BARREL]: 0 } },
  floorplans: HOUSE_FLOORPLANS,
};

// Mobile home / trailer interiors: a house kind (`rollHouseKind`, lib/houses.mjs) — `chance` of a
// `rooms` chunk's building interiors are a trailer instead of a house. The same keys as
// `houseInteriors`; its floorplans are one long thin FLAT-single strip (no piers or partitions),
// kitchenette / living / bed end to end. `rusted` = the rusted-through variant (floor holes, stains).
export const trailerInteriors = {
  seedSalt: 0x7A11E5,
  rooms: ['Residential South'],
  chance: 0.35,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, rusted: 0.45 },
  walls: {
    kitchen: { 'wood-panel': 1 },
    living: { 'wood-panel': 1 },
    bedroom: { 'wood-panel': 0.6, 'wood-panel-dark': 0.4 },
  },
  floorSet: 'trailer',
  furnitureSet: 'trailer',
  decor: {
    chance: 0.3,
    kinds: {
      window_blinds: 0.35, window_blinds_broken: 0.08, window_curtain: 0.06, window_dark: 0.04, photo_frame: 0.08,
      light_switch: 0.04, outlet: 0.08, poster: 0.05, stain: 0.08, ceiling_sag: 0.06, crack: 0.04,
    },
  },
  skinDecor: {
    abandoned: {},
    rusted: {
      ceiling_sag: 4, window_blinds_broken: 4, window_blinds: 0.5, stain: 3, crack: 3, window_dark: 2,
      window_curtain: 0.5, photo_frame: 0.5,
    },
  },
  weathered: { abandoned: 0.25, rusted: 0.45 },
  weatheredFloor: { abandoned: 0.12, rusted: 0.3 },
  doorTrim: false,
  floorplans: [
    { name: 'single-wide', width: 18, height: 7, exitX: 8, piers: [], partitions: [],
      zones: { kitchen: { x: 1, y: 1, w: 5, h: 5 }, living: { x: 6, y: 1, w: 5, h: 5 }, bedroom: { x: 11, y: 1, w: 6, h: 5 } } },
    { name: 'single-wide-short', width: 15, height: 7, exitX: 7, piers: [], partitions: [],
      zones: { kitchen: { x: 1, y: 1, w: 4, h: 5 }, living: { x: 5, y: 1, w: 5, h: 5 }, bedroom: { x: 10, y: 1, w: 4, h: 5 } } },
  ],
};

// Log cabin interiors (Woods): a house kind (`rollHouseKind`, lib/houses.mjs) — every building
// interior of a `rooms` chunk is a cabin. The same keys as `houseInteriors`; a FLAT-suite of one main
// room (`living`: fireplace, bed, table, record player) east of a pier, the tiny `bedroom` off it
// through the pier gap, the `pantry` nook behind the bedroom through a partition doorway.
export const cabinInteriors = {
  seedSalt: 0xCAB1,
  rooms: ['Outskirts West'],
  mirrorChance: 0.5,
  skins: { abandoned: 0.6, ransacked: 0.4 },
  walls: {
    living: { log: 1 },
    bedroom: { log: 1 },
    pantry: { log: 0.7, 'wood-panel': 0.3 },
    shed: { 'stud-plywood': 0.6, log: 0.4 },
  },
  floorSet: 'cabin',
  furnitureSet: 'cabin',
  // MULTI-LEVEL (`interiors.levels`): the root cellar under a trapdoor in the pantry, a ladder back up.
  levels: [{ link: 'trapdoor', template: 'root-cellar', zone: 'pantry', chance: 0.6, name: 'Root Cellar' }],
  // Pinned per house (`rollHouse`): `{ decor, zone }` lands on a plain north-run cell of that zone.
  lore: [{ decor: 'fireplace', zone: 'living' }, { decor: 'pegboard', zone: 'shed' }],
  decor: {
    chance: 0.3,
    kinds: {
      window_shuttered: 0.3, antlers: 0.15, window_curtain: 0.1, window_boarded: 0.08, window_dark: 0.05,
      photo_frame: 0.05, stain: 0.1, crack: 0.05,
    },
    zones: { shed: { kinds: { antlers: 0, window_curtain: 0, photo_frame: 0, stain: 2, crack: 2 } } },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 4, crack: 3, window_boarded: 3, window_dark: 2, window_shuttered: 0.6, antlers: 0.5, window_curtain: 0.6 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
  doorTrim: true,
  floorplans: [
    {
      name: 'cabin', width: 12, height: 9, exitX: 8,
      piers: [{ x: 4, gap: [3, 4] }],
      partitions: [{ row: 5, from: 'west', to: 2 }],
      zones: { bedroom: { x: 1, y: 1, w: 3, h: 4 }, pantry: { x: 1, y: 5, w: 3, h: 3 }, living: { x: 5, y: 1, w: 6, h: 7 } },
    },
    {
      name: 'cabin-long', width: 13, height: 9, exitX: 9,
      piers: [{ x: 4, gap: [3, 4] }],
      partitions: [{ row: 5, from: 'west', to: 2 }],
      zones: { bedroom: { x: 1, y: 1, w: 3, h: 4 }, pantry: { x: 1, y: 5, w: 3, h: 3 }, living: { x: 5, y: 1, w: 7, h: 7 } },
    },
  ],
  // A kind's own floorplans (`rollHouse`): the two-box `cabins-cabin-shed` building's interior
  // (`CONFIG.buildings.sheets[].interiorKinds`) — the cabin plus its plank side `shed` east through
  // a pier gap, never mirrored (the shed stands east outside), toolboxes and wooden barrels likelier
  // against its walls.
  kindFloorplans: {
    'cabin-shed': [
      {
        name: 'cabin-shed', width: 17, height: 9, exitX: 8, mirrorChance: 0,
        piers: [{ x: 4, gap: [3, 4] }, { x: 11, gap: [4, 5] }],
        partitions: [{ row: 5, from: 'west', to: 2 }],
        zones: {
          bedroom: { x: 1, y: 1, w: 3, h: 4 }, pantry: { x: 1, y: 5, w: 3, h: 3 }, living: { x: 5, y: 1, w: 6, h: 7 },
          shed: { x: 12, y: 1, w: 4, h: 7 },
        },
        containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.TOOLBOX]: 1.5, [ContainerType.WOODEN_BARREL]: 0.6, [ContainerType.METAL_BARREL]: 0 } },
      },
    ],
  },
};

// Ranger station / hunting cabin interiors (Woods): a house kind no chunk rolls — the
// `buildings-ranger` sheet's door leads into one (`interiorKind: 'ranger-station'`). The same keys as
// `houseInteriors`; a FLAT-suite of the front `office` (desk and radio, the trail map of the woods on
// the wall) east of a pier, the `bunks` room off it through the pier gap, the small lookout `storage`
// behind the bunks through a partition doorway.
export const rangerInteriors = {
  seedSalt: 0x4A6E,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    office: { 'wood-panel': 0.7, log: 0.3 },
    bunks: { log: 0.6, 'wood-panel': 0.4 },
    storage: { 'stud-plywood': 0.6, log: 0.4 },
  },
  floorSet: 'ranger-station',
  furnitureSet: 'ranger-station',
  // MULTI-LEVEL (`interiors.levels`): a ladder hole in the lookout storage down to the station's provisions cellar.
  levels: [{ link: 'ladder-down', template: 'root-cellar', zone: 'storage', chance: 0.5, name: 'Storage Cellar' }],
  // The lore: the trail map of the woods over the office desk, and the notice corkboard beside it
  // (torn down in a ransacked station).
  lore: [
    { decor: 'wall_map', zone: 'office' },
    { decor: 'corkboard', zone: 'office', skin: 'abandoned' },
    { decor: 'corkboard_torn', zone: 'office', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      window_shuttered: 0.25, window_curtain: 0.08, window_boarded: 0.08, window_dark: 0.06, antlers: 0.08,
      calendar: 0.06, poster: 0.05, stain: 0.1, crack: 0.05,
    },
    zones: {
      bunks: { kinds: { calendar: 0, poster: 2 } },
      storage: { kinds: { antlers: 0, window_curtain: 0, calendar: 0, poster: 0, stain: 2, crack: 2 } },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 4, crack: 3, window_boarded: 3, window_dark: 2, window_shuttered: 0.6, antlers: 0.5, window_curtain: 0.6 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
  doorTrim: true,
  // Station stores: metal boxes and supply crates over barrels.
  containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.METAL_BOX]: 1.5, [ContainerType.SUPPLY_CRATE_STACK]: 0.8, [ContainerType.WOODEN_BARREL]: 0.3, [ContainerType.METAL_BARREL]: 0 } },
  floorplans: [
    {
      name: 'station', width: 14, height: 9, exitX: 9,
      piers: [{ x: 5, gap: [3, 4] }],
      partitions: [{ row: 5, from: 'west', to: 3 }],
      zones: { bunks: { x: 1, y: 1, w: 4, h: 4 }, storage: { x: 1, y: 5, w: 4, h: 3 }, office: { x: 6, y: 1, w: 7, h: 7 } },
    },
    {
      name: 'station-deep', width: 14, height: 10, exitX: 9,
      piers: [{ x: 5, gap: [3, 4] }],
      partitions: [{ row: 6, from: 'west', to: 3 }],
      zones: { bunks: { x: 1, y: 1, w: 4, h: 5 }, storage: { x: 1, y: 6, w: 4, h: 3 }, office: { x: 6, y: 1, w: 7, h: 8 } },
    },
  ],
};

// House basement interiors (Suburbs): a house kind no chunk rolls — the level under a house or
// farmhouse (their `levels`: a `stairs-down` in the kitchen / hall), the stairs back up in its exit
// slot. The same keys as `houseInteriors`; one unfinished cinder-block FLAT-single: the `utility` end
// (water heater, washer / dryer, drain) and `storage` (shelves, workbench), the `nook` plan's hidden
// `stash` behind a partition. `flooded`: standing water, rust; `creepy`: blood symbols, the dark.
export const basementInteriors = {
  seedSalt: 0xBA5E,
  rooms: [],
  mirrorChance: 0.5,
  skins: { storage: 0.5, flooded: 0.3, creepy: 0.2 },
  walls: {
    utility: { cinderblock: 0.75, concrete: 0.25 },
    storage: { cinderblock: 0.75, concrete: 0.25 },
    stash: { cinderblock: 0.6, concrete: 0.4 },
  },
  floorSet: 'basement',
  furnitureSet: 'basement',
  // The wall pins: the laundry shelf over the washer, the hopper window up in its well (broken in and
  // spilling dirt once flooded, boarded over in the creepy one), the creepy one's daubed symbol and candles.
  lore: [
    { decor: 'laundry_shelf', zone: 'utility' },
    { decor: 'window_well', zone: 'storage', skin: 'storage' },
    { decor: 'window_well_broken', zone: 'storage', skin: 'flooded' },
    { decor: 'window_well_boarded', zone: 'storage', skin: 'creepy' },
    { decor: 'blood_symbol', zone: 'storage', skin: 'creepy' },
    { decor: 'ritual_candles', zone: 'utility', skin: 'creepy' },
  ],
  decor: {
    chance: 0.45,
    kinds: {
      pipe_run: 0.3, breaker_panel: 0.03, fuse_box_old: 0.05, valve_wheel: 0.04, pipe: 0.05, vent: 0.03,
      window_well: 0.08, window_well_boarded: 0.03, window_well_broken: 0.02, shelf_brackets: 0.1, laundry_shelf: 0.02,
      clothesline: 0.04, dryer_vent: 0.03, mildew_bloom: 0.05, water_line: 0.01, crawlspace_dark: 0.04, loose_block: 0.01,
      stain: 0.12, crack: 0.1, cobweb: 0.04, blood_symbol: 0.005, scratch_marks: 0.06, ritual_candles: 0,
    },
    runs: [{ kinds: ['pipe_run'], extend: 0.8, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
      inner: { chance: 0.4, kinds: { pipe_run_valve: 1, pipe_run_leaking: 0.2 } } }],
    // The utility end carries the pipes, fuse box and laundry; storage the jar shelves; the stash is
    // plain block, the crawlspace dark and the loose block.
    zones: {
      utility: { kinds: { pipe_run: 1.8, fuse_box_old: 2, laundry_shelf: 3, clothesline: 2.5, dryer_vent: 3, shelf_brackets: 0.5, window_well: 0.6 } },
      storage: { kinds: { shelf_brackets: 2, pipe_run: 0.7, laundry_shelf: 0, clothesline: 0.3, dryer_vent: 0, fuse_box_old: 0.5 } },
      stash: {
        kinds: {
          pipe_run: 0.3, window_well: 0, window_well_boarded: 0, window_well_broken: 0, laundry_shelf: 0, clothesline: 0,
          dryer_vent: 0, fuse_box_old: 0, crawlspace_dark: 5, loose_block: 4, shelf_brackets: 0.5,
        },
      },
    },
  },
  skinDecor: {
    storage: { mildew_bloom: 0.5, scratch_marks: 0 },
    flooded: {
      water_line: 40, scratch_marks: 0, mildew_bloom: 4, stain: 2.5, crack: 1.5, pipe_run_leaking: 8, window_well: 0.3, window_well_broken: 4,
      clothesline: 0.4, shelf_brackets: 0.6,
    },
    creepy: {
      blood_symbol: 30, scratch_marks: 5, crawlspace_dark: 2.5, stain: 2, crack: 2, cobweb: 3,
      window_well: 0.2, window_well_boarded: 5, clothesline: 0.2, mildew_bloom: 1.5,
    },
  },
  weathered: { storage: 0.3, flooded: 0.6, creepy: 0.5 },
  weatheredFloor: { storage: 0.2, flooded: 0.45, creepy: 0.35 },
  doorTrim: false,
  // Basement stores: cardboard box piles, the odd crate or toolbox, a footlocker in the stash.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.6, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.TOOLBOX]: 0.5,
      [ContainerType.METAL_BARREL]: 0,
    },
  },
  containerZones: { stash: 3 },
  floorplans: [
    { name: 'open', width: 10, height: 8, exitX: 5, piers: [], partitions: [],
      zones: { utility: { x: 1, y: 1, w: 4, h: 6 }, storage: { x: 5, y: 1, w: 4, h: 6 } } },
    { name: 'long', width: 12, height: 7, exitX: 4, piers: [], partitions: [],
      zones: { utility: { x: 1, y: 1, w: 5, h: 5 }, storage: { x: 6, y: 1, w: 5, h: 5 } } },
    { name: 'nook', width: 12, height: 9, exitX: 8,
      piers: [{ x: 4, gap: [3, 4] }],
      partitions: [{ row: 5, from: 'west', to: 2 }],
      zones: { utility: { x: 1, y: 1, w: 3, h: 4 }, stash: { x: 1, y: 5, w: 3, h: 3 }, storage: { x: 5, y: 1, w: 6, h: 7 }  },
      // The hidden stash: one loose block in the partition (pulled out and emptied into the room in the creepy one).
      lore: [
        { decor: 'loose_block', zone: 'stash', wall: 'partition', skin: 'storage' },
        { decor: 'loose_block', zone: 'stash', wall: 'partition', skin: 'flooded' },
        { decor: 'loose_block_open', zone: 'stash', wall: 'partition', skin: 'creepy' },
      ] },
  ],
};
