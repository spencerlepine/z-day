// `CONFIG.furnitureSets` — Hollis Old City's supermarket (config/interiors/city.mjs): the `grocery-props` set (aisle
// gondolas, endcaps, checkout lanes, chest-freezer islands, wall freezers, produce bins, the deli counter, bakery racks,
// crates, U-boat carts, the baler, spills) over reused `diner-props` freezer shelving, `warehouse-props` pallet racks /
// wrapped pallets / pallet jack, `retail-props` box stacks and `street-props` shopping carts.

const times = (n, piece) => Array(n).fill(piece);
const GONDOLA = {
  object: { 'aisle-gondola-stocked-horizontal': 0.3, 'aisle-gondola-sparse-horizontal': 0.45, 'aisle-gondola-looted-horizontal': 0.25 },
  at: 'aisle', scatter: true, doorColumn: 'off',
  skins: { looted: { 'aisle-gondola-looted-horizontal': 0.5, 'aisle-gondola-sparse-horizontal': 0.25, 'aisle-gondola-toppled-horizontal': 0.25 } },
};
const SPILL = { object: { 'spilled-cans': 0.6, 'broken-jar-spill': 0.4 }, at: 'open', walkable: true, scatter: true };

export const CITY_FURNITURE = {
  'city-supermarket': {
    seedSalt: 0xC1D0,
    sheet: 'grocery-props',
    zones: {
      // By the doors: a row of checkout lanes free-standing off the front wall, the upright freezers and a bakery rack
      // along it, a stray cart or two.
      front: [
        ...times(3, { object: 'checkout-lane-vertical', at: 'open', doorColumn: 'off', skins: { looted: { 'checkout-lane-looted-vertical': 0.75, 'checkout-lane-vertical': 0.25 } } }),
        { object: 'checkout-lane-vertical', at: 'open', doorColumn: 'off', chance: 0.7, skins: { looted: 'checkout-lane-looted-vertical' } },
        ...times(2, { object: { 'wall-freezer-row': 0.5, 'wall-freezer-row-broken': 0.5 }, at: 'wall', doorColumn: 'off', chance: 0.8, skins: { looted: 'wall-freezer-row-broken' } }),
        { object: { 'bread-rack': 0.6, 'bread-rack-empty': 0.4 }, at: 'wall', doorColumn: 'off', chance: 0.6, skins: { looted: 'bread-rack-empty' } },
        { object: { 'shopping-cart-upright': 0.6, 'shopping-cart-tipped': 0.4 }, sheet: 'street-props', at: 'open', scatter: true, chance: 0.6 },
      ],
      // Down the side wall: stepped produce bins, crates of produce, milk crates.
      produce: [
        ...times(2, { object: 'produce-bin', at: 'side', skins: { abandoned: { 'produce-bin': 0.4, 'produce-bin-rotten': 0.6 }, looted: 'produce-bin-rotten' } }),
        { object: 'produce-bin', at: 'side', chance: 0.7, skins: { abandoned: { 'produce-bin': 0.4, 'produce-bin-rotten': 0.6 }, looted: 'produce-bin-rotten' } },
        { object: 'produce-crate-stack-horizontal', at: ['side', 'open'], chance: 0.6 },
        { object: 'milk-crate-stack', at: ['side', 'open'], chance: 0.5 },
        { ...SPILL, chance: { default: 0.3, looted: 0.7 } },
      ],
      // Two rows of aisle gondolas, an endcap or two, spilt stock in the aisles.
      aisles: [
        ...times(4, GONDOLA),
        ...times(2, { ...GONDOLA, chance: 0.7 }),
        ...times(2, { object: 'gondola-endcap', at: ['aisle', 'open'], chance: 0.5, skins: { looted: 'gondola-endcap-looted' } }),
        ...times(2, { ...SPILL, chance: { default: 0.4, looted: 0.8 } }),
      ],
      // Against the storeroom wall: the deli case and the bakery racks, a U-boat cart left mid-aisle.
      deli: [
        { object: 'deli-counter-horizontal', at: 'south', doorColumn: 'off', skins: { abandoned: { 'deli-counter-horizontal': 0.5, 'deli-counter-smashed-horizontal': 0.5 }, looted: 'deli-counter-smashed-horizontal' } },
        ...times(2, { object: { 'bread-rack': 0.5, 'bread-rack-empty': 0.5 }, at: 'south', chance: 0.7, skins: { looted: 'bread-rack-empty' } }),
        { object: 'stock-cart-vertical', at: ['open', 'south'], chance: 0.5, skins: { looted: { 'stock-cart-tipped-horizontal': 0.6, 'stock-cart-vertical': 0.4 } } },
      ],
      // The frozen side: chest-freezer islands, freezer shelving down the side wall.
      freezer: [
        { object: 'freezer-island-horizontal', at: ['aisle', 'open'], skins: { abandoned: { 'freezer-island-horizontal': 0.4, 'freezer-island-spoiled-horizontal': 0.6 }, looted: 'freezer-island-spoiled-horizontal' } },
        { object: 'freezer-island-horizontal', at: ['aisle', 'open'], chance: 0.7, skins: { abandoned: 'freezer-island-spoiled-horizontal', looted: 'freezer-island-spoiled-horizontal' } },
        ...times(2, { object: { 'freezer-shelf-vertical': 0.5, 'freezer-shelf-looted-vertical': 0.5 }, sheet: 'diner-props', at: 'side', chance: 0.8, skins: { looted: 'freezer-shelf-looted-vertical' } }),
        { object: 'milk-crate-stack', at: ['side', 'open'], chance: 0.4 },
      ],
      // The storeroom the manager's crew sealed: pallet racks against the partition, wrapped pallets, the baler, U-boat
      // carts, crates of stock — still stocked where the store was abandoned, stripped where it was looted.
      storeroom: [
        {
          object: { 'warehouse-rack-stocked-horizontal': 0.5, 'warehouse-rack-sparse-horizontal': 0.5 }, sheet: 'warehouse-props', at: 'wall', doorColumn: 'off',
          skins: { looted: { 'warehouse-rack-sparse-horizontal': 0.4, 'warehouse-rack-empty-horizontal': 0.4, 'warehouse-rack-toppled-horizontal': 0.2 } },
        },
        {
          object: { 'warehouse-rack-stocked-short-horizontal': 0.5, 'warehouse-rack-sparse-short-horizontal': 0.5 }, sheet: 'warehouse-props', at: 'wall', chance: 0.8,
          skins: { looted: { 'warehouse-rack-sparse-short-horizontal': 0.5, 'warehouse-rack-empty-short-horizontal': 0.5 } },
        },
        { object: 'cardboard-baler', at: 'side' },
        { object: { 'pallet-wrapped-tower': 0.7, 'pallet-wrapped-tower-torn': 0.3 }, sheet: 'warehouse-props', at: ['south', 'side', 'open'], chance: 0.8, skins: { looted: 'pallet-wrapped-tower-torn' } },
        { object: 'stock-cart-vertical', at: ['open', 'south'], chance: 0.7, skins: { looted: 'stock-cart-tipped-horizontal' } },
        { object: 'pallet-jack', sheet: 'warehouse-props', at: ['open', 'south'], chance: 0.5 },
        { object: { 'box-pallet-horizontal': 0.6, 'box-stack': 0.4 }, sheet: 'retail-props', at: ['south', 'side', 'open'], chance: 0.7 },
        { object: { 'produce-crate-stack-horizontal': 0.6, 'milk-crate-stack': 0.4 }, at: ['south', 'side', 'open'], chance: 0.6 },
      ],
    },
  },
};
