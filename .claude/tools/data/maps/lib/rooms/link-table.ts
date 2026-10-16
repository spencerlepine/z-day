// The room link table: how the room YAML's `entry` names (content/data/world/rooms/_common.yaml) become the
// game's link interactables (content/data/world/props/{doors,hatches,ladders,stairs}.yaml), and which storey
// each one leads to. Phase 1 of the indoor v2 plan (.dev/indoor-v2). It imports no room module, so the loader
// (lib/rooms/load.ts) can read it while it loads; placing the links on the maps is lib/rooms/links.ts.
import { readContent } from '../config/content.ts';

// Every link interactable id the game ships, by file. Door.type (lib/types.ts) is this list; checkLinkIds()
// fails the load when it and the props YAML drift apart.
const LINK_IDS = [
  // doors.yaml
  'door', 'metal_door', 'industrial_door', 'wooden_door', 'side_door', 'doorway', 'hallway_north', 'hallway_south',
  // hatches.yaml
  'bunker_hatch', 'cellar_hatch', 'manhole', 'mine_adit', 'mine_portal_timber', 'mine_portal_concrete', 'mine_portal_caved',
  'mine_shaft_collar', 'mine_ground_hatch', 'cave_mouth_rock', 'cave_mouth_sand', 'trapdoor', 'vent_shaft', 'wall_vent',
  'mine_cage_gate', 'mine_ladder_hole', 'mine_winze_hatch',
  // ladders.yaml
  'bunker_ladder', 'cellar_ladder', 'mine_cliff_ladder', 'mine_ladder_up', 'ladder_up', 'ladder_hole', 'ladder_hole_dirt',
  'ladder_hole_grate', 'floor_hole', 'mine_ore_pass', 'mine_rope_descent',
  // stairs.yaml
  'stairs_down', 'stairs_up', 'stairs_down_n1', 'stairs_down_n2', 'stairs_down_s1', 'stairs_down_s2', 'stairs_down_e1',
  'stairs_down_e2', 'stairs_down_w1', 'stairs_down_w2', 'stairs_up_n1', 'stairs_up_n2', 'stairs_up_s1', 'stairs_up_s2',
  'stairs_up_e1', 'stairs_up_e2', 'stairs_up_w1', 'stairs_up_w2',
] as const;
type LinkId = (typeof LINK_IDS)[number];
const LINK_FILES = ['doors', 'hatches', 'ladders', 'stairs'].map((f) => `world/props/${f}.yaml`);

// Where a link stands on a map. A wall link takes a north-wall slot (the way through a wall: doors,
// doorways, hallways, vents, adits, cave mouths); a floor link sits on a floor cell (stairs, ladders,
// hatches, holes, winzes).
type LinkAt = 'wall' | 'floor';
const WALL_LINKS: ReadonlySet<LinkId> = new Set<LinkId>([
  'door', 'metal_door', 'industrial_door', 'wooden_door', 'side_door', 'doorway', 'hallway_north', 'hallway_south',
  'wall_vent', 'mine_adit', 'mine_portal_timber', 'mine_portal_concrete', 'mine_portal_caved', 'cave_mouth_rock', 'cave_mouth_sand',
]);
const placementOf = (id: LinkId): LinkAt => (WALL_LINKS.has(id) ? 'wall' : 'floor');

// One `entry` name: `link` is what stands in the map it is entered from (or on the overworld), `back` the way
// back out that stands in the entered map; `storey` the storey change going in (+1 up, -1 down, 0 level);
// `style` an art style for the pair where the id alone does not say it. `at` / `backAt` tag each side wall
// or floor (above), so later phases need not re-derive it.
interface LinkSpec {
  link: LinkId;
  back: LinkId;
  storey: -1 | 0 | 1;
  style?: 'steel';
  at: LinkAt;
  backAt: LinkAt;
}

const spec = (link: LinkId, back: LinkId, storey: -1 | 0 | 1, style?: 'steel'): LinkSpec => ({
  link,
  back,
  storey,
  ...(style ? { style } : {}),
  at: placementOf(link),
  backAt: placementOf(back),
});

