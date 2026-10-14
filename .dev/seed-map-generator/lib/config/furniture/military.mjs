// `CONFIG.furnitureSets` — barracks, mess hall, radio shack, armory, pump house, quonset, command, bunker.

export const MILITARY_FURNITURE = {
  // The command building (`CONFIG.commandInteriors`), from the `command-props` sheet: the briefing
  // room's projection screen and head table on the north wall either side of the door, rows of steel
  // chairs facing them down both sides of the centre aisle, the slide projector on its cart in the
  // aisle at the back; CRT and typewriter desks, a CRT stand and filing cabinets in the staff office;
  // security filing-cabinet banks and a safe in the records room; the CO's desk, chair, flag and safe.
  command: {
    seedSalt: 0xC0A3,
    sheet: 'command-props',
    zones: {
      briefing: [
        {
          id: 'screen', object: 'projection-screen', at: 'wall', doorColumn: 'off', chance: 0.9,
          skins: { abandoned: { 'projection-screen': 0.85, 'projection-screen-torn': 0.15 }, ransacked: { 'projection-screen-torn': 0.75, 'projection-screen': 0.25 } },
        },
        {
          object: 'briefing-table-horizontal', at: ['wall', 'south'], doorColumn: 'off', chance: 0.85,
          skins: { ransacked: { 'briefing-table-overturned-horizontal': 0.7, 'briefing-table-horizontal': 0.3 } },
        },
        {
          object: 'projector-cart', at: 'aisle', doorColumn: 'on', southFirst: true, chance: 0.75,
          skins: { ransacked: { 'projector-cart-smashed': 0.7, 'projector-cart': 0.3 } },
        },
        ...[1, 1, 0.8, 0.8, 0.5, 0.5].map((chance) => ({
          object: 'chair-row-north-horizontal', at: 'aisle', doorColumn: 'off', southFirst: true, chance,
          skins: { ransacked: { 'chair-row-scattered-horizontal': 0.65, 'chair-row-north-horizontal': 0.35 } },
        })),
        ...[0.7, 0.5].map((chance) => ({
          object: 'chair-pair-north-horizontal', at: 'aisle', doorColumn: 'off', southFirst: true, chance,
          skins: { ransacked: { 'chair-pair-scattered-horizontal': 0.65, 'chair-pair-north-horizontal': 0.35 } },
        })),
      ],
      office: [
        {
          id: 'desk', object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: 'wall',
          skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' },
          skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
        },
        {
          id: 'typewriter', object: 'typewriter-desk-horizontal', at: 'wall', chance: 0.75,
          skins: { ransacked: { 'typewriter-desk-ransacked-horizontal': 0.75, 'typewriter-desk-horizontal': 0.25 } },
        },
        {
          object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'typewriter' }, chance: 0.8,
          skins: { ransacked: { 'folding-chair-steel-toppled': 0.6, 'folding-chair-steel': 0.4 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'desk' }, 'wall', 'side'],
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        {
          object: 'crt-terminal-stand', sheet: 'comms-props', at: 'side', chance: 0.45,
          skins: { ransacked: { 'crt-terminal-stand-smashed': 0.7, 'crt-terminal-stand': 0.3 } },
        },
        {
          object: 'bookshelf', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.25,
          skins: { ransacked: { 'bookshelf-sparse': 0.6, 'bookshelf-toppled-horizontal': 0.2, 'bookshelf': 0.2 } },
        },
      ],
      records: [
        ...[1, 1, 0.85].map((chance) => ({
          object: 'filing-cabinet-bank-horizontal', at: 'wall', chance,
          skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
        })),
        {
          object: 'office-safe', at: ['side', 'wall'], chance: 0.75,
          skins: { abandoned: { 'office-safe': 0.9, 'office-safe-cracked': 0.1 }, ransacked: { 'office-safe-cracked': 0.75, 'office-safe': 0.25 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.5,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } },
        },
      ],
      co: [
        {
          id: 'desk', object: 'co-desk-horizontal', sheet: 'station-furniture', at: 'wall',
          skins: { ransacked: { 'co-desk-ransacked-horizontal': 0.75, 'co-desk-horizontal': 0.25 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.9,
          skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } },
        },
        {
          object: 'flag-stand', sheet: 'station-furniture', at: [{ beside: 'desk' }, 'wall', 'side'],
          skins: { abandoned: { 'flag-stand': 0.85, 'flag-stand-toppled': 0.15 }, ransacked: { 'flag-stand-toppled': 0.7, 'flag-stand': 0.3 } },
        },
        {
          object: 'office-safe', at: ['side', 'wall'], chance: 0.7,
          skins: { abandoned: { 'office-safe': 0.9, 'office-safe-cracked': 0.1 }, ransacked: { 'office-safe-cracked': 0.75, 'office-safe': 0.25 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.5,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
      ],
    },
  },
  // The barracks (`CONFIG.barracksInteriors`): THE shared military furniture set (station-furniture's
  // military pieces). The bunks hall's bunk rows head to the north wall and to the south wall, a
  // footlocker at each bunk's end (a prop: loot stays the wall containers), wall lockers between
  // bunks and in banks, the arms rack and gun locker; the CO office's desk, chair, flag and filing
  // cabinets; the supply closet's emptied arms rack, gun locker and shelving.
  barracks: {
    seedSalt: 0xBA23,
    sheet: 'station-furniture',
    zones: {
      bunks: [
        { id: 'bunk1', object: 'bunk-bed-vertical', at: 'wall', skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk1' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'locker1', object: 'wall-locker', at: { beside: 'bunk1' }, chance: 0.6, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
        { id: 'bunk2', object: 'bunk-bed-vertical', at: [{ beside: 'locker1' }, { beside: 'bunk1' }, 'wall'], skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk2' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'bunk3', object: 'bunk-bed-vertical', at: [{ beside: 'bunk2' }, 'wall'], chance: 0.85, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk3' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'locker2', object: 'wall-locker', at: { beside: 'bunk3' }, chance: 0.4, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
        { id: 'bunk4', object: 'bunk-bed-vertical', at: [{ beside: 'locker2' }, { beside: 'bunk3' }, 'wall'], chance: 0.6, skins: { ransacked: { 'bunk-bed-stripped-vertical': 0.7, 'bunk-bed-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'bunk4' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        // the second row, heads to the south wall
        { id: 'sbunk1', object: 'bunk-bed-head-south-vertical', at: 'south', skins: { ransacked: { 'bunk-bed-stripped-head-south-vertical': 0.7, 'bunk-bed-head-south-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'sbunk1' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'sbunk2', object: 'bunk-bed-head-south-vertical', at: [{ beside: 'sbunk1' }, 'south'], skins: { ransacked: { 'bunk-bed-stripped-head-south-vertical': 0.7, 'bunk-bed-head-south-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'sbunk2' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'slocker', object: 'wall-locker', at: { beside: 'sbunk2' }, chance: 0.4, skins: { ransacked: { 'wall-locker-open': 0.7, 'wall-locker': 0.3 } } },
        { id: 'sbunk3', object: 'bunk-bed-head-south-vertical', at: [{ beside: 'slocker' }, { beside: 'sbunk2' }, 'south'], chance: 0.8, skins: { ransacked: { 'bunk-bed-stripped-head-south-vertical': 0.7, 'bunk-bed-head-south-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'sbunk3' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        { id: 'sbunk4', object: 'bunk-bed-head-south-vertical', at: [{ beside: 'sbunk3' }, 'south'], chance: 0.5, skins: { ransacked: { 'bunk-bed-stripped-head-south-vertical': 0.7, 'bunk-bed-head-south-vertical': 0.3 } } },
        { object: 'footlocker', at: { foot: 'sbunk4' }, chance: 0.9, skins: { abandoned: { footlocker: 0.8, 'footlocker-rifled': 0.2 }, ransacked: { 'footlocker-rifled': 0.75, footlocker: 0.25 } } },
        {
          object: 'wall-locker-bank', at: ['side', 'wall', 'south'], chance: 0.7,
          skins: { abandoned: { 'wall-locker-bank': 0.75, 'wall-locker-bank-open': 0.25 }, ransacked: { 'wall-locker-bank-open': 0.8, 'wall-locker-bank': 0.2 } },
        },
        {
          object: 'arms-rack', at: ['wall', 'south', 'side'], chance: 0.5,
          skins: { abandoned: { 'arms-rack': 0.7, 'arms-rack-rifle': 0.3 }, ransacked: { 'arms-rack': 0.85, 'arms-rack-rifle': 0.15 } },
        },
        {
          object: 'gun-locker', at: ['side', 'wall'], chance: 0.4,
          skins: { abandoned: { 'gun-locker': 0.7, 'gun-locker-open': 0.3 }, ransacked: { 'gun-locker-open': 0.8, 'gun-locker': 0.2 } },
        },
        { object: 'folding-chair-steel', at: 'open', chance: { abandoned: 0.3, ransacked: 0.5 }, skins: { ransacked: { 'folding-chair-steel-toppled': 0.7, 'folding-chair-steel': 0.3 } } },
      ],
      office: [
        {
          id: 'desk', object: 'co-desk-horizontal', at: 'wall',
          skins: { ransacked: { 'co-desk-ransacked-horizontal': 0.75, 'co-desk-horizontal': 0.25 } },
        },
        { object: 'folding-chair-steel', at: { foot: 'desk' }, chance: 0.85, skins: { ransacked: { 'folding-chair-steel-toppled': 0.6, 'folding-chair-steel': 0.4 } } },
        {
          object: 'flag-stand', at: [{ beside: 'desk' }, 'wall', 'side'],
          skins: { abandoned: { 'flag-stand': 0.85, 'flag-stand-toppled': 0.15 }, ransacked: { 'flag-stand-toppled': 0.7, 'flag-stand': 0.3 } },
        },
        {
          object: 'filing-cabinet-metal', at: [{ beside: 'desk' }, 'wall', 'side'],
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        {
          object: 'filing-cabinet-metal', at: ['side', 'wall'], chance: 0.5,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
      ],
      supply: [
        {
          object: 'arms-rack', at: ['wall', 'south'],
          skins: { abandoned: { 'arms-rack': 0.7, 'arms-rack-rifle': 0.3 }, ransacked: { 'arms-rack': 0.85, 'arms-rack-rifle': 0.15 } },
        },
        {
          object: 'gun-locker', at: ['side', 'wall', 'south'], chance: 0.8,
          skins: { abandoned: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, ransacked: { 'gun-locker-open': 0.85, 'gun-locker': 0.15 } },
        },
        {
          object: 'shelving-rack-stocked-vertical', sheet: 'garage-props', at: 'side', chance: 0.7,
          skins: { ransacked: 'shelving-rack-sparse-vertical' },
        },
      ],
    },
  },
  // The mess hall (`CONFIG.messHallInteriors`), from the `mess-props` sheet: the serving line under the
  // serving window by the kitchen pier (`at: { lore }`), the tray stack and coffee urn beside it, long mess
  // tables with benches in rows off the door's column, a stray steel chair; the kitchen's range and steam
  // kettles on the wall, the diner's grill / prep table and the house fridge; the walk-in pantry's canned-goods
  // shelving (loot stays the wall containers). Ransacked swaps in the looted / overturned / wrecked twins.
  'mess-hall': {
    seedSalt: 0x3E56,
    sheet: 'mess-props',
    zones: {
      mess: [
        {
          id: 'line', object: { 'serving-line-vertical': 0.5, 'serving-line-horizontal': 0.5 },
          at: [{ lore: ['serving_window', 'serving_window_shuttered'] }, 'side', 'wall'],
          skins: {
            abandoned: { 'serving-line-vertical': 0.4, 'serving-line-horizontal': 0.4, 'serving-line-looted-vertical': 0.1, 'serving-line-looted-horizontal': 0.1 },
            ransacked: { 'serving-line-looted-vertical': 0.4, 'serving-line-looted-horizontal': 0.4, 'serving-line-vertical': 0.1, 'serving-line-horizontal': 0.1 },
          },
        },
        {
          id: 'trays', object: 'tray-stack', at: [{ beside: 'line' }, { front: 'line', gap: 0 }, 'wall'], chance: 0.85,
          skins: { ransacked: { 'tray-stack-scattered': 0.7, 'tray-stack': 0.3 } },
        },
        {
          object: 'coffee-urn', at: [{ beside: 'trays' }, { beside: 'line' }, 'wall', 'side'], chance: 0.6,
          skins: { ransacked: { 'coffee-urn-toppled': 0.7, 'coffee-urn': 0.3 } },
        },
        ...[1, 0.95, 0.85, 0.6].map((chance) => ({
          object: 'mess-table-horizontal', at: 'aisle', doorColumn: 'off', chance,
          skins: {
            abandoned: { 'mess-table-horizontal': 0.8, 'mess-table-ransacked-horizontal': 0.2 },
            ransacked: { 'mess-table-ransacked-horizontal': 0.45, 'mess-table-overturned-horizontal': 0.4, 'mess-table-horizontal': 0.15 },
          },
        })),
        { object: 'tray-stack-scattered', at: 'open', chance: { ransacked: 0.5, default: 0 } },
        { object: 'folding-chair-steel', sheet: 'station-furniture', at: 'open', chance: { abandoned: 0.25, ransacked: 0.5 }, skins: { ransacked: { 'folding-chair-steel-toppled': 0.7, 'folding-chair-steel': 0.3 } } },
      ],
      kitchen: [
        {
          id: 'range', object: 'range-horizontal', at: 'wall',
          skins: { abandoned: { 'range-horizontal': 0.8, 'range-wrecked-horizontal': 0.2 }, ransacked: { 'range-wrecked-horizontal': 0.75, 'range-horizontal': 0.25 } },
        },
        {
          id: 'kettle', object: 'steam-kettle', at: [{ beside: 'range' }, 'wall', 'side'],
          skins: { abandoned: { 'steam-kettle': 0.8, 'steam-kettle-wrecked': 0.2 }, ransacked: { 'steam-kettle-wrecked': 0.75, 'steam-kettle': 0.25 } },
        },
        {
          object: 'steam-kettle', at: [{ beside: 'kettle' }, { beside: 'range' }], chance: 0.5,
          skins: { abandoned: { 'steam-kettle': 0.8, 'steam-kettle-wrecked': 0.2 }, ransacked: { 'steam-kettle-wrecked': 0.75, 'steam-kettle': 0.25 } },
        },
        {
          object: { 'flat-top-grill-horizontal': 0.6, 'flat-top-grill-wrecked-horizontal': 0.4 }, sheet: 'diner-props', at: ['wall', 'aisle'], chance: 0.4,
          skins: { ransacked: { 'flat-top-grill-wrecked-horizontal': 0.75, 'flat-top-grill-horizontal': 0.25 } },
        },
        {
          object: { 'prep-table-horizontal': 0.6, 'prep-table-ransacked-horizontal': 0.4 }, sheet: 'diner-props', at: ['aisle', 'wall'], chance: 0.7,
          skins: { ransacked: { 'prep-table-ransacked-horizontal': 0.75, 'prep-table-horizontal': 0.25 } },
        },
        {
          object: { fridge: 0.5, 'fridge-open-broken': 0.5 }, sheet: 'house-furniture', at: ['side', 'wall'], chance: 0.4,
          skins: { ransacked: { 'fridge-open-broken': 0.6, 'fridge-overturned': 0.4 } },
        },
      ],
      pantry: [
        {
          object: 'pantry-shelf', at: 'wall', chance: 0.85,
          skins: { abandoned: { 'pantry-shelf': 0.8, 'pantry-shelf-looted': 0.2 }, ransacked: { 'pantry-shelf-looted': 0.75, 'pantry-shelf': 0.25 } },
        },
        ...[1, 0.6].map((chance) => ({
          object: 'pantry-shelf-vertical', at: 'side', chance,
          skins: { abandoned: { 'pantry-shelf-vertical': 0.8, 'pantry-shelf-looted-vertical': 0.2 }, ransacked: { 'pantry-shelf-looted-vertical': 0.75, 'pantry-shelf-vertical': 0.25 } },
        })),
      ],
    },
  },
  // The armory (`CONFIG.armoryInteriors`), from the `armory-props` sheet: the issue strip's armorer's bench, a
  // sign-out desk (the ranger station's logbook desk) and a gun locker by the door; the cage's rifle and
  // launcher racks along the partition, a grenade locker and a gun safe on the side walls, an ammo can pallet
  // or the military crate stacks (`quonset-props`) on the south wall — sealed racks full (the payoff),
  // abandoned mixed, ransacked mostly stripped. Few enough pieces to leave the walls for the containers.
  armory: {
    seedSalt: 0xA2F1,
    sheet: 'armory-props',
    clearDoorways: true,
    zones: {
      issue: [
        {
          object: 'armorer-bench-horizontal', at: 'wall', doorColumn: 'off', chance: 0.85,
          skins: { abandoned: { 'armorer-bench-horizontal': 0.7, 'armorer-bench-ransacked-horizontal': 0.3 }, ransacked: { 'armorer-bench-ransacked-horizontal': 0.8, 'armorer-bench-horizontal': 0.2 } },
        },
        {
          object: 'ranger-desk-logbook-horizontal', sheet: 'station-furniture', at: 'wall', doorColumn: 'off', chance: 0.2,
          skins: { ransacked: { 'ranger-desk-logbook-ransacked-horizontal': 0.8, 'ranger-desk-logbook-horizontal': 0.2 } },
        },
        {
          object: 'gun-locker', sheet: 'station-furniture', at: 'side', chance: 0.4,
          skins: { sealed: 'gun-locker', abandoned: { 'gun-locker': 0.6, 'gun-locker-open': 0.4 }, ransacked: { 'gun-locker-open': 0.85, 'gun-locker': 0.15 } },
        },
      ],
      cage: [
        {
          id: 'rack', object: 'rifle-rack-full-horizontal', at: 'wall',
          skins: { abandoned: { 'rifle-rack-full-horizontal': 0.55, 'rifle-rack-empty-horizontal': 0.45 }, ransacked: { 'rifle-rack-empty-horizontal': 0.85, 'rifle-rack-full-horizontal': 0.15 } },
        },
        {
          object: 'launcher-rack-horizontal', at: [{ beside: 'rack' }, 'wall'], chance: 0.7,
          skins: { abandoned: { 'launcher-rack-horizontal': 0.5, 'launcher-rack-empty-horizontal': 0.5 }, ransacked: { 'launcher-rack-empty-horizontal': 0.9, 'launcher-rack-horizontal': 0.1 } },
        },
        {
          object: 'rifle-rack-full-horizontal', at: [{ beside: 'rack' }, 'wall'], chance: 0.3,
          skins: { abandoned: { 'rifle-rack-full-horizontal': 0.45, 'rifle-rack-empty-horizontal': 0.55 }, ransacked: { 'rifle-rack-empty-horizontal': 0.9, 'rifle-rack-full-horizontal': 0.1 } },
        },
        {
          object: 'grenade-locker', at: 'side', chance: 0.7,
          skins: { abandoned: { 'grenade-locker': 0.5, 'grenade-locker-looted': 0.5 }, ransacked: { 'grenade-locker-looted': 0.85, 'grenade-locker': 0.15 } },
        },
        {
          object: 'gun-safe', sheet: 'retail-props', at: 'side', chance: 0.4,
          skins: { sealed: 'gun-safe', abandoned: { 'gun-safe': 0.7, 'gun-safe-open': 0.3 }, ransacked: { 'gun-safe-open': 0.7, 'gun-safe': 0.3 } },
        },
        {
          object: 'ammo-can-pallet-horizontal', at: 'south', chance: 0.55,
          skins: { abandoned: { 'ammo-can-pallet-horizontal': 0.6, 'ammo-can-pallet-looted-horizontal': 0.4 }, ransacked: { 'ammo-can-pallet-looted-horizontal': 0.85, 'ammo-can-pallet-horizontal': 0.15 } },
        },
        {
          object: 'supply-crate-stack-small', sheet: 'quonset-props', at: 'south', chance: 0.3,
          skins: { sealed: { 'supply-crate-stack-small': 0.5, 'ammo-crate-single': 0.5 }, abandoned: { 'supply-crate-stack-small': 0.5, 'ammo-crate-single': 0.5 }, ransacked: { 'ammo-crate-single': 1 } },
        },
      ],
    },
  },
  // The radio shack (`CONFIG.radioShackInteriors`), from the `comms-props` sheet: the comms desk (stacked
  // radio sets, headset, the open transmission log; art only) and the police bullpen's CRT terminal desk
  // on the north wall, the operator's steel chair at the desk's foot (knocked over mid-transmission),
  // equipment racks down the sides (still lit when abandoned, gutted when ransacked), a CRT terminal
  // stand and a filing cabinet.
  'radio-shack': {
    seedSalt: 0x2AD3,
    sheet: 'comms-props',
    zones: {
      comms: [
        {
          id: 'desk', object: 'comms-desk-horizontal', at: 'wall',
          skins: { abandoned: { 'comms-desk-horizontal': 0.85, 'comms-desk-smashed-horizontal': 0.15 }, ransacked: { 'comms-desk-smashed-horizontal': 0.75, 'comms-desk-horizontal': 0.25 } },
        },
        { object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'desk' }, chance: 0.9, skins: { abandoned: { 'folding-chair-steel-toppled': 0.65, 'folding-chair-steel': 0.35 }, ransacked: { 'folding-chair-steel-toppled': 0.85, 'folding-chair-steel': 0.15 } } },
        {
          object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: [{ beside: 'desk' }, 'wall'], chance: 0.6,
          skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.75, 'bullpen-desk-terminal-horizontal': 0.25 } },
        },
        ...[1, 0.7].map((chance) => ({
          object: 'equipment-rack', at: 'side', chance,
          skins: { abandoned: { 'equipment-rack': 0.45, 'equipment-rack-lit': 0.4, 'equipment-rack-gutted': 0.15 }, ransacked: { 'equipment-rack-gutted': 0.7, 'equipment-rack': 0.3 } },
        })),
        {
          object: 'crt-terminal-stand', at: ['side', 'wall'], chance: 0.6,
          skins: { ransacked: { 'crt-terminal-stand-smashed': 0.75, 'crt-terminal-stand': 0.25 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.8,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
      ],
    },
  },
  // Level 1 — Military bunker wing (`networks['bunker-l1']`), from the shared `bunker-l1-props`: the guard post (the
  // entry chamber) — the guard desk on the north wall beside the slot back to the vestibule, a chair pulled up to it,
  // the CCTV monitor bank beside it, a reader post, lockers, and the sandbag breastwork with its M60 aimed at the
  // entry; junctions — the horseshoe last-stand nest mostly when overrun, desk barricades, staging racks, crates,
  // lockers and the tripod work light (red on battery when dark, lit when restored, dead when overrun); alcoves —
  // supply crates, lockers, a triage stretcher, an ammo pallet; tunnels — sparse, the side strips only (the
  // wayfinding line down the middle is a passage). One rect per zone kind, so the junction / alcove / tunnel pieces
  // `scatter` over every chamber of that kind. Overrun swaps in the breached / looted twins and body bags.
  'bunker-l1': {
    seedSalt: 0xB1A11,
    sheet: 'bunker-l1-props',
    zones: {
      guard: [
        {
          id: 'desk', object: 'guard-desk-horizontal', at: ['wall', 'side'], chance: 0.95,
          skins: { overrun: { 'guard-desk-ransacked-horizontal': 0.8, 'guard-desk-horizontal': 0.2 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.8,
          skins: { overrun: { 'office-chair-toppled': 0.7, 'office-chair-facing-north': 0.3 } },
        },
        {
          object: 'monitor-bank-horizontal', sheet: 'lab-entrance-props', at: [{ beside: 'desk' }, 'wall'], chance: 0.55,
          skins: { dark: { 'monitor-bank-lit-horizontal': 0.6, 'monitor-bank-horizontal': 0.4 }, overrun: 'monitor-bank-smashed-horizontal', restored: 'monitor-bank-lit-horizontal' },
        },
        {
          object: 'sandbag-m60-horizontal', at: ['open', 'south'], chance: 0.8,
          skins: { overrun: { 'sandbag-m60-breached-horizontal': 0.75, 'sandbag-m60-horizontal': 0.25 } },
        },
        {
          object: 'keycard-reader-post', sheet: 'lab-entrance-props', at: ['side', 'wall'], chance: 0.45,
          skins: { dark: 'keycard-reader-post-locked', overrun: 'keycard-reader-post-smashed' },
        },
        {
          object: { 'wall-locker': 1, 'gun-locker': 0.6 }, sheet: 'station-furniture', at: ['side', 'south'], chance: 0.4,
          skins: { overrun: { 'wall-locker-open': 1, 'gun-locker-open': 0.6 } },
        },
        {
          object: 'work-light-tripod-red', at: ['side', 'south'], chance: 0.4,
          skins: { dark: { 'work-light-tripod-red': 0.8, 'work-light-tripod-dead': 0.2 }, overrun: 'work-light-tripod-dead', restored: 'work-light-tripod' },
        },
      ],
      junction: [
        {
          object: 'sandbag-nest-u-horizontal', at: ['open', 'aisle'], scatter: true, chance: { overrun: 0.85, dark: 0.15, restored: 0.1 },
          skins: { overrun: { 'sandbag-nest-u-overrun-horizontal': 0.8, 'sandbag-nest-u-horizontal': 0.2 } },
        },
        { object: 'sandbag-nest-horizontal', sheet: 'ruin-props', at: ['wall', 'south'], scatter: true, chance: { overrun: 0.4, default: 0.1 } },
        {
          object: 'desk-barricade-horizontal', at: ['wall', 'south', 'side'], scatter: true, chance: { overrun: 0.6, default: 0.25 },
          skins: { overrun: { 'desk-barricade-breached-horizontal': 0.7, 'desk-barricade-horizontal': 0.3 } },
        },
        {
          object: 'staging-rack-horizontal', at: 'wall', scatter: true, chance: { overrun: 0.35, default: 0.55 },
          skins: { dark: { 'staging-rack-horizontal': 0.5, 'staging-rack-looted-horizontal': 0.5 }, overrun: { 'staging-rack-looted-horizontal': 0.8, 'staging-rack-horizontal': 0.2 } },
        },
        {
          object: 'work-light-tripod-red', at: ['side', 'south'], scatter: true, chance: 0.6,
          skins: { dark: { 'work-light-tripod-red': 0.8, 'work-light-tripod-dead': 0.2 }, overrun: { 'work-light-tripod-dead': 0.7, 'work-light-tripod-red': 0.3 }, restored: { 'work-light-tripod': 0.9, 'work-light-tripod-dead': 0.1 } },
        },
        {
          object: { 'supply-crate-stack-wide': 1, 'supply-crate-stack-small': 1, 'ammo-crate-single': 0.6 }, sheet: 'quonset-props', at: ['side', 'wall', 'south'], scatter: true, chance: { overrun: 0.3, default: 0.6 },
          skins: { overrun: { 'supply-crate-stack-wide-pried': 1, 'supply-crate-stack-small': 0.5 } },
        },
        {
          object: { 'wall-locker': 1, 'wall-locker-bank': 0.5 }, sheet: 'station-furniture', at: ['wall', 'side'], scatter: true, chance: { overrun: 0.3, default: 0.45 },
          skins: { overrun: { 'wall-locker-open': 1, 'wall-locker-bank-open': 0.5 } },
        },
        { object: { 'body-bag-horizontal': 1, 'body-bag-torn-horizontal': 1 }, sheet: 'lower-level-props', at: 'open', scatter: true, chance: { overrun: 0.45, default: 0 } },
      ],
      alcove: [
        {
          object: { 'supply-crate-stack-small': 1, 'supply-crate-stack-wide': 1, 'supply-crate-stack-large': 0.5 }, sheet: 'quonset-props', at: ['wall', 'side', 'south'], scatter: true, chance: 0.5,
          skins: { overrun: { 'supply-crate-stack-wide-pried': 1, 'supply-crate-stack-large-pried': 0.5, 'supply-crate-stack-small': 0.5 } },
        },
        {
          object: { 'wall-locker': 1, footlocker: 0.8 }, sheet: 'station-furniture', at: ['wall', 'side'], scatter: true, chance: 0.4,
          skins: { overrun: { 'wall-locker-open': 1, 'footlocker-rifled': 0.8 } },
        },
        {
          object: 'triage-cot-vertical', sheet: 'quonset-props', at: ['side', 'wall'], scatter: true, chance: { overrun: 0.45, default: 0.3 },
          skins: { overrun: { 'triage-cot-bloodied-vertical': 0.6, 'triage-cot-collapsed-vertical': 0.4 } },
        },
        { object: 'medical-crate', sheet: 'quonset-props', at: ['side', 'south', 'wall'], scatter: true, chance: 0.25, skins: { overrun: 'medical-crate-pried' } },
        {
          object: 'ammo-can-pallet-horizontal', sheet: 'armory-props', at: ['wall', 'south'], scatter: true, chance: 0.25,
          skins: { overrun: { 'ammo-can-pallet-looted-horizontal': 0.8, 'ammo-can-pallet-horizontal': 0.2 } },
        },
      ],
      tunnel: [
        {
          object: { 'wall-locker': 1, 'filing-cabinet-metal': 0.5 }, sheet: 'station-furniture', at: 'side', scatter: true, chance: 0.3,
          skins: { overrun: { 'wall-locker-open': 1, 'filing-cabinet-metal-ransacked': 0.5 } },
        },
        { object: { 'supply-crate-stack-small': 1, 'ammo-crate-single': 1 }, sheet: 'quonset-props', at: ['side', 'wall'], scatter: true, chance: 0.3 },
        {
          object: 'work-light-tripod-red', at: 'side', scatter: true, chance: 0.35,
          skins: { dark: { 'work-light-tripod-red': 0.8, 'work-light-tripod-dead': 0.2 }, overrun: { 'work-light-tripod-dead': 0.7, 'work-light-tripod-red': 0.3 }, restored: { 'work-light-tripod': 0.9, 'work-light-tripod-dead': 0.1 } },
        },
        {
          object: 'desk-barricade-breached-horizontal', at: ['wall', 'side'], scatter: true, chance: { overrun: 0.35, default: 0 },
        },
      ],
    },
  },
  // The ventilation crawl network (`networks['vent-crawl']`), from the `vent-crawl-props` sheet, minimal by design.
  // The 1-wide `tunnel` runs take nothing (no piece fits a 1-wide run without cutting it); the small `junction`
  // chambers a little duct debris, a nest, a dropped flashlight, a loose blower housing; the dead-end `alcove` stubs
  // the story — the crawler's skeleton along the stub, a skull and bones, a stash, rat nests. Dusty: long shut, the
  // flashlight dead, stashes whole. Fouled: rats everywhere, more nests, clogged filters. Breached: something came
  // through — nests kicked apart, stashes rifled, grilles bent out, the blower wrecked, a flashlight still lit.
  'vent-crawl': {
    seedSalt: 0xBE7C2,
    sheet: 'vent-crawl-props',
    zones: {
      junction: [
        { object: { 'grille-bent': 1, 'filter-pad': 1 }, at: ['side', 'wall', 'south'], scatter: true, chance: { dusty: 0.35, fouled: 0.4, breached: 0.6 }, skins: { fouled: { 'filter-pad': 0.7, 'grille-bent': 0.3 }, breached: { 'grille-bent': 0.7, 'filter-pad': 0.3 } } },
        { object: 'rat-nest', at: ['side', 'south', 'wall'], scatter: true, chance: { dusty: 0.2, fouled: 0.5, breached: 0.25 }, skins: { breached: { 'rat-nest-abandoned': 0.8, 'rat-nest': 0.2 } } },
        { object: 'flashlight-dead', at: ['side', 'wall', 'south'], scatter: true, chance: { dusty: 0.15, fouled: 0.1, breached: 0.25 }, skins: { breached: { flashlight: 0.6, 'flashlight-dead': 0.4 } } },
        { object: 'blower-housing', at: ['wall', 'side'], scatter: true, chance: { dusty: 0.25, fouled: 0.2, breached: 0.3 }, skins: { breached: { 'blower-housing-wrecked': 0.8, 'blower-housing': 0.2 } } },
      ],
      alcove: [
        {
          object: { 'skeleton-crawl-horizontal': 1, 'skeleton-crawl-vertical': 1 }, at: ['side', 'wall', 'south'], scatter: true, chance: { dusty: 0.3, fouled: 0.2, breached: 0.35 },
        },
        { object: { 'skull-bones': 1, 'bones-scattered': 1 }, at: ['wall', 'side', 'south'], scatter: true, chance: { dusty: 0.3, fouled: 0.35, breached: 0.4 } },
        {
          object: { 'stash-tin': 1, 'stash-duffel': 1 }, at: ['wall', 'side', 'south'], scatter: true, chance: 0.3,
          skins: { fouled: { 'stash-tin': 1, 'stash-duffel-rifled': 0.6 }, breached: { 'stash-tin-rifled': 1, 'stash-duffel-rifled': 1 } },
        },
        ...[0.35, 0.2].map((chance) => ({
          object: 'rat-nest', at: ['wall', 'side', 'south'], scatter: true, chance: { dusty: chance * 0.6, fouled: chance * 1.8, breached: chance },
          skins: { dusty: { 'rat-nest-abandoned': 0.6, 'rat-nest': 0.4 }, breached: { 'rat-nest-abandoned': 0.8, 'rat-nest': 0.2 } },
        })),
        { object: 'flashlight-dead', at: ['wall', 'side', 'south'], scatter: true, chance: { dusty: 0.2, fouled: 0.1, breached: 0.15 }, skins: { breached: { flashlight: 0.5, 'flashlight-dead': 0.5 } } },
      ],
    },
  },
  'pump-house': {
    seedSalt: 0x9A52,
    sheet: 'utility-props',
    zones: {
      pump: [
        {
          object: 'pump-machinery', at: ['open', 'wall', 'south'], doorColumn: 'off', chance: 0.95,
          skins: { abandoned: { 'pump-machinery': 0.7, 'pump-machinery-wrecked': 0.3 }, ransacked: { 'pump-machinery-wrecked': 0.7, 'pump-machinery': 0.3 } },
        },
        // The broken one is the `generator` interactable (art only: its running frame awaits a repair mechanic);
        // a still-running one stays tile art.
        {
          object: 'generator-broken', at: ['south', 'wall', 'side'], doorColumn: 'off', chance: 0.85,
          skins: { abandoned: { 'generator-broken': 0.6, 'generator-running': 0.4 } },
          interactable: { 'generator-broken': 'generator' },
        },
        { object: 'gauge-panel', at: ['side', 'wall'], chance: 0.75, skins: { ransacked: { 'gauge-panel-smashed': 0.7, 'gauge-panel': 0.3 } } },
        { object: 'valve-station', at: ['wall', 'side', 'south'], chance: 0.6, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
        { object: 'spare-parts-crate', at: ['side', 'south', 'wall'], chance: 0.7, skins: { ransacked: { 'spare-parts-crate-rifled': 0.75, 'spare-parts-crate': 0.25 } } },
        {
          object: 'tool-chest-rolling', sheet: 'garage-props', at: ['side', 'south'], chance: 0.3,
          skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
        },
        {
          object: 'parts-shelving-vertical', sheet: 'garage-props', at: 'side', chance: 0.35,
          skins: { ransacked: { 'parts-shelving-looted-vertical': 0.7, 'parts-shelving-vertical': 0.3 } },
        },
        { object: { 'jerry-cans-olive': 1, 'gas-can': 1 }, sheet: 'garage-props', at: ['south', 'side'], chance: 0.45 },
        { object: 'valve-station', at: ['wall', 'side', 'south'], chance: 0.3, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
      ],
      transformer: [
        {
          object: 'transformer-box-olive', sheet: 'industrial-props', at: 'side', chance: 0.7,
          skins: { abandoned: { 'transformer-box-olive': 0.6, 'transformer-box-rusted': 0.4 }, ransacked: 'transformer-box-rusted' },
        },
        {
          object: 'switchgear-cabinet', at: 'side', chance: 0.85,
          skins: { abandoned: { 'switchgear-cabinet': 0.75, 'switchgear-cabinet-burnt': 0.25 }, ransacked: { 'switchgear-cabinet-burnt': 0.65, 'switchgear-cabinet': 0.35 } },
        },
        ...[0.7, 0.4].map((chance) => ({ object: 'valve-station', at: 'wall', chance, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } })),
        { object: 'spare-parts-crate', at: ['south', 'wall'], chance: 0.4, skins: { ransacked: 'spare-parts-crate-rifled' } },
      ],
    },
  },
  // The Quonset hut (`CONFIG.quonsetInteriors`): one open `hut` floor, the door's column kept clear as the aisle,
  // a field table at its far end under the south wall. supply: an army tent stored indoors, crate stacks, pallets
  // and jerry cans along the walls, an oil heater; triage: triage cots down both side walls, an IV stand at the
  // head of some, the table laid with med supplies, medical chests; ransacked: the depot picked over — a
  // collapsed tent, pried crates, bloodied / collapsed cots, the table overturned, the heater tipped.
  quonset: {
    seedSalt: 0x0A76,
    sheet: 'quonset-props',
    zones: {
      hut: [
        {
          id: 'table', object: 'field-table-maps-horizontal', at: 'south', doorColumn: 'on', chance: { supply: 0.75, triage: 0.95, ransacked: 0.8 },
          skins: { triage: 'field-table-medical-horizontal', ransacked: { 'field-table-overturned-horizontal': 0.7, 'field-table-medical-horizontal': 0.3 } },
        },
        { object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'table' }, chance: { supply: 0.6, triage: 0.5, ransacked: 0.6 }, skins: { ransacked: 'folding-chair-steel-toppled' } },
        { object: 'army-tent-horizontal', sheet: 'military', at: 'open', doorColumn: 'off', chance: { supply: 0.7, triage: 0, ransacked: 0.5 }, skins: { ransacked: 'army-tent-collapsed-horizontal' } },
        // cot rows down both side walls, filled north to south a pair of rows at a time; an IV stand takes a
        // slot in the row, standing at the head of the next cot south of it
        ...['cot', 'cot', 'iv', 'cot', 'cot', 'iv', 'cot', 'cot', 'iv', 'cot', 'cot'].map((kind, k) => (kind === 'cot' ? {
          object: 'triage-cot-vertical', at: 'side', chance: { triage: 1 - k * 0.03, supply: k < 2 ? 0.25 : 0, ransacked: 0.45 - k * 0.02 },
          skins: { ransacked: { 'triage-cot-collapsed-vertical': 0.45, 'triage-cot-bloodied-vertical': 0.4, 'triage-cot-vertical': 0.15 } },
        } : { object: 'iv-stand', at: 'side', chance: { triage: 0.75, ransacked: 0.35 }, skins: { ransacked: { 'iv-stand-toppled': 0.75, 'iv-stand': 0.25 } } })),
        {
          object: 'supply-crate-stack-large', at: ['side', 'south'], doorColumn: 'off', chance: { supply: 0.85, triage: 0.2, ransacked: 0.7 },
          skins: { ransacked: { 'supply-crate-stack-large-pried': 0.75, 'supply-crate-stack-large': 0.25 } },
        },
        ...[0.9, 0.6].map((chance) => ({
          object: 'supply-crate-stack-wide', at: ['south', 'wall', 'side'], doorColumn: 'off', chance: { supply: chance, triage: chance * 0.3, ransacked: chance * 0.7 },
          skins: { ransacked: { 'supply-crate-stack-wide-pried': 0.75, 'supply-crate-stack-wide': 0.25 } },
        })),
        { object: 'medical-crate', at: [{ beside: 'table' }, 'side', 'wall'], doorColumn: 'off', chance: { triage: 0.85, supply: 0.3, ransacked: 0.5 }, skins: { ransacked: 'medical-crate-pried' } },
        { object: 'medical-crate', at: ['side', 'wall', 'south'], doorColumn: 'off', chance: { triage: 0.5, supply: 0.15, ransacked: 0.3 }, skins: { ransacked: 'medical-crate-pried' } },
        { object: 'supply-crate-stack-small', at: ['side', 'wall', 'south'], doorColumn: 'off', chance: { supply: 0.7, triage: 0.2, ransacked: 0.4 } },
        { object: 'ammo-crate-single', at: ['side', 'wall', 'south'], doorColumn: 'off', chance: { supply: 0.5, triage: 0.1, ransacked: 0.3 } },
        { object: 'pallet-stack-variation-1', sheet: 'industrial-props', at: ['side', 'wall'], doorColumn: 'off', chance: { supply: 0.5, ransacked: 0.4 } },
        { object: 'jerry-cans', at: ['side', 'south', 'wall'], doorColumn: 'off', chance: { supply: 0.65, triage: 0.2, ransacked: 0.5 }, skins: { ransacked: 'jerry-cans-tipped' } },
        { object: 'oil-heater', at: 'open', doorColumn: 'off', chance: { supply: 0.7, triage: 0.85, ransacked: 0.6 }, skins: { ransacked: 'oil-heater-tipped' } },
      ],
    },
  },
};
