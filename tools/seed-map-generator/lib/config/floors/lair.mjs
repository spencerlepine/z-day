// `CONFIG.floorSets` — Level 4, the boss lair (`networks['boss-lair']` / `['boss-lair-catwalk']`).

// The arena floor's boss-moved 2x2 shifting platforms (static art per state; `awakened`, the boss has them moving).
const PLATFORMS = {
  sheet: 'boss-lair-floor-decals', keepClear: true,
  zones: { default: { arena: 0.85 } },
  kinds: {
    default: { shifting_platform: 2, shifting_platform_raised: 1, shifting_platform_sunk: 0.8 },
    awakened: { shifting_platform: 0.8, shifting_platform_raised: 1.4, shifting_platform_sunk: 1.4 },
  },
};
// Pressure-plate and flame traps in the maze and on the arena floor, one-cell stamps (`awakened`: more of them sprung).
const TRAPS = {
  sheet: 'boss-lair-floor-decals', keepClear: true,
  zones: { default: { tunnel: 0.6, junction: 0.5, arena: 0.7 } },
  kinds: {
    default: { trap_plate: 2, trap_plate_sprung: 0.8, flame_plate: 1.2 },
    awakened: { trap_plate: 1, trap_plate_sprung: 1.6, flame_plate: 1.4 },
  },
};

