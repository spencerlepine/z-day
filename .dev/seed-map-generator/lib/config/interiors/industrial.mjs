// Building interiors — ruin, warehouse, factory, power plant, control room, sewers.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// Concrete ruin interiors (Downtown, war-torn): a house kind (lib/houses.mjs `HOUSE_KINDS`); no chunk rolls it,
// the `buildings-concrete` sheet's standing blocks lead into one (`interiorKind: 'ruin'`). The same keys as
// `houseInteriors`; shelled-out concrete rooms — rubble piles, blown wall gaps, burnt husks. `shelled`: shot
// up and blasted; `burnt`: gutted by fire; `collapsed`: the ceiling came down. The collapsed-floor drop to a
// basement is skipped (MULTI-LEVEL); the hole is a floor stamp only.
export const ruinInteriors = {
  seedSalt: 0x7B1E,
  rooms: [],
  mirrorChance: 0.5,
  skins: { shelled: 0.45, burnt: 0.3, collapsed: 0.25 },
  walls: {
    hall: { 'concrete-shelled': 0.75, concrete: 0.15, cinderblock: 0.1 },
    back: { 'concrete-shelled': 0.7, cinderblock: 0.3 },
  },
  // A burnt-out ruin's walls are soot-blackened (`wallsBySkin`, lib/houses.mjs).
  wallsBySkin: {
    burnt: { hall: { 'concrete-scorched': 0.85, 'concrete-shelled': 0.15 }, back: { 'concrete-scorched': 0.75, cinderblock: 0.25 } },
  },
  floorSet: 'ruin',
  furnitureSet: 'ruin',
  // MULTI-LEVEL: the collapsed floor (the 2x2 `floor_hole` stamp, `onStamp` its south-west cell) drops
  // into the rubble basement, a ladder back up its north wall.
  levels: [{
    link: 'hole', template: 'rubble-basement', chance: 1, name: 'Basement',
    onStamp: { sheet: 'ruin-floor-decals', kind: 'floor_hole', cell: [0, 1] },
  }],
  // A sandbagged window and a shell breach where the shelled ruin's last stand was, the soot plume of the
  // fire that gutted the burnt one, a rubble-choked breach in the collapsed one; days tallied in the back room.
  lore: [
    { decor: 'window_sandbagged', zone: 'hall', skin: 'shelled' }, { decor: 'wall_breach', zone: 'hall', skin: 'shelled' },
    { decor: 'soot_plume', zone: 'hall', skin: 'burnt' }, { decor: 'wall_breach_rubble', zone: 'hall', skin: 'collapsed' },
    { decor: 'tally_marks', zone: 'back' },
  ],
  // Breaches, rebar and blown windows are decor, not openings: the pier's gap is the walkable blown-through wall.
  decor: {
    chance: 0.55,
    kinds: {
      bullet_pocks: 0.2, bullet_pocks_heavy: 0.08, blast_scar: 0.08, wall_breach: 0.07, wall_breach_rubble: 0.05,
      rebar_stub: 0.08, plaster_peel: 0.1, window_blown: 0.1, window_sandbagged: 0.04, window_boarded: 0.05,
      window_dark: 0.03, pipe_snapped: 0.04, soot_plume: 0.03, stain: 0.07, crack: 0.12,
    },
    zones: {
      back: { chance: 0.6, kinds: { wall_breach: 2, wall_breach_rubble: 2.5, window_blown: 0.4, window_sandbagged: 0, window_boarded: 0.3 } },
    },
  },
  skinDecor: {
    shelled: { bullet_pocks: 1.5, bullet_pocks_heavy: 1.5, window_sandbagged: 1.5, soot_plume: 0.3 },
    burnt: { soot_plume: 8, blast_scar: 1.5, stain: 2, plaster_peel: 1.8, bullet_pocks_heavy: 0.5, window_sandbagged: 0.5 },
    collapsed: { wall_breach_rubble: 3, wall_breach: 1.5, rebar_stub: 3, crack: 2.5, window_sandbagged: 0.3 },
  },
  weathered: { shelled: 0.5, burnt: 0.55, collapsed: 0.6 },
  // Every doorway's jambs — the way in, the blown-through pier's ends — broken back to ragged concrete and rebar.
  doorTrim: { front: 'breach_trim', partition: 'breach_trim', pier: 'breach_trim' },
  weatheredFloor: { shelled: 0.4, burnt: 0.4, collapsed: 0.5 },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 0.6, [ContainerType.WOODEN_CRATE]: 0.6, [ContainerType.METAL_BOX]: 0.6,
      [ContainerType.METAL_BARREL]: 0.3, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.TOOLBOX]: 0.2,
    },
  },
  floorplans: [
    { name: 'shell', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
      zones: { hall: { x: 1, y: 1, w: 7, h: 5 } } },
    { name: 'shell-wide', width: 11, height: 8, exitX: 5, piers: [], partitions: [],
      zones: { hall: { x: 1, y: 1, w: 9, h: 6 } } },
    // Two rooms, the wall between them blown through (the pier's gap).
    { name: 'gutted', width: 13, height: 9, exitX: 4,
      piers: [{ x: 8, gap: [3, 5] }], partitions: [],
      zones: { hall: { x: 1, y: 1, w: 7, h: 7 }, back: { x: 9, y: 1, w: 3, h: 7 } } },
  ],
};

