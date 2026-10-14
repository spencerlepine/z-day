// Building interiors — shanty, greenhouse, barn, barn loft, boathouse, stilt shack.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// Survivor scrap shanty interiors (Woods): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it,
// the `buildings-shanties` sheet's door leads into one (`interiorKind: 'shanty'`). The same keys as
// `houseInteriors`; one cramped FLAT-single `room` — dirt floor, a sleeping bag, the burn barrel, someone's
// scrawled notes. `abandoned`: they left in a hurry; `ransacked`: someone else came through after.
export const shantyInteriors = {
  seedSalt: 0x5A47,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.6, ransacked: 0.4 },
  // Scrap patchwork (corrugated sheets, plywood boards), else a whole corrugated or plywood-and-stud shack.
  walls: { room: { 'scrap-patchwork': 0.7, corrugated: 0.15, 'stud-plywood': 0.15 } },
  floorSet: 'shanty',
  furnitureSet: 'shanty',
  // MULTI-LEVEL (`interiors.levels`): a dug ladder hole in the dirt floor down to a crawlspace stash.
  levels: [{ link: 'dirt-hole', template: 'survivor-cache', zone: 'room', chance: 0.35, name: 'Dug Cellar' }],
  // The "someone was here" clue chain on the north run: their nailed-up notes and the arrow on; the
  // `long` plan adds the days they waited (abandoned) or the route they struck out (ransacked).
  lore: [{ decor: 'scrawled_notes', zone: 'room' }],
  // Gaps in the walls with the dark outside showing, tarps nailed over some; torn open in ransacked.
  decor: {
    chance: 0.6,
    kinds: {
      window_boarded: 0.15, window_dark: 0.1, stain: 0.2, crack: 0.08, blood_symbol: 0.03,
      wall_gap: 0.18, wall_gap_tarp: 0.12, tarp_patch: 0.15,
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 2, crack: 2, blood_symbol: 3, wall_gap: 2.5, wall_gap_tarp: 0.6, tarp_patch: 0.5 },
  },
  weathered: { abandoned: 0.4, ransacked: 0.55 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.METAL_BOX]: 0,
      [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0.3,
    },
  },
  floorplans: [
    { name: 'lean', width: 7, height: 6, exitX: 3, piers: [], partitions: [],
      zones: { room: { x: 1, y: 1, w: 5, h: 4 } } },
    { name: 'long', width: 8, height: 6, exitX: 3, piers: [], partitions: [],
      zones: { room: { x: 1, y: 1, w: 6, h: 4 } },
      lore: [{ decor: 'tally_marks', zone: 'room', skin: 'abandoned' }, { decor: 'scrawled_map', zone: 'room', skin: 'ransacked' }] },
  ],
};

// Greenhouse interiors (Farm): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it, the
// `buildings-greenhouses` sheet's door leads into one (`interiorKind: 'greenhouse'`). The same keys as
// `houseInteriors`; one FLAT-single glass box — a walkway `aisle` up from the door between the planting
// `beds` and the potting `benches`. `overgrown`: the beds ran wild; `shattered`: the panes are broken in.
export const greenhouseInteriors = {
  seedSalt: 0x6E1A,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.35, overgrown: 0.35, shattered: 0.3 },
  walls: {
    beds: { 'glass-greenhouse': 1 },
    aisle: { 'glass-greenhouse': 1 },
    benches: { 'glass-greenhouse': 1 },
  },
  floorSet: 'greenhouse',
  furnitureSet: 'greenhouse',
  // The hose on its bracket over the potting benches; a pane always smashed in once it's shattered.
  lore: [
    { decor: 'hose_hanging', zone: 'benches', skin: 'abandoned' },
    { decor: 'hose_hanging', zone: 'benches', skin: 'overgrown' },
    { decor: 'pane_shattered', zone: 'beds', skin: 'shattered' },
  ],
  decor: {
    chance: 0.5,
    kinds: { pane_misted: 0.25, pane_cracked: 0.2, pane_shattered: 0.08, vine_creep: 0.12, hose_hanging: 0.04, stain: 0.08 },
    zones: {
      beds: { kinds: { vine_creep: 1.5, hose_hanging: 0 } },
      aisle: { kinds: { hose_hanging: 0 } },
      benches: { kinds: { hose_hanging: 2 } },
    },
  },
  skinDecor: {
    abandoned: { pane_misted: 2, stain: 1.5, pane_shattered: 0.5, vine_creep: 0.5 },
    overgrown: { vine_creep: 5, pane_misted: 2.5, pane_shattered: 0.6 },
    shattered: { pane_shattered: 8, pane_cracked: 3, pane_misted: 0.2, vine_creep: 0.8, hose_hanging: 0.5 },
  },
  weathered: { abandoned: 0.3, overgrown: 0.4, shattered: 0.6 },
  weatheredFloor: { abandoned: 0.15, overgrown: 0.25, shattered: 0.3 },
  // Potting-shed stores: wooden crates and cardboard, no metal.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.METAL_BOX]: 0,
      [ContainerType.METAL_BARREL]: 0, [ContainerType.WOODEN_BARREL]: 0.4,
    },
  },
  floorplans: [
    { name: 'aisle', width: 10, height: 8, exitX: 4, piers: [], partitions: [],
      zones: { beds: { x: 1, y: 1, w: 3, h: 6 }, aisle: { x: 4, y: 1, w: 2, h: 6 }, benches: { x: 6, y: 1, w: 3, h: 6 } } },
    { name: 'long', width: 13, height: 8, exitX: 6, piers: [], partitions: [],
      zones: { beds: { x: 1, y: 1, w: 4, h: 6 }, aisle: { x: 5, y: 1, w: 3, h: 6 }, benches: { x: 8, y: 1, w: 4, h: 6 } } },
  ],
};

