// Building interiors — garage, auto shop, motor pool, storefront, motel, kiosk, gun shop, diner.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// Detached garage interiors (Suburbs): a house kind no chunk rolls — the door of a sheet building
// whose `CONFIG.buildings.sheets` entry sets `interiorKind: 'garage'` leads into one. The same keys as
// `houseInteriors`; a FLAT-single box (no piers or partitions), the `workshop` strip (workbench,
// shelving) beside the `bay` (car on blocks). `containers` / `containerTypes` tune its room containers
// as a bunker template's do.
export const garageInteriors = {
  seedSalt: 0x6A2A,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.6, ransacked: 0.4 },
  walls: {
    workshop: { 'stud-plywood': 1 },
    bay: { 'stud-plywood': 1 },
  },
  floorSet: 'garage',
  furnitureSet: 'garage',
  // A pegboard always hangs over the workbench; a 2-car plan's second bay is a closed roll-up door
  // (its floorplan's `lore`), the first the open one you came in by.
  lore: [{ decor: 'pegboard', zone: 'workshop' }],
  decor: {
    chance: 0.25,
    kinds: {
      pegboard: 0.15, pegboard_empty: 0.05, window_dark: 0.1, window_boarded: 0.08, poster: 0.08, stain: 0.2,
      crack: 0.06, outlet: 0.08, tire_rack: 0.04, fan_belts: 0.04,
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { pegboard: 0.3, pegboard_empty: 5, stain: 3, crack: 3, window_boarded: 2, window_dark: 2 },
  },
  weathered: { abandoned: 0.3, ransacked: 0.45 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.25 },
  // The way out is the open roll-up door: an artless threshold, its steel tracks on the band ends
  // either side (`doorTrim` names the decor drawn there).
  exitType: 'doorway',
  doorTrim: 'rollup_track',
  containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.TOOLBOX]: 1.5 } },
  floorplans: [
    { name: '1-car', width: 9, height: 8, exitX: 5, piers: [], partitions: [],
      zones: { workshop: { x: 1, y: 1, w: 3, h: 6 }, bay: { x: 4, y: 1, w: 4, h: 6 } } },
    { name: '2-car', width: 12, height: 8, exitX: 5, piers: [], partitions: [],
      zones: { workshop: { x: 1, y: 1, w: 3, h: 6 }, bay: { x: 4, y: 1, w: 7, h: 6 } },
      lore: [{ decor: 'rollup_door_west', x: 8 }, { decor: 'rollup_door', x: 9 }, { decor: 'rollup_door_east', x: 10 }] },
  ],
};

