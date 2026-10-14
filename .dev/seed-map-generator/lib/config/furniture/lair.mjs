// `CONFIG.furnitureSets` — Level 4, the boss lair (`networks['boss-lair']` / `['boss-lair-catwalk']`).

const MG_SHIELDED = { 'mg-emplacement-shielded': 0.5, 'mg-emplacement-shielded-abandoned': 0.35, 'mg-emplacement-shielded-wrecked': 0.15 };
const MG_SANDBAG = { 'mg-pintle-sandbag-horizontal': 0.5, 'mg-pintle-sandbag-abandoned-horizontal': 0.35, 'mg-pintle-sandbag-wrecked-horizontal': 0.15 };
const MG_SKINS = (weights) => ({ awakened: Object.fromEntries(Object.entries(weights).map(([k, w], i) => [k, [0.3, 0.3, 0.4][i] ?? w])) });
const TRIPWIRES = [
  { object: { 'tripwire-horizontal': 0.75, 'tripwire-triggered-horizontal': 0.25 }, at: 'across', walkable: true },
  { object: { 'tripwire-vertical': 0.75, 'tripwire-triggered-vertical': 0.25 }, at: 'across', walkable: true },
  { object: { 'tripwire-wide-horizontal': 0.75, 'tripwire-wide-triggered-horizontal': 0.25 }, at: 'across', walkable: true },
  { object: { 'tripwire-wide-vertical': 0.75, 'tripwire-wide-triggered-vertical': 0.25 }, at: 'across', walkable: true },
];

