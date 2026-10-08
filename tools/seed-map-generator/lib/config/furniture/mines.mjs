// `CONFIG.furnitureSets` — Vesper Mine's levels (`CONFIG.networks`, config/mines.mjs) and its surface buildings.

// A piece tried `n` times over: one entry places one piece in its zone, and a network's tunnels are one long zone.
const times = (n, piece) => Array(n).fill(piece);
const LANTERN = { 'miner-lantern-post': 0.5, 'miner-lantern-post-out': 0.5 };
const ORE_ROCK = { 'mine-silver-vein-rock': 1, 'mine-iron-ore-rock': 0.8, 'mine-quartz-vein-rock': 0.6 };
const CRYSTAL_SMALL = { 'mine-deep-crystal-small-variation-1': 1, 'mine-deep-crystal-small-variation-2': 1 };

export const MINES_FURNITURE = {
  // L1, the upper galleries (`mine-props` carts and lanterns, `mine-camp-props`, `mine-blasting-props`): ore carts and
  // lanterns down the haulage tunnels, timber sets and crib jacks; at the junctions the lamp station, the shift board,
  // dynamite stacks, the basket hoist, a card table the shift left; dead ends are stores, cave-ins and a stretcher.
  'mines-galleries': {
    seedSalt: 0x3A21,
    sheet: 'mine-camp-props',
    zones: {
      tunnel: [
        ...[0.45, 0.3, 0.2].map((chance) => ({ object: { 'mine-cart-horizontal': 0.4, 'mine-cart-ore-horizontal': 0.6 }, sheet: 'mine-props', at: 'wall', scatter: true, chance,
          skins: { ransacked: { 'mine-cart-tipped-horizontal': 0.5, 'mine-cart-horizontal': 0.5 } } })),
        ...times(4, { object: LANTERN, sheet: 'mine-props', at: ['wall', 'side'], scatter: true, chance: 0.4 }),
        ...times(3, { object: { 'mine-timber-post-hook': 0.6, 'mine-timber-crib-jack': 0.4 }, sheet: 'mine-workings-props', at: ['side', 'wall'], scatter: true, chance: 0.35 }),
        ...times(2, { object: 'mine-danger-sign-post', sheet: 'mine-blasting-props', at: ['wall', 'side'], scatter: true, chance: 0.3 }),
        ...times(2, { object: { 'mine-rail-broken': 0.5, 'mine-rail-crossing': 0.5 }, sheet: 'mine-workings-props', at: 'open', scatter: true, chance: 0.25, walkable: true }),
        ...times(2, { object: { 'mine-lunch-pails': 0.5, 'mine-coffee-crate': 0.5 }, at: ['side', 'wall'], scatter: true, chance: 0.3 }),
      ],
      junction: [
        { id: 'lamps', object: { 'mine-lamp-rack-horizontal': 0.6, 'mine-lamp-rack-empty-horizontal': 0.4 }, at: ['wall', 'south'], scatter: true, chance: 0.6,
          skins: { ransacked: 'mine-lamp-rack-empty-horizontal' } },
        { object: { 'mine-check-tag-board': 0.6, 'mine-check-tag-board-sparse': 0.4 }, at: [{ beside: 'lamps' }, 'wall'], chance: 0.5 },
        ...times(2, { object: { 'mine-shift-board': 0.6, 'mine-shift-board-toppled-horizontal': 0.4 }, at: ['wall', 'side'], scatter: true, chance: 0.35 }),
        ...times(3, { object: { 'mine-dynamite-crate-stack-horizontal': 0.4, 'mine-dynamite-crate-pallet-horizontal': 0.3, 'mine-dynamite-crate-full': 0.3 }, sheet: 'mine-blasting-props', at: ['wall', 'side', 'south'], scatter: true, chance: 0.4,
          skins: { ransacked: { 'mine-dynamite-crate-tipped-horizontal': 0.6, 'mine-dynamite-crate-full': 0.4 } } }),
        ...times(2, { object: { 'mine-basket-hoist': 0.5, 'mine-basket-hoist-dropped': 0.5 }, at: ['wall', 'open'], scatter: true, chance: 0.3 }),
        ...times(2, { object: { 'mine-card-table-horizontal': 0.5, 'mine-card-table-overturned-horizontal': 0.5 }, at: 'open', scatter: true, chance: 0.3 }),
        ...times(2, { object: { 'mine-potbelly-stove': 0.3, 'mine-potbelly-stove-cold': 0.7 }, at: ['side', 'wall'], scatter: true, chance: 0.3 }),
        ...times(3, { object: { 'mine-cart-ore-horizontal': 0.6, 'mine-cart-horizontal': 0.4 }, sheet: 'mine-props', at: ['wall', 'open', 'south'], scatter: true, chance: 0.45 }),
        ...times(3, { object: LANTERN, sheet: 'mine-props', at: ['side', 'wall'], scatter: true, chance: 0.5 }),
        ...times(2, { object: { 'mine-dynamite-sticks-scattered-variation-1': 1, 'mine-dynamite-sticks-scattered-variation-2': 1 }, sheet: 'mine-blasting-props', at: 'open', scatter: true, chance: 0.3, walkable: true }),
      ],
      alcove: [
        { object: { 'cave-in': 0.6, 'cave-in-large-horizontal': 0.4 }, sheet: 'mine-props', at: ['wall', 'south', 'side'], chance: 0.35 },
        { object: { 'mine-powder-keg': 0.4, 'mine-powder-keg-stack': 0.3, 'mine-powder-keg-cracked': 0.3 }, sheet: 'mine-blasting-props', at: ['wall', 'side', 'south'], chance: 0.45 },
        { object: { 'mine-footlocker-pine': 0.5, 'mine-footlocker-pine-rifled': 0.5 }, at: ['side', 'wall', 'south'], chance: 0.35 },
        { object: { 'mine-first-aid-box': 0.4, 'mine-first-aid-box-opened': 0.6 }, at: ['side', 'wall'], chance: 0.3 },
        { object: 'mine-stretcher-body-horizontal', at: ['south', 'wall'], chance: 0.2 },
        { object: { 'ore-sacks': 0.5, 'timber-pile-horizontal': 0.5 }, sheet: 'mine-props', at: ['wall', 'south', 'side'], chance: 0.4 },
      ],
    },
  },
  // L2, the ore workings (`mine-workings-props`): ore-vein rocks and drill faces, the jackleg drill and drill steel, rail
  // switches and the turntable, the jaw crusher and the stamp mill in the stopes, sluices, pumps, choked raises.
  'mines-workings': {
    seedSalt: 0x3A22,
    sheet: 'mine-workings-props',
    zones: {
      tunnel: [
        ...times(4, { object: ORE_ROCK, at: ['wall', 'side'], scatter: true, chance: 0.4 }),
        ...[0.4, 0.25].map((chance) => ({ object: { 'mine-cart-ore-horizontal': 0.7, 'mine-cart-tipped-horizontal': 0.3 }, sheet: 'mine-props', at: 'wall', scatter: true, chance })),
        ...times(3, { object: { 'mine-timber-post-hook': 0.5, 'mine-timber-crib-jack': 0.5 }, at: ['side', 'wall'], scatter: true, chance: 0.35 }),
        ...times(2, { object: 'mine-pipe-valve-horizontal', at: 'wall', scatter: true, chance: 0.3 }),
        ...times(3, { object: LANTERN, sheet: 'mine-props', at: ['wall', 'side'], scatter: true, chance: 0.3 }),
        ...times(2, { object: { 'mine-rail-broken': 0.6, 'mine-rail-crossing': 0.4 }, at: 'open', scatter: true, chance: 0.3, walkable: true }),
      ],
      junction: [
        ...times(2, { object: { 'mine-jaw-crusher-horizontal': 0.5, 'mine-jaw-crusher-broken-horizontal': 0.5 }, at: ['wall', 'south', 'open'], scatter: true, chance: 0.35 }),
        { object: 'mine-stamp-mill-horizontal', at: ['wall', 'south'], scatter: true, chance: 0.3 },
        ...times(2, { object: { 'mine-rail-switch': 0.5, 'mine-rail-curve-ne': 0.25, 'mine-rail-curve-nw': 0.25 }, at: 'open', scatter: true, chance: 0.35, walkable: true }),
        { object: 'mine-rail-turntable', at: 'open', scatter: true, chance: 0.3, walkable: true },
        ...times(2, { object: { 'mine-silver-vein-rock-large': 0.5, 'mine-silver-vein-rock-horizontal': 0.5 }, at: ['wall', 'side', 'south'], scatter: true, chance: 0.5 }),
        ...times(2, { object: { 'mine-sluice-horizontal': 0.6, 'mine-sluice-broken-horizontal': 0.4 }, at: ['wall', 'south'], scatter: true, chance: 0.3 }),
        ...times(2, { object: { 'mine-hand-pump': 0.6, 'mine-chain-hoist-tripod': 0.4 }, at: ['side', 'wall'], scatter: true, chance: 0.35 }),
        ...times(2, { object: { 'mine-cage': 0.4, 'mine-cage-crashed': 0.6 }, at: ['wall', 'open'], scatter: true, chance: 0.25 }),
        ...times(2, { object: { 'mine-timber-set-horizontal': 0.5, 'mine-timber-set-broken-horizontal': 0.5 }, at: ['wall', 'south'], scatter: true, chance: 0.3 }),
        ...times(3, { object: { 'ore-pile': 0.5, 'ore-sacks': 0.5 }, sheet: 'mine-props', at: ['side', 'south', 'wall', 'open'], scatter: true, chance: 0.45 }),
      ],
      alcove: [
        { object: { 'mine-charged-rock-face-horizontal': 0.5, 'mine-blast-rubble-horizontal': 0.5 }, sheet: 'mine-blasting-props', at: ['wall', 'south'], chance: 0.55 },
        { object: { 'mine-jackleg-drill': 0.6, 'mine-drill-steel-rack-horizontal': 0.4 }, sheet: 'mine-blasting-props', at: ['side', 'wall'], chance: 0.45 },
        { object: 'mine-choked-raise', at: ['wall', 'south', 'side'], chance: 0.2 },
        { object: 'cave-in', sheet: 'mine-props', at: ['wall', 'south', 'side'], chance: 0.2 },
        { object: ORE_ROCK, at: ['side', 'wall', 'south'], chance: 0.5 },
        { object: { 'mine-plunger-detonator': 0.4, 'mine-plunger-detonator-fired': 0.3, 'mine-firing-wire-coil': 0.3 }, sheet: 'mine-blasting-props', at: ['side', 'wall', 'open'], chance: 0.35 },
      ],
    },
  },
  // L3, the flooded deep (`mine-deep-props`, `haunted-depths-props`): pools and seeps, sunk carts and drowned timbers,
  // the drowned miners, the staff gauge and the pump hose, the first crystals and fungus; stalagmites and webbed dead.
  'mines-flooded': {
    seedSalt: 0x3A23,
    sheet: 'mine-deep-props',
    zones: {
      tunnel: [
        ...times(4, { object: { 'mine-deep-seep-puddle': 1, 'mine-deep-wet-sheen': 1, 'mine-deep-runoff-puddle': 0.8 }, at: 'open', scatter: true, chance: 0.5, walkable: true }),
        ...times(3, { object: { 'mine-deep-timbers-drowned-horizontal': 0.5, 'mine-deep-cart-sunk-horizontal': 0.5 }, at: 'wall', scatter: true, chance: 0.3 }),
        ...times(3, { object: { 'mine-deep-amber-fungus-post': 0.5, 'mine-deep-dripstone-column': 0.5 }, at: ['side', 'wall'], scatter: true, chance: 0.35 }),
        ...times(3, { object: { stalagmite: 0.4, 'stalagmite-broken': 0.3, 'stalagmite-cluster-horizontal': 0.3 }, sheet: 'haunted-depths-props', at: ['wall', 'side'], scatter: true, chance: 0.35 }),
        ...times(2, { object: CRYSTAL_SMALL, at: ['side', 'wall'], scatter: true, chance: 0.3 }),
        ...times(2, { object: { 'miner-lantern-post-out': 1 }, sheet: 'mine-props', at: ['wall', 'side'], scatter: true, chance: 0.25 }),
      ],
      junction: [
        ...times(3, { object: { 'mine-deep-pool-large': 0.5, 'mine-deep-pool-horizontal': 0.5 }, at: 'open', scatter: true, chance: 0.5, walkable: true }),
        ...times(2, { object: 'mine-deep-drowned-miner-horizontal', at: ['open', 'south', 'wall'], scatter: true, chance: 0.4 }),
        { object: 'mine-deep-staff-gauge', at: ['wall', 'side'], scatter: true, chance: 0.4 },
        ...times(2, { object: 'mine-deep-hose-winze-horizontal', at: ['wall', 'open'], scatter: true, chance: 0.3, walkable: true }),
        ...times(2, { object: { 'mine-beam-pump': 0.6, 'mine-hand-pump': 0.4 }, sheet: 'mine-workings-props', at: ['wall', 'side'], scatter: true, chance: 0.3 }),
        ...times(2, { object: { 'mine-deep-crystal-medium': 0.5, 'mine-deep-crystal-boulder-horizontal': 0.3, 'mine-deep-crystal-stump': 0.2 }, at: ['side', 'wall', 'open'], scatter: true, chance: 0.4 }),
        ...times(2, { object: { 'mine-deep-giant-mushroom': 0.6, 'mine-deep-mushroom-ring-horizontal': 0.4 }, at: ['side', 'open'], scatter: true, chance: 0.4 }),
        ...times(2, { object: 'webbed-corpse-horizontal', sheet: 'haunted-depths-props', at: ['wall', 'south'], scatter: true, chance: 0.3 }),
        ...times(2, { object: { 'skulls-in-dirt-variation-1': 1, 'skulls-in-dirt-variation-2': 1 }, sheet: 'haunted-depths-props', at: 'open', scatter: true, chance: 0.35, walkable: true }),
        { object: 'mine-cage-crashed', sheet: 'mine-workings-props', at: ['wall', 'south'], scatter: true, chance: 0.3 },
      ],
      alcove: [
        { object: { 'mine-deep-pool-small': 0.5, 'mine-deep-seep-puddle': 0.5 }, at: 'open', chance: 0.5, walkable: true },
        { object: 'mine-deep-drowned-miner-horizontal', at: ['south', 'wall'], chance: 0.35 },
        { object: 'miner-skeleton-horizontal', sheet: 'mine-props', at: ['south', 'wall'], chance: 0.2 },
        { object: { 'mine-deep-crystal-large': 0.5, 'mine-deep-crystal-medium': 0.5 }, at: ['wall', 'side', 'south'], chance: 0.35 },
        { object: { 'cave-in': 0.6, 'cave-in-large-horizontal': 0.4 }, sheet: 'mine-props', at: ['wall', 'south', 'side'], chance: 0.3 },
      ],
    },
  },
  // L4, the Motherlode (`mine-deep-props`): the geode heart in the cavern's middle, the boss's nest at its north end, the
  // offering ring and the crushed cage, big crystals and dripstone round the rim.
  'mines-motherlode': {
    seedSalt: 0x3A24,
    sheet: 'mine-deep-props',
    zones: {
      geode: [
        { id: 'heart', object: 'mine-deep-motherlode-geode', at: 'open' },
        { object: 'mine-deep-offering-circle', at: 'open', scatter: true, chance: 0.9, walkable: true },
        { object: 'mine-deep-cage-crushed', at: 'open', scatter: true, chance: 0.9 },
        ...times(4, { object: { 'mine-deep-crystal-large': 0.4, 'mine-deep-crystal-medium': 0.4, 'mine-deep-crystal-boulder-horizontal': 0.2 }, at: 'open', scatter: true, chance: 0.6 }),
        ...times(4, { object: CRYSTAL_SMALL, at: 'open', scatter: true, chance: 0.6, walkable: true }),
        ...times(3, { object: { 'skulls-in-dirt-variation-1': 1, 'skulls-in-dirt-variation-3': 1, 'bone-strewn-rubble': 1 }, sheet: 'haunted-depths-props', at: 'open', scatter: true, chance: 0.6, walkable: true }),
      ],
      nest: [
        { object: 'mine-deep-boss-nest', at: ['wall', 'open'] },
        ...times(2, { object: 'mine-deep-drowned-miner-horizontal', at: ['open', 'side'], scatter: true, chance: 0.6 }),
      ],
      'geode-rim': [
        ...times(5, { object: { 'mine-deep-crystal-large': 0.4, 'mine-deep-crystal-medium': 0.4, 'mine-deep-dripstone-column': 0.2 }, at: ['side', 'wall', 'south'], scatter: true, chance: 0.6 }),
        ...times(4, { object: CRYSTAL_SMALL, at: ['side', 'wall', 'open'], scatter: true, chance: 0.6 }),
      ],
      tunnel: [
        ...times(4, { object: { 'mine-deep-crystal-medium': 0.4, 'mine-deep-crystal-stump': 0.3, 'mine-deep-crystal-small-variation-1': 0.3 }, at: ['side', 'wall'], scatter: true, chance: 0.45 }),
        ...times(2, { object: 'mine-deep-crystal-timber-set-horizontal', at: 'wall', scatter: true, chance: 0.4 }),
      ],
      junction: [
        ...times(3, { object: { 'mine-deep-crystal-large': 0.5, 'mine-deep-crystal-boulder-horizontal': 0.5 }, at: ['side', 'wall', 'open'], scatter: true, chance: 0.5 }),
        ...times(2, { object: 'mine-deep-giant-mushroom', at: ['side', 'open'], scatter: true, chance: 0.4 }),
      ],
      alcove: [{ object: { 'mine-deep-crystal-large': 0.6, 'mine-deep-crystal-medium': 0.4 }, at: ['wall', 'south', 'side'], chance: 0.5 }],
    },
  },
  // The surface plant (`CONFIG.mineSurfaceInteriors`, `mine-camp-props`): Rook's office, the assay shed, the hoist house
  // and the change house.
  'mines-surface': {
    seedSalt: 0x3A25,
    sheet: 'mine-camp-props',
    zones: {
      office: [
        { id: 'desk', object: 'mine-foreman-desk-horizontal', at: 'wall', skins: { ransacked: 'mine-foreman-desk-ransacked-horizontal' } },
        { object: { 'mine-payroll-safe': 0.5, 'mine-payroll-safe-blown': 0.5 }, at: [{ beside: 'desk' }, 'side'], chance: 0.9, skins: { ransacked: 'mine-payroll-safe-blown' } },
        { object: { 'mine-plan-table': 0.5, 'mine-plan-table-askew': 0.5 }, at: 'open', chance: 0.9 },
        { object: { 'mine-shift-board': 0.7, 'mine-shift-board-toppled-horizontal': 0.3 }, at: ['side', 'wall'], chance: 0.7 },
        { object: { 'mine-potbelly-stove': 0.4, 'mine-potbelly-stove-cold': 0.6 }, at: ['side', 'wall'], chance: 0.7 },
        { object: 'mine-coffee-crate', at: ['side', 'south'], chance: 0.5 },
      ],
      assay: [
        { id: 'bench', object: { 'mine-assay-bench-horizontal': 0.6, 'mine-assay-bench-smashed-horizontal': 0.4 }, at: 'wall', skins: { ransacked: 'mine-assay-bench-smashed-horizontal' } },
        { object: 'mine-ore-sample-shelf-horizontal', at: ['wall', 'side'], chance: 0.9 },
        { object: { 'mine-silver-vein-rock': 0.5, 'mine-quartz-vein-rock': 0.5 }, sheet: 'mine-workings-props', at: ['side', 'south'], chance: 0.6 },
        { object: { 'ore-sacks': 1 }, sheet: 'mine-props', at: ['side', 'south'], chance: 0.6 },
      ],
      hoist: [
        { object: 'mine-hoist-drum', sheet: 'mine-workings-props', at: ['wall', 'open'] },
        { object: { 'mine-cable-reel': 0.6, 'mine-wire-rope-coil': 0.4 }, sheet: 'mine-yard-props', at: ['side', 'wall', 'open'], chance: 0.8 },
        { object: 'mine-chain-hoist-tripod', sheet: 'mine-workings-props', at: ['side', 'wall'], chance: 0.6 },
        { object: { 'mine-wheel-sets': 1 }, sheet: 'mine-yard-props', at: ['side', 'south'], chance: 0.5 },
        { object: { 'mine-pipe-valve-horizontal': 1 }, sheet: 'mine-workings-props', at: 'wall', chance: 0.5 },
      ],
      change: [
        ...[1, 0.9, 0.7].map((chance) => ({ object: { 'mine-bunk-pine-vertical': 0.4, 'mine-bunk-triple-vertical': 0.4, 'mine-bunk-pine-stripped-vertical': 0.2 }, at: 'wall', chance,
          skins: { ransacked: { 'mine-bunk-pine-stripped-vertical': 0.7, 'mine-bunk-pine-vertical': 0.3 } } })),
        ...[0.9, 0.6].map((chance) => ({ object: { 'mine-lockers-pine': 0.5, 'mine-lockers-pine-looted': 0.5 }, at: ['wall', 'side'], chance,
          skins: { ransacked: 'mine-lockers-pine-looted' } })),
        ...[0.7, 0.5].map((chance) => ({ object: { 'mine-footlocker-pine': 0.5, 'mine-footlocker-pine-rifled': 0.5 }, at: ['side', 'south'], chance })),
        { object: { 'mine-card-table-horizontal': 0.6, 'mine-card-table-overturned-horizontal': 0.4 }, at: 'open', chance: 0.8 },
        { object: { 'mine-potbelly-stove': 0.4, 'mine-potbelly-stove-cold': 0.6 }, at: ['side', 'wall'], chance: 0.7 },
        { object: 'mine-lunch-pails', at: ['side', 'south'], chance: 0.5 },
      ],
    },
  },
};
