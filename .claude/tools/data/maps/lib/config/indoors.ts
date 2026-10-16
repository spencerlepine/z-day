import type { RoomConfig } from '../types.ts';

// Indoor rooms. The id encodes the nesting: `001-001_room` is a ground-level room under `001_overworld`,
// `001-001-001_room` hangs off that room (a cellar, attic, bunker floor…). Nesting = id segments - 1.
// Each room sits on a storey: 0 at ground level, -1 a floor down, +1 a floor up (lib/layout.ts).
//   door: X    entered from X: from an area, a ground-storey room through its building door; from a room,
//              one storey down through a hatch in X's floor (the ladder back up). Starts a new cluster.
//   stairs: X  entered from room X by stairs up — one storey up, with the stairs back down. As door.
//   link: Y    joined to Y on the same storey, placed off one of Y's sides (a branch of Y's cluster)
//   exits: [kind, …]  extra doors out, resolved by lib/exits.ts against the laid-out world:
//                     'home'              up to the room's own overworld area (the id's first segment)
//                     'neighbor'          straight up into an overworld area linked to it (hatch/ladder)
//                     'neighbor-building' into a ground-level room of a linked area, which opens onto it
// Rooms are listed after whatever they hang off. Door placement on the maps is TODO.
// A room's x/y is layout only, for the preview: indoor tiles don't map to overworld tiles, so rooms
// have no real position relative to each other or the overworld.
const ROOM_SIZE = { width: 25, height: 25 };

const ROOMS: RoomConfig[] = [
  // 001 — Log Cabin: the dev testing rooms. The ground room; a dead-end cellar under it reached by a
  // cellar hatch in the cabin's floor, with the ladder back up; and a dead-end attic over it reached by
  // stairs up, with the stairs back down (lib/indoor.ts).
  { id: '001-001_room', name: 'Log Cabin', door: '001_overworld' },
  { id: '001-001-001_room', name: 'Cabin Cellar', door: '001-001_room' },
  { id: '001-001-002_room', name: 'Cabin Attic', stairs: '001-001_room' },

  // 003 — Farmhouse (three-room chain + attic) and a separate shed
  { id: '003-001_room', name: 'Farmhouse', door: '003_overworld' },
  { id: '003-002_room', name: 'Farmhouse Kitchen', link: '003-001_room' },
  { id: '003-003_room', name: 'Farmhouse Study', link: '003-002_room' },
  { id: '003-004_room', name: 'Tool Shed', door: '003_overworld' },
  { id: '003-001-001_room', name: 'Farmhouse Attic', stairs: '003-001_room' },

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
