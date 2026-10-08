// `CONFIG.networks`, `CONFIG.plateaus`, `CONFIG.sunkenWater` — roads/rivers networks and raised/sunken terrain.

import { Material } from '../tiles.mjs';
import { AreaType, ContainerSite, ContainerType } from '../vocabulary.mjs';

// COMPLEX-network interiors (lib/networks.mjs `generateNetworkRoom`): tunnels, junctions, chambers and
// alcoves carved out of rock and walled with the shared interior pieces (mass caps, two-cell faces,
// piers where rock is one cell wide, `void_fill` beyond `rockDepth`), so any `material` draws them.
// Reached as a `levels` / `exits` entry's `network`, or a `bunkers` entry's `network` (hatch straight in).
// `grid` node slots `spacing` apart; `nodes` how many the graph grows to by `pieces` weights (`straight`,
// `corner`, `tee`, `cross`, `end`); `loops` the chance a neighbouring pair is linked anyway; `corridorWidth`
// 1-3; `chambers` (junction nodes: `chance`, `size`); `alcoves` (dead-end stubs per tunnel: `chance`,
// `depth`, `width`); `channel` (3-wide tunnels: the middle strip is zone `channel`, `chance` per tunnel).
// Zones `tunnel` / `junction` / `alcove` / `channel` feed `floorSet`, `furnitureSet`, `containerZones`.
// `exitType` the way back when the parent does not say; `entrance.zone` where it goes; `rooms` (`kind` |
// `template` | `network`, `chance`, `zone`, `door`) nested rooms behind doors in a tunnel's north wall;
// `exits` (or `levels`, the same) `levels`-shaped links deeper; `decor` ({ chance, kinds }) on the face start row; `lore` pins.
// `entrance.chamber` ({ size, zone }) carves the start node as a chamber of its own zone; `wayfinding` ({ sheet,
// prefix, colors, chance, worn }) a painted line per wing down the tunnels' middle; `doorTrim` a face-start decor on
// both jambs of every slot; `strips` ({ chance, minRun, kinds per skin, runs? }) one decor along whole face-start runs
// (`runs[kind]`: its west / east / single ends and `inner` middles, `networks['sludge-galleries']`); a
// room's / wall exit's `sign` a decor two cells beside its slot (all `networks['bunker-l1']`).
// `joins` ({ count, type }) spare wall slots for deeper levels' links into a shared network: a `levels` def's `shared`
// key joins the network of that key already built rather than a new one (`joinSharedNetwork`, `networks['vent-crawl']`).
// `arena` ({ size: { w, h }, node?, bands: [{ zone, depth }], core, round? }) blows one node out into a big banded room
// (`networks['boss-lair']`).
// `_void` marks the level pitch dark: written onto its map as `_void: true`, for the game to black out without night vision.
// Sprawl (config/haunted.mjs): `jitter` shifts each node off its lattice slot, so links run as octilinear 45-degree
// hallways; `diagonals` the chance diagonal neighbours are linked corner to corner; `bevel` fills a turn's inner corner at
// 45 degrees; `chambers.chamfer` / `arena.chamfer` cut a room's corners. `arena.mask` (rows of `legend` characters, its
// `anchor` cell on the node) is an authored floor plan, `arena.seal` the rock kept round it; `startLinks` the only ways
// the start node links. `floorsFromExit` starts the floor set's door-led passes (a carpet runner) at the way back;
// `ambience` replaces `CONFIG.interiorAmbience` on the level's map.
export const networks = {
  seedSalt: 0x4E7A0,
  // The sewers under downtown (`bunkerTemplates.sewers`, a manhole straight in from each of its chunks): sewer-brick
  // tunnels, 3 wide (the upper storm-drain level), a brown-green `sewer-sludge` channel down the middle of every one
  // (liquid, so walked round, never through) between grate ledges, crossing at concrete junctions and chambers; dead-end
  // alcoves of crew stores, junk and cave-ins; a grate-hole ladder down to the main line (`levels`); the maintenance room (`bunkerTemplates['sewer-maintenance']`) and the drain valve room behind metal doors.
  // `bunker_ladder` slots in the tunnel walls lead up to each manhole, spread across the network. Walls: sewer brick
  // or its barrel vault (`sewer-brick-arch`), a swung-open grate gate on every slot's jambs (`doorTrim`), the old
  // water main along whole tunnel walls (`strips`), dripping pipe stubs, slime, storm-drain outfalls, barred culverts
  // (locked, pried open when ransacked), rungs up an old shaft, SD section stencils (one always pinned).
  sewers: {
    _void: true,
    material: { 'sewer-brick': 0.55, 'sewer-brick-arch': 0.45 },
    grid: { cols: 5, rows: 4 },
    spacing: 10,
    nodes: { min: 11, max: 15 },
    pieces: { straight: 3, corner: 2, tee: 2, cross: 1, end: 1 },
    loops: 0.2,
    corridorWidth: 3,
    chambers: { chance: 0.7, size: { min: 5, max: 7 } },
    alcoves: { chance: 0.4, depth: { min: 2, max: 3 }, width: 2 },
    channel: { chance: 1 },
    exitType: 'bunker_ladder',
    floorSet: 'sewers',
    furnitureSet: 'sewers',
    skins: { abandoned: 0.6, ransacked: 0.4 },
    decor: {
      chance: 0.16,
      kinds: {
        drip_pipe: 2.5, slime_streaks: 3, stain: 2, outfall_pipe: 1.2, grate_gate: 0.8, grate_gate_locked: 0.6, grate_gate_pried: 0.4,
        rusted_rungs: 0.6, sewer_stencil_storm: 0.5, void_breach: 0.3, poster: 0.3, blood_symbol: 0.3, wall_map: 0.2,
      },
    },
    skinDecor: { ransacked: { grate_gate_pried: 3, grate_gate_locked: 0.4, void_breach: 2 } },
    lore: [{ decor: 'sewer_stencil_storm', on: ['mass'] }],
    doorTrim: 'grate_gate_open',
    strips: {
      chance: 0.3, minRun: 4,
      kinds: { default: { water_main: 0.6, water_main_leaking: 0.4 }, ransacked: { water_main_leaking: 0.7, water_main: 0.3 } },
    },
    rooms: [
      { template: 'sewer-maintenance', chance: 0.7, name: 'Maintenance Room', door: 'metal_door' },
      { template: 'storm-drain', chance: 0.6, name: 'Drain Valve Room', door: 'metal_door' },
    ],
    levels: [{ link: 'grate-hole', network: 'sewers-main', zone: 'junction', name: 'Sewers — Main Line' }],
    containers: { [ContainerSite.INTERIOR_WALL]: 1.3 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 1, [ContainerType.METAL_BARREL]: 0.6, [ContainerType.WOODEN_CRATE]: 0.4,
        [ContainerType.CARDBOARD_BOX_PILE]: 0.3,
      },
    },
    containerZones: { alcove: 4, junction: 1.5, tunnel: 0.3 },
  },
  // The sewers' lower main line (`networks.sewers` grate-hole ladder down from a junction, a ladder back up):
  // wider, older brick, a sludge channel down every tunnel, big junction chambers, more dead ends (cave-ins and
  // stash alcoves), the maintenance room off a tunnel. Mostly the old barrel vault (`sewer-brick-arch`), slimier, more
  // barred culverts and breaches, the grate-gate jambs and water main as upstairs, ML section stencils.
  'sewers-main': {
    _void: true,
    material: { 'sewer-brick-arch': 0.75, 'sewer-brick': 0.25 },
    grid: { cols: 5, rows: 4 },
    spacing: 11,
    nodes: { min: 10, max: 14 },
    pieces: { straight: 3, corner: 2, tee: 2, cross: 1.2, end: 1.4 },
    loops: 0.15,
    corridorWidth: 3,
    chambers: { chance: 0.8, size: { min: 6, max: 8 } },
    alcoves: { chance: 0.5, depth: { min: 2, max: 3 }, width: 2 },
    channel: { chance: 1 },
    floorSet: 'sewers-main',
    furnitureSet: 'sewers-main',
    skins: { abandoned: 0.6, ransacked: 0.4 },
    decor: {
      chance: 0.16,
      kinds: {
        drip_pipe: 3, slime_streaks: 3.5, stain: 2.5, outfall_pipe: 0.6, grate_gate: 1, grate_gate_locked: 0.8, grate_gate_pried: 0.5,
        rusted_rungs: 0.5, sewer_stencil_main: 0.5, void_breach: 0.6, blood_symbol: 0.3,
      },
    },
    skinDecor: { ransacked: { grate_gate_pried: 3, grate_gate_locked: 0.4, void_breach: 2 } },
    lore: [{ decor: 'sewer_stencil_main', on: ['mass'] }],
    doorTrim: 'grate_gate_open',
    strips: {
      chance: 0.35, minRun: 4,
      kinds: { default: { water_main: 0.5, water_main_leaking: 0.5 }, ransacked: { water_main_leaking: 0.75, water_main: 0.25 } },
    },
    rooms: [
      { template: 'sewer-maintenance', chance: 0.85, name: 'Maintenance Room', door: 'metal_door' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 1.3 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 1, [ContainerType.METAL_BARREL]: 0.6, [ContainerType.WOODEN_CRATE]: 0.6,
        [ContainerType.CARDBOARD_BOX_PILE]: 0.2,
      },
    },
    containerZones: { alcove: 4, junction: 1.5, tunnel: 0.3 },
  },
  // The power plant's pipe galleries (`powerPlantInteriors.levels`, steel stairs down from the turbine hall),
  // heading toward the boss lair: riveted bunker steel / concrete tunnels, 3 wide, an open channel of
  // radioactive sludge down the middle of every one between grate ledges, crossing at junctions and chambers.
  // `exits`: the doorway on into the Sludge pipeline galleries (`networks['sludge-galleries']`) off a junction.
  'power-plant-galleries': {
    material: { 'bunker-steel': 0.6, 'bunker-concrete': 0.4 },
    grid: { cols: 5, rows: 3 },
    spacing: 10,
    nodes: { min: 8, max: 12 },
    pieces: { straight: 3, corner: 2, tee: 2, cross: 1, end: 1 },
    loops: 0.15,
    corridorWidth: 3,
    chambers: { chance: 0.6, size: { min: 5, max: 7 } },
    alcoves: { chance: 0.35, depth: { min: 2, max: 3 }, width: 2 },
    channel: { chance: 1 },
    floorSet: 'power-plant-galleries',
    furnitureSet: 'power-plant-galleries',
    skins: { abandoned: 0.6, ransacked: 0.4 },
    // Sludge seeping through the tunnel walls' seams and CAUTION RADIATION trefoils (one always pinned).
    decor: { chance: 0.16, kinds: { pipe: 3, stain: 3, crack: 2, sludge_seep: 2.5, radiation_sign: 0.6 } },
    lore: [{ decor: 'radiation_sign', on: ['mass'] }],
    exits: [{ link: 'bunker-bulkhead', network: 'sludge-galleries', zone: 'junction', name: 'Sludge Pipeline Galleries' }],
    containers: { [ContainerSite.INTERIOR_WALL]: 1 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 1, [ContainerType.METAL_BARREL]: 0.8, [ContainerType.CARDBOARD_BOX_PILE]: 0.2,
      },
    },
    containerZones: { alcove: 4, junction: 1.5, tunnel: 0.3 },
  },
  // Sludge pipeline galleries (Military bunker / underground lab): through a doorway off a `power-plant-galleries`
  // junction, the long pipe tunnels carrying the plant's radioactive sludge toward the base / boss lair. Rough tunnels
  // 2-3 wide, the big sludge pipe running along their walls, service walkway grating beside it, leak puddles,
  // now and then an open sludge channel; valve-station junctions, maintenance alcoves, the chem-suit pickup.
  // `levels`: a bulkhead doorway on into the Level 4 boss lair, the one lair Level 3 also reaches (`shared`).
  'sludge-galleries': {
    _void: true,
    material: { 'tunnel-rock': 0.6, 'bunker-concrete': 0.3, 'bunker-steel': 0.1 },
    grid: { cols: 6, rows: 3 },
    spacing: 10,
    nodes: { min: 9, max: 13 },
    pieces: { straight: 4, corner: 2, tee: 1.5, cross: 0.5, end: 1 },
    loops: 0.12,
    corridorWidth: { min: 2, max: 3 },
    chambers: { chance: 0.55, size: { min: 5, max: 7 } },
    alcoves: { chance: 0.4, depth: { min: 2, max: 3 }, width: 2 },
    channel: { chance: 0.3 },
    exitType: 'doorway',
    floorSet: 'sludge-galleries',
    furnitureSet: 'sludge-galleries',
    skins: { abandoned: 0.55, ransacked: 0.3, flooded: 0.15 },
    decor: {
      chance: 0.16,
      kinds: { pipe: 3, stain: 3, crack: 2.5, sludge_seep: 3, radiation_sign: 0.8, tunnel_lamp: 1.2, tunnel_lamp_dead: 0.8, distance_marker: 0.5 },
    },
    skinDecor: {
      abandoned: { tunnel_lamp: 0.6 },
      ransacked: { tunnel_lamp: 0.3, tunnel_lamp_dead: 2, stain: 1.4 },
      flooded: { tunnel_lamp: 0.2, tunnel_lamp_dead: 1.5, sludge_seep: 1.8 },
    },
    // The big sludge main along the tunnel walls: elbowing down into the floor at each end of a run, valve stations
    // and corroded joints weeping glowing sludge between (more leaks once ransacked / flooded).
    strips: {
      chance: 0.7, minRun: 3,
      kinds: { default: { pipe_run_sludge: 1 } },
      runs: {
        pipe_run_sludge: {
          west: 'pipe_run_sludge_west', east: 'pipe_run_sludge_east', single: 'pipe_run_sludge_single',
          inner: {
            chance: 0.22,
            kinds: {
              abandoned: { pipe_run_sludge_valve: 1, pipe_run_sludge_leaking: 0.6 },
              ransacked: { pipe_run_sludge_valve: 0.6, pipe_run_sludge_leaking: 1.6 },
              flooded: { pipe_run_sludge_valve: 0.5, pipe_run_sludge_leaking: 2.5 },
            },
          },
        },
      },
    },
    lore: [{ decor: 'radiation_sign', on: ['mass'] }],
    levels: [{ link: 'bunker-bulkhead', network: 'boss-lair', shared: 'boss-lair', zone: ['junction', 'alcove'], name: 'Level 4 — Boss Lair' }],
    containers: { [ContainerSite.INTERIOR_WALL]: 1 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.TOOLBOX]: 1.1, [ContainerType.METAL_BARREL]: 0.7, [ContainerType.CARDBOARD_BOX_PILE]: 0.2,
      },
    },
    containerZones: { alcove: 4, junction: 1.5, tunnel: 0.3 },
  },
  // Level 1 — Military bunker wing (Military bunker / underground lab): through the blast-door vestibule's jammed far
  // door (`vestibuleInteriors.levels`, a `doorway` threshold both ways). A corridor spine 3 wide in THE shared bunker
  // set, the guard post as the entry chamber (`entrance.chamber`, zone `guard`), junction chambers and dead-end
  // alcoves; painted wayfinding lines one colour per wing (`wayfinding`); bulkhead frames on every door slot
  // (`doorTrim`), the emergency-lighting strip along the corridor walls (`strips`: red on battery when dark, lit when
  // restored, smashed when overrun) and a wing sign beside each room's door. Rooms behind metal doors: the dorms
  // (barracks), the armory, the mess and the generator room (pump house: its broken generator is the `generator`
  // interactable). Skins dark / overrun / restored. `levels` (empty): Level 2 appends its stairs down to `lab-l2`.
  'bunker-l1': {
    material: { 'bunker-steel': 0.55, 'bunker-concrete': 0.45 },
    grid: { cols: 4, rows: 3 },
    spacing: 10,
    nodes: { min: 7, max: 10 },
    pieces: { straight: 3, corner: 2, tee: 2, cross: 0.6, end: 1 },
    loops: 0.15,
    corridorWidth: 3,
    chambers: { chance: 0.55, size: { min: 5, max: 7 } },
    alcoves: { chance: 0.3, depth: { min: 2, max: 3 }, width: 2 },
    exitType: 'doorway',
    entrance: { zone: 'guard', chamber: { size: { min: 6, max: 7 }, zone: 'guard' }, sign: 'wing_sign_guard' },
    floorSet: 'bunker-l1',
    furnitureSet: 'bunker-l1',
    skins: { dark: 0.55, overrun: 0.3, restored: 0.15 },
    // Tentacle infection (lib/infection.mjs, `CONFIG.infection`): specks at most this far from the lair.
    infection: { 0: 0.75, 1: 0.25 },
    wayfinding: {
      sheet: 'bunker-wayfinding', prefix: 'wayline', colors: ['red', 'blue', 'yellow', 'green'],
      chance: { default: 0.95, overrun: 0.85 }, worn: { default: 0.2, overrun: 0.5, restored: 0.1 },
    },
    doorTrim: 'bulkhead_frame',
    strips: {
      chance: 0.8, minRun: 3,
      kinds: {
        dark: { emergency_strip_red: 0.85, emergency_strip_dead: 0.15 },
        overrun: { emergency_strip_dead: 0.55, emergency_strip_red: 0.45 },
        restored: { emergency_strip: 0.9, emergency_strip_dead: 0.1 },
      },
    },
    decor: { chance: 0.12, kinds: { stain: 3, crack: 1.5, poster: 0.4, wall_map: 0.3, calendar: 0.2, level_stencil: 0.6 } },
    rooms: [
      { kind: 'barracks', chance: 1, name: 'Dormitory', door: 'metal_door', windowless: true, sign: 'wing_sign_dorms' },
      { kind: 'armory', chance: 0.85, name: 'Armory', door: 'metal_door', windowless: true, sign: 'wing_sign_armory' },
      { kind: 'mess-hall', chance: 0.8, name: 'Mess', door: 'metal_door', windowless: true, sign: 'wing_sign_mess' },
      { kind: 'pump-house', chance: 1, name: 'Generator Room', door: 'metal_door', windowless: true, sign: 'wing_sign_power' },
    ],
    levels: [
      { link: 'bunker-stairs-down', network: 'lab-l2', name: 'Level 2 — Research Offices' },
      { link: 'wall-vent', network: 'vent-crawl', shared: 'vent-crawl', zone: ['alcove', 'tunnel'], sign: 'wall_vent_cover', name: 'Ventilation Ducts' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.9 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 0.8, [ContainerType.AMMO_CRATE_STACK]: 0.5,
        [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0.2, [ContainerType.TOOLBOX]: 0.3,
      },
    },
    containerZones: { alcove: 3, junction: 1.3, guard: 0.6, tunnel: 0.3 },
  },
  // Level 2 — Research offices (Military bunker / underground lab): reached by Level 1's (`bunker-l1`) steel stairs
  // down. Office corridors 2 wide in the shared bunker concrete, junction lobbies, dead-end filing / coffee nooks;
  // the rooms off them behind metal doors — the records room (research-paper jackpot), the computer room, the
  // meeting room with the zombie-design posters, and offices. `levels` (empty): the Level 3 agent links `lab-l3` here.
  'lab-l2': {
    material: 'bunker-concrete',
    grid: { cols: 4, rows: 3 },
    spacing: 10,
    nodes: { min: 7, max: 10 },
    pieces: { straight: 3, corner: 2, tee: 2, cross: 0.5, end: 0.8 },
    loops: 0.25,
    corridorWidth: 2,
    chambers: { chance: 0.5, size: { min: 4, max: 6 } },
    alcoves: { chance: 0.3, depth: { min: 2, max: 2 }, width: 2 },
    exitType: 'stairs_up',
    entrance: { zone: 'tunnel' },
    floorSet: 'lab-l2',
    furnitureSet: 'lab-l2',
    skins: { abandoned: 0.5, ransacked: 0.35, lockdown: 0.15 },
    infection: { 0: 0.35, 1: 0.5, 2: 0.15 },
    // The B2 RESEARCH wayfinding plate rolls along the corridors' mass faces (`wing_sign`).
    decor: { chance: 0.2, kinds: { vent: 2, pipe: 2, stain: 2, crack: 1.5, poster: 0.4, wall_map: 0.3, calendar: 0.3, wing_sign: 3 } },
    rooms: [
      { kind: 'lab-records', chance: 1, name: 'Records Room', door: 'metal_door' },
      { kind: 'lab-meeting', chance: 1, name: 'Meeting Room', door: 'metal_door' },
      { kind: 'lab-servers', chance: 1, name: 'Computer Room', door: 'metal_door' },
      { kind: 'lab-office', chance: 1, name: 'Offices', door: 'metal_door' },
      { kind: 'lab-office', chance: 0.5, name: 'Offices', door: 'metal_door' },
    ],
    levels: [
      { link: 'bunker-stairs-down', network: 'lab-l3', zone: 'junction', name: 'Level 3 — Experiment Labs' },
      { link: 'wall-vent', network: 'vent-crawl', shared: 'vent-crawl', zone: ['alcove', 'tunnel'], sign: 'wall_vent_cover', name: 'Ventilation Ducts' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.8 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.CARDBOARD_BOX_PILE]: 1.2, [ContainerType.METAL_BOX]: 1, [ContainerType.METAL_TALL_CABINET]: 0.3,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0.2,
      },
    },
    containerZones: { alcove: 3, junction: 1.2, tunnel: 0.4 },
  },
  // Level 3 — Experiment labs (Military bunker / underground lab): white-tiled corridors gone wrong under Level 2
  // (`networks['lab-l2']` steel stairs down; a steel `stairs_up` the way back), 2-3 wide, crossing at lab-bench
  // chambers, dead-end alcoves of chemical stores; the experiment rooms behind metal doors (`labL3Interiors` kinds).
  // `levels`: steel stairs down to the Level 4 boss lair (`networks['boss-lair']`, shared with the sludge galleries).
  // Note `CONFIG.bosses` / `placeBoss` (lib/room.mjs) only places bosses on overworld chunks.
  'lab-l3': {
    material: { clinical: 0.65, 'bunker-concrete': 0.35 },
    grid: { cols: 4, rows: 3 },
    spacing: 11,
    nodes: { min: 7, max: 10 },
    pieces: { straight: 2, corner: 2, tee: 3, cross: 1, end: 1 },
    loops: 0.25,
    corridorWidth: { min: 2, max: 3 },
    chambers: { chance: 0.75, size: { min: 5, max: 7 } },
    alcoves: { chance: 0.35, depth: { min: 2, max: 3 }, width: 2 },
    exitType: 'stairs_up',
    floorSet: 'lab-l3',
    furnitureSet: 'lab-l3',
    skins: { abandoned: 0.45, ransacked: 0.3, breached: 0.25 },
    // Closest to the lair: patches mostly, full flesh once breached.
    infection: { default: { 1: 0.35, 2: 0.5, 3: 0.15 }, breached: { 2: 0.45, 3: 0.55 } },
    // Clinical gone wrong on the corridor faces: fallen tiles, early biomass (heavy once breached), containment panels
    // (alarm lit when breached), emergency beacons, viewing windows into the holding cells.
    decor: {
      chance: 0.18,
      kinds: {
        stain: 3, poster: 0.4, blood_symbol: 0.5, ceiling_sag: 0.3, cracked_tile: 2.5, biomass_creep: 0.8, biomass_creep_heavy: 0.3,
        containment_panel: 0.6, containment_panel_alarm: 0.3, emergency_light: 0.5, containment_window: 0.4,
      },
    },
    skinDecor: {
      abandoned: { blood_symbol: 0.3, biomass_creep: 0.4, biomass_creep_heavy: 0, containment_panel_alarm: 0 },
      ransacked: { stain: 1.5, blood_symbol: 2, cracked_tile: 1.6, biomass_creep_heavy: 0.5, containment_panel_alarm: 1 },
      breached: { poster: 0.3, cracked_tile: 1.5, biomass_creep: 4, biomass_creep_heavy: 8, containment_panel: 0.3, containment_panel_alarm: 5, emergency_light: 3 },
    },
    // Each room's door `sign`: the tank hall's viewing window beside it, beacons / status panels by the others.
    rooms: [
      { kind: 'specimen-hall', chance: 1, name: 'Specimen Tank Hall', door: 'metal_door', sign: 'containment_window' },
      { kind: 'vivisection', chance: 0.8, name: 'Vivisection Theater', door: 'metal_door', sign: 'emergency_light' },
      { kind: 'lab-cold-storage', chance: 0.7, name: 'Cold Storage', door: 'metal_door' },
      { kind: 'animal-pens', chance: 0.75, name: 'Animal Pens', door: 'metal_door', sign: { default: 'containment_panel', breached: 'containment_panel_alarm' } },
      { kind: 'growing-nursery', chance: 0.7, name: 'Growing-Tube Nursery', door: 'metal_door', sign: { default: 'containment_panel', breached: 'containment_panel_alarm' } },
    ],
    levels: [
      { link: 'wall-vent', network: 'vent-crawl', shared: 'vent-crawl', zone: ['alcove', 'tunnel'], sign: 'wall_vent_cover', name: 'Ventilation Ducts' },
      { link: 'bunker-stairs-down', network: 'boss-lair', shared: 'boss-lair', zone: 'junction', name: 'Level 4 — Boss Lair' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 1 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1.2, [ContainerType.SUPPLY_CRATE_STACK]: 0.7, [ContainerType.CARDBOARD_BOX_PILE]: 0.3,
        [ContainerType.METAL_BARREL]: 0.3, [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.TOOLBOX]: 0.2,
      },
    },
    containerZones: { alcove: 3, junction: 1.2, tunnel: 0.4 },
  },
  // Level 4 — Boss lair ("brain hub"), the finale: reached by Level 3's (`lab-l3`) steel stairs down, or a bulkhead
  // doorway from the sludge pipeline galleries — one shared network (`shared: 'boss-lair'`; whichever is built first
  // owns it, the other claims its `joins` slot). A maze of infested tunnels 2-3 wide (always infection 3) to the
  // `arena`, the farthest node blown out into one big chamber: the doctor's messy lab ring round its walls (`lab`),
  // the arena floor (`arena`), the pool's brink (`brink`) and the radioactive sludge `pool` the BigBrain sits in. A
  // ladder up from the lab ring to the catwalk ring over the pool (`boss-lair-catwalk`). Rooms behind metal doors: the
  // doctor's study, the brood nursery. Walls: infested bunker plate or raw rock, the boss's riveted flesh-gripped
  // shutter doors (`gates`: sealed or stuck half down, one or two on the arena's lab ring, more down the maze), their
  // jambs wound open round every slot (`doorTrim`), glowing veins radiating along the arena walls from the pool and
  // dying emergency strips down the tunnels (`strips`), tentacles bursting through once the boss is awakened.
  'boss-lair': {
    material: { 'bunker-infested': 0.7, 'tunnel-rock': 0.3 },
    grid: { cols: 5, rows: 3 },
    spacing: 12,
    nodes: { min: 8, max: 11 },
    pieces: { straight: 2, corner: 3, tee: 2, cross: 0.6, end: 1.4 },
    loops: 0.2,
    corridorWidth: { min: 2, max: 3 },
    chambers: { chance: 0.4, size: { min: 5, max: 6 } },
    alcoves: { chance: 0.4, depth: { min: 2, max: 3 }, width: 2 },
    arena: {
      size: { w: { min: 26, max: 30 }, h: { min: 20, max: 22 } },
      bands: [{ zone: 'lab', depth: 3 }, { zone: 'arena', depth: 2 }, { zone: 'brink', depth: 1 }],
      core: 'pool',
      round: true,
    },
    exitType: 'stairs_up',
    joins: { count: 1, type: 'stairs_up' },
    floorSet: 'boss-lair',
    furnitureSet: 'boss-lair',
    skins: { festering: 0.6, awakened: 0.4 },
    infection: 3,
    decor: {
      chance: 0.16,
      kinds: {
        stain: 2, crack: 1.5, sludge_seep: 2, radiation_sign: 0.4, biomass_creep: 2, biomass_creep_heavy: 2, vein_spread: 1,
        tentacle_burst_medium: 0.6, tentacle_burst_large: 0.6, containment_panel_alarm: 0.3,
      },
    },
    skinDecor: { awakened: { tentacle_burst_medium: 3, tentacle_burst_large: 3, biomass_creep_heavy: 1.5, stain: 0.5, crack: 0.5 } },
    doorTrim: 'boss_door_open',
    gates: [
      { zone: 'lab', count: { min: 1, max: 2 }, kinds: { festering: { boss_door: 0.6, boss_door_half: 0.4 }, awakened: { boss_door: 0.75, boss_door_half: 0.25 } } },
      { zone: ['tunnel', 'junction'], count: { min: 1, max: 3 }, kinds: { default: { boss_door_half: 0.6, boss_door: 0.4 } } },
    ],
    strips: [
      { zone: 'lab', chance: 0.9, minRun: 3, kinds: { festering: { vein_radiate: 0.85, vein_radiate_awakened: 0.15 }, awakened: { vein_radiate_awakened: 0.75, vein_radiate: 0.25 } } },
      {
        zone: ['tunnel', 'junction', 'alcove'], chance: 0.3, minRun: 3,
        kinds: { festering: { emergency_strip_red: 0.5, emergency_strip_dead: 0.5 }, awakened: { emergency_strip_red: 0.6, vein_radiate: 0.4 } },
      },
    ],
    rooms: [
      { kind: 'lab-office', chance: 0.9, name: "The Doctor's Study", door: 'metal_door', zone: ['tunnel', 'junction'] },
      { kind: 'growing-nursery', chance: 0.6, name: 'Brood Nursery', door: 'metal_door', zone: ['tunnel', 'junction'] },
    ],
    levels: [
      { link: 'ladder-up', network: 'boss-lair-catwalk', zone: 'lab', exitType: 'ladder_hole_grate', name: 'Catwalk Ring' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.8 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1, [ContainerType.SUPPLY_CRATE_STACK]: 0.6, [ContainerType.AMMO_CRATE_STACK]: 0.5,
        [ContainerType.METAL_BARREL]: 0.3, [ContainerType.WOODEN_CRATE]: 0, [ContainerType.WOODEN_BARREL]: 0, [ContainerType.TOOLBOX]: 0.2,
      },
    },
    containerZones: { alcove: 3, junction: 1, tunnel: 0.3, lab: 0.6, arena: 0, brink: 0 },
  },
  // The catwalk ring over the boss lair's pool (MULTI-LEVEL arena; up the ladder from the lair's lab ring, a grate
  // ladder hole back down): one node blown out to the same `arena` shape, a grating `catwalk` ring round the sludge
  // `pool` seen below. Walls as the lair's: glowing veins along the ring, maybe one boss shutter door.
  'boss-lair-catwalk': {
    material: 'bunker-infested',
    grid: { cols: 1, rows: 1 },
    spacing: 12,
    nodes: { min: 1, max: 1 },
    corridorWidth: 3,
    arena: {
      node: 'start',
      size: { w: { min: 24, max: 28 }, h: { min: 18, max: 20 } },
      bands: [{ zone: 'catwalk', depth: 3 }],
      core: 'pool',
      round: true,
    },
    exitType: 'ladder_hole_grate',
    entrance: { zone: 'catwalk' },
    floorSet: 'boss-lair-catwalk',
    furnitureSet: 'boss-lair-catwalk',
    skins: { festering: 0.6, awakened: 0.4 },
    // Patches only up here, so the grating over the pool still reads.
    infection: 2,
    decor: { chance: 0.14, kinds: { stain: 2, sludge_seep: 2, biomass_creep: 2, biomass_creep_heavy: 2, tentacle_burst_medium: 0.5 } },
    skinDecor: { awakened: { tentacle_burst_medium: 3, biomass_creep_heavy: 1.5 } },
    doorTrim: 'boss_door_open',
    gates: { zone: 'catwalk', count: { min: 0, max: 1 }, kinds: { festering: { boss_door: 0.7, boss_door_half: 0.3 }, awakened: { boss_door: 1 } } },
    strips: { chance: 0.85, minRun: 3, kinds: { festering: { vein_radiate: 0.8, vein_radiate_awakened: 0.2 }, awakened: { vein_radiate_awakened: 0.8, vein_radiate: 0.2 } } },
    containers: { [ContainerSite.INTERIOR_WALL]: 0.3 },
    containerZones: { catwalk: 1, pool: 0 },
  },
  // The old mine under Pinewood Trail (`bunkerTemplates.mine`, a boarded-up `mine_adit` shaft in the woods, the
  // wooden ladder back up): natural `mine-rock` galleries 2-3 wide, timber supports and ore seams on the faces,
  // timber frames round every slot, iron mine-cart rails down the tunnels (`wayfinding`), carts and timber piles at
  // the junctions, caved-in dead-end alcoves; the powder magazine behind a wooden door; a dug ladder hole down to
  // the lower gallery (`mine-deep`).
  mine: {
    _void: true,
    material: 'mine-rock',
    grid: { cols: 4, rows: 3 },
    spacing: 10,
    nodes: { min: 7, max: 10 },
    pieces: { straight: 3, corner: 2, tee: 2, cross: 0.5, end: 1.2 },
    loops: 0.1,
    corridorWidth: { min: 2, max: 3 },
    chambers: { chance: 0.5, size: { min: 5, max: 6 } },
    alcoves: { chance: 0.45, depth: { min: 2, max: 3 }, width: 2 },
    exitType: 'cellar_ladder',
    floorSet: 'mine',
    furnitureSet: 'mine',
    skins: { abandoned: 0.6, ransacked: 0.4 },
    wayfinding: { sheet: 'mine-floor-decals', prefix: 'rail', colors: ['iron'], chance: { default: 0.8 }, worn: { default: 0.3, ransacked: 0.45 } },
    doorTrim: 'timber_frame',
    decor: {
      chance: 0.18,
      kinds: {
        timber_support: 3, timber_support_broken: 1, ore_vein: 1.2, ore_vein_glint: 0.4, water_seep: 1, stain: 1,
        root_tendrils: 0.5, root_tendrils_hanging: 0.6, lantern_hook: 0.6,
      },
    },
    lore: [{ decor: 'mine_warning_sign', on: ['mass'] }],
    rooms: [{ template: 'mine-powder-magazine', chance: 0.8, name: 'Powder Magazine', door: 'wooden_door' }],
    levels: [{ link: 'dirt-hole', network: 'mine-deep', zone: ['junction', 'alcove'], name: 'Lower Gallery' }],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.9 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 1.4, [ContainerType.WOODEN_BARREL]: 0.6, [ContainerType.TOOLBOX]: 0.6, [ContainerType.METAL_BOX]: 0.2,
        [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.METAL_BARREL]: 0,
      },
    },
    containerZones: { alcove: 3, junction: 1.3, tunnel: 0.3 },
  },
  // Ventilation crawl network (Military bunker / underground lab): one shared level of 1-wide riveted `duct-steel`
  // ducts behind the bunker. In through a vent-shaft housing on Fort Ridgeway's open ground (`bunkers` 10, the steel
  // ladder back up); `joins` the spare `wall_vent` slots each bunker level's own wall vent (`levels` `shared:
  // 'vent-crawl'`, `joinSharedNetwork`) comes out at — a bypass between Levels 1-3 and the surface (one unclaimed is
  // another way up). Tight 3x3 junctions where ducts cross, 1-wide dead-end stubs holding the crawler's bones and stashes,
  // see-through vent grates in the duct floors, fan units in the duct walls. Skins dusty / fouled / breached.
  'vent-crawl': {
    _void: true,
    material: 'duct-steel',
    grid: { cols: 6, rows: 4 },
    spacing: 8,
    nodes: { min: 14, max: 19 },
    pieces: { straight: 3, corner: 3, tee: 2, cross: 0.5, end: 1.5 },
    loops: 0.2,
    corridorWidth: 1,
    chambers: { chance: 0.6, size: { min: 3, max: 3 } },
    alcoves: { chance: 0.35, depth: { min: 2, max: 3 }, width: 1 },
    exitType: 'bunker_ladder',
    joins: { count: 4, type: 'wall_vent' },
    floorSet: 'vent-crawl',
    furnitureSet: 'vent-crawl',
    skins: { dusty: 0.5, fouled: 0.3, breached: 0.2 },
    decor: {
      chance: 0.2,
      kinds: {
        duct_seam: 3, duct_dent: 1.5, duct_louver: 1, fan_unit: 1.2, fan_unit_dead: 0.8, duct_access_panel: 0.8,
        duct_access_panel_open: 0.3, duct_light_slot: 0.8, duct_scratches: 0.4, stain: 0.6,
      },
    },
    skinDecor: {
      dusty: { duct_scratches: 0.5, duct_access_panel_open: 0.5 },
      fouled: { stain: 3, fan_unit: 0.5, fan_unit_dead: 2 },
      breached: { duct_scratches: 6, duct_dent: 2, duct_access_panel_open: 4, fan_unit: 0.3, fan_unit_dead: 2.5 },
    },
    lore: [{ decor: 'fan_unit', on: ['mass'] }],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.4 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.METAL_BOX]: 1, [ContainerType.TOOLBOX]: 0.6, [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.WOODEN_CRATE]: 0,
        [ContainerType.WOODEN_BARREL]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.SUPPLY_CRATE_STACK]: 0, [ContainerType.AMMO_CRATE_STACK]: 0,
      },
    },
    containerZones: { alcove: 3, junction: 1, tunnel: 0 },
  },
  // The mine's lower gallery (`networks.mine`'s dug ladder hole down; a ladder back up): darker, damper, half
  // collapsed — flooded strips down some 3-wide tunnels, broken timbers, more cave-ins and the miners who didn't
  // make it out, richer ore.
  'mine-deep': {
    _void: true,
    material: 'mine-rock',
    grid: { cols: 3, rows: 3 },
    spacing: 10,
    nodes: { min: 5, max: 8 },
    pieces: { straight: 2, corner: 2, tee: 2, cross: 0.5, end: 1.5 },
    loops: 0.1,
    corridorWidth: { min: 2, max: 3 },
    chambers: { chance: 0.6, size: { min: 5, max: 6 } },
    alcoves: { chance: 0.5, depth: { min: 2, max: 3 }, width: 2 },
    channel: { chance: 0.35 },
    exitType: 'ladder_up',
    floorSet: 'mine-deep',
    furnitureSet: 'mine-deep',
    skins: { abandoned: 0.5, ransacked: 0.5 },
    doorTrim: 'timber_frame',
    decor: {
      chance: 0.2,
      kinds: {
        timber_support: 1.2, timber_support_broken: 2.5, ore_vein: 1.6, ore_vein_glint: 1, water_seep: 2.2, stain: 1,
        root_tendrils_hanging: 0.3, lantern_hook: 0.3,
      },
    },
    lore: [{ decor: 'mine_warning_sign', on: ['mass'] }],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.8 },
    containerTypes: {
      [ContainerSite.INTERIOR_WALL]: {
        [ContainerType.WOODEN_CRATE]: 1.2, [ContainerType.TOOLBOX]: 0.8, [ContainerType.WOODEN_BARREL]: 0.4, [ContainerType.METAL_BOX]: 0.3,
        [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.METAL_BARREL]: 0,
      },
    },
    containerZones: { alcove: 4, junction: 1.2, tunnel: 0.3 },
  },
};

