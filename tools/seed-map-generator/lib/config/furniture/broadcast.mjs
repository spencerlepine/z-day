// `CONFIG.furnitureSets` — WKZD Radio Hill's interiors (config/interiors/broadcast.mjs), from the `broadcast-props` sheet
// (transmitter banks, the mixing console, the studio desk with its boom mic, mic stands, tape-reel shelves, the ON AIR
// light box, floor cable runs) over reused `comms-props` racks, `utility-props` switchgear / generators / gauges,
// `lab-office-props` console and tape drive, `station-furniture` chairs and filing cabinets.

const BANK = { abandoned: { 'transmitter-bank': 0.35, 'transmitter-bank-dead': 0.55, 'transmitter-bank-smashed': 0.1 }, ransacked: { 'transmitter-bank-smashed': 0.55, 'transmitter-bank-dead': 0.45 } };
const CABLE = { object: { 'cable-run-horizontal': 0.6, 'cable-run-vertical': 0.4 }, at: 'open', walkable: true, scatter: true };

export const BROADCAST_FURNITURE = {
  // Transmitter floor: banks of transmitter cabinets along the back wall and a free-standing row down the middle,
  // switchgear and equipment racks down the sides, cable runs over the floor. Control room: the engineer's console on
  // the north wall with a chair at it, the duty desk, the tape drive and a filing cabinet.
  'broadcast-transmitter-hall': {
    seedSalt: 0xB2D0,
    sheet: 'broadcast-props',
    zones: {
      floor: [
        { object: 'transmitter-bank', at: 'wall', doorColumn: 'off', skins: BANK },
        { object: 'transmitter-bank', at: 'wall', doorColumn: 'off', chance: 0.8, skins: BANK },
        { object: 'transmitter-bank', at: ['aisle', 'open'], doorColumn: 'off', chance: 0.8, scatter: true, skins: BANK },
        { object: 'transmitter-bank', at: ['south', 'aisle'], doorColumn: 'off', chance: 0.5, skins: BANK },
        ...[0.9, 0.6].map((chance) => ({
          object: 'switchgear-cabinet', sheet: 'utility-props', at: 'side', chance,
          skins: { ransacked: { 'switchgear-cabinet-burnt': 0.6, 'switchgear-cabinet': 0.4 } },
        })),
        {
          object: 'equipment-rack', sheet: 'comms-props', at: 'side', chance: 0.7,
          skins: { abandoned: { 'equipment-rack': 0.45, 'equipment-rack-lit': 0.4, 'equipment-rack-gutted': 0.15 }, ransacked: { 'equipment-rack-gutted': 0.7, 'equipment-rack': 0.3 } },
        },
        { object: 'gauge-panel', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.5, skins: { ransacked: 'gauge-panel-smashed' } },
        CABLE, CABLE, { ...CABLE, chance: 0.6 },
      ],
      control: [
        {
          id: 'console', object: 'control-console-lit-horizontal', sheet: 'lab-office-props', at: ['wall', 'side'],
          skins: { abandoned: { 'control-console-lit-horizontal': 0.5, 'control-console-horizontal': 0.5 }, ransacked: { 'control-console-smashed-horizontal': 0.7, 'control-console-horizontal': 0.3 } },
        },
        { object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'console' }, chance: 0.8, skins: { ransacked: { 'folding-chair-steel-toppled': 0.7, 'folding-chair-steel': 0.3 } } },
        {
          object: 'comms-desk-horizontal', sheet: 'comms-props', at: ['wall', 'south', 'side'], chance: 0.6,
          skins: { ransacked: { 'comms-desk-smashed-horizontal': 0.75, 'comms-desk-horizontal': 0.25 } },
        },
        { object: 'tape-drive', sheet: 'lab-office-props', at: ['side', 'south'], chance: 0.6, skins: { ransacked: 'tape-drive-smashed' } },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.6,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
      ],
    },
  },
  // Studio wing. Control room: the mixing console on the north wall, its operator's chair, tape-reel shelves and the
  // equipment racks along the walls. Studio A: the ON AIR light box, the presenter's desk with its boom mic, a chair at
  // it, guest mics on stands, another tape shelf; mic cables over the carpet.
  'broadcast-studio': {
    seedSalt: 0xB2D1,
    sheet: 'broadcast-props',
    zones: {
      control: [
        {
          id: 'console', object: 'mixing-console', at: ['wall', 'south'],
          skins: { ransacked: { 'mixing-console-ransacked': 0.75, 'mixing-console': 0.25 } },
        },
        { object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'console' }, chance: 0.75, skins: { ransacked: { 'folding-chair-steel-toppled': 0.7, 'folding-chair-steel': 0.3 } } },
        ...[1, 0.6].map((chance) => ({
          object: 'tape-reel-shelf', at: ['wall', 'side', 'south'], chance,
          skins: { abandoned: { 'tape-reel-shelf': 0.6, 'tape-reel-shelf-spilled': 0.4 }, ransacked: 'tape-reel-shelf-spilled' },
        })),
        {
          object: 'equipment-rack', sheet: 'comms-props', at: 'side', chance: 0.6,
          skins: { abandoned: { 'equipment-rack': 0.5, 'equipment-rack-lit': 0.5 }, ransacked: { 'equipment-rack-gutted': 0.7, 'equipment-rack': 0.3 } },
        },
        { object: 'tape-drive', sheet: 'lab-office-props', at: ['side', 'south'], chance: 0.4, skins: { ransacked: 'tape-drive-smashed' } },
        { ...CABLE, chance: 0.6 },
      ],
      booth: [
        { object: 'on-air-sign', at: ['wall', 'side', 'south'], skins: { abandoned: { 'on-air-sign': 0.6, 'on-air-sign-dark': 0.4 }, ransacked: 'on-air-sign-dark' } },
        { id: 'desk', object: 'studio-desk-mic', at: ['wall', 'south', 'open'], skins: { ransacked: { 'studio-desk-mic-ransacked': 0.75, 'studio-desk-mic': 0.25 } } },
        { object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'desk' }, chance: 0.8, skins: { ransacked: { 'folding-chair-steel-toppled': 0.7, 'folding-chair-steel': 0.3 } } },
        ...[0.9, 0.6].map((chance) => ({
          object: 'microphone-stand', at: ['open', 'side'], chance, scatter: true,
          skins: { abandoned: { 'microphone-stand': 0.6, 'microphone-stand-knocked-over': 0.4 }, ransacked: { 'microphone-stand-knocked-over': 0.8, 'microphone-stand': 0.2 } },
        })),
        {
          object: 'tape-reel-shelf', at: ['side', 'south'], chance: 0.5,
          skins: { abandoned: { 'tape-reel-shelf': 0.5, 'tape-reel-shelf-spilled': 0.5 }, ransacked: 'tape-reel-shelf-spilled' },
        },
        { ...CABLE, chance: 0.7 },
      ],
    },
  },
  // Generator shed: the standby generator (still running on the last of the diesel, or seized), the switchgear and the
  // gauge panel beside it, spare-parts crates, the day tank's valve.
  'broadcast-generator-shed': {
    seedSalt: 0xB2D2,
    sheet: 'utility-props',
    zones: {
      shed: [
        { object: { 'generator-running': 0.55, 'generator-broken': 0.45 }, at: ['wall', 'south', 'open'], doorColumn: 'off', skins: { ransacked: 'generator-broken' } },
        { object: 'switchgear-cabinet', at: ['side', 'wall'], chance: 0.8, skins: { ransacked: { 'switchgear-cabinet-burnt': 0.6, 'switchgear-cabinet': 0.4 } } },
        { object: 'gauge-panel', at: ['side', 'wall'], chance: 0.6, skins: { ransacked: 'gauge-panel-smashed' } },
        { object: 'valve-station', at: ['side', 'south'], chance: 0.5, skins: { ransacked: 'valve-station-broken' } },
        ...[0.7, 0.4].map((chance) => ({ object: 'spare-parts-crate', at: ['south', 'side'], chance, skins: { ransacked: 'spare-parts-crate-rifled' } })),
      ],
    },
  },
};
