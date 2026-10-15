// `CONFIG.networks` — the mines under Vesper Mine (`.dev/features/MINES-DESIGN.md`): Vesper Silver Mine No. 2, four
// levels, each a COMPLEX network (lib/networks.mjs) sprawled like the haunted church's (`jitter`, `diagonals`, `bevel`):
//   L1 the upper galleries, L2 the ore workings, L3 the flooded deep, L4 the Motherlode (the geode cavern, `arena.mask`).
// Every level is `shared`, and each has ONE door on the overworld (the minimap marks a level at its chunk's one door in):
// the magazine's into L1, the shaft collar (`CONFIG.bunkers` 12) into L2, the headframe's cage into L3 (`CONFIG.buildings`).
// The other ways in are short tunnels of their own that run on into a level: the two adits and the caved portal
// (`mines-adit`) into L1, the ground hatch's raise (`mines-raise`) down into L2. Each way into a level from a tunnel or a
// level above lands on one of the level's `joins` slots, so the levels loop; L1's winze drops straight to L3, whose ladder
// there is the escapeway back up to L1.

import { ContainerSite, ContainerType } from '../vocabulary.mjs';

// Below ground: drips and grinding rock over the underground bed, the old hoist creaking somewhere.
export const MINE_AMBIENCE = {
  ambientSounds: ['/audio/ambient/oneshots/drip.ogg', '/audio/ambient/oneshots/stone-grind.ogg', '/audio/ambient/oneshots/far-scrape.ogg', '/audio/ambient/oneshots/metal-creak.ogg'],
  ambientBed: '/audio/ambient/loops/underground.ogg',
};

// The mine company's stores: wooden crates, toolboxes and barrels; little metal, no cardboard.
const MINE_STORES = {
  [ContainerSite.INTERIOR_WALL]: {
    [ContainerType.WOODEN_CRATE]: 1.4, [ContainerType.TOOLBOX]: 0.8, [ContainerType.WOODEN_BARREL]: 0.5, [ContainerType.METAL_BOX]: 0.3,
    [ContainerType.SUPPLY_CRATE_STACK]: 0.15, [ContainerType.CARDBOARD_BOX_PILE]: 0, [ContainerType.METAL_BARREL]: 0,
  },
};
const RAILS = { sheet: 'mine-floor-decals', prefix: 'rail', colors: ['iron'], chance: { default: 0.75 }, worn: { default: 0.3, ransacked: 0.45 } };

// L4's geode cavern: an oval of `geode` floor round the Motherlode, a `rim` of crystal-choked rock round it, the boss's
// `nest` blown into its north end. The node's middle (`anchor`) is the oval's middle; the tunnels run in from the sides.
const GEODE = [
  '        nnnnnnn        ',
  '      rrnnnnnnnrr      ',
  '    rrrrnnnnnnnrrrr    ',
  '   rrrrgggggggggrrrr   ',
  '  rrrgggggggggggggrrr  ',
  ' rrrgggggggggggggggrrr ',
  ' rrggggggggggggggggggr ',
  'rrrgggggggggggggggggrrr',
  'rrggggggggggggggggggggr',
  'rrrgggggggggggggggggrrr',
  ' rrggggggggggggggggggr ',
  ' rrrgggggggggggggggrrr ',
  '  rrrgggggggggggggrrr  ',
  '   rrrrgggggggggrrrr   ',
  '     rrrrrrrrrrrrr     ',
];

