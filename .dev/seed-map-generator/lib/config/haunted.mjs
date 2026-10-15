// `CONFIG.networks` — the haunted gothic church (Haunted Graveyard): St. Vesper's, built by the Vesper family over
// older catacombs that broke into the family's worked-out silver mine. Four levels, each a COMPLEX network
// (lib/networks.mjs) sprawled with 45-degree hallways (`jitter`, `diagonals`, `bevel`, chamfered `chambers`):
//   L0 the church itself (the T-shaped nave `arena.mask`, candlelit halls off its transept arms, wallpapered side rooms),
//   L1 the crypt, L2 the catacombs and ossuary, L3 The Hollow (rock caves and mine timbering, the Hollow Saint's shrine).
// Several ways down between levels (`shared` + `joins`), so the levels loop into one another.

import { ContainerSite, ContainerType } from '../vocabulary.mjs';

// The nave (`n`) up from the door in the bottom wall (`entrance.side: 'south'`), the crossing (`c`) between the transept arms
// (`w` / `e`), the apse (`a`) at the far north end; corners cut at 45 degrees. The start node (the crossing's middle, `anchor`) links only east and west, so
// the halls leave through the arms' ends and the nave and apse stay whole.
const NAVE = [
  '         aaaaa         ',
  '        aaaaaaa        ',
  '       aaaaaaaaa       ',
  '       aaaaaaaaa       ',
  '      aaaaaaaaaaa      ',
  '  wwwwwccccccccceeeee  ',
  ' wwwwwwccccccccceeeeee ',
  ' wwwwwwccccccccceeeeee ',
  ' wwwwwwccccccccceeeeee ',
  ' wwwwwwccccccccceeeeee ',
  '  wwwwwccccccccceeeee  ',
  '   wwwwccccccccceeee   ',
  '      nnnnnnnnnnn      ',
  '       nnnnnnnnn       ',
  '       nnnnnnnnn       ',
  '       nnnnnnnnn       ',
  '       nnnnnnnnn       ',
  '       nnnnnnnnn       ',
];

// Iron-banded chests, crates and barrels; nothing metal down here.
// The levels' ambience (`ambience`, over `CONFIG.interiorAmbience`): the nave's bed and one-shots, then the underground's.
export const CHURCH_AMBIENCE = {
  ambientSounds: ['/audio/ambient/oneshots/church-bell-far.ogg', '/audio/ambient/oneshots/ghost-whisper.ogg', '/audio/ambient/oneshots/door-creak-far.ogg'],
  ambientBed: '/audio/ambient/loops/church-nave.ogg',
};
const UNDERGROUND_AMBIENCE = {
  ambientSounds: ['/audio/ambient/oneshots/drip.ogg', '/audio/ambient/oneshots/bones-settle.ogg', '/audio/ambient/oneshots/stone-grind.ogg', '/audio/ambient/oneshots/far-scrape.ogg'],
  ambientBed: '/audio/ambient/loops/underground.ogg',
};

const WOOD_STORES = {
  [ContainerSite.INTERIOR_WALL]: {
    [ContainerType.WOODEN_CHEST]: 1.2, [ContainerType.WOODEN_CRATE]: 0.8, [ContainerType.WOODEN_BARREL]: 0.4, [ContainerType.CARDBOARD_BOX_PILE]: 0.1,
    [ContainerType.METAL_BOX]: 0, [ContainerType.METAL_BARREL]: 0, [ContainerType.TOOLBOX]: 0.1,
  },
};

