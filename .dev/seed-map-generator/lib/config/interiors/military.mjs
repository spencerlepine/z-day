// Building interiors — barracks, mess hall, radio shack, armory, pump house, quonset, command, bunker.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// Barracks interiors (Military base): a house kind no chunk rolls — a sheet building whose
// `CONFIG.buildings.sheets` entry sets `interiorKind: 'barracks'` leads into one (`buildings-barracks`,
// Outskirts East / The Dead Zone). The same keys as `houseInteriors`; a FLAT-suite of the long `bunks` hall
// (bunk rows, footlockers) by the door, the small CO `office` at the end through a pier gap, and on
// the long plan a `supply` closet under the office through a partition doorway. Its wall / floor /
// furniture sets are THE shared military sets (mess hall, armory, radio shack, command building,
// infirmary, quonset reuse them).
export const barracksInteriors = {
  seedSalt: 0xBA22,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  // THE shared military wall: two-tone `military-block` (grey over olive drab), the CO office now and
  // then in plain painted block, the supply closet in bare concrete.
  walls: {
    bunks: { 'military-block': 1 },
    office: { 'military-block': 0.75, 'cinderblock-painted': 0.25 },
    supply: { concrete: 0.6, 'military-block': 0.4 },
  },
  floorSet: 'barracks',
  furnitureSet: 'barracks',
  // The duty roster in the bunk hall (ripped off its clip when ransacked); the base map and a
  // propaganda poster in the CO office (torn when ransacked).
  lore: [
    { decor: 'duty_roster', zone: 'bunks', skin: 'abandoned' },
    { decor: 'duty_roster_torn', zone: 'bunks', skin: 'ransacked' },
    { decor: 'wall_map', zone: 'office' },
    { decor: 'propaganda_poster', zone: 'office', skin: 'abandoned' },
    { decor: 'propaganda_poster_torn', zone: 'office', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      window_high: 0.3, window_high_boarded: 0.06, window_high_broken: 0.03, propaganda_poster: 0.12,
      propaganda_poster_torn: 0.02, poster: 0.04, vent: 0.06, calendar: 0.03, stain: 0.1, crack: 0.06,
    },
    zones: {
      office: { kinds: { calendar: 3, vent: 0.5 } },
      supply: { kinds: { propaganda_poster: 0, propaganda_poster_torn: 0, poster: 0, calendar: 0, window_high: 0.5, vent: 2, stain: 2, crack: 2 } },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, propaganda_poster: 0.3,
      propaganda_poster_torn: 6, poster: 0.6,
    },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
  doorTrim: true,
  // Base stores: metal boxes, ammo and supply crates; no barrels indoors.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.5, [ContainerType.AMMO_CRATE_STACK]: 0.6, [ContainerType.SUPPLY_CRATE_STACK]: 0.8,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  floorplans: [
    {
      name: 'barracks', width: 17, height: 9, exitX: 9,
      piers: [{ x: 11, gap: [3, 4] }],
      partitions: [],
      zones: { bunks: { x: 1, y: 1, w: 10, h: 7 }, office: { x: 12, y: 1, w: 4, h: 7 } },
    },
    {
      name: 'barracks-long', width: 19, height: 10, exitX: 10,
      piers: [{ x: 13, gap: [3, 4] }],
      partitions: [{ row: 5, from: 'east', to: 15 }],
      zones: { bunks: { x: 1, y: 1, w: 12, h: 8 }, office: { x: 14, y: 1, w: 4, h: 4 }, supply: { x: 14, y: 5, w: 4, h: 4 } },
    },
  ],
};

