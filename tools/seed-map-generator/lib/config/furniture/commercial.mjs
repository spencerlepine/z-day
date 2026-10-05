// `CONFIG.furnitureSets` — garage, auto shop, motor pool, storefront, motel, kiosk, gun shop, diner.

export const COMMERCIAL_FURNITURE = {
  // The diner (`CONFIG.dinerInteriors` dining / kitchen / freezer): the `diner-props` sheet. Lunch counter
  // with its stools on the back wall, the pie case beside it, red vinyl booths down the side walls (and
  // one off the back wall), now and then a jukebox or a loose table; grill + fryer run in the kitchen with
  // a prep table and the house fridge; frosted shelving of spoiled stock in the walk-in freezer.
  diner: {
    seedSalt: 0xF0D1,
    sheet: 'diner-props',
    zones: {
      dining: [
        {
          id: 'counter', object: { 'diner-counter-horizontal': 0.75, 'diner-counter-ransacked-horizontal': 0.25 }, at: 'wall',
          skins: { ransacked: { 'diner-counter-ransacked-horizontal': 0.8, 'diner-counter-horizontal': 0.2 } },
        },
        {
          object: { 'pie-case': 0.6, 'pie-case-smashed': 0.4 }, at: [{ beside: 'counter' }, 'wall'], chance: 0.6,
          skins: { ransacked: 'pie-case-smashed' },
        },
        ...[0.95, 0.9, 0.75, 0.5].map((chance) => ({
          object: { 'booth-horizontal': 0.7, 'booth-ransacked-horizontal': 0.3 }, at: 'side', chance,
          skins: { ransacked: { 'booth-ransacked-horizontal': 0.7, 'booth-horizontal': 0.3 } },
        })),
        {
          object: { 'booth-vertical': 0.7, 'booth-ransacked-vertical': 0.3 }, at: 'wall', chance: 0.6,
          skins: { ransacked: { 'booth-ransacked-vertical': 0.7, 'booth-vertical': 0.3 } },
        },
        {
          object: { jukebox: 0.7, 'jukebox-smashed': 0.3 }, at: ['wall', 'side'], chance: 0.35,
          skins: { ransacked: { 'jukebox-smashed': 0.75, jukebox: 0.25 } },
        },
        {
          object: 'table-chairs', sheet: 'cabin-furniture', at: 'open', chance: 0.3,
          skins: { ransacked: { 'table-chairs-overturned': 0.7, 'table-chairs': 0.3 } },
        },
      ],
      kitchen: [
        {
          id: 'grill', object: { 'flat-top-grill-horizontal': 0.6, 'flat-top-grill-wrecked-horizontal': 0.4 }, at: 'wall',
          skins: { ransacked: { 'flat-top-grill-wrecked-horizontal': 0.75, 'flat-top-grill-horizontal': 0.25 } },
        },
        {
          object: { fryer: 0.6, 'fryer-wrecked': 0.4 }, at: [{ beside: 'grill' }, 'wall', 'side'],
          skins: { ransacked: { 'fryer-wrecked': 0.75, fryer: 0.25 } },
        },
        {
          object: { 'prep-table-horizontal': 0.6, 'prep-table-ransacked-horizontal': 0.4 }, at: ['wall', 'aisle'], chance: 0.7,
          skins: { ransacked: { 'prep-table-ransacked-horizontal': 0.75, 'prep-table-horizontal': 0.25 } },
        },
        {
          object: { fridge: 0.5, 'fridge-open-broken': 0.5 }, sheet: 'house-furniture', at: ['side', 'wall'], chance: 0.6,
          skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
        },
      ],
      freezer: [
        {
          object: { 'freezer-shelf': 0.6, 'freezer-shelf-looted': 0.4 }, at: 'wall',
          skins: { ransacked: { 'freezer-shelf-looted': 0.75, 'freezer-shelf': 0.25 } },
        },
        ...[0.8, 0.5].map((chance) => ({
          object: { 'freezer-shelf-vertical': 0.6, 'freezer-shelf-looted-vertical': 0.4 }, at: 'side', chance,
          skins: { ransacked: { 'freezer-shelf-looted-vertical': 0.75, 'freezer-shelf-vertical': 0.25 } },
        })),
      ],
    },
  },
  // The gun shop (`CONFIG.gunShopInteriors`): the shared `retail-props` set's gun shop pieces. Showroom: a
  // run of glass display counters across the cage partition (smashed in the looted skin), sometimes the
  // register on the end; ammo and camping-gear wall shelves, a side-wall ammo rack, the reused cabin
  // rifle rack, a mannequin in a hunting vest (toppled when looted), now and then a picked-over gondola
  // run. Cage: the gun safes (still shut even when looted: the key-gated prize, art only, no lock),
  // station-furniture gun lockers (pried open when looted), ammo shelving and stock.
  'gun-shop': {
    seedSalt: 0x6F0E,
    sheet: 'retail-props',
    zones: {
      showroom: [
        {
          id: 'counter', object: { 'gun-counter-horizontal': 0.5, 'gun-counter-smashed-horizontal': 0.5 }, at: ['south', 'wall'],
          skins: { looted: { 'gun-counter-smashed-horizontal': 0.85, 'gun-counter-horizontal': 0.15 } },
        },
        {
          id: 'counter2', object: { 'gun-counter-horizontal': 0.5, 'gun-counter-smashed-horizontal': 0.5 }, at: { beside: 'counter' }, chance: 0.8,
          skins: { looted: { 'gun-counter-smashed-horizontal': 0.85, 'gun-counter-horizontal': 0.15 } },
        },
        {
          object: { 'checkout-counter-horizontal': 0.4, 'checkout-counter-looted-horizontal': 0.6 },
          at: [{ beside: 'counter2' }, { beside: 'counter' }], chance: 0.4,
          skins: { looted: { 'checkout-counter-looted-horizontal': 0.85, 'checkout-counter-horizontal': 0.15 } },
        },
        {
          object: { 'ammo-shelf': 0.6, 'ammo-shelf-looted': 0.4 }, at: ['wall', 'side'],
          skins: { looted: { 'ammo-shelf-looted': 0.8, 'ammo-shelf': 0.2 } },
        },
        {
          object: { 'camping-shelf': 0.6, 'camping-shelf-looted': 0.4 }, at: ['wall', 'side'], chance: 0.85,
          skins: { looted: { 'camping-shelf-looted': 0.75, 'camping-shelf': 0.25 } },
        },
        {
          object: { 'ammo-rack': 0.6, 'ammo-rack-looted': 0.4 }, at: 'side', chance: 0.6,
          skins: { looted: { 'ammo-rack-looted': 0.8, 'ammo-rack': 0.2 } },
        },
        { object: 'rifle-rack', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: 0.5 },
        {
          object: 'mannequin-hunting-vest', at: ['open', 'side', 'wall'], chance: 0.75,
          skins: { looted: { 'mannequin-toppled-horizontal': 0.6, 'mannequin-hunting-vest': 0.4 } },
        },
        {
          object: { 'shelf-run-sparse-horizontal': 0.5, 'shelf-run-empty-horizontal': 0.5 }, at: 'aisle', southFirst: true, chance: 0.5,
          skins: { looted: { 'shelf-run-empty-horizontal': 0.5, 'shelf-run-toppled-horizontal': 0.3, 'shelf-run-sparse-horizontal': 0.2 } },
        },
      ],
      cage: [
        {
          id: 'safe', object: { 'gun-safe': 0.85, 'gun-safe-open': 0.15 }, at: ['wall', 'side'],
          skins: { looted: { 'gun-safe': 0.7, 'gun-safe-open': 0.3 } },
        },
        {
          object: { 'gun-safe': 0.85, 'gun-safe-open': 0.15 }, at: [{ beside: 'safe' }, 'side'], chance: 0.45,
          skins: { looted: { 'gun-safe': 0.6, 'gun-safe-open': 0.4 } },
        },
        {
          id: 'locker', object: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, sheet: 'station-furniture', at: ['wall', 'side'],
          skins: { looted: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
        },
        {
          object: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, sheet: 'station-furniture', at: [{ beside: 'locker' }, 'side'], chance: 0.5,
          skins: { looted: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
        },
        {
          object: { 'ammo-shelf': 0.7, 'ammo-shelf-looted': 0.3 }, at: 'wall', chance: 0.6,
          skins: { looted: { 'ammo-shelf-looted': 0.6, 'ammo-shelf': 0.4 } },
        },
        {
          object: { 'ammo-rack': 0.7, 'ammo-rack-looted': 0.3 }, at: 'side', chance: 0.7,
          skins: { looted: { 'ammo-rack-looted': 0.6, 'ammo-rack': 0.4 } },
        },
        { object: { 'stock-rack-sparse': 0.5, 'stock-rack-empty': 0.5 }, at: 'wall', chance: 0.4 },
        { object: 'box-stack', at: ['side', 'wall'], chance: 0.6 },
      ],
    },
  },
  // The gas station kiosk (`CONFIG.kioskInteriors`): the shared `retail-props` set. Register counter and
  // drink cooler against the back wall, one gondola run (mostly the snack shelf) in the middle, a motor
  // oil rack along a side wall, now and then a coffee station; stock in the closet.
  kiosk: {
    seedSalt: 0xF0F6,
    sheet: 'retail-props',
    zones: {
      shop: [
        {
          object: { 'checkout-counter-horizontal': 0.5, 'checkout-counter-looted-horizontal': 0.5 }, at: 'wall',
          skins: { ransacked: { 'checkout-counter-looted-horizontal': 0.8, 'checkout-counter-horizontal': 0.2 } },
        },
        {
          object: { 'drink-cooler': 0.5, 'drink-cooler-broken': 0.5 }, at: ['wall', 'side'],
          skins: { ransacked: { 'drink-cooler-broken': 0.75, 'drink-cooler': 0.25 } },
        },
        {
          object: {
            'snack-shelf-run-horizontal': 0.45, 'snack-shelf-run-looted-horizontal': 0.25,
            'shelf-run-sparse-horizontal': 0.15, 'shelf-run-empty-horizontal': 0.15,
          },
          at: 'aisle', southFirst: true,
          skins: {
            ransacked: {
              'snack-shelf-run-looted-horizontal': 0.4, 'shelf-run-empty-horizontal': 0.25, 'shelf-run-toppled-horizontal': 0.25,
              'snack-shelf-run-horizontal': 0.1,
            },
          },
        },
        {
          object: { 'motor-oil-rack': 0.6, 'motor-oil-rack-looted': 0.4 }, at: ['side', 'wall'], chance: 0.7,
          skins: { ransacked: 'motor-oil-rack-looted' },
        },
        {
          object: 'coffee-station', at: ['wall', 'side'], chance: 0.45,
          skins: { ransacked: { 'coffee-station-ransacked': 0.8, 'coffee-station': 0.2 } },
        },
        { object: 'beer-cases-horizontal', at: ['side', 'wall', 'open'], chance: 0.4 },
      ],
      closet: [
        { object: { 'box-stack': 0.6, 'stock-rack-sparse': 0.2, 'stock-rack-empty': 0.2 }, at: 'wall' },
        { object: 'box-stack', at: ['side', 'wall'], chance: 0.6 },
      ],
    },
  },
  // The motel (`CONFIG.motelInteriors` room + bath, `CONFIG.motelOfficeInteriors` lobby + back).
  // The house bed, nightstand and bathroom plus the `motel-furniture` sheet's TV dresser, suitcase,
  // front desk and soda machine; ransacked / trashed swap in the turned-over pieces.
  motel: {
    seedSalt: 0x3F0E,
    sheet: 'house-furniture',
    zones: {
      room: [
        {
          id: 'bed', object: 'double-bed-vertical', at: 'wall',
          skins: { ransacked: 'double-bed-ransacked-vertical', trashed: 'double-bed-ransacked-vertical' },
        },
        { object: 'nightstand', at: { beside: 'bed' }, chance: 0.85 },
        {
          object: 'dresser-tv-horizontal', sheet: 'motel-furniture', at: 'wall',
          skins: {
            ransacked: { 'dresser-tv-ransacked-horizontal': 0.7, 'dresser-tv-horizontal': 0.3 },
            trashed: 'dresser-tv-ransacked-horizontal',
          },
        },
        {
          object: 'suitcase', sheet: 'motel-furniture', at: ['open', 'wall'], chance: { default: 0.45, trashed: 0.7 },
          skins: { ransacked: 'suitcase-rifled', trashed: 'suitcase-rifled' },
        },
      ],
      // The 2-wide nook has two north-wall cells: now and then a tub, else the toilet and sink.
      bath: [
        { object: 'bathtub-horizontal', at: 'wall', chance: 0.25 },
        { object: 'toilet', at: 'wall' },
        { object: 'bathroom-sink', at: 'wall' },
      ],
      // The soda machine against the wall, then the desk free-standing clear of it.
      lobby: [
        {
          object: { 'vending-machine': 0.8, 'vending-machine-smashed': 0.2 }, sheet: 'motel-furniture', at: 'wall',
          skins: { ransacked: { 'vending-machine-smashed': 0.7, 'vending-machine': 0.3 } },
        },
        {
          object: 'front-desk-horizontal', sheet: 'motel-furniture', at: ['open', 'wall'],
          skins: { ransacked: { 'front-desk-ransacked-horizontal': 0.75, 'front-desk-horizontal': 0.25 } },
        },
        { object: 'wood-chair', sheet: 'cabin-furniture', at: 'wall', chance: 0.4 },
      ],
      // The manager's room: one row under the partition.
      back: [
        { object: 'desk-bean-can-horizontal', sheet: 'bunker-props', at: 'wall' },
        {
          object: 'wood-cabinet', sheet: 'cabin-furniture', at: 'wall',
          skins: { ransacked: { 'wood-cabinet-ransacked': 0.7, 'wood-cabinet': 0.3 } },
        },
        {
          object: 'suitcase', sheet: 'motel-furniture', at: 'wall', chance: 0.4,
          skins: { ransacked: 'suitcase-rifled' },
        },
      ],
    },
  },
  // The storefront (`CONFIG.storefrontInteriors`): front retail floor + stock room, per-shop skins —
  // THE shared `retail-props` set. The skin picks the shop's wall set piece and its gondola goods;
  // stocked / picked-over / knocked-over states are weights, not skins.
  storefront: {
    seedSalt: 0xF0F5,
    sheet: 'retail-props',
    zones: {
      // Along the front wall: the shop's wall piece (the pharmacy's pill shelf with its counter in
      // front), the checkout, a second wall piece; then the gondola aisles in the open floor.
      retail: [
        {
          id: 'shopWall', object: 'vhs-wall-rack', at: 'wall',
          skins: {
            'video-rental': { 'vhs-wall-rack': 0.45, 'vhs-wall-rack-looted': 0.55 },
            pharmacy: { 'pill-shelf': 0.35, 'pill-shelf-looted': 0.65 },
            liquor: { 'bottle-shelf': 0.4, 'bottle-shelf-smashed': 0.6 },
            arcade: { 'arcade-cabinet-row-horizontal': 0.45, 'arcade-cabinet-row-smashed-horizontal': 0.55 },
            'pawn-shop': { 'guitar-wall': 0.4, 'guitar-wall-looted': 0.6 },
            laundromat: { 'dryer-bank-horizontal': 0.4, 'dryer-bank-broken-horizontal': 0.6 },
            office: { copier: 0.4, 'copier-smashed': 0.6 },
          },
        },
        { object: 'pharmacy-counter-horizontal', at: { front: 'shopWall', gap: 1 }, chance: { pharmacy: 1, default: 0 } },
        {
          object: { 'checkout-counter-horizontal': 0.45, 'checkout-counter-looted-horizontal': 0.55 }, at: 'wall',
          chance: { laundromat: 0, office: 0, default: 1 },
          skins: {
            arcade: { 'prize-counter-horizontal': 0.4, 'prize-counter-looted-horizontal': 0.6 },
            'pawn-shop': { 'jewelry-counter-horizontal': 0.4, 'jewelry-counter-smashed-horizontal': 0.6 },
          },
        },
        // The office's front: reception counter, a CRT desk with its chair, filing cabinets.
        {
          object: { 'reception-desk-horizontal': 0.45, 'reception-desk-ransacked-horizontal': 0.55 }, sheet: 'clinic-props', at: 'wall',
          chance: { office: 0.9, default: 0 },
        },
        {
          id: 'officeDesk', object: { 'bullpen-desk-terminal-horizontal': 0.4, 'bullpen-desk-terminal-ransacked-horizontal': 0.6 },
          sheet: 'police-props', at: 'wall', chance: { office: 0.75, default: 0 },
        },
        {
          object: { 'office-chair-facing-north': 0.5, 'office-chair-toppled': 0.5 }, sheet: 'police-props', at: { foot: 'officeDesk' },
          chance: { office: 0.85, default: 0 },
        },
        {
          object: { 'filing-cabinet-metal': 0.4, 'filing-cabinet-metal-ransacked': 0.6 }, sheet: 'station-furniture', at: ['side', 'wall'],
          chance: { office: 0.7, default: 0 },
        },
        {
          object: 'vhs-wall-rack', at: 'wall', chance: { pharmacy: 0, default: 0.8 },
          skins: {
            'video-rental': { 'vhs-wall-rack': 0.4, 'vhs-wall-rack-looted': 0.6 },
            liquor: { 'drink-cooler': 0.35, 'drink-cooler-broken': 0.65 },
            arcade: { 'pinball-machine': 0.45, 'pinball-machine-smashed': 0.55 },
            'pawn-shop': { 'tv-stack': 0.4, 'tv-stack-smashed': 0.6 },
            laundromat: { 'washer-row-horizontal': 0.4, 'washer-row-broken-horizontal': 0.6 },
            office: { 'water-cooler': 0.5, 'water-cooler-tipped': 0.5 },
          },
        },
        // Arcade / laundromat change machine, the pawn shop's tool wall, the laundromat's soap machine.
        { object: { 'change-machine': 0.4, 'change-machine-pried': 0.6 }, at: 'wall', chance: { arcade: 0.8, laundromat: 0.7, default: 0 } },
        { object: { 'pawn-tool-shelf': 0.4, 'pawn-tool-shelf-looted': 0.6 }, at: 'wall', chance: { 'pawn-shop': 0.85, default: 0 } },
        { object: 'rifle-rack', sheet: 'cabin-furniture', at: ['wall', 'side'], chance: { 'pawn-shop': 0.4, default: 0 } },
        { object: { 'soap-vending-machine': 0.4, 'soap-vending-machine-smashed': 0.6 }, at: 'wall', chance: { laundromat: 0.8, default: 0 } },
        {
          object: { 'shelf-run-stocked-horizontal': 0.3, 'shelf-run-sparse-horizontal': 0.35, 'shelf-run-empty-horizontal': 0.2, 'shelf-run-toppled-horizontal': 0.15 },
          at: 'aisle', southFirst: true,
          skins: {
            pharmacy: { 'medicine-shelf-run-horizontal': 0.3, 'shelf-run-sparse-horizontal': 0.35, 'shelf-run-empty-horizontal': 0.2, 'shelf-run-toppled-horizontal': 0.15 },
            liquor: { 'liquor-shelf-run-horizontal': 0.35, 'shelf-run-sparse-horizontal': 0.3, 'shelf-run-empty-horizontal': 0.2, 'shelf-run-toppled-horizontal': 0.15 },
            arcade: { 'arcade-cabinet-row-horizontal': 0.45, 'arcade-cabinet-row-smashed-horizontal': 0.55 },
            'pawn-shop': { 'gun-counter-horizontal': 0.25, 'gun-counter-smashed-horizontal': 0.25, 'jewelry-counter-horizontal': 0.2, 'jewelry-counter-smashed-horizontal': 0.3 },
            laundromat: { 'washer-row-horizontal': 0.4, 'washer-row-broken-horizontal': 0.6 },
            office: { cubicle: 0.45, 'cubicle-ransacked': 0.55 },
          },
        },
        {
          object: { 'shelf-run-sparse-horizontal': 0.4, 'shelf-run-empty-horizontal': 0.35, 'shelf-run-toppled-horizontal': 0.25 },
          at: 'aisle', chance: 0.8,
          skins: {
            pharmacy: { 'medicine-shelf-run-horizontal': 0.25, 'shelf-run-sparse-horizontal': 0.3, 'shelf-run-empty-horizontal': 0.25, 'shelf-run-toppled-horizontal': 0.2 },
            liquor: { 'liquor-shelf-run-horizontal': 0.3, 'shelf-run-sparse-horizontal': 0.3, 'shelf-run-empty-horizontal': 0.2, 'shelf-run-toppled-horizontal': 0.2 },
            arcade: { 'arcade-cabinet-row-horizontal': 0.35, 'arcade-cabinet-row-smashed-horizontal': 0.65 },
            'pawn-shop': { 'tv-stack': 0.3, 'tv-stack-smashed': 0.4, 'gun-counter-smashed-horizontal': 0.3 },
            laundromat: { 'washer-row-horizontal': 0.35, 'washer-row-broken-horizontal': 0.65 },
            office: { cubicle: 0.4, 'cubicle-ransacked': 0.6 },
          },
        },
        { object: 'new-release-display-horizontal', at: ['open', 'aisle'], chance: { 'video-rental': 0.9, default: 0 } },
        { object: 'return-box', at: ['wall', 'open'], chance: { 'video-rental': 0.75, default: 0 } },
        { object: 'beer-cases-horizontal', at: ['open', 'aisle', 'wall'], chance: { liquor: 0.75, default: 0 } },
        { object: { 'arcade-cabinet': 0.35, 'arcade-cabinet-blue': 0.35, 'arcade-cabinet-smashed': 0.3 }, at: ['wall', 'open'], chance: { arcade: 0.85, default: 0 } },
        { object: { 'arcade-cabinet': 0.3, 'arcade-cabinet-blue': 0.3, 'arcade-cabinet-smashed': 0.4 }, at: ['wall', 'open'], chance: { arcade: 0.6, default: 0 } },
        { object: { 'pinball-machine': 0.4, 'pinball-machine-smashed': 0.6 }, at: ['open', 'aisle'], chance: { arcade: 0.5, default: 0 } },
        { object: { 'folding-table-horizontal': 0.45, 'folding-table-strewn-horizontal': 0.55 }, at: ['open', 'aisle'], chance: { laundromat: 0.85, default: 0 } },
        { object: { 'laundry-cart': 0.5, 'laundry-cart-tipped': 0.5 }, at: ['open', 'aisle'], chance: { laundromat: 0.75, default: 0 } },
        { object: { 'laundry-cart': 0.4, 'laundry-cart-tipped': 0.6 }, at: ['open', 'aisle', 'wall'], chance: { laundromat: 0.4, default: 0 } },
      ],
      // The back room: pallet racks against the partition / back wall, cartons and pallets of stock.
      stock: [
        { object: { 'stock-rack-stocked': 0.3, 'stock-rack-sparse': 0.4, 'stock-rack-empty': 0.3 }, at: 'wall', chance: { office: 0, default: 1 } },
        {
          object: { 'stock-rack-stocked': 0.25, 'stock-rack-sparse': 0.4, 'stock-rack-empty': 0.35 }, at: 'wall', chance: { office: 0, default: 0.8 },
          skins: { arcade: { 'arcade-cabinet-smashed': 0.6, 'arcade-cabinet': 0.4 } },
        },
        { object: 'box-pallet-horizontal', at: ['wall', 'open'], chance: 0.6, skins: { liquor: 'beer-cases-horizontal' } },
        { object: 'box-stack', at: ['side', 'wall'], chance: 0.7 },
        // The pawn shop's back-room safe; the office's records room of filing cabinets.
        { object: { 'gun-safe': 0.4, 'gun-safe-open': 0.6 }, at: 'wall', chance: { 'pawn-shop': 0.6, default: 0 } },
        {
          object: { 'filing-cabinet-bank-horizontal': 0.35, 'filing-cabinet-bank-ransacked-horizontal': 0.65 }, sheet: 'command-props', at: 'wall',
          chance: { office: 0.95, default: 0 },
        },
        {
          object: { 'filing-cabinet-metal': 0.35, 'filing-cabinet-metal-ransacked': 0.65 }, sheet: 'station-furniture', at: ['wall', 'side'],
          chance: { office: 0.8, default: 0 },
        },
        {
          object: { 'filing-cabinet-metal': 0.35, 'filing-cabinet-metal-ransacked': 0.65 }, sheet: 'station-furniture', at: ['side', 'wall'],
          chance: { office: 0.5, default: 0 },
        },
      ],
    },
  },
  garage: {
    seedSalt: 0xF0E4,
    sheet: 'garage-props',
    zones: {
      // The workbench under the pegboard on the back wall, racks and cans down the side wall.
      workshop: [
        {
          id: 'bench', object: 'workbench-horizontal', at: 'wall',
          skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
        },
        {
          object: 'paint-cans', at: [{ beside: 'bench' }, 'side'], chance: 0.8,
          skins: { ransacked: { 'paint-cans-spilled': 0.6, 'paint-cans': 0.4 } },
        },
        {
          object: 'shelving-rack-stocked-vertical', at: 'side',
          skins: {
            abandoned: { 'shelving-rack-stocked-vertical': 0.6, 'shelving-rack-sparse-vertical': 0.4 },
            ransacked: 'shelving-rack-sparse-vertical',
          },
        },
        { object: 'gas-can', at: 'side', chance: 0.5 },
      ],
      // The car up on blocks, parked south of the door, a rack and the yard gear along the side wall.
      bay: [
        {
          object: 'car-on-blocks-vertical', at: 'open', southFirst: true, chance: 0.85,
          skins: {
            abandoned: { 'car-on-blocks-vertical': 0.8, 'car-on-blocks-stripped-vertical': 0.2 },
            ransacked: { 'car-on-blocks-stripped-vertical': 0.7, 'car-on-blocks-vertical': 0.3 },
          },
        },
        // A 2-car plan's second bay: another project car parked crosswise (the 1-car bay is too narrow).
        {
          object: 'car-on-blocks-horizontal', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.4,
          skins: { ransacked: { 'car-on-blocks-stripped-horizontal': 0.7, 'car-on-blocks-horizontal': 0.3 } },
        },
        {
          object: 'shelving-rack-stocked-vertical', at: 'side', southFirst: true, chance: 0.6,
          skins: { ransacked: { 'shelving-rack-sparse-vertical': 0.7, 'shelving-rack-stocked-vertical': 0.3 } },
        },
        { object: 'shelving-rack-toppled-horizontal', at: 'open', chance: { ransacked: 0.5, default: 0 } },
        {
          object: 'workbench-vertical', at: 'side', chance: 0.3,
          skins: { ransacked: { 'workbench-ransacked-vertical': 0.7, 'workbench-vertical': 0.3 } },
        },
        { object: 'lawnmower', at: ['side', 'open'], southFirst: true, chance: 0.6 },
        {
          object: { 'tire-pile-2-variation-1': 1, 'tire-pile-2-variation-2': 1, 'tire-pile-3-variation-1': 1 },
          sheet: 'junk', at: 'side', southFirst: true, chance: 0.5,
        },
      ],
    },
  },
  // The auto repair shop (`CONFIG.autoShopInteriors`): the shared `garage-props` sheet — the car up on
  // the two-post lift in the open bay (now and then just on blocks), the tool chest, compressor and
  // engine hoist round it, benches and racks on the walls, tires stacked by the side wall; the parts
  // room racked out with parts shelving.
  'auto-shop': {
    seedSalt: 0xA572,
    sheet: 'garage-props',
    zones: {
      bay: [
        {
          object: 'car-on-lift-vertical', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.95,
          skins: {
            abandoned: { 'car-on-lift-vertical': 0.65, 'car-on-lift-stripped-vertical': 0.15, 'car-on-blocks-vertical': 0.2 },
            ransacked: { 'car-on-lift-stripped-vertical': 0.45, 'lift-empty-vertical': 0.3, 'car-on-blocks-stripped-vertical': 0.25 },
          },
        },
        // A second car waiting its turn, crosswise on blocks beside the lift.
        {
          object: 'car-on-blocks-horizontal', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.35,
          skins: {
            abandoned: { 'car-on-blocks-horizontal': 0.7, 'car-on-blocks-stripped-horizontal': 0.3 },
            ransacked: { 'car-on-blocks-stripped-horizontal': 0.75, 'car-on-blocks-horizontal': 0.25 },
          },
        },
        {
          object: 'workbench-horizontal', at: 'wall', chance: 0.7,
          skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
        },
        {
          object: 'tool-chest-rolling', at: ['wall', 'open'], chance: 0.85,
          skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
        },
        { object: 'air-compressor', at: ['side', 'wall'], chance: 0.7 },
        { object: 'engine-hoist', at: ['open', 'side'], southFirst: true, chance: 0.6 },
        { object: 'engine-block', at: ['side', 'open'], southFirst: true, chance: { ransacked: 0.5, default: 0.35 } },
        {
          object: 'workbench-vertical', at: 'side', chance: 0.4,
          skins: { ransacked: { 'workbench-ransacked-vertical': 0.7, 'workbench-vertical': 0.3 } },
        },
        {
          object: { 'tire-pile-2-variation-1': 1, 'tire-pile-3-variation-1': 1, 'tire-pile-3-variation-2': 1 },
          sheet: 'junk', at: 'side', southFirst: true, chance: 0.7,
        },
        { object: 'gas-can', at: ['side', 'open'], southFirst: true, chance: 0.5 },
        { object: 'oil-drum-rusty', sheet: 'industrial-props', at: 'side', chance: 0.4 },
        { object: 'shelving-rack-toppled-horizontal', at: 'open', chance: { ransacked: 0.4, default: 0 } },
      ],
      parts: [
        {
          object: 'parts-shelving', at: 'wall',
          skins: {
            abandoned: { 'parts-shelving': 0.6, 'parts-shelving-looted': 0.4 },
            ransacked: { 'parts-shelving-looted': 0.8, 'parts-shelving': 0.2 },
          },
        },
        {
          object: 'shelving-rack-stocked', at: 'wall', chance: 0.6,
          skins: {
            abandoned: { 'shelving-rack-stocked': 0.6, 'shelving-rack-sparse': 0.4 },
            ransacked: 'shelving-rack-sparse',
          },
        },
        {
          object: 'parts-shelving-vertical', at: 'side',
          skins: {
            abandoned: { 'parts-shelving-vertical': 0.6, 'parts-shelving-looted-vertical': 0.4 },
            ransacked: { 'parts-shelving-looted-vertical': 0.8, 'parts-shelving-vertical': 0.2 },
          },
        },
        {
          object: 'shelving-rack-stocked-vertical', at: 'side',
          skins: {
            abandoned: { 'shelving-rack-stocked-vertical': 0.6, 'shelving-rack-sparse-vertical': 0.4 },
            ransacked: 'shelving-rack-sparse-vertical',
          },
        },
        {
          object: 'parts-shelving-vertical', at: 'side', chance: 0.5,
          skins: { ransacked: { 'parts-shelving-looted-vertical': 0.7, 'parts-shelving-vertical': 0.3 } },
        },
        {
          object: 'shelving-rack-stocked-vertical', at: 'side', chance: 0.6,
          skins: { ransacked: { 'shelving-rack-sparse-vertical': 0.7, 'shelving-rack-stocked-vertical': 0.3 } },
        },
        {
          object: { 'tire-single-variation-1': 1, 'tire-pile-2-variation-2': 1 },
          sheet: 'junk', at: ['side', 'wall'], chance: 0.5,
        },
        {
          object: 'paint-cans', at: ['side', 'wall'], chance: 0.5,
          skins: { ransacked: { 'paint-cans-spilled': 0.6, 'paint-cans': 0.4 } },
        },
      ],
    },
  },
  // The motor pool garage (`CONFIG.motorPoolInteriors`): the shared `garage-props` sheet — a Humvee husk
  // on blocks in the bays (stripped or burnt out when ransacked; now and then a car on blocks instead)
  // with the engine hoist and pulled engine block, tires, gas and jerry cans by the side wall, a jerry can
  // rack on the back wall; the tool strip's benches, rolling tool chest, parts shelving and a wall locker.
  'motor-pool': {
    seedSalt: 0x3B03,
    sheet: 'garage-props',
    zones: {
      bays: [
        {
          object: 'humvee-husk-vertical', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.97,
          skins: {
            abandoned: { 'humvee-husk-vertical': 0.75, 'humvee-husk-stripped-vertical': 0.17, 'car-on-blocks-vertical': 0.08 },
            ransacked: { 'humvee-husk-stripped-vertical': 0.5, 'humvee-husk-burnt-vertical': 0.42, 'car-on-blocks-stripped-vertical': 0.08 },
          },
        },
        { object: 'engine-hoist', at: ['open', 'side'], southFirst: true, chance: 0.65 },
        { object: 'engine-block', at: ['side', 'open'], southFirst: true, chance: { ransacked: 0.6, default: 0.45 } },
        {
          object: 'tool-chest-rolling', at: ['wall', 'open'], chance: 0.6,
          skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
        },
        {
          object: { 'tire-pile-2-variation-1': 1, 'tire-pile-3-variation-1': 1, 'tire-pile-3-variation-2': 1 },
          sheet: 'junk', at: 'side', southFirst: true, chance: 0.75,
        },
        { object: 'gas-can', at: ['side', 'open'], southFirst: true, chance: 0.6 },
        { object: 'jerry-cans-olive', at: ['side', 'open'], southFirst: true, chance: 0.75 },
        { object: 'jerry-cans-olive', at: ['side', 'open'], chance: { ransacked: 0.25, default: 0.4 } },
        { object: 'jerry-can-rack-horizontal', at: 'wall', chance: { ransacked: 0.3, default: 0.55 } },
        { object: 'oil-drum-rusty', sheet: 'industrial-props', at: 'side', chance: 0.5 },
        { object: 'shelving-rack-toppled-horizontal', at: 'open', chance: { ransacked: 0.35, default: 0 } },
      ],
      tools: [
        {
          object: 'workbench-vertical', at: 'side',
          skins: { ransacked: { 'workbench-ransacked-vertical': 0.7, 'workbench-vertical': 0.3 } },
        },
        {
          object: 'parts-shelving-vertical', at: 'side',
          skins: {
            abandoned: { 'parts-shelving-vertical': 0.6, 'parts-shelving-looted-vertical': 0.4 },
            ransacked: { 'parts-shelving-looted-vertical': 0.8, 'parts-shelving-vertical': 0.2 },
          },
        },
        {
          object: 'tool-chest-rolling', at: ['wall', 'open'], chance: 0.8,
          skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
        },
        { object: 'air-compressor', at: ['side', 'wall'], chance: 0.6 },
        {
          object: 'wall-locker', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.5,
          skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } },
        },
        {
          object: 'shelving-rack-stocked-vertical', at: 'side', chance: 0.5,
          skins: { ransacked: { 'shelving-rack-sparse-vertical': 0.7, 'shelving-rack-stocked-vertical': 0.3 } },
        },
      ],
    },
  },
};
