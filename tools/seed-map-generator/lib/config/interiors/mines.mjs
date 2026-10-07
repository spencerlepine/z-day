// Building interiors — Vesper Mine's surface plant (`CONFIG.buildings.sheets['buildings-mines'].interiorKinds`).

import { ContainerSite, ContainerType } from '../../vocabulary.mjs';

// The office row's house kinds, sharing this block (`kindFloorplans`), none rolled by a chunk: the mine office (Rook's
// desk, the plan table, the payroll safe, the shift board), the assay shed (the bench, the sample shelf, the furnace
// side), the hoist house (the hoist drum, the boiler side, cable) and the change house / bunkhouse (bunks, lockers,
// footlockers, the card table, the stove). Plank, fieldstone and corrugated walls; mine-camp-props furniture.
export const mineSurfaceInteriors = {
  seedSalt: 0x313A,
  rooms: [],
  mirrorChance: 0.5,
  skins: { abandoned: 0.55, ransacked: 0.45 },
  walls: {
    office: { 'weathered-plank': 0.6, 'stud-plywood': 0.4 },
    assay: { stone: 1 },
    hoist: { corrugated: 1 },
    change: { 'weathered-plank': 0.5, 'barn-board': 0.5 },
  },
  floorSet: 'mines-surface',
  furnitureSet: 'mines-surface',
  decor: {
    chance: 0.5,
    kinds: {
      window_boarded: 0.25, window_dark: 0.15, stain: 0.15, crack: 0.1, lantern_hook: 0.12, bare_bulb_out: 0.08, safety_first: 0.06,
      calendar: 0.03, wall_map: 0.03, blood_symbol: 0.02,
    },
  },
  skinDecor: { abandoned: {}, ransacked: { stain: 2, crack: 2, window_boarded: 1.5, blood_symbol: 2 } },
  weathered: { abandoned: 0.35, ransacked: 0.5 },
  weatheredFloor: { abandoned: 0.2, ransacked: 0.3 },
  containers: { [ContainerSite.INTERIOR_WALL]: 0.7 },
  containerTypes: {
    [ContainerSite.INTERIOR_WALL]: {
      [ContainerType.WOODEN_CRATE]: 1, [ContainerType.TOOLBOX]: 0.6, [ContainerType.WOODEN_TALL_CABINET]: 0.5, [ContainerType.METAL_BOX]: 0.3,
      [ContainerType.CARDBOARD_BOX_PILE]: 0.3, [ContainerType.METAL_BARREL]: 0,
    },
  },
  floorplans: [],
  kindFloorplans: {
    'mine-office': [
      { name: 'mine-office', width: 10, height: 8, exitX: 3, piers: [], partitions: [], zones: { office: { x: 1, y: 1, w: 8, h: 6 } },
        lore: [{ decor: 'shift_board', x: 6 }, { decor: 'wall_map', x: 8 }] },
    ],
    'mine-assay': [
      { name: 'mine-assay', width: 8, height: 7, exitX: 3, piers: [], partitions: [], zones: { assay: { x: 1, y: 1, w: 6, h: 5 } } },
    ],
    'mine-hoist': [
      { name: 'mine-hoist', width: 10, height: 8, exitX: 3, piers: [], partitions: [], zones: { hoist: { x: 1, y: 1, w: 8, h: 6 } },
        lore: [{ decor: 'warning_signs', x: 7 }] },
    ],
    'mine-change': [
      { name: 'mine-change', width: 13, height: 8, exitX: 3, piers: [], partitions: [], zones: { change: { x: 1, y: 1, w: 11, h: 6 } },
        lore: [{ decor: 'hard_hat_hooks', x: 6 }, { decor: 'punch_clock', x: 9 }] },
    ],
  },
};