// Barn interiors (Farm): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it, the
// `buildings-barns` sheet's door leads into one (`interiorKind: 'barn'`). The same keys as `houseInteriors`,
// plus `northDepth` 1 (every wall 2-high). One FLAT-single open barn floor: the `stalls` row down one side
// wall (plank stall dividers + gates are furniture), the open `aisle` up from the door, the hay / tack
// `storage` side. `rotted`: the boards have gone soft and the hay has spoiled. No hayloft (MULTI-LEVEL).
export const barnInteriors = {
  seedSalt: 0xBA27,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, ransacked: 0.35, rotted: 0.2 },
  // One material for the whole room: the red `barn-board`, daylight through its gaps.
  walls: {
    stalls: { 'barn-board': 1 },
    aisle: { 'barn-board': 1 },
    storage: { 'barn-board': 1 },
  },
  floorSet: 'barn',
  furnitureSet: 'barn',
  // MULTI-LEVEL (`interiors.levels`): the hayloft up a ladder through the north wall (storage side, else
  // over the stalls), a ladder hole back down.
  levels: [{ link: 'ladder-up', kind: 'barn-loft', zone: ['storage', 'stalls'], chance: 0.75, name: 'Hayloft', backZone: 'loft', inheritSkin: true }],
  // The tack hung over the stalls and the hay chute down from the loft beside it, the tool rack on the
  // storage side — all two cells tall (`decor.continueDown`); stripped bare once it's been looted.
  lore: [
    { decor: 'hanging_tackle', zone: 'stalls', skin: 'abandoned' },
    { decor: 'hanging_tackle_empty', zone: 'stalls', skin: 'ransacked' },
    { decor: 'hanging_tackle', zone: 'stalls', skin: 'rotted' },
    { decor: 'feed_chute', zone: 'stalls' },
    { decor: 'fork_rack', zone: 'storage', skin: 'abandoned' },
    { decor: 'fork_rack_empty', zone: 'storage', skin: 'ransacked' },
    { decor: 'fork_rack', zone: 'storage', skin: 'rotted' },
  ],
  decor: {
    chance: 0.35,
    kinds: {
      barn_window: 0.18, barn_window_broken: 0.04, horseshoe_hook: 0.12, saddle_rack: 0.1, saddle_rack_empty: 0.03,
      hanging_tackle: 0.05, pegboard: 0.05, pegboard_empty: 0.02, window_shuttered: 0.04, stain: 0.12, crack: 0.06,
    },
    zones: {
      stalls: { kinds: { pegboard: 0, pegboard_empty: 0, saddle_rack: 2, saddle_rack_empty: 2 } },
      storage: { kinds: { pegboard: 3, pegboard_empty: 3, saddle_rack: 0.5, hanging_tackle: 0.5 } },
    },
  },
  skinDecor: {
    abandoned: { barn_window_broken: 0, saddle_rack_empty: 0, pegboard_empty: 0 },
    ransacked: {
      barn_window: 0.5, barn_window_broken: 5, saddle_rack: 0.2, saddle_rack_empty: 4, hanging_tackle: 0,
      pegboard: 0.3, pegboard_empty: 5, stain: 2, crack: 2,
    },
    rotted: { barn_window: 0.6, barn_window_broken: 3, stain: 4, crack: 3 },
  },
  weathered: { abandoned: 0.35, ransacked: 0.45, rotted: 0.7 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3, rotted: 0.4 },
  doorTrim: true,
  // Farm stores: wooden crates, barrels and toolboxes, no metal boxes.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.WOODEN_BARREL]: 0.8, [ContainerType.TOOLBOX]: 0.6,
      [ContainerType.CARDBOARD_BOX_PILE]: 0.4, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0.2,
    },
  },
  // Rows 0-1 are the tall north wall, so the zones start on row 2. The door on the aisle's middle column.
  floorplans: [
    { name: 'barn', width: 15, height: 12, exitX: 7, piers: [], partitions: [],
      zones: { stalls: { x: 1, y: 2, w: 5, h: 9 }, aisle: { x: 6, y: 2, w: 3, h: 9 }, storage: { x: 9, y: 2, w: 5, h: 9 } } },
    { name: 'barn-long', width: 17, height: 13, exitX: 8, piers: [], partitions: [],
      zones: { stalls: { x: 1, y: 2, w: 6, h: 10 }, aisle: { x: 7, y: 2, w: 3, h: 10 }, storage: { x: 10, y: 2, w: 6, h: 10 } } },
  ],
};