// Warehouse interiors (Industrial / Junkyard): a house kind no chunk rolls — the `buildings-warehouses`
// sheet's person / office door leads into one (`interiorKind: 'warehouse'`). The same keys as
// `houseInteriors`, plus `northDepth` 1 (every wall 2-high: reads tall, capped at 2). A FLAT-suite: the
// big open `floor` by the door (closed roll-up dock doors on its north run, shelving-rack aisles laid by
// the furniture pass's `at: 'aisle'`), the `dock` staging strip east through the pier's gap, the small
// `office` box north of it behind the partition doorway. The catwalk ring is MULTI-LEVEL: skipped.
export const warehouseInteriors = {
  seedSalt: 0xA4E1,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    floor: { corrugated: 0.7, cinderblock: 0.3 },
    dock: { corrugated: 0.6, cinderblock: 0.4 },
    office: { 'cinderblock-painted': 0.5, 'stud-plywood': 0.3, 'drywall-commercial': 0.2 },
  },
  floorSet: 'warehouse',
  furnitureSet: 'warehouse',
  // A FORKLIFT TRAFFIC sign on the dock's partition; the stenciled dock number and the SAFETY FIRST placard
  // (torn when ransacked) on the floor after the roll-up door pins (its floorplan's `lore`).
  lore: [{ decor: 'forklift_sign', zone: 'dock', wall: 'partition' }],
  // The clerestory strip runs along the floor's north wall (`runs`: a rolled pane carries on into the next
  // cell), never on the office or the dock's partition.
  decor: {
    chance: 0.3,
    kinds: {
      window_clerestory: 0.22, window_clerestory_broken: 0.04, window_high: 0.06, window_high_boarded: 0.03, window_high_broken: 0.02,
      vent: 0.08, pipe: 0.08, stain: 0.14, crack: 0.06, oil_sign: 0.03, calendar: 0.03, window_blinds: 0.04, forklift_sign: 0.02,
    },
    zones: {
      floor: { chance: 0.45, kinds: { window_clerestory: 3, window_clerestory_broken: 3, window_high: 0.3, calendar: 0 } },
      office: { chance: 0.4, kinds: { window_clerestory: 0, window_clerestory_broken: 0, window_high: 0.6, pipe: 0.3, window_blinds: 4, calendar: 4, oil_sign: 0, forklift_sign: 0 } },
      dock: { kinds: { window_clerestory: 0, window_clerestory_broken: 0, window_high: 0, window_high_boarded: 0, window_high_broken: 0, forklift_sign: 3, calendar: 0 } },
    },
    runs: [{ kinds: ['window_clerestory', 'window_clerestory_broken'], extend: 0.8 }],
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 3, crack: 3, window_clerestory: 0.4, window_clerestory_broken: 6, window_high: 0.5, window_high_boarded: 5,
      window_high_broken: 5, window_blinds: 0.5,
    },
  },
  weathered: { abandoned: 0.35, ransacked: 0.5 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
  doorTrim: true,
  // Warehouse stock: cartons, crates and steel boxes along the walls; a few drums, no ammo.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.METAL_CRATE]: 0.5,
      [ContainerType.METAL_BOX]: 0.6, [ContainerType.SUPPLY_CRATE_STACK]: 0.3, [ContainerType.METAL_BARREL]: 0.3,
      [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_BARREL]: 0,
    },
  },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. The person door at the floor's west
  // end, closed roll-up dock doors along its north run; the dock strip through the pier's gap, the office
  // north of it behind the partition (its doorway beside the pier).
  floorplans: [
    { name: 'warehouse', width: 22, height: 15, exitX: 2,
      piers: [{ x: 16, gap: [10, 11] }],
      partitions: [{ row: 6, from: 'east', to: 18 }],
      zones: { floor: { x: 1, y: 2, w: 15, h: 12 }, office: { x: 17, y: 2, w: 4, h: 4 }, dock: { x: 17, y: 6, w: 4, h: 8 } },
      lore: [
        { decor: 'rollup_door_tall_west', x: 5 }, { decor: 'rollup_door_tall', x: 6 }, { decor: 'rollup_door_tall_east', x: 7 },
        { decor: 'rollup_door_tall_west', x: 10 }, { decor: 'rollup_door_tall', x: 11 }, { decor: 'rollup_door_tall_east', x: 12 },
        { decor: 'dock_number', x: 4 },
        { decor: 'safety_first', zone: 'floor', skin: 'abandoned' }, { decor: 'safety_first_torn', zone: 'floor', skin: 'ransacked' },
      ] },
    { name: 'warehouse-wide', width: 24, height: 16, exitX: 2,
      piers: [{ x: 17, gap: [11, 12] }],
      partitions: [{ row: 7, from: 'east', to: 19 }],
      zones: { floor: { x: 1, y: 2, w: 16, h: 13 }, office: { x: 18, y: 2, w: 5, h: 5 }, dock: { x: 18, y: 7, w: 5, h: 8 } },
      lore: [
        { decor: 'rollup_door_tall_west', x: 5 }, { decor: 'rollup_door_tall', x: 6 }, { decor: 'rollup_door_tall_east', x: 7 },
        { decor: 'rollup_door_tall_west', x: 11 }, { decor: 'rollup_door_tall', x: 12 }, { decor: 'rollup_door_tall_east', x: 13 },
        { decor: 'dock_number', x: 4 },
        { decor: 'safety_first', zone: 'floor', skin: 'abandoned' }, { decor: 'safety_first_torn', zone: 'floor', skin: 'ransacked' },
      ] },
  ],
};

