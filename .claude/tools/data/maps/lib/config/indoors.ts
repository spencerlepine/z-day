import type { RoomConfig } from '../types.ts';

// Indoor rooms. The id encodes the nesting: `001-001_room` is a ground-level room under `001_overworld`,
// `001-001-001_room` one level deeper (a cellar, attic, bunker floor…). Depth = id segments - 1.
//   door: X  entered from X through a door/hatch/ladder — one level deeper than X, starts a new cluster
//   link: Y  joined to Y on the same level, placed off one of Y's sides (a branch of Y's cluster)
//   exits: [kind, …]  extra doors out, resolved by lib/exits.ts against the laid-out world:
//                     'home'              up to the room's own overworld area (the id's first segment)
//                     'neighbor'          straight up into an overworld area linked to it (hatch/ladder)
//                     'neighbor-building' into a ground-level room of a linked area, which opens onto it
// Rooms are listed after whatever they hang off. Door placement on the maps is TODO.
// A room's x/y is layout only, for the preview: indoor tiles don't map to overworld tiles, so rooms
// have no real position relative to each other or the overworld.
const ROOM_SIZE = { width: 25, height: 25 };

const ROOMS: RoomConfig[] = [
  // 001 — Log Cabin: two ground rooms, cellar + pantry, tunnel under the cellar
  { id: '001-001_room', name: 'Log Cabin', door: '001_overworld' },
  { id: '001-002_room', name: 'Cabin Bedroom', link: '001-001_room' },
  { id: '001-001-001_room', name: 'Cabin Cellar', door: '001-001_room' },
  { id: '001-001-002_room', name: 'Cabin Pantry', link: '001-001-001_room' },
  { id: '001-001-001-001_room', name: 'Cellar Tunnel', door: '001-001-001_room', exits: ['neighbor'] },

  // 003 — Farmhouse (three-room chain + attic) and a separate shed
  { id: '003-001_room', name: 'Farmhouse', door: '003_overworld' },
  { id: '003-002_room', name: 'Farmhouse Kitchen', link: '003-001_room' },
  { id: '003-003_room', name: 'Farmhouse Study', link: '003-002_room' },
  { id: '003-004_room', name: 'Tool Shed', door: '003_overworld' },
  { id: '003-001-001_room', name: 'Farmhouse Attic', door: '003-001_room' },

  // 006 — Bunker, three levels down, branching on each
  { id: '006-001_room', name: 'Bunker Entrance', door: '006_overworld' },
  { id: '006-001-001_room', name: 'Bunker Level 2', door: '006-001_room' },
  { id: '006-001-002_room', name: 'Bunker Barracks', link: '006-001-001_room' },
  { id: '006-001-003_room', name: 'Bunker Armory', link: '006-001-001_room' },
  { id: '006-001-001-001_room', name: 'Bunker Level 3', door: '006-001-001_room' },
  { id: '006-001-001-002_room', name: 'Bunker Reactor', link: '006-001-001-001_room' },

  // 004 — Sewer: a tunnel chain with a manhole back up in 004 and an outflow into a building next door
  { id: '004-001_room', name: 'Sewer Entrance', door: '004_overworld' },
  { id: '004-002_room', name: 'Sewer Tunnel', link: '004-001_room' },
  { id: '004-003_room', name: 'Sewer Junction', link: '004-002_room', exits: ['home'] },
  { id: '004-004_room', name: 'Sewer Outflow', link: '004-003_room', exits: ['neighbor-building'] },

  // 009 — a single shack
  { id: '009-001_room', name: 'Shack', door: '009_overworld' },
].map((room) => ({ ...ROOM_SIZE, ...room }));

export { ROOMS };