// Mess hall interiors (Military base): a house kind no chunk rolls — the cinder-block model of the
// `buildings-barracks` sheet leads into one (`interiorKinds`; no mess hall building yet). The same keys as
// `houseInteriors`; a FLAT-suite of the long `mess` hall (tables + benches) by the door, the `kitchen`
// (serving line, stoves) down one side through a pier gap, the walk-in `pantry` off the kitchen through
// a partition doorway. Reuses the shared military wall / floor sets.
export const messHallInteriors = {
  seedSalt: 0x3E55,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    mess: { 'military-block': 1 },
    kitchen: { 'cinderblock-painted': 0.5, 'military-block': 0.3, clinical: 0.2 },
    pantry: { concrete: 0.7, 'military-block': 0.3 },
  },
  floorSet: 'mess-hall',
  furnitureSet: 'mess-hall',
  // The serving window on the hall's north run beside the kitchen pier (shuttered when the base was
  // abandoned, forced open when ransacked) first, so it gets that column; the BASIC 7 nutrition chart
  // (torn when ransacked) beside the menu board and duty roster.
  lore: [
    { decor: 'serving_window_shuttered', zone: 'mess', wall: 'pier', skin: 'abandoned' },
    { decor: 'serving_window', zone: 'mess', wall: 'pier', skin: 'ransacked' },
    { decor: 'menu_board', zone: 'mess' },
    { decor: 'duty_roster', zone: 'mess', skin: 'abandoned' },
    { decor: 'duty_roster_torn', zone: 'mess', skin: 'ransacked' },
    { decor: 'nutrition_poster', zone: 'mess', skin: 'abandoned' },
    { decor: 'nutrition_poster_torn', zone: 'mess', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      window_high: 0.3, window_high_boarded: 0.06, window_high_broken: 0.03, propaganda_poster: 0.1,
      propaganda_poster_torn: 0.02, poster: 0.04, vent: 0.06, stain: 0.1, crack: 0.06, nutrition_poster: 0.05,
      nutrition_poster_torn: 0.01,
    },
    zones: {
      kitchen: { kinds: { propaganda_poster: 0.3, poster: 0.3, window_high: 0.6, vent: 3, stain: 3, crack: 1.5, nutrition_poster: 1.5 } },
      pantry: { kinds: { propaganda_poster: 0, propaganda_poster_torn: 0, poster: 0, window_high: 0, vent: 1.5, stain: 2, crack: 2, nutrition_poster: 0, nutrition_poster_torn: 0 } },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, propaganda_poster: 0.3,
      propaganda_poster_torn: 6, poster: 0.6, nutrition_poster: 0.3, nutrition_poster_torn: 6,
    },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
  // The kitchen's swinging door on the pier end by its gap; plain trim on the pantry doorway.
  doorTrim: { front: 'door_trim', partition: 'door_trim', pier: 'swing_door' },
  // Base stores: cardboard ration boxes, metal boxes and supply crates; no barrels.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.8, [ContainerType.SUPPLY_CRATE_STACK]: 0.8,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Wall containers lean into the pantry, supply crates there (`containerZones` / `containerZoneTypes`).
  containerZones: { pantry: 8, kitchen: 3, mess: 0.3 },
  containerZoneTypes: { pantry: { [ContainerType.SUPPLY_CRATE_STACK]: 1.6 } },
  floorplans: [
    // Kitchen down the side through the pier gap, the walk-in pantry behind it (south).
    {
      name: 'mess-hall', width: 17, height: 11, exitX: 5,
      piers: [{ x: 11, gap: [4, 5] }],
      partitions: [{ row: 6, from: 'east', to: 13 }],
      zones: { mess: { x: 1, y: 1, w: 10, h: 9 }, kitchen: { x: 12, y: 1, w: 4, h: 5 }, pantry: { x: 12, y: 6, w: 4, h: 4 } },
    },
    // A longer hall, the pantry at the north end of the side strip, the kitchen below it.
    {
      name: 'mess-hall-long', width: 19, height: 11, exitX: 6,
      piers: [{ x: 13, gap: [6, 7] }],
      partitions: [{ row: 4, from: 'east', to: 15 }],
      zones: { mess: { x: 1, y: 1, w: 12, h: 9 }, pantry: { x: 14, y: 1, w: 4, h: 3 }, kitchen: { x: 14, y: 4, w: 4, h: 6 } },
    },
  ],
};