// The factory floor behind the blue warehouse's door (`buildings-warehouses` `interiorKinds`): a big
// machinery floor, a control room box and a locker room (FLAT-suite); stairs up to the raised control room (`levels`).
export const factoryInteriors = {
  seedSalt: 0xFAC7,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    floor: { corrugated: 0.6, concrete: 0.2, cinderblock: 0.2 },
    control: { 'cinderblock-painted': 0.5, 'drywall-commercial': 0.3, steel: 0.2 },
    lockers: { 'cinderblock-painted': 0.5, cinderblock: 0.3, clinical: 0.2 },
  },
  floorSet: 'factory',
  furnitureSet: 'factory',
  // MULTI-LEVEL: concrete stairs up the floor's north wall (else the ground-floor control room's) to the
  // raised control room overlooking the floor, its stair well back down.
  levels: [{
    link: 'stairs-up', kind: 'control-room', zone: ['floor', 'control'], chance: 0.8, name: 'Control Room',
    backZone: 'overlook', style: 'concrete', inheritSkin: true,
  }],
  // The punch clock on the locker room's partition run (stripped to one card when ransacked) and the shift /
  // quota board in the control room; the E-STOP box, the breaker panel and the SAFETY FIRST placard go on the
  // floor after the roll-up door pins (its floorplan's `lore`).
  lore: [
    { decor: 'punch_clock', zone: 'lockers', wall: 'partition', skin: 'abandoned' },
    { decor: 'punch_clock_empty', zone: 'lockers', wall: 'partition', skin: 'ransacked' },
    { decor: 'shift_board', zone: 'control', skin: 'abandoned' },
    { decor: 'shift_board_torn', zone: 'control', skin: 'ransacked' },
  ],
  // The floor's north wall carries the clerestory strip and the pipe gallery (`runs`; a middle may take a
  // valve, or weep when ransacked) between exhaust fans, ducts and gauges; hard hat hooks in the lockers.
  decor: {
    chance: 0.3,
    kinds: {
      window_clerestory: 0.2, window_clerestory_broken: 0.04, pipe_run: 0.16, pressure_gauges: 0.05, high_voltage_sign: 0.03,
      exhaust_fan: 0.06, ventilation_duct: 0.05, hearing_protection_sign: 0.03, forklift_sign: 0.02,
      hard_hat_hooks: 0.02, hard_hat_hooks_empty: 0.004, window_high: 0.05, window_high_boarded: 0.03, window_high_broken: 0.02,
      vent: 0.08, pipe: 0.06, stain: 0.12, crack: 0.06,
    },
    zones: {
      floor: { chance: 0.5, kinds: { window_clerestory: 3, window_clerestory_broken: 3, pipe_run: 2, hard_hat_hooks: 0, hard_hat_hooks_empty: 0, window_high: 0.3 } },
      control: {
        chance: 0.4,
        kinds: { window_clerestory: 0, window_clerestory_broken: 0, pipe_run: 0, exhaust_fan: 0, forklift_sign: 0, hard_hat_hooks: 0, hard_hat_hooks_empty: 0, hearing_protection_sign: 0, pressure_gauges: 3, high_voltage_sign: 0 },
      },
      lockers: {
        chance: 0.6,
        kinds: { window_clerestory: 0, window_clerestory_broken: 0, pipe_run: 0, exhaust_fan: 0, pressure_gauges: 0, high_voltage_sign: 0, forklift_sign: 0, hard_hat_hooks: 40, hard_hat_hooks_empty: 40, hearing_protection_sign: 2 },
      },
    },
    runs: [
      { kinds: ['window_clerestory', 'window_clerestory_broken'], extend: 0.8 },
      { kinds: ['pipe_run'], extend: 0.85, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
        inner: { chance: 0.4, kinds: { pipe_run_valve: 1, pipe_run_leaking: 0.15 } } },
    ],
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 3, crack: 3, window_clerestory: 0.4, window_clerestory_broken: 6, window_high: 0.5, window_high_boarded: 5, window_high_broken: 5,
      pipe_run_leaking: 6, hard_hat_hooks: 0.3, hard_hat_hooks_empty: 15,
    },
  },
  weathered: { abandoned: 0.35, ransacked: 0.5 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
  doorTrim: true,
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1, [ContainerType.TOOLBOX]: 0.8, [ContainerType.METAL_CRATE]: 0.5, [ContainerType.METAL_BARREL]: 0.5,
      [ContainerType.CARDBOARD_BOX_PILE]: 0.4, [ContainerType.AMMO_CRATE_STACK]: 0, [ContainerType.WOODEN_BARREL]: 0,
    },
  },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. The person door at the floor's west
  // end, closed roll-up doors on its north run; `factory`: the locker room through the pier's gap, the control
  // room north of it behind the partition; `factory-wide`: the control room through the pier's gap (it
  // looks out over the floor), the locker room south of it behind the partition.
  floorplans: [
    { name: 'factory', width: 22, height: 16, exitX: 2,
      piers: [{ x: 16, gap: [11, 12] }],
      partitions: [{ row: 7, from: 'east', to: 18 }],
      zones: { floor: { x: 1, y: 2, w: 15, h: 13 }, control: { x: 17, y: 2, w: 4, h: 5 }, lockers: { x: 17, y: 7, w: 4, h: 8 } },
      lore: [
        { decor: 'rollup_door_tall_west', x: 6 }, { decor: 'rollup_door_tall', x: 7 }, { decor: 'rollup_door_tall_east', x: 8 },
        { decor: 'emergency_stop', zone: 'floor' },
        { decor: 'breaker_panel', zone: 'floor', skin: 'abandoned' }, { decor: 'breaker_panel_open', zone: 'floor', skin: 'ransacked' },
        { decor: 'safety_first', zone: 'floor', skin: 'abandoned' }, { decor: 'safety_first_torn', zone: 'floor', skin: 'ransacked' },
      ] },
    { name: 'factory-wide', width: 26, height: 17, exitX: 2,
      piers: [{ x: 19, gap: [4, 5] }],
      partitions: [{ row: 8, from: 'east', to: 21 }],
      zones: { floor: { x: 1, y: 2, w: 18, h: 14 }, control: { x: 20, y: 2, w: 5, h: 6 }, lockers: { x: 20, y: 8, w: 5, h: 8 } },
      lore: [
        { decor: 'rollup_door_tall_west', x: 7 }, { decor: 'rollup_door_tall', x: 8 }, { decor: 'rollup_door_tall_east', x: 9 },
        { decor: 'rollup_door_tall_west', x: 13 }, { decor: 'rollup_door_tall', x: 14 }, { decor: 'rollup_door_tall_east', x: 15 },
        { decor: 'emergency_stop', zone: 'floor' },
        { decor: 'breaker_panel', zone: 'floor', skin: 'abandoned' }, { decor: 'breaker_panel_open', zone: 'floor', skin: 'ransacked' },
        { decor: 'safety_first', zone: 'floor', skin: 'abandoned' }, { decor: 'safety_first_torn', zone: 'floor', skin: 'ransacked' },
      ] },
  ],
};