// Barn hayloft (`barnInteriors.levels`): a house kind no building rolls — the barn's ladder leads up to
// one. One FLAT-single `loft` of rustic planks under the barn-board gable (2-high, the hay door pinned on
// it), hay stacked along the walls, the tack trunk, the open edge railed off along the south wall
// (looking down onto the barn floor). Its way down is the ladder hole (`levels` `backZone`), so no
// front door, no door trim. Wooden crates and barrels, more of them: the loft is the barn's stash.
export const barnLoftInteriors = {
  seedSalt: 0xBA2F,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, ransacked: 0.35, rotted: 0.2 },
  walls: { loft: { 'barn-board': 1 } },
  floorSet: 'barn-loft',
  furnitureSet: 'barn-loft',
  lore: [
    { decor: 'hay_door', zone: 'loft', skin: 'abandoned' },
    { decor: 'hay_door_open', zone: 'loft', skin: 'ransacked' },
    { decor: 'hay_door_open', zone: 'loft', skin: 'rotted' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      barn_window: 0.2, barn_window_broken: 0.05, horseshoe_hook: 0.1, hanging_tackle: 0.08, hanging_tackle_empty: 0.03,
      stain: 0.12, crack: 0.08,
    },
  },
  skinDecor: {
    abandoned: { barn_window_broken: 0, hanging_tackle_empty: 0 },
    ransacked: { barn_window: 0.5, barn_window_broken: 5, hanging_tackle: 0.2, hanging_tackle_empty: 4, stain: 2, crack: 2 },
    rotted: { barn_window: 0.6, barn_window_broken: 3, stain: 4, crack: 3 },
  },
  weathered: { abandoned: 0.4, ransacked: 0.5, rotted: 0.75 },
  weatheredFloor: { abandoned: 0.25, ransacked: 0.35, rotted: 0.5 },
  containers: { [ContainerSite.INTERIOR_WALL]: 1.4 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 1.5, [ContainerType.WOODEN_BARREL]: 0.8, [ContainerType.TOOLBOX]: 0.4,
      [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.METAL_CRATE]: 0,
    },
  },
  // Rows 0-1 are the tall gable wall, so the loft starts on row 2. `exitX` only steers the lore pins.
  floorplans: [
    { name: 'loft', width: 13, height: 8, exitX: 6, piers: [], partitions: [],
      zones: { loft: { x: 1, y: 2, w: 11, h: 5 } } },
    { name: 'loft-long', width: 15, height: 8, exitX: 7, piers: [], partitions: [],
      zones: { loft: { x: 1, y: 2, w: 13, h: 5 } } },
  ],
};