export const LAIR_FLOORS = {
  // The maze of tunnels down to the arena, then the arena itself in bands round the radioactive sludge pool: the
  // doctor's lab ring (filthy medical tile, scattered research), the arena floor (bunker plate, shelled slab; shifting
  // platforms, trap plates, scorch and spent brass), the pool's brink (the hazard-striped trough lip on its north
  // ledge, `liquidEdge`; brain-vine crawling out of the pool) and the `pool` of `radioactive-sludge`.
  'boss-lair': {
    seedSalt: 0xB055A,
    zones: {
      tunnel: { 'bunker-plate': 0.55, 'concrete-shelled': 0.45 },
      junction: { 'bunker-plate': 0.6, 'concrete-shelled': 0.4 },
      alcove: { 'concrete-shelled': 0.6, 'bunker-plate': 0.4 },
      lab: { 'medical-tile': 0.75, 'medical-tile-olive': 0.25 },
      arena: { 'bunker-plate': 0.7, 'concrete-shelled': 0.3 },
      brink: { 'bunker-plate': 1 },
      pool: { 'radioactive-sludge': 1 },
    },
    fallback: 'bunker-plate',
    variants: { default: [0.3, 0.16, 0.18, 0.18, 0.18] },
    liquidVariants: [0.3, 0.2, 0.15, 0.2, 0.15],
    liquidEdge: { sheet: 'power-plant-floor-decals', kind: 'trough_lip' },
    stamps: [PLATFORMS, PLATFORMS, PLATFORMS, TRAPS, TRAPS, TRAPS, TRAPS],
    decals: [
      {
        sheet: 'power-plant-floor-decals', clearOverlay: true,
        chance: { default: 0.06 },
        kinds: { default: { sludge_splash: 3, sludge_prints: 2, sludge_drips: 2, irradiated_stain: 1.5, sludge_crust: 1.5 } },
        byZone: { lab: { sludge_splash: 0.3, sludge_drips: 0.3 } },
      },
      {
        sheet: 'lab-floor-decals', clearOverlay: true,
        chance: { default: 0.05 },
        kinds: { default: { dried_blood: 2, drag_marks: 1.5, broken_beakers: 1.5, reagent_green: 1, tank_glass: 1, biomass_patch: 1 } },
        byZone: { lab: { broken_beakers: 2, reagent_green: 2, tank_glass: 2 } },
      },
      {
        sheet: 'boss-lair-floor-decals', clearOverlay: true,
        chance: { default: 0.3, awakened: 0.4 },
        kinds: { default: { brain_vine: 3, brain_vine_knot: 2, brain_spatter: 1.5 } },
        byZone: {
          lab: { brain_vine: 0, brain_vine_knot: 0, brain_spatter: 0 },
          arena: { brain_vine: 0.15, brain_vine_knot: 0.1, brain_spatter: 0.25 },
          tunnel: { brain_vine: 0, brain_vine_knot: 0, brain_spatter: 0 },
          junction: { brain_vine: 0, brain_vine_knot: 0, brain_spatter: 0 },
          alcove: { brain_vine: 0, brain_vine_knot: 0, brain_spatter: 0 },
        },
      },
      {
        sheet: 'ruin-floor-decals', clearOverlay: true,
        chance: { default: 0.08 },
        kinds: { default: { shell_casings: 2.5, scorch_mark: 2, burnt_debris: 0.8, blood_spatter: 1 } },
        byZone: {
          lab: { shell_casings: 0, scorch_mark: 0, burnt_debris: 0, blood_spatter: 0 },
          brink: { shell_casings: 0, scorch_mark: 0, burnt_debris: 0, blood_spatter: 0 },
          tunnel: { shell_casings: 0.15, scorch_mark: 0.2, burnt_debris: 0.2, blood_spatter: 0.3 },
          junction: { shell_casings: 0.15, scorch_mark: 0.2, burnt_debris: 0.2, blood_spatter: 0.3 },
          alcove: { shell_casings: 0, scorch_mark: 0, burnt_debris: 0, blood_spatter: 0 },
        },
      },
      {
        sheet: 'level-floor-decals', clearOverlay: true,
        chance: { default: 0.1 },
        kinds: { default: { paper_logs: 3, sheet_tangle: 0.6 } },
        byZone: {
          arena: { paper_logs: 0, sheet_tangle: 0 },
          brink: { paper_logs: 0, sheet_tangle: 0 },
          tunnel: { paper_logs: 0, sheet_tangle: 0 },
          junction: { paper_logs: 0, sheet_tangle: 0 },
          alcove: { paper_logs: 0.2, sheet_tangle: 0 },
        },
      },
      {
        sheet: 'medical-floor-decals', clearOverlay: true,
        chance: { default: 0.04 },
        kinds: { default: { clipboard: 2, swabs_caps: 1, biohazard_bag: 1 } },
        byZone: {
          arena: { clipboard: 0, swabs_caps: 0, biohazard_bag: 0 },
          brink: { clipboard: 0, swabs_caps: 0, biohazard_bag: 0 },
          tunnel: { clipboard: 0, swabs_caps: 0, biohazard_bag: 0 },
          junction: { clipboard: 0, swabs_caps: 0, biohazard_bag: 0 },
          alcove: { clipboard: 0, swabs_caps: 0, biohazard_bag: 0 },
        },
      },
    ],
  },
  // The catwalk ring over the pool (a ladder up from the arena's lab ring): see-through `catwalk-grating` round the
  // sludge seen below, its safety-yellow railing along the pool's north edge (`liquidEdge`), sludge slopped up onto
  // the grating, brain-vine crept up from the pool.
  'boss-lair-catwalk': {
    seedSalt: 0xB055C,
    zones: { catwalk: { 'catwalk-grating': 1 }, pool: { 'radioactive-sludge': 1 } },
    fallback: 'catwalk-grating',
    variants: { default: [0.4, 0.15, 0.12, 0.15, 0.18], awakened: [0.34, 0.14, 0.18, 0.18, 0.16] },
    liquidVariants: [0.3, 0.2, 0.15, 0.2, 0.15],
    liquidEdge: { sheet: 'boss-lair-floor-decals', kind: 'catwalk_rail' },
    decals: [
      {
        sheet: 'power-plant-floor-decals', clearOverlay: true,
        chance: { default: 0.05 },
        kinds: { default: { sludge_splash: 2, sludge_drips: 3, sludge_prints: 1.5, sludge_crust: 1 } },
      },
      {
        sheet: 'sludge-gallery-floor-decals', clearOverlay: true,
        chance: { default: 0.03 },
        kinds: { default: { grate_holed: 1, handrail_foot: 1.5, warning_tag: 0.5 } },
      },
      {
        sheet: 'boss-lair-floor-decals', clearOverlay: true,
        chance: { default: 0.06, awakened: 0.1 },
        kinds: { default: { brain_vine: 2, brain_vine_knot: 1, brain_spatter: 1.5 } },
      },
    ],
  },
};
