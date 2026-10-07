// `CONFIG.floorSets` — the per-zone floors, rugs and decals of every interior, one file per building theme, looked up by name.

import { RESIDENTIAL_FLOORS } from './residential.mjs';
import { MILITARY_FLOORS } from './military.mjs';
import { MEDICAL_FLOORS } from './medical.mjs';
import { COMMERCIAL_FLOORS } from './commercial.mjs';
import { RURAL_FLOORS } from './rural.mjs';
import { SACRED_FLOORS } from './sacred.mjs';
import { CIVIC_FLOORS } from './civic.mjs';
import { LAB_FLOORS } from './lab.mjs';
import { INDUSTRIAL_FLOORS } from './industrial.mjs';
import { LAIR_FLOORS } from './lair.mjs';
import { HAUNTED_FLOORS } from './haunted.mjs';
import { MINES_FLOORS } from './mines.mjs';

export const floorSets = {
  ...RESIDENTIAL_FLOORS,
  ...MILITARY_FLOORS,
  ...MEDICAL_FLOORS,
  ...COMMERCIAL_FLOORS,
  ...RURAL_FLOORS,
  ...SACRED_FLOORS,
  ...CIVIC_FLOORS,
  ...LAB_FLOORS,
  ...INDUSTRIAL_FLOORS,
  ...LAIR_FLOORS,
  ...HAUNTED_FLOORS,
  ...MINES_FLOORS,
};