// Boathouse interiors (Swamp): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it, the
// `buildings-boathouses` sheet's door leads into one (`interiorKind: 'boathouse'`). The same keys as
// `houseInteriors`; one FLAT-single plank room — the `dock` by the door, the wet `slip` along the south
// wall: indoor swamp water (a `liquid` floor-set zone, lib/floors.mjs), the rowboat moored in it.
// `rotted`: the planks have gone soft and holed.
export const boathouseInteriors = {
  seedSalt: 0xB0A7,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, ransacked: 0.3, rotted: 0.25 },
  // One material for the whole room (each zone rolls its own): the shared `weathered-plank` boards.
  walls: {
    dock: { 'weathered-plank': 1 },
    slip: { 'weathered-plank': 1 },
  },
  floorSet: 'boathouse',
  furnitureSet: 'boathouse',
  // The net hung on the dock's north run, and the rod rack beside it — stripped once it's been looted.
  lore: [
    { decor: 'fishing_net', zone: 'dock' },
    { decor: 'fishing_rods', zone: 'dock', skin: 'abandoned' },
    { decor: 'fishing_rods_empty', zone: 'dock', skin: 'ransacked' },
    { decor: 'fishing_rods', zone: 'dock', skin: 'rotted' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      lantern_hook: 0.2, life_ring: 0.1, fishing_net: 0.04,
      window_shuttered: 0.15, window_boarded: 0.1, window_dark: 0.08, stain: 0.2, crack: 0.08,
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 2, crack: 2, window_boarded: 2, life_ring: 0.5, lantern_hook: 0.5 },
    rotted: { stain: 3, crack: 2, window_shuttered: 0.5, life_ring: 0.5 },
  },
  weathered: { abandoned: 0.35, ransacked: 0.45, rotted: 0.6 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.2, rotted: 0.3 },
  // Fishing stores: toolboxes (tackle) and wooden crates, a barrel; no metal boxes.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.TOOLBOX]: 1.5, [ContainerType.WOODEN_CRATE]: 1, [ContainerType.WOODEN_BARREL]: 0.6,
      [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  floorplans: [
    { name: 'slip', width: 10, height: 8, exitX: 4, piers: [], partitions: [],
      zones: { dock: { x: 1, y: 1, w: 8, h: 4 }, slip: { x: 1, y: 5, w: 8, h: 2 } } },
    { name: 'slip-deep', width: 12, height: 9, exitX: 5, piers: [], partitions: [],
      zones: { dock: { x: 1, y: 1, w: 10, h: 4 }, slip: { x: 1, y: 5, w: 10, h: 3 } } },
  ],
};

// Stilt shack / fishing shack interiors (Swamp): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk
// rolls it and no outdoor building leads in yet — a stilt / fishing shack sheet names it with
// `interiorKind: 'stilt-shack'`. The same keys as `houseInteriors`; one cramped FLAT-single plank `room`
// where a hermit holed up: the cot by the stove, the journal on its crate, the clippings and string
// of the conspiracy wall, fish hung up to dry. Reuses the boathouse's dock floors and plank walls.
export const stiltShackInteriors = {
  seedSalt: 0x57C7,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.3, rotted: 0.2 },
  walls: { room: { 'weathered-plank': 1 } },
  floorSet: 'stilt-shack',
  furnitureSet: 'stilt-shack',
  // The hermit's conspiracy wall on the north run (torn down once ransacked); the `long` plan adds the
  // net he mended.
  lore: [
    { decor: 'conspiracy_wall', zone: 'room', skin: 'abandoned' },
    { decor: 'conspiracy_wall_torn', zone: 'room', skin: 'ransacked' },
    { decor: 'conspiracy_wall', zone: 'room', skin: 'rotted' },
  ],
  decor: {
    chance: 0.4,
    kinds: {
      dried_fish: 0.25, lantern_hook: 0.15, fishing_rods: 0.08, scrawled_notes: 0.1,
      window_shuttered: 0.12, window_boarded: 0.1, stain: 0.2, crack: 0.08,
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 2, crack: 2, window_boarded: 2, dried_fish: 0.4, fishing_rods: 0, fishing_rods_empty: 1 },
    rotted: { stain: 3, crack: 2, window_shuttered: 0.5, dried_fish: 0.5 },
  },
  weathered: { abandoned: 0.4, ransacked: 0.5, rotted: 0.65 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.25, rotted: 0.35 },
  // A hermit's stores: crates, cardboard, a toolbox of tackle; no metal.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.TOOLBOX]: 0.6,
      [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  floorplans: [
    { name: 'shack', width: 8, height: 7, exitX: 3, piers: [], partitions: [],
      zones: { room: { x: 1, y: 1, w: 6, h: 5 } } },
    { name: 'long', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
      zones: { room: { x: 1, y: 1, w: 7, h: 5 } },
      lore: [{ decor: 'fishing_net', zone: 'room' }] },
  ],
};