// Power plant interiors (Industrial; the ZombieDoctor machine tie-in — worker zombies keep the sludge flowing):
// a house kind no building rolls yet (no outdoor power plant sheet). FLAT-suite: the big turbine `hall` with an
// open radioactive-sludge `trough` (a `liquid` floor-set zone) crossed by a grate `catwalk`, the `control` room
// box and the `workshop` (worker stations); steel stairs down the hall floor to the pipe galleries
// (`networks['power-plant-galleries']`, `levels`).
export const powerPlantInteriors = {
  seedSalt: 0x9E7A,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    hall: { 'bunker-steel': 0.55, 'bunker-concrete': 0.3, concrete: 0.15 },
    control: { steel: 0.4, 'cinderblock-painted': 0.4, 'bunker-concrete': 0.2 },
    workshop: { cinderblock: 0.4, concrete: 0.3, 'bunker-steel': 0.3 },
    trough: { 'bunker-steel': 1 },
    catwalk: { 'bunker-steel': 1 },
  },
  floorSet: 'power-plant',
  furnitureSet: 'power-plant',
  levels: [{ link: 'stairs-down', network: 'power-plant-galleries', zone: 'hall', name: 'Pipe Galleries', style: 'steel', inheritSkin: true }],
  // The annunciator panel and the area radiation monitor on the control room's run, the punch clock on the
  // workshop's partition (damaged twins when ransacked); the hall's pins go after its blast door (floorplan `lore`).
  lore: [
    { decor: 'control_annunciator', zone: 'control', skin: 'abandoned' },
    { decor: 'control_annunciator_dead', zone: 'control', skin: 'ransacked' },
    { decor: 'radiation_monitor', zone: 'control' },
    { decor: 'punch_clock', zone: 'workshop', wall: 'partition', skin: 'abandoned' },
    { decor: 'punch_clock_empty', zone: 'workshop', wall: 'partition', skin: 'ransacked' },
  ],
  // The hall's north wall carries the glowing sludge main (`runs`; a middle may take a valve, or weep sludge when
  // ransacked) and the service pipe between seeps, level gauges, valve wheels and the chained catwalk ladder; the
  // control room more annunciators, the workshop hard hat hooks and shift boards.
  decor: {
    chance: 0.35,
    kinds: {
      pipe_run_sludge: 0.2, pipe_run: 0.06, sludge_seep: 0.05, sludge_level_gauge: 0.04, sludge_level_gauge_cracked: 0.01,
      radiation_sign: 0.03, radiation_sign_faded: 0.01, radiation_monitor: 0.02, catwalk_ladder: 0.025,
      control_annunciator: 0.02, control_annunciator_dead: 0.005, valve_wheel: 0.04, pressure_gauges: 0.04, high_voltage_sign: 0.03,
      breaker_panel: 0.02, exhaust_fan: 0.04, hard_hat_hooks: 0.02, hard_hat_hooks_empty: 0.005, shift_board: 0.01,
      vent: 0.08, pipe: 0.04, stain: 0.1, crack: 0.06,
    },
    zones: {
      hall: { chance: 0.55, kinds: { pipe_run_sludge: 3, sludge_seep: 2, control_annunciator: 0, control_annunciator_dead: 0, hard_hat_hooks: 0, hard_hat_hooks_empty: 0, shift_board: 0 } },
      control: {
        chance: 0.5,
        kinds: {
          pipe_run_sludge: 0, pipe_run: 0, sludge_seep: 0, catwalk_ladder: 0, valve_wheel: 0, exhaust_fan: 0, hard_hat_hooks: 0, hard_hat_hooks_empty: 0,
          control_annunciator: 30, control_annunciator_dead: 30, radiation_monitor: 4, pressure_gauges: 2, sludge_level_gauge: 1.5,
        },
      },
      workshop: {
        chance: 0.45,
        kinds: {
          pipe_run_sludge: 0.3, sludge_seep: 0.5, catwalk_ladder: 0, control_annunciator: 0, control_annunciator_dead: 0, sludge_level_gauge: 0,
          sludge_level_gauge_cracked: 0, hard_hat_hooks: 20, hard_hat_hooks_empty: 20, shift_board: 6,
        },
      },
    },
    runs: [
      { kinds: ['pipe_run_sludge'], extend: 0.85, west: 'pipe_run_sludge_west', east: 'pipe_run_sludge_east', single: 'pipe_run_sludge_single',
        inner: { chance: 0.45, kinds: { pipe_run_sludge_valve: 1, pipe_run_sludge_leaking: 0.5 } } },
      { kinds: ['pipe_run'], extend: 0.8, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
        inner: { chance: 0.4, kinds: { pipe_run_valve: 1, pipe_run_leaking: 0.15 } } },
    ],
  },
  skinDecor: {
    abandoned: { control_annunciator_dead: 0.4, sludge_level_gauge_cracked: 0.5, radiation_sign_faded: 0.5 },
    ransacked: {
      stain: 3, crack: 3, pipe_run_sludge_leaking: 6, pipe_run_leaking: 6, sludge_seep: 2, sludge_level_gauge: 0.4, sludge_level_gauge_cracked: 8,
      radiation_sign: 0.4, radiation_sign_faded: 6, control_annunciator: 0.3, control_annunciator_dead: 6, hard_hat_hooks: 0.3, hard_hat_hooks_empty: 15,
    },
  },
  weathered: { abandoned: 0.35, ransacked: 0.5 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
  doorTrim: true,
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1, [ContainerType.TOOLBOX]: 0.8, [ContainerType.METAL_BARREL]: 0.6, [ContainerType.METAL_TALL_CABINET]: 0.4,
      [ContainerType.CARDBOARD_BOX_PILE]: 0.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.WOODEN_CRATE]: 0,
    },
  },
  // Rows 0-1 the tall north wall, zones from row 2. The person door at the hall's west end. `turbine-hall`: a N-S
  // trough down the hall crossed mid-way by the catwalk, the workshop east through the pier's gap, the control
  // room north of it behind the partition; `turbine-hall-wide`: an E-W trough with a 2-wide catwalk, the control
  // room through the pier's gap (it opens onto the hall), the workshop south of it behind the partition.
  floorplans: [
    { name: 'turbine-hall', width: 24, height: 17, exitX: 2,
      piers: [{ x: 17, gap: [11, 12] }],
      partitions: [{ row: 7, from: 'east', to: 19 }],
      zones: {
        hall: { x: 1, y: 2, w: 16, h: 14 }, control: { x: 18, y: 2, w: 5, h: 5 }, workshop: { x: 18, y: 7, w: 5, h: 9 },
        trough: { x: 8, y: 5, w: 2, h: 9 }, catwalk: { x: 8, y: 9, w: 2, h: 1 },
      },
      lore: [
        { decor: 'blast_door_west', x: 12, skin: 'abandoned' }, { decor: 'blast_door', x: 13, skin: 'abandoned' }, { decor: 'blast_door_east', x: 14, skin: 'abandoned' },
        { decor: 'blast_door_dented_west', x: 12, skin: 'ransacked' }, { decor: 'blast_door_dented', x: 13, skin: 'ransacked' }, { decor: 'blast_door_dented_east', x: 14, skin: 'ransacked' },
        { decor: 'radiation_sign', zone: 'hall', skin: 'abandoned' }, { decor: 'radiation_sign_faded', zone: 'hall', skin: 'ransacked' },
        { decor: 'sludge_level_gauge', zone: 'hall', skin: 'abandoned' }, { decor: 'sludge_level_gauge_cracked', zone: 'hall', skin: 'ransacked' },
      ] },
    { name: 'turbine-hall-wide', width: 28, height: 18, exitX: 2,
      piers: [{ x: 21, gap: [4, 5] }],
      partitions: [{ row: 8, from: 'east', to: 23 }],
      zones: {
        hall: { x: 1, y: 2, w: 20, h: 15 }, control: { x: 22, y: 2, w: 5, h: 6 }, workshop: { x: 22, y: 8, w: 5, h: 9 },
        trough: { x: 4, y: 10, w: 14, h: 2 }, catwalk: { x: 10, y: 10, w: 2, h: 2 },
      },
      lore: [
        { decor: 'blast_door_west', x: 15, skin: 'abandoned' }, { decor: 'blast_door', x: 16, skin: 'abandoned' }, { decor: 'blast_door_east', x: 17, skin: 'abandoned' },
        { decor: 'blast_door_dented_west', x: 15, skin: 'ransacked' }, { decor: 'blast_door_dented', x: 16, skin: 'ransacked' }, { decor: 'blast_door_dented_east', x: 17, skin: 'ransacked' },
        { decor: 'radiation_sign', zone: 'hall', skin: 'abandoned' }, { decor: 'radiation_sign_faded', zone: 'hall', skin: 'ransacked' },
        { decor: 'sludge_level_gauge', zone: 'hall', skin: 'abandoned' }, { decor: 'sludge_level_gauge_cracked', zone: 'hall', skin: 'ransacked' },
      ] },
  ],
};

