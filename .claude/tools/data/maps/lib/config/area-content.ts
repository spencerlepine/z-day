import { WILDERNESS } from './area-content/wilderness.ts';
import { FARM } from './area-content/farm.ts';
import { INDUSTRIAL } from './area-content/industrial.ts';
import { INDUSTRIAL2 } from './area-content/industrial-2.ts';
import { DRY } from './area-content/dry.ts';
import { MILITARY } from './area-content/military.ts';
import { TOWN } from './area-content/town.ts';
import { TOWN2 } from './area-content/town-2.ts';
import { WATER } from './area-content/water.ts';
import { type BuildingSlot, type SlotEntry, resolveSlots } from './buildings.ts';
import { readContent, readEntries } from './content.ts';

// What each area needs from the terrain (MAP-V2-AREAS-DESIGN.md), per overworld map. `fits`, `nearWater`
// and `zones` are the area's entry in content/data/world/areas/*.yaml; `chunks` are not in that YAML yet and
// live in area-content/<group>.ts by map id. An area claims `chunks` clear markers — same-level open squares
// (lib/areas/openings.ts) — as its building foundations; what is built in them (buildings, walls, roads,
// patches, props: lib/areas/stamp.ts) reads the whole entry (ENTRY_OF) and the resolved slots (BUILDING_SLOTS).
//   chunks     squares it needs, biggest first: { size, count } (tiles per side)
//   fits       biomes whose terrain matches its buildings (MAP-V2-MISSING-AREAS.md "Fits" column);
//              empty/omitted = any biome
//   nearWater  prefers foundations beside water (docks, harbors, pump houses)
//   zones      paved ground laid before anything else (lib/areas/zones.ts); buildings keep off it
//                runway  an east-west strip along the `side` edge of a foundation, with its paint
//                apron   a whole foundation, with taxi line and stands
//                taxiway a 3-wide strip (an L) between two zones, `joins: [from, to]`
export interface AreaChunk {
  size: number;
  count: number;
}

export interface ZoneSpec {
  id: string;
  kind: 'runway' | 'apron' | 'taxiway';
  foundation: number; // not used by a taxiway
  side?: 'n' | 's'; // runway only
  joins?: [string, string]; // taxiway only: the zones it links, an L of legs from the first's middle to the second's
}

export interface PathSpec {
  material: string;
  width?: number;
}

export interface AreaContent {
  chunks: AreaChunk[];
  fits?: string[];
  nearWater?: boolean;
  zones?: ZoneSpec[];
}

// How much of the world square the areas should fill — lower = roomier world, more biome between areas.
const FILL = 0.28;

// The part of an area the YAML does not hold yet: the foundations it claims, from area-content/<group>.ts by
// map id.
export type AreaBuild = Pick<AreaContent, 'chunks'>;
const BUILD: Record<string, AreaBuild> = {
  ...WILDERNESS,
  ...FARM,
  ...INDUSTRIAL,
  ...INDUSTRIAL2,
  ...DRY,
  ...MILITARY,
  ...TOWN,
  ...TOWN2,
  ...WATER,
};

// A scatter rule (props, decals): one roll per `block`² cell at `chance`, the object by weight. `signal` tags
// how it sits against the roads (lib/areas/props.ts); absent = by the object's name.
export interface ScatterRule {
  block: number;
  chance: number;
  objects: Record<string, number>;
  on?: string[];
  signal?: 'clutter' | 'furniture' | 'neutral';
}

// An interactables rule: `count` groups of `types` (by weight) at one of the `at` sites.
export interface InteractableRule {
  types: Record<string, number>;
  count: number[];
  at: string[];
}

// The area's `layout` block (content/data/world/areas/_common.yaml); null or any missing key = derived
// (lib/areas/layout.ts).
export interface LayoutSpec {
  urbanity?: number;
  clusters?: [number, number];
  density?: number;
  fill?: 'repeat' | 'once';
  lot?: { front: number; side: number; back: number };
  skyline?: 'center' | 'flat';
  envelope?: { warp?: number; stretch?: number; ragged?: number; fill?: number };
  landmark?: string | null;
  decay?: { strength: number; pool: string[] };
  fire?: { chance: number; radius: [number, number] };
  secret?: { types: Record<string, number>; count: [number, number] };
}

// One area as content/data/world/areas/*.yaml writes it: the fields the generator builds from.
export interface AreaEntry {
  id: string;
  nameKey: string;
  fits: string[];
  nearWater: boolean;
  zones: (Omit<ZoneSpec, 'foundation'> & { foundation?: number })[];
  paths: PathSpec | null;
  buildings: SlotEntry[];
  sheets: string[];
  props: ScatterRule[];
  decals: ScatterRule[];
  roads: Record<string, number>;
  layout: LayoutSpec | null;
  walls: { materials: Record<string, number>; damage: string; overgrown: number } | null;
  fences: Record<string, number>;
  interactables: InteractableRule[];
}
export const AREA_ENTRIES = new Map(readEntries<AreaEntry>('world/areas').map((a) => [a.id, a]));

const OVERWORLD_MAPS = readContent<{ maps: { id: string; area: string; difficulty?: string }[] }>('maps/overworld.yaml').maps;

// Per overworld map (content/data/maps/overworld.yaml): its area's entry plus its build part.
const CONTENT: Record<string, AreaContent> = Object.fromEntries(
  OVERWORLD_MAPS.map((map) => {
    const area = AREA_ENTRIES.get(map.area);
    if (!area) throw new Error(`maps/overworld.yaml: ${map.id} has unknown area ${map.area}`);
    const build = BUILD[map.id];
    if (!build) throw new Error(`lib/config/area-content: no chunks for ${map.id}`);
    const content: AreaContent = {
      ...build,
      ...(area.fits.length ? { fits: area.fits } : {}),
      ...(area.nearWater ? { nearWater: true } : {}),
      // A taxiway joins two zones and has no foundation of its own; the engine type still wants one.
      ...(area.zones.length ? { zones: area.zones.map((z) => ({ foundation: 0, ...z })) } : {}),
    };
    return [map.id, content];
  }),
);

// Per overworld map, its area's whole entry: what lib/areas/stamp.ts builds inside the foundations.
const ENTRY_OF: Record<string, AreaEntry> = Object.fromEntries(OVERWORLD_MAPS.map((map) => [map.id, AREA_ENTRIES.get(map.area)!]));

// Per overworld map, its difficulty (easy | moderate | hard | deadly; default moderate).
const DIFFICULTY_OF: Record<string, string> = Object.fromEntries(OVERWORLD_MAPS.map((map) => [map.id, map.difficulty ?? 'moderate']));

// Per overworld map, its area's building slots (content/data/world/areas `buildings`) resolved to the art
// variants each may roll. Resolving them here checks every slot against the registry whenever the
// generator runs.
const BUILDING_SLOTS: Record<string, BuildingSlot[]> = Object.fromEntries(
  OVERWORLD_MAPS.map((map) => [map.id, resolveSlots(map.area, AREA_ENTRIES.get(map.area)?.buildings ?? [])]),
);

export { BUILDING_SLOTS, CONTENT, DIFFICULTY_OF, ENTRY_OF, FILL };