// Radio shack / comms hut interiors (Military base): a house kind no chunk rolls — the `buildings-radio`
// sheet's door leads into one (`interiorKind: 'radio-shack'`). The same keys as `houseInteriors`; a
// FLAT-single box, one `comms` zone: radio desks on the north wall, equipment racks down the sides.
// Reuses the shared military wall / floor sets. The last-transmissions log is art only (no readable props).
export const radioShackInteriors = {
  seedSalt: 0x2AD1,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: { comms: { 'military-block': 0.8, concrete: 0.2 } },
  floorSet: 'radio-shack',
  furnitureSet: 'radio-shack',
  lore: [
    { decor: 'wall_map', zone: 'comms' },
    { decor: 'frequency_chart', zone: 'comms', skin: 'abandoned' },
    { decor: 'frequency_chart_torn', zone: 'comms', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.45,
    kinds: {
      cable_tray: 0.4, cable_tray_sagging: 0.02, transmission_log: 0.06,
      window_high: 0.2, window_high_boarded: 0.05, window_high_broken: 0.03, propaganda_poster: 0.04,
      propaganda_poster_torn: 0.01, vent: 0.08, calendar: 0.03, stain: 0.08, crack: 0.05,
    },
    // The cable tray runs on along the wall and ends where its bundle drops to the desks.
    runs: [{ kinds: ['cable_tray'], extend: 0.85, west: 'cable_tray_west', east: 'cable_tray_east', single: 'cable_tray_single' }],
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, propaganda_poster: 0.3,
      propaganda_poster_torn: 6, cable_tray: 0.6, cable_tray_sagging: 12, transmission_log: 0.4,
    },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
  doorTrim: true,
  // A hut's spares: a metal box or two, ammo now and then; no barrels.
  containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.5, [ContainerType.AMMO_CRATE_STACK]: 0.4, [ContainerType.SUPPLY_CRATE_STACK]: 0.4,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  floorplans: [
    { name: 'comms', width: 8, height: 7, exitX: 3, piers: [], partitions: [],
      zones: { comms: { x: 1, y: 1, w: 6, h: 5 } } },
    { name: 'comms-wide', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
      zones: { comms: { x: 1, y: 1, w: 7, h: 5 } } },
  ],
};

// Armory interiors (Military base): a house kind no chunk rolls — the `buildings-blast-bunkers` sheet's
// blast door leads into one (`interiorKind: 'armory'`). The same keys as `houseInteriors`; THE gun loot
// room: an `issue` strip by the door and the arms `cage` behind a see-through cage partition
// (`partitionMaterial`), or one bare `cage` vault. Skins: `sealed` (racks still full — the late-game
// payoff), abandoned, ransacked. Reuses the shared military wall / floor sets. Key gating NOT done: the
// generator places no keys, so a keyed door would shut the room for good (verify-maps' round trip).
export const armoryInteriors = {
  seedSalt: 0xA2E0,
  rooms: [],
  mirrorChance: 0.5,
  skins: { sealed: 0.3, abandoned: 0.4, ransacked: 0.3 },
  walls: {
    issue: { 'military-block': 0.7, concrete: 0.3 },
    cage: { concrete: 0.6, 'military-block': 0.4 },
  },
  partitionMaterial: 'cage',
  floorSet: 'armory',
  furnitureSet: 'armory',
  // The duty roster and weapons sign-out board in the issue strip, the AMMUNITION HANDLING sign wired to the
  // cage's bars (torn when ransacked); the vault plan pins its own on its north run.
  lore: [
    { decor: 'duty_roster', zone: 'issue', skin: 'sealed' },
    { decor: 'duty_roster', zone: 'issue', skin: 'abandoned' },
    { decor: 'duty_roster_torn', zone: 'issue', skin: 'ransacked' },
    { decor: 'sign_out_board', zone: 'issue' },
    { decor: 'ammo_sign', zone: 'cage', wall: 'partition', skin: 'sealed' },
    { decor: 'ammo_sign', zone: 'cage', wall: 'partition', skin: 'abandoned' },
    { decor: 'ammo_sign_torn', zone: 'cage', wall: 'partition', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.35,
    kinds: {
      gun_rack: 0.12, gun_rack_empty: 0.1, window_high: 0.06, window_high_boarded: 0.03, propaganda_poster: 0.04,
      propaganda_poster_torn: 0.01, vent: 0.1, stain: 0.08, crack: 0.05, ammo_sign: 0.03, ammo_sign_torn: 0.01,
    },
    zones: {
      cage: { chance: 0.25, kinds: { window_high: 0, window_high_boarded: 0, propaganda_poster: 0, propaganda_poster_torn: 0, gun_rack: 2, stain: 2, ammo_sign: 0, ammo_sign_torn: 0 } },
    },
  },
  skinDecor: {
    sealed: { gun_rack_empty: 0.2, stain: 0.5, crack: 0.5, ammo_sign_torn: 0 },
    abandoned: {},
    ransacked: { gun_rack: 0.15, gun_rack_empty: 3, stain: 4, crack: 3, window_high_boarded: 4, propaganda_poster: 0.3, propaganda_poster_torn: 6, ammo_sign: 0.2, ammo_sign_torn: 4 },
  },
  weathered: { sealed: 0.12, abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { sealed: 0.06, abandoned: 0.12, ransacked: 0.25 },
  // The outer door's reinforced jamb (ARMORY / AUTHORIZED PERSONNEL ONLY; decor only, not key-gated).
  doorTrim: { front: 'armory_door_front', partition: 'cage_door' },
  // The arms room's stores: ammo crate stacks, steel crates (shotguns) and boxes; no barrels, cartons or toolboxes.
  containers: { [ContainerSite.INTERIOR_WALL]: 1 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.AMMO_CRATE_STACK]: 1.2, [ContainerType.METAL_CRATE]: 1.2, [ContainerType.METAL_BOX]: 1,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  floorplans: [
    // The cage across the back, its door at the partition's east end.
    {
      name: 'armory', width: 11, height: 9, exitX: 4,
      piers: [],
      partitions: [{ row: 4, from: 'west', to: 7 }],
      zones: { issue: { x: 1, y: 1, w: 9, h: 3 }, cage: { x: 1, y: 4, w: 9, h: 4 } },
    },
    // A wider issue strip, the cage door at the partition's west end.
    {
      name: 'armory-wide', width: 13, height: 9, exitX: 7,
      piers: [],
      partitions: [{ row: 4, from: 'east', to: 3 }],
      zones: { issue: { x: 1, y: 1, w: 11, h: 3 }, cage: { x: 1, y: 4, w: 11, h: 4 } },
    },
    // A bare vault: one box, racks round the walls.
    { name: 'armory-vault', width: 9, height: 8, exitX: 4, piers: [], partitions: [],
      zones: { cage: { x: 1, y: 1, w: 7, h: 6 } },
      lore: [
        { decor: 'sign_out_board', zone: 'cage' },
        { decor: 'ammo_sign', zone: 'cage', skin: 'sealed' },
        { decor: 'ammo_sign', zone: 'cage', skin: 'abandoned' },
        { decor: 'ammo_sign_torn', zone: 'cage', skin: 'ransacked' },
      ] },
  ],
};

// Pump house / substation interiors (Industrial / Junkyard): a house kind no chunk rolls — the
// `buildings-pumphouses` sheet's door leads into one (`interiorKind: 'pump-house'`). The same keys as
// `houseInteriors`; a FLAT-single box, one `pump` zone (pump machinery, the generator, gauge panels), the
// `substation` plan adds a `transformer` bay behind a cage partition. The ladder down to a maintenance
// tunnel is skipped (MULTI-LEVEL); the generator repair is art only (broken / running props, no mechanic).
export const pumpHouseInteriors = {
  seedSalt: 0x9A51,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    pump: { concrete: 0.45, cinderblock: 0.35, steel: 0.2 },
    transformer: { concrete: 0.6, cinderblock: 0.4 },
  },
  floorSet: 'pump-house',
  furnitureSet: 'pump-house',
  // The DANGER HIGH VOLTAGE sign wired to the transformer bay's cage (substation only), a breaker panel
  // on the pump room's run (its door hanging open when ransacked).
  lore: [
    { decor: 'high_voltage_sign', zone: 'transformer', wall: 'partition' },
    { decor: 'breaker_panel', zone: 'pump', skin: 'abandoned' },
    { decor: 'breaker_panel_open', zone: 'pump', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.6,
    kinds: {
      pipe_run: 0.5, valve_wheel: 0.15, pressure_gauges: 0.1, transformer_cage: 0.04, high_voltage_sign: 0.03,
      pipe: 0.06, vent: 0.08, window_high: 0.06, window_high_boarded: 0.03, stain: 0.08, crack: 0.05,
    },
    // The bay's only run is its cage partition: nothing rolls on the bars but the pinned sign.
    zones: { transformer: { chance: 0 } },
    // The pipe runs on along the wall, elbowing down into the floor at its ends; a middle may carry a valve.
    runs: [{ kinds: ['pipe_run'], extend: 0.85, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
      inner: { chance: 0.5, kinds: { pipe_run_valve: 1, pipe_run_leaking: 0.15 } } }],
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 3, crack: 3, window_high: 0.5, window_high_boarded: 4, pipe_run_leaking: 6 },
  },
  weathered: { abandoned: 0.3, ransacked: 0.45 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
  doorTrim: { front: 'door_trim', partition: 'cage_door' },
  // A utility hut's spares: toolboxes, steel boxes, an oil drum; no wooden barrels.
  containers: { [ContainerSite.INTERIOR_WALL]: 0.5 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.TOOLBOX]: 1.2, [ContainerType.METAL_BOX]: 1, [ContainerType.METAL_BARREL]: 0.4,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.CARDBOARD_BOX_PILE]: 0.2,
    },
  },
  floorplans: [
    { name: 'pump', width: 8, height: 7, exitX: 3, piers: [], partitions: [],
      zones: { pump: { x: 1, y: 1, w: 6, h: 5 } } },
    { name: 'pump-wide', width: 9, height: 7, exitX: 4, piers: [], partitions: [],
      zones: { pump: { x: 1, y: 1, w: 7, h: 5 } } },
    // The substation: a transformer bay across the back behind cage bars, its gate at the partition's west end.
    { name: 'substation', width: 9, height: 8, exitX: 5, piers: [],
      partitions: [{ row: 4, from: 'east', to: 3, material: 'cage' }],
      zones: { pump: { x: 1, y: 1, w: 7, h: 3 }, transformer: { x: 1, y: 4, w: 7, h: 3 } } },
  ],
};

