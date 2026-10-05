// `CONFIG.furnitureSets` — houses, farmhouse, trailer, cabin, ranger station, basement.

export const RESIDENTIAL_FURNITURE = {
  house: {
    seedSalt: 0xF0E1,
    sheet: 'house-furniture',
    zones: {
      living: [
        {
          id: 'couch', object: 'couch-horizontal', at: 'wall',
          skins: { ransacked: { 'couch-overturned-horizontal': 0.6, 'couch-horizontal': 0.4 } },
        },
        {
          object: 'coffee-table-horizontal', at: { front: 'couch', gap: 1 }, chance: 0.8,
          skins: { ransacked: { 'coffee-table-overturned-horizontal': 0.6, 'coffee-table-horizontal': 0.4 } },
        },
        {
          object: 'crt-tv-stand-horizontal', at: ['wall', 'open'],
          skins: { ransacked: { 'crt-tv-stand-empty-horizontal': 0.7, 'crt-tv-stand-horizontal': 0.3 } },
        },
        { object: 'crt-tv-smashed', at: 'open', chance: { ransacked: 0.6, default: 0 } },
        {
          object: 'bookshelf', at: 'wall', chance: 0.45,
          skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, 'bookshelf': 0.2 } },
        },
      ],
      bedroom: [
        {
          id: 'bed', object: 'double-bed-vertical', at: 'wall',
          skins: { ransacked: 'double-bed-ransacked-vertical' },
        },
        { object: 'nightstand', at: { beside: 'bed' }, chance: 0.8 },
        {
          object: 'dresser-horizontal', at: 'wall',
          skins: { ransacked: { 'dresser-ransacked-horizontal': 0.6, 'dresser-overturned-horizontal': 0.4 } },
        },
        {
          object: 'bookshelf', at: 'wall', chance: 0.3,
          skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, 'bookshelf': 0.2 } },
        },
      ],
      // One counter run along the wall: the pieces share a row and stand flush in scan order.
      kitchen: [
        {
          object: { fridge: 0.75, 'fridge-open-broken': 0.25 }, at: 'wall',
          skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
        },
        { object: 'kitchen-counter-sink-horizontal', at: 'wall' },
        { object: 'stove', at: 'wall' },
        { object: 'kitchen-counter-horizontal', at: 'wall', chance: 0.7 },
      ],
      // Bathrooms are small: a tub most times, else room for the toilet and sink both.
      bathroom: [
        { object: 'bathtub-horizontal', at: 'wall', chance: 0.7 },
        { object: 'toilet', at: 'wall' },
        { object: 'bathroom-sink', at: 'wall' },
      ],
    },
  },
  // The two-story house's upstairs (`CONFIG.houseUpstairsInteriors`): the house bed, nightstand,
  // dresser, bookshelf and bathroom, plus the `house-upstairs-props` kid bedroom and landing pieces.
  // The landing's stair well is kept clear by `closed`; its other pieces hug the walls.
  'house-upstairs': {
    seedSalt: 0xF0E2,
    sheet: 'house-upstairs-props',
    zones: {
      bedroom: [
        {
          id: 'bed', object: 'double-bed-vertical', sheet: 'house-furniture', at: 'wall',
          skins: { ransacked: 'double-bed-ransacked-vertical' },
        },
        { object: 'nightstand', sheet: 'house-furniture', at: { beside: 'bed' }, chance: 0.8 },
        {
          object: 'dresser-horizontal', sheet: 'house-furniture', at: ['wall', 'side'],
          skins: { ransacked: { 'dresser-ransacked-horizontal': 0.6, 'dresser-overturned-horizontal': 0.4 } },
        },
        {
          object: 'bookshelf', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.3,
          skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, bookshelf: 0.2 } },
        },
        {
          object: 'laundry-hamper', at: ['side', 'wall'], chance: 0.35,
          skins: { ransacked: { 'laundry-hamper-tipped': 0.7, 'laundry-hamper': 0.3 } },
        },
      ],
      kids: [
        {
          id: 'bed', object: 'kid-bed-vertical', at: ['wall', 'side'],
          skins: { ransacked: 'kid-bed-ransacked-vertical' },
        },
        {
          object: { 'toy-chest': 0.6, 'toy-chest-open': 0.4 }, at: [{ beside: 'bed' }, 'wall', 'side'], chance: 0.85,
          skins: { ransacked: { 'toy-chest-ransacked': 0.6, 'toy-chest-open': 0.4 } },
        },
        {
          object: 'kid-desk-horizontal', at: 'wall', chance: 0.6,
          skins: { ransacked: { 'kid-desk-ransacked-horizontal': 0.75, 'kid-desk-horizontal': 0.25 } },
        },
        {
          object: 'rocking-horse', at: ['side', 'open'], chance: 0.45,
          skins: { ransacked: { 'rocking-horse-toppled': 0.7, 'rocking-horse': 0.3 } },
        },
        { object: 'toy-pile', at: ['open', 'side', 'wall'], chance: { ransacked: 0.8, default: 0.45 } },
        {
          object: 'bookshelf', sheet: 'house-furniture', at: ['side', 'wall'], chance: 0.25,
          skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, bookshelf: 0.2 } },
        },
      ],
      // The attic ladder down from its ceiling hatch, a linen cupboard, the hall table, a hamper.
      landing: [
        {
          object: 'attic-ladder', at: ['wall', 'side'], chance: 0.6,
          skins: { ransacked: { 'attic-ladder-broken': 0.6, 'attic-ladder': 0.4 }, boarded: { 'attic-ladder-broken': 0.3, 'attic-ladder': 0.7 } },
        },
        {
          object: 'linen-cabinet', at: ['side', 'wall'], chance: 0.6,
          skins: { ransacked: { 'linen-cabinet-ransacked': 0.75, 'linen-cabinet': 0.25 } },
        },
        {
          object: 'hall-table', at: ['side', 'wall'], chance: 0.55,
          skins: { ransacked: { 'hall-table-toppled': 0.65, 'hall-table': 0.35 } },
        },
        {
          object: 'laundry-hamper', at: ['side', 'wall'], chance: 0.25,
          skins: { ransacked: { 'laundry-hamper-tipped': 0.7, 'laundry-hamper': 0.3 } },
        },
      ],
      bathroom: [
        { object: 'bathtub-horizontal', sheet: 'house-furniture', at: 'wall', chance: 0.7 },
        { object: 'toilet', sheet: 'house-furniture', at: ['wall', 'side'] },
        { object: 'bathroom-sink', sheet: 'house-furniture', at: ['wall', 'side'] },
        {
          object: 'laundry-hamper', at: ['side', 'wall'], chance: 0.3,
          skins: { ransacked: { 'laundry-hamper-tipped': 0.7, 'laundry-hamper': 0.3 } },
        },
      ],
    },
  },
  // The farmhouse (`CONFIG.farmhouseInteriors`): the house bed, kitchen run and bath, the cabin's wood
  // stove and cupboard, the cellar's preserve-jar shelf as the kitchen's canning shelf; the living room
  // is a dining room round the big table.
  farmhouse: {
    seedSalt: 0xF0E5,
    sheet: 'house-furniture',
    zones: {
      living: [
        {
          object: 'farmhouse-table-horizontal', sheet: 'farmhouse-furniture', at: ['open', 'aisle', 'wall'],
          skins: { ransacked: { 'farmhouse-table-overturned-horizontal': 0.6, 'farmhouse-table-horizontal': 0.4 } },
        },
        { id: 'stove', object: 'wood-stove', sheet: 'cabin-furniture', at: 'wall' },
        { object: 'firewood-pile', sheet: 'cabin-furniture', at: { beside: 'stove' }, chance: 0.6 },
        {
          object: 'couch-horizontal', at: 'wall', chance: 0.6,
          skins: { ransacked: { 'couch-overturned-horizontal': 0.6, 'couch-horizontal': 0.4 } },
        },
        {
          object: 'crt-tv-stand-horizontal', at: 'wall', chance: 0.35,
          skins: { ransacked: { 'crt-tv-stand-empty-horizontal': 0.7, 'crt-tv-stand-horizontal': 0.3 } },
        },
        {
          object: 'bookshelf', at: 'wall', chance: 0.35,
          skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, 'bookshelf': 0.2 } },
        },
      ],
      bedroom: [
        {
          id: 'bed', object: 'double-bed-vertical', at: 'wall',
          skins: { ransacked: 'double-bed-ransacked-vertical' },
        },
        { object: 'nightstand', at: { beside: 'bed' }, chance: 0.7 },
        {
          object: 'wood-cabinet', sheet: 'cabin-furniture', at: 'wall',
          skins: { ransacked: { 'wood-cabinet-ransacked': 0.7, 'wood-cabinet': 0.3 } },
        },
      ],
      // The counter run along the wall, then the canning shelf down a side wall and the pantry shelf.
      kitchen: [
        {
          object: { fridge: 0.6, 'fridge-open-broken': 0.4 }, at: 'wall',
          skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
        },
        { object: 'kitchen-counter-sink-horizontal', at: 'wall' },
        { object: 'stove', at: 'wall' },
        { object: 'preserve-shelf-vertical', sheet: 'cellar-props', at: ['side', 'wall'], chance: 0.85 },
        {
          object: 'pantry-shelf', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.6,
          skins: { ransacked: 'pantry-shelf-looted' },
        },
      ],
      bathroom: [
        { object: 'bathtub-horizontal', at: 'wall', chance: 0.6 },
        { object: 'toilet', at: 'wall' },
        { object: 'bathroom-sink', at: 'wall' },
      ],
    },
  },
  // The trailer's strip (`CONFIG.trailerInteriors`): kitchenette, living, bed — the `trailer-furniture`
  // sheet plus the house sink counter and stove. `rusted` swaps in the broken / ransacked pieces.
  trailer: {
    seedSalt: 0xF0E2,
    sheet: 'trailer-furniture',
    zones: {
      // One kitchenette run along the north wall, flush in scan order.
      kitchen: [
        { object: 'mini-fridge', at: 'wall', skins: { rusted: { 'mini-fridge-open': 0.6, 'mini-fridge': 0.4 } } },
        { object: 'kitchenette-counter-horizontal', at: 'wall' },
        { object: 'kitchen-counter-sink-horizontal', sheet: 'house-furniture', at: 'wall', chance: 0.6 },
        { object: 'stove', sheet: 'house-furniture', at: 'wall', chance: 0.5 },
      ],
      // Either side of the front door: the box TV on its cabinet, the fold-down table.
      living: [
        {
          object: 'counter-box-tv-horizontal', at: ['wall', 'open'],
          skins: { rusted: { 'counter-box-tv-smashed-horizontal': 0.6, 'counter-box-tv-horizontal': 0.4 } },
        },
        {
          object: 'fold-down-table-horizontal', at: 'wall',
          skins: { rusted: { 'fold-down-table-collapsed-horizontal': 0.5, 'fold-down-table-horizontal': 0.5 } },
        },
      ],
      bedroom: [
        { id: 'bed', object: 'narrow-bed-vertical', at: 'wall', skins: { rusted: { 'narrow-bed-ransacked-vertical': 0.7, 'narrow-bed-vertical': 0.3 } } },
        {
          object: 'plastic-cabinet', at: [{ beside: 'bed' }, 'wall'], chance: 0.85,
          skins: { rusted: { 'plastic-cabinet-ransacked': 0.6, 'plastic-cabinet': 0.4 } },
        },
        { object: 'plastic-cabinet', at: 'wall', chance: 0.35, skins: { rusted: 'plastic-cabinet-ransacked' } },
      ],
    },
  },
  // The log cabin (`CONFIG.cabinInteriors`): main room, tiny bedroom, pantry nook.
  cabin: {
    seedSalt: 0xF0E3,
    sheet: 'cabin-furniture',
    zones: {
      living: [
        { id: 'stove', object: 'wood-stove', at: 'wall' },
        { object: 'firewood-pile', at: [{ beside: 'stove' }, 'wall'], chance: 0.85 },
        { object: 'single-bed-vertical', at: 'wall', skins: { ransacked: 'single-bed-ransacked-vertical' } },
        {
          object: 'table-chairs', at: 'open',
          skins: { ransacked: { 'table-chairs-overturned': 0.7, 'table-chairs': 0.3 } },
        },
        { object: 'record-player-stand', at: ['wall', 'open'] },
        { object: 'rifle-rack', at: 'wall', chance: 0.7 },
        {
          object: 'bookshelf', sheet: 'house-furniture', at: 'wall', chance: 0.3,
          skins: { ransacked: { 'bookshelf-sparse': 0.5, 'bookshelf-toppled-horizontal': 0.3, 'bookshelf': 0.2 } },
        },
      ],
      // 3x4: the bed and a cupboard along the north wall, the pier-gap rows left clear.
      bedroom: [
        { object: 'single-bed-vertical', at: 'wall', skins: { ransacked: 'single-bed-ransacked-vertical' } },
        {
          object: 'wood-cabinet', at: 'wall',
          skins: { ransacked: { 'wood-cabinet-ransacked': 0.7, 'wood-cabinet': 0.3 } },
        },
      ],
      // Two wall cells beside the partition doorway: the pantry shelf, then a cupboard or sacks.
      pantry: [
        { object: 'pantry-shelf', at: 'wall', skins: { ransacked: 'pantry-shelf-looted' } },
        {
          object: { 'wood-cabinet': 0.6, 'grain-sacks': 0.4 }, at: 'wall',
          skins: { ransacked: { 'wood-cabinet-ransacked': 0.6, 'grain-sacks': 0.4 } },
        },
      ],
      // The side shed (`cabin-shed` floorplan): the workbench under the pegboard, the saw rack,
      // firewood and the chopping block, yard junk down the side walls.
      shed: [
        {
          object: 'workbench-horizontal', sheet: 'garage-props', at: 'wall',
          skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
        },
        {
          object: 'tool-rack-saws-horizontal', at: 'wall', chance: 0.8,
          skins: { ransacked: { 'tool-rack-saws-empty-horizontal': 0.7, 'tool-rack-saws-horizontal': 0.3 } },
        },
        { object: 'firewood-stack-horizontal', sheet: 'woods-props', at: ['wall', 'side'] },
        { object: 'chopping-block-axe', sheet: 'woods-props', at: ['open', 'side'], chance: 0.8 },
        { object: 'oil-drum-rusty', sheet: 'industrial-props', at: 'side', southFirst: true, chance: 0.5 },
        { object: 'gas-can', sheet: 'garage-props', at: 'side', southFirst: true, chance: 0.4 },
      ],
    },
  },
  // The ranger station (`CONFIG.rangerInteriors`): the office's radio and logbook desks under the
  // trail map, filing cabinets and the gun locker; the bunk room's bunk beds; the lookout storage's
  // shelving and fuel. The logbook is art only (objects have no readable interaction).
  'ranger-station': {
    seedSalt: 0xF0E9,
    sheet: 'station-furniture',
    zones: {
      office: [
        {
          id: 'desk', object: 'ranger-desk-radio-horizontal', at: 'wall',
          skins: { ransacked: { 'ranger-desk-radio-smashed-horizontal': 0.7, 'ranger-desk-radio-horizontal': 0.3 } },
        },
        {
          id: 'logbook', object: 'ranger-desk-logbook-horizontal', at: [{ beside: 'desk' }, 'wall'],
          skins: { ransacked: { 'ranger-desk-logbook-ransacked-horizontal': 0.75, 'ranger-desk-logbook-horizontal': 0.25 } },
        },
        { object: 'wood-chair', sheet: 'cabin-furniture', at: 'open', chance: 0.6 },
        {
          object: 'filing-cabinet-metal', at: [{ beside: 'logbook' }, 'wall', 'side'],
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        {
          object: 'gun-locker', at: ['side', 'wall'], chance: 0.8,
          skins: { abandoned: { 'gun-locker': 0.7, 'gun-locker-open': 0.3 }, ransacked: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
        },
        { object: 'wood-stove', sheet: 'cabin-furniture', at: 'wall', chance: 0.6 },
        {
          object: 'filing-cabinet-metal', at: ['side', 'wall'], chance: 0.4,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
      ],
      bunks: [
        {
          id: 'bunk', object: 'bunk-bed-vertical', at: 'wall',
          skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } },
        },
        {
          object: 'bunk-bed-vertical', at: [{ beside: 'bunk' }, 'wall'], chance: 0.6,
          skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } },
        },
        {
          object: 'gun-locker', at: ['wall', 'side'], chance: 0.4,
          skins: { abandoned: { 'gun-locker': 0.7, 'gun-locker-open': 0.3 }, ransacked: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
        },
        {
          object: 'wood-cabinet', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.5,
          skins: { ransacked: { 'wood-cabinet-ransacked': 0.7, 'wood-cabinet': 0.3 } },
        },
      ],
      storage: [
        {
          object: 'shelving-rack-stocked-vertical', sheet: 'garage-props', at: 'side',
          skins: { ransacked: 'shelving-rack-sparse-vertical' },
        },
        { object: 'firewood-pile', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.6 },
        {
          object: 'filing-cabinet-metal', at: ['wall', 'side'], chance: 0.35,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        { object: 'gas-can', sheet: 'garage-props', at: ['side', 'open'], southFirst: true, chance: 0.5 },
      ],
    },
  },
  // The detached garage (`CONFIG.garageInteriors`): workshop strip + car bay, from the shared
  // `garage-props` sheet (auto shop, motor pool, cabin shed reuse it) plus the junk sheet's tires.
  // The house basement (`CONFIG.basementInteriors`), `basement-props`: the water heater and the washer /
  // dryer pair on the utility end's back wall, the oil furnace beside them; plank storage shelves, the
  // garage workbench and holiday totes in storage; the hidden trunk in the `nook` plan's stash (else
  // sometimes shoved in a storage corner). Flooded swaps in the rusted heater, the wrecked laundry and
  // a toppled shelf; creepy leaves the shelves bare and puts the roped chair in the floor's middle, ritual
  // candles (church-props) round it, the trunk already pried.
  basement: {
    seedSalt: 0xBA60,
    sheet: 'basement-props',
    zones: {
      utility: [
        {
          id: 'heater', object: 'water-heater', at: 'wall',
          skins: { flooded: { 'water-heater-burst': 0.75, 'water-heater': 0.25 }, creepy: { 'water-heater-burst': 0.3, 'water-heater': 0.7 } },
        },
        {
          object: 'washer-dryer-horizontal', at: [{ beside: 'heater' }, 'wall'], chance: 0.85,
          skins: { flooded: { 'washer-dryer-broken-horizontal': 0.7, 'washer-dryer-horizontal': 0.3 }, creepy: { 'washer-dryer-broken-horizontal': 0.4, 'washer-dryer-horizontal': 0.6 } },
        },
        { object: 'oil-furnace', at: ['wall', 'side'], chance: 0.45 },
        { object: 'holiday-totes', at: 'side', chance: { storage: 0.4, default: 0.15 } },
      ],
      storage: [
        {
          sheet: 'garage-props', object: 'workbench-horizontal', at: 'wall', chance: 0.5,
          skins: { flooded: { 'workbench-ransacked-horizontal': 0.6, 'workbench-horizontal': 0.4 }, creepy: 'workbench-ransacked-horizontal' },
        },
        {
          object: 'storage-shelf-stocked', at: 'wall',
          skins: {
            storage: { 'storage-shelf-stocked': 0.7, 'storage-shelf-sparse': 0.3 },
            flooded: { 'storage-shelf-sparse': 0.6, 'storage-shelf-stocked': 0.4 },
            creepy: 'storage-shelf-sparse',
          },
        },
        {
          object: 'storage-shelf-vertical', at: 'side',
          skins: {
            storage: { 'storage-shelf-vertical': 0.7, 'storage-shelf-sparse-vertical': 0.3 },
            flooded: 'storage-shelf-sparse-vertical', creepy: 'storage-shelf-sparse-vertical',
          },
        },
        { object: 'storage-shelf-toppled-horizontal', at: 'open', chance: { flooded: 0.45, creepy: 0.3, default: 0 } },
        { object: 'holiday-totes', at: ['side', 'wall'], chance: { storage: 0.6, default: 0.3 } },
        {
          object: 'stash-chest', at: ['side', 'wall'], southFirst: true, chance: 0.3,
          skins: { flooded: { 'stash-chest-pried': 0.5, 'stash-chest': 0.5 }, creepy: 'stash-chest-pried' },
        },
        { id: 'chair', object: 'bound-chair', at: 'open', scatter: true, chance: { creepy: 0.9, default: 0 } },
        { sheet: 'church-props', object: 'floor-candles', at: 'open', scatter: true, chance: { creepy: 0.8, default: 0 } },
        { sheet: 'church-props', object: 'floor-candles', at: 'open', scatter: true, chance: { creepy: 0.5, default: 0 } },
      ],
      stash: [
        {
          object: 'stash-chest', at: ['wall', 'side'], chance: 0.95,
          skins: { flooded: { 'stash-chest-pried': 0.4, 'stash-chest': 0.6 }, creepy: { 'stash-chest-pried': 0.6, 'stash-chest': 0.4 } },
        },
        { object: 'holiday-totes', at: 'side', chance: 0.35 },
      ],
    },
  },
};
