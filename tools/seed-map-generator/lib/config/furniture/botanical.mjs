// `CONFIG.furnitureSets` — Hollis Conservatory Gardens' interiors (config/interiors/botanical.mjs): the `greenhouse-props`
// set (staging benches, seed racks, misters, heating pipes, the tropical bed and the lily pond, the coal boiler) over
// reused `farmhouse-furniture` planter rows / potting benches / watering cans / clay pots, the `cabin-furniture` tool
// rack and the `botanical-props` palm tubs and wheelbarrow.

const times = (n, piece) => Array(n).fill(piece);
const BENCH_WRECKED = { 'staging-bench-overturned-horizontal': 0.5, 'staging-bench-collapsed-horizontal': 0.5 };
const BENCH_SKINS = { overgrown: { 'staging-bench-horizontal': 0.7, 'staging-bench-collapsed-horizontal': 0.3 }, shattered: BENCH_WRECKED };
const VERTICAL_BENCH_SKINS = {
  overgrown: { 'staging-bench-vertical': 0.7, 'staging-bench-collapsed-vertical': 0.3 },
  shattered: { 'staging-bench-overturned-vertical': 0.5, 'staging-bench-collapsed-vertical': 0.5 },
};
const PLANTER_ROW = {
  object: { 'planter-row-dead-vertical': 0.5, 'planter-row-growing-vertical': 0.3, 'planter-row-overgrown-vertical': 0.2 },
  sheet: 'farmhouse-furniture',
  skins: {
    overgrown: { 'planter-row-overgrown-vertical': 0.6, 'planter-row-growing-vertical': 0.4 },
    shattered: { 'planter-row-dead-vertical': 0.55, 'planter-row-smashed-vertical': 0.45 },
  },
};
// A palm house wing: staging benches against the back wall and in aisles, one down the side wall, the heating pipes
// along the south wall, seed racks and stacks, soil sacks, the misting pump.
const WING = [
  { object: 'staging-bench-horizontal', at: 'wall', doorColumn: 'off', skins: BENCH_SKINS },
  ...times(2, { object: 'staging-bench-horizontal', at: 'aisle', scatter: true, chance: 0.8, skins: BENCH_SKINS }),
  { object: 'staging-bench-vertical', at: 'side', chance: 0.7, skins: VERTICAL_BENCH_SKINS },
  { object: 'heating-pipes-horizontal', at: 'south', chance: 0.8, skins: { shattered: 'heating-pipes-burst-horizontal' } },
  { object: 'seed-tray-rack-horizontal', at: ['side', 'wall', 'south'], chance: 0.6, skins: { shattered: 'seed-tray-rack-empty-horizontal' } },
  { object: { 'seed-tray-stack': 0.6, 'soil-sacks': 0.4 }, at: ['side', 'south', 'open'], scatter: true, chance: 0.5, skins: { shattered: 'soil-sacks-torn' } },
  { object: 'mister-pump-drum', at: ['side', 'south'], chance: 0.4, skins: { shattered: 'mister-pump-drum-broken' } },
];