export const hauntedNetworks = {
  // L0 — the church: the nave and transept, then candlelit gothic-stone halls 2 wide winding off both arms to
  // chapels and junction chambers. Stone stairs down to the crypt in the apse.
  'haunted-church': {
    material: 'gothic-stone',
    ambience: CHURCH_AMBIENCE,
    grid: { cols: 5, rows: 3 },
    spacing: 14,
    nodes: { min: 10, max: 12 },
    pieces: { straight: 2, corner: 3, tee: 2, cross: 0.5, end: 1.5 },
    loops: 0.15,
    diagonals: 0.25,
    jitter: 2,
    bevel: 2,
    corridorWidth: 2,
    chambers: { chance: 0.7, size: { min: 6, max: 8 }, chamfer: 2 },
    alcoves: { chance: 0.3, depth: 2, width: 2 },
    arena: { node: 'start', mask: NAVE, anchor: [11, 8], seal: 3, legend: { n: 'nave', c: 'crossing', w: 'west-arm', e: 'east-arm', a: 'apse' } },
    startLinks: ['e', 'w'],
    entrance: { zone: 'nave', side: 'south' },
    floorSet: 'haunted-church',
    furnitureSet: 'haunted-church',
    floorsFromExit: true,
    skins: { haunted: 1 },
    doorTrim: 'arch_trim',
    decor: {
      chance: 0.22,
      kinds: {
        stained_glass_tall_haunted: 1.2, stained_glass_tall_haunted_shattered: 0.4, candle_sconce: 2, candle_sconce_out: 1, torch_sconce: 0.8,
        portrait_haunted: 0.8, portrait_haunted_slashed: 0.3, cobweb: 1, bat_roost: 0.5, wick_sigil: 0.3, inverted_cross: 0.2,
        wax_drip_wall: 0.4, crypt_niche: 0.3, stain: 0.5,
      },
    },
    lore: [{ decor: 'stained_glass_tall_haunted', on: ['mass'] }, { decor: 'wick_sigil', on: ['mass'] }],
    // The Vesper rooms behind doors off the halls (config/interiors/haunted.mjs).
    rooms: [
      { kind: 'haunted-gallery', chance: 1, name: 'Portrait Gallery', door: 'door' },
      { kind: 'haunted-library', chance: 1, name: 'Library', door: 'door' },
      { kind: 'haunted-dining', chance: 1, name: 'Dining Hall', door: 'door' },
      { kind: 'haunted-parlour', chance: 0.8, name: 'Parlour', door: 'door' },
      { kind: 'haunted-vestry', chance: 1, name: 'Vestry', door: 'door' },
    ],
    levels: [
      { link: 'stairs-down', network: 'haunted-crypt', shared: 'haunted-crypt', zone: 'apse', style: 'stone', name: 'Crypt' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.8 },
    containerTypes: WOOD_STORES,
    containerZones: { alcove: 3, junction: 1.2, tunnel: 0.3, nave: 0, crossing: 0, apse: 0 },
  },
  // L1 — the crypt: older stone vaults, wider chambers for the family tombs, two ways on down into the catacombs.
  'haunted-crypt': {
    _void: true,
    material: 'crypt-stone',
    ambience: UNDERGROUND_AMBIENCE,
    grid: { cols: 4, rows: 3 },
    spacing: 13,
    nodes: { min: 8, max: 11 },
    pieces: { straight: 2, corner: 3, tee: 2, cross: 1, end: 1.2 },
    loops: 0.2,
    diagonals: 0.3,
    jitter: 2,
    bevel: 2,
    corridorWidth: { min: 2, max: 3 },
    chambers: { chance: 0.9, size: { min: 6, max: 8 }, chamfer: 2 },
    alcoves: { chance: 0.5, depth: { min: 2, max: 3 }, width: 2 },
    exitType: 'stairs_up',
    joins: { count: 1, type: 'ladder_up' },
    floorSet: 'haunted-crypt',
    furnitureSet: 'haunted-crypt',
    skins: { abandoned: 1 },
    doorTrim: 'arch_trim',
    decor: {
      chance: 0.24,
      kinds: {
        crypt_niche: 3, crypt_niche_robbed: 1.5, iron_gate: 0.8, candle_sconce: 1, candle_sconce_out: 1.5, torch_sconce_out: 1,
        cobweb: 1.5, wall_chains: 0.4, wick_sigil: 0.3, stain: 1,
      },
    },
    lore: [{ decor: 'crypt_niche', on: ['mass'] }, { decor: 'iron_gate', on: ['mass'] }],
    // The Vesper family vault, behind an iron-strapped door off the galleries.
    rooms: [{ kind: 'crypt', chance: 1, name: 'Vesper Family Vault', door: 'door' }],
    levels: [
      { link: 'hole', network: 'haunted-catacombs', shared: 'haunted-catacombs', zone: 'junction', name: 'Catacombs' },
      { link: 'hole', network: 'haunted-catacombs', shared: 'haunted-catacombs', zone: ['alcove', 'tunnel'], name: 'Catacombs' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.8 },
    containerTypes: WOOD_STORES,
    containerZones: { alcove: 3, junction: 1, tunnel: 0.2 },
  },
  // L2 — the catacombs: narrow winding bone-walled galleries, many dead-end burial stubs, the Wick's ritual chambers;
  // two holes on down into The Hollow.
  'haunted-catacombs': {
    _void: true,
    material: 'ossuary-bone',
    ambience: UNDERGROUND_AMBIENCE,
    grid: { cols: 5, rows: 4 },
    spacing: 13,
    nodes: { min: 13, max: 17 },
    pieces: { straight: 2, corner: 3, tee: 2, cross: 0.8, end: 1.6 },
    loops: 0.15,
    diagonals: 0.25,
    jitter: 2,
    bevel: 1,
    corridorWidth: 2,
    chambers: { chance: 0.5, size: { min: 5, max: 7 }, chamfer: 1 },
    alcoves: { chance: 0.6, depth: { min: 2, max: 3 }, width: 2 },
    exitType: 'ladder_up',
    joins: { count: 1, type: 'ladder_up' },
    floorSet: 'haunted-catacombs',
    furnitureSet: 'haunted-catacombs',
    skins: { abandoned: 1 },
    decor: {
      chance: 0.26,
      kinds: {
        ossuary_wall: 2.5, ossuary_wall_collapsed: 0.8, crypt_niche_robbed: 1.2, candle_sconce: 0.6, candle_sconce_out: 1, torch_sconce: 0.8,
        torch_sconce_out: 0.8, wick_sigil: 1, inverted_cross: 0.4, wax_drip_wall: 0.8, wall_chains: 0.8, cobweb: 1, bat_roost: 0.4,
      },
    },
    lore: [{ decor: 'wick_sigil', on: ['mass'] }, { decor: 'ossuary_wall', on: ['mass'] }],
    // An old catacomb gallery behind a door, its dead on bone shelves.
    rooms: [{ kind: 'catacomb', chance: 0.9, name: 'Burial Gallery', door: 'door' }],
    levels: [
      { link: 'dirt-hole', network: 'the-hollow', shared: 'the-hollow', zone: 'alcove', name: 'The Hollow' },
      { link: 'dirt-hole', network: 'the-hollow', shared: 'the-hollow', zone: ['junction', 'tunnel'], name: 'The Hollow' },
    ],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
    containerTypes: WOOD_STORES,
    containerZones: { alcove: 3, junction: 1, tunnel: 0.2 },
  },
  // L3 — The Hollow: the catacombs broken through into the old Vesper silver mine. Wide rough caves 3 wide, timbered
  // galleries, the Hollow Saint's shrine blown out at the far end (`arena`).
  'the-hollow': {
    _void: true,
    material: 'mine-rock',
    ambience: UNDERGROUND_AMBIENCE,
    grid: { cols: 5, rows: 4 },
    spacing: 12,
    nodes: { min: 12, max: 16 },
    pieces: { straight: 2, corner: 2, tee: 2, cross: 1, end: 1.4 },
    loops: 0.2,
    diagonals: 0.45,
    jitter: 3,
    bevel: 3,
    corridorWidth: { min: 2, max: 3 },
    chambers: { chance: 0.8, size: { min: 6, max: 8 }, chamfer: 3 },
    alcoves: { chance: 0.4, depth: { min: 2, max: 3 }, width: 2 },
    arena: { size: { w: 17, h: 13 }, chamfer: 4, bands: [{ zone: 'shrine-rim', depth: 2 }], core: 'shrine' },
    exitType: 'ladder_up',
    joins: { count: 1, type: 'ladder_up' },
    floorSet: 'the-hollow',
    furnitureSet: 'the-hollow',
    doorTrim: 'timber_frame',
    skins: { abandoned: 1 },
    decor: {
      chance: 0.22,
      kinds: {
        timber_support: 1.5, timber_support_broken: 2, water_seep: 1.2, root_tendrils_hanging: 0.5, lantern_hook: 0.4, ore_vein: 0.6,
        ore_vein_glint: 0.3, wick_sigil: 0.4, wax_drip_wall: 0.6, bat_roost: 0.6, wall_chains: 0.3, stain: 0.8,
      },
    },
    lore: [{ decor: 'mine_warning_sign', on: ['mass'] }, { decor: 'wick_sigil', on: ['mass'] }],
    containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
    containerTypes: WOOD_STORES,
    containerZones: { alcove: 3, junction: 1, tunnel: 0.2 },
  },
};
