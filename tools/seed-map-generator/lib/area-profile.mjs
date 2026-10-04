// A chunk's area-type profile (`CONFIG.areaTypes`) — the one lookup every pass reads a room's content
// settings through. A leaf: imports only the config and the vocabulary.

import { AreaType } from './vocabulary.mjs';
import { CONFIG } from './config.mjs';

/** The `CONFIG.areaTypes` profile of `room` (a `CONFIG.rooms` entry, or a placed or generated chunk). */
export function areaProfile(room) {
  if (!Object.values(AreaType).includes(room.area)) throw new Error(`${room.name}: area "${room.area}" is not an AreaType`);
  const profile = CONFIG.areaTypes[room.area];
  if (!profile) throw new Error(`${room.name}: CONFIG.areaTypes has no profile for "${room.area}"`);
  return profile;
}

/** The region whose border lattice and edge species `room`'s forest band takes: its profile's `border.species`, else its own. */
export function borderRegionOf(room) {
  return areaProfile(room).border.species ?? room.region;
}