// Auto repair shop interiors (Industrial): a house kind no chunk rolls — the `buildings-autoshops`
// sheet's office door leads into one (`interiorKind: 'auto-shop'`). The same keys as
// `houseInteriors`; a FLAT-suite of the open service `bay` by the door (car on the lift, closed
// roll-up bay doors on its north run) and the `parts` room behind a partition doorway or down one
// side through a pier gap. An open service pit leads down into the pit room (`levels`).
export const autoShopInteriors = {
  seedSalt: 0xA570,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.6, ransacked: 0.4 },
  walls: {
    bay: { cinderblock: 0.45, corrugated: 0.35, 'cinderblock-painted': 0.2 },
    parts: { 'stud-plywood': 0.5, cinderblock: 0.3, corrugated: 0.2 },
  },
  floorSet: 'auto-shop',
  furnitureSet: 'auto-shop',
  // MULTI-LEVEL: the open service pit's ladder end (its `service_pit_open` stamp, `onStamp`) is a steel
  // ladder down into the one-wide pit room, its ladder back up. A covered pit stays a floor stamp.
  levels: [{
    link: 'grate-hole', template: 'service-pit', chance: 1, name: 'Service Pit',
    onStamp: { sheet: 'floor-garage-pit', kind: 'service_pit_open', cell: [0, 0] },
  }],
  // A pegboard over the parts room's back wall and the parts-supplier calendar in the bay (its
  // floorplan's `lore`, after the roll-up door pins); tire racks and fan belts favour the parts room.
  decor: {
    chance: 0.3,
    kinds: {
      pegboard: 0.15, pegboard_empty: 0.05, window_dark: 0.08, window_boarded: 0.08, poster: 0.06, stain: 0.2,
      crack: 0.06, outlet: 0.06, pipe: 0.06, tire_rack: 0.25, tire_rack_empty: 0.05, fan_belts: 0.16, oil_sign: 0.12,
      hoist_chain: 0.06,
    },
    zones: {
      parts: { chance: 0.25, kinds: { window_dark: 0, window_boarded: 0, pegboard: 2, tire_rack: 2, fan_belts: 2.5, oil_sign: 0.5 } },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      pegboard: 0.3, pegboard_empty: 5, stain: 3, crack: 3, window_boarded: 2, window_dark: 2,
      tire_rack: 0.3, tire_rack_empty: 6, fan_belts: 0.5,
    },
  },
  weathered: { abandoned: 0.35, ransacked: 0.5 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
  doorTrim: { front: 'door_trim', partition: 'door_trim' },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.TOOLBOX]: 1.5, [ContainerType.METAL_BOX]: 0.6, [ContainerType.METAL_BARREL]: 0.5, [ContainerType.WOODEN_BARREL]: 0,
    },
  },
  floorplans: [
    // The parts room across the back, through a doorway at the partition's east end.
    {
      name: 'bay-back', width: 14, height: 12, exitX: 2,
      piers: [],
      partitions: [{ row: 7, from: 'west', to: 9 }],
      zones: { bay: { x: 1, y: 1, w: 12, h: 6 }, parts: { x: 1, y: 7, w: 12, h: 4 } },
      lore: [
        { decor: 'rollup_door_west', x: 5 }, { decor: 'rollup_door', x: 6 }, { decor: 'rollup_door_east', x: 7 },
        { decor: 'rollup_door_west', x: 9 }, { decor: 'rollup_door', x: 10 }, { decor: 'rollup_door_east', x: 11 },
        { decor: 'pegboard', zone: 'parts', wall: 'partition' }, { decor: 'shop_calendar', zone: 'bay' },
      ],
    },
    // The parts room down one side, through the pier's gap.
    {
      name: 'bay-side', width: 15, height: 10, exitX: 2,
      piers: [{ x: 10, gap: [4, 5] }],
      partitions: [],
      zones: { bay: { x: 1, y: 1, w: 9, h: 8 }, parts: { x: 11, y: 1, w: 3, h: 8 } },
      lore: [
        { decor: 'rollup_door_west', x: 5 }, { decor: 'rollup_door', x: 6 }, { decor: 'rollup_door_east', x: 7 },
        { decor: 'pegboard', zone: 'parts' }, { decor: 'shop_calendar', zone: 'bay' },
      ],
    },
  ],
};