// Plateaus — raised ground up to 3 levels and holes up to 2 deep, with ledges and stairs
// (`lib/plateaus.mjs`, the `ledges` sheet from tools/ledge-tile-generator). Per area type: how many
// (`count`), the base shape's `size`, `parts` (rectangles unioned) and `cutChance` (a corner
// stair-stepped), `levels` (weights of how high it rises), `holeChance` (that it sinks instead) and
// `holeDepth` (weights), the stairs (`facings` tried; one per step between levels, `length` cells
// wide) and their `stairStyle` (`stone`, `dirt` or `log` for the wilds — or weights of them, rolled
// per plateau). An area type absent here gets
// none. `margin` tiles of open grass round every drawn cell, `approach` tiles kept clear in front of
// and behind every stair, `attempts` placements tried per plateau, `positions` of them per shape
// before another is rolled. Rolled from its own stream (`seedSalt`), so a plateau re-rolls nothing
// in another chunk. `cliffs` (absent: none): the `chance` a plateau is a vertical cliff instead —
// `rows` (weights) how many levels its sheer wall rises at once, `bumpChance` of the rocks along its
// foot (2+ rows; the sheet also has bare-footed and one-row cliffs, unused for now: a bare foot reads
// unnatural), `kinds` (weights) plain, `on-slope` (standing on a slope hill) or `terrace` (a
// slope level on its top). `ground` (weights of `Material`s, or a list taken in turn; grass by default) is rolled per plateau:
// anything but grass is planned as a patch under and `margin` round it, the plateau drawn in that
// ground's material; `overgrownChance` that a grass one is `overgrown` (vines down its south faces).
// `onDesert` lets an area's plateaus stand in a desert. `rooms[].plateaus` overrides keys per chunk.
export const plateaus = {
  material: 'grass-dirt',
  // A ground's ledge material. A piece standing on one of the underlay's (once it is final: forest
  // floor, desert sand) is redrawn in it; a plateau rolling an overlay one is drawn in it.
  grounds: {
    [Material.FOREST_FLOOR]: 'forest-floor', [Material.SAND]: 'sand', [Material.GRAVEL]: 'gravel', [Material.DIRT]: 'dirt',
    [Material.DEAD_GRASS]: 'dead-grass', [Material.ROCK]: 'rock', [Material.BOG]: 'mud', [Material.SNOW]: 'snow', [Material.ASH]: 'ash',
  },
  overgrown: 'grass-overgrown',
  seedSalt: 0x9147ea,
  attempts: 600,
  positions: 30,
  minCells: 24,
  margin: 2,
  approach: 2,
  areas: {
    [AreaType.FIELD]: {
      count: { min: 1, max: 2 },
      size: { w: { min: 8, max: 13 }, h: { min: 6, max: 10 } }, parts: { min: 1, max: 2 }, cutChance: 0.6,
      levels: { 1: 1, 2: 2, 3: 2 }, holeChance: 0.3, holeDepth: { 1: 2, 2: 1 },
      facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 3 } }, stairStyle: 'dirt',
      cliffs: { chance: 0.4, rows: { 2: 1, 3: 1 }, bumpChance: 1, kinds: { plain: 3, 'on-slope': 1, terrace: 1 } },
      ground: { [Material.GRASS]: 3, [Material.DIRT]: 1, [Material.DEAD_GRASS]: 1, [Material.ROCK]: 1 }, overgrownChance: 0.3,
    },
    [AreaType.FOREST]: {
      count: { min: 1, max: 1 },
      size: { w: { min: 7, max: 12 }, h: { min: 6, max: 9 } }, parts: { min: 1, max: 2 }, cutChance: 0.6,
      levels: { 1: 2, 2: 2, 3: 1 }, holeChance: 0.35, holeDepth: { 1: 2, 2: 1 },
      facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 3 } }, stairStyle: { dirt: 1, log: 1 },
      cliffs: { chance: 0.3, rows: { 2: 2, 3: 1 }, bumpChance: 1, kinds: { plain: 3, 'on-slope': 1, terrace: 1 } },
      ground: { [Material.GRASS]: 3, [Material.ROCK]: 1, [Material.DIRT]: 1 }, overgrownChance: 0.5,
    },
    [AreaType.TOWN]: {
      count: { min: 0, max: 1 },
      size: { w: { min: 6, max: 10 }, h: { min: 6, max: 8 } }, parts: { min: 1, max: 1 }, cutChance: 0.5,
      levels: { 1: 2, 2: 1 }, holeChance: 0.1, holeDepth: { 1: 1 },
      facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 2 } }, stairStyle: 'stone',
      ground: { [Material.GRASS]: 2, [Material.GRAVEL]: 1 },
    },
    // The mines' maze of ledges: many plateaus, most of them sheer rock / dirt / gravel cliffs.
    [AreaType.MINES]: {
      count: { min: 6, max: 7 },
      size: { w: { min: 7, max: 12 }, h: { min: 6, max: 8 } }, parts: { min: 1, max: 2 }, cutChance: 0.6,
      levels: { 1: 2, 2: 3, 3: 2 }, holeChance: 0, holeDepth: { 1: 1 },
      facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 3 } }, stairStyle: { stone: 1, dirt: 2 },
      cliffs: { chance: 0.7, rows: { 2: 2, 3: 1 }, bumpChance: 1, kinds: { plain: 3, 'on-slope': 1, terrace: 2 } },
      ground: { [Material.ROCK]: 3, [Material.DIRT]: 2, [Material.GRAVEL]: 1 },
    },
    // WKZD's hilltop: a few rocky outcrops and dead-grass rises round the station, most of them cliffed.
    [AreaType.BROADCAST]: {
      count: { min: 2, max: 3 },
      size: { w: { min: 7, max: 11 }, h: { min: 6, max: 8 } }, parts: { min: 1, max: 2 }, cutChance: 0.6,
      levels: { 1: 2, 2: 2 }, holeChance: 0, holeDepth: { 1: 1 },
      facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 3 } }, stairStyle: { stone: 1, dirt: 1 },
      cliffs: { chance: 0.6, rows: { 2: 2, 3: 1 }, bumpChance: 1, kinds: { plain: 3, 'on-slope': 2, terrace: 1 } },
      ground: { [Material.ROCK]: 2, [Material.DEAD_GRASS]: 2, [Material.GRASS]: 1 }, overgrownChance: 0.2,
    },
    // The desert town: sand plateaus (the desert's underlay).
    [AreaType.DESERT]: {
      count: { min: 2, max: 2 },
      size: { w: { min: 6, max: 10 }, h: { min: 6, max: 8 } }, parts: { min: 1, max: 2 }, cutChance: 0.5,
      levels: { 1: 2, 2: 1 }, holeChance: 0, holeDepth: { 1: 1 },
      facings: ['s', 'e', 'w'], stairs: { length: { min: 2, max: 2 } }, stairStyle: 'stone',
      onDesert: true,
    },
  },
};

// Sunken water — a chunk's ponds of `minCells` or more drawn below the ground round them, behind a
// bank (`lib/sunken-water.mjs`, the `water-ledges` sheet from tools/ledge-tile-generator/sunken.py).
// Per area type: the `chance` a pond is sunk, and `kinds` (weights): `b` a half-height rocky bank,
// `B2` / `B3` a vertical cliff two / three rows tall with rocks at the waterline (one that doesn't
// fit falls back to a lower one). A pond that can't be drawn stays flat; an area type absent here,
// a swamp-skinned chunk and the world's lakes and rivers always do.
export const sunkenWater = {
  seedSalt: 0x5a7e12,
  minCells: 40,
  areas: {
    [AreaType.FIELD]: { chance: 0.8, kinds: { b: 4, B2: 2, B3: 1 } },
    [AreaType.FOREST]: { chance: 0.8, kinds: { b: 3, B2: 2, B3: 2 } },
    [AreaType.TOWN]: { chance: 0.6, kinds: { b: 1 } },
  },
};