// Quonset hut interiors (Military base): a house kind no chunk rolls — the `buildings-quonsets` sheet's
// south end-wall door leads into one (`interiorKind: 'quonset'`). The same keys as `houseInteriors`, plus
// `northDepth` 1 (the tall arched end wall). A FLAT-single open half-cylinder, one `hut` zone, long
// north-south from the door: `supply` (crate stacks, stored tents), `triage` (a field-hospital cot row
// down each side of a clear aisle), `ransacked` (a picked-over supply depot).
export const quonsetInteriors = {
  seedSalt: 0x0A75,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { supply: 0.45, triage: 0.35, ransacked: 0.2 },
  // The arched shell: galvanized `quonset` or the olive-drab `quonset-olive`.
  walls: { hut: { quonset: 0.6, 'quonset-olive': 0.4 } },
  floorSet: 'quonset',
  furnitureSet: 'quonset',
  lore: [
    { decor: 'wall_map', zone: 'hut', skin: 'supply' },
    { decor: 'duty_roster', zone: 'hut', skin: 'triage' },
    { decor: 'duty_roster_torn', zone: 'hut', skin: 'ransacked' },
    { decor: 'louvre_vent', zone: 'hut', skin: 'supply' },
    { decor: 'louvre_vent', zone: 'hut', skin: 'triage' },
    { decor: 'louvre_vent', zone: 'hut', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      window_high: 0.2, window_high_boarded: 0.04, window_high_broken: 0.03, propaganda_poster: 0.06,
      propaganda_poster_torn: 0.01, vent: 0.12, stain: 0.12, crack: 0.04, louvre_vent: 0.14, arch_rib: 0.18,
    },
  },
  skinDecor: {
    supply: {},
    triage: { propaganda_poster: 0.3, stain: 1.5 },
    ransacked: {
      stain: 3, crack: 2, window_high_boarded: 5, window_high_broken: 5, window_high: 0.5, propaganda_poster: 0.3,
      propaganda_poster_torn: 6, arch_rib: 0.7,
    },
  },
  weathered: { supply: 0.25, triage: 0.3, ransacked: 0.45 },
  weatheredFloor: { supply: 0.12, triage: 0.15, ransacked: 0.25 },
  // The end wall's door leaves swung open flat either side of the doorway (run + the face row under it).
  doorTrim: { front: 'end_door' },
  // Base stores: supply and ammo crate stacks, metal boxes, ration cartons; no barrels.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.SUPPLY_CRATE_STACK]: 1.5, [ContainerType.AMMO_CRATE_STACK]: 0.6, [ContainerType.METAL_BOX]: 0.8,
      [ContainerType.CARDBOARD_BOX_PILE]: 0.5, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  // Rows 0-1 are the tall end wall, so the zone starts on row 2; the door on the middle column.
  floorplans: [
    { name: 'hut', width: 11, height: 12, exitX: 5, piers: [], partitions: [],
      zones: { hut: { x: 1, y: 2, w: 9, h: 9 } } },
    { name: 'hut-long', width: 11, height: 14, exitX: 5, piers: [], partitions: [],
      zones: { hut: { x: 1, y: 2, w: 9, h: 11 } } },
  ],
};

