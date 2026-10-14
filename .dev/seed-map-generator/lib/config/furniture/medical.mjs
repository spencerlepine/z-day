// `CONFIG.furnitureSets` — infirmary, clinic, morgue.

export const MEDICAL_FURNITURE = {
  // The infirmary (`CONFIG.infirmaryInteriors`): the shared `medical-props` set. Ward — a hospital-bed row on
  // the north wall (IV stands, a privacy screen and a triage cot chained `beside`), a head-south row on the
  // south wall, a glass med cabinet, a stray gurney, biohazard bins; exam — exam table + instrument trolley,
  // med cabinet, scale, bin, `station-furniture` filing cabinet / desk; isolation — a bed or gurney behind
  // biohazard bins. Ransacked / quarantine swap in the stripped / bloodied / toppled twins. The med cabinet
  // is a prop, not a container; loot stays the wall containers.
  infirmary: {
    seedSalt: 0x1F13,
    sheet: 'medical-props',
    zones: {
      ward: [
        ...['bed1', 'bed2', 'bed3', 'bed4'].flatMap((id, n) => [
          {
            id, object: 'hospital-bed-vertical', at: n ? [{ beside: `sep${n}` }, { beside: `bed${n}` }, 'wall'] : 'wall', chance: [1, 0.95, 0.85, 0.6][n],
            skins: {
              ransacked: { 'hospital-bed-stripped-vertical': 0.45, 'hospital-bed-bloodied-vertical': 0.3, 'hospital-bed-vertical': 0.25 },
              quarantine: { 'hospital-bed-bloodied-vertical': 0.5, 'hospital-bed-stripped-vertical': 0.3, 'hospital-bed-vertical': 0.2 },
            },
          },
          n % 2 === 0
            ? { id: `sep${n + 1}`, object: 'iv-stand', sheet: 'quonset-props', at: { beside: id }, chance: 0.6, skins: { ransacked: { 'iv-stand-toppled': 0.7, 'iv-stand': 0.3 }, quarantine: { 'iv-stand-toppled': 0.4, 'iv-stand': 0.6 } } }
            : { id: `sep${n + 1}`, object: 'privacy-screen-vertical', at: { beside: id }, chance: 0.55, skins: { ransacked: { 'privacy-screen-toppled-vertical': 0.65, 'privacy-screen-vertical': 0.35 } } },
        ]),
        {
          object: 'triage-cot-vertical', sheet: 'quonset-props', at: [{ beside: 'sep4' }, { beside: 'bed4' }, 'wall'], chance: 0.5,
          skins: { ransacked: { 'triage-cot-collapsed-vertical': 0.5, 'triage-cot-bloodied-vertical': 0.35, 'triage-cot-vertical': 0.15 }, quarantine: { 'triage-cot-bloodied-vertical': 0.6, 'triage-cot-vertical': 0.4 } },
        },
        // the second row, heads to the south wall, clear of the door
        ...['sbed1', 'sbed2', 'sbed3'].flatMap((id, n) => [
          {
            id, object: 'hospital-bed-head-south-vertical', at: n ? [{ beside: `ssep${n}` }, { beside: `sbed${n}` }, 'south'] : 'south', doorColumn: 'off', chance: [0.9, 0.8, 0.55][n],
            skins: {
              ransacked: { 'hospital-bed-stripped-head-south-vertical': 0.45, 'hospital-bed-bloodied-head-south-vertical': 0.3, 'hospital-bed-head-south-vertical': 0.25 },
              quarantine: { 'hospital-bed-bloodied-head-south-vertical': 0.5, 'hospital-bed-stripped-head-south-vertical': 0.3, 'hospital-bed-head-south-vertical': 0.2 },
            },
          },
          { id: `ssep${n + 1}`, object: 'iv-stand', sheet: 'quonset-props', at: { beside: id }, doorColumn: 'off', chance: 0.4, skins: { ransacked: { 'iv-stand-toppled': 0.7, 'iv-stand': 0.3 } } },
        ]),
        { object: 'med-cabinet', at: ['side', 'wall', 'south'], doorColumn: 'off', chance: 0.75, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
        { object: 'gurney-vertical', at: 'open', doorColumn: 'off', chance: { abandoned: 0.3, ransacked: 0.45, quarantine: 0.4 }, skins: { ransacked: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 } } },
        { object: 'biohazard-bin', at: ['side', 'south', 'wall'], doorColumn: 'off', chance: { abandoned: 0.35, ransacked: 0.45, quarantine: 0.9 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.35, 'biohazard-bin': 0.65 } } },
        { object: 'biohazard-bin', at: ['side', 'south', 'wall'], doorColumn: 'off', chance: { quarantine: 0.6, default: 0 }, skins: { quarantine: { 'biohazard-bin-tipped': 0.4, 'biohazard-bin': 0.6 } } },
        { object: 'privacy-screen-vertical', at: 'open', doorColumn: 'off', chance: { abandoned: 0.25, ransacked: 0.35, quarantine: 0.25 }, skins: { ransacked: 'privacy-screen-toppled-vertical' } },
      ],
      exam: [
        {
          id: 'table', object: 'exam-table-vertical', at: ['wall', 'side'],
          skins: { ransacked: { 'exam-table-ransacked-vertical': 0.7, 'exam-table-vertical': 0.3 }, quarantine: { 'exam-table-ransacked-vertical': 0.6, 'exam-table-vertical': 0.4 } },
        },
        { object: 'instrument-trolley', at: [{ beside: 'table' }, 'wall', 'side'], chance: 0.8, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 }, quarantine: { 'instrument-trolley-toppled': 0.35, 'instrument-trolley': 0.65 } } },
        { object: 'med-cabinet', at: ['wall', 'side', 'south'], chance: 0.9, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
        { object: 'balance-scale', at: ['side', 'wall', 'south'], chance: 0.7, skins: { ransacked: { 'balance-scale-toppled': 0.65, 'balance-scale': 0.35 } } },
        { object: 'biohazard-bin', at: ['side', 'south', 'wall'], chance: { abandoned: 0.6, ransacked: 0.6, quarantine: 0.95 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.3, 'biohazard-bin': 0.7 } } },
        { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'wall', 'south'], chance: 0.5, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } } },
        { id: 'desk', object: 'co-desk-horizontal', sheet: 'station-furniture', at: ['south', 'wall'], chance: 0.3, skins: { ransacked: { 'co-desk-ransacked-horizontal': 0.75, 'co-desk-horizontal': 0.25 } } },
        { object: 'folding-chair-steel', sheet: 'station-furniture', at: { foot: 'desk' }, chance: 0.8, skins: { ransacked: { 'folding-chair-steel-toppled': 0.6, 'folding-chair-steel': 0.4 } } },
      ],
      isolation: [
        {
          id: 'bed', object: { 'hospital-bed-vertical': 0.6, 'gurney-vertical': 0.4 }, at: ['wall', 'side'],
          skins: {
            ransacked: { 'hospital-bed-stripped-vertical': 0.4, 'hospital-bed-bloodied-vertical': 0.3, 'gurney-overturned-vertical': 0.3 },
            quarantine: { 'hospital-bed-bloodied-vertical': 0.7, 'hospital-bed-stripped-vertical': 0.15, 'gurney-vertical': 0.15 },
          },
        },
        { object: 'iv-stand', sheet: 'quonset-props', at: [{ beside: 'bed' }, 'wall'], chance: 0.5, skins: { ransacked: { 'iv-stand-toppled': 0.7, 'iv-stand': 0.3 }, quarantine: { 'iv-stand-toppled': 0.5, 'iv-stand': 0.5 } } },
        { object: 'biohazard-bin', at: ['side', 'south', 'wall'], chance: { abandoned: 0.6, ransacked: 0.6, quarantine: 1 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.4, 'biohazard-bin': 0.6 } } },
        { object: 'biohazard-bin', at: ['side', 'south', 'wall'], chance: { quarantine: 0.85, default: 0.2 }, skins: { ransacked: 'biohazard-bin-tipped', quarantine: { 'biohazard-bin-tipped': 0.5, 'biohazard-bin': 0.5 } } },
        { object: 'medical-crate', sheet: 'quonset-props', at: ['side', 'south'], chance: 0.35, skins: { ransacked: 'medical-crate-pried', quarantine: { 'medical-crate-pried': 0.5, 'medical-crate': 0.5 } } },
        // the lab-experiment breadcrumb: a bench of glassware where they ran the samples
        { object: 'lab-bench-horizontal', at: ['wall', 'south'], chance: { abandoned: 0.3, ransacked: 0.3, quarantine: 0.55 }, skins: { ransacked: { 'lab-bench-smashed-horizontal': 0.75, 'lab-bench-horizontal': 0.25 }, quarantine: { 'lab-bench-smashed-horizontal': 0.5, 'lab-bench-horizontal': 0.5 } } },
      ],
    },
  },
  // The Medical clinic (`CONFIG.clinicInteriors`): the `clinic-props` set over the shared `medical-props`.
  // Waiting room — the reception desk on the north wall beside the door, linked chair rows on the north and
  // south walls and a back-to-back bank in the middle, a vending machine; corridor — kept clear but for a
  // stray gurney or wheelchair against a wall; exam rooms — exam table + trolley, med cabinet, X-ray viewer,
  // scale, bins; surgery — operating table head to the north wall between the surgical lamp and the
  // anaesthesia machine; pharmacy — pill shelf and the narcotics cabinet, kept light so the wall
  // containers (the loot) still land. Cabinets are props, not containers.
  clinic: {
    seedSalt: 0xC71E,
    sheet: 'clinic-props',
    zones: {
      waiting: [
        {
          id: 'desk', object: 'reception-desk-horizontal', at: 'wall', doorColumn: 'off',
          skins: { ransacked: { 'reception-desk-ransacked-horizontal': 0.75, 'reception-desk-horizontal': 0.25 }, quarantine: { 'reception-desk-ransacked-horizontal': 0.5, 'reception-desk-horizontal': 0.5 } },
        },
        { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: [{ beside: 'desk' }, 'side'], doorColumn: 'off', chance: 0.6, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } } },
        { object: 'waiting-chairs-horizontal', at: 'wall', doorColumn: 'off', chance: 0.9, skins: { ransacked: { 'waiting-chairs-toppled-horizontal': 0.5, 'waiting-chairs-horizontal': 0.5 } } },
        ...[0.9, 0.55].map((chance) => ({
          object: 'waiting-chairs-north-horizontal', at: 'south', doorColumn: 'off', chance,
          skins: { ransacked: { 'waiting-chairs-toppled-horizontal': 0.45, 'waiting-chairs-north-horizontal': 0.55 } },
        })),
        { object: 'waiting-chairs-double-horizontal', at: 'aisle', southFirst: true, doorColumn: 'off', chance: 0.6, skins: { ransacked: { 'waiting-chairs-double-scattered-horizontal': 0.6, 'waiting-chairs-double-horizontal': 0.4 } } },
        { object: 'vending-machine', sheet: 'motel-furniture', at: ['side', 'wall'], doorColumn: 'off', chance: 0.45, skins: { ransacked: { 'vending-machine-smashed': 0.75, 'vending-machine': 0.25 } } },
        { object: 'wheelchair', at: ['side', 'open'], doorColumn: 'off', chance: 0.3, skins: { ransacked: { 'wheelchair-tipped': 0.6, wheelchair: 0.4 } } },
        { object: 'gurney-vertical', sheet: 'medical-props', at: ['side', 'open'], doorColumn: 'off', chance: { quarantine: 0.6, ransacked: 0.15, default: 0 }, skins: { ransacked: 'gurney-overturned-vertical' } },
        { object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'south'], doorColumn: 'off', chance: { quarantine: 0.8, default: 0 }, skins: { quarantine: { 'biohazard-bin-tipped': 0.35, 'biohazard-bin': 0.65 } } },
      ],
      // A 2-wide hallway: at most a stray piece against one wall, its lane the other column.
      corridor: [
        { object: 'gurney-vertical', sheet: 'medical-props', at: 'side', chance: { abandoned: 0.25, ransacked: 0.35, quarantine: 0.5 }, skins: { ransacked: { 'gurney-overturned-vertical': 0.5, 'gurney-vertical': 0.5 } } },
        { object: 'wheelchair', at: 'side', chance: 0.25, skins: { ransacked: { 'wheelchair-tipped': 0.6, wheelchair: 0.4 } } },
      ],
      ...Object.fromEntries(['exam', 'exam2'].map((zone, n) => [zone, [
        {
          id: `etable${n}`, object: 'exam-table-vertical', sheet: 'medical-props', at: ['wall', 'side'],
          skins: { ransacked: { 'exam-table-ransacked-vertical': 0.7, 'exam-table-vertical': 0.3 }, quarantine: { 'exam-table-ransacked-vertical': 0.6, 'exam-table-vertical': 0.4 } },
        },
        { object: 'instrument-trolley', sheet: 'medical-props', at: [{ beside: `etable${n}` }, 'wall', 'side'], chance: 0.75, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 } } },
        { object: 'med-cabinet', sheet: 'medical-props', at: ['wall', 'side', 'south'], chance: n ? 0.6 : 0.85, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
        { object: 'xray-viewer', at: ['wall', 'side'], chance: n ? 0.25 : 0.5, skins: { ransacked: { 'xray-viewer-smashed': 0.7, 'xray-viewer': 0.3 } } },
        { object: 'balance-scale', sheet: 'medical-props', at: ['side', 'wall', 'south'], chance: n ? 0.3 : 0.6, skins: { ransacked: { 'balance-scale-toppled': 0.65, 'balance-scale': 0.35 } } },
        { object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'south', 'wall'], chance: { abandoned: 0.5, ransacked: 0.55, quarantine: 0.9 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.3, 'biohazard-bin': 0.7 } } },
        { object: 'office-chair', sheet: 'police-props', at: 'open', chance: 0.4, skins: { ransacked: { 'office-chair-toppled': 0.6, 'office-chair': 0.4 } } },
        { object: 'privacy-screen-vertical', sheet: 'medical-props', at: ['side', 'wall'], chance: n ? 0.2 : 0.35, skins: { ransacked: 'privacy-screen-toppled-vertical' } },

        // exam2 doubles as the clinic's small lab: a bench of glassware for bloodwork
        { object: 'lab-bench-horizontal', sheet: 'medical-props', at: ['wall', 'south'], chance: n ? 0.4 : 0, skins: { ransacked: { 'lab-bench-smashed-horizontal': 0.75, 'lab-bench-horizontal': 0.25 }, quarantine: { 'lab-bench-smashed-horizontal': 0.5, 'lab-bench-horizontal': 0.5 } } },
      ]])),
      surgery: [
        {
          id: 'otable', object: 'operating-table-vertical', at: 'wall',
          skins: { ransacked: { 'operating-table-bloodied-vertical': 0.7, 'operating-table-vertical': 0.3 }, quarantine: { 'operating-table-bloodied-vertical': 0.75, 'operating-table-vertical': 0.25 } },
        },
        { id: 'lamp', object: 'surgical-lamp', at: [{ beside: 'otable' }, 'wall'], chance: 0.9, skins: { ransacked: { 'surgical-lamp-toppled': 0.6, 'surgical-lamp': 0.4 } } },
        { object: 'anesthesia-machine', at: [{ beside: 'otable' }, { beside: 'lamp' }, 'wall', 'side'], chance: 0.8, skins: { ransacked: { 'anesthesia-machine-wrecked': 0.7, 'anesthesia-machine': 0.3 } } },
        { object: 'instrument-trolley', sheet: 'medical-props', at: [{ beside: 'lamp' }, 'side', 'wall'], chance: 0.8, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 }, quarantine: { 'instrument-trolley-toppled': 0.35, 'instrument-trolley': 0.65 } } },
        { object: 'iv-stand', sheet: 'quonset-props', at: ['side', 'wall'], chance: 0.55, skins: { ransacked: { 'iv-stand-toppled': 0.7, 'iv-stand': 0.3 } } },
        { object: 'med-cabinet', sheet: 'medical-props', at: ['side', 'south', 'wall'], chance: 0.7, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
        { object: 'biohazard-bin', sheet: 'medical-props', at: ['south', 'side'], chance: { abandoned: 0.65, ransacked: 0.7, quarantine: 1 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.4, 'biohazard-bin': 0.6 } } },
        { object: 'biohazard-bin', sheet: 'medical-props', at: ['south', 'side'], chance: { quarantine: 0.6, default: 0.15 }, skins: { ransacked: 'biohazard-bin-tipped' } },
      ],
      // The loot room: kept light, so the wall containers still find a free wall.
      pharmacy: [
        { id: 'rx', object: 'pill-shelf', sheet: 'retail-props', at: 'wall', chance: 0.95, skins: { ransacked: { 'pill-shelf-looted': 0.8, 'pill-shelf': 0.2 }, quarantine: { 'pill-shelf-looted': 0.5, 'pill-shelf': 0.5 } } },
        { object: 'narcotics-cabinet', at: [{ beside: 'rx' }, 'wall'], chance: 0.5, skins: { ransacked: { 'narcotics-cabinet-pried': 0.8, 'narcotics-cabinet': 0.2 }, quarantine: { 'narcotics-cabinet-pried': 0.5, 'narcotics-cabinet': 0.5 } } },
      ],
    },
  },
  // The clinic morgue (`CONFIG.morgueInteriors`, the clinic basement, MULTI-LEVEL), from `lower-level-props`
  // over the shared `medical-props`: one to three autopsy tables out on the floor (empty / a body under a
  // sheet / bloodied, by skin), the organ scale and an instrument trolley, a med cabinet, a gurney and
  // biohazard bins along the walls (the north run is the body-drawer cold wall, wall decor); body bags
  // laid out on the floor of `morgue-suite`'s cooler behind the pier. `ransacked` / `quarantine`: more
  // blood, torn bags — something got up.
  morgue: {
    seedSalt: 0x30F6,
    sheet: 'lower-level-props',
    zones: {
      morgue: [
        ...[1, 0.75, 0.4].map((chance) => ({
          object: { 'morgue-slab': 0.45, 'morgue-slab-occupied': 0.4, 'morgue-slab-bloodied': 0.15 }, at: 'open', doorColumn: 'off', chance,
          skins: {
            ransacked: { 'morgue-slab-bloodied': 0.5, 'morgue-slab': 0.3, 'morgue-slab-occupied': 0.2 },
            quarantine: { 'morgue-slab-bloodied': 0.5, 'morgue-slab-occupied': 0.4, 'morgue-slab': 0.1 },
          },
        })),
        { object: 'organ-scale', at: ['side', 'south', 'open'], doorColumn: 'off', chance: 0.75, skins: { ransacked: { 'organ-scale-toppled': 0.65, 'organ-scale': 0.35 } } },
        { object: 'instrument-trolley', sheet: 'medical-props', at: ['open', 'side', 'south'], doorColumn: 'off', chance: 0.75, skins: { ransacked: { 'instrument-trolley-toppled': 0.7, 'instrument-trolley': 0.3 }, quarantine: { 'instrument-trolley-toppled': 0.4, 'instrument-trolley': 0.6 } } },
        { object: 'med-cabinet', sheet: 'medical-props', at: ['side', 'south'], chance: 0.5, skins: { ransacked: { 'med-cabinet-looted': 0.8, 'med-cabinet': 0.2 }, quarantine: { 'med-cabinet-looted': 0.5, 'med-cabinet': 0.5 } } },
        { object: 'gurney-vertical', sheet: 'medical-props', at: ['side', 'open'], doorColumn: 'off', chance: { abandoned: 0.35, ransacked: 0.45, quarantine: 0.5 }, skins: { ransacked: { 'gurney-overturned-vertical': 0.6, 'gurney-vertical': 0.4 } } },
        { object: 'biohazard-bin', sheet: 'medical-props', at: ['side', 'south'], doorColumn: 'off', chance: { abandoned: 0.5, ransacked: 0.55, quarantine: 0.9 }, skins: { ransacked: { 'biohazard-bin-tipped': 0.6, 'biohazard-bin': 0.4 }, quarantine: { 'biohazard-bin-tipped': 0.35, 'biohazard-bin': 0.65 } } },
        { object: 'body-bag-horizontal', at: ['south', 'open'], doorColumn: 'off', chance: { abandoned: 0.3, ransacked: 0.45, quarantine: 0.6 }, skins: { ransacked: { 'body-bag-torn-horizontal': 0.6, 'body-bag-horizontal': 0.4 }, quarantine: { 'body-bag-horizontal': 0.6, 'body-bag-torn-horizontal': 0.4 } } },
        { object: 'filing-cabinet-metal', sheet: 'station-furniture', at: ['side', 'south'], chance: 0.3, skins: { ransacked: { 'filing-cabinet-metal-ransacked': 0.7, 'filing-cabinet-metal': 0.3 } } },
      ],
      cooler: [
        ...[0.95, 0.8, 0.6, 0.4].map((chance) => ({
          object: 'body-bag-horizontal', at: ['side', 'south', 'wall'], chance,
          skins: { ransacked: { 'body-bag-torn-horizontal': 0.55, 'body-bag-horizontal': 0.45 }, quarantine: { 'body-bag-horizontal': 0.55, 'body-bag-torn-horizontal': 0.45 } },
        })),
        { object: 'gurney-vertical', sheet: 'medical-props', at: 'side', chance: 0.35, skins: { ransacked: { 'gurney-overturned-vertical': 0.5, 'gurney-vertical': 0.5 } } },
      ],
    },
  },
};
