// `CONFIG.furnitureSets` — police station, evidence room, fire station, fire dorm.

export const CIVIC_FURNITURE = {
  // The police station (`CONFIG.policeInteriors`), from the `police-props` sheet: the motel's front desk
  // in the lobby, CRT terminal desks with office chairs pulled up and steel filing cabinets in the
  // bullpen, weapon racks on the wall beside the gun lockers and an ammo rack in the armory, slab
  // bunks and a stainless toilet in the holding cells.
  police: {
    seedSalt: 0x9F17,
    sheet: 'police-props',
    zones: {
      lobby: [
        {
          object: 'front-desk-horizontal', sheet: 'motel-furniture', at: ['open', 'wall'],
          skins: { ransacked: { 'front-desk-ransacked-horizontal': 0.75, 'front-desk-horizontal': 0.25 } },
        },
        {
          object: 'office-chair', at: 'side', chance: 0.5,
          skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair': 0.4 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.5,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
      ],
      bullpen: [
        {
          id: 'desk', object: 'bullpen-desk-terminal-horizontal', at: 'wall',
          skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
        },
        {
          object: 'office-chair-facing-north', at: { foot: 'desk' },
          skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
        },
        {
          id: 'desk2', object: 'bullpen-desk-terminal-horizontal', at: [{ beside: 'desk' }, 'wall'], chance: 0.8,
          skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
        },
        {
          object: 'office-chair-facing-north', at: { foot: 'desk2' },
          skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
        },
        {
          id: 'desk3', object: 'bullpen-desk-terminal-horizontal', at: 'open', chance: 0.5,
          skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
        },
        {
          object: 'office-chair', at: { front: 'desk3', gap: 0 },
          skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair': 0.5 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'desk2' }, { beside: 'desk' }, 'wall', 'side'],
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.6,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        {
          object: 'bookshelf', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.3,
          skins: { ransacked: { 'bookshelf-sparse': 0.6, 'bookshelf-toppled-horizontal': 0.25, 'bookshelf': 0.15 } },
        },
      ],
      armory: [
        {
          id: 'rack', object: 'weapon-rack-horizontal', at: 'wall',
          skins: { abandoned: { 'weapon-rack-horizontal': 0.6, 'weapon-rack-empty-horizontal': 0.4 }, ransacked: { 'weapon-rack-empty-horizontal': 0.85, 'weapon-rack-horizontal': 0.15 } },
        },
        {
          id: 'locker', object: 'gun-locker', sheet: 'station-furniture', at: [{ beside: 'rack' }, 'wall', 'side'],
          skins: { abandoned: { 'gun-locker': 0.7, 'gun-locker-open': 0.3 }, ransacked: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
        },
        {
          object: 'weapon-rack-horizontal', at: [{ beside: 'locker' }, { beside: 'rack' }, 'wall'], chance: 0.6,
          skins: { abandoned: { 'weapon-rack-horizontal': 0.5, 'weapon-rack-empty-horizontal': 0.5 }, ransacked: { 'weapon-rack-empty-horizontal': 0.9, 'weapon-rack-horizontal': 0.1 } },
        },
        {
          object: 'gun-locker', sheet: 'station-furniture', at: [{ beside: 'locker' }, 'wall', 'side'], chance: 0.5,
          skins: { abandoned: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, ransacked: { 'gun-locker-open': 0.85, 'gun-locker': 0.15 } },
        },
        {
          object: 'ammo-rack', sheet: 'retail-props', at: 'side', chance: 0.6,
          skins: { abandoned: { 'ammo-rack': 0.6, 'ammo-rack-looted': 0.4 }, ransacked: { 'ammo-rack-looted': 0.85, 'ammo-rack': 0.15 } },
        },
      ],
      cells: [
        {
          object: 'cell-bunk-vertical', at: ['side', 'wall'],
          skins: { ransacked: { 'cell-bunk-stripped-vertical': 0.7, 'cell-bunk-vertical': 0.3 } },
        },
        {
          object: 'cell-toilet', at: ['wall', 'side'],
          skins: { abandoned: { 'cell-toilet': 0.6, 'cell-toilet-filthy': 0.4 }, ransacked: { 'cell-toilet-filthy': 0.8, 'cell-toilet': 0.2 } },
        },
        {
          object: 'cell-bunk-vertical', at: 'side', chance: 0.5,
          skins: { ransacked: { 'cell-bunk-stripped-vertical': 0.7, 'cell-bunk-vertical': 0.3 } },
        },
      ],
    },
  },
  // The police evidence room (`CONFIG.evidenceRoomInteriors`, the station basement, MULTI-LEVEL), from
  // `lower-level-props`: intake — the property counter on the north wall off the stair's column, the
  // clerk's chair at its foot, filing cabinets, evidence locker banks and a shelf along the walls; the
  // lockup behind the cage pier — rows of evidence shelving on every wall, a locker bank. `ransacked`:
  // boxes tipped, bags torn, lockers crowbarred.
  'evidence-room': {
    seedSalt: 0xE7A5,
    sheet: 'lower-level-props',
    zones: {
      intake: [
        {
          id: 'counter', object: 'property-counter-horizontal', at: 'wall', doorColumn: 'off',
          skins: { abandoned: { 'property-counter-horizontal': 0.85, 'property-counter-ransacked-horizontal': 0.15 }, ransacked: { 'property-counter-ransacked-horizontal': 0.8, 'property-counter-horizontal': 0.2 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'counter' }, chance: 0.8,
          skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'counter' }, 'wall', 'side'], doorColumn: 'off', chance: 0.7,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        ...[0.85, 0.5].map((chance) => ({
          object: 'evidence-locker', at: ['side', 'wall'], doorColumn: 'off', chance,
          skins: { abandoned: { 'evidence-locker': 0.8, 'evidence-locker-pried': 0.2 }, ransacked: { 'evidence-locker-pried': 0.8, 'evidence-locker': 0.2 } },
        })),
        {
          object: 'evidence-shelf-vertical', at: 'side', chance: 0.5,
          skins: { abandoned: { 'evidence-shelf-vertical': 0.85, 'evidence-shelf-ransacked-vertical': 0.15 }, ransacked: { 'evidence-shelf-ransacked-vertical': 0.75, 'evidence-shelf-vertical': 0.25 } },
        },
        {
          object: 'evidence-shelf-horizontal', at: 'south', doorColumn: 'off', chance: 0.45,
          skins: { abandoned: { 'evidence-shelf-horizontal': 0.85, 'evidence-shelf-ransacked-horizontal': 0.15 }, ransacked: { 'evidence-shelf-ransacked-horizontal': 0.75, 'evidence-shelf-horizontal': 0.25 } },
        },
      ],
      lockup: [
        ...[1, 0.9, 0.85, 0.7].map((chance) => ({
          object: 'evidence-shelf-horizontal', at: ['wall', 'south'], chance,
          skins: { abandoned: { 'evidence-shelf-horizontal': 0.85, 'evidence-shelf-ransacked-horizontal': 0.15 }, ransacked: { 'evidence-shelf-ransacked-horizontal': 0.75, 'evidence-shelf-horizontal': 0.25 } },
        })),
        ...[0.9, 0.8, 0.6, 0.4].map((chance) => ({
          object: 'evidence-shelf-vertical', at: 'side', chance,
          skins: { abandoned: { 'evidence-shelf-vertical': 0.85, 'evidence-shelf-ransacked-vertical': 0.15 }, ransacked: { 'evidence-shelf-ransacked-vertical': 0.75, 'evidence-shelf-vertical': 0.25 } },
        })),
        {
          object: 'evidence-locker', at: 'side', chance: 0.35,
          skins: { abandoned: { 'evidence-locker': 0.8, 'evidence-locker-pried': 0.2 }, ransacked: { 'evidence-locker-pried': 0.8, 'evidence-locker': 0.2 } },
        },
      ],
    },
  },
  // The fire station's upstairs dorm (`fireDormInteriors`): bunks along the north wall with footlockers at
  // their feet, gear lockers, the captain's desk, and the brass pole down through its railed floor hole.
  'fire-dorm': {
    seedSalt: 0xF13F,
    sheet: 'station-furniture',
    zones: {
      dorm: [
        { object: 'fireman-pole-hole', sheet: 'level-props', at: 'open', southFirst: true },
        { id: 'bunk1', object: 'bunk-bed-vertical', at: 'wall', skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk1' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'bunk2', object: 'bunk-bed-vertical', at: [{ beside: 'bunk1' }, 'wall'], skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk2' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'locker1', object: 'wall-locker', at: { beside: 'bunk2' }, chance: 0.6, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
        { id: 'bunk3', object: 'bunk-bed-vertical', at: [{ beside: 'locker1' }, { beside: 'bunk2' }, 'wall'], chance: 0.85, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk3' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'bunk4', object: 'bunk-bed-vertical', at: [{ beside: 'bunk3' }, 'wall'], chance: 0.6, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        {
          object: 'turnout-locker', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.6,
          skins: { ransacked: { 'turnout-locker-looted': 0.8, 'turnout-locker': 0.2 } },
        },
        { object: 'co-desk-horizontal', at: ['south', 'side'], chance: 0.7, skins: { ransacked: { 'co-desk-ransacked-horizontal': 0.7, 'co-desk-horizontal': 0.3 } } },
        { object: 'wall-locker', at: ['side', 'south'], chance: 0.5, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
      ],
    },
  },
  // The fire station (`CONFIG.fireStationInteriors`): the `firehouse-props` pumper parked in the truck
  // bay off the door column (wrecked when ransacked), turnout gear lockers and hose racks round its
  // walls, the fireman pole, the garage's shelving and tool chest; a row of bunks with footlockers and
  // wall lockers; the house kitchen run and the cabin table in the kitchen.
  'fire-station': {
    seedSalt: 0xF130,
    sheet: 'station-furniture',
    zones: {
      bay: [
        {
          object: 'fire-truck-vertical', sheet: 'firehouse-props', at: 'open', southFirst: true, doorColumn: 'off', chance: 0.97,
          skins: {
            abandoned: { 'fire-truck-vertical': 0.8, 'fire-truck-wrecked-vertical': 0.2 },
            ransacked: { 'fire-truck-wrecked-vertical': 0.7, 'fire-truck-vertical': 0.3 },
          },
        },
        {
          object: 'turnout-locker-bank', sheet: 'firehouse-props', at: ['wall', 'side'],
          skins: {
            abandoned: { 'turnout-locker-bank': 0.75, 'turnout-locker-bank-looted': 0.25 },
            ransacked: { 'turnout-locker-bank-looted': 0.8, 'turnout-locker-bank': 0.2 },
          },
        },
        {
          object: 'turnout-locker', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.7,
          skins: {
            abandoned: { 'turnout-locker': 0.75, 'turnout-locker-looted': 0.25 },
            ransacked: { 'turnout-locker-looted': 0.8, 'turnout-locker': 0.2 },
          },
        },
        {
          object: 'hose-rack', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.8,
          skins: { abandoned: { 'hose-rack': 0.7, 'hose-rack-empty': 0.3 }, ransacked: { 'hose-rack-empty': 0.75, 'hose-rack': 0.25 } },
        },
        { object: 'fireman-pole', sheet: 'firehouse-props', at: 'open', chance: 0.55 },
        {
          object: 'turnout-locker', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.4,
          skins: {
            abandoned: { 'turnout-locker': 0.75, 'turnout-locker-looted': 0.25 },
            ransacked: { 'turnout-locker-looted': 0.8, 'turnout-locker': 0.2 },
          },
        },
        {
          object: 'hose-rack', sheet: 'firehouse-props', at: ['side', 'wall'], chance: 0.4,
          skins: { abandoned: { 'hose-rack': 0.7, 'hose-rack-empty': 0.3 }, ransacked: { 'hose-rack-empty': 0.75, 'hose-rack': 0.25 } },
        },
        {
          object: 'shelving-rack-stocked-vertical', sheet: 'garage-props', at: 'side', chance: 0.4,
          skins: { ransacked: { 'shelving-rack-sparse-vertical': 0.7, 'shelving-rack-stocked-vertical': 0.3 } },
        },
        {
          object: 'tool-chest-rolling', sheet: 'garage-props', at: ['side', 'wall'], chance: 0.4,
          skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
        },
        { object: 'gas-can', sheet: 'garage-props', at: ['side', 'open'], southFirst: true, chance: 0.4 },
      ],
      bunks: [
        { id: 'bunk1', object: 'bunk-bed-vertical', at: 'wall', skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk1' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'locker1', object: 'wall-locker', at: { beside: 'bunk1' }, chance: 0.6, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
        { id: 'bunk2', object: 'bunk-bed-vertical', at: [{ beside: 'locker1' }, { beside: 'bunk1' }, 'wall'], skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk2' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'bunk3', object: 'bunk-bed-vertical', at: [{ beside: 'bunk2' }, 'wall'], chance: 0.8, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk3' }, chance: 0.8, skins: { ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { object: 'wall-locker', at: ['side', 'wall'], chance: 0.5, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
      ],
      kitchen: [
        {
          object: { fridge: 0.75, 'fridge-open-broken': 0.25 }, sheet: 'house-furniture', at: 'wall',
          skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
        },
        { object: 'kitchen-counter-sink-horizontal', sheet: 'house-furniture', at: 'wall' },
        { object: 'stove', sheet: 'house-furniture', at: 'wall' },
        { object: 'kitchen-counter-horizontal', sheet: 'house-furniture', at: 'wall', chance: 0.6 },
        { id: 'table', object: 'wood-table-horizontal', sheet: 'cabin-furniture', at: ['open', 'south'], chance: 0.85 },
        {
          object: 'folding-chair-steel', at: [{ beside: 'table' }, 'open'], chance: 0.8,
          skins: { ransacked: { 'folding-chair-steel-toppled': 0.7, 'folding-chair-steel': 0.3 } },
        },
      ],
    },
  },
};
