// `CONFIG.furnitureSets` — ruin, warehouse, factory, power plant, control room, sewers, sewer main line.

export const INDUSTRIAL_FURNITURE = {
  // The power plant (`CONFIG.powerPlantInteriors`): hall — the turbine-generators and sludge vats free-standing off the
  // door's column, spread over the floor (`scatter`; the trough and its catwalk are their own zones, kept clear), pump
  // machinery, a generator, switchgear, valve stations, gauge panels and sludge manifolds along the walls, radioactive
  // barrels, feeders and drums by the walls. control: the reactor console bank on the north wall with a chair at it, the
  // factory console, a CRT desk, filing cabinets, a chem-suit stand. workshop: the worker zombies' sludge workstations,
  // lockers, parts bins, a feeder and a suit stand. Ransacked swaps in the broken twins.
  'power-plant': {
    seedSalt: 0x9E7D,
    sheet: 'power-plant-props',
    zones: {
      hall: [
        ...[0.95, 0.6].map((chance) => ({
          object: 'turbine-horizontal', at: 'open', doorColumn: 'off', scatter: true, chance,
          skins: { abandoned: { 'turbine-horizontal': 0.75, 'turbine-wrecked-horizontal': 0.25 }, ransacked: { 'turbine-wrecked-horizontal': 0.7, 'turbine-horizontal': 0.3 } },
        })),
        ...[0.85, 0.5].map((chance) => ({
          object: 'sludge-vat', at: 'open', doorColumn: 'off', scatter: true, chance,
          skins: { abandoned: { 'sludge-vat': 0.75, 'sludge-vat-cracked': 0.25 }, ransacked: { 'sludge-vat-cracked': 0.7, 'sludge-vat': 0.3 } },
        })),
        {
          object: 'pump-machinery', sheet: 'utility-props', at: ['wall', 'open'], doorColumn: 'off', chance: 0.5,
          skins: { abandoned: { 'pump-machinery': 0.7, 'pump-machinery-wrecked': 0.3 }, ransacked: { 'pump-machinery-wrecked': 0.7, 'pump-machinery': 0.3 } },
        },
        {
          object: 'generator-broken', sheet: 'utility-props', at: ['south', 'side'], doorColumn: 'off', chance: 0.35,
          skins: { abandoned: { 'generator-broken': 0.7, 'generator-running': 0.3 } },
        },
        {
          object: 'switchgear-cabinet', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.6,
          skins: { abandoned: { 'switchgear-cabinet': 0.75, 'switchgear-cabinet-burnt': 0.25 }, ransacked: { 'switchgear-cabinet-burnt': 0.65, 'switchgear-cabinet': 0.35 } },
        },
        ...[0.65, 0.35].map((chance) => ({
          object: 'sludge-manifold-horizontal', at: ['wall', 'south'], chance,
          skins: { abandoned: { 'sludge-manifold-horizontal': 0.75, 'sludge-manifold-leaking-horizontal': 0.25 }, ransacked: { 'sludge-manifold-leaking-horizontal': 0.7, 'sludge-manifold-horizontal': 0.3 } },
        })),
        ...[0.7, 0.4].map((chance) => ({
          object: 'valve-station', sheet: 'utility-props', at: ['wall', 'side', 'south'], chance, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } },
        })),
        { object: 'gauge-panel', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.5, skins: { ransacked: { 'gauge-panel-smashed': 0.7, 'gauge-panel': 0.3 } } },
        { object: 'pipe-run-sludge-vertical', sheet: 'industrial-props', at: 'side', chance: 0.4 },
        { object: 'sludge-feeder', at: ['side', 'south'], chance: 0.5, skins: { ransacked: { 'sludge-feeder-broken': 0.7, 'sludge-feeder': 0.3 } } },
        { object: 'radioactive-barrels-horizontal', at: ['south', 'wall'], chance: 0.55 },
        ...[0.75, 0.6, 0.4].map((chance) => ({
          object: { 'radioactive-barrel': 0.6, 'radioactive-barrel-leaking': 0.4 }, at: ['side', 'south', 'wall'], chance,
          skins: { ransacked: { 'radioactive-barrel-toppled': 0.45, 'radioactive-barrel-leaking': 0.35, 'radioactive-barrel': 0.2 } },
        })),
        { object: { 'oil-drum-rusty': 2, 'oil-drum-rusty-cluster-3-variation-1': 1 }, sheet: 'industrial-props', at: ['side', 'south'], chance: 0.4 },
        { object: 'crate-stack-wooden', sheet: 'warehouse-props', at: ['side', 'south'], chance: 0.25 },
      ],
      control: [
        {
          id: 'console', object: 'reactor-console-horizontal', at: ['wall', 'south'],
          skins: { abandoned: { 'reactor-console-horizontal': 0.8, 'reactor-console-smashed-horizontal': 0.2 }, ransacked: { 'reactor-console-smashed-horizontal': 0.75, 'reactor-console-horizontal': 0.25 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console' }, chance: 0.85,
          skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
        },
        {
          object: 'control-console-horizontal', sheet: 'factory-props', at: ['wall', 'south'], chance: 0.45,
          skins: { abandoned: { 'control-console-horizontal': 0.8, 'control-console-smashed-horizontal': 0.2 }, ransacked: { 'control-console-smashed-horizontal': 0.75, 'control-console-horizontal': 0.25 } },
        },
        {
          id: 'desk', object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: ['wall', 'south', 'open'], chance: 0.55,
          skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.7, 'bullpen-desk-terminal-horizontal': 0.3 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.6,
          skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
        },
        ...[0.65, 0.3].map((chance) => ({
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        })),
        { object: 'chem-suit-stand', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'chem-suit-stand-stripped': 0.75, 'chem-suit-stand': 0.25 } } },
      ],
      workshop: [
        ...[1, 0.85, 0.5].map((chance) => ({
          object: 'sludge-workstation-horizontal', at: ['wall', 'open'], chance,
          skins: { abandoned: { 'sludge-workstation-horizontal': 0.65, 'sludge-workstation-abandoned-horizontal': 0.35 }, ransacked: { 'sludge-workstation-abandoned-horizontal': 0.75, 'sludge-workstation-horizontal': 0.25 } },
        })),
        {
          object: 'wall-locker-bank', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.7,
          skins: { abandoned: { 'wall-locker-bank': 0.8, 'wall-locker-bank-open': 0.2 }, ransacked: { 'wall-locker-bank-open': 0.75, 'wall-locker-bank': 0.25 } },
        },
        ...[0.7, 0.4].map((chance) => ({
          object: 'wall-locker', sheet: 'station-furniture', at: ['side', 'wall'], chance,
          skins: { abandoned: { 'wall-locker': 0.8, 'wall-locker-open': 0.2 }, ransacked: { 'wall-locker-open': 0.75, 'wall-locker': 0.25 } },
        })),
        { object: 'chem-suit-stand', at: ['side', 'south'], chance: 0.6, skins: { ransacked: { 'chem-suit-stand-stripped': 0.75, 'chem-suit-stand': 0.25 } } },
        ...[0.7, 0.4].map((chance) => ({
          object: 'parts-bin', sheet: 'factory-props', at: ['side', 'south', 'open'], chance,
          skins: { abandoned: { 'parts-bin': 0.8, 'parts-bin-spilled': 0.2 }, ransacked: { 'parts-bin-spilled': 0.7, 'parts-bin': 0.3 } },
        })),
        { object: 'sludge-feeder', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'sludge-feeder-broken': 0.7, 'sludge-feeder': 0.3 } } },
        { object: 'radioactive-barrel', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'radioactive-barrel-toppled': 0.6, 'radioactive-barrel': 0.4 } } },
      ],
    },
  },
  // The power plant's pipe galleries (`networks['power-plant-galleries']`): nothing in the tunnels (1-wide ledges either
  // side of the sludge channel). junction: valve stations, gauge panels, sludge manifolds, a vat, barrels, a feeder;
  // alcove: radioactive barrel stores, spare-parts crates, a worker's station, a suit stand.
  'power-plant-galleries': {
    seedSalt: 0x9E7E,
    sheet: 'power-plant-props',
    zones: {
      junction: [
        { object: 'valve-station', sheet: 'utility-props', at: ['wall', 'side'], chance: 0.6, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
        { object: 'gauge-panel', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.45, skins: { ransacked: { 'gauge-panel-smashed': 0.7, 'gauge-panel': 0.3 } } },
        {
          object: 'sludge-manifold-horizontal', at: ['wall', 'south'], chance: 0.5,
          skins: { abandoned: { 'sludge-manifold-horizontal': 0.7, 'sludge-manifold-leaking-horizontal': 0.3 }, ransacked: { 'sludge-manifold-leaking-horizontal': 0.7, 'sludge-manifold-horizontal': 0.3 } },
        },
        {
          object: 'sludge-vat', at: ['open', 'wall', 'south'], chance: 0.3,
          skins: { abandoned: { 'sludge-vat': 0.6, 'sludge-vat-cracked': 0.4 }, ransacked: { 'sludge-vat-cracked': 0.75, 'sludge-vat': 0.25 } },
        },
        ...[0.55, 0.3].map((chance) => ({
          object: { 'radioactive-barrel': 0.5, 'radioactive-barrel-leaking': 0.5 }, at: ['side', 'south', 'wall'], chance,
          skins: { ransacked: { 'radioactive-barrel-toppled': 0.45, 'radioactive-barrel-leaking': 0.4, 'radioactive-barrel': 0.15 } },
        })),
        { object: 'sludge-feeder', at: ['side', 'south'], chance: 0.25, skins: { ransacked: { 'sludge-feeder-broken': 0.7, 'sludge-feeder': 0.3 } } },
      ],
      alcove: [
        { object: { 'radioactive-barrels-horizontal': 1, 'radioactive-barrel-leaking': 0.6 }, at: ['wall', 'side', 'south'], chance: 0.6 },
        { object: 'spare-parts-crate', sheet: 'utility-props', at: ['wall', 'side', 'south'], chance: 0.45, skins: { ransacked: 'spare-parts-crate-rifled' } },
        {
          object: 'sludge-workstation-horizontal', at: ['wall', 'south'], chance: 0.3,
          skins: { abandoned: { 'sludge-workstation-abandoned-horizontal': 0.6, 'sludge-workstation-horizontal': 0.4 }, ransacked: 'sludge-workstation-abandoned-horizontal' },
        },
        { object: 'chem-suit-stand', at: ['side', 'wall'], chance: 0.2, skins: { ransacked: 'chem-suit-stand-stripped' } },
        { object: { 'radioactive-barrel': 0.5, 'radioactive-barrel-toppled': 0.5 }, at: ['wall', 'side', 'south'], chance: 0.35 },
      ],
    },
  },
  // The sludge pipeline galleries (`networks['sludge-galleries']`), from the `sludge-gallery-props` sheet: the 2-3 wide
  // tunnels kept clear but for a stray maintenance cart or gauge post. junction: valve stations, gauge posts and panels,
  // sludge manifolds, radioactive and lead-lined drums, a repair kit, a looted chem-suit cabinet; alcove: the chem-suit
  // pickup (one stocked cabinet per network: a single piece, chance 1), maintenance carts, barrel stores, spare parts.
  // Ransacked / flooded swap in the overturned, smashed and leaking twins.
  'sludge-galleries': {
    seedSalt: 0x51D9,
    sheet: 'sludge-gallery-props',
    zones: {
      alcove: [
        { object: 'chem-suit-cabinet', at: ['wall', 'side', 'south'] },
        ...[0.55, 0.3].map((chance) => ({
          object: 'maintenance-cart-horizontal', at: ['wall', 'south'], chance,
          skins: { ransacked: { 'maintenance-cart-overturned-horizontal': 0.7, 'maintenance-cart-horizontal': 0.3 }, flooded: { 'maintenance-cart-overturned-horizontal': 0.4, 'maintenance-cart-horizontal': 0.6 } },
        })),
        {
          object: { 'radioactive-barrels-horizontal': 1, 'radioactive-barrel-leaking': 0.5 }, sheet: 'power-plant-props', at: ['wall', 'side', 'south'], chance: 0.55,
          skins: { ransacked: { 'radioactive-barrel-toppled': 0.5, 'radioactive-barrel-leaking': 0.5 } },
        },
        {
          object: 'lead-drums-horizontal', at: ['wall', 'south'], chance: 0.4,
          skins: { ransacked: { 'lead-drums-breached-horizontal': 0.7, 'lead-drums-horizontal': 0.3 }, flooded: { 'lead-drums-breached-horizontal': 0.5, 'lead-drums-horizontal': 0.5 } },
        },
        { object: 'spare-parts-crate', sheet: 'utility-props', at: ['wall', 'side', 'south'], chance: 0.45, skins: { ransacked: 'spare-parts-crate-rifled' } },
        { object: 'pipe-repair-kit', at: ['side', 'south', 'wall'], chance: 0.35, skins: { ransacked: 'pipe-repair-kit-scattered' } },
      ],
      junction: [
        { object: 'valve-station', sheet: 'utility-props', at: ['wall', 'side'], chance: 0.65, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
        ...[0.6, 0.3].map((chance) => ({
          object: 'gauge-post', at: ['side', 'wall', 'south'], chance,
          skins: { ransacked: { 'gauge-post-smashed': 0.65, 'gauge-post': 0.35 }, flooded: { 'gauge-post-smashed': 0.3, 'gauge-post': 0.7 } },
        })),
        { object: 'gauge-panel', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.35, skins: { ransacked: { 'gauge-panel-smashed': 0.7, 'gauge-panel': 0.3 } } },
        {
          object: 'sludge-manifold-horizontal', sheet: 'power-plant-props', at: ['wall', 'south'], chance: 0.5,
          skins: { abandoned: { 'sludge-manifold-horizontal': 0.7, 'sludge-manifold-leaking-horizontal': 0.3 }, ransacked: { 'sludge-manifold-leaking-horizontal': 0.7, 'sludge-manifold-horizontal': 0.3 }, flooded: 'sludge-manifold-leaking-horizontal' },
        },
        ...[0.55, 0.3].map((chance) => ({
          object: { 'radioactive-barrel': 0.5, 'radioactive-barrel-leaking': 0.5 }, sheet: 'power-plant-props', at: ['side', 'south', 'wall'], chance,
          skins: { ransacked: { 'radioactive-barrel-toppled': 0.45, 'radioactive-barrel-leaking': 0.4, 'radioactive-barrel': 0.15 } },
        })),
        { object: 'lead-drums-horizontal', at: ['wall', 'south'], chance: 0.3, skins: { ransacked: 'lead-drums-breached-horizontal' } },
        { object: 'pipe-repair-kit', at: ['side', 'south'], chance: 0.3, skins: { ransacked: 'pipe-repair-kit-scattered' } },
        { object: 'chem-suit-cabinet-empty', at: ['side', 'wall'], chance: 0.3 },
      ],
      tunnel: [
        {
          object: 'maintenance-cart-horizontal', at: 'wall', chance: 0.35,
          skins: { ransacked: { 'maintenance-cart-overturned-horizontal': 0.6, 'maintenance-cart-horizontal': 0.4 } },
        },
        { object: 'gauge-post', at: 'side', chance: 0.3, skins: { ransacked: { 'gauge-post-smashed': 0.6, 'gauge-post': 0.4 } } },
      ],
    },
  },
  // The raised factory control room (`controlRoomInteriors`): the CRT control consoles under the window
  // strip, a chair at each, the shift supervisor's terminal desk and filing cabinets behind.
  'control-room': {
    seedSalt: 0xC0A9,
    sheet: 'factory-props',
    zones: {
      overlook: [
        { id: 'console1', object: 'control-console-horizontal', at: 'wall', skins: { ransacked: { 'control-console-smashed-horizontal': 0.65, 'control-console-horizontal': 0.35 } } },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console1' }, chance: 0.8,
          skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } },
        },
        {
          id: 'console2', object: 'control-console-horizontal', at: [{ beside: 'console1' }, 'wall'], chance: 0.85,
          skins: { ransacked: { 'control-console-smashed-horizontal': 0.65, 'control-console-horizontal': 0.35 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console2' }, chance: 0.6,
          skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } },
        },
        {
          object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: ['south', 'open'], chance: 0.75,
          skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.7, 'bullpen-desk-terminal-horizontal': 0.3 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.8,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.5,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        { object: 'parts-bin', at: ['side', 'south'], chance: 0.3, skins: { ransacked: 'parts-bin-spilled' } },
      ],
    },
  },
  sewers: {
    seedSalt: 0x5E3C,
    sheet: 'utility-props',
    zones: {
      junction: [
        { object: 'sluice-gate-wheel', sheet: 'sewer-props', at: ['wall', 'side'], chance: 0.55, skins: { ransacked: { 'sluice-gate-wheel-seized': 0.6, 'sluice-gate-wheel': 0.4 } } },
        { object: 'valve-station', at: ['wall', 'side'], chance: 0.6, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
        { object: 'gauge-panel', at: ['side', 'wall'], chance: 0.45, skins: { ransacked: { 'gauge-panel-smashed': 0.7, 'gauge-panel': 0.3 } } },
        {
          object: 'maintenance-locker', sheet: 'sewer-props', at: ['wall', 'side'], chance: 0.4,
          skins: { abandoned: { 'maintenance-locker': 0.6, 'maintenance-locker-open': 0.4 }, ransacked: { 'maintenance-locker-looted': 0.7, 'maintenance-locker-open': 0.3 } },
        },
        { object: { 'pipe-run-vertical': 0.6, 'pipe-run-sludge-vertical': 0.4 }, sheet: 'industrial-props', at: 'side', chance: 0.5 },
        { object: { 'debris-pile-washed-up': 1, 'debris-pile-washed-up-horizontal': 1 }, sheet: 'sewer-props', at: ['south', 'side', 'wall'], chance: 0.6 },
        { object: { 'trash-bag-pile-variation-1': 1, 'trash-bag-pile-variation-2': 1, 'trash-bag-pile-variation-3': 1 }, sheet: 'junk', at: ['south', 'side', 'open'], chance: 0.6 },
        { object: { 'scrap-pile-variation-1': 1, 'scrap-pile-variation-2': 1 }, sheet: 'junk', at: ['south', 'side', 'open'], chance: 0.4 },
        { object: 'oil-drum-rusty', sheet: 'industrial-props', at: ['side', 'wall'], chance: 0.45 },
      ],
      alcove: [
        { object: { 'cave-in-horizontal': 1, 'cave-in-vertical': 1 }, sheet: 'sewer-props', at: ['wall', 'side', 'south'], chance: 0.3 },
        { object: 'sewer-stash-box', sheet: 'sewer-props', at: ['wall', 'side', 'south'], chance: 0.4, skins: { ransacked: 'sewer-stash-box-opened' } },
        { object: 'rat-nest', sheet: 'sewer-props', at: ['wall', 'side', 'south'], chance: 0.45, skins: { ransacked: { 'rat-nest-disturbed': 0.6, 'rat-nest': 0.4 } } },
        { object: 'spare-parts-crate', at: ['wall', 'side', 'south'], chance: 0.4, skins: { ransacked: 'spare-parts-crate-rifled' } },
        { object: 'debris-pile-washed-up', sheet: 'sewer-props', at: ['wall', 'side', 'south'], chance: 0.35 },
        { object: { 'trash-bag-pile-variation-1': 1, 'scrap-pile-variation-3': 1 }, sheet: 'junk', at: ['wall', 'side', 'south'], chance: 0.35 },
      ],
    },
  },
  'sewers-main': {
    seedSalt: 0x5E3D,
    sheet: 'sewer-props',
    zones: {
      junction: [
        { object: 'sluice-gate-wheel', at: ['wall', 'side'], chance: 0.7, skins: { ransacked: { 'sluice-gate-wheel-seized': 0.6, 'sluice-gate-wheel': 0.4 } } },
        { object: 'sluice-gate-wheel', at: ['wall', 'side'], chance: 0.35, skins: { abandoned: { 'sluice-gate-wheel-seized': 0.5, 'sluice-gate-wheel': 0.5 }, ransacked: 'sluice-gate-wheel-seized' } },
        { object: 'valve-station', sheet: 'utility-props', at: ['wall', 'side'], chance: 0.5, skins: { ransacked: { 'valve-station-broken': 0.6, 'valve-station': 0.4 } } },
        ...[0.55, 0.3].map((chance) => ({
          object: 'maintenance-locker', at: ['wall', 'side'], chance,
          skins: { abandoned: { 'maintenance-locker': 0.6, 'maintenance-locker-open': 0.4 }, ransacked: { 'maintenance-locker-looted': 0.7, 'maintenance-locker-open': 0.3 } },
        })),
        { object: { 'pipe-run-vertical': 0.5, 'pipe-run-sludge-vertical': 0.5 }, sheet: 'industrial-props', at: 'side', chance: 0.45 },
        ...[0.7, 0.45].map((chance) => ({ object: { 'debris-pile-washed-up': 1, 'debris-pile-washed-up-horizontal': 1.2 }, at: ['south', 'side', 'wall'], chance })),
        { object: 'rat-nest', at: ['side', 'south', 'wall'], chance: 0.3, skins: { ransacked: { 'rat-nest-disturbed': 0.6, 'rat-nest': 0.4 } } },
        { object: { 'trash-bag-pile-variation-1': 1, 'trash-bag-pile-variation-2': 1, 'scrap-pile-variation-1': 1 }, sheet: 'junk', at: ['south', 'side', 'open'], chance: 0.45 },
        { object: 'oil-drum-rusty', sheet: 'industrial-props', at: ['side', 'wall'], chance: 0.35 },
      ],
      alcove: [
        ...[0.65, 0.45, 0.3].map((chance) => ({ object: { 'cave-in-horizontal': 1, 'cave-in-vertical': 1 }, at: ['wall', 'side', 'south'], chance })),
        ...[0.55, 0.35].map((chance) => ({ object: 'sewer-stash-box', at: ['wall', 'side', 'south'], chance, skins: { ransacked: 'sewer-stash-box-opened' } })),
        ...[0.55, 0.35].map((chance) => ({ object: 'rat-nest', at: ['wall', 'side', 'south'], chance, skins: { ransacked: { 'rat-nest-disturbed': 0.6, 'rat-nest': 0.4 } } })),
        { object: 'debris-pile-washed-up', at: ['wall', 'side', 'south'], chance: 0.4 },
        { object: 'spare-parts-crate', sheet: 'utility-props', at: ['wall', 'side', 'south'], chance: 0.3, skins: { ransacked: 'spare-parts-crate-rifled' } },
      ],
    },
  },
  // The warehouse (`CONFIG.warehouseInteriors`), from the `warehouse-props` sheet: pallet-rack runs laid end
  // to end across the open floor (`at: 'aisle'`), so they read as parallel east-west aisles, kept off the
  // front door's column (the main north-south corridor); a dead forklift parked near the south wall; pallets,
  // wrapped loads, crate stacks and a pallet jack on the dock strip; a desk, chair and filing cabinet in the
  // office box. The racks are generic: factory / power plant stores reuse them.
  // The concrete ruin (`CONFIG.ruinInteriors`): the `ruin-props` husks and rubble. shelled: shot up — a sandbag
  // firing position under the sandbagged window (its `lore` pin) with an emptied ammo crate, rubble heaps,
  // plaster-dusted furniture where it stood, a toppled filing cabinet / office chair; burnt: the furniture
  // burnt to charred husks, a little rubble; collapsed: the ceiling came down — a fallen beam or slab, big
  // rubble heaps, a stair flight snapped off, dusty furniture half buried. The blown-through back room
  // (`gutted`) takes side-wall pieces and rubble. The door column stays a way in.
  ruin: {
    seedSalt: 0x7B20,
    sheet: 'ruin-props',
    clearDoorways: true,
    zones: {
      hall: [
        {
          object: { 'ceiling-beam-collapsed-horizontal': 0.6, 'ceiling-beam-collapsed-vertical': 0.4 }, at: ['open', 'south', 'side', 'wall'], doorColumn: 'off',
          chance: { collapsed: 0.9, default: 0 },
        },
        { object: 'concrete-slab-fallen-horizontal', at: ['open', 'wall', 'south'], doorColumn: 'off', chance: { collapsed: 0.7, shelled: 0.1, default: 0 } },
        {
          id: 'nest', object: { 'sandbag-nest-horizontal': 0.65, 'sandbag-nest-short-horizontal': 0.35 },
          at: [{ lore: 'window_sandbagged' }, 'wall', 'open', 'south'], doorColumn: 'off', chance: { shelled: 0.75, collapsed: 0.15, burnt: 0.1 },
        },
        { object: 'ammo-crate-empty', at: [{ beside: 'nest' }, 'side', 'wall'], chance: { shelled: 0.55, default: 0.15 } },
        {
          object: { 'rubble-pile-large': 0.6, 'rubble-pile-brick-large': 0.4 }, at: ['wall', 'side', 'south', 'open'], doorColumn: 'off',
          chance: { collapsed: 0.9, shelled: 0.55, burnt: 0.25 },
        },
        { object: 'stair-stub-collapsed', at: ['wall', 'south'], doorColumn: 'off', chance: { collapsed: 0.35, shelled: 0.15, default: 0 } },
        {
          object: 'couch-dusty-horizontal', at: ['wall', 'south'], chance: { shelled: 0.55, burnt: 0.75, collapsed: 0.25 },
          skins: { burnt: 'couch-burnt-horizontal' },
        },
        {
          object: 'table-dusty-horizontal', at: ['open', 'wall'], chance: { shelled: 0.4, burnt: 0.6, collapsed: 0.15 },
          skins: { burnt: 'table-burnt-horizontal' },
        },
        { object: 'chair-dusty', at: ['open', 'side'], chance: { shelled: 0.4, burnt: 0.55, collapsed: 0.15 }, skins: { burnt: 'chair-burnt' } },
        { object: 'wardrobe-dusty', at: ['wall', 'side'], chance: { shelled: 0.35, burnt: 0.55, collapsed: 0.2 }, skins: { burnt: 'wardrobe-burnt' } },
        { object: 'bed-frame-dusty-vertical', at: ['side', 'wall'], chance: { shelled: 0.3, burnt: 0.5, collapsed: 0.15 }, skins: { burnt: 'bed-frame-burnt-vertical' } },
        { object: 'filing-cabinet-toppled-horizontal', at: ['wall', 'side', 'south'], chance: { shelled: 0.35, burnt: 0.15, collapsed: 0.25 } },
        { object: 'office-chair-toppled', sheet: 'police-props', at: ['open', 'side'], chance: { shelled: 0.25, default: 0.1 } },
        { object: 'rubble-pile-horizontal', at: ['wall', 'side', 'south'], chance: { collapsed: 0.75, shelled: 0.5, burnt: 0.3 } },
        ...[0.7, 0.45].map((chance) => ({
          object: { 'rubble-pile-small': 0.6, 'rubble-bricks': 0.4 }, at: ['side', 'south', 'wall', 'open'],
          chance: { burnt: chance * 0.6, default: chance },
        })),
      ],
      back: [
        { object: 'ceiling-beam-collapsed-vertical', at: 'side', chance: { collapsed: 0.6, default: 0 } },
        { object: 'sandbag-nest-short-horizontal', at: ['south', 'wall'], chance: { shelled: 0.35, default: 0.05 } },
        { object: 'wardrobe-dusty', at: 'side', chance: { shelled: 0.35, burnt: 0.5, collapsed: 0.2 }, skins: { burnt: 'wardrobe-burnt' } },
        { object: 'bed-frame-dusty-vertical', at: 'side', chance: { shelled: 0.35, burnt: 0.5, collapsed: 0.2 }, skins: { burnt: 'bed-frame-burnt-vertical' } },
        { object: 'ammo-crate-empty', at: ['side', 'south', 'wall'], chance: { shelled: 0.4, default: 0.1 } },
        { object: 'rubble-pile-horizontal', at: ['south', 'wall'], chance: { collapsed: 0.6, shelled: 0.35, burnt: 0.2 } },
        { object: { 'rubble-pile-small': 0.6, 'rubble-bricks': 0.4 }, at: ['side', 'south', 'wall'], chance: { burnt: 0.35, default: 0.6 } },
      ],
    },
  },
  warehouse: {
    seedSalt: 0xA4E3,
    sheet: 'warehouse-props',
    zones: {
      floor: [
        {
          object: { 'forklift-husk-vertical': 1 }, at: 'open', southFirst: true, doorColumn: 'off', chance: 0.6,
          skins: { ransacked: { 'forklift-husk-vertical': 0.5, 'forklift-husk-burnt-vertical': 0.5 } },
        },
        ...[1, 1, 1, 1, 1, 1, 0.9, 0.9, 0.9, 0.8, 0.8, 0.8].map((chance) => ({
          object: {
            'warehouse-rack-stocked-horizontal': 0.35, 'warehouse-rack-sparse-horizontal': 0.25, 'warehouse-rack-empty-horizontal': 0.05,
            'warehouse-rack-stocked-short-horizontal': 0.2, 'warehouse-rack-sparse-short-horizontal': 0.15,
          },
          at: 'aisle', doorColumn: 'off', chance,
          skins: {
            ransacked: {
              'warehouse-rack-sparse-horizontal': 0.25, 'warehouse-rack-empty-horizontal': 0.25, 'warehouse-rack-toppled-horizontal': 0.2,
              'warehouse-rack-sparse-short-horizontal': 0.15, 'warehouse-rack-empty-short-horizontal': 0.15,
            },
          },
        })),
      ],
      dock: [
        {
          object: 'pallet-wrapped-tower', at: ['side', 'open'],
          skins: { ransacked: { 'pallet-wrapped-tower-torn': 0.7, 'pallet-wrapped-tower': 0.3 } },
        },
        { object: 'crate-stack-wooden', at: ['side', 'open'], chance: 0.7 },
        { object: { 'pallet-stack-variation-1': 1, 'pallet-stack-variation-2': 1 }, sheet: 'industrial-props', at: ['side', 'open'] },
        { object: { 'pallet-flat-variation-1': 1, 'pallet-flat-variation-2': 1 }, sheet: 'industrial-props', at: ['side', 'open'], chance: 0.6 },
        { object: 'box-pallet-horizontal', sheet: 'retail-props', at: ['side', 'open'], chance: 0.6 },
        { object: 'pallet-jack', at: ['side', 'open'], chance: 0.75 },
        { object: 'oil-drum-rusty', sheet: 'industrial-props', at: 'side', chance: 0.4 },
        {
          object: 'forklift-husk-vertical', at: 'open', chance: 0.2,
          skins: { ransacked: { 'forklift-husk-vertical': 0.5, 'forklift-husk-burnt-vertical': 0.5 } },
        },
      ],
      office: [
        {
          id: 'desk', object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: 'wall',
          skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.7, 'bullpen-desk-terminal-horizontal': 0.3 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.9,
          skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'desk' }, 'wall', 'side'], chance: 0.85,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall'], chance: 0.4,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
      ],
    },
  },
  // The factory floor (`CONFIG.factoryInteriors`), from the `factory-props` sheet: the big machines stand free on
  // the floor (`open`, a clear ring round each, `scatter`ed so they spread out as obstacles to walk between), kept
  // off the front door's column (the main corridor); conveyor sections laid end to end into a line (`aisle`); parts bins, a
  // drill press, a tool chest / workbench, switchgear, a generator, a pallet jack, crates and drums along the
  // walls. control: the console bank on the back wall with a chair at it, a CRT desk, a filing cabinet. lockers:
  // locker banks and wall lockers down the side walls, a bench in the middle. Ransacked swaps in the broken twins.
  factory: {
    seedSalt: 0xFAC5,
    sheet: 'factory-props',
    zones: {
      floor: [
        {
          object: 'stamping-press', at: 'open', doorColumn: 'off', scatter: true, chance: 0.9,
          skins: { abandoned: { 'stamping-press': 0.75, 'stamping-press-broken': 0.25 }, ransacked: { 'stamping-press-broken': 0.7, 'stamping-press': 0.3 } },
        },
        ...[0.85, 0.35].map((chance) => ({
          object: 'lathe-horizontal', at: 'open', doorColumn: 'off', scatter: true, chance,
          skins: { abandoned: { 'lathe-horizontal': 0.75, 'lathe-stripped-horizontal': 0.25 }, ransacked: { 'lathe-stripped-horizontal': 0.7, 'lathe-horizontal': 0.3 } },
        })),
        {
          object: 'injection-molder', at: 'open', doorColumn: 'off', scatter: true, chance: 0.7,
          skins: { abandoned: { 'injection-molder': 0.75, 'injection-molder-wrecked': 0.25 }, ransacked: { 'injection-molder-wrecked': 0.7, 'injection-molder': 0.3 } },
        },
        ...[0.85, 0.85, 0.7, 0.5].map((chance) => ({
          object: { 'conveyor-horizontal': 0.5, 'conveyor-crates-horizontal': 0.5 }, at: 'aisle', doorColumn: 'off', chance,
          skins: { ransacked: { 'conveyor-jammed-horizontal': 0.6, 'conveyor-horizontal': 0.25, 'conveyor-crates-horizontal': 0.15 } },
        })),
        {
          object: 'drill-press', at: ['side', 'wall', 'open'], chance: 0.6,
          skins: { abandoned: { 'drill-press': 0.75, 'drill-press-broken': 0.25 }, ransacked: { 'drill-press-broken': 0.7, 'drill-press': 0.3 } },
        },
        ...[0.75, 0.5].map((chance) => ({
          object: 'parts-bin', at: ['side', 'south', 'open'], chance,
          skins: { abandoned: { 'parts-bin': 0.8, 'parts-bin-spilled': 0.2 }, ransacked: { 'parts-bin-spilled': 0.7, 'parts-bin': 0.3 } },
        })),
        {
          object: 'tool-chest-rolling', sheet: 'garage-props', at: ['side', 'south'], chance: 0.5,
          skins: { ransacked: { 'tool-chest-rolling-ransacked': 0.75, 'tool-chest-rolling': 0.25 } },
        },
        {
          object: 'workbench-horizontal', sheet: 'garage-props', at: ['south', 'wall'], chance: 0.45,
          skins: { ransacked: { 'workbench-ransacked-horizontal': 0.7, 'workbench-horizontal': 0.3 } },
        },
        {
          object: 'switchgear-cabinet', sheet: 'utility-props', at: ['side', 'wall'], chance: 0.6,
          skins: { abandoned: { 'switchgear-cabinet': 0.75, 'switchgear-cabinet-burnt': 0.25 }, ransacked: { 'switchgear-cabinet-burnt': 0.65, 'switchgear-cabinet': 0.35 } },
        },
        {
          object: 'generator-broken', sheet: 'utility-props', at: ['south', 'side'], doorColumn: 'off', chance: 0.3,
          skins: { abandoned: { 'generator-broken': 0.7, 'generator-running': 0.3 } },
        },
        { object: 'pallet-jack', sheet: 'warehouse-props', at: ['side', 'open'], chance: 0.4 },
        { object: 'crate-stack-wooden', sheet: 'warehouse-props', at: ['side', 'south'], chance: 0.35 },
        { object: { 'oil-drum-rusty': 2, 'oil-drum-rusty-cluster-3-variation-1': 1 }, sheet: 'industrial-props', at: ['side', 'south'], chance: 0.55 },
      ],
      control: [
        {
          id: 'console', object: 'control-console-horizontal', at: ['wall', 'south'],
          skins: { abandoned: { 'control-console-horizontal': 0.8, 'control-console-smashed-horizontal': 0.2 }, ransacked: { 'control-console-smashed-horizontal': 0.75, 'control-console-horizontal': 0.25 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console' }, chance: 0.85,
          skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
        },
        {
          id: 'desk', object: 'bullpen-desk-terminal-horizontal', sheet: 'police-props', at: ['wall', 'south', 'open'], chance: 0.6,
          skins: { ransacked: { 'bullpen-desk-terminal-ransacked-horizontal': 0.7, 'bullpen-desk-terminal-horizontal': 0.3 } },
        },
        {
          object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.6,
          skins: { ransacked: { 'office-chair-toppled': 0.5, 'office-chair-facing-north': 0.5 } },
        },
        {
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall', 'south'], chance: 0.7,
          skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } },
        },
      ],
      lockers: [
        ...[1, 0.8].map((chance) => ({
          object: 'wall-locker-bank', sheet: 'station-furniture', at: ['side', 'wall'], chance,
          skins: { abandoned: { 'wall-locker-bank': 0.8, 'wall-locker-bank-open': 0.2 }, ransacked: { 'wall-locker-bank-open': 0.75, 'wall-locker-bank': 0.25 } },
        })),
        { object: { 'bench-vertical': 1, 'bench-horizontal': 1 }, sheet: 'cellar-props', at: ['open', 'side', 'south', 'wall'], chance: 0.8 },
        ...[0.8, 0.6, 0.4].map((chance) => ({
          object: 'wall-locker', sheet: 'station-furniture', at: ['side', 'wall'], chance,
          skins: { abandoned: { 'wall-locker': 0.8, 'wall-locker-open': 0.2 }, ransacked: { 'wall-locker-open': 0.75, 'wall-locker': 0.25 } },
        })),
      ],
    },
  },
};