// Motor pool garage interiors (Military base): a house kind no chunk rolls — the `buildings-motorpools`
// sheet's door leads into one (`interiorKind: 'motor-pool'`). The same keys as `houseInteriors`, plus
// `northDepth` 1 (a 2-high shed). A FLAT-single box: the open vehicle `bays` (closed roll-up doors on
// their north run, a Humvee husk, painted bay lines) beside a `tools` strip (benches, tool chests, parts
// shelving). Reuses the auto shop's garage props and floors and the shared military / corrugated walls.
export const motorPoolInteriors = {
  seedSalt: 0x3B01,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    bays: { corrugated: 0.6, 'military-block': 0.4 },
    tools: { 'military-block': 0.6, corrugated: 0.4 },
  },
  floorSet: 'motor-pool',
  furnitureSet: 'motor-pool',
  // A pegboard over the tool strip; the 2-high roll-up doors, a chain hoist (its bare chain and hook when
  // ransacked) and the duty roster (torn when ransacked) in the bays (its floorplan's `lore`).
  lore: [{ decor: 'pegboard', zone: 'tools' }],
  decor: {
    chance: 0.3,
    kinds: {
      pegboard: 0.1, pegboard_empty: 0.04, tire_rack: 0.15, tire_rack_empty: 0.04, fan_belts: 0.12, oil_sign: 0.06,
      window_high: 0.18, window_high_boarded: 0.04, window_high_broken: 0.03, propaganda_poster: 0.04,
      vent: 0.08, pipe: 0.06, stain: 0.16, crack: 0.06, hoist_chain_tall: 0.15, hoist_chain_tall_hook: 0.06,
    },
    zones: {
      tools: { chance: 0.35, kinds: { window_high: 0.3, pegboard: 3, pegboard_empty: 2, fan_belts: 2.5, tire_rack: 1.5, hoist_chain_tall: 0, hoist_chain_tall_hook: 0 } },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      pegboard: 0.3, pegboard_empty: 5, tire_rack: 0.3, tire_rack_empty: 6, stain: 3, crack: 3,
      window_high: 0.5, window_high_boarded: 5, window_high_broken: 5, propaganda_poster: 0.3,
      hoist_chain_tall: 0.5, hoist_chain_tall_hook: 3,
    },
  },
  weathered: { abandoned: 0.35, ransacked: 0.5 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
  doorTrim: true,
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.TOOLBOX]: 1.2, [ContainerType.METAL_BOX]: 0.8, [ContainerType.AMMO_CRATE_STACK]: 0.3,
      [ContainerType.METAL_BARREL]: 0.6, [ContainerType.WOODEN_BARREL]: 0,
    },
  },
  // Rows 0-1 are the tall north wall, so the zones start on row 2. The person door at the bays' west end,
  // the closed roll-up bay doors along their north run, the tool strip down the east side.
  floorplans: [
    { name: 'motor-pool', width: 16, height: 12, exitX: 2, piers: [], partitions: [],
      zones: { bays: { x: 1, y: 2, w: 11, h: 9 }, tools: { x: 12, y: 2, w: 3, h: 9 } },
      lore: [
        { decor: 'rollup_door_tall_west', x: 4 }, { decor: 'rollup_door_tall', x: 5 }, { decor: 'rollup_door_tall_east', x: 6 },
        { decor: 'rollup_door_tall_west', x: 8 }, { decor: 'rollup_door_tall', x: 9 }, { decor: 'rollup_door_tall_east', x: 10 },
        { decor: 'hoist_chain_tall', zone: 'bays', skin: 'abandoned' }, { decor: 'hoist_chain_tall_hook', zone: 'bays', skin: 'ransacked' },
        { decor: 'duty_roster', zone: 'bays', skin: 'abandoned' }, { decor: 'duty_roster_torn', zone: 'bays', skin: 'ransacked' },
      ] },
    { name: 'motor-pool-wide', width: 19, height: 12, exitX: 2, piers: [], partitions: [],
      zones: { bays: { x: 1, y: 2, w: 14, h: 9 }, tools: { x: 15, y: 2, w: 3, h: 9 } },
      lore: [
        { decor: 'rollup_door_tall_west', x: 5 }, { decor: 'rollup_door_tall', x: 6 }, { decor: 'rollup_door_tall_east', x: 7 },
        { decor: 'rollup_door_tall_west', x: 10 }, { decor: 'rollup_door_tall', x: 11 }, { decor: 'rollup_door_tall_east', x: 12 },
        { decor: 'hoist_chain_tall', zone: 'bays', skin: 'abandoned' }, { decor: 'hoist_chain_tall_hook', zone: 'bays', skin: 'ransacked' },
        { decor: 'duty_roster', zone: 'bays', skin: 'abandoned' }, { decor: 'duty_roster_torn', zone: 'bays', skin: 'ransacked' },
      ] },
  ],
};

