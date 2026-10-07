// `CONFIG.furnitureSets` — the haunted gothic church's four levels (`CONFIG.networks`, config/haunted.mjs) and its side rooms.

const KNIGHT = { 'knight-armor-statue': 0.55, 'knight-armor-mace': 0.45 };
const SKULLS = { 'skull-pile': 1, 'bone-pile': 1, 'scattered-skulls': 0.8 };
// A piece tried `n` times over: one entry places one piece in its zone, and a network's halls are one long zone.
const times = (n, piece) => Array(n).fill(piece);

export const HAUNTED_FURNITURE = {
  // L0, the church (`haunted-church` props + the church's own): the desecrated altar at the end of the carpet with tall
  // iron candelabras and a skull candle beside it, broken pews either side of the runner, knights in armour and
  // candelabras down the transept arms, a sarcophagus on each arm's outer wall; down the halls toppled armour, wax pools,
  // unlit stands and coffins on biers, the junction chambers' Wick shrines and candle circles.
  'haunted-church': {
    seedSalt: 0xF0D1,
    sheet: 'haunted-church-props',
    zones: {
      apse: [
        { id: 'altar', object: 'altar-desecrated-horizontal', sheet: 'church-props', at: 'south', doorColumn: 'on' },
        { object: 'iron-candelabrum-tall', at: { beside: 'altar' } },
        { object: 'iron-candelabrum-tall', at: { beside: 'altar' }, chance: 0.9 },
        { object: 'skull-candle', at: [{ beside: 'altar' }, 'side'], chance: 0.8 },
        { object: 'candle-cluster-floor', at: 'open', chance: 0.7, walkable: true },
      ],
      nave: [
        ...Array(3).fill({ object: { 'pew-long-broken-horizontal': 0.5, 'pew-long-overturned-horizontal': 0.5 }, sheet: 'church-props', at: 'aisle', doorColumn: 'off', chance: 0.8 }),
        { object: 'candle-cluster-floor', at: 'open', chance: 0.8, walkable: true },
        { object: 'candle-stand-out', at: 'side', chance: 0.7 },
      ],
      'west-arm': [
        { object: KNIGHT, at: 'wall', chance: 0.95 },
        { object: 'weeping-angel-statue', at: 'wall', chance: 0.7 },
        { object: 'coffin-on-bier', at: 'open', chance: 0.6 },
        { object: KNIGHT, at: 'wall', chance: 0.85 },
        { object: 'iron-candelabrum-tall', at: 'wall', chance: 0.9 },
        { object: 'sarcophagus-vertical', sheet: 'church-props', at: 'side', chance: 0.85 },
        { object: 'knight-armor-toppled-horizontal', at: 'open', chance: 0.4 },
        { object: 'candle-cluster-floor', at: 'open', chance: 0.7, walkable: true },
      ],
      'east-arm': [
        { object: KNIGHT, at: 'wall', chance: 0.95 },
        { object: 'gargoyle-statue', at: 'wall', chance: 0.7 },
        { object: 'coffin-on-bier-open', at: 'open', chance: 0.6 },
        { object: KNIGHT, at: 'wall', chance: 0.85 },
        { object: 'iron-candelabrum-tall', at: 'wall', chance: 0.9 },
        { object: 'sarcophagus-vertical', sheet: 'church-props', at: 'side', chance: 0.85 },
        { object: 'knight-armor-toppled-horizontal', at: 'open', chance: 0.4 },
        { object: 'candle-cluster-floor', at: 'open', chance: 0.7, walkable: true },
      ],
      crossing: [{ object: 'chandelier-lit', at: 'open', walkable: true }],
      tunnel: [
        ...[0.5, 0.35, 0.2].map((chance) => ({ object: { 'iron-candelabrum-tall': 0.5, 'candle-stand-out': 0.5 }, at: ['wall', 'side'], scatter: true, chance })),
        ...times(4, { object: KNIGHT, at: 'wall', scatter: true, chance: 0.4 }),
        ...times(4, { object: 'knight-armor-toppled-horizontal', at: 'wall', scatter: true, chance: 0.25 }),
        ...[0.6, 0.4].map((chance) => ({ object: 'candle-cluster-floor', at: 'open', scatter: true, chance, walkable: true })),
        ...times(3, { object: { 'jack-o-lantern': 0.6, 'jack-o-lantern-rotten': 0.4 }, at: ['side', 'wall'], scatter: true, chance: 0.5 }),
        ...times(3, { object: { 'gargoyle-statue': 0.3, 'weeping-angel-statue': 0.3, 'hooded-saint-statue': 0.4 }, at: 'wall', scatter: true, chance: 0.45 }),
        ...times(2, { object: 'hanging-censer-stand', at: ['side', 'wall'], scatter: true, chance: 0.4 }),
        ...times(2, { object: 'chandelier-lit', at: 'open', scatter: true, chance: 0.3, walkable: true }),
        ...times(4, { object: { 'funerary-urn': 0.6, 'funerary-urn-smashed': 0.4 }, sheet: 'church-props', at: ['side', 'wall'], scatter: true, chance: 0.35 }),
      ],
      junction: [
        ...times(4, { object: { 'wooden-coffin-horizontal': 0.5, 'wooden-coffin-open-horizontal': 0.5 }, sheet: 'haunted-crypt-props', at: ['wall', 'south'], scatter: true, chance: 0.5 }),
        ...times(4, { object: { 'skull-candle-cluster': 1 }, sheet: 'haunted-crypt-props', at: ['side', 'wall'], scatter: true, chance: 0.5 }),
        ...times(4, { object: KNIGHT, at: 'wall', scatter: true, chance: 0.5 }),
        ...times(4, { object: 'iron-candelabrum-tall', at: ['side', 'wall'], scatter: true, chance: 0.7 }),
        ...times(4, { object: { 'pew-short-broken-horizontal': 0.5, 'pew-short-overturned-horizontal': 0.5 }, sheet: 'church-props', at: 'open', scatter: true, chance: 0.4 }),
        ...times(4, { object: 'candle-cluster-floor', at: 'open', scatter: true, chance: 0.6, walkable: true }),
      ],
      alcove: [
        { object: { 'sarcophagus-horizontal': 0.5, 'sarcophagus-open-horizontal': 0.5 }, sheet: 'church-props', at: ['south', 'wall'], chance: 0.5 },
        { object: { 'skull-candle': 0.5, 'candle-stand-out': 0.5 }, at: ['side', 'wall'], chance: 0.6 },
        { object: 'reliquary-chest', sheet: 'haunted-crypt-props', at: ['wall', 'side', 'south'], chance: 0.3 },
      ],
    },
  },
  // The Vesper rooms (`CONFIG.hauntedRoomInteriors`): the portrait gallery's armour and candelabras, the library's shelves,
  // the parlour's chairs, the dining hall's rotten banquet, Father Crane's vestry wardrobe and wax-drowned saints.
  'haunted-house': {
    seedSalt: 0xF0D5,
    sheet: 'haunted-church-props',
    zones: {
      gallery: [
        ...[0.9, 0.7, 0.5].map((chance) => ({ object: KNIGHT, at: 'wall', chance })),
        { object: { 'gargoyle-statue': 0.4, 'weeping-angel-statue': 0.6 }, at: 'wall', chance: 0.8 },
        { object: 'portrait-easel', at: ['wall', 'side'], chance: 0.8 },
        { object: 'chandelier-lit', at: 'open', chance: 0.9, walkable: true },
        ...[0.8, 0.5].map((chance) => ({ object: 'iron-candelabrum-tall', at: ['wall', 'side'], chance })),
        { object: 'candle-cluster-floor', at: 'open', chance: 0.6, walkable: true },
      ],
      library: [
        ...[0.95, 0.85, 0.6].map((chance) => ({ object: 'gothic-bookcase', at: 'wall', chance })),
        { object: 'gothic-bookcase-toppled', at: 'open', chance: 0.5 },
        { object: { 'gothic-armchair': 0.5, 'gothic-armchair-torn': 0.5 }, at: 'open', chance: 0.8 },
        { object: 'grandfather-clock', at: ['wall', 'side'], chance: 0.6 },
        { object: 'iron-candelabrum-tall', at: 'side', chance: 0.8 },
        { object: 'skull-candle', at: 'open', chance: 0.5 },
      ],
      parlour: [
        { object: { harpsichord: 0.6, 'harpsichord-smashed': 0.4 }, at: 'wall', chance: 0.95 },
        { object: 'grandfather-clock', at: ['wall', 'side'], chance: 0.9 },
        ...[0.9, 0.7, 0.4].map((chance) => ({ object: { 'gothic-armchair': 0.5, 'gothic-armchair-torn': 0.5 }, at: 'open', chance })),
        { object: 'chandelier-lit', at: 'open', chance: 0.7, walkable: true },
        { object: { 'jack-o-lantern': 0.6, 'jack-o-lantern-rotten': 0.4 }, at: ['side', 'open'], chance: 0.8 },
        { object: 'iron-candelabrum-tall', at: ['wall', 'side'], chance: 0.7 },
      ],
      dining: [
        { id: 'table', object: { 'banquet-table-horizontal': 0.75, 'banquet-table-overturned': 0.25 }, at: 'open' },
        ...[0.9, 0.9, 0.7, 0.7].map((chance) => ({ object: { 'gothic-armchair': 0.7, 'gothic-armchair-torn': 0.3 }, at: 'open', chance })),
        { object: { 'chandelier-lit': 0.7, 'chandelier-fallen': 0.3 }, at: 'open', chance: 0.9, walkable: true },
        ...[0.9, 0.6].map((chance) => ({ object: 'iron-candelabrum-tall', at: 'wall', chance })),
        { object: 'pumpkin-pile', at: ['side', 'wall'], chance: 0.7 },
        { object: { 'jack-o-lantern': 0.5, 'jack-o-lantern-rotten': 0.5 }, at: ['side', 'open'], chance: 0.8 },
      ],
      vestry: [
        { object: { 'vestry-wardrobe': 0.4, 'vestry-wardrobe-ransacked': 0.6 }, sheet: 'church-props', at: 'side' },
        { object: 'wick-shrine', at: 'wall', chance: 0.95 },
        { object: 'hooded-saint-statue', at: ['wall', 'side'], chance: 0.8 },
        { object: 'wax-effigy', sheet: 'haunted-crypt-props', at: ['wall', 'side'], chance: 0.8 },
        { object: 'ritual-bowl', sheet: 'haunted-crypt-props', at: 'open', chance: 0.6 },
        { object: 'candle-cluster-floor', at: 'open', chance: 0.8, walkable: true },
      ],
    },
  },
  // L1, the crypt (`haunted-crypt-props` + the church's sarcophagi and urns): wooden coffins along the walls, stacked
  // and broken open, family sarcophagi in the chambers, iron gate sections, tomb slabs in the floor, candles on skulls.
  'haunted-crypt': {
    seedSalt: 0xF0D2,
    sheet: 'haunted-crypt-props',
    zones: {
      tunnel: [
        ...[0.55, 0.4, 0.25].map((chance) => ({
          object: { 'wooden-coffin-horizontal': 0.45, 'wooden-coffin-open-horizontal': 0.3, 'wooden-coffin-broken-horizontal': 0.25 }, at: 'wall', scatter: true, chance,
        })),
        ...times(4, { object: { 'wooden-coffin-vertical': 0.6, 'wooden-coffin-open-vertical': 0.4 }, at: 'side', scatter: true, chance: 0.35 }),
        ...times(4, { object: { 'funerary-urn': 0.5, 'funerary-urn-smashed': 0.5 }, sheet: 'church-props', at: ['side', 'wall'], scatter: true, chance: 0.4 }),
        ...times(4, { object: 'skull-candle-cluster', at: ['side', 'wall'], scatter: true, chance: 0.35 }),
        ...times(4, { object: 'tomb-slab-floor', at: 'open', scatter: true, chance: 0.35, walkable: true }),
        ...times(4, { object: 'rusted-chains-floor', at: 'open', scatter: true, chance: 0.2, walkable: true }),
      ],
      junction: [
        ...times(4, { object: { 'sarcophagus-effigy-horizontal': 0.4, 'sarcophagus-effigy-robbed-horizontal': 0.3, 'sarcophagus-horizontal': 0.3 }, sheet: 'church-props', at: ['south', 'open'], scatter: true, chance: 0.8 }),
        ...times(4, { object: { 'sarcophagus-horizontal': 0.5, 'sarcophagus-open-horizontal': 0.5 }, sheet: 'church-props', at: ['open', 'wall'], scatter: true, chance: 0.5 }),
        ...times(4, { object: 'coffin-stack', at: ['wall', 'side'], scatter: true, chance: 0.5 }),
        ...times(4, { object: 'crypt-gate-iron', at: 'wall', scatter: true, chance: 0.35 }),
        ...times(4, { object: 'tomb-slab-broken', at: 'open', scatter: true, chance: 0.35 }),
        ...[0.7, 0.4].map((chance) => ({ object: { 'candelabra-lit': 0.5, 'candelabra-toppled-vertical': 0.5 }, sheet: 'church-props', at: ['side', 'wall'], scatter: true, chance })),
        ...times(4, { object: 'floor-candles', sheet: 'church-props', at: 'open', scatter: true, chance: 0.5 }),
      ],
      alcove: [
        { object: { 'wooden-coffin-open-horizontal': 0.5, 'wooden-coffin-broken-horizontal': 0.5 }, at: ['south', 'wall'], chance: 0.6 },
        { object: 'reliquary-chest', at: ['wall', 'side', 'south'], chance: 0.4 },
        { object: SKULLS, at: ['side', 'wall', 'south'], chance: 0.6 },
        { object: 'skeleton-sprawled-horizontal', sheet: 'church-props', at: ['south', 'wall'], chance: 0.3 },
      ],
    },
  },
  // L2, the catacombs: bone and skull piles, ossuary pillars, the Wick's ritual chambers (its black-wax altar, effigies,
  // blood bowls, an iron maiden, cages, the rack and the stocks), burial stubs heaped with the dead.
  'haunted-catacombs': {
    seedSalt: 0xF0D3,
    sheet: 'haunted-crypt-props',
    zones: {
      tunnel: [
        ...[0.5, 0.35, 0.25].map((chance) => ({ object: SKULLS, at: ['wall', 'side'], scatter: true, chance })),
        ...times(4, { object: 'ossuary-pillar', at: ['wall', 'side'], scatter: true, chance: 0.35 }),
        ...times(4, { object: 'skull-candle-cluster', at: ['side', 'wall'], scatter: true, chance: 0.3 }),
        ...times(4, { object: 'bones-scattered', sheet: 'vent-crawl-props', at: 'open', scatter: true, chance: 0.4, walkable: true }),
        ...times(4, { object: 'scattered-skulls', at: 'open', scatter: true, chance: 0.4, walkable: true }),
        ...times(4, { object: 'rusted-chains-floor', at: 'open', scatter: true, chance: 0.2, walkable: true }),
      ],
      junction: [
        { id: 'altar', object: 'wick-altar', at: ['south', 'wall', 'open'], scatter: true, chance: 0.55 },
        { object: 'wax-effigy', at: [{ beside: 'altar' }, 'side'], chance: 0.6 },
        { object: 'ritual-bowl', at: [{ beside: 'altar' }, 'open'], chance: 0.6 },
        ...times(4, { object: { 'iron-maiden': 0.5, 'iron-maiden-open': 0.5 }, at: ['wall', 'side'], scatter: true, chance: 0.4 }),
        ...times(4, { object: 'hanging-cage', at: ['wall', 'side', 'open'], scatter: true, chance: 0.45 }),
        ...times(4, { object: { 'torture-rack-horizontal': 0.6, stocks: 0.4 }, at: ['open', 'wall'], scatter: true, chance: 0.35 }),
        ...times(4, { object: { 'skull-pyramid': 0.5, 'bone-pile-large': 0.5 }, at: ['side', 'wall', 'south'], scatter: true, chance: 0.6 }),
        ...times(4, { object: 'ossuary-pillar', at: 'open', scatter: true, chance: 0.4 }),
        ...times(4, { object: 'skull-candle-cluster', at: ['side', 'open'], scatter: true, chance: 0.5 }),
      ],
      alcove: [
        { object: { 'bone-pile-large': 0.5, 'skull-pyramid': 0.5 }, at: ['south', 'wall', 'side'], chance: 0.6 },
        { object: SKULLS, at: ['side', 'wall', 'south'], chance: 0.6 },
        { object: 'wooden-coffin-broken-horizontal', at: ['south', 'wall'], chance: 0.3 },
        { object: 'reliquary-chest', at: ['wall', 'side', 'south'], chance: 0.25 },
      ],
    },
  },
  // L3, The Hollow (`haunted-depths-props` + the mine's own): stalagmites and rubble, collapsed timbering and cribs,
  // dead lanterns, carts full of bones, skulls in the dirt, glowing mushrooms; the Hollow Saint's bone altar and throne
  // in the shrine, wax pillars round it, candle niches and webbed corpses.
  'the-hollow': {
    seedSalt: 0xF0D4,
    sheet: 'haunted-depths-props',
    zones: {
      tunnel: [
        ...[0.5, 0.35, 0.2].map((chance) => ({ object: { stalagmite: 0.4, 'stalagmite-broken': 0.3, 'stalagmite-cluster-horizontal': 0.3 }, at: ['wall', 'side', 'open'], scatter: true, chance })),
        ...times(4, { object: { 'timber-prop-collapsed-horizontal': 0.6, 'timber-crib': 0.4 }, at: ['wall', 'side'], scatter: true, chance: 0.4 }),
        ...times(4, { object: { 'miner-lantern-post-out': 0.7, 'miner-lantern-post': 0.3 }, sheet: 'mine-props', at: ['wall', 'side'], scatter: true, chance: 0.35 }),
        ...times(4, { object: 'mine-cart-bones-horizontal', at: 'wall', scatter: true, chance: 0.25 }),
        ...times(4, { object: { 'skulls-in-dirt-variation-1': 1, 'skulls-in-dirt-variation-2': 1, 'skulls-in-dirt-variation-3': 1 }, at: 'open', scatter: true, chance: 0.6, walkable: true }),
        ...times(4, { object: { 'skulls-in-dirt-variation-1': 1, 'skulls-in-dirt-variation-2': 1, 'bone-strewn-rubble': 1 }, at: 'open', scatter: true, chance: 0.4, walkable: true }),
        ...times(4, { object: 'cave-mushroom-glow', at: 'open', scatter: true, chance: 0.4, walkable: true }),
        ...times(4, { object: { 'rock-medium-variation-1': 1, 'rock-medium-variation-2': 1, 'rock-medium-variation-3': 1 }, sheet: 'boulders', at: ['wall', 'side'], scatter: true, chance: 0.35 }),
      ],
      junction: [
        ...times(4, { object: { 'cave-in': 0.6, 'cave-in-large-horizontal': 0.4 }, sheet: 'mine-props', at: ['wall', 'south'], scatter: true, chance: 0.4 }),
        ...times(4, { object: 'ore-chute-wreck', at: ['wall', 'side'], scatter: true, chance: 0.35 }),
        ...times(4, { object: 'webbed-corpse-horizontal', at: ['wall', 'south', 'open'], scatter: true, chance: 0.4 }),
        ...times(4, { object: 'wax-pillar-cave', at: ['side', 'open'], scatter: true, chance: 0.5 }),
        ...times(4, { object: 'candle-niche-rock', at: ['side', 'wall'], scatter: true, chance: 0.5 }),
        ...times(4, { object: 'skull-on-rock', at: 'open', scatter: true, chance: 0.5 }),
        ...times(4, { object: { 'stalagmite-cluster-horizontal': 0.6, stalagmite: 0.4 }, at: 'open', scatter: true, chance: 0.5 }),
        ...times(4, { object: 'miner-skeleton-horizontal', sheet: 'mine-props', at: ['south', 'open', 'wall'], scatter: true, chance: 0.3 }),
        ...times(4, { object: 'cave-mushroom-glow', at: 'open', scatter: true, chance: 0.6, walkable: true }),
      ],
      alcove: [
        { object: { 'cave-in': 0.6, 'cave-in-large-horizontal': 0.4 }, sheet: 'mine-props', at: ['wall', 'south', 'side'], chance: 0.5 },
        { object: 'webbed-corpse-horizontal', at: ['south', 'wall'], chance: 0.35 },
        { object: 'rope-ladder-coil', at: 'open', chance: 0.3, walkable: true },
        { object: { 'skulls-in-dirt-variation-2': 1, 'skulls-in-dirt-variation-3': 1 }, at: 'open', chance: 0.5, walkable: true },
      ],
      shrine: [
        { id: 'altar', object: 'bone-altar-horizontal', at: ['south', 'open'] },
        { object: 'bone-throne', at: [{ beside: 'altar' }, 'open'] },
        ...[1, 1, 0.8, 0.6].map((chance) => ({ object: 'wax-pillar-cave', at: 'open', scatter: true, chance })),
        ...[0.8, 0.6].map((chance) => ({ object: 'skull-on-rock', at: 'open', scatter: true, chance })),
        ...times(4, { object: { 'skulls-in-dirt-variation-1': 1, 'skulls-in-dirt-variation-3': 1 }, at: 'open', scatter: true, chance: 0.8, walkable: true }),
      ],
      'shrine-rim': [
        ...[0.9, 0.7, 0.5].map((chance) => ({ object: 'candle-niche-rock', at: ['side', 'wall'], scatter: true, chance })),
        ...[0.7, 0.5].map((chance) => ({ object: 'webbed-corpse-horizontal', at: ['wall', 'south'], scatter: true, chance })),
        ...times(4, { object: { stalagmite: 0.5, 'stalagmite-broken': 0.5 }, at: ['side', 'wall'], scatter: true, chance: 0.6 }),
      ],
    },
  },
};
