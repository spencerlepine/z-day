// `CONFIG.furnitureSets` — the per-zone furniture of every interior, one file per building theme, looked up by name.

import { RESIDENTIAL_FURNITURE } from './residential.mjs';
import { MILITARY_FURNITURE } from './military.mjs';
import { MEDICAL_FURNITURE } from './medical.mjs';
import { COMMERCIAL_FURNITURE } from './commercial.mjs';
import { RURAL_FURNITURE } from './rural.mjs';
import { SACRED_FURNITURE } from './sacred.mjs';
import { CIVIC_FURNITURE } from './civic.mjs';
import { LAB_FURNITURE } from './lab.mjs';
import { INDUSTRIAL_FURNITURE } from './industrial.mjs';
import { INFECTION_FURNITURE } from './infection.mjs';
import { LAIR_FURNITURE } from './lair.mjs';
import { HAUNTED_FURNITURE } from './haunted.mjs';
import { MINES_FURNITURE } from './mines.mjs';
import { AIRPORT_FURNITURE } from './airport.mjs';
import { BOTANICAL_FURNITURE } from './botanical.mjs';
import { CITY_FURNITURE } from './city.mjs';
import { BROADCAST_FURNITURE } from './broadcast.mjs';

export const furnitureSets = {
  ...RESIDENTIAL_FURNITURE,
  ...MILITARY_FURNITURE,
  ...MEDICAL_FURNITURE,
  ...COMMERCIAL_FURNITURE,
  ...RURAL_FURNITURE,
  ...SACRED_FURNITURE,
  ...CIVIC_FURNITURE,
  ...LAB_FURNITURE,
  ...INDUSTRIAL_FURNITURE,
  ...INFECTION_FURNITURE,
  ...LAIR_FURNITURE,
  ...HAUNTED_FURNITURE,
  ...MINES_FURNITURE,
  ...AIRPORT_FURNITURE,
  ...BOTANICAL_FURNITURE,
  ...CITY_FURNITURE,
  ...BROADCAST_FURNITURE,
};