// Storefront interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) — every building
// interior of a `rooms` chunk is a storefront. The same keys as `houseInteriors`; a FLAT-suite of the
// front `retail` floor (by the door) and the `stock` room behind a partition doorway, where the good
// loot lives. A `skin` is the shop on those bones (video rental, pharmacy, liquor store, arcade, pawn
// shop, laundromat, office).
export const storefrontInteriors = {
  seedSalt: 0x5F0E,
  rooms: ['Town Center'],
  mirrorChance: 0.5,
  skins: { 'video-rental': 1, pharmacy: 1, liquor: 1, arcade: 1, 'pawn-shop': 1, laundromat: 1, office: 1 },
  walls: {
    retail: { 'drywall-commercial': 0.5, 'drywall-painted': 0.3, drywall: 0.2 },
    stock: { cinderblock: 0.6, concrete: 0.4 },
  },
  floorSet: 'storefront',
  furnitureSet: 'storefront',
  // Each skin's signature sign, pinned on the retail floor's north run.
  lore: [
    { decor: 'new_releases', zone: 'retail', skin: 'video-rental' },
    { decor: 'pharmacy_cross', zone: 'retail', skin: 'pharmacy' },
    { decor: 'beer_neon', zone: 'retail', skin: 'liquor' },
    { decor: 'arcade_marquee', zone: 'retail', skin: 'arcade' }, { decor: 'high_score_board', zone: 'retail', skin: 'arcade' },
    { decor: 'pawn_sign', zone: 'retail', skin: 'pawn-shop' }, { decor: 'guitar_wall', zone: 'retail', skin: 'pawn-shop' },
    { decor: 'laundromat_sign', zone: 'retail', skin: 'laundromat' }, { decor: 'laundry_rules', zone: 'retail', skin: 'laundromat' },
    { decor: 'office_directory', zone: 'retail', skin: 'office' }, { decor: 'whiteboard', zone: 'retail', skin: 'office' },
  ],
  // The laundromat's back is bare block; the office is all commercial drywall.
  wallsBySkin: {
    laundromat: { retail: { 'cinderblock-painted': 0.6, 'drywall-commercial': 0.4 } },
    office: { retail: { 'drywall-commercial': 0.8, 'drywall-painted': 0.2 } },
  },
  // Storefront glass dominates the retail run; the per-shop packs are zeroed for the other skins
  // (`skinDecor`), and the stock room (`zones.stock`) gets no glass or shop dressing, only grime.
  decor: {
    chance: 0.3,
    kinds: {
      window_storefront: 0.5, window_storefront_boarded: 0.2, poster: 0.06, stain: 0.08, crack: 0.05, outlet: 0.04,
      light_switch: 0.03, movie_posters: 0.25, new_releases: 0.05, health_poster: 0.2, pharmacy_cross: 0.04,
      beer_neon: 0.12, lotto_sign: 0.12,
      arcade_marquee: 0.04, arcade_posters: 0.25, high_score_board: 0.06, prize_wall: 0.08, change_machine: 0.08,
      change_machine_smashed: 0.05, pawn_sign: 0.04, guitar_wall: 0.15, guitar_wall_empty: 0.1, tool_wall: 0.12,
      tv_shelf: 0.12, window_barred: 0.4, window_barred_broken: 0.12, handgun_board: 0.05, laundromat_sign: 0.04,
      laundry_rules: 0.12, dryer_vent: 0.15, office_directory: 0.04, whiteboard: 0.1, whiteboard_smeared: 0.08,
      motivational_poster: 0.15, wall_clock: 0.08, window_blinds: 0.3, corkboard: 0.06,
    },
    zones: {
      retail: { chance: 0.6 },
      stock: {
        chance: 0.2,
        kinds: {
          window_storefront: 0, window_storefront_boarded: 0, movie_posters: 0, new_releases: 0, health_poster: 0,
          pharmacy_cross: 0, beer_neon: 0, lotto_sign: 0, poster: 2, stain: 3, crack: 3,
          arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, change_machine: 0, change_machine_smashed: 0,
          pawn_sign: 0, guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0, window_barred_broken: 0,
          handgun_board: 0, laundromat_sign: 0, laundry_rules: 0, office_directory: 0, motivational_poster: 0, window_blinds: 0,
        },
      },
    },
  },
  skinDecor: {
    'video-rental': {
      health_poster: 0, pharmacy_cross: 0, beer_neon: 0, lotto_sign: 0, arcade_marquee: 0, arcade_posters: 0,
      high_score_board: 0, prize_wall: 0, change_machine: 0, change_machine_smashed: 0, pawn_sign: 0,
      guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0, window_barred_broken: 0,
      handgun_board: 0, laundromat_sign: 0, laundry_rules: 0, dryer_vent: 0, office_directory: 0, whiteboard: 0,
      whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0, window_blinds: 0, corkboard: 0,
    },
    pharmacy: {
      movie_posters: 0, new_releases: 0, beer_neon: 0, lotto_sign: 0, arcade_marquee: 0, arcade_posters: 0,
      high_score_board: 0, prize_wall: 0, change_machine: 0, change_machine_smashed: 0, pawn_sign: 0,
      guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0, window_barred_broken: 0,
      handgun_board: 0, laundromat_sign: 0, laundry_rules: 0, dryer_vent: 0, office_directory: 0, whiteboard: 0,
      whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0, window_blinds: 0, corkboard: 0,
    },
    liquor: {
      movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0, window_storefront_boarded: 1.5,
      arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, change_machine: 0,
      change_machine_smashed: 0, pawn_sign: 0, guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0,
      window_barred: 0, window_barred_broken: 0, handgun_board: 0, laundromat_sign: 0, laundry_rules: 0,
      dryer_vent: 0, office_directory: 0, whiteboard: 0, whiteboard_smeared: 0, motivational_poster: 0,
      wall_clock: 0, window_blinds: 0, corkboard: 0,
    },
    arcade: {
      pawn_sign: 0, guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0,
      window_barred_broken: 0, handgun_board: 0, laundromat_sign: 0, laundry_rules: 0, dryer_vent: 0,
      office_directory: 0, whiteboard: 0, whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0,
      window_blinds: 0, corkboard: 0, movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0,
      beer_neon: 0, lotto_sign: 0, window_storefront: 0.6, poster: 2,
    },
    'pawn-shop': {
      arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, change_machine: 0,
      change_machine_smashed: 0, laundromat_sign: 0, laundry_rules: 0, dryer_vent: 0, office_directory: 0,
      whiteboard: 0, whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0, window_blinds: 0, corkboard: 0,
      movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0, beer_neon: 0, lotto_sign: 0,
      window_storefront: 0.2, window_storefront_boarded: 0.5,
    },
    laundromat: {
      arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, pawn_sign: 0, guitar_wall: 0,
      guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0, window_barred: 0, window_barred_broken: 0, handgun_board: 0,
      office_directory: 0, whiteboard: 0, whiteboard_smeared: 0, motivational_poster: 0, wall_clock: 0,
      window_blinds: 0, corkboard: 0, movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0,
      beer_neon: 0, lotto_sign: 0, change_machine: 1.5, poster: 2, stain: 1.5,
    },
    office: {
      arcade_marquee: 0, arcade_posters: 0, high_score_board: 0, prize_wall: 0, change_machine: 0,
      change_machine_smashed: 0, pawn_sign: 0, guitar_wall: 0, guitar_wall_empty: 0, tool_wall: 0, tv_shelf: 0,
      window_barred: 0, window_barred_broken: 0, handgun_board: 0, laundromat_sign: 0, laundry_rules: 0,
      dryer_vent: 0, movie_posters: 0, new_releases: 0, health_poster: 0, pharmacy_cross: 0, beer_neon: 0,
      lotto_sign: 0, window_storefront: 0.4, light_switch: 2,
    },
  },
  weathered: { 'video-rental': 0.25, pharmacy: 0.25, liquor: 0.3, arcade: 0.25, 'pawn-shop': 0.3, laundromat: 0.3, office: 0.2 },
  weatheredFloor: { 'video-rental': 0.12, pharmacy: 0.12, liquor: 0.15, arcade: 0.12, 'pawn-shop': 0.15, laundromat: 0.15, office: 0.1 },
  doorTrim: { front: 'door_trim', partition: 'employees_only' },
  // Stock, not junk: cartons and steel stock boxes / crates, no barrels or toolboxes. The furniture's
  // lanes keep containers off the retail walls, so most land along the stock room's free walls.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.5, [ContainerType.METAL_CRATE]: 0.4,
      [ContainerType.WOODEN_CRATE]: 0.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Wall containers lean into the stock room (`containerZones`: per-zone weights, lib/containers.mjs).
  containerZones: { stock: 4, retail: 0.25 },
  floorplans: [
    // The stock room across the back, through a doorway at the partition's east end.
    {
      name: 'deep', width: 13, height: 11, exitX: 6,
      piers: [],
      partitions: [{ row: 6, from: 'west', to: 9 }],
      zones: { retail: { x: 1, y: 1, w: 11, h: 5 }, stock: { x: 1, y: 6, w: 11, h: 4 } },
    },
    // The stock room down one side, through the pier's gap.
    {
      name: 'side', width: 14, height: 10, exitX: 4,
      piers: [{ x: 9, gap: [4, 5] }],
      partitions: [],
      zones: { retail: { x: 1, y: 1, w: 8, h: 8 }, stock: { x: 10, y: 1, w: 3, h: 8 } },
    },
  ],
};

