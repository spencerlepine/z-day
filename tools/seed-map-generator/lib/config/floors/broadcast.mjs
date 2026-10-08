// `CONFIG.floorSets` — WKZD Radio Hill's interiors (config/interiors/broadcast.mjs): the transmitter hall, the studio
// wing and the generator shed, from the radio shack's and the storefront office's sets.

// The radio shack's cable litter: coils, bends, taped runs, junction boxes, paperwork; ransacked, cut cables and glass.
const CABLE_DECALS = {
  default: {
    cable_coil: 3, cable_bend: 3, cable_taped: 3, cable_junction: 1.5, boot_prints: 1.5, scuff_marks: 2, dust: 1.5,
    paperwork: 2, cigarette_butts: 1, grime: 0.8,
  },
  ransacked: {
    cable_cut: 3, cable_coil: 2.5, cable_bend: 2, cable_taped: 1, cable_junction: 1, boot_prints: 2, paperwork: 2.5,
    glass: 1.5, blood: 1, blood_drag: 0.6, shell_casings: 0.8, scuff_marks: 1,
  },
};

export const BROADCAST_FLOORS = {
  // Transmitter hall: sealed concrete on the transmitter floor (a cable run taped across its middle), olive linoleum in
  // the control room; cable litter, paperwork, boots.
  'broadcast-transmitter-hall': {
    seedSalt: 0xB2F0,
    zones: { floor: { 'concrete-military': 0.75, 'concrete-floor': 0.25 }, control: { 'linoleum-olive': 0.7, 'linoleum-green': 0.3 } },
    fallback: 'concrete-military',
    variants: {
      default: [0.48, 0.16, 0.14, 0.1, 0.12],
      ransacked: [0.28, 0.14, 0.18, 0.18, 0.22],
    },
    lines: {
      sheet: 'military-floor-decals',
      kind: 'cable_run_ew',
      wornKind: 'cable_run_ew_taped',
      axis: 'ew',
      center: true,
      zones: { default: { floor: 0.8 }, ransacked: { floor: 0.65 } },
      worn: { default: 0.45, ransacked: 0.25 },
    },
    decals: {
      sheet: 'military-floor-decals',
      chance: { default: 0.1, ransacked: 0.18 },
      kinds: CABLE_DECALS,
    },
  },
  // Studio wing: thin office carpet in the control room and the studio, vinyl now and then; scuffs, receipts and flyers,
  // the cable litter of the mic lines.
  'broadcast-studio': {
    seedSalt: 0xB2F1,
    zones: { control: { 'carpet-thin': 0.6, 'vinyl-plain': 0.4 }, booth: { 'carpet-beige': 0.6, 'carpet-thin': 0.4 } },
    fallback: 'carpet-thin',
    variants: { default: [0.45, 0.2, 0.15, 0.1, 0.1] },
    doormat: {
      sheet: 'storefront-floor-decals',
      chance: { default: 0.7 },
      kinds: { default: { doormat: 0.6, doormat_worn: 0.3, doormat_red: 0.1 } },
    },
    decals: [
      {
        sheet: 'storefront-floor-decals',
        chance: { default: 0.06, ransacked: 0.1 },
        kinds: {
          default: { scuff_marks: 3, receipts: 1.5, flyers: 2, grime: 1.5, water_stain: 1.5, boot_prints: 1.5, wrappers: 1 },
          ransacked: { scuff_marks: 2, flyers: 2.5, grime: 2, water_stain: 1.5, boot_prints: 2.5, wrappers: 1.5, cardboard: 1 },
        },
      },
      {
        sheet: 'military-floor-decals',
        chance: { default: 0.04, ransacked: 0.06 },
        kinds: { default: { cable_coil: 2, cable_bend: 2, cable_taped: 1 }, ransacked: { cable_cut: 2, cable_coil: 1.5, glass: 1, blood: 0.6 } },
      },
    ],
  },
  // Generator shed: bare concrete, oil and grime round the generator.
  'broadcast-generator-shed': {
    seedSalt: 0xB2F2,
    zones: { shed: { 'concrete-floor': 0.6, 'concrete-military': 0.4 } },
    fallback: 'concrete-floor',
    variants: { default: [0.4, 0.18, 0.16, 0.12, 0.14] },
    decals: {
      sheet: 'military-floor-decals',
      chance: { default: 0.1, ransacked: 0.16 },
      kinds: {
        default: { grime: 3, scuff_marks: 2, boot_prints: 1.5, cable_coil: 1.5, cable_bend: 1, dust: 1.5 },
        ransacked: { grime: 3, boot_prints: 2, cable_cut: 2, scuff_marks: 1.5, glass: 1, blood: 0.5 },
      },
    },
  },
};
