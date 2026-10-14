// `CONFIG.furnitureSets` — shanty, greenhouse, barn, barn loft, boathouse, stilt shack, mine.

export const RURAL_FURNITURE = {
  // The boathouse (`CONFIG.boathouseInteriors`): gear on the dock, the rowboat afloat in the slip (`at: 'water'`).
  boathouse: {
    seedSalt: 0xF0BA,
    sheet: 'dock-props',
    zones: {
      // The fish-cleaning table on the back wall, tackle and traps along the walls, fuel for an outboard.
      dock: [
        {
          id: 'table', object: 'fish-cleaning-table-horizontal', at: ['wall', 'side'], chance: 0.9,
          skins: {
            ransacked: { 'fish-cleaning-table-ransacked-horizontal': 0.7, 'fish-cleaning-table-horizontal': 0.3 },
            rotted: { 'fish-cleaning-table-rotted-horizontal': 0.7, 'fish-cleaning-table-ransacked-horizontal': 0.3 },
          },
        },
        {
          object: 'tackle-box', at: [{ beside: 'table' }, 'wall', 'side'], chance: 0.85,
          skins: { ransacked: { 'tackle-box-spilled': 0.7, 'tackle-box': 0.3 }, rotted: { 'tackle-box-spilled': 0.5, 'tackle-box': 0.5 } },
        },
        { object: 'crab-traps-stacked', at: ['wall', 'side'], chance: 0.6 },
        { object: 'rope-coil', at: ['side', 'wall'], chance: 0.7 },
        { object: 'bait-bucket', at: [{ beside: 'table' }, 'side', 'wall'], chance: 0.5 },
        { object: 'crab-trap', at: ['side', 'open'], chance: 0.5 },
        { object: 'gas-can', sheet: 'garage-props', at: ['side', 'wall'], chance: 0.35 },
        { object: 'battery-lantern', sheet: 'cellar-props', at: ['side', 'wall'], chance: { rotted: 0.15, default: 0.35 } },
      ],
      // The rowboat moored afloat (swamped in the ransacked / rotted skins); the woods' half-sunk wreck beside it.
      slip: [
        {
          object: 'rowboat-moored-horizontal', at: 'water', chance: { rotted: 0.5, default: 0.95 },
          skins: { ransacked: { 'rowboat-swamped-horizontal': 0.6, 'rowboat-moored-horizontal': 0.4 }, rotted: 'rowboat-swamped-horizontal' },
        },
        { object: 'rowboat-half-sunk-horizontal', sheet: 'woods-props', at: 'water', chance: { rotted: 0.75, ransacked: 0.2, default: 0 } },
      ],
    },
  },
  // The stilt shack (`CONFIG.stiltShackInteriors`): the hermit's cot by the cabin wood stove, his journal
  // open on a crate beside it (pages torn out and strewn once ransacked), bait and traps along the walls.
  'stilt-shack': {
    seedSalt: 0xF057,
    sheet: 'dock-props',
    zones: {
      room: [
        {
          id: 'bed', object: 'cot-vertical', sheet: 'bunker-props', at: ['wall', 'side'],
          skins: { ransacked: 'cot-bare-vertical', rotted: { 'cot-bare-vertical': 0.5, 'cot-vertical': 0.5 } },
        },
        {
          object: 'hermit-journal-crate', at: [{ beside: 'bed' }, 'side', 'wall'],
          skins: { ransacked: 'hermit-journal-crate-ransacked' },
        },
        { id: 'stove', object: 'wood-stove', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.9 },
        { object: 'firewood-pile', sheet: 'cabin-furniture', at: [{ beside: 'stove' }, 'side'], chance: { rotted: 0.2, default: 0.5 } },
        { object: 'bait-bucket', at: ['side', 'wall'], chance: 0.6 },
        { object: 'crab-traps-stacked', at: ['wall', 'side'], chance: 0.5 },
        {
          object: 'tackle-box', at: ['side', 'wall'], chance: 0.4,
          skins: { ransacked: 'tackle-box-spilled', rotted: { 'tackle-box-spilled': 0.5, 'tackle-box': 0.5 } },
        },
        { object: 'cans-pile', sheet: 'shanty-props', at: ['side', 'wall'], chance: 0.4 },
        { object: 'battery-lantern', sheet: 'cellar-props', at: ['side', 'wall'], chance: { rotted: 0.1, default: 0.3 } },
      ],
    },
  },
  // The barn (`CONFIG.barnInteriors` stalls / aisle / storage): the `barn-props` sheet. Down the stall row's side
  // wall a manger or water trough, then a plank stall divider, three times over — each trough fills the rows a
  // divider would take, so the dividers land 3 rows apart and split the row into stalls. Hay (square, stacked,
  // round), tack and old tractor parts on the storage side; the aisle is left clear.
  // The barn hayloft (`barnLoftInteriors`): the loft's open edge railed off along the south wall (looking
  // down onto the barn floor; snapped rails once ransacked or rotted), hay stacked along the walls, the
  // tack trunk (the loft's stash, beside the boosted wooden crates), grain sacks.
  'barn-loft': {
    seedSalt: 0xBA2D,
    sheet: 'barn-props',
    zones: {
      loft: [
        {
          id: 'rail', object: 'loft-railing-horizontal', at: 'south',
          skins: {
            ransacked: { 'loft-railing-broken-horizontal': 0.6, 'loft-railing-horizontal': 0.4 },
            rotted: { 'loft-railing-broken-horizontal': 0.8, 'loft-railing-horizontal': 0.2 },
          },
        },
        {
          object: 'loft-railing-horizontal', at: [{ beside: 'rail' }, 'south'],
          skins: {
            ransacked: { 'loft-railing-broken-horizontal': 0.6, 'loft-railing-horizontal': 0.4 },
            rotted: { 'loft-railing-broken-horizontal': 0.8, 'loft-railing-horizontal': 0.2 },
          },
        },
        { object: 'loft-railing-short-horizontal', at: 'south', chance: 0.7 },
        {
          object: 'hay-bale-stack-horizontal', at: ['wall', 'side'], chance: 0.85,
          skins: { rotted: { 'hay-bale-stack-moldy-horizontal': 0.8, 'hay-bale-stack-horizontal': 0.2 } },
        },
        { object: 'hay-bale-round', at: ['side', 'wall'], chance: 0.6, skins: { rotted: 'hay-bale-round-moldy' } },
        {
          object: 'tack-trunk', at: ['side', 'wall'], chance: 0.85,
          skins: { ransacked: 'tack-trunk-open', rotted: { 'tack-trunk-open': 0.5, 'tack-trunk': 0.5 } },
        },
        {
          object: 'hay-bale', at: ['side', 'wall'], chance: 0.7,
          skins: { ransacked: { 'hay-bale-burst': 0.6, 'hay-bale': 0.4 }, rotted: 'hay-bale-moldy' },
        },
        { object: 'grain-sacks', sheet: 'cabin-furniture', at: ['side', 'wall'], chance: 0.45 },
        {
          object: 'hay-bale', at: ['side', 'open'], chance: 0.4,
          skins: { ransacked: 'hay-bale-burst', rotted: 'hay-bale-moldy' },
        },
      ],
    },
  },
  barn: {
    seedSalt: 0xBA29,
    sheet: 'barn-props',
    zones: {
      stalls: [
        {
          object: { 'feed-trough-vertical': 0.6, 'water-trough-vertical': 0.4 }, at: 'side',
          skins: {
            ransacked: { 'feed-trough-empty-vertical': 0.6, 'water-trough-rusted-vertical': 0.4 },
            rotted: { 'water-trough-rusted-vertical': 0.6, 'feed-trough-empty-vertical': 0.4 },
          },
        },
        {
          object: { 'stall-divider-horizontal': 0.85, 'stall-divider-rotted-horizontal': 0.15 }, at: 'side',
          skins: {
            ransacked: { 'stall-divider-broken-horizontal': 0.6, 'stall-divider-horizontal': 0.4 },
            rotted: { 'stall-divider-rotted-horizontal': 0.8, 'stall-divider-broken-horizontal': 0.2 },
          },
        },
        {
          object: { 'feed-trough-vertical': 0.5, 'water-trough-vertical': 0.5 }, at: 'side',
          skins: {
            ransacked: { 'feed-trough-empty-vertical': 0.5, 'water-trough-rusted-vertical': 0.5 },
            rotted: { 'water-trough-rusted-vertical': 0.5, 'feed-trough-empty-vertical': 0.5 },
          },
        },
        {
          object: { 'stall-divider-horizontal': 0.85, 'stall-divider-rotted-horizontal': 0.15 }, at: 'side',
          skins: {
            ransacked: { 'stall-divider-broken-horizontal': 0.6, 'stall-divider-horizontal': 0.4 },
            rotted: { 'stall-divider-rotted-horizontal': 0.8, 'stall-divider-broken-horizontal': 0.2 },
          },
        },
        {
          object: { 'feed-trough-vertical': 0.6, 'water-trough-vertical': 0.4 }, at: 'side',
          skins: {
            ransacked: { 'feed-trough-empty-vertical': 0.6, 'water-trough-rusted-vertical': 0.4 },
            rotted: { 'water-trough-rusted-vertical': 0.6, 'feed-trough-empty-vertical': 0.4 },
          },
        },
        {
          object: 'hay-bale', at: ['side', 'open'], southFirst: true, chance: 0.5,
          skins: { ransacked: { 'hay-bale-burst': 0.6, 'hay-bale': 0.4 }, rotted: 'hay-bale-moldy' },
        },
      ],
      storage: [
        {
          object: 'hay-bale-round', at: ['wall', 'side'], chance: 0.85,
          skins: { rotted: 'hay-bale-round-moldy' },
        },
        {
          object: 'hay-bale-stack-horizontal', at: ['wall', 'side'], chance: 0.8,
          skins: { rotted: { 'hay-bale-stack-moldy-horizontal': 0.8, 'hay-bale-stack-horizontal': 0.2 } },
        },
        {
          object: 'hay-bale', at: ['side', 'wall'], chance: 0.7,
          skins: { ransacked: { 'hay-bale-burst': 0.5, 'hay-bale': 0.5 }, rotted: 'hay-bale-moldy' },
        },
        {
          object: 'workbench-horizontal', sheet: 'garage-props', at: 'wall', chance: 0.4,
          skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
        },
        { object: 'saddle-stand', at: 'side', chance: 0.6, skins: { ransacked: 'saddle-stand-empty' } },
        {
          object: 'tack-trunk', at: 'side', chance: 0.6,
          skins: { ransacked: 'tack-trunk-open', rotted: { 'tack-trunk-open': 0.5, 'tack-trunk': 0.5 } },
        },
        { object: 'tractor-tire', at: ['side', 'open'], southFirst: true, chance: 0.6 },
        { object: 'disc-harrow-horizontal', at: ['side', 'open'], southFirst: true, chance: 0.45 },
        { object: 'grain-sacks', sheet: 'cabin-furniture', at: ['side', 'wall'], southFirst: true, chance: 0.5 },
        { object: 'engine-block', sheet: 'garage-props', at: ['side', 'open'], southFirst: true, chance: 0.25 },
        { object: 'gas-can', sheet: 'garage-props', at: 'side', southFirst: true, chance: 0.3 },
        {
          object: 'hay-bale', at: ['side', 'open'], southFirst: true, chance: 0.4,
          skins: { ransacked: 'hay-bale-burst', rotted: 'hay-bale-moldy' },
        },
      ],
    },
  },
  // The greenhouse (`CONFIG.greenhouseInteriors` beds / aisle / benches).
  // The greenhouse's pieces live on `farmhouse-furniture`: planter rows down the side wall and one
  // free-standing in the beds, potting benches and the seed shelf along the benches' side wall.
  greenhouse: {
    seedSalt: 0xF06E,
    sheet: 'farmhouse-furniture',
    zones: {
      beds: [
        {
          object: { 'planter-row-dead-vertical': 0.5, 'planter-row-growing-vertical': 0.3, 'planter-row-overgrown-vertical': 0.2 },
          at: 'side',
          skins: {
            overgrown: { 'planter-row-overgrown-vertical': 0.6, 'planter-row-growing-vertical': 0.4 },
            shattered: { 'planter-row-dead-vertical': 0.55, 'planter-row-smashed-vertical': 0.45 },
          },
        },
        {
          object: { 'planter-row-dead-vertical': 0.5, 'planter-row-growing-vertical': 0.3, 'planter-row-overgrown-vertical': 0.2 },
          at: 'side', chance: 0.85,
          skins: {
            overgrown: { 'planter-row-overgrown-vertical': 0.6, 'planter-row-growing-vertical': 0.4 },
            shattered: { 'planter-row-dead-vertical': 0.55, 'planter-row-smashed-vertical': 0.45 },
          },
        },
        {
          object: { 'planter-row-dead-vertical': 0.5, 'planter-row-growing-vertical': 0.3, 'planter-row-overgrown-vertical': 0.2 },
          at: 'aisle', chance: 0.8,
          skins: {
            overgrown: { 'planter-row-overgrown-vertical': 0.6, 'planter-row-growing-vertical': 0.4 },
            shattered: { 'planter-row-smashed-vertical': 0.6, 'planter-row-dead-vertical': 0.4 },
          },
        },
        {
          object: { 'watering-can': 0.6, 'clay-pots': 0.4 }, at: ['side', 'open'], southFirst: true, chance: 0.4,
          skins: { shattered: { 'watering-can-tipped': 0.6, 'clay-pots': 0.4 } },
        },
      ],
      aisle: [
        { object: 'watering-can', at: 'open', southFirst: true, chance: { shattered: 0, default: 0.2 } },
      ],
      benches: [
        {
          object: { 'potting-bench-dead-vertical': 0.6, 'potting-bench-vertical': 0.4 }, at: 'side',
          skins: { overgrown: { 'potting-bench-vertical': 0.6, 'potting-bench-dead-vertical': 0.4 }, shattered: 'potting-bench-dead-vertical' },
        },
        {
          object: 'seed-shelf-vertical', at: 'side', chance: 0.8,
          skins: { abandoned: { 'seed-shelf-looted-vertical': 0.5, 'seed-shelf-vertical': 0.5 }, shattered: 'seed-shelf-looted-vertical' },
        },
        {
          object: { 'potting-bench-dead-horizontal': 0.6, 'potting-bench-horizontal': 0.4 }, at: 'wall', chance: 0.6,
          skins: { overgrown: { 'potting-bench-horizontal': 0.6, 'potting-bench-dead-horizontal': 0.4 }, shattered: 'potting-bench-dead-horizontal' },
        },
        {
          object: { 'potting-bench-dead-vertical': 0.6, 'potting-bench-vertical': 0.4 }, at: 'side', chance: 0.5,
          skins: { overgrown: { 'potting-bench-vertical': 0.6, 'potting-bench-dead-vertical': 0.4 }, shattered: 'potting-bench-dead-vertical' },
        },
        { object: 'watering-can', at: ['side', 'open'], southFirst: true, chance: 0.7, skins: { shattered: 'watering-can-tipped' } },
        { object: 'clay-pots', at: ['side', 'open'], southFirst: true, chance: 0.5 },
        { object: 'grain-sacks', sheet: 'cabin-furniture', at: ['side', 'wall'], southFirst: true, chance: 0.35 },
      ],
    },
  },
  // The scrap shanty (`CONFIG.shantyInteriors`): a bedroll on the dirt, the burn barrel, a trash pile.
  // `shanty-props`: the barrel still lit (gone cold when ransacked), a milk-crate seat, a heap of
  // scavenged cans, a duffel by the bedroll (rifled when ransacked, the bag slashed open).
  shanty: {
    seedSalt: 0xF0F7,
    sheet: 'bunker-props',
    zones: {
      room: [
        { id: 'bed', object: 'sleeping-bag-vertical', at: ['wall', 'side'], chance: { ransacked: 0, default: 1 } },
        { id: 'bed', object: 'sleeping-bag-torn-vertical', sheet: 'shanty-props', at: ['wall', 'side'], chance: { ransacked: 1, default: 0 } },
        {
          id: 'barrel', object: 'burn-barrel-lit', sheet: 'shanty-props', at: ['open', 'side'],
          skins: { ransacked: 'burn-barrel-cold' },
        },
        {
          object: 'duffel-bag', sheet: 'shanty-props', at: [{ beside: 'bed' }, 'side', 'wall'], chance: 0.6,
          skins: { ransacked: 'duffel-bag-rifled' },
        },
        { object: 'milk-crate-seat', sheet: 'shanty-props', at: ['side', 'wall'], chance: { ransacked: 0.3, default: 0.55 } },
        { object: 'cans-pile', sheet: 'shanty-props', at: ['side', 'wall'], chance: 0.45 },
        {
          object: { 'trash-bag-pile-variation-1': 1, 'trash-bag-pile-variation-2': 1 }, sheet: 'junk', at: ['side', 'wall'],
          chance: { ransacked: 0.6, default: 0.2 },
        },
      ],
    },
  },
  // The woods' old mine (`networks.mine`, `networks['mine-deep']`), from the `mine-props` sheet. The tunnels (2-3 wide)
  // take only 1-deep pieces against a wall: ore carts along the north wall or a side wall, lantern posts, a tool
  // rack, tools leaning. The junctions are the working faces: carts (ore-filled, tipped when ransacked), ore heaps
  // and sacks, timber piles, a rail-end buffer stop, the tool rack, a dynamite crate. The dead-end alcoves are
  // stores and cave-ins — a cave-in only ever in an alcove (and the placer keeps the floor one region), so it never
  // seals a tunnel. Abandoned: left as the shift walked out; ransacked: carts tipped, racks picked over, crates
  // pried open, lanterns out. The deep gallery is more caved in: more cave-ins, skeletons, ore, fewer lanterns lit.
  mine: {
    seedSalt: 0x3A1E,
    sheet: 'mine-props',
    zones: {
      tunnel: [
        ...[0.4, 0.2].map((chance) => ({
          object: { 'mine-cart-horizontal': 0.5, 'mine-cart-ore-horizontal': 0.5 }, at: 'wall', scatter: true, chance,
          skins: { ransacked: { 'mine-cart-tipped-horizontal': 0.5, 'mine-cart-horizontal': 0.5 } },
        })),
        { object: { 'mine-cart-vertical': 0.5, 'mine-cart-ore-vertical': 0.5 }, at: 'side', scatter: true, chance: 0.25 },
        ...[0.5, 0.35, 0.2].map((chance) => ({
          object: 'miner-lantern-post', at: ['wall', 'side'], scatter: true, chance,
          skins: { abandoned: { 'miner-lantern-post': 0.6, 'miner-lantern-post-out': 0.4 }, ransacked: { 'miner-lantern-post-out': 0.8, 'miner-lantern-post': 0.2 } },
        })),
        { object: 'pickaxe-leaning', at: ['wall', 'side'], scatter: true, chance: 0.3 },
        { object: 'timber-pile-horizontal', at: 'wall', scatter: true, chance: 0.25, skins: { ransacked: { 'timber-pile-scattered-horizontal': 0.6, 'timber-pile-horizontal': 0.4 } } },
      ],
      junction: [
        ...[0.8, 0.45].map((chance) => ({
          object: { 'mine-cart-ore-horizontal': 0.6, 'mine-cart-horizontal': 0.4 }, at: ['wall', 'open', 'south'], scatter: true, chance,
          skins: { ransacked: { 'mine-cart-tipped-horizontal': 0.55, 'mine-cart-horizontal': 0.25, 'mine-cart-ore-horizontal': 0.2 } },
        })),
        { object: 'rail-buffer-stop', at: ['wall', 'south', 'side'], scatter: true, chance: 0.4, skins: { ransacked: { 'rail-buffer-stop-broken': 0.6, 'rail-buffer-stop': 0.4 } } },
        { object: 'pickaxe-rack-horizontal', at: ['wall', 'south'], scatter: true, chance: 0.6, skins: { ransacked: { 'pickaxe-rack-picked-over-horizontal': 0.8, 'pickaxe-rack-horizontal': 0.2 } } },
        ...[0.6, 0.35].map((chance) => ({
          object: { 'ore-pile': 0.5, 'ore-sacks': 0.5 }, at: ['side', 'south', 'wall', 'open'], scatter: true, chance,
        })),
        { object: 'timber-pile-horizontal', at: ['wall', 'south'], scatter: true, chance: 0.5, skins: { ransacked: { 'timber-pile-scattered-horizontal': 0.6, 'timber-pile-horizontal': 0.4 } } },
        {
          object: 'miner-lantern-post', at: ['side', 'wall'], scatter: true, chance: 0.6,
          skins: { abandoned: { 'miner-lantern-post': 0.7, 'miner-lantern-post-out': 0.3 }, ransacked: { 'miner-lantern-post-out': 0.7, 'miner-lantern-post': 0.3 } },
        },
        { object: 'battery-lantern', sheet: 'cellar-props', at: ['side', 'south', 'open'], scatter: true, chance: { ransacked: 0.25, default: 0.15 } },
        { object: 'dynamite-crate', at: ['side', 'south', 'wall'], scatter: true, chance: 0.3, skins: { ransacked: { 'dynamite-crate-opened': 0.75, 'dynamite-crate': 0.25 } } },
      ],
      alcove: [
        { object: { 'cave-in': 0.65, 'cave-in-large-horizontal': 0.35 }, at: ['wall', 'south', 'side'], chance: 0.35 },
        ...[0.55, 0.3].map((chance) => ({
          object: 'dynamite-crate', at: ['wall', 'side', 'south'], chance,
          skins: { ransacked: { 'dynamite-crate-opened': 0.75, 'dynamite-crate': 0.25 } },
        })),
        { object: 'timber-pile-horizontal', at: ['wall', 'south'], chance: 0.45, skins: { ransacked: { 'timber-pile-scattered-horizontal': 0.6, 'timber-pile-horizontal': 0.4 } } },
        { object: { 'ore-sacks': 0.6, 'ore-pile': 0.4 }, at: ['side', 'south', 'wall'], chance: 0.45 },
        { object: 'pickaxe-leaning', at: ['side', 'wall'], chance: 0.3 },
        { object: 'miner-skeleton-horizontal', at: ['south', 'wall'], chance: { ransacked: 0.15, default: 0.08 } },
      ],
    },
  },
  'mine-deep': {
    seedSalt: 0x3A1F,
    sheet: 'mine-props',
    zones: {
      tunnel: [
        { object: { 'mine-cart-ore-horizontal': 0.5, 'mine-cart-tipped-horizontal': 0.5 }, at: 'wall', scatter: true, chance: 0.35 },
        { object: { 'mine-cart-ore-vertical': 0.6, 'mine-cart-vertical': 0.4 }, at: 'side', scatter: true, chance: 0.2 },
        ...[0.35, 0.2].map((chance) => ({
          object: 'miner-lantern-post-out', at: ['wall', 'side'], scatter: true, chance,
          skins: { abandoned: { 'miner-lantern-post-out': 0.7, 'miner-lantern-post': 0.3 } },
        })),
        { object: 'timber-pile-scattered-horizontal', at: 'wall', scatter: true, chance: 0.3 },
        { object: { 'ore-pile': 0.6, 'ore-sacks': 0.4 }, at: ['wall', 'side'], scatter: true, chance: 0.3 },
        { object: { 'rock-medium-variation-1': 1, 'rock-medium-variation-2': 1, 'rock-medium-variation-3': 1 }, sheet: 'boulders', at: ['wall', 'side'], scatter: true, chance: 0.3 },
      ],
      junction: [
        { object: { 'cave-in': 0.7, 'cave-in-large-horizontal': 0.3 }, at: ['wall', 'south'], scatter: true, chance: 0.35 },
        ...[0.75, 0.4].map((chance) => ({
          object: { 'mine-cart-ore-horizontal': 0.55, 'mine-cart-tipped-horizontal': 0.45 }, at: ['wall', 'open', 'south'], scatter: true, chance,
        })),
        ...[0.7, 0.45, 0.25].map((chance) => ({
          object: { 'ore-pile': 0.6, 'ore-sacks': 0.4 }, at: ['side', 'south', 'wall', 'open'], scatter: true, chance,
        })),
        { object: 'rail-buffer-stop', at: ['wall', 'south', 'side'], scatter: true, chance: 0.35, skins: { ransacked: 'rail-buffer-stop-broken', abandoned: { 'rail-buffer-stop-broken': 0.5, 'rail-buffer-stop': 0.5 } } },
        { object: 'pickaxe-rack-picked-over-horizontal', at: ['wall', 'south'], scatter: true, chance: 0.4 },
        { object: 'timber-pile-scattered-horizontal', at: ['wall', 'south'], scatter: true, chance: 0.45 },
        { object: 'miner-lantern-post-out', at: ['side', 'wall'], scatter: true, chance: 0.45, skins: { abandoned: { 'miner-lantern-post-out': 0.6, 'miner-lantern-post': 0.4 } } },
        { object: 'miner-skeleton-horizontal', at: ['south', 'open', 'wall'], scatter: true, chance: 0.3 },
        { object: 'dynamite-crate-opened', at: ['side', 'south', 'wall'], scatter: true, chance: 0.3, skins: { abandoned: { 'dynamite-crate': 0.5, 'dynamite-crate-opened': 0.5 } } },
        { object: { 'rock-cluster-2-variation-1': 1, 'rock-cluster-2-variation-2': 1 }, sheet: 'boulders', at: ['side', 'south', 'wall'], scatter: true, chance: 0.3 },
      ],
      alcove: [
        ...[0.7, 0.35].map((chance) => ({
          object: { 'cave-in': 0.55, 'cave-in-large-horizontal': 0.45 }, at: ['wall', 'south', 'side'], chance,
        })),
        { object: 'miner-skeleton-horizontal', at: ['south', 'wall'], chance: 0.35 },
        { object: 'skeleton-slumped', sheet: 'bunker-props', at: ['wall', 'side'], chance: 0.25 },
        { object: { 'ore-sacks': 0.5, 'ore-pile': 0.5 }, at: ['side', 'south', 'wall'], chance: 0.5 },
        { object: 'dynamite-crate', at: ['wall', 'side', 'south'], chance: 0.35, skins: { ransacked: { 'dynamite-crate-opened': 0.75, 'dynamite-crate': 0.25 } } },
        { object: 'timber-pile-scattered-horizontal', at: ['wall', 'south'], chance: 0.3 },
      ],
    },
  },
};