// Motel room interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) — `chance` of a
// `rooms` chunk's building interiors are a motel unit instead of what the chunk would roll, and
// `officeChance` of those the office (`CONFIG.motelOfficeInteriors`). A sheet building may also name
// it (`interiorKind: 'motel'`). The same keys as `houseInteriors`; one FLAT-single template room
// (`room`: bed, TV on dresser, nightstand) with the bathroom nook (`bath`) through a pier gap.
export const motelInteriors = {
  seedSalt: 0x307E,
  rooms: ['Town Center'],
  chance: 0.35,
  officeChance: 0.3,
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.35, trashed: 0.15 },
  walls: {
    room: { 'cinderblock-painted': 0.85, cinderblock: 0.15 },
    bath: { 'cinderblock-painted': 0.5, clinical: 0.5 },
  },
  floorSet: 'motel',
  furnitureSet: 'motel',
  // The print over the bed, knocked crooked and torn once the room's been turned over.
  lore: [
    { decor: 'art_cheap', zone: 'room', skin: 'abandoned' },
    { decor: 'art_cheap_crooked', zone: 'room', skin: 'ransacked' },
    { decor: 'art_cheap_crooked', zone: 'room', skin: 'trashed' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      window_curtain_heavy: 0.4, window_curtain: 0.04, window_dark: 0.06, art_cheap: 0.12, art_cheap_crooked: 0.02,
      light_switch: 0.06, outlet: 0.06, stain: 0.1, crack: 0.06,
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 3, crack: 3, window_dark: 2, window_curtain_heavy: 0.6, art_cheap: 0.4, art_cheap_crooked: 5 },
    trashed: { stain: 5, crack: 4, window_dark: 3, window_curtain_heavy: 0.4, art_cheap: 0.2, art_cheap_crooked: 6 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4, trashed: 0.5 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.22, trashed: 0.3 },
  doorTrim: true,
  containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0 } },
  floorplans: [
    { name: 'standard', width: 11, height: 8, exitX: 3,
      piers: [{ x: 7, gap: [3, 4] }], partitions: [],
      zones: { room: { x: 1, y: 1, w: 6, h: 6 }, bath: { x: 8, y: 1, w: 2, h: 6 } } },
    { name: 'compact', width: 10, height: 7, exitX: 3,
      piers: [{ x: 6, gap: [3, 4] }], partitions: [],
      zones: { room: { x: 1, y: 1, w: 5, h: 5 }, bath: { x: 7, y: 1, w: 2, h: 5 } } },
  ],
};

