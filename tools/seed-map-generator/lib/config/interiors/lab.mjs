// Building interiors — the lab: entrance, vestibule, levels and rooms.

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// Lab surface-entrance building (Military base): a house kind no chunk rolls — the `buildings-lab` head-house's
// door leads in (`interiorKind: 'lab-entrance'`). The same keys as `houseInteriors`, plus `northDepth` 1 (every
// wall 2-high). A FLAT-suite: the evacuees' `lobby` by the door, the security `checkpoint` (desk, monitor bank,
// turnstile) through one pier's gap, the `vault` behind the other with the massive blast door and the way down
// (`levels`: a stair well to the blast-door vestibule). Skins abandoned / ransacked / lockdown.
export const labEntranceInteriors = {
  seedSalt: 0x1AB0,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
  // THE shared bunker wall set: the vault in riveted bunker steel, the checkpoint and lobby in bunker concrete
  // with some of the base's painted military block.
  walls: {
    lobby: { 'bunker-concrete': 0.55, 'military-block': 0.45 },
    checkpoint: { 'bunker-concrete': 0.65, 'military-block': 0.35 },
    vault: { 'bunker-steel': 0.85, 'bunker-concrete': 0.15 },
  },
  floorSet: 'lab-entrance',
  furnitureSet: 'lab-entrance',
  // The way down (MULTI-LEVEL): a stair well in the vault to the blast-door vestibule (`vestibuleInteriors`).
  levels: [{ link: 'bunker-stairs-down', kind: 'blast-vestibule', zone: 'vault', name: 'Blast-Door Vestibule' }],
  // The checkpoint's armoured window and signage cluster, the lobby's evacuation notice (torn when ransacked;
  // the lab's quarantine bulletin beside it in lockdown). The vault's blast door and freight elevator are
  // per floorplan (`lore` x pins, two cells tall via `decor.continueDown`).
  lore: [
    { decor: 'checkpoint_window', zone: 'checkpoint' },
    { decor: 'warning_signs', zone: 'checkpoint' },
    { decor: 'evacuation_notice', zone: 'lobby', skin: 'abandoned' },
    { decor: 'evacuation_notice_torn', zone: 'lobby', skin: 'ransacked' },
    { decor: 'evacuation_notice', zone: 'lobby', skin: 'lockdown' },
    { decor: 'quarantine_notice', zone: 'lobby', skin: 'lockdown' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      window_high: 0.1, window_high_boarded: 0.03, window_high_broken: 0.02, vent: 0.12, pipe: 0.08, stain: 0.14, crack: 0.08,
      warning_signs: 0.06, evacuation_notice: 0.04, evacuation_notice_torn: 0.02, high_voltage_sign: 0.03, breaker_panel: 0.03,
      breaker_panel_open: 0.01, biohazard_sign: 0.03, quarantine_notice: 0.02, quarantine_notice_torn: 0.01, propaganda_poster: 0.03,
    },
    zones: {
      vault: { chance: 0.25, kinds: { window_high: 0, window_high_boarded: 0, window_high_broken: 0, propaganda_poster: 0, evacuation_notice: 0, evacuation_notice_torn: 0, pipe: 2, vent: 1.5, biohazard_sign: 2 } },
      checkpoint: { kinds: { warning_signs: 0.5, breaker_panel: 2 } },
    },
  },
  skinDecor: {
    abandoned: { evacuation_notice_torn: 0, breaker_panel_open: 0, quarantine_notice_torn: 0 },
    ransacked: {
      stain: 4, crack: 3, window_high_boarded: 5, window_high_broken: 5, window_high: 0.5, evacuation_notice: 0.3, evacuation_notice_torn: 6,
      breaker_panel_open: 6, breaker_panel: 0.3, quarantine_notice_torn: 4,
    },
    lockdown: {
      window_high: 0.3, window_high_boarded: 2, vent: 1.5, warning_signs: 2, quarantine_notice: 5, biohazard_sign: 3, evacuation_notice_torn: 0,
      breaker_panel_open: 0, quarantine_notice_torn: 0, stain: 0.5,
    },
  },
  weathered: { abandoned: 0.3, ransacked: 0.45, lockdown: 0.15 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.3, lockdown: 0.1 },
  // The front doorway's keycard jamb: the olive steel jamb with its card reader, red LED lit (decor only).
  doorTrim: { front: 'records_door' },
  // Evacuees' leftovers and security stores: cartons, steel boxes, supply crates; no barrels.
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 1, [ContainerType.SUPPLY_CRATE_STACK]: 0.6,
      [ContainerType.AMMO_CRATE_STACK]: 0.2, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door on the lobby; the checkpoint
  // through the west pier's gap, the blast-door vault through the east one.
  floorplans: [
    { name: 'lab-entrance', width: 17, height: 11, exitX: 3,
      piers: [{ x: 6, gap: [6, 7] }, { x: 11, gap: [6, 7] }],
      partitions: [],
      zones: { lobby: { x: 1, y: 2, w: 5, h: 8 }, checkpoint: { x: 7, y: 2, w: 4, h: 8 }, vault: { x: 12, y: 2, w: 4, h: 8 } },
      // The blast door on the vault's north run beside the pier, the freight elevator in the corner.
      lore: [
        { decor: 'blast_door_west', x: 12, skin: 'abandoned' }, { decor: 'blast_door', x: 13, skin: 'abandoned' }, { decor: 'blast_door_east', x: 14, skin: 'abandoned' },
        { decor: 'blast_door_dented_west', x: 12, skin: 'ransacked' }, { decor: 'blast_door_dented', x: 13, skin: 'ransacked' }, { decor: 'blast_door_dented_east', x: 14, skin: 'ransacked' },
        { decor: 'blast_door_west', x: 12, skin: 'lockdown' }, { decor: 'blast_door_lockdown', x: 13, skin: 'lockdown' }, { decor: 'blast_door_east', x: 14, skin: 'lockdown' },
        { decor: 'freight_elevator', x: 15 },
      ] },
    { name: 'lab-entrance-wide', width: 20, height: 12, exitX: 3,
      piers: [{ x: 6, gap: [7, 8] }, { x: 13, gap: [7, 8] }],
      partitions: [],
      zones: { lobby: { x: 1, y: 2, w: 5, h: 9 }, checkpoint: { x: 7, y: 2, w: 6, h: 9 }, vault: { x: 14, y: 2, w: 5, h: 9 } },
      // The blast door centred on the vault's north run, warning signs west of it, the freight elevator east.
      lore: [
        { decor: 'warning_signs', x: 14 },
        { decor: 'blast_door_west', x: 15, skin: 'abandoned' }, { decor: 'blast_door', x: 16, skin: 'abandoned' }, { decor: 'blast_door_east', x: 17, skin: 'abandoned' },
        { decor: 'blast_door_dented_west', x: 15, skin: 'ransacked' }, { decor: 'blast_door_dented', x: 16, skin: 'ransacked' }, { decor: 'blast_door_dented_east', x: 17, skin: 'ransacked' },
        { decor: 'blast_door_west', x: 15, skin: 'lockdown' }, { decor: 'blast_door_lockdown', x: 16, skin: 'lockdown' }, { decor: 'blast_door_east', x: 17, skin: 'lockdown' },
        { decor: 'freight_elevator', x: 18 },
      ] },
  ],
};