export const LAIR_FURNITURE = {
  // The doctor's messy lab ring round the pool (growing tubes, specimen tanks, cluttered desks, his workstation, the brain
  // in a jar, chalkboard and scattered research), MG emplacements and sludge plant on the arena floor, the BigBrain's
  // stalk root on the pool's north brink and its arms breaking the surface at the edge (`boss-lair-props`; the boss is
  // entity art), booby traps (tripwires across the tunnels, bear traps, shotgun traps) and growths down the tunnels.
  'boss-lair': {
    seedSalt: 0xB055F,
    sheet: 'lab-l3-props',
    clearDoorways: true,
    zones: {
      lab: [
        { object: { 'doctor-workstation-horizontal': 0.6, 'doctor-workstation-wrecked-horizontal': 0.4 }, sheet: 'boss-lair-props', at: ['wall', 'south'], scatter: true, chance: 1 },
        { object: { 'brain-jar-stand': 0.7, 'brain-jar-stand-smashed': 0.3 }, sheet: 'boss-lair-props', at: ['wall', 'side'], scatter: true, chance: 0.9 },
        { object: { 'brain-diagram-board': 0.7, 'brain-diagram-board-toppled-horizontal': 0.3 }, sheet: 'boss-lair-props', at: ['wall', 'open'], scatter: true, chance: 0.8 },
        ...[0.95, 0.8, 0.6].map((chance) => ({ object: { 'growing-tube-row-horizontal': 0.6, 'growing-tube-row-burst-horizontal': 0.4 }, at: 'wall', scatter: true, chance })),
        ...[0.8, 0.5].map((chance) => ({ object: { 'specimen-tank-large': 0.5, 'specimen-tank-large-shattered': 0.5 }, at: ['wall', 'side'], scatter: true, chance })),
        ...[0.9, 0.7, 0.5].map((chance) => ({ object: { 'research-desk-ransacked-horizontal': 0.7, 'research-desk-horizontal': 0.3 }, sheet: 'lab-office-props', at: ['wall', 'south'], scatter: true, chance })),
        ...[0.8, 0.5].map((chance) => ({ object: { 'lab-table-ransacked-horizontal': 0.6, 'lab-table-horizontal': 0.4 }, at: ['wall', 'south'], scatter: true, chance })),
        { object: { 'tank-console-smashed': 0.5, 'tank-console': 0.5 }, at: ['wall', 'side'], scatter: true, chance: 0.6 },
        { object: { 'chemical-shelf-vertical': 0.5, 'chemical-shelf-looted-vertical': 0.5 }, at: 'side', scatter: true, chance: 0.6 },
        { object: { 'specimen-tank-swallowed': 1 }, sheet: 'infection-props', at: ['wall', 'side'], scatter: true, chance: 0.5 },
        ...[0.9, 0.8, 0.7, 0.5].map((chance) => ({ object: { 'research-paper-pile': 0.5, 'research-paper-scatter-horizontal': 0.5 }, sheet: 'boss-lair-props', at: ['open', 'side', 'wall'], walkable: true, scatter: true, chance })),
      ],
      arena: [
        ...[0.9, 0.6].map((chance) => ({ object: MG_SHIELDED, skins: MG_SKINS(MG_SHIELDED), sheet: 'boss-lair-props', at: 'open', scatter: true, chance })),
        { object: MG_SANDBAG, skins: MG_SKINS(MG_SANDBAG), sheet: 'boss-lair-props', at: 'open', scatter: true, chance: 0.6 },
        ...[0.7, 0.4].map((chance) => ({ object: { 'radioactive-barrel-leaking': 0.6, 'radioactive-barrel-toppled': 0.4 }, sheet: 'power-plant-props', at: 'open', scatter: true, chance })),
        { object: { 'sludge-vat-cracked': 1 }, sheet: 'power-plant-props', at: 'open', scatter: true, chance: 0.4 },
      ],
      brink: [
        { object: 'brain-stalk-root-horizontal', sheet: 'boss-lair-props', at: { shore: 'north' }, clearDoorways: false, scatter: true, chance: 1 },
      ],
      pool: [
        ...[1, 0.9, 0.8, 0.6].map((chance) => ({ object: { 'arm-anchor-stump': 0.75, 'arm-anchor-stump-severed': 0.25 }, sheet: 'boss-lair-props', at: 'shallows', scatter: true, chance })),
        ...[0.8, 0.5].map((chance) => ({ object: { 'arm-anchor-coil-horizontal': 0.8, 'arm-anchor-coil-limp-horizontal': 0.2 }, sheet: 'boss-lair-props', at: 'shallows', scatter: true, chance })),
      ],
      junction: [
        { object: { 'bear-trap': 0.7, 'bear-trap-sprung': 0.3 }, sheet: 'boss-lair-props', at: ['open', 'side', 'wall'], walkable: true, scatter: true, chance: 0.5 },
        { object: { 'tentacle-growth-large': 0.7, 'tentacle-growth-large-withered': 0.3 }, sheet: 'infection-props', at: ['wall', 'open'], scatter: true, chance: 0.7 },
        { object: { 'pustule-cluster-horizontal': 0.6, 'pustule-cluster-burst-horizontal': 0.4 }, sheet: 'infection-props', at: ['wall', 'south'], scatter: true, chance: 0.6 },
      ],
      tunnel: [
        ...[0.7, 0.4].flatMap((chance) => TRIPWIRES.map((piece) => ({ ...piece, sheet: 'boss-lair-props', scatter: true, chance }))),
        ...[0.6, 0.35].map((chance) => ({ object: { 'bear-trap': 0.7, 'bear-trap-sprung': 0.3 }, sheet: 'boss-lair-props', at: ['side', 'wall', 'south'], walkable: true, scatter: true, chance })),
        { object: { 'shotgun-trap': 0.7, 'shotgun-trap-fired': 0.3 }, sheet: 'boss-lair-props', at: ['side', 'wall', 'south'], scatter: true, chance: 0.5 },
        ...[0.6, 0.35].map((chance) => ({ object: { 'tentacle-growth-small': 0.8, 'tentacle-growth-small-severed': 0.2 }, sheet: 'infection-props', at: ['side', 'wall', 'south'], scatter: true, chance })),
      ],
      alcove: [
        { object: { 'pustule-sac': 0.6, 'pustule-sac-burst': 0.4 }, sheet: 'infection-props', at: ['side', 'wall', 'south'], scatter: true, chance: 0.7 },
      ],
    },
  },
  'boss-lair-catwalk': {
    seedSalt: 0xB0560,
    sheet: 'power-plant-props',
    clearDoorways: true,
    zones: {
      catwalk: [
        ...[0.9, 0.6].map((chance) => ({ object: MG_SANDBAG, skins: MG_SKINS(MG_SANDBAG), sheet: 'boss-lair-props', at: ['shore', 'open'], clearDoorways: false, scatter: true, chance })),
        { object: MG_SHIELDED, skins: MG_SKINS(MG_SHIELDED), sheet: 'boss-lair-props', at: ['shore', 'open'], clearDoorways: false, scatter: true, chance: 0.4 },
        ...[0.7, 0.5, 0.4].map((chance) => ({ object: { 'supply-crate-stack-small': 0.5, 'supply-crate-stack-wide': 0.3, 'ammo-crate-single': 0.2 }, sheet: 'quonset-props', at: 'shore', clearDoorways: false, scatter: true, chance })),
        { object: 'radioactive-barrel', at: ['wall', 'side'], scatter: true, chance: 0.4 },
      ],
    },
  },
};