// The motel office unit (`motelInteriors.officeChance`, or `interiorKind: 'motel-office'`): the
// `lobby` (front desk, key rack, vending machine) by the door, the manager's `back` room behind a
// partition doorway. Shares the `motel` floor and furniture sets.
export const motelOfficeInteriors = {
  seedSalt: 0x307F,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.6, ransacked: 0.4 },
  walls: {
    lobby: { 'cinderblock-painted': 1 },
    back: { 'cinderblock-painted': 0.6, 'wood-panel': 0.4 },
  },
  floorSet: 'motel',
  furnitureSet: 'motel',
  // The key board behind the desk (the key mechanic's prop) always hangs in the lobby.
  lore: [{ decor: 'key_rack', zone: 'lobby' }],
  decor: {
    chance: 0.3,
    kinds: {
      window_curtain_heavy: 0.15, window_blinds: 0.15, window_dark: 0.08, art_cheap: 0.1, art_cheap_crooked: 0.02,
      key_rack_empty: 0.04, poster: 0.08, stain: 0.1, crack: 0.06,
    },
  },
  skinDecor: {
    abandoned: { key_rack_empty: 0 },
    ransacked: { stain: 3, crack: 3, window_dark: 2, window_curtain_heavy: 0.6, window_blinds: 0.6, art_cheap: 0.4, art_cheap_crooked: 5 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.22 },
  doorTrim: true,
  containerTypes: { [ContainerSite.INTERIOR_WALL]: { [ContainerType.METAL_BOX]: 1.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0 } },
  floorplans: [
    { name: 'office', width: 10, height: 8, exitX: 6,
      piers: [], partitions: [{ row: 4, from: 'east', to: 4 }],
      zones: { lobby: { x: 1, y: 1, w: 8, h: 3 }, back: { x: 1, y: 4, w: 8, h: 3 } } },
  ],
};