// Raised factory control room (`factoryInteriors.levels`): a house kind no building rolls — the factory
// floor's stairs lead up to it. One FLAT-single `overlook`, its north run a strip of interior windows
// looking down onto the floor (`observation_window`, joined by `decor.runs`), the control consoles under
// them, desks and cabinets behind. Leaves down its stair well (`backZone`): no front door, no door trim.
export const controlRoomInteriors = {
  seedSalt: 0xC0A7,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: { overlook: { 'cinderblock-painted': 0.5, 'drywall-commercial': 0.3, steel: 0.2 } },
  floorSet: 'control-room',
  furnitureSet: 'control-room',
  lore: [
    { decor: 'observation_window', zone: 'overlook', skin: 'abandoned' },
    { decor: 'observation_window_broken', zone: 'overlook', skin: 'ransacked' },
    { decor: 'shift_board', zone: 'overlook', skin: 'abandoned' },
    { decor: 'shift_board_torn', zone: 'overlook', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.6,
    kinds: {
      observation_window: 1, observation_window_broken: 0.15, emergency_stop: 0.06, wall_clock: 0.05,
      pressure_gauges: 0.06, breaker_panel: 0.04, stain: 0.08, crack: 0.05,
    },
    runs: [{ kinds: ['observation_window', 'observation_window_broken'], extend: 0.9 }],
  },
  skinDecor: {
    abandoned: { observation_window_broken: 0.3 },
    ransacked: { observation_window: 0.4, observation_window_broken: 6, stain: 3, crack: 3, breaker_panel: 0.5 },
  },
  weathered: { abandoned: 0.3, ransacked: 0.45 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.METAL_TALL_CABINET]: 0.4,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.WOODEN_CRATE]: 0.2,
    },
  },
  // Rows 0-1 the tall north wall (the window strip), the overlook from row 2. `exitX` only steers the lore pins.
  floorplans: [
    { name: 'overlook', width: 11, height: 7, exitX: 5, piers: [], partitions: [],
      zones: { overlook: { x: 1, y: 2, w: 9, h: 4 } } },
    { name: 'overlook-wide', width: 13, height: 8, exitX: 6, piers: [], partitions: [],
      zones: { overlook: { x: 1, y: 2, w: 11, h: 5 } } },
  ],
};