// Command building interiors (Military base): a house kind no chunk rolls — a sheet building whose
// `CONFIG.buildings.sheets` entry sets `interiorKind: 'command'` leads in (no command / HQ building is
// shipped yet: the `army-post` district's HQ barracks does, `CONFIG.districts`). The same keys as `houseInteriors`, plus `northDepth` 1 (every wall 2-high).
// A FLAT-suite: the `briefing` room (wall map, briefing table) by the door between two piers, the staff
// `office` west of it through one pier's gap, the `records` room behind the office's partition doorway
// (the research-paper lore cache; its locked door is decor — no key gating yet), the CO's office (`co`)
// east behind the other pier.
export const commandInteriors = {
  seedSalt: 0xC0A1,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    briefing: { 'military-block': 1 },
    office: { 'military-block': 0.7, 'cinderblock-painted': 0.3 },
    records: { 'military-block': 0.5, concrete: 0.5 },
    co: { 'military-block': 0.6, 'cinderblock-painted': 0.4 },
  },
  floorSet: 'command',
  furnitureSet: 'command',
  // Briefing and CO pins are per floorplan (`lore` x pins: the big map, the clock row); the records
  // room's research board is two cells tall (`decor.continueDown`).
  lore: [
    { decor: 'corkboard', zone: 'records', skin: 'abandoned' },
    { decor: 'corkboard_torn', zone: 'records', skin: 'ransacked' },
    { decor: 'classified_board', zone: 'records', skin: 'abandoned' },
    { decor: 'classified_board_torn', zone: 'records', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      window_high: 0.26, window_high_boarded: 0.05, window_high_broken: 0.03, propaganda_poster: 0.1, propaganda_poster_torn: 0.02,
      frequency_chart: 0.04, calendar: 0.04, vent: 0.06, stain: 0.1, crack: 0.05, outlet: 0.03, light_switch: 0.03,
    },
    zones: {
      co: { kinds: { calendar: 2.5, vent: 0.5, frequency_chart: 0.5 } },
      records: { chance: 0.2, kinds: { propaganda_poster: 0, propaganda_poster_torn: 0, calendar: 0, frequency_chart: 0, window_high: 0.4, vent: 2, stain: 2, crack: 2 } },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 4, crack: 3, window_high_boarded: 6, window_high_broken: 6, window_high: 0.5, propaganda_poster: 0.3,
      propaganda_poster_torn: 6, frequency_chart: 0.5,
    },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25 },
  // The locked records-room door on the office's partition doorway (decor only).
  doorTrim: { front: 'door_trim', partition: 'records_door' },
  // HQ stores: steel boxes, cartons of files, the odd ammo / supply crate; no barrels.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.4, [ContainerType.CARDBOARD_BOX_PILE]: 0.8, [ContainerType.AMMO_CRATE_STACK]: 0.3,
      [ContainerType.SUPPLY_CRATE_STACK]: 0.4, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Wall containers lean into the records room (`containerZones`).
  containerZones: { records: 10, co: 0.6 },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door on the briefing room
  // between the piers; the office through the west pier's gap, the records room north of it behind
  // the partition (its doorway beside the pier); the CO's office east through the other pier's gap.
  floorplans: [
    { name: 'hq', width: 21, height: 12, exitX: 11,
      piers: [{ x: 7, gap: [7, 8] }, { x: 15, gap: [7, 8] }],
      partitions: [{ row: 5, from: 'west', to: 5 }],
      zones: { records: { x: 1, y: 2, w: 6, h: 3 }, office: { x: 1, y: 5, w: 6, h: 6 }, briefing: { x: 8, y: 2, w: 7, h: 9 }, co: { x: 16, y: 2, w: 4, h: 9 } },
      // The briefing map's two end pieces (no room for the middle beside the door), the roster and poster.
      lore: [
        { decor: 'briefing_map_west', x: 13, skin: 'abandoned' }, { decor: 'briefing_map_east', x: 14, skin: 'abandoned' },
        { decor: 'briefing_map_torn_west', x: 13, skin: 'ransacked' }, { decor: 'briefing_map_torn_east', x: 14, skin: 'ransacked' },
        { decor: 'duty_roster', x: 8, skin: 'abandoned' }, { decor: 'duty_roster_torn', x: 8, skin: 'ransacked' },
        { decor: 'propaganda_poster', x: 9, skin: 'abandoned' }, { decor: 'propaganda_poster_torn', x: 9, skin: 'ransacked' },
        { decor: 'clocks_row_west', x: 16 }, { decor: 'clocks_row', x: 17, skin: 'abandoned' }, { decor: 'clocks_row_stopped', x: 17, skin: 'ransacked' },
        { decor: 'clocks_row_east', x: 18 }, { decor: 'precinct_map', x: 19 },
      ] },
    { name: 'hq-wide', width: 23, height: 13, exitX: 12,
      piers: [{ x: 7, gap: [8, 9] }, { x: 17, gap: [8, 9] }],
      partitions: [{ row: 6, from: 'west', to: 5 }],
      zones: { records: { x: 1, y: 2, w: 6, h: 4 }, office: { x: 1, y: 6, w: 6, h: 6 }, briefing: { x: 8, y: 2, w: 9, h: 10 }, co: { x: 18, y: 2, w: 4, h: 10 } },
      lore: [
        { decor: 'briefing_map_west', x: 14, skin: 'abandoned' }, { decor: 'briefing_map', x: 15, skin: 'abandoned' }, { decor: 'briefing_map_east', x: 16, skin: 'abandoned' },
        { decor: 'briefing_map_torn_west', x: 14, skin: 'ransacked' }, { decor: 'briefing_map_torn', x: 15, skin: 'ransacked' }, { decor: 'briefing_map_torn_east', x: 16, skin: 'ransacked' },
        { decor: 'duty_roster', x: 8, skin: 'abandoned' }, { decor: 'duty_roster_torn', x: 8, skin: 'ransacked' },
        { decor: 'propaganda_poster', x: 10, skin: 'abandoned' }, { decor: 'propaganda_poster_torn', x: 10, skin: 'ransacked' },
        { decor: 'clocks_row_west', x: 18 }, { decor: 'clocks_row', x: 19, skin: 'abandoned' }, { decor: 'clocks_row_stopped', x: 19, skin: 'ransacked' },
        { decor: 'clocks_row_east', x: 20 }, { decor: 'precinct_map', x: 21 },
      ] },
  ],
};
