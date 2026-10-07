// `CONFIG.props` — the prop families scattered over the chunks, one file per theme. Family order is placement order.

import { STREET_FAMILIES } from './street.mjs';
import { INDUSTRIAL_FAMILIES } from './industrial.mjs';
import { MILITARY_FAMILIES } from './military.mjs';
import { RURAL_FAMILIES } from './rural.mjs';
import { MINES_FAMILIES } from './mines.mjs';

export const props = {
  seedSalt: 0x9a0b5e,
  spawnClearance: 6,
  sheets: ['industrial-props', 'street-props', 'junk', 'barriers', 'fences', 'military', 'woods-props', 'yard-props', 'decals', 'roadside-signs', 'vehicles', 'shore-props', 'cemetery', 'mine-yard-props', 'mine-blasting-props'],
  families: [...STREET_FAMILIES, ...INDUSTRIAL_FAMILIES, ...MILITARY_FAMILIES, ...RURAL_FAMILIES, ...MINES_FAMILIES],
};
