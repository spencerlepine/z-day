// `CONFIG.furnitureSets` — the lab: entrance, vestibule, levels and rooms.

export const LAB_FURNITURE = {
  // The blast-door vestibule (`CONFIG.vestibuleInteriors`), from the `vestibule-props` sheet: the hazmat-suit rack
  // (hooks empty: the chem suits are gone) and a chem-suit locker on the north wall, the decon shower gantry on the south
  // wall, free-standing decon showers, a suit-up bench, decon drums, the blast-door control console, an evac crate. The
  // stairs' arrival, the sealed door's sill row (its Level 1 column) and the drain stamp are passages (kept clear).
  // Abandoned orderly, ransacked broken / toppled / pried open / leaking, lockdown intact with the console lit red.
  'blast-vestibule': {
    seedSalt: 0xB1A7,
    sheet: 'vestibule-props',
    clearDoorways: true,
    zones: {
      airlock: [
        {
          object: 'hazmat-rack-horizontal', at: ['wall', 'south'], chance: { default: 0.85, lockdown: 0.95 },
          skins: {
            abandoned: { 'hazmat-rack-horizontal': 0.8, 'hazmat-rack-torn-horizontal': 0.2 },
            ransacked: { 'hazmat-rack-toppled-horizontal': 0.45, 'hazmat-rack-torn-horizontal': 0.35, 'hazmat-rack-horizontal': 0.2 },
          },
        },
        {
          object: 'decon-gantry-horizontal', at: 'south', chance: { default: 0.5, lockdown: 0.65 },
          skins: {
            abandoned: { 'decon-gantry-horizontal': 0.75, 'decon-gantry-broken-horizontal': 0.25 },
            ransacked: { 'decon-gantry-broken-horizontal': 0.75, 'decon-gantry-horizontal': 0.25 },
          },
        },
        {
          object: 'decon-shower', at: ['side', 'wall'], chance: 0.7,
          skins: { abandoned: { 'decon-shower': 0.75, 'decon-shower-broken': 0.25 }, ransacked: { 'decon-shower-broken': 0.7, 'decon-shower': 0.3 } },
        },
        {
          object: 'suit-locker', at: ['side', 'wall'], chance: 0.45,
          skins: { abandoned: { 'suit-locker': 0.7, 'suit-locker-open': 0.3 }, ransacked: { 'suit-locker-open': 0.8, 'suit-locker': 0.2 } },
        },
        {
          object: 'door-console', at: ['side', 'wall'], chance: { default: 0.45, lockdown: 0.7 },
          skins: { ransacked: { 'door-console-smashed': 0.7, 'door-console': 0.3 }, lockdown: 'door-console-lockdown' },
        },
        {
          object: 'decon-bench-horizontal', at: ['wall', 'south'], chance: 0.3,
          skins: { ransacked: { 'decon-bench-overturned-horizontal': 0.7, 'decon-bench-horizontal': 0.3 } },
        },
        {
          object: 'chem-drums', at: 'side', chance: { default: 0.4, lockdown: 0.55 },
          skins: { abandoned: { 'chem-drums': 0.8, 'chem-drums-leaking': 0.2 }, ransacked: { 'chem-drums-leaking': 0.7, 'chem-drums': 0.3 } },
        },
        { object: 'evac-crate', sheet: 'lab-entrance-props', at: 'side', chance: 0.2, skins: { ransacked: 'evac-crate-pried' } },
      ],
    },
  },
  // The lab surface-entrance building (`CONFIG.labEntranceInteriors`), from the `lab-entrance-props` sheet. Lobby: the
  // evacuees' leftovers — luggage piles, suitcases, duffels, a steamer trunk, evacuation crates along the walls, queue
  // stanchions out on the floor. Checkpoint: the security desk on the north wall (the guard's chair at its foot), the
  // CCTV monitor bank beside it, a line of turnstiles and a keycard reader post south of the desk, an equipment rack,
  // a CRT stand and a filing cabinet. Vault: a reader post, a crate or a suitcase (the blast door's sill, the
  // freight-lift deck and the stair well down to the vestibule kept clear). Abandoned orderly,
  // ransacked rifled / smashed / knocked over, lockdown intact with the monitors and reader still lit.
  'lab-entrance': {
    seedSalt: 0x1AB3,
    sheet: 'lab-entrance-props',
    clearDoorways: true,
    zones: {
      lobby: [
        {
          object: 'luggage-pile-horizontal', at: ['wall', 'south', 'side'], doorColumn: 'off', chance: { default: 0.8, lockdown: 0.6 },
          skins: { ransacked: { 'luggage-pile-rifled-horizontal': 0.85, 'luggage-pile-horizontal': 0.15 } },
        },
        {
          object: 'evac-crates-horizontal', at: ['south', 'wall'], doorColumn: 'off', chance: { default: 0.6, lockdown: 0.75 },
          skins: { ransacked: { 'evac-crates-pried-horizontal': 0.8, 'evac-crates-horizontal': 0.2 } },
        },
        { object: 'stanchions-horizontal', at: 'aisle', doorColumn: 'off', chance: { default: 0.75, ransacked: 0.65 }, skins: { ransacked: { 'stanchions-knocked-horizontal': 0.75, 'stanchions-horizontal': 0.25 } } },
        { object: 'stanchions-horizontal', at: 'aisle', doorColumn: 'off', chance: { default: 0.35, ransacked: 0.3 }, skins: { ransacked: 'stanchions-knocked-horizontal' } },
        { object: 'suitcase-stack', at: ['side', 'south'], doorColumn: 'off', chance: 0.55, skins: { ransacked: { 'suitcase-stack-rifled': 0.85, 'suitcase-stack': 0.15 } } },
        { object: 'duffel-bags', at: ['side', 'south', 'open'], doorColumn: 'off', chance: 0.45, skins: { ransacked: { 'duffel-bags-rifled': 0.85, 'duffel-bags': 0.15 } } },
        { object: 'steamer-trunk', at: ['side', 'south'], doorColumn: 'off', chance: 0.3, skins: { ransacked: 'steamer-trunk-rifled' } },
        { object: 'evac-crate', at: ['side', 'south', 'wall'], doorColumn: 'off', chance: { default: 0.35, lockdown: 0.5 }, skins: { ransacked: { 'evac-crate-pried': 0.8, 'evac-crate': 0.2 } } },
        { object: 'suitcase', sheet: 'motel-furniture', at: 'open', doorColumn: 'off', chance: { default: 0.25, ransacked: 0.45, lockdown: 0.1 }, skins: { ransacked: 'suitcase-rifled' } },
      ],
      checkpoint: [
        {
          id: 'desk', object: 'security-desk-horizontal', at: 'wall', chance: 0.95,
          skins: { ransacked: { 'security-desk-ransacked-horizontal': 0.85, 'security-desk-horizontal': 0.15 } },
        },
        { object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.75, skins: { ransacked: { 'office-chair-toppled': 0.7, 'office-chair-facing-north': 0.3 } } },
        {
          object: 'monitor-bank-horizontal', at: [{ beside: 'desk' }, 'wall'], chance: 0.9,
          skins: {
            abandoned: { 'monitor-bank-horizontal': 0.85, 'monitor-bank-smashed-horizontal': 0.15 },
            ransacked: { 'monitor-bank-smashed-horizontal': 0.85, 'monitor-bank-horizontal': 0.15 },
            lockdown: 'monitor-bank-lit-horizontal',
          },
        },
        // the narrow checkpoint has no wall left for the bank: a CRT stand on the desk's other side
        { object: 'crt-terminal-stand', sheet: 'comms-props', at: [{ beside: 'desk' }, 'side'], chance: 0.6, skins: { ransacked: { 'crt-terminal-stand-smashed': 0.8, 'crt-terminal-stand': 0.2 } } },
        // the turnstile line just south of the desk, a reader post at its end
        ...[0.9, 0.75, 0.4].map((chance) => ({
          object: 'turnstile', at: 'aisle', chance,
          skins: { abandoned: { 'turnstile-forced': 0.6, turnstile: 0.4 }, ransacked: { 'turnstile-broken': 0.6, 'turnstile-forced': 0.3, turnstile: 0.1 } },
        })),
        {
          object: 'keycard-reader-post', at: ['aisle', 'side'], chance: 0.75,
          skins: { ransacked: { 'keycard-reader-post-smashed': 0.8, 'keycard-reader-post': 0.2 }, lockdown: 'keycard-reader-post-locked' },
        },
        {
          object: 'equipment-rack', sheet: 'comms-props', at: 'side', chance: 0.5,
          skins: { ransacked: { 'equipment-rack-gutted': 0.75, 'equipment-rack': 0.25 }, lockdown: 'equipment-rack-lit' },
        },
        { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } } },
      ],
      // the way down is the vestibule's stair well (`labEntranceInteriors.levels`), no longer the sealed set piece
      vault: [
        { object: 'keycard-reader-post', at: 'side', chance: { default: 0.3, lockdown: 0.6 }, skins: { ransacked: 'keycard-reader-post-smashed', lockdown: 'keycard-reader-post-locked' } },
        { object: 'evac-crate', at: ['side', 'south'], chance: 0.35, skins: { ransacked: 'evac-crate-pried' } },
        { object: 'suitcase-stack', at: ['side', 'south'], chance: { default: 0.2, ransacked: 0.3, lockdown: 0.1 }, skins: { ransacked: 'suitcase-stack-rifled' } },
      ],
    },
  },
  // The pump house / substation (`CONFIG.pumpHouseInteriors`), from the shared `utility-props`: the pump machinery
  // block as the centrepiece, the diesel generator (abandoned: mostly broken, some still running; ransacked: broken —
  // static props, no repair mechanic), a gauge panel and valve stations on the walls, spare-parts crates, garage
  // spares. The substation's transformer bay (2 floor rows behind the cage): a pad-mount transformer and a
  // switchgear cabinet on a side wall, valve stations against the cage, a crate at the back.
  // The sewers (`networks.sewers`, in industrial.mjs): sluice gate wheels, valve stations, gauges, crew maintenance
  // lockers and pipe runs in the junctions and chambers, washed-up debris, trash and scrap, rusty drums; the
  // dead-end alcoves take a `sewer-props` cave-in now and then, a survivor's stash box, a rat nest, crew spare
  // parts and junk. The main line below (`networks['sewers-main']`) is the same from `sewer-props`, older and
  // more choked: more sluice wheels and lockers, more debris, and its dead ends mostly caved in or stash /
  // rat-nest alcoves. Ransacked: wheels seized, lockers looted, stashes opened, nests kicked apart. Nothing
  // in a tunnel: its ledges beside the channel are one cell wide.
  // Level 3 — Experiment labs, from the `lab-l3-props` sheet. The network (`networks['lab-l3']`): the tunnels (2-3
  // wide) take only sparse wall-hugging 1-deep pieces — chemical shelves, centrifuges, a tank console, decon drums;
  // the lab-bench chambers (`junction`) lab tables with beakers, centrifuges, chemical and specimen-jar shelves, a stray
  // specimen tank; the dead-end alcoves are chemical stores. Abandoned orderly, ransacked looted / smashed, breached
  // (containment failed) shattered / burst / bloodied.
  'lab-l3': {
    seedSalt: 0x3E1A3,
    sheet: 'lab-l3-props',
    zones: {
      tunnel: [
        ...[0.45, 0.25].map((chance) => ({
          object: 'chemical-shelf-horizontal', at: 'wall', scatter: true, chance,
          skins: { ransacked: { 'chemical-shelf-looted-horizontal': 0.75, 'chemical-shelf-horizontal': 0.25 }, breached: { 'chemical-shelf-looted-horizontal': 0.5, 'chemical-shelf-horizontal': 0.5 } },
        })),
        { object: 'chemical-shelf-vertical', at: 'side', scatter: true, chance: 0.3, skins: { ransacked: { 'chemical-shelf-looted-vertical': 0.75, 'chemical-shelf-vertical': 0.25 }, breached: { 'chemical-shelf-looted-vertical': 0.5, 'chemical-shelf-vertical': 0.5 } } },
        { object: 'centrifuge', at: ['wall', 'side'], scatter: true, chance: 0.35, skins: { ransacked: { 'centrifuge-broken': 0.65, centrifuge: 0.35 }, breached: { 'centrifuge-broken': 0.5, centrifuge: 0.5 } } },
        { object: 'tank-console', at: ['side', 'wall'], scatter: true, chance: 0.2, skins: { ransacked: { 'tank-console-smashed': 0.7, 'tank-console': 0.3 }, breached: { 'tank-console-smashed': 0.5, 'tank-console': 0.5 } } },
        { object: 'chem-drums', sheet: 'vestibule-props', at: ['side', 'wall'], scatter: true, chance: 0.3, skins: { ransacked: { 'chem-drums-leaking': 0.6, 'chem-drums': 0.4 }, breached: { 'chem-drums-leaking': 0.5, 'chem-drums': 0.5 } } },
        { object: 'gurney-vertical', sheet: 'medical-props', at: 'side', scatter: true, chance: { abandoned: 0.1, ransacked: 0.15, breached: 0.3 }, skins: { ransacked: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 }, breached: { 'gurney-overturned-vertical': 0.5, 'gurney-vertical': 0.5 } } },
      ],
      junction: [
        ...[0.95, 0.75, 0.5, 0.3].map((chance) => ({
          object: 'lab-table-horizontal', at: ['open', 'wall'], scatter: true, chance,
          skins: { abandoned: { 'lab-table-horizontal': 0.8, 'lab-table-ransacked-horizontal': 0.2 }, ransacked: { 'lab-table-ransacked-horizontal': 0.75, 'lab-table-horizontal': 0.25 }, breached: { 'lab-table-ransacked-horizontal': 0.6, 'lab-table-horizontal': 0.4 } },
        })),
        { object: 'lab-bench-horizontal', sheet: 'medical-props', at: 'wall', scatter: true, chance: 0.45, skins: { ransacked: { 'lab-bench-smashed-horizontal': 0.7, 'lab-bench-horizontal': 0.3 }, breached: { 'lab-bench-smashed-horizontal': 0.5, 'lab-bench-horizontal': 0.5 } } },
        ...[0.7, 0.4].map((chance) => ({
          object: 'centrifuge', at: ['wall', 'side', 'south'], scatter: true, chance,
          skins: { ransacked: { 'centrifuge-broken': 0.65, centrifuge: 0.35 }, breached: { 'centrifuge-broken': 0.5, centrifuge: 0.5 } },
        })),
        ...[0.7, 0.4].map((chance) => ({
          object: 'chemical-shelf-horizontal', at: ['wall', 'south'], scatter: true, chance,
          skins: { ransacked: { 'chemical-shelf-looted-horizontal': 0.6, 'chemical-shelf-toppled-horizontal': 0.25, 'chemical-shelf-horizontal': 0.15 }, breached: { 'chemical-shelf-looted-horizontal': 0.35, 'chemical-shelf-toppled-horizontal': 0.25, 'chemical-shelf-horizontal': 0.4 } },
        })),
        { object: 'chemical-shelf-vertical', at: 'side', scatter: true, chance: 0.45, skins: { ransacked: { 'chemical-shelf-looted-vertical': 0.75, 'chemical-shelf-vertical': 0.25 }, breached: { 'chemical-shelf-looted-vertical': 0.5, 'chemical-shelf-vertical': 0.5 } } },
        { object: 'specimen-jar-shelf-horizontal', at: ['wall', 'south'], scatter: true, chance: 0.35, skins: { ransacked: { 'specimen-jar-shelf-smashed-horizontal': 0.7, 'specimen-jar-shelf-horizontal': 0.3 }, breached: { 'specimen-jar-shelf-smashed-horizontal': 0.5, 'specimen-jar-shelf-horizontal': 0.5 } } },
        {
          object: 'specimen-tank', at: ['wall', 'side'], scatter: true, chance: 0.35,
          skins: {
            abandoned: { 'specimen-tank': 0.7, 'specimen-tank-cracked': 0.25, 'specimen-tank-shattered': 0.05 },
            ransacked: { 'specimen-tank-cracked': 0.45, 'specimen-tank-shattered': 0.3, 'specimen-tank': 0.25 },
            breached: { 'specimen-tank-shattered': 0.7, 'specimen-tank-cracked': 0.2, 'specimen-tank': 0.1 },
          },
        },
        { object: 'tank-console', at: ['wall', 'side'], scatter: true, chance: 0.3, skins: { ransacked: { 'tank-console-smashed': 0.7, 'tank-console': 0.3 }, breached: { 'tank-console-smashed': 0.5, 'tank-console': 0.5 } } },
        { object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'wall', 'south'], scatter: true, chance: { abandoned: 0.35, ransacked: 0.4, breached: 0.6 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, breached: { 'biohazard-bin-tipped': 0.5, 'biohazard-bin': 0.5 } } },
        { object: 'gurney-vertical', sheet: 'medical-props', at: ['open', 'side'], scatter: true, chance: { abandoned: 0.15, ransacked: 0.25, breached: 0.35 }, skins: { ransacked: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 }, breached: { 'gurney-overturned-vertical': 0.5, 'gurney-vertical': 0.5 } } },
        { object: 'body-bag-torn-horizontal', sheet: 'lower-level-props', at: ['south', 'open'], scatter: true, chance: { abandoned: 0, ransacked: 0.1, breached: 0.35 } },
      ],
      alcove: [
        ...[0.85, 0.5].map((chance) => ({
          object: 'chemical-shelf-horizontal', at: ['wall', 'south'], chance,
          skins: { ransacked: { 'chemical-shelf-looted-horizontal': 0.6, 'chemical-shelf-toppled-horizontal': 0.25, 'chemical-shelf-horizontal': 0.15 }, breached: { 'chemical-shelf-looted-horizontal': 0.4, 'chemical-shelf-toppled-horizontal': 0.2, 'chemical-shelf-horizontal': 0.4 } },
        })),
        { object: 'chemical-shelf-vertical', at: 'side', chance: 0.55, skins: { ransacked: { 'chemical-shelf-looted-vertical': 0.75, 'chemical-shelf-vertical': 0.25 }, breached: { 'chemical-shelf-looted-vertical': 0.5, 'chemical-shelf-vertical': 0.5 } } },
        ...[0.55, 0.35].map((chance) => ({
          object: 'chem-drums', sheet: 'vestibule-props', at: ['side', 'south', 'wall'], chance,
          skins: { ransacked: { 'chem-drums-leaking': 0.6, 'chem-drums': 0.4 }, breached: { 'chem-drums-leaking': 0.5, 'chem-drums': 0.5 } },
        })),
        { object: 'specimen-jar-shelf-horizontal', at: ['wall', 'south'], chance: 0.25, skins: { ransacked: { 'specimen-jar-shelf-smashed-horizontal': 0.7, 'specimen-jar-shelf-horizontal': 0.3 }, breached: { 'specimen-jar-shelf-smashed-horizontal': 0.5, 'specimen-jar-shelf-horizontal': 0.5 } } },
      ],
    },
  },
  // The experiment rooms (`labL3Interiors` kinds). Specimen-tank hall: the narrow `decon` corridor by the door takes
  // `vestibule-props` decon showers, a chem-suit locker and decon drums along its sides (decor only, no gating); the
  // `tanks` hall THE set piece — a row of specimen tanks along the north wall ending in their control console, a second
  // row along the south wall, free-standing tanks and a large tank in the middle (abandoned mostly whole with their
  // zombies, ransacked cracked, breached mostly shattered and empty). Vivisection theater: the `clinic-props` operating
  // table head to the north wall, surgical lamp and anaesthesia machine beside it, `medical-props` trolley at its foot,
  // a second table, gurney, IV stand, jar shelf and cabinets; the scrub `prep` room cabinets, trolley, chemical shelf.
  // Cold storage: `diner-props` freezer shelving, `lower-level-props` body bags and a morgue slab, jar shelves; the
  // walk-in `freezer` side shelving and bagged bodies. Animal pens: the `kennel` cage-bank rows and the rat cage (THE
  // lore piece, one per room), an exam table; the barred `pen` `barn-props` troughs, burst hay, a slumped skeleton.
  // Nursery: decon as the tank hall; growing-tube rows along both walls and lone tubes between, a tank console, lab table.
  'lab-l3-rooms': {
    seedSalt: 0x3E1A4,
    sheet: 'lab-l3-props',
    zones: {
      decon: [
        ...[0.85, 0.5].map((chance) => ({
          object: 'decon-shower', sheet: 'vestibule-props', at: 'side', chance,
          skins: { abandoned: { 'decon-shower': 0.75, 'decon-shower-broken': 0.25 }, ransacked: { 'decon-shower-broken': 0.7, 'decon-shower': 0.3 }, breached: { 'decon-shower-broken': 0.55, 'decon-shower': 0.45 } },
        })),
        { object: 'suit-locker', sheet: 'vestibule-props', at: 'side', chance: 0.5, skins: { abandoned: { 'suit-locker': 0.7, 'suit-locker-open': 0.3 }, ransacked: { 'suit-locker-open': 0.8, 'suit-locker': 0.2 }, breached: { 'suit-locker-open': 0.6, 'suit-locker': 0.4 } } },
        { object: 'chem-drums', sheet: 'vestibule-props', at: 'side', chance: 0.35, skins: { ransacked: { 'chem-drums-leaking': 0.6, 'chem-drums': 0.4 }, breached: { 'chem-drums-leaking': 0.6, 'chem-drums': 0.4 } } },
      ],
      tanks: [
        ...[1, 1, 0.95, 0.9, 0.8, 0.65, 0.5].map((chance, k) => ({
          id: `north${k}`, object: 'specimen-tank', at: k ? { beside: `north${k - 1}` } : 'wall', chance,
          skins: {
            abandoned: { 'specimen-tank': 0.75, 'specimen-tank-cracked': 0.2, 'specimen-tank-shattered': 0.05 },
            ransacked: { 'specimen-tank': 0.35, 'specimen-tank-cracked': 0.4, 'specimen-tank-shattered': 0.25 },
            breached: { 'specimen-tank-shattered': 0.7, 'specimen-tank-cracked': 0.2, 'specimen-tank': 0.1 },
          },
        })),
        {
          object: 'tank-console', at: [6, 5, 4, 3, 2, 1, 0].map((k) => ({ beside: `north${k}` })), chance: 0.85,
          skins: { ransacked: { 'tank-console-smashed': 0.65, 'tank-console': 0.35 }, breached: { 'tank-console-smashed': 0.5, 'tank-console': 0.5 } },
        },
        ...[0.95, 0.9, 0.8, 0.65, 0.5].map((chance, k) => ({
          id: `south${k}`, object: 'specimen-tank', at: k ? { beside: `south${k - 1}` } : 'south', chance,
          skins: {
            abandoned: { 'specimen-tank': 0.75, 'specimen-tank-cracked': 0.2, 'specimen-tank-shattered': 0.05 },
            ransacked: { 'specimen-tank': 0.35, 'specimen-tank-cracked': 0.4, 'specimen-tank-shattered': 0.25 },
            breached: { 'specimen-tank-shattered': 0.7, 'specimen-tank-cracked': 0.2, 'specimen-tank': 0.1 },
          },
        })),
        {
          object: 'specimen-tank-large', at: 'open', scatter: true, chance: 0.6,
          skins: { abandoned: { 'specimen-tank-large': 0.85, 'specimen-tank-large-shattered': 0.15 }, ransacked: { 'specimen-tank-large': 0.6, 'specimen-tank-large-shattered': 0.4 }, breached: 'specimen-tank-large-shattered' },
        },
        ...[0.8, 0.55, 0.3].map((chance) => ({
          object: 'specimen-tank', at: 'open', scatter: true, chance,
          skins: {
            abandoned: { 'specimen-tank': 0.75, 'specimen-tank-cracked': 0.2, 'specimen-tank-shattered': 0.05 },
            ransacked: { 'specimen-tank': 0.35, 'specimen-tank-cracked': 0.4, 'specimen-tank-shattered': 0.25 },
            breached: { 'specimen-tank-shattered': 0.75, 'specimen-tank-cracked': 0.2, 'specimen-tank': 0.05 },
          },
        })),
        { object: 'tank-console', at: ['side', 'south'], chance: 0.45, skins: { ransacked: { 'tank-console-smashed': 0.65, 'tank-console': 0.35 }, breached: { 'tank-console-smashed': 0.5, 'tank-console': 0.5 } } },
        { object: 'gurney-vertical', sheet: 'medical-props', at: ['side', 'open'], chance: { abandoned: 0.2, ransacked: 0.3, breached: 0.4 }, skins: { ransacked: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 }, breached: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 } } },
        { object: 'body-bag-torn-horizontal', sheet: 'lower-level-props', at: ['open', 'south'], scatter: true, chance: { abandoned: 0, ransacked: 0.1, breached: 0.35 } },
      ],
      theater: [
        {
          id: 'table', object: 'operating-table-vertical', sheet: 'clinic-props', at: 'wall', scatter: true, doorColumn: 'off', chance: 1,
          skins: { abandoned: { 'operating-table-vertical': 0.55, 'operating-table-bloodied-vertical': 0.45 }, ransacked: { 'operating-table-bloodied-vertical': 0.7, 'operating-table-vertical': 0.3 }, breached: 'operating-table-bloodied-vertical' },
        },
        { object: 'surgical-lamp', sheet: 'clinic-props', at: { beside: 'table' }, chance: 0.95, skins: { ransacked: { 'surgical-lamp-toppled': 0.6, 'surgical-lamp': 0.4 }, breached: { 'surgical-lamp-toppled': 0.5, 'surgical-lamp': 0.5 } } },
        { object: 'anesthesia-machine', sheet: 'clinic-props', at: [{ beside: 'table' }, 'wall', 'side'], chance: 0.8, skins: { ransacked: { 'anesthesia-machine-wrecked': 0.7, 'anesthesia-machine': 0.3 }, breached: { 'anesthesia-machine-wrecked': 0.5, 'anesthesia-machine': 0.5 } } },
        { object: 'instrument-trolley', sheet: 'medical-props', at: [{ foot: 'table' }, 'open'], chance: 0.9, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 }, breached: { 'instrument-trolley-toppled': 0.5, 'instrument-trolley': 0.5 } } },
        {
          object: 'operating-table-vertical', sheet: 'clinic-props', at: 'open', doorColumn: 'off', chance: 0.45,
          skins: { abandoned: { 'operating-table-vertical': 0.5, 'operating-table-bloodied-vertical': 0.5 }, ransacked: 'operating-table-bloodied-vertical', breached: 'operating-table-bloodied-vertical' },
        },
        { object: 'iv-stand', sheet: 'quonset-props', at: ['open', 'side'], chance: 0.6, skins: { ransacked: { 'iv-stand-toppled': 0.6, 'iv-stand': 0.4 }, breached: { 'iv-stand-toppled': 0.5, 'iv-stand': 0.5 } } },
        { object: 'specimen-jar-shelf-horizontal', at: ['wall', 'south'], chance: 0.65, skins: { ransacked: { 'specimen-jar-shelf-smashed-horizontal': 0.7, 'specimen-jar-shelf-horizontal': 0.3 }, breached: { 'specimen-jar-shelf-smashed-horizontal': 0.5, 'specimen-jar-shelf-horizontal': 0.5 } } },
        { object: 'med-cabinet', sheet: 'medical-props', at: ['side', 'wall'], chance: 0.6, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, breached: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
        { object: 'lab-table-horizontal', at: ['south', 'wall'], chance: 0.45, skins: { ransacked: { 'lab-table-ransacked-horizontal': 0.75, 'lab-table-horizontal': 0.25 }, breached: { 'lab-table-ransacked-horizontal': 0.6, 'lab-table-horizontal': 0.4 } } },
        { object: 'gurney-vertical', sheet: 'medical-props', at: ['side', 'open'], chance: 0.4, skins: { ransacked: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 }, breached: { 'gurney-overturned-vertical': 0.5, 'gurney-vertical': 0.5 } } },
        ...[0.6, { abandoned: 0.2, ransacked: 0.3, breached: 0.6 }].map((chance) => ({
          object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'south'], chance,
          skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, breached: { 'biohazard-bin-tipped': 0.5, 'biohazard-bin': 0.5 } },
        })),
      ],
      prep: [
        { object: 'med-cabinet', sheet: 'medical-props', at: ['side', 'wall'], chance: 0.8, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, breached: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
        { object: 'chemical-shelf-vertical', at: 'side', chance: 0.6, skins: { ransacked: { 'chemical-shelf-looted-vertical': 0.75, 'chemical-shelf-vertical': 0.25 }, breached: { 'chemical-shelf-looted-vertical': 0.5, 'chemical-shelf-vertical': 0.5 } } },
        { object: 'instrument-trolley', sheet: 'medical-props', at: ['side', 'south'], chance: 0.6, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 }, breached: { 'instrument-trolley-toppled': 0.5, 'instrument-trolley': 0.5 } } },
        { object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'south'], chance: 0.55, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, breached: { 'biohazard-bin-tipped': 0.5, 'biohazard-bin': 0.5 } } },
      ],
      cold: [
        ...[0.9, 0.6].map((chance, k) => ({
          id: `freezer${k}`, object: 'freezer-shelf', sheet: 'diner-props', at: k ? [{ beside: 'freezer0' }, 'wall'] : 'wall', chance,
          skins: { ransacked: { 'freezer-shelf-looted': 0.75, 'freezer-shelf': 0.25 }, breached: { 'freezer-shelf-looted': 0.5, 'freezer-shelf': 0.5 } },
        })),
        { object: 'freezer-shelf-vertical', sheet: 'diner-props', at: 'side', chance: 0.6, skins: { ransacked: { 'freezer-shelf-looted-vertical': 0.75, 'freezer-shelf-vertical': 0.25 }, breached: { 'freezer-shelf-looted-vertical': 0.5, 'freezer-shelf-vertical': 0.5 } } },
        { object: 'specimen-jar-shelf-horizontal', at: ['wall', 'south'], chance: 0.6, skins: { ransacked: { 'specimen-jar-shelf-smashed-horizontal': 0.7, 'specimen-jar-shelf-horizontal': 0.3 }, breached: { 'specimen-jar-shelf-smashed-horizontal': 0.5, 'specimen-jar-shelf-horizontal': 0.5 } } },
        {
          object: 'morgue-slab-occupied', sheet: 'lower-level-props', at: 'open', doorColumn: 'off', chance: 0.45,
          skins: { ransacked: { 'morgue-slab-bloodied': 0.5, 'morgue-slab-occupied': 0.3, 'morgue-slab': 0.2 }, breached: { 'morgue-slab-bloodied': 0.6, 'morgue-slab': 0.4 } },
        },
        ...[0.7, 0.4].map((chance) => ({
          object: 'body-bag-horizontal', sheet: 'lower-level-props', at: ['south', 'open'], doorColumn: 'off', chance,
          skins: { ransacked: { 'body-bag-torn-horizontal': 0.5, 'body-bag-horizontal': 0.5 }, breached: { 'body-bag-torn-horizontal': 0.7, 'body-bag-horizontal': 0.3 } },
        })),
        { object: 'chemical-shelf-horizontal', at: ['south', 'wall'], chance: 0.35, skins: { ransacked: { 'chemical-shelf-looted-horizontal': 0.75, 'chemical-shelf-horizontal': 0.25 }, breached: { 'chemical-shelf-toppled-horizontal': 0.4, 'chemical-shelf-horizontal': 0.6 } } },
        { object: 'gurney-vertical', sheet: 'medical-props', at: ['side', 'open'], chance: 0.3, skins: { ransacked: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 }, breached: { 'gurney-overturned-vertical': 0.5, 'gurney-vertical': 0.5 } } },
      ],
      freezer: [
        ...[0.9, 0.55].map((chance) => ({
          object: 'freezer-shelf-vertical', sheet: 'diner-props', at: 'side', chance,
          skins: { ransacked: { 'freezer-shelf-looted-vertical': 0.75, 'freezer-shelf-vertical': 0.25 }, breached: { 'freezer-shelf-looted-vertical': 0.5, 'freezer-shelf-vertical': 0.5 } },
        })),
        ...[0.8, 0.5].map((chance) => ({
          object: 'body-bag-horizontal', sheet: 'lower-level-props', at: ['south', 'side', 'wall'], chance,
          skins: { ransacked: { 'body-bag-torn-horizontal': 0.5, 'body-bag-horizontal': 0.5 }, breached: { 'body-bag-torn-horizontal': 0.7, 'body-bag-horizontal': 0.3 } },
        })),
      ],
      kennel: [
        ...[1, 0.9, 0.75, 0.5].map((chance, k) => ({
          id: `bank${k}`, object: 'cage-bank-horizontal', at: k ? { beside: `bank${k - 1}` } : 'wall', doorColumn: 'off', chance,
          skins: { abandoned: { 'cage-bank-horizontal': 0.8, 'cage-bank-open-horizontal': 0.2 }, ransacked: { 'cage-bank-open-horizontal': 0.6, 'cage-bank-horizontal': 0.4 }, breached: { 'cage-bank-open-horizontal': 0.8, 'cage-bank-horizontal': 0.2 } },
        })),
        {
          object: 'rat-cage', at: [...[3, 2, 1, 0].map((k) => ({ beside: `bank${k}` })), 'side', 'wall', 'south'], chance: 0.97,
          skins: { ransacked: { 'rat-cage': 0.8, 'rat-cage-open': 0.2 }, breached: { 'rat-cage-open': 0.55, 'rat-cage': 0.45 } },
        },
        ...[0.8, 0.5].map((chance, k) => ({
          id: `southBank${k}`, object: 'cage-bank-horizontal', at: k ? { beside: 'southBank0' } : 'south', doorColumn: 'off', chance,
          skins: { abandoned: { 'cage-bank-horizontal': 0.8, 'cage-bank-open-horizontal': 0.2 }, ransacked: { 'cage-bank-open-horizontal': 0.6, 'cage-bank-horizontal': 0.4 }, breached: { 'cage-bank-open-horizontal': 0.8, 'cage-bank-horizontal': 0.2 } },
        })),
        { object: 'lab-table-horizontal', at: 'open', doorColumn: 'off', chance: 0.55, skins: { ransacked: { 'lab-table-ransacked-horizontal': 0.75, 'lab-table-horizontal': 0.25 }, breached: { 'lab-table-ransacked-horizontal': 0.6, 'lab-table-horizontal': 0.4 } } },
        { object: 'exam-table-vertical', sheet: 'medical-props', at: ['open', 'side'], doorColumn: 'off', chance: 0.35, skins: { ransacked: { 'exam-table-ransacked-vertical': 0.7, 'exam-table-vertical': 0.3 }, breached: 'exam-table-ransacked-vertical' } },
        { object: 'chemical-shelf-vertical', at: 'side', chance: 0.4, skins: { ransacked: { 'chemical-shelf-looted-vertical': 0.75, 'chemical-shelf-vertical': 0.25 }, breached: { 'chemical-shelf-looted-vertical': 0.5, 'chemical-shelf-vertical': 0.5 } } },
        { object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'south'], chance: 0.45, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, breached: { 'biohazard-bin-tipped': 0.5, 'biohazard-bin': 0.5 } } },
      ],
      pen: [
        { object: 'feed-trough-vertical', sheet: 'barn-props', at: 'side', chance: 0.75, skins: { ransacked: 'feed-trough-empty-vertical', breached: 'feed-trough-empty-vertical' } },
        { object: 'water-trough-vertical', sheet: 'barn-props', at: 'side', chance: 0.6, skins: { ransacked: { 'water-trough-rusted-vertical': 0.6, 'water-trough-vertical': 0.4 }, breached: 'water-trough-rusted-vertical' } },
        { object: 'hay-bale-burst', sheet: 'barn-props', at: ['south', 'side', 'open'], chance: 0.55 },
        { object: 'cage-bank-open-horizontal', at: ['wall', 'south'], chance: 0.35 },
        { object: 'skeleton-slumped', sheet: 'bunker-props', at: ['side', 'south', 'open'], chance: { abandoned: 0.25, ransacked: 0.35, breached: 0.6 } },
      ],
      nursery: [
        ...[1, 0.9, 0.75, 0.55, 0.35].map((chance, k) => ({
          id: `row${k}`, object: 'growing-tube-row-horizontal', at: k ? { beside: `row${k - 1}` } : 'wall', chance,
          skins: { abandoned: { 'growing-tube-row-horizontal': 0.85, 'growing-tube-row-burst-horizontal': 0.15 }, ransacked: { 'growing-tube-row-horizontal': 0.55, 'growing-tube-row-burst-horizontal': 0.45 }, breached: { 'growing-tube-row-burst-horizontal': 0.8, 'growing-tube-row-horizontal': 0.2 } },
        })),
        {
          object: 'tank-console', at: [...[4, 3, 2, 1, 0].map((k) => ({ beside: `row${k}` })), 'side'], chance: 0.75,
          skins: { ransacked: { 'tank-console-smashed': 0.65, 'tank-console': 0.35 }, breached: { 'tank-console-smashed': 0.5, 'tank-console': 0.5 } },
        },
        ...[0.85, 0.7, 0.45].map((chance, k) => ({
          id: `southRow${k}`, object: 'growing-tube-row-horizontal', at: k ? { beside: `southRow${k - 1}` } : 'south', chance,
          skins: { abandoned: { 'growing-tube-row-horizontal': 0.85, 'growing-tube-row-burst-horizontal': 0.15 }, ransacked: { 'growing-tube-row-horizontal': 0.55, 'growing-tube-row-burst-horizontal': 0.45 }, breached: { 'growing-tube-row-burst-horizontal': 0.8, 'growing-tube-row-horizontal': 0.2 } },
        })),
        ...[0.85, 0.7, 0.55, 0.4].map((chance) => ({
          object: 'growing-tube', at: 'open', scatter: true, chance,
          skins: { abandoned: { 'growing-tube': 0.85, 'growing-tube-burst': 0.15 }, ransacked: { 'growing-tube': 0.55, 'growing-tube-burst': 0.45 }, breached: { 'growing-tube-burst': 0.8, 'growing-tube': 0.2 } },
        })),
        {
          object: 'specimen-tank', at: 'side', chance: 0.35,
          skins: { abandoned: { 'specimen-tank': 0.8, 'specimen-tank-cracked': 0.2 }, ransacked: { 'specimen-tank-cracked': 0.6, 'specimen-tank': 0.4 }, breached: { 'specimen-tank-shattered': 0.7, 'specimen-tank-cracked': 0.3 } },
        },
        { object: 'lab-table-horizontal', at: 'open', scatter: true, chance: 0.45, skins: { ransacked: { 'lab-table-ransacked-horizontal': 0.75, 'lab-table-horizontal': 0.25 }, breached: { 'lab-table-ransacked-horizontal': 0.6, 'lab-table-horizontal': 0.4 } } },
        { object: 'chemical-shelf-vertical', at: 'side', chance: 0.35, skins: { ransacked: { 'chemical-shelf-looted-vertical': 0.75, 'chemical-shelf-vertical': 0.25 }, breached: { 'chemical-shelf-looted-vertical': 0.5, 'chemical-shelf-vertical': 0.5 } } },
      ],
    },
  },
  // Level 2 — Research offices (`networks['lab-l2']` and its rooms), from the `lab-office-props` sheet. Corridors
  // stay clear (2 wide); the junction lobbies get the water cooler, coffee cart, copier, a filing bank, a dead
  // ficus; the dead-end nooks a filing bank / archive shelf / cooler (they are loot nooks: few pieces).
  'lab-l2': {
    seedSalt: 0x12EE0,
    sheet: 'lab-office-props',
    clearDoorways: true,
    zones: {
      junction: [
        { object: 'water-cooler', sheet: 'retail-props', at: ['side', 'wall'], scatter: true, chance: 0.55, skins: { ransacked: { 'water-cooler-tipped': 0.7, 'water-cooler': 0.3 } } },
        { object: 'coffee-cart', at: ['wall', 'side'], scatter: true, chance: 0.5, skins: { ransacked: { 'coffee-cart-smashed': 0.75, 'coffee-cart': 0.25 } } },
        { object: 'copier', sheet: 'retail-props', at: 'wall', scatter: true, chance: 0.35, skins: { ransacked: { 'copier-smashed': 0.75, copier: 0.25 } } },
        {
          object: 'filing-cabinet-bank-horizontal', sheet: 'command-props', at: 'wall', scatter: true, chance: 0.45,
          skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
        },
        ...[0.55, 0.3].map((chance) => ({ object: 'office-plant-dead', at: ['side', 'wall'], scatter: true, chance, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } })),
        { object: 'printer-stand', at: ['side', 'wall'], scatter: true, chance: 0.2, skins: { ransacked: 'printer-stand-smashed' } },
      ],
      alcove: [
        {
          object: 'filing-cabinet-bank-horizontal', sheet: 'command-props', at: 'wall', scatter: true, chance: 0.35,
          skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
        },
        { object: 'archive-shelf-vertical', at: 'side', scatter: true, chance: 0.25, skins: { ransacked: { 'archive-shelf-ransacked-vertical': 0.75, 'archive-shelf-vertical': 0.25 } } },
        { object: 'water-cooler', sheet: 'retail-props', at: ['wall', 'side'], scatter: true, chance: 0.2, skins: { ransacked: 'water-cooler-tipped' } },
      ],
    },
  },
  // The records room (`labRecordsInteriors`): the research-paper jackpot — security filing banks (command-props)
  // and archive shelves along the north wall, side-wall shelves, a reading desk on the south wall with its chair,
  // a printer; the file vault a safe and one shelf (its walls stay the loot). Ransacked rifled / spilt.
  'lab-records': {
    seedSalt: 0x12EE1,
    sheet: 'lab-office-props',
    clearDoorways: true,
    zones: {
      records: [
        ...[1, 1].map((chance) => ({
          object: 'filing-cabinet-bank-horizontal', sheet: 'command-props', at: 'wall', chance,
          skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
        })),
        { object: 'archive-shelf-horizontal', at: 'wall', chance: 0.65, skins: { ransacked: { 'archive-shelf-ransacked-horizontal': 0.75, 'archive-shelf-horizontal': 0.25 } } },
        {
          object: 'filing-cabinet-bank-horizontal', sheet: 'command-props', at: 'wall', chance: 0.6,
          skins: { ransacked: { 'filing-cabinet-bank-ransacked-horizontal': 0.75, 'filing-cabinet-bank-horizontal': 0.25 } },
        },
        ...[0.65, 0.35].map((chance) => ({
          object: 'archive-shelf-vertical', at: 'side', chance, skins: { ransacked: { 'archive-shelf-ransacked-vertical': 0.75, 'archive-shelf-vertical': 0.25 } },
        })),
        {
          id: 'desk', object: 'research-desk-horizontal', at: ['south', 'wall'], doorColumn: 'off', chance: 0.6,
          skins: { ransacked: { 'research-desk-ransacked-horizontal': 0.75, 'research-desk-horizontal': 0.25 } },
        },
        { object: 'office-chair', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.8, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair': 0.4 } } },
        { object: 'printer-stand', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'printer-stand-smashed': 0.7, 'printer-stand': 0.3 } } },
      ],
      vault: [
        {
          object: 'office-safe', sheet: 'command-props', at: ['wall', 'side'], chance: 0.7,
          skins: { abandoned: { 'office-safe': 0.9, 'office-safe-cracked': 0.1 }, ransacked: { 'office-safe-cracked': 0.75, 'office-safe': 0.25 } },
        },
        { object: 'archive-shelf-vertical', at: 'side', chance: 0.4, skins: { ransacked: { 'archive-shelf-ransacked-vertical': 0.75, 'archive-shelf-vertical': 0.25 } } },
      ],
    },
  },
  // The computer room (`labServersInteriors`): rows of server cabinets out on the raised floor (`aisle`), single
  // cabinets and tape drives on the north wall, a printer and a CRT stand; the control booth's operator console
  // on its north wall with a chair, a tape drive, a filing cabinet. Abandoned half dark, ransacked gutted /
  // smashed, lockdown still running on emergency power.
  'lab-servers': {
    seedSalt: 0x12EE2,
    sheet: 'lab-office-props',
    clearDoorways: true,
    zones: {
      servers: [
        ...[1, 0.9, 0.55].map((chance) => ({
          object: 'server-rack-row-horizontal', at: 'aisle', doorColumn: 'off', chance,
          skins: {
            abandoned: { 'server-rack-row-dead-horizontal': 0.55, 'server-rack-row-horizontal': 0.45 },
            ransacked: { 'server-rack-row-gutted-horizontal': 0.6, 'server-rack-row-dead-horizontal': 0.4 },
            lockdown: { 'server-rack-row-horizontal': 0.85, 'server-rack-row-dead-horizontal': 0.15 },
          },
        })),
        ...[0.8, 0.5].map((chance) => ({
          object: 'server-rack', at: 'wall', chance,
          skins: { abandoned: { 'server-rack-dead': 0.55, 'server-rack': 0.45 }, ransacked: { 'server-rack-gutted': 0.65, 'server-rack-dead': 0.35 } },
        })),
        ...[0.75, 0.4].map((chance) => ({ object: 'tape-drive', at: 'wall', chance, skins: { ransacked: { 'tape-drive-smashed': 0.7, 'tape-drive': 0.3 } } })),
        { object: 'printer-stand', at: ['side', 'wall'], chance: 0.35, skins: { ransacked: { 'printer-stand-smashed': 0.7, 'printer-stand': 0.3 } } },
        { object: 'crt-terminal-stand', sheet: 'comms-props', at: 'side', chance: 0.35, skins: { ransacked: { 'crt-terminal-stand-smashed': 0.7, 'crt-terminal-stand': 0.3 } } },
      ],
      control: [
        {
          id: 'console', object: 'control-console-horizontal', at: 'wall', chance: 0.95,
          skins: {
            abandoned: { 'control-console-horizontal': 0.85, 'control-console-smashed-horizontal': 0.15 },
            ransacked: { 'control-console-smashed-horizontal': 0.8, 'control-console-horizontal': 0.2 },
            lockdown: 'control-console-lit-horizontal',
          },
        },
        { object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'console' }, chance: 0.85, skins: { ransacked: { 'office-chair-toppled': 0.65, 'office-chair-facing-north': 0.35 } } },
        { object: 'tape-drive', at: ['side', 'wall'], chance: 0.4, skins: { ransacked: { 'tape-drive-smashed': 0.7, 'tape-drive': 0.3 } } },
        { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: 'side', chance: 0.4, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } } },
      ],
    },
  },
  // The meeting room (`labMeetingInteriors`): the long conference table and its six chairs in the middle of the
  // room (overturned as a barricade when ransacked), a rolling whiteboard of formulas, the slide projector cart,
  // a coffee cart, a water cooler, a dead ficus. The north wall stays clear for the zombie-design posters.
  'lab-meeting': {
    seedSalt: 0x12EE3,
    sheet: 'lab-office-props',
    clearDoorways: true,
    zones: {
      meeting: [
        {
          object: 'conference-table-horizontal', at: 'open', doorColumn: 'off', chance: 0.95,
          skins: { ransacked: { 'conference-table-overturned-horizontal': 0.7, 'conference-table-horizontal': 0.3 } },
        },
        { object: 'whiteboard-stand', at: ['side', 'south'], chance: 0.75, skins: { ransacked: { 'whiteboard-stand-toppled-horizontal': 0.6, 'whiteboard-stand': 0.4 } } },
        { object: 'projector-cart', sheet: 'command-props', at: ['open', 'side'], chance: 0.45, skins: { ransacked: { 'projector-cart-smashed': 0.7, 'projector-cart': 0.3 } } },
        { object: 'coffee-cart', at: ['side', 'south'], chance: 0.55, skins: { ransacked: { 'coffee-cart-smashed': 0.75, 'coffee-cart': 0.25 } } },
        { object: 'water-cooler', sheet: 'retail-props', at: 'side', chance: 0.4, skins: { ransacked: { 'water-cooler-tipped': 0.7, 'water-cooler': 0.3 } } },
        { object: 'office-plant-dead', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } },
      ],
    },
  },
  // The offices (`labOfficeInteriors`): research desks on the walls with their chairs, a back-to-back desk pod out
  // on the floor, cubicles, a copier, a printer, filing cabinets and a whiteboard in the pool; a desk, shelving,
  // filing and a safe in the private office; the coffee nook's cart, cooler, fridge and vending machine.
  'lab-office': {
    seedSalt: 0x12EE4,
    sheet: 'lab-office-props',
    clearDoorways: true,
    zones: {
      pool: [
        ...[['desk1', 1], ['desk2', 0.75]].flatMap(([id, chance]) => [
          { id, object: 'research-desk-horizontal', at: 'wall', chance, skins: { ransacked: { 'research-desk-ransacked-horizontal': 0.75, 'research-desk-horizontal': 0.25 } } },
          { object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: id }, chance: 0.85, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } } },
        ]),
        { object: 'desk-pod-horizontal', at: 'open', doorColumn: 'off', chance: 0.6, skins: { ransacked: { 'desk-pod-ransacked-horizontal': 0.75, 'desk-pod-horizontal': 0.25 } } },
        { object: 'cubicle', sheet: 'retail-props', at: ['wall', 'south'], chance: 0.45, skins: { ransacked: { 'cubicle-ransacked': 0.75, cubicle: 0.25 } } },
        { object: 'copier', sheet: 'retail-props', at: ['wall', 'south'], chance: 0.35, skins: { ransacked: { 'copier-smashed': 0.75, copier: 0.25 } } },
        { object: 'printer-stand', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'printer-stand-smashed': 0.7, 'printer-stand': 0.3 } } },
        ...[0.6, 0.3].map((chance) => ({
          object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } },
        })),
        { object: 'whiteboard-stand', at: ['side', 'south'], chance: 0.25, skins: { ransacked: { 'whiteboard-stand-toppled-horizontal': 0.6, 'whiteboard-stand': 0.4 } } },
        { object: 'office-plant-dead', at: ['side', 'south'], chance: 0.4, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } },
      ],
      office: [
        { id: 'desk', object: 'research-desk-horizontal', at: 'wall', chance: 0.95, skins: { ransacked: { 'research-desk-ransacked-horizontal': 0.75, 'research-desk-horizontal': 0.25 } } },
        { object: 'office-chair-facing-north', sheet: 'police-props', at: { foot: 'desk' }, chance: 0.9, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair-facing-north': 0.4 } } },
        { object: 'archive-shelf-vertical', at: 'side', chance: 0.45, skins: { ransacked: { 'archive-shelf-ransacked-vertical': 0.75, 'archive-shelf-vertical': 0.25 } } },
        { object: 'bookshelf', sheet: 'house-furniture', at: 'side', chance: 0.3, skins: { ransacked: { 'bookshelf-sparse': 0.6, 'bookshelf-toppled-horizontal': 0.2, bookshelf: 0.2 } } },
        { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.55, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.75, 'filing-cabinet-metal': 0.25 } } },
        {
          object: 'office-safe', sheet: 'command-props', at: ['side', 'south'], chance: 0.25,
          skins: { abandoned: { 'office-safe': 0.9, 'office-safe-cracked': 0.1 }, ransacked: { 'office-safe-cracked': 0.75, 'office-safe': 0.25 } },
        },
        { object: 'office-plant-dead', at: ['side', 'south'], chance: 0.35, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } },
      ],
      break: [
        { object: 'coffee-cart', at: ['wall', 'side'], chance: 0.9, skins: { ransacked: { 'coffee-cart-smashed': 0.75, 'coffee-cart': 0.25 } } },
        { object: 'water-cooler', sheet: 'retail-props', at: ['side', 'wall'], chance: 0.7, skins: { ransacked: { 'water-cooler-tipped': 0.7, 'water-cooler': 0.3 } } },
        { object: 'fridge', sheet: 'house-furniture', at: ['wall', 'side'], chance: 0.55, skins: { ransacked: { 'fridge-open-broken': 0.5, 'fridge-overturned': 0.3, fridge: 0.2 } } },
        { object: 'vending-machine', sheet: 'motel-furniture', at: ['wall', 'side'], chance: 0.45, skins: { ransacked: { 'vending-machine-smashed': 0.75, 'vending-machine': 0.25 } } },
        { object: 'office-plant-dead', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'office-plant-tipped': 0.6, 'office-plant-dead': 0.4 } } },
      ],
    },
  },
};