export const minesNetworks = {
  // An adit (`CONFIG.bunkers` 12: the timber, concrete and caved portals): a short timbered drift in from the portal, its
  // far end on into the upper galleries (`mine-drift`, an open threshold landing on one of L1's `joins`).
  'mines-adit': {
    _void: true,
    material: 'mine-rock',
    ambience: MINE_AMBIENCE,
    grid: { cols: 3, rows: 2 },
    spacing: 10,
    nodes: { min: 3, max: 4 },
    pieces: { straight: 3, corner: 2, tee: 1, cross: 0, end: 1 },
    loops: 0,
    corridorWidth: 2,
    chambers: { chance: 0.4, size: { min: 5, max: 6 } },
    alcoves: { chance: 0.4, depth: 2, width: 2 },
    exitType: 'doorway',
    floorSet: 'mines-galleries',
    furnitureSet: 'mines-galleries',
    skins: { abandoned: 0.6, ransacked: 0.4 },
    wayfinding: RAILS,
    doorTrim: 'timber_frame',
    decor: { chance: 0.22, kinds: { timber_support: 3, timber_support_broken: 1.5, lantern_hook: 1, water_seep: 0.6, stain: 1, root_tendrils_hanging: 1, mine_warning_sign: 0.5 } },
    lore: [{ decor: 'mine_warning_sign', on: ['mass'] }],
    levels: [{ link: 'mine-drift', network: 'mines-galleries', shared: 'mines-galleries', zone: ['tunnel', 'alcove', 'junction'], name: 'Upper Galleries' }],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.8 },
    containerTypes: MINE_STORES,
    containerZones: { alcove: 3, junction: 1.3, tunnel: 0.3 },
  },
  // The ground hatch's raise (`CONFIG.bunkers` 12): a cramped prospect working under the hatch, a grated ladder hole on
  // down into the ore workings (landing on one of L2's `joins` ladders).
  'mines-raise': {
    _void: true,
    material: 'mine-rock',
    ambience: MINE_AMBIENCE,
    grid: { cols: 2, rows: 2 },
    spacing: 9,
    nodes: { min: 3, max: 3 },
    pieces: { straight: 2, corner: 2, tee: 1, cross: 0, end: 1 },
    loops: 0,
    corridorWidth: 2,
    chambers: { chance: 0.6, size: { min: 5, max: 5 } },
    alcoves: { chance: 0.3, depth: 2, width: 2 },
    exitType: 'mine_ladder_up',
    floorSet: 'mines-workings',
    furnitureSet: 'mines-workings',
    skins: { abandoned: 0.5, ransacked: 0.5 },
    doorTrim: 'timber_frame',
    decor: { chance: 0.22, kinds: { ore_vein: 2, ore_vein_glint: 0.8, timber_support: 2, timber_support_broken: 1.5, water_seep: 1, stain: 0.8 } },
    lore: [{ decor: 'ore_vein', on: ['mass'] }],
    levels: [{ link: 'mine-ladder-hole', network: 'mines-workings', shared: 'mines-workings', zone: ['junction', 'alcove', 'tunnel'], name: 'Ore Workings' }],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
    containerTypes: MINE_STORES,
    containerZones: { alcove: 3, junction: 1.2, tunnel: 0.3 },
  },
  // L1 — the upper galleries: haulage tunnels 2-3 wide on iron rails, timbered, lamp-lit junctions; the lamp room, the
  // foreman's office and the powder magazine behind doors; a grated ladder hole and a winze hatch down to the workings,
  // and one winze straight down to the flooded deep (the escapeway's top).
  'mines-galleries': {
    _void: true,
    material: 'mine-rock',
    ambience: MINE_AMBIENCE,
    grid: { cols: 5, rows: 4 },
    spacing: 12,
    nodes: { min: 13, max: 16 },
    pieces: { straight: 3, corner: 2, tee: 2, cross: 0.8, end: 1.2 },
    loops: 0.2,
    diagonals: 0.15,
    jitter: 2,
    bevel: 1,
    corridorWidth: { min: 2, max: 3 },
    chambers: { chance: 0.7, size: { min: 6, max: 7 }, chamfer: 1 },
    alcoves: { chance: 0.45, depth: { min: 2, max: 3 }, width: 2 },
    exitType: 'doorway',
    // The four adits' drifts in (`mines-adit`: timber, concrete, caved, the quarry cave); one left over is another threshold out to the surface.
    joins: { count: 4, type: 'doorway' },
    floorSet: 'mines-galleries',
    furnitureSet: 'mines-galleries',
    skins: { abandoned: 0.6, ransacked: 0.4 },
    wayfinding: RAILS,
    doorTrim: 'timber_frame',
    decor: {
      chance: 0.2,
      kinds: {
        timber_support: 3, timber_support_broken: 1, lantern_hook: 1, ore_vein: 1, ore_vein_glint: 0.3, water_seep: 0.6, stain: 1,
        mine_warning_sign: 0.4, root_tendrils_hanging: 0.4, distance_marker: 0.3,
      },
    },
    lore: [{ decor: 'mine_warning_sign', on: ['mass'] }],
    rooms: [
      { template: 'mine-lamp-room', chance: 1, name: 'Lamp Room', door: 'door' },
      { template: 'mine-foreman-office', chance: 1, name: "Foreman's Office", door: 'door' },
      { template: 'mines-magazine-room', chance: 0.8, name: 'Powder Magazine', door: 'door' },
    ],
    levels: [
      { link: 'mine-ladder-hole', network: 'mines-workings', shared: 'mines-workings', zone: 'junction', name: 'Ore Workings' },
      { link: 'mine-winze', network: 'mines-workings', shared: 'mines-workings', zone: ['alcove', 'tunnel'], name: 'Ore Workings' },
      { link: 'mine-winze', network: 'mines-flooded', shared: 'mines-flooded', zone: ['alcove', 'junction'], name: 'Flooded Deep' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.9 },
    containerTypes: MINE_STORES,
    containerZones: { alcove: 3, junction: 1.3, tunnel: 0.3 },
  },
  // L2 — the ore workings: big stopes off the drifts (chambers), drill faces in the dead ends, rail switches and the
  // turntable, the hoist room and crusher station; an ore pass and a ladder hole on down to the flooded deep.
  'mines-workings': {
    _void: true,
    material: 'mine-rock',
    ambience: MINE_AMBIENCE,
    grid: { cols: 5, rows: 4 },
    spacing: 12,
    nodes: { min: 12, max: 15 },
    pieces: { straight: 2, corner: 2, tee: 2, cross: 1, end: 1.4 },
    loops: 0.2,
    diagonals: 0.3,
    jitter: 2,
    bevel: 2,
    corridorWidth: { min: 2, max: 3 },
    chambers: { chance: 0.85, size: { min: 6, max: 8 }, chamfer: 2 },
    alcoves: { chance: 0.55, depth: { min: 2, max: 3 }, width: 2 },
    exitType: 'mine_ladder_up',
    // L1's ladder hole and winze and the raise's ladder hole land on three; the fourth is one more ladder up to the surface.
    joins: { count: 4, type: 'mine_ladder_up' },
    floorSet: 'mines-workings',
    furnitureSet: 'mines-workings',
    skins: { abandoned: 0.5, ransacked: 0.5 },
    wayfinding: RAILS,
    doorTrim: 'timber_frame',
    decor: {
      chance: 0.22,
      kinds: {
        ore_vein: 2.5, ore_vein_glint: 1.2, timber_support: 2, timber_support_broken: 1.5, water_seep: 1, lantern_hook: 0.5, stain: 0.8,
        mine_warning_sign: 0.3,
      },
    },
    lore: [{ decor: 'ore_vein_glint', on: ['mass'] }, { decor: 'mine_warning_sign', on: ['mass'] }],
    rooms: [{ template: 'mine-hoist-room', chance: 1, name: 'Hoist Room', door: 'door' }],
    levels: [
      { link: 'mine-ore-pass', network: 'mines-flooded', shared: 'mines-flooded', zone: ['alcove', 'junction'], name: 'Flooded Deep' },
      { link: 'mine-ladder-hole', network: 'mines-flooded', shared: 'mines-flooded', zone: 'junction', name: 'Flooded Deep' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.8 },
    containerTypes: MINE_STORES,
    containerZones: { alcove: 3, junction: 1.2, tunnel: 0.3 },
  },
  // L3 — the flooded deep: wet black rock, 3-wide drifts with standing water down their middle (`channel`), pools,
  // drowned timbers and the drowned night shift, the first crystal seams; the cage shaft's bottom (the headframe's door
  // lands here), the escapeway and the workings' ladders up (`joins`); a rope down a hole into the Motherlode.
  'mines-flooded': {
    _void: true,
    material: 'mine-wet-rock',
    ambience: MINE_AMBIENCE,
    grid: { cols: 5, rows: 4 },
    spacing: 12,
    nodes: { min: 12, max: 15 },
    pieces: { straight: 2, corner: 2, tee: 2, cross: 1, end: 1.4 },
    loops: 0.2,
    // No `jitter`: the flooded drifts are the straight links, the only ones a `channel` runs down.
    diagonals: 0.25,
    bevel: 2,
    corridorWidth: 3,
    channel: { chance: 0.75 },
    chambers: { chance: 0.7, size: { min: 6, max: 8 }, chamfer: 2 },
    alcoves: { chance: 0.45, depth: { min: 2, max: 3 }, width: 2 },
    exitType: 'mine_ladder_up',
    // L1's escapeway winze and the workings' ore pass and ladder hole land on three; the fourth climbs to the surface.
    joins: { count: 4, type: 'mine_ladder_up' },
    floorSet: 'mines-flooded',
    furnitureSet: 'mines-flooded',
    skins: { abandoned: 1 },
    doorTrim: 'timber_frame',
    decor: {
      chance: 0.22,
      kinds: {
        water_seep: 3, timber_support_broken: 2, timber_support: 0.8, ore_vein_glint: 1, ore_vein: 0.8, root_tendrils_hanging: 0.5,
        bat_roost: 0.4, stain: 1, slime_streaks: 0.6,
      },
    },
    lore: [{ decor: 'water_seep', on: ['mass'] }, { decor: 'mine_warning_sign', on: ['mass'] }],
    levels: [{ link: 'mine-rope', network: 'mines-motherlode', zone: ['alcove', 'junction'], name: 'The Motherlode' }],
    containers: { [ContainerSite.INTERIOR_WALL]: 1 },
    containerTypes: MINE_STORES,
    containerZones: { alcove: 3, junction: 1, tunnel: 0.2, channel: 0 },
  },
  // L4 — the Motherlode: a short crystal-walled approach to the geode cavern (`arena.mask`), the Motherlode heart in its
  // middle, the boss's nest at its north end, the offering ring and the crushed cage; the timber ladder back up to L3.
  // TODO(mines): the boss (Foreman Rook) is not placed; no enemy or boss exists for it yet.
  'mines-motherlode': {
    _void: true,
    material: 'mine-crystal',
    ambience: MINE_AMBIENCE,
    grid: { cols: 3, rows: 3 },
    spacing: 13,
    nodes: { min: 5, max: 6 },
    pieces: { straight: 2, corner: 2, tee: 1, cross: 0, end: 1 },
    loops: 0.1,
    diagonals: 0.3,
    jitter: 2,
    bevel: 2,
    corridorWidth: 3,
    chambers: { chance: 0.6, size: { min: 6, max: 7 }, chamfer: 2 },
    alcoves: { chance: 0.3, depth: 2, width: 2 },
    arena: { mask: GEODE, legend: { r: 'geode-rim', g: 'geode', n: 'nest' } },
    exitType: 'mine_ladder_up',
    floorSet: 'mines-motherlode',
    furnitureSet: 'mines-motherlode',
    skins: { abandoned: 1 },
    decor: {
      chance: 0.24,
      kinds: { ore_vein_glint: 3, water_seep: 1, timber_support_broken: 0.6, bat_roost: 0.3, stain: 0.5 },
    },
    lore: [{ decor: 'ore_vein_glint', on: ['mass'] }],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.3 },
    containerTypes: MINE_STORES,
    containerZones: { alcove: 3, junction: 1, tunnel: 0.2, geode: 0, nest: 0, 'geode-rim': 0.3 },
  },
};
