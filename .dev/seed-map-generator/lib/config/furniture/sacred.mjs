// `CONFIG.furnitureSets` — church, belfry, mausoleum, crypt, catacomb.

export const SACRED_FURNITURE = {
  // The church (`CONFIG.churchInteriors` nave / chapel / vestry), from the `church-props` sheet: the altar
  // against the south wall at the end of the aisle (the door's column, kept clear), the pulpit and
  // candelabras beside it, pew rows either side of the aisle — long pews in the 9-wide naves, short in
  // the 7-wide; the pipe organ against the chapel's north wall; the vestment wardrobe in the vestry.
  church: {
    seedSalt: 0xF0C4,
    sheet: 'church-props',
    zones: {
      nave: [
        { id: 'altar', object: 'altar-horizontal', at: 'south', doorColumn: 'on',
          skins: { ransacked: { 'altar-horizontal': 0.5, 'altar-desecrated-horizontal': 0.5 }, desecrated: 'altar-desecrated-horizontal' } },
        { id: 'pulpit', object: 'pulpit', at: { beside: 'altar' }, chance: 0.9,
          skins: { ransacked: { pulpit: 0.4, 'pulpit-smashed': 0.6 }, desecrated: 'pulpit-smashed' } },
        { object: { 'candelabra-lit': 0.7, 'candelabra-toppled-vertical': 0.3 }, at: { beside: 'altar' }, chance: 0.85,
          skins: { ransacked: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 }, desecrated: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 } } },
        { object: { 'candelabra-lit': 0.7, 'candelabra-toppled-vertical': 0.3 }, at: [{ beside: 'pulpit' }, { beside: 'altar' }], chance: 0.6,
          skins: { ransacked: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 }, desecrated: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 } } },
        { object: 'floor-candles', at: [{ beside: 'pulpit' }, { beside: 'altar' }], chance: { desecrated: 0.8, default: 0.15 } },
        ...Array(10).fill({ object: { 'pew-long-horizontal': 0.85, 'pew-long-broken-horizontal': 0.15 }, at: 'aisle', doorColumn: 'off', chance: 0.92,
          skins: {
            ransacked: { 'pew-long-horizontal': 0.45, 'pew-long-broken-horizontal': 0.3, 'pew-long-overturned-horizontal': 0.25 },
            desecrated: { 'pew-long-horizontal': 0.3, 'pew-long-broken-horizontal': 0.35, 'pew-long-overturned-horizontal': 0.35 },
          } }),
        ...Array(8).fill({ object: { 'pew-short-horizontal': 0.85, 'pew-short-broken-horizontal': 0.15 }, at: 'aisle', doorColumn: 'off', chance: 0.92,
          skins: {
            ransacked: { 'pew-short-horizontal': 0.45, 'pew-short-broken-horizontal': 0.3, 'pew-short-overturned-horizontal': 0.25 },
            desecrated: { 'pew-short-horizontal': 0.3, 'pew-short-broken-horizontal': 0.35, 'pew-short-overturned-horizontal': 0.35 },
          } }),
      ],
      chapel: [
        { object: 'pipe-organ-horizontal', at: 'wall', chance: 0.9,
          skins: { ransacked: { 'pipe-organ-horizontal': 0.4, 'pipe-organ-smashed-horizontal': 0.6 }, desecrated: 'pipe-organ-smashed-horizontal' } },
        { object: 'candelabra-lit', at: 'side', southFirst: true, chance: 0.8,
          skins: { ransacked: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 } } },
        { object: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 }, at: 'side', southFirst: true, chance: 0.4 },
        { object: 'floor-candles', at: ['side', 'wall'], chance: { desecrated: 0.7, default: 0.35 } },
      ],
      vestry: [
        { object: 'vestry-wardrobe', at: 'side', chance: 0.95,
          skins: { ransacked: { 'vestry-wardrobe': 0.3, 'vestry-wardrobe-ransacked': 0.7 }, desecrated: { 'vestry-wardrobe': 0.4, 'vestry-wardrobe-ransacked': 0.6 } } },
        { object: 'wood-cabinet', sheet: 'cabin-furniture', at: ['side', 'wall'], chance: 0.5,
          skins: { ransacked: 'wood-cabinet-ransacked', desecrated: 'wood-cabinet-ransacked' } },
        { object: 'bookshelf', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.35,
          skins: { ransacked: { 'bookshelf-sparse': 0.6, 'bookshelf': 0.4 }, desecrated: { 'bookshelf-sparse': 0.7, 'bookshelf': 0.3 } } },
      ],
    },
  },
  // The mausoleum / crypt (`CONFIG.mausoleumInteriors`), from the `church-props` sheet: the family tomb against
  // the far (south) wall at the end of the door's column, limestone sarcophagi along the side walls and either
  // side of the door, candelabras and urns beside the tomb, floor candles, the bunker's slumped skeleton and a
  // sprawled one. `robbed` / `desecrated`: lids levered off, urns knocked down, the grave robber's bones.
  mausoleum: {
    seedSalt: 0xF0A5,
    sheet: 'church-props',
    zones: {
      crypt: [
        { id: 'tomb', object: 'sarcophagus-effigy-horizontal', at: 'south', doorColumn: 'on', chance: 0.9,
          skins: {
            robbed: { 'sarcophagus-effigy-robbed-horizontal': 0.8, 'sarcophagus-effigy-horizontal': 0.2 },
            desecrated: { 'sarcophagus-effigy-robbed-horizontal': 0.5, 'sarcophagus-effigy-horizontal': 0.5 },
          } },
        { object: 'sarcophagus-vertical', at: 'side', southFirst: true, chance: 0.9,
          skins: { robbed: { 'sarcophagus-open-vertical': 0.7, 'sarcophagus-vertical': 0.3 }, desecrated: { 'sarcophagus-open-vertical': 0.5, 'sarcophagus-vertical': 0.5 } } },
        { object: 'sarcophagus-vertical', at: 'side', southFirst: true, chance: 0.6,
          skins: { robbed: { 'sarcophagus-open-vertical': 0.7, 'sarcophagus-vertical': 0.3 }, desecrated: { 'sarcophagus-open-vertical': 0.5, 'sarcophagus-vertical': 0.5 } } },
        { object: 'sarcophagus-horizontal', at: 'wall', doorColumn: 'off', chance: 0.5,
          skins: { robbed: { 'sarcophagus-open-horizontal': 0.7, 'sarcophagus-horizontal': 0.3 }, desecrated: { 'sarcophagus-open-horizontal': 0.5, 'sarcophagus-horizontal': 0.5 } } },
        { object: 'skeleton-sprawled-horizontal', at: ['open', 'aisle', 'wall'], doorColumn: 'off', chance: { robbed: 0.6, desecrated: 0.5, default: 0.1 } },
        { object: 'candelabra-lit', at: [{ beside: 'tomb' }, 'side'], southFirst: true, chance: 0.7,
          skins: { robbed: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 }, desecrated: 'candelabra-lit' } },
        { object: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 }, at: [{ beside: 'tomb' }, 'side'], southFirst: true, chance: 0.4 },
        { object: 'funerary-urn', at: [{ beside: 'tomb' }, 'side', 'wall'], southFirst: true, chance: 0.8,
          skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
        { object: 'funerary-urn', at: ['side', 'wall'], chance: 0.5,
          skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
        { object: 'floor-candles', at: [{ beside: 'tomb' }, 'side', 'wall'], chance: { desecrated: 0.9, default: 0.4 } },
        { object: 'skeleton-slumped', sheet: 'bunker-props', at: ['wall', 'side'], chance: { robbed: 0.6, desecrated: 0.5, default: 0.3 } },
      ],
    },
  },
  // The crypt under the church (`CONFIG.cryptInteriors`, MULTI-LEVEL): the mausoleum's `church-props` pieces
  // in a deeper vault — the family tomb against the far wall on the stair's column, sarcophagi along the
  // side walls and out on the floor, candelabras, urns and floor candles, the slumped and sprawled dead;
  // `crypt-vault`'s ossuary behind the pier: the catacomb's bone shelves (`lower-level-props`) on its
  // walls, an urn, candles. `robbed` / `desecrated`: lids levered off, urns smashed, shelves fallen in.
  crypt: {
    seedSalt: 0xC1F7,
    sheet: 'church-props',
    zones: {
      vault: [
        { id: 'tomb', object: 'sarcophagus-effigy-horizontal', at: 'south', doorColumn: 'on', chance: 0.75,
          skins: {
            robbed: { 'sarcophagus-effigy-robbed-horizontal': 0.8, 'sarcophagus-effigy-horizontal': 0.2 },
            desecrated: { 'sarcophagus-effigy-robbed-horizontal': 0.5, 'sarcophagus-effigy-horizontal': 0.5 },
          } },
        ...[0.9, 0.75, 0.45].map((chance) => ({ object: 'sarcophagus-vertical', at: 'side', southFirst: true, chance,
          skins: { robbed: { 'sarcophagus-open-vertical': 0.7, 'sarcophagus-vertical': 0.3 }, desecrated: { 'sarcophagus-open-vertical': 0.5, 'sarcophagus-vertical': 0.5 } } })),
        { object: 'sarcophagus-horizontal', at: ['aisle', 'south'], doorColumn: 'off', chance: 0.55,
          skins: { robbed: { 'sarcophagus-open-horizontal': 0.7, 'sarcophagus-horizontal': 0.3 }, desecrated: { 'sarcophagus-open-horizontal': 0.5, 'sarcophagus-horizontal': 0.5 } } },
        { object: 'sarcophagus-horizontal', at: 'wall', doorColumn: 'off', chance: 0.4,
          skins: { robbed: { 'sarcophagus-open-horizontal': 0.7, 'sarcophagus-horizontal': 0.3 }, desecrated: { 'sarcophagus-open-horizontal': 0.5, 'sarcophagus-horizontal': 0.5 } } },
        { object: { 'candelabra-lit': 0.6, 'candelabra-toppled-vertical': 0.4 }, at: [{ beside: 'tomb' }, 'side'], southFirst: true, chance: 0.7,
          skins: { robbed: { 'candelabra-lit': 0.3, 'candelabra-toppled-vertical': 0.7 }, desecrated: 'candelabra-lit' } },
        { object: 'funerary-urn', at: [{ beside: 'tomb' }, 'side', 'wall'], southFirst: true, chance: 0.7,
          skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
        { object: 'funerary-urn', at: ['side', 'wall'], doorColumn: 'off', chance: 0.4,
          skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
        { object: 'floor-candles', at: [{ beside: 'tomb' }, 'side', 'wall'], doorColumn: 'off', chance: { desecrated: 0.9, default: 0.35 } },
        { object: 'skeleton-sprawled-horizontal', at: ['open', 'aisle', 'wall'], doorColumn: 'off', chance: { robbed: 0.55, desecrated: 0.5, default: 0.15 } },
        { object: 'skeleton-slumped', sheet: 'bunker-props', at: ['wall', 'side'], doorColumn: 'off', chance: { robbed: 0.5, desecrated: 0.45, default: 0.25 } },
      ],
      ossuary: [
        { object: 'loculi-shelf-horizontal', sheet: 'lower-level-props', at: ['south', 'wall'], chance: 0.9,
          skins: { robbed: { 'loculi-shelf-collapsed-horizontal': 0.6, 'loculi-shelf-horizontal': 0.4 }, desecrated: { 'loculi-shelf-collapsed-horizontal': 0.5, 'loculi-shelf-horizontal': 0.5 } } },
        { object: 'loculi-shelf-horizontal', sheet: 'lower-level-props', at: ['wall', 'south'], chance: 0.6,
          skins: { robbed: { 'loculi-shelf-collapsed-horizontal': 0.6, 'loculi-shelf-horizontal': 0.4 }, desecrated: { 'loculi-shelf-collapsed-horizontal': 0.5, 'loculi-shelf-horizontal': 0.5 } } },
        { object: 'funerary-urn', at: 'side', chance: 0.45, skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 } } },
        { object: 'floor-candles', at: 'side', chance: { desecrated: 0.8, default: 0.3 } },
      ],
    },
  },
  // The catacomb under the mausoleum (`CONFIG.catacombInteriors`, MULTI-LEVEL), from `lower-level-props`: a
  // long thin gallery, burial niches cut in its north run (wall decor), bone shelves along its south wall
  // (`at: 'south'`, off the stair's column) with the odd sarcophagus or urn between them, a walkable lane
  // left down the middle; `catacomb-chamber`'s chamber past the pier — the small ossuary altar (the lore
  // spot) against its far wall, a bone shelf, candles. `robbed` / `desecrated`: shelves collapsed, the altar defiled.
  catacomb: {
    seedSalt: 0xCA7D,
    sheet: 'lower-level-props',
    zones: {
      gallery: [
        ...[0.95, 0.9, 0.85, 0.8, 0.7, 0.6].map((chance) => ({ object: 'loculi-shelf-horizontal', at: 'south', doorColumn: 'off', chance,
          skins: { robbed: { 'loculi-shelf-collapsed-horizontal': 0.45, 'loculi-shelf-horizontal': 0.55 }, desecrated: { 'loculi-shelf-collapsed-horizontal': 0.35, 'loculi-shelf-horizontal': 0.65 } } })),
        { object: 'sarcophagus-horizontal', sheet: 'church-props', at: 'south', doorColumn: 'off', chance: 0.25,
          skins: { robbed: { 'sarcophagus-open-horizontal': 0.7, 'sarcophagus-horizontal': 0.3 }, desecrated: { 'sarcophagus-open-horizontal': 0.5, 'sarcophagus-horizontal': 0.5 } } },
        { object: 'funerary-urn', sheet: 'church-props', at: 'south', doorColumn: 'off', chance: 0.35,
          skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
        { object: 'floor-candles', sheet: 'church-props', at: ['south', 'wall'], doorColumn: 'off', chance: { desecrated: 0.8, default: 0.3 } },
        { object: 'skeleton-sprawled-horizontal', sheet: 'church-props', at: 'wall', doorColumn: 'off', chance: { robbed: 0.4, desecrated: 0.35, default: 0.1 } },
        { object: 'skeleton-slumped', sheet: 'bunker-props', at: ['wall', 'side'], doorColumn: 'off', chance: { robbed: 0.4, desecrated: 0.35, default: 0.2 } },
      ],
      chamber: [
        { id: 'altar', object: 'ossuary-altar-horizontal', at: ['wall', 'side', 'south'],
          skins: { robbed: { 'ossuary-altar-desecrated-horizontal': 0.4, 'ossuary-altar-horizontal': 0.6 }, desecrated: 'ossuary-altar-desecrated-horizontal' } },
        { object: 'floor-candles', sheet: 'church-props', at: [{ beside: 'altar' }, 'side'], chance: { desecrated: 0.9, default: 0.6 } },
        { object: 'loculi-shelf-horizontal', at: 'south', chance: 0.7,
          skins: { robbed: { 'loculi-shelf-collapsed-horizontal': 0.5, 'loculi-shelf-horizontal': 0.5 }, desecrated: { 'loculi-shelf-collapsed-horizontal': 0.4, 'loculi-shelf-horizontal': 0.6 } } },
        { object: 'funerary-urn', sheet: 'church-props', at: [{ beside: 'altar' }, 'side'], chance: 0.45,
          skins: { robbed: { 'funerary-urn-smashed': 0.7, 'funerary-urn': 0.3 }, desecrated: { 'funerary-urn-smashed': 0.5, 'funerary-urn': 0.5 } } },
        { object: 'sarcophagus-vertical', sheet: 'church-props', at: 'side', chance: 0.2,
          skins: { robbed: { 'sarcophagus-open-vertical': 0.7, 'sarcophagus-vertical': 0.3 }, desecrated: { 'sarcophagus-open-vertical': 0.5, 'sarcophagus-vertical': 0.5 } } },
      ],
    },
  },
};