export const BOTANICAL_FURNITURE = {
  // Palm house — rotunda: the tropical bed and the lily pond under the dome (overgrown, drained once the panes went),
  // dead palms in their tubs and urn planters against the glass, hanging baskets, a shepherd's hook, the misting rig;
  // wings: the staging (`WING`), the coal boiler that heated it in the east wing.
  'botanical-palm-house': {
    seedSalt: 0xB0D0,
    sheet: 'greenhouse-props',
    zones: {
      rotunda: [
        { object: 'tropical-bed', at: 'open', skins: { overgrown: 'tropical-bed-overgrown', shattered: { 'tropical-bed-overgrown': 0.5, 'tropical-bed': 0.5 } } },
        { object: 'lily-pond', at: 'open', chance: 0.9, skins: { abandoned: { 'lily-pond': 0.5, 'lily-pond-drained': 0.5 }, shattered: 'lily-pond-drained' } },
        ...times(2, { object: 'palm-tub', sheet: 'botanical-props', at: 'side', chance: 0.8, skins: { shattered: { 'palm-tub-cracked': 0.7, 'palm-tub': 0.3 } } }),
        { object: 'urn-planter', sheet: 'botanical-props', at: ['side', 'south'], chance: 0.5, skins: { shattered: 'urn-planter-toppled' } },
        { object: 'hanging-basket-stand-horizontal', at: ['side', 'south', 'open'], chance: 0.6, skins: { shattered: 'hanging-basket-stand-toppled-horizontal' } },
        { object: 'shepherds-hook-basket', at: ['side', 'open'], chance: 0.5, skins: { shattered: 'shepherds-hook-basket-bent' } },
        { object: 'mister-standpipe', at: ['side', 'south'], chance: 0.5, skins: { shattered: 'mister-standpipe-broken' } },
      ],
      westWing: WING,
      eastWing: [
        { object: { 'coal-boiler-cold': 0.8, 'coal-boiler': 0.2 }, at: ['wall', 'side'], doorColumn: 'off' },
        ...WING,
      ],
    },
  },
  // The glasshouses: planter rows down the bed side (farmhouse), two aisles of staging benches in the middle with a
  // hanging-basket stand and a mister, the potting end's bench, seed shelf, compost bin, sacks, hose reel and pots.
  'botanical-glasshouse': {
    seedSalt: 0xB0D1,
    sheet: 'greenhouse-props',
    zones: {
      beds: [
        { ...PLANTER_ROW, at: 'side' },
        { ...PLANTER_ROW, at: 'side', chance: 0.85 },
        { ...PLANTER_ROW, at: 'aisle', chance: 0.6 },
        { object: { 'watering-can': 0.6, 'clay-pots': 0.4 }, sheet: 'farmhouse-furniture', at: ['side', 'open'], southFirst: true, chance: 0.4, skins: { shattered: { 'watering-can-tipped': 0.6, 'clay-pots': 0.4 } } },
      ],
      staging: [
        ...times(2, { object: 'staging-bench-horizontal', at: 'aisle', scatter: true, doorColumn: 'off', skins: BENCH_SKINS }),
        ...times(2, { object: 'staging-bench-horizontal', at: 'aisle', scatter: true, doorColumn: 'off', chance: 0.75, skins: BENCH_SKINS }),
        { object: 'hanging-basket-stand-horizontal', at: ['open', 'south'], chance: 0.4, skins: { shattered: 'hanging-basket-stand-toppled-horizontal' } },
        { object: 'mister-standpipe', at: ['south', 'open'], chance: 0.4, skins: { shattered: 'mister-standpipe-broken' } },
        { object: 'heating-pipes-horizontal', at: 'south', chance: 0.5, skins: { shattered: 'heating-pipes-burst-horizontal' } },
      ],
      potting: [
        { object: { 'potting-bench-dead-vertical': 0.6, 'potting-bench-vertical': 0.4 }, sheet: 'farmhouse-furniture', at: 'side', skins: { overgrown: { 'potting-bench-vertical': 0.6, 'potting-bench-dead-vertical': 0.4 }, shattered: 'potting-bench-dead-vertical' } },
        { object: 'seed-shelf-vertical', sheet: 'farmhouse-furniture', at: 'side', chance: 0.7, skins: { shattered: 'seed-shelf-looted-vertical' } },
        { object: { 'compost-bin-horizontal': 0.6, 'terracotta-pots-horizontal': 0.4 }, at: ['south', 'wall'], chance: 0.6, skins: { shattered: { 'compost-bin-burst-horizontal': 0.5, 'terracotta-pots-smashed-horizontal': 0.5 } } },
        { object: { 'soil-sacks': 0.5, 'seed-tray-stack': 0.3, 'hose-reel': 0.2 }, at: ['side', 'south', 'open'], chance: 0.6, skins: { shattered: { 'soil-sacks-torn': 0.6, 'hose-reel-unspooled-horizontal': 0.4 } } },
        { object: { 'compost-tumbler': 1 }, at: ['side', 'south'], chance: 0.3, skins: { shattered: 'compost-tumbler-tipped' } },
      ],
    },
  },
  // The potting shed: the potting bench and the tool rack beside it on the back wall, soil sacks, the compost bin, seed
  // racks, the wheelbarrow, watering cans and pots, the seed shelf.
  'botanical-potting-shed': {
    seedSalt: 0xB0D2,
    sheet: 'farmhouse-furniture',
    zones: {
      shed: [
        { id: 'bench', object: 'potting-bench-horizontal', at: 'wall', doorColumn: 'off', skins: { ransacked: 'potting-bench-dead-horizontal' } },
        { object: 'tool-rack-saws-horizontal', sheet: 'cabin-furniture', at: [{ beside: 'bench' }, 'wall'], doorColumn: 'off', chance: 0.8, skins: { ransacked: 'tool-rack-saws-empty-horizontal' } },
        { object: 'soil-sacks', sheet: 'greenhouse-props', at: ['side', 'south'], skins: { ransacked: 'soil-sacks-torn' } },
        { object: 'compost-bin-horizontal', sheet: 'greenhouse-props', at: ['south', 'wall'], chance: 0.6, skins: { ransacked: 'compost-bin-burst-horizontal' } },
        { object: 'seed-tray-rack-horizontal', sheet: 'greenhouse-props', at: ['side', 'south', 'wall'], chance: 0.8, skins: { ransacked: 'seed-tray-rack-empty-horizontal' } },
        { object: 'wheelbarrow', sheet: 'botanical-props', at: ['side', 'open'], chance: 0.8, skins: { ransacked: 'wheelbarrow-tipped' } },
        { object: { 'watering-can': 0.6, 'clay-pots': 0.4 }, at: ['side', 'open'], chance: 0.8, skins: { ransacked: { 'watering-can-tipped': 0.6, 'clay-pots': 0.4 } } },
        { object: 'seed-shelf-vertical', at: 'side', chance: 0.5, skins: { ransacked: 'seed-shelf-looted-vertical' } },
      ],
    },
  },
};
