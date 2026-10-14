// `CONFIG.furnitureSets` — Hollis County Airport's interiors (config/interiors/airport.mjs): the `airport-props` set
// over reused clinic waiting chairs, lab-entrance stanchions / luggage, retail, comms, garage, warehouse, armory, guard
// desk and police pieces, and an aircraft from `airfield-aircraft` in the hangar bays.

const times = (n, piece) => Array(n).fill(piece);
const CHAIRS = { ransacked: { 'waiting-chairs-toppled-horizontal': 0.5, 'waiting-chairs-horizontal': 0.5 } };
const LUGGAGE = { 'luggage-pile-horizontal': 0.4, 'suitcase-stack': 0.3, 'duffel-bags': 0.3 };
const LUGGAGE_RIFLED = { 'luggage-pile-rifled-horizontal': 0.4, 'suitcase-stack-rifled': 0.3, 'duffel-bags-rifled': 0.3 };

export const AIRPORT_FURNITURE = {
  // Terminal — check-in: the airline counters along the north wall either side of the door, kiosks and a CRT
  // flight-info pylon beside them, queue stanchions in the hall, a trolley and dropped bags; baggage claim: the
  // carousels, trolleys and luggage; security: the X-ray belt on the wall, the walk-through detector (walkable)
  // in the lane, the screener's desk, stanchions; lounge: the gate podium, seat rows, a vending machine.
  'airport-terminal': {
    seedSalt: 0xA1D0,
    sheet: 'airport-props',
    zones: {
      checkin: [
        ...[1, 0.9, 0.6].map((chance, n) => ({
          id: `counter${n}`, object: 'checkin-counter-horizontal', at: 'wall', doorColumn: 'off', chance,
          skins: { ransacked: { 'checkin-counter-ransacked-horizontal': 0.7, 'checkin-counter-horizontal': 0.3 } },
        })),
        { object: 'ticket-kiosk', at: [{ beside: 'counter0' }, 'wall'], doorColumn: 'off', chance: 0.7 },
        { object: { 'flight-info-monitor': 1 }, at: [{ beside: 'counter1' }, 'wall', 'side'], doorColumn: 'off', chance: 0.8, skins: { ransacked: { 'flight-info-monitor-smashed': 0.7, 'flight-info-monitor': 0.3 } } },
        ...times(2, { object: 'stanchions-horizontal', sheet: 'lab-entrance-props', at: 'open', scatter: true, doorColumn: 'off', chance: 0.7, skins: { ransacked: 'stanchions-knocked-horizontal' } }),
        { object: 'waiting-chairs-north-horizontal', sheet: 'clinic-props', at: 'south', doorColumn: 'off', chance: 0.7, skins: CHAIRS },
        { object: 'luggage-trolley', at: ['open', 'side'], scatter: true, doorColumn: 'off', chance: 0.6, skins: { ransacked: { 'luggage-trolley-tipped': 0.6, 'luggage-trolley': 0.4 } } },
        ...times(2, { object: LUGGAGE, sheet: 'lab-entrance-props', at: ['open', 'side', 'south'], scatter: true, doorColumn: 'off', chance: 0.5, skins: { ransacked: LUGGAGE_RIFLED } }),
        { object: 'vending-machine', sheet: 'motel-furniture', at: ['side', 'wall'], doorColumn: 'off', chance: 0.4, skins: { ransacked: { 'vending-machine-smashed': 0.75, 'vending-machine': 0.25 } } },
      ],
      baggage: [
        { object: 'baggage-carousel', at: 'open', chance: 1, skins: { abandoned: { 'baggage-carousel-luggage': 0.6, 'baggage-carousel': 0.4 }, ransacked: { 'baggage-carousel-jammed': 0.6, 'baggage-carousel-luggage': 0.4 } } },
        { object: 'baggage-carousel', at: 'open', chance: 0.5, skins: { ransacked: 'baggage-carousel-jammed' } },
        ...times(2, { object: 'luggage-trolley', at: ['side', 'open', 'south'], scatter: true, chance: 0.6, skins: { ransacked: { 'luggage-trolley-tipped': 0.6, 'luggage-trolley': 0.4 } } }),
        ...times(3, { object: LUGGAGE, sheet: 'lab-entrance-props', at: ['side', 'south', 'open'], scatter: true, chance: 0.55, skins: { ransacked: LUGGAGE_RIFLED } }),
        { object: 'flight-info-monitor', at: ['wall', 'side'], chance: 0.5, skins: { ransacked: { 'flight-info-monitor-smashed': 0.7, 'flight-info-monitor': 0.3 } } },
      ],
      security: [
        { id: 'xray', object: 'xray-scanner-horizontal', at: 'wall', chance: 1, skins: { ransacked: { 'xray-scanner-smashed-horizontal': 0.7, 'xray-scanner-horizontal': 0.3 } } },
        { object: 'metal-detector', at: ['open', 'side'], chance: 0.9, walkable: true, skins: { ransacked: { 'metal-detector-toppled': 0.6, 'metal-detector': 0.4 } } },
        { object: 'security-desk-horizontal', sheet: 'lab-entrance-props', at: ['south', 'wall'], chance: 0.8, skins: { ransacked: { 'security-desk-ransacked-horizontal': 0.7, 'security-desk-horizontal': 0.3 } } },
        { object: 'stanchions-horizontal', sheet: 'lab-entrance-props', at: 'open', chance: 0.5, skins: { ransacked: 'stanchions-knocked-horizontal' } },
        { object: LUGGAGE_RIFLED, sheet: 'lab-entrance-props', at: ['side', 'south'], chance: 0.5 },
      ],
      lounge: [
        { id: 'podium', object: 'gate-podium', at: 'wall', chance: 1 },
        { object: 'flight-info-monitor', at: [{ beside: 'podium' }, 'wall'], chance: 0.7, skins: { ransacked: { 'flight-info-monitor-smashed': 0.7, 'flight-info-monitor': 0.3 } } },
        { object: 'waiting-chairs-horizontal', sheet: 'clinic-props', at: 'wall', chance: 0.8, skins: CHAIRS },
        { object: 'waiting-chairs-double-horizontal', sheet: 'clinic-props', at: 'aisle', chance: 0.8, skins: { ransacked: { 'waiting-chairs-double-scattered-horizontal': 0.6, 'waiting-chairs-double-horizontal': 0.4 } } },
        { object: 'waiting-chairs-north-horizontal', sheet: 'clinic-props', at: 'south', chance: 0.8, skins: CHAIRS },
        { object: LUGGAGE, sheet: 'lab-entrance-props', at: ['side', 'open'], chance: 0.5, skins: { ransacked: LUGGAGE_RIFLED } },
      ],
    },
  },
  // Tower ops room: the duty desk and its chair, radio racks and a CRT, the filing cabinets.
  'airport-tower': {
    seedSalt: 0xA1D1,
    sheet: 'comms-props',
    zones: {
      ops: [
        { id: 'desk', object: 'comms-desk-horizontal', at: 'wall', doorColumn: 'off', skins: { ransacked: { 'comms-desk-smashed-horizontal': 0.7, 'comms-desk-horizontal': 0.3 } } },
        { object: 'office-chair', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.7, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair': 0.4 } } },
        ...times(2, { object: { 'equipment-rack': 0.5, 'equipment-rack-lit': 0.5 }, at: [{ beside: 'desk' }, 'wall', 'side'], doorColumn: 'off', chance: 0.7, skins: { ransacked: 'equipment-rack-gutted' } }),
        { object: 'crt-terminal-stand', at: ['side', 'wall'], doorColumn: 'off', chance: 0.6, skins: { ransacked: 'crt-terminal-stand-smashed' } },
        ...times(2, { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.6, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } } }),
      ],
    },
  },
  // Tower cab: the ATC consoles against the glass (a corner unit, a straight run), the radar scope console, the
  // flight-strip board, the signal light gun and the binoculars on their tripod, a chair or two.
  'airport-tower-cab': {
    seedSalt: 0xA1D2,
    sheet: 'airport-props',
    zones: {
      cab: [
        { id: 'console', object: 'atc-console-horizontal', at: 'wall', chance: 1, skins: { abandoned: { 'atc-console-horizontal': 0.5, 'atc-console-dead-horizontal': 0.5 }, ransacked: { 'atc-console-smashed-horizontal': 0.6, 'atc-console-dead-horizontal': 0.4 } } },
        { object: 'atc-console-horizontal', at: [{ beside: 'console' }, 'wall'], chance: 0.8, skins: { abandoned: { 'atc-console-dead-horizontal': 0.6, 'atc-console-horizontal': 0.4 }, ransacked: { 'atc-console-smashed-horizontal': 0.5, 'atc-console-dead-horizontal': 0.5 } } },
        { object: 'atc-console-corner', at: ['side', 'south'], chance: 0.8 },
        { object: 'radar-scope-console-horizontal', at: ['wall', 'south'], chance: 0.9, skins: { ransacked: 'radar-scope-console-dead-horizontal' } },
        { object: 'flight-strip-board-horizontal', at: ['wall', 'south', 'side'], chance: 0.9, skins: { ransacked: 'flight-strip-board-torn-horizontal' } },
        { object: 'signal-light-gun', at: ['side', 'south', 'open'], chance: 0.8 },
        { object: 'binoculars-tripod', at: ['side', 'south', 'open'], chance: 0.7 },
        ...times(2, { object: 'office-chair', sheet: 'police-props', at: 'open', scatter: true, chance: 0.5, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair': 0.4 } } }),
        { object: 'equipment-rack', sheet: 'comms-props', at: ['side', 'wall'], chance: 0.4, skins: { ransacked: 'equipment-rack-gutted' } },
      ],
    },
  },
  // Hangar bay: an aircraft on its ring of open floor first (a helicopter, a light plane or a fighter), the engine
  // on its stand, jacks, the wheel dolly and drop-tank cart, the parachute table and flight-gear rack, tool chests,
  // an engine hoist and parts racks; stores: racks and shelving. Shelter: the burnt fighter that crashed in, bomb
  // carts and trailers, ammo pallets and the launcher rack, a work light.
  'airport-hangar': {
    seedSalt: 0xA1D3,
    sheet: 'airport-props',
    zones: {
      bay: [
        {
          object: { 'utility-helicopter-horizontal': 1, 'attack-helicopter-horizontal': 0.8, 'light-plane-horizontal': 0.6, 'fighter-jet-horizontal': 0.6 }, sheet: 'airfield-aircraft', at: 'open', chance: 0.9,
          skins: { ransacked: { 'utility-helicopter-crashed-horizontal': 0.4, 'attack-helicopter-burnt-horizontal': 0.3, 'light-plane-flipped-horizontal': 0.3 } },
        },
        { object: 'jet-engine-stand', at: ['wall', 'side', 'open'], chance: 0.8, skins: { ransacked: { 'jet-engine-stand-stripped': 0.6, 'jet-engine-stand': 0.4 } } },
        ...times(2, { object: 'aircraft-jack', at: ['open', 'side'], scatter: true, chance: 0.6 }),
        { object: { 'aircraft-wheel-dolly': 0.5, 'drop-tank-cart-horizontal': 0.5 }, at: ['side', 'south', 'open'], scatter: true, chance: 0.6 },
        { object: 'parachute-table-horizontal', at: ['wall', 'south'], chance: 0.5, skins: { ransacked: { 'parachute-table-ransacked-horizontal': 0.7, 'parachute-table-horizontal': 0.3 } } },
        { object: 'flight-gear-rack', at: ['side', 'wall'], chance: 0.5, skins: { ransacked: { 'flight-gear-rack-looted': 0.7, 'flight-gear-rack': 0.3 } } },
        { object: 'tool-chest-rolling', sheet: 'garage-props', at: ['side', 'wall', 'south'], chance: 0.7, skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.7, 'tool-chest-rolling': 0.3 } } },
        { object: 'engine-hoist', sheet: 'garage-props', at: ['side', 'open'], chance: 0.4 },
        { object: { 'workbench-horizontal': 1 }, sheet: 'garage-props', at: ['wall', 'south'], chance: 0.5, skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } } },
        { object: { 'parts-shelving': 1 }, sheet: 'garage-props', at: ['side', 'wall'], chance: 0.5, skins: { ransacked: { 'parts-shelving-looted': 0.7, 'parts-shelving': 0.3 } } },
      ],
      stores: [
        ...times(2, { object: { 'parts-shelving-vertical': 1 }, sheet: 'garage-props', at: 'side', chance: 0.7, skins: { ransacked: { 'parts-shelving-looted-vertical': 0.7, 'parts-shelving-vertical': 0.3 } } }),
        { object: 'jerry-cans-olive', sheet: 'garage-props', at: ['side', 'south'], chance: 0.5 },
      ],
      shelter: [
        { object: 'fighter-jet-burnt-horizontal', sheet: 'airfield-aircraft', at: 'open', chance: 0.6 },
        ...times(2, { object: { 'bomb-cart-horizontal': 0.6, 'drop-tank-cart-horizontal': 0.4 }, at: ['wall', 'side', 'south', 'open'], scatter: true, chance: 0.7 }),
        { object: { 'bomb-trailer-horizontal': 0.5, 'bomb-trailer-empty-horizontal': 0.5 }, sheet: 'airfield-props', at: ['south', 'wall', 'open'], chance: 0.6 },
        ...times(2, { object: 'ammo-can-pallet-horizontal', sheet: 'armory-props', at: ['wall', 'side', 'south'], scatter: true, chance: 0.5, skins: { ransacked: { 'ammo-can-pallet-looted-horizontal': 0.7, 'ammo-can-pallet-horizontal': 0.3 } } }),
        { object: 'launcher-rack-horizontal', sheet: 'armory-props', at: ['wall', 'side'], chance: 0.4, skins: { ransacked: 'launcher-rack-empty-horizontal' } },
        { object: { 'work-light-tripod': 0.4, 'work-light-tripod-red': 0.3, 'work-light-tripod-dead': 0.3 }, sheet: 'bunker-l1-props', at: ['side', 'open'], chance: 0.6 },
        { object: 'aircraft-jack', at: ['open', 'side'], chance: 0.4 },
      ],
    },
  },
  // Gatehouse: the MP desk and its chair, the radio, the weapons rack and arms locker, the files; a bunk and a toilet
  // in the holding cell.
  'airport-gatehouse': {
    seedSalt: 0xA1D4,
    sheet: 'bunker-l1-props',
    zones: {
      post: [
        { id: 'desk', object: 'guard-desk-horizontal', at: 'wall', doorColumn: 'off', skins: { ransacked: { 'guard-desk-ransacked-horizontal': 0.7, 'guard-desk-horizontal': 0.3 } } },
        { object: 'office-chair', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.7, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair': 0.4 } } },
        { object: 'comms-desk-horizontal', sheet: 'comms-props', at: ['wall', 'south'], doorColumn: 'off', chance: 0.5, skins: { ransacked: 'comms-desk-smashed-horizontal' } },
        { object: 'weapon-rack-horizontal', sheet: 'police-props', at: ['wall', 'south'], doorColumn: 'off', chance: 0.7, skins: { ransacked: 'weapon-rack-empty-horizontal' } },
        { object: 'gun-locker', sheet: 'station-furniture', at: ['side', 'wall'], doorColumn: 'off', chance: 0.5, skins: { ransacked: 'gun-locker-open' } },
        { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.5, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } } },
      ],
      cell: [
        { object: 'cell-bunk-vertical', sheet: 'police-props', at: 'side', chance: 0.9, skins: { ransacked: 'cell-bunk-stripped-vertical' } },
        { object: 'cell-toilet', sheet: 'police-props', at: ['south', 'side'], chance: 0.7, skins: { ransacked: 'cell-toilet-filthy' } },
      ],
    },
  },
};