// Gas station kiosk interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) — `chance` of a
// `rooms` chunk's building interiors are a kiosk instead of a storefront; the gas station's kiosk
// building (`buildings-gas`, a pump canopy's companion) names it with `interiorKind: 'kiosk'`. The same keys as `houseInteriors`;
// one FLAT-single `shop` box (register counter, cooler, a gondola run, big glass to the pumps), now and
// then a tiny stock `closet` through a pier gap. Reuses the storefront's walls, vinyl and retail props.
export const kioskInteriors = {
  seedSalt: 0x6A5C,
  rooms: ['Town Center'],
  chance: 0.2,
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.5 },
  walls: {
    shop: { 'drywall-commercial': 0.7, 'cinderblock-painted': 0.3 },
    closet: { cinderblock: 0.6, concrete: 0.4 },
  },
  floorSet: 'kiosk',
  furnitureSet: 'kiosk',
  // The scratch-off sign and the tobacco price board by the register.
  lore: [{ decor: 'lotto_sign', zone: 'shop' }, { decor: 'cigarette_ad', zone: 'shop' }],
  decor: {
    chance: 0.3,
    kinds: {
      window_storefront: 0.6, window_storefront_boarded: 0.2, lotto_sign: 0.12, beer_neon: 0.1, poster: 0.06,
      cigarette_ad: 0.13, ice_cold_sign: 0.1, stain: 0.08, crack: 0.05, outlet: 0.04,
    },
    zones: {
      shop: { chance: 0.65 },
      closet: {
        chance: 0.2,
        kinds: {
          window_storefront: 0, window_storefront_boarded: 0, lotto_sign: 0, beer_neon: 0, cigarette_ad: 0, ice_cold_sign: 0,
          poster: 2, stain: 3, crack: 3,
        },
      },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { window_storefront: 0.5, window_storefront_boarded: 3, stain: 3, crack: 3 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.22 },
  doorTrim: { front: 'door_trim', partition: 'employees_only' },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.5, [ContainerType.WOODEN_BARREL]: 0,
      [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  floorplans: [
    { name: 'counter', width: 8, height: 7, exitX: 3, piers: [], partitions: [],
      zones: { shop: { x: 1, y: 1, w: 6, h: 5 } } },
    { name: 'closet', width: 11, height: 7, exitX: 3,
      piers: [{ x: 7, gap: [3, 4] }], partitions: [],
      zones: { shop: { x: 1, y: 1, w: 6, h: 5 }, closet: { x: 8, y: 1, w: 2, h: 5 } } },
  ],
};

// Gun shop / sporting goods interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) —
// `chance` of a `rooms` chunk's building interiors are a gun shop instead of a storefront (after the
// motel, kiosk and diner rolls); a future gun shop building names it with `interiorKind: 'gun-shop'`.
// The same keys as `houseInteriors`; a FLAT-suite of the `showroom` (emptied racks, display counters)
// by the door and the locked back `cage` room behind a see-through cage partition (`partitionMaterial`),
// where the high-value loot lives. The cage door is decor only — no key gating yet.
export const gunShopInteriors = {
  seedSalt: 0x6005,
  rooms: ['Town Center'],
  chance: 0.15,
  mirrorChance: 0.5,
  skins: { abandoned: 0.4, looted: 0.6 },
  walls: {
    showroom: { 'drywall-commercial': 0.6, 'wood-panel': 0.25, 'drywall-painted': 0.15 },
    cage: { cinderblock: 0.6, concrete: 0.4 },
  },
  partitionMaterial: 'cage',
  floorSet: 'gun-shop',
  furnitureSet: 'gun-shop',
  decor: {
    chance: 0.3,
    kinds: {
      window_storefront: 0.35, window_storefront_boarded: 0.3, poster: 0.06, stain: 0.08, crack: 0.05, outlet: 0.04,
      antlers: 0.03, deer_head: 0.04, gun_rack: 0.14, gun_rack_empty: 0.12, handgun_board: 0.06, guns_ammo_sign: 0.02,
    },
    zones: {
      showroom: { chance: 0.6 },
      cage: {
        chance: 0.2,
        kinds: {
          window_storefront: 0, window_storefront_boarded: 0, antlers: 0, deer_head: 0, gun_rack: 0, handgun_board: 0, guns_ammo_sign: 0,
          gun_rack_empty: 2, poster: 1, stain: 3, crack: 3,
        },
      },
    },
  },
  skinDecor: {
    abandoned: {},
    looted: { window_storefront: 0.5, window_storefront_boarded: 3, stain: 3, crack: 3, gun_rack: 0.3, gun_rack_empty: 2.5 },
  },
  // The deer head and the GUNS / AMMO sign always hang in the showroom, and a long-gun rack — still
  // holding two rifles in an abandoned shop, stripped in a looted one.
  lore: [
    { decor: 'deer_head', zone: 'showroom' },
    { decor: 'guns_ammo_sign', zone: 'showroom' },
    { decor: 'gun_rack', zone: 'showroom', skin: 'abandoned' },
    { decor: 'gun_rack_empty', zone: 'showroom', skin: 'looted' },
  ],
  weathered: { abandoned: 0.25, looted: 0.35 },
  weatheredFloor: { abandoned: 0.12, looted: 0.2 },
  doorTrim: { front: 'door_trim', partition: 'cage_door' },
  // Ammo cans and steel boxes, the odd crate; no barrels, cartons or toolboxes.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.2, [ContainerType.METAL_CRATE]: 0.6, [ContainerType.WOODEN_CRATE]: 0.3,
      [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Wall containers lean into the locked cage, ammo crates there (`containerZones` / `containerZoneTypes`).
  containerZones: { cage: 4, showroom: 0.3 },
  containerZoneTypes: { cage: { [ContainerType.AMMO_CRATE_STACK]: 0.8 } },
  floorplans: [
    // The cage across the back, its door at the partition's east end.
    {
      name: 'deep', width: 13, height: 11, exitX: 6,
      piers: [],
      partitions: [{ row: 6, from: 'west', to: 9 }],
      zones: { showroom: { x: 1, y: 1, w: 11, h: 5 }, cage: { x: 1, y: 6, w: 11, h: 4 } },
    },
    // A wider showroom, the cage door at the partition's west end.
    {
      name: 'wide', width: 14, height: 11, exitX: 8,
      piers: [],
      partitions: [{ row: 7, from: 'east', to: 4 }],
      zones: { showroom: { x: 1, y: 1, w: 12, h: 6 }, cage: { x: 1, y: 7, w: 12, h: 3 } },
    },
  ],
};

// Diner interiors (Downtown): a house kind (`rollHouseKind`, lib/houses.mjs) — `chance` of a `rooms`
// chunk's building interiors are a diner instead of a storefront (after the motel and kiosk rolls); a
// `buildings-diners` sheet building names it with `interiorKind: 'diner'`. The same keys as `houseInteriors`; a
// FLAT-suite: the `dining` room (booths, counter + stools) by the door, the `kitchen` down one side
// through a pier gap, the walk-in `freezer` nook off the kitchen through a partition doorway.
export const dinerInteriors = {
  seedSalt: 0xD1E5,
  rooms: ['Town Center'],
  chance: 0.2,
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    dining: { 'diner-panel': 0.8, 'drywall-commercial': 0.2 },
    kitchen: { 'cinderblock-painted': 0.7, clinical: 0.3 },
    freezer: { steel: 0.75, clinical: 0.25 },
  },
  floorSet: 'diner',
  furnitureSet: 'diner',
  // The letter-board menu always hangs in the dining room.
  lore: [{ decor: 'menu_board', zone: 'dining' }],
  decor: {
    chance: 0.3,
    kinds: {
      window_diner: 0.45, window_diner_broken: 0.06, window_storefront: 0.1, window_blinds: 0.12, window_blinds_broken: 0.04,
      poster: 0.06, stain: 0.08, crack: 0.05, outlet: 0.04, light_switch: 0.03,
    },
    zones: {
      dining: { chance: 0.6, kinds: { window_blinds: 0, window_blinds_broken: 0 } },
      kitchen: {
        chance: 0.25,
        kinds: { window_diner: 0, window_diner_broken: 0, window_storefront: 0, window_blinds: 2.5, window_blinds_broken: 2.5, poster: 0.5, stain: 3, crack: 2 },
      },
      freezer: {
        chance: 0.15,
        kinds: {
          window_diner: 0, window_diner_broken: 0, window_storefront: 0, window_blinds: 0, window_blinds_broken: 0, poster: 0,
          outlet: 0, light_switch: 0, stain: 3, crack: 2,
        },
      },
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { window_diner: 0.5, window_diner_broken: 5, window_storefront: 0.5, window_blinds: 0.6, window_blinds_broken: 4, stain: 3, crack: 3 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.22 },
  // The freezer's heavy door on its partition doorway; the kitchen's swinging door on the pier end by its gap.
  doorTrim: { front: 'door_trim', partition: 'freezer_door', pier: 'swing_door' },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1, [ContainerType.METAL_BOX]: 0.6, [ContainerType.METAL_CRATE]: 0.3,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Wall containers lean into the freezer and kitchen (`containerZones`).
  containerZones: { freezer: 8, kitchen: 3, dining: 0.3 },
  floorplans: [
    // Kitchen down the side through the pier gap, the walk-in freezer behind it (south), door on the partition.
    {
      name: 'side-kitchen', width: 15, height: 11, exitX: 4,
      piers: [{ x: 9, gap: [4, 5] }],
      partitions: [{ row: 6, from: 'east', to: 11 }],
      zones: { dining: { x: 1, y: 1, w: 8, h: 9 }, kitchen: { x: 10, y: 1, w: 4, h: 5 }, freezer: { x: 10, y: 6, w: 4, h: 4 } },
    },
    // The freezer at the north end of the side strip, the kitchen below it through the lower pier gap.
    {
      name: 'freezer-north', width: 15, height: 11, exitX: 4,
      piers: [{ x: 9, gap: [7, 8] }],
      partitions: [{ row: 4, from: 'east', to: 11 }],
      zones: { dining: { x: 1, y: 1, w: 8, h: 9 }, freezer: { x: 10, y: 1, w: 4, h: 3 }, kitchen: { x: 10, y: 4, w: 4, h: 6 } },
    },
  ],
};