// Every `entry` name _common.yaml allows (and `joins[].entry`), by the storey table of the indoor v2 plan.
// Entries the plan's table does not name, looked up in .dev/features/map-v2/V1-ROOMS.md:
//   hallway-north / hallway-south  openings through the wall itself (v1's haunted church): same storey, wall links
//   hatch                          a hatch in the overworld deck down into the ship hold: one storey down
//   vent-shaft                     a vertical duct from the overworld down into the vent crawl: one storey down
const LINKS = {
  door: spec('door', 'door', 0),
  doorway: spec('doorway', 'doorway', 0),
  'hallway-north': spec('hallway_north', 'hallway_north', 0),
  'hallway-south': spec('hallway_south', 'hallway_south', 0),
  'bunker-bulkhead': spec('metal_door', 'metal_door', 0, 'steel'),
  'mine-adit': spec('mine_adit', 'doorway', 0),
  'mine-drift': spec('doorway', 'doorway', 0),
  'cave-mouth': spec('cave_mouth_rock', 'doorway', 0),
  'wall-vent': spec('wall_vent', 'wall_vent', 0),
  'stairs-up': spec('stairs_up', 'stairs_down', 1),
  'ladder-up': spec('ladder_up', 'ladder_hole', 1),
  'stairs-down': spec('stairs_down', 'stairs_up', -1),
  trapdoor: spec('trapdoor', 'cellar_ladder', -1),
  'cellar-door': spec('doorway', 'stairs_up', -1),
  'cellar-hatch': spec('cellar_hatch', 'cellar_ladder', -1),
  'ladder-down': spec('ladder_hole', 'ladder_up', -1),
  hole: spec('floor_hole', 'ladder_up', -1),
  hatch: spec('cellar_hatch', 'ladder_up', -1),
  'vent-shaft': spec('vent_shaft', 'bunker_ladder', -1),
  'bunker-stairs-down': spec('stairs_down', 'stairs_up', -1, 'steel'),
  'bunker-hatch': spec('bunker_hatch', 'bunker_ladder', -1),
  manhole: spec('manhole', 'ladder_up', -1),
  'grate-hole': spec('ladder_hole_grate', 'ladder_up', -1),
  'dirt-hole': spec('ladder_hole_dirt', 'ladder_up', -1),
  'rope-hole': spec('mine_rope_descent', 'ladder_up', -1),
  'mine-ladder-hole': spec('mine_ladder_hole', 'mine_ladder_up', -1),
  'mine-winze': spec('mine_winze_hatch', 'mine_ladder_up', -1),
  'mine-ore-pass': spec('mine_ore_pass', 'mine_ladder_up', -1),
  'mine-rope': spec('mine_rope_descent', 'mine_ladder_up', -1),
  'mine-shaft': spec('mine_shaft_collar', 'mine_cage_gate', -1),
  'mine-hatch': spec('mine_ground_hatch', 'mine_ladder_up', -1),
} as const satisfies Record<string, LinkSpec>;
type EntryName = keyof typeof LINKS;

const isEntryName = (name: string): name is EntryName => Object.hasOwn(LINKS, name);

// LINK_IDS against the props YAML, both ways. A mismatch is a bug in this table, not content: it throws.
function checkLinkIds(): void {
  const shipped = new Set(LINK_FILES.flatMap((f) => (readContent<{ id: string }[] | null>(f) ?? []).map((e) => e.id)));
  const missing = LINK_IDS.filter((id) => !shipped.has(id));
  const unlisted = [...shipped].filter((id) => !(LINK_IDS as readonly string[]).includes(id));
  if (missing.length || unlisted.length) {
    throw new Error(`rooms/links: LINK_IDS and ${LINK_FILES.join(', ')} differ: missing there [${missing.join(', ')}], not listed here [${unlisted.join(', ')}]`);
  }
}

export { LINK_IDS, LINKS, checkLinkIds, isEntryName, placementOf };
export type { EntryName, LinkAt, LinkId, LinkSpec };