// Blast-door entry vestibule (Military bunker, Level 0): a house kind no chunk rolls — the lab entrance's vault
// stair well leads down into one (`labEntranceInteriors.levels`). `northDepth` 1. A FLAT-single airlock, one
// `airlock` zone, long east-west: the stairs back up in the north run's west end (`stairs_up` exit slot)
// framed by the jammed-open blast door (`doorTrim.front`), the SEALED blast door at the far east end (plan
// `lore` x pins). Skins abandoned / ransacked / lockdown.
// LEVEL 1: the far blast door is jammed open too — each plan's `level1X` (its middle column) is the `bunker-bulkhead`
// slot on into the Level 1 bunker wing (`networks['bunker-l1']`), framed by the same jammed `doorTrim.front`.
export const vestibuleInteriors = {
  seedSalt: 0xB1A5,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.3, lockdown: 0.2 },
  walls: { airlock: { 'bunker-steel': 0.75, 'bunker-concrete': 0.25 } },
  floorSet: 'blast-vestibule',
  furnitureSet: 'blast-vestibule',
  exitType: 'stairs_up',
  levels: [{ link: 'bunker-bulkhead', network: 'bunker-l1', zone: 'airlock', x: 'level1X', name: 'Level 1 — Bunker Wing' }],
  // The airlock's wall kit is per floorplan (`lore` x pins): the cycle panels' status lamps beside each door
  // (near: amber fault / dead / red; far: green / red / red), the intercom (smashed when ransacked) and the
  // DECONTAMINATION PROCEDURE sheet (torn when ransacked; the short plan has room for one of the two).
  lore: [],
  decor: {
    chance: 0.3,
    kinds: {
      pipe: 0.1, vent: 0.12, stain: 0.12, crack: 0.06, warning_signs: 0.06, biohazard_sign: 0.04, high_voltage_sign: 0.02, breaker_panel: 0.02,
      decon_procedure: 0.04, decon_procedure_torn: 0.02, airlock_light_amber: 0.02, airlock_light_dead: 0.02, intercom_panel: 0.02, intercom_panel_smashed: 0.01,
    },
  },
  skinDecor: {
    abandoned: { decon_procedure_torn: 0, airlock_light_dead: 0, intercom_panel_smashed: 0 },
    ransacked: { stain: 4, crack: 3, decon_procedure: 0.3, decon_procedure_torn: 5, airlock_light_amber: 0.3, airlock_light_dead: 5, intercom_panel: 0.2, intercom_panel_smashed: 6 },
    lockdown: { warning_signs: 2, biohazard_sign: 3, stain: 0.5, decon_procedure: 3, decon_procedure_torn: 0, airlock_light_dead: 0, intercom_panel_smashed: 0 },
  },
  weathered: { abandoned: 0.3, ransacked: 0.45, lockdown: 0.15 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.3, lockdown: 0.1 },
  // The near blast door jammed open round the stairs up: its leaf wedged half out, a rubble wedge and pry bar under
  // it, the amber fault lamp lit on the far jamb (decor only).
  doorTrim: { front: 'blast_door_jammed' },
  // high for its size: the decon fixtures take most of the airlock's wall runs
  containers: { [ContainerSite.INTERIOR_WALL]: 0.85 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1, [ContainerType.SUPPLY_CRATE_STACK]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.3,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Rows 0-1 are the tall north wall, the airlock rows 2-5. The stairs up at x 3, the way on to Level 1 at `level1X`,
  // the cycle panels beside each door, the intercom / decon sheet in the free columns.
  floorplans: [
    { name: 'vestibule', width: 11, height: 7, exitX: 3, level1X: 8, piers: [], partitions: [],
      zones: { airlock: { x: 1, y: 2, w: 9, h: 4 } },
      lore: [
        { decor: 'decon_procedure', x: 1, skin: 'abandoned' }, { decor: 'intercom_panel_smashed', x: 1, skin: 'ransacked' }, { decor: 'intercom_panel', x: 1, skin: 'lockdown' },
        { decor: 'airlock_light_amber', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'lockdown' },
        { decor: 'airlock_light_green', x: 6, skin: 'abandoned' }, { decor: 'airlock_light_red', x: 6, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 6, skin: 'lockdown' },
      ] },
    { name: 'vestibule-long', width: 12, height: 7, exitX: 3, level1X: 9, piers: [], partitions: [],
      zones: { airlock: { x: 1, y: 2, w: 10, h: 4 } },
      lore: [
        { decor: 'intercom_panel', x: 1, skin: 'abandoned' }, { decor: 'intercom_panel_smashed', x: 1, skin: 'ransacked' }, { decor: 'intercom_panel', x: 1, skin: 'lockdown' },
        { decor: 'airlock_light_amber', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'lockdown' },
        { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure', x: 6, skin: 'lockdown' },
        { decor: 'airlock_light_green', x: 7, skin: 'abandoned' }, { decor: 'airlock_light_red', x: 7, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 7, skin: 'lockdown' },
      ] },
  ],
};

// Level 3 — Experiment labs (Military bunker / underground lab): the rooms off the `networks['lab-l3']` corridors,
// behind metal doors, each a house kind of this shared block (`kindFloorplans`). `northDepth` 1. The specimen-tank hall
// (THE set piece) and the growing-tube nursery are entered through a narrow `decon` corridor (the chem-suit gate —
// decor only, no gating); the vivisection theater with its scrub `prep` room, cold storage with its walk-in `freezer`,
// the animal pens (`kennel` cage rows, a barred `pen` behind a `cage` pier). Skins abandoned / ransacked / breached
// (containment failed: tanks shattered, blood, early biomass).
export const labL3Interiors = {
  seedSalt: 0x3E1A0,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.45, ransacked: 0.3, breached: 0.25 },
  // Tentacle infection (lib/infection.mjs), as `networks['lab-l3']`.
  infection: { default: { 1: 0.35, 2: 0.5, 3: 0.15 }, breached: { 2: 0.45, 3: 0.55 } },
  walls: {
    decon: { 'bunker-steel': 0.6, clinical: 0.4 },
    tanks: { clinical: 0.65, 'bunker-concrete': 0.35 },
    theater: { clinical: 1 },
    prep: { clinical: 0.7, 'bunker-concrete': 0.3 },
    cold: { clinical: 0.6, steel: 0.4 },
    freezer: { steel: 1 },
    kennel: { clinical: 0.6, 'bunker-concrete': 0.4 },
    pen: { 'bunker-concrete': 0.6, clinical: 0.4 },
    nursery: { clinical: 0.75, 'bunker-concrete': 0.25 },
  },
  floorSet: 'lab-l3-rooms',
  furnitureSet: 'lab-l3-rooms',
  exitType: 'metal_door',
  // Zone pins only where no plan pins (each plan pins its first zone's north run — viewing windows, labels, panels,
  // cage banks, body drawers — per skin: intact / cracked / breached).
  lore: [
    { decor: 'scrub_sink', zone: 'prep' },
    { decor: 'frost_creep', zone: 'freezer' },
    { decor: 'scratch_marks', zone: 'pen' },
  ],
  // Clinical gone wrong: fallen tiles, early biomass creeping out of the grout (heavy once breached), specimen labels,
  // containment panels (alarm lit when breached), emergency beacons; the kennel's cage banks, the nursery's feed lines.
  decor: {
    chance: 0.35,
    kinds: {
      pipe: 0.06, vent: 0.1, stain: 0.12, crack: 0.06, cracked_tile: 0.12, biomass_creep: 0.05, biomass_creep_heavy: 0.03,
      biohazard_sign: 0.05, quarantine_notice: 0.03, quarantine_notice_torn: 0.02, anatomy_poster: 0.02, warning_signs: 0.04,
      breaker_panel: 0.02, frost_creep: 0.01, specimen_label: 0.04, containment_panel: 0.03, containment_panel_alarm: 0.02,
      emergency_light: 0.03, kennel_cages_open: 0.002, pipe_run: 0.004,
    },
    zones: {
      freezer: { kinds: { frost_creep: 20, anatomy_poster: 0, biomass_creep: 0.3 } },
      cold: { kinds: { frost_creep: 4 } },
      kennel: { kinds: { kennel_cages_open: 40, anatomy_poster: 0 } },
      pen: { kinds: { kennel_cages_open: 20, stain: 2, cracked_tile: 1.5 } },
      nursery: { kinds: { pipe_run: 200, biomass_creep: 2, anatomy_poster: 0 } },
      decon: { kinds: { biohazard_sign: 3, cracked_tile: 0.5 } },
      theater: { kinds: { anatomy_poster: 3 } },
    },
    // The nursery's nutrient feed line along the wall (the pump house's pipe run family).
    runs: [{ kinds: ['pipe_run'], extend: 0.8, west: 'pipe_run_west', east: 'pipe_run_east', single: 'pipe_run_single',
      inner: { chance: 0.25, kinds: { pipe_run_valve: 1, pipe_run_leaking: 1 } } }],
  },
  skinDecor: {
    abandoned: { quarantine_notice_torn: 0, biomass_creep: 0.4, biomass_creep_heavy: 0, containment_panel_alarm: 0, kennel_cages_open: 0.3, pipe_run_leaking: 0.3 },
    ransacked: {
      stain: 4, crack: 3, cracked_tile: 2.5, quarantine_notice: 0.3, quarantine_notice_torn: 5, biomass_creep: 0.8, biomass_creep_heavy: 0.3,
      containment_panel_alarm: 0.5, specimen_label: 0.5,
    },
    breached: {
      stain: 5, crack: 4, cracked_tile: 3, biohazard_sign: 3, quarantine_notice: 2, quarantine_notice_torn: 3, biomass_creep: 5,
      biomass_creep_heavy: 6, containment_panel: 0.3, containment_panel_alarm: 5, emergency_light: 3, pipe_run_leaking: 3,
    },
  },
  weathered: { abandoned: 0.35, ransacked: 0.5, breached: 0.6 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3, breached: 0.35 },
  // The decon corridor's pressure door on its pier end (the chem-suit gate, decor only), the prep room's OR doors.
  doorTrim: { front: 'door_trim', zones: { decon: { pier: 'decon_door' }, prep: { pier: 'or_doors' } } },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.3,
      [ContainerType.AMMO_CRATE_STACK]: 0.1, [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0,
      [ContainerType.METAL_BARREL]: 0.2, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2; the door (`metal_door` back to the corridor) on
  // the first zone's north run.
  floorplans: [],
  kindFloorplans: {
    'specimen-hall': [
      { name: 'specimen-hall', width: 20, height: 12, exitX: 2, piers: [{ x: 4, gap: [8, 9] }], partitions: [],
        zones: { decon: { x: 1, y: 2, w: 3, h: 9 }, tanks: { x: 5, y: 2, w: 14, h: 9 } },
        lore: [
          { decor: 'airlock_light_green', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'breached' },
          { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure_torn', x: 6, skin: 'breached' },
          ...[8, 9, 10].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_breached', x, skin: 'breached' }]),
          { decor: 'specimen_label', x: 11 },
          { decor: 'containment_panel', x: 13, skin: 'abandoned' }, { decor: 'containment_panel', x: 13, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 13, skin: 'breached' },
          ...[14, 15, 16].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_cracked', x, skin: 'breached' }]),
          { decor: 'specimen_label', x: 17 },
          { decor: 'quarantine_notice', x: 18, skin: 'abandoned' }, { decor: 'quarantine_notice_torn', x: 18, skin: 'ransacked' }, { decor: 'quarantine_notice', x: 18, skin: 'breached' },
        ] },
      { name: 'specimen-hall-long', width: 24, height: 11, exitX: 2, piers: [{ x: 4, gap: [7, 8] }], partitions: [],
        zones: { decon: { x: 1, y: 2, w: 3, h: 8 }, tanks: { x: 5, y: 2, w: 18, h: 8 } },
        lore: [
          { decor: 'airlock_light_green', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'breached' },
          { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure_torn', x: 6, skin: 'breached' },
          ...[8, 9, 10].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_breached', x, skin: 'breached' }]),
          { decor: 'specimen_label', x: 11 },
          { decor: 'containment_panel', x: 13, skin: 'abandoned' }, { decor: 'containment_panel', x: 13, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 13, skin: 'breached' },
          ...[14, 15, 16].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_cracked', x, skin: 'breached' }]),
          { decor: 'specimen_label', x: 17 },
          ...[19, 20, 21].flatMap((x) => [{ decor: 'containment_window', x, skin: 'abandoned' }, { decor: 'containment_window_cracked', x, skin: 'ransacked' }, { decor: 'containment_window_breached', x, skin: 'breached' }]),
          { decor: 'quarantine_notice', x: 22, skin: 'abandoned' }, { decor: 'quarantine_notice_torn', x: 22, skin: 'ransacked' }, { decor: 'quarantine_notice', x: 22, skin: 'breached' },
        ] },
    ],
    vivisection: [
      { name: 'vivisection', width: 16, height: 11, exitX: 3, piers: [{ x: 11, gap: [6, 7] }], partitions: [],
        zones: { theater: { x: 1, y: 2, w: 10, h: 8 }, prep: { x: 12, y: 2, w: 3, h: 8 } },
        lore: [
          { decor: 'anatomy_poster', x: 1 },
          ...[6, 7, 8].flatMap((x) => [{ decor: 'observation_window', x, skin: 'abandoned' }, { decor: 'observation_window_broken', x, skin: 'ransacked' }, { decor: 'observation_window_broken', x, skin: 'breached' }]),
          { decor: 'x_ray_viewer', x: 10, skin: 'abandoned' }, { decor: 'x_ray_viewer_dark', x: 10, skin: 'ransacked' }, { decor: 'x_ray_viewer_dark', x: 10, skin: 'breached' },
        ] },
      { name: 'vivisection-wide', width: 18, height: 12, exitX: 3, piers: [{ x: 12, gap: [7, 8] }], partitions: [],
        zones: { theater: { x: 1, y: 2, w: 11, h: 9 }, prep: { x: 13, y: 2, w: 4, h: 9 } },
        lore: [
          { decor: 'anatomy_poster', x: 1 },
          ...[6, 7, 8, 9].flatMap((x) => [{ decor: 'observation_window', x, skin: 'abandoned' }, { decor: 'observation_window_broken', x, skin: 'ransacked' }, { decor: 'observation_window_broken', x, skin: 'breached' }]),
          { decor: 'x_ray_viewer', x: 11, skin: 'abandoned' }, { decor: 'x_ray_viewer_dark', x: 11, skin: 'ransacked' }, { decor: 'x_ray_viewer_dark', x: 11, skin: 'breached' },
        ] },
    ],
    'lab-cold-storage': [
      { name: 'cold-storage', width: 14, height: 10, exitX: 3, piers: [{ x: 9, gap: [5, 6] }], partitions: [],
        zones: { cold: { x: 1, y: 2, w: 8, h: 7 }, freezer: { x: 10, y: 2, w: 3, h: 7 } },
        lore: [
          ...[5, 6].flatMap((x) => [{ decor: 'body_drawers', x, skin: 'abandoned' }, { decor: 'body_drawers_open', x, skin: 'ransacked' }, { decor: 'body_drawers_bloodied', x, skin: 'breached' }]),
          { decor: 'specimen_label', x: 8 },
        ] },
      { name: 'cold-storage-long', width: 17, height: 10, exitX: 3, piers: [{ x: 12, gap: [5, 6] }], partitions: [],
        zones: { cold: { x: 1, y: 2, w: 11, h: 7 }, freezer: { x: 13, y: 2, w: 3, h: 7 } },
        lore: [
          ...[5, 6, 7].flatMap((x) => [{ decor: 'body_drawers', x, skin: 'abandoned' }, { decor: 'body_drawers_open', x, skin: 'ransacked' }, { decor: 'body_drawers_bloodied', x, skin: 'breached' }]),
          { decor: 'specimen_label', x: 9 },
          { decor: 'containment_panel', x: 11, skin: 'abandoned' }, { decor: 'containment_panel', x: 11, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 11, skin: 'breached' },
        ] },
    ],
    'animal-pens': [
      { name: 'animal-pens', width: 17, height: 11, exitX: 3, piers: [{ x: 11, gap: [6, 7], material: 'cage' }], partitions: [],
        zones: { kennel: { x: 1, y: 2, w: 10, h: 8 }, pen: { x: 12, y: 2, w: 4, h: 8 } },
        lore: [
          ...[5, 7, 8].flatMap((x) => [{ decor: 'kennel_cages_open', x, skin: 'abandoned' }, { decor: 'kennel_cages_open', x, skin: 'ransacked' }, { decor: 'kennel_cages_open', x, skin: 'breached' }]),
          { decor: 'kennel_cages', x: 6, skin: 'abandoned' }, { decor: 'kennel_cages_open', x: 6, skin: 'ransacked' }, { decor: 'kennel_cages_open', x: 6, skin: 'breached' },
          { decor: 'specimen_label', x: 10 },
        ] },
      { name: 'animal-pens-wide', width: 19, height: 11, exitX: 3, piers: [{ x: 13, gap: [6, 7], material: 'cage' }], partitions: [],
        zones: { kennel: { x: 1, y: 2, w: 12, h: 8 }, pen: { x: 14, y: 2, w: 4, h: 8 } },
        lore: [
          ...[5, 6, 8, 9].flatMap((x) => [{ decor: 'kennel_cages_open', x, skin: 'abandoned' }, { decor: 'kennel_cages_open', x, skin: 'ransacked' }, { decor: 'kennel_cages_open', x, skin: 'breached' }]),
          { decor: 'kennel_cages', x: 7, skin: 'abandoned' }, { decor: 'kennel_cages_open', x: 7, skin: 'ransacked' }, { decor: 'kennel_cages_open', x: 7, skin: 'breached' },
          { decor: 'specimen_label', x: 11 },
        ] },
    ],
    'growing-nursery': [
      { name: 'nursery', width: 16, height: 11, exitX: 2, piers: [{ x: 4, gap: [6, 7] }], partitions: [],
        zones: { decon: { x: 1, y: 2, w: 3, h: 8 }, nursery: { x: 5, y: 2, w: 10, h: 8 } },
        lore: [
          { decor: 'airlock_light_green', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'breached' },
          { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure_torn', x: 6, skin: 'breached' },
          { decor: 'containment_panel', x: 8, skin: 'abandoned' }, { decor: 'containment_panel', x: 8, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 8, skin: 'breached' },
          { decor: 'specimen_label', x: 10 },
        ] },
      { name: 'nursery-wide', width: 19, height: 12, exitX: 2, piers: [{ x: 4, gap: [7, 8] }], partitions: [],
        zones: { decon: { x: 1, y: 2, w: 3, h: 9 }, nursery: { x: 5, y: 2, w: 13, h: 9 } },
        lore: [
          { decor: 'airlock_light_green', x: 5, skin: 'abandoned' }, { decor: 'airlock_light_dead', x: 5, skin: 'ransacked' }, { decor: 'airlock_light_red', x: 5, skin: 'breached' },
          { decor: 'decon_procedure', x: 6, skin: 'abandoned' }, { decor: 'decon_procedure_torn', x: 6, skin: 'ransacked' }, { decor: 'decon_procedure_torn', x: 6, skin: 'breached' },
          { decor: 'containment_panel', x: 8, skin: 'abandoned' }, { decor: 'containment_panel', x: 8, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 8, skin: 'breached' },
          { decor: 'specimen_label', x: 10 },
          { decor: 'containment_panel', x: 16, skin: 'abandoned' }, { decor: 'containment_panel', x: 16, skin: 'ransacked' }, { decor: 'containment_panel_alarm', x: 16, skin: 'breached' },
        ] },
    ],
  },
};

// Level 2 — Research offices (Military bunker / underground lab): the rooms off the `networks['lab-l2']` corridors,
// each a house kind no chunk rolls — a nested map behind a `metal_door` in a corridor's north wall (the network's
// `rooms`). Skins abandoned / ransacked / lockdown, as the lab entrance. `lab-records` the records room (the
// research-paper jackpot: filing banks, the file vault behind a pier), `lab-servers` the computer room (raised
// floor, server racks, CRT terminals; the control booth behind a pier), `lab-meeting` the meeting room (the
// zombie-design posters — THE "something is off" beat), `lab-office` the offices (carpet squares, desks, filing,
// the coffee nook). Bunker rooms are 2-high (`northDepth` 1); the offices are 1-high.
export const labRecordsInteriors = {
  seedSalt: 0x12EC0,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
  // Tentacle infection (lib/infection.mjs), as `networks['lab-l2']`.
  infection: { 0: 0.35, 1: 0.5, 2: 0.15 },
  walls: { records: { 'bunker-concrete': 0.7, 'military-block': 0.3 }, vault: { 'bunker-steel': 1 } },
  floorSet: 'lab-records',
  furnitureSet: 'lab-records',
  // The research board (two cells tall, `decor.continueDown`) and a corkboard in the records room, signage in the
  // file vault; the locked RECORDS door trims the way out.
  lore: [
    { decor: 'classified_board', zone: 'records', skin: 'abandoned' },
    { decor: 'classified_board', zone: 'records', skin: 'lockdown' },
    { decor: 'classified_board_torn', zone: 'records', skin: 'ransacked' },
    { decor: 'corkboard', zone: 'records', skin: 'abandoned' },
    { decor: 'corkboard', zone: 'records', skin: 'lockdown' },
    { decor: 'corkboard_torn', zone: 'records', skin: 'ransacked' },
    { decor: 'quarantine_notice', zone: 'records', skin: 'lockdown' },
    { decor: 'warning_signs', zone: 'vault' },
  ],
  decor: {
    chance: 0.25,
    kinds: {
      vent: 0.1, pipe: 0.08, stain: 0.12, crack: 0.06, warning_signs: 0.04, research_chart: 0.05, corkboard: 0.03, corkboard_torn: 0.005,
      evacuation_notice: 0.03, evacuation_notice_torn: 0.005, quarantine_notice: 0.02,
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 4, crack: 3, corkboard: 0.2, corkboard_torn: 8, evacuation_notice: 0.2, evacuation_notice_torn: 8, research_chart: 0.3 },
    lockdown: { quarantine_notice: 4, evacuation_notice: 2 },
  },
  weathered: { abandoned: 0.3, ransacked: 0.45, lockdown: 0.15 },
  weatheredFloor: { abandoned: 0.15, ransacked: 0.3, lockdown: 0.1 },
  doorTrim: { front: 'records_door' },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 1, [ContainerType.METAL_TALL_CABINET]: 0.6,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  containerZones: { vault: 6, records: 1 },
  // Rows 0-1 are the tall north wall, so every zone starts on row 2. The door at the records room's west end;
  // the file vault east through the pier's gap.
  floorplans: [
    { name: 'records', width: 12, height: 9, exitX: 3, piers: [], partitions: [],
      zones: { records: { x: 1, y: 2, w: 10, h: 6 } } },
    { name: 'records-vault', width: 15, height: 10, exitX: 3,
      piers: [{ x: 10, gap: [6, 7] }], partitions: [],
      zones: { records: { x: 1, y: 2, w: 9, h: 7 }, vault: { x: 11, y: 2, w: 3, h: 7 } } },
  ],
};

export const labServersInteriors = {
  seedSalt: 0x12EC1,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
  infection: { 0: 0.35, 1: 0.5, 2: 0.15 },
  walls: { servers: { 'bunker-concrete': 0.6, 'bunker-steel': 0.4 }, control: { 'bunker-concrete': 0.6, 'drywall-commercial': 0.4 } },
  floorSet: 'lab-servers',
  furnitureSet: 'lab-servers',
  // The COMPUTER ROOM / HALON sign and the fire-suppression panel in the machine room; the booth's research chart.
  lore: [
    { decor: 'computer_room_sign', zone: 'servers' },
    { decor: 'halon_panel', zone: 'servers' },
    { decor: 'research_chart', zone: 'control' },
  ],
  // Cable trays run along the wall over the racks (`runs`), the air handlers' louvred returns.
  decor: {
    chance: 0.4,
    kinds: {
      cable_tray: 0.5, cable_tray_sagging: 0.01, louvre_vent: 0.1, ventilation_duct: 0.05, vent: 0.06, pipe: 0.03, stain: 0.06,
      crack: 0.03, high_voltage_sign: 0.04, breaker_panel: 0.05, breaker_panel_open: 0.005, wall_clock: 0.02,
    },
    runs: [{ kinds: ['cable_tray'], extend: 0.85, west: 'cable_tray_west', east: 'cable_tray_east', single: 'cable_tray_single' }],
    zones: { control: { kinds: { cable_tray: 0.3, louvre_vent: 0.3, wall_clock: 4 } } },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 4, crack: 3, cable_tray: 0.6, cable_tray_sagging: 20, breaker_panel_open: 10, breaker_panel: 0.4 },
    lockdown: {},
  },
  weathered: { abandoned: 0.25, ransacked: 0.4, lockdown: 0.15 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25, lockdown: 0.1 },
  doorTrim: true,
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 0.5, [ContainerType.CARDBOARD_BOX_PILE]: 0.6,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0,
    },
  },
  // Rows 0-1 are the tall north wall. The door at the machine room's west end; the operators' control booth east
  // through the pier's gap.
  floorplans: [
    { name: 'servers', width: 13, height: 10, exitX: 3, piers: [], partitions: [],
      zones: { servers: { x: 1, y: 2, w: 11, h: 7 } } },
    { name: 'servers-control', width: 16, height: 10, exitX: 3,
      piers: [{ x: 11, gap: [6, 7] }], partitions: [],
      zones: { servers: { x: 1, y: 2, w: 10, h: 7 }, control: { x: 12, y: 2, w: 3, h: 7 } } },
  ],
};

export const labMeetingInteriors = {
  seedSalt: 0x12EC2,
  rooms: [],
  northDepth: 1,
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
  infection: { 0: 0.35, 1: 0.5, 2: 0.15 },
  walls: { meeting: { 'drywall-commercial': 0.6, 'bunker-concrete': 0.4 } },
  floorSet: 'lab-meeting',
  furnitureSet: 'lab-meeting',
  // THE zombie-design sheet (3 wide, 2 tall) and the brain-and-tentacles specimen sheet are pinned per floorplan
  // on the north run in every roll (torn when ransacked), the rot-stage chart and the formula board beside them.
  lore: [],
  decor: {
    chance: 0.3,
    kinds: {
      vent: 0.1, stain: 0.1, crack: 0.04, wall_clock: 0.08, outlet: 0.03, light_switch: 0.03, whiteboard_formulas: 0.08,
      whiteboard_smeared: 0.005, research_chart: 0.08, quarantine_notice: 0.02,
    },
  },
  skinDecor: {
    abandoned: {},
    ransacked: { stain: 4, crack: 3, whiteboard_formulas: 0.2, whiteboard_smeared: 16, research_chart: 0.3 },
    lockdown: { quarantine_notice: 4 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4, lockdown: 0.15 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25, lockdown: 0.1 },
  doorTrim: true,
  containers: { [ContainerSite.INTERIOR_WALL]: 0.6 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.8,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // Rows 0-1 are the tall north wall (the posters run two cells tall); the door at the west end.
  floorplans: [
    { name: 'meeting', width: 11, height: 9, exitX: 2, piers: [], partitions: [],
      zones: { meeting: { x: 1, y: 2, w: 9, h: 6 } },
      lore: [
        ...['abandoned', 'lockdown'].flatMap((skin) => [
          { decor: 'rot_stages', x: 4, skin }, { decor: 'zombie_design_west', x: 5, skin }, { decor: 'zombie_design', x: 6, skin },
          { decor: 'zombie_design_east', x: 7, skin }, { decor: 'brain_diagram', x: 9, skin },
        ]),
        { decor: 'rot_stages_torn', x: 4, skin: 'ransacked' }, { decor: 'zombie_design_torn_west', x: 5, skin: 'ransacked' },
        { decor: 'zombie_design_torn', x: 6, skin: 'ransacked' }, { decor: 'zombie_design_torn_east', x: 7, skin: 'ransacked' },
        { decor: 'brain_diagram_torn', x: 9, skin: 'ransacked' },
      ] },
    { name: 'meeting-wide', width: 13, height: 9, exitX: 2, piers: [], partitions: [],
      zones: { meeting: { x: 1, y: 2, w: 11, h: 6 } },
      lore: [
        ...['abandoned', 'lockdown'].flatMap((skin) => [
          { decor: 'whiteboard_formulas', x: 4, skin }, { decor: 'rot_stages', x: 5, skin }, { decor: 'zombie_design_west', x: 6, skin },
          { decor: 'zombie_design', x: 7, skin }, { decor: 'zombie_design_east', x: 8, skin }, { decor: 'brain_diagram', x: 10, skin },
          { decor: 'research_chart', x: 11, skin },
        ]),
        { decor: 'whiteboard_smeared', x: 4, skin: 'ransacked' }, { decor: 'rot_stages_torn', x: 5, skin: 'ransacked' },
        { decor: 'zombie_design_torn_west', x: 6, skin: 'ransacked' }, { decor: 'zombie_design_torn', x: 7, skin: 'ransacked' },
        { decor: 'zombie_design_torn_east', x: 8, skin: 'ransacked' }, { decor: 'brain_diagram_torn', x: 10, skin: 'ransacked' },
      ] },
  ],
};

export const labOfficeInteriors = {
  seedSalt: 0x12EC3,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
  infection: { 0: 0.35, 1: 0.5, 2: 0.15 },
  walls: {
    pool: { 'drywall-commercial': 0.7, 'bunker-concrete': 0.3 },
    office: { 'drywall-commercial': 0.8, 'wood-panel': 0.2 },
    break: { 'drywall-commercial': 0.7, 'cinderblock-painted': 0.3 },
  },
  floorSet: 'lab-office',
  furnitureSet: 'lab-office',
  // The open-plan pool's formula board (wiped when ransacked), motivational poster and wing directory; the private
  // office's clock; the coffee nook's safety notice.
  lore: [
    { decor: 'whiteboard_formulas', zone: 'pool', skin: 'abandoned' },
    { decor: 'whiteboard_formulas', zone: 'pool', skin: 'lockdown' },
    { decor: 'whiteboard_smeared', zone: 'pool', skin: 'ransacked' },
    { decor: 'motivational_poster', zone: 'pool' },
    { decor: 'office_directory', zone: 'pool' },
    { decor: 'wall_clock', zone: 'office' },
    { decor: 'quarantine_notice', zone: 'break', skin: 'abandoned' },
    { decor: 'quarantine_notice', zone: 'break', skin: 'lockdown' },
    { decor: 'quarantine_notice_torn', zone: 'break', skin: 'ransacked' },
  ],
  decor: {
    chance: 0.3,
    kinds: {
      vent: 0.08, stain: 0.1, crack: 0.04, calendar: 0.05, wall_clock: 0.04, outlet: 0.04, light_switch: 0.04, research_chart: 0.07,
      whiteboard: 0.05, whiteboard_smeared: 0.005, corkboard: 0.05, corkboard_torn: 0.005, motivational_poster: 0.03,
      evacuation_notice: 0.03, evacuation_notice_torn: 0.005, rot_stages: 0.015, rot_stages_torn: 0.002,
    },
    zones: { break: { kinds: { research_chart: 0.2, whiteboard: 0.3, calendar: 2, corkboard: 2 } } },
  },
  skinDecor: {
    abandoned: {},
    ransacked: {
      stain: 4, crack: 3, whiteboard: 0.2, whiteboard_smeared: 12, corkboard: 0.2, corkboard_torn: 10, evacuation_notice: 0.2,
      evacuation_notice_torn: 8, rot_stages: 0.2, rot_stages_torn: 10, research_chart: 0.4,
    },
    lockdown: { evacuation_notice: 3 },
  },
  weathered: { abandoned: 0.25, ransacked: 0.4, lockdown: 0.15 },
  weatheredFloor: { abandoned: 0.12, ransacked: 0.25, lockdown: 0.1 },
  doorTrim: true,
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 0.6, [ContainerType.METAL_TALL_CABINET]: 0.4,
      [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0,
    },
  },
  // 1-high walls: zones start on row 1. The door on the open-plan `pool`; a private `office` through one pier's
  // gap, the coffee nook (`break`) through the other on the wide plan.
  floorplans: [
    { name: 'offices', width: 15, height: 9, exitX: 3,
      piers: [{ x: 10, gap: [4, 5] }], partitions: [],
      zones: { pool: { x: 1, y: 1, w: 9, h: 7 }, office: { x: 11, y: 1, w: 3, h: 7 } } },
    { name: 'offices-wide', width: 18, height: 10, exitX: 9,
      piers: [{ x: 6, gap: [5, 6] }, { x: 12, gap: [5, 6] }], partitions: [],
      zones: { office: { x: 1, y: 1, w: 5, h: 8 }, pool: { x: 7, y: 1, w: 5, h: 8 }, break: { x: 13, y: 1, w: 4, h: 8 } } },
  ],
};
