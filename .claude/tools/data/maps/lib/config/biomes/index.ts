// Biomes: the world's natural terrain, an endless pure function of (WORLD_SEED, x, y). They ignore the
// areas entirely — areas are cut out of the biome map afterwards, and only the world window is sampled.
//
// The biomes themselves are game content: content/data/biomes/*.yaml (schema and field docs in its
// _common.yaml), read here and shaped into the types below. Add a biome = add an entry to one of those
// files. This file owns only the engine-side types and tunables. Engine: lib/biome/.
import { readEntries } from '../content.ts';
import { dead, living } from '../forest.ts';
import { isGroundSheet } from '../../tiles.ts';
import { TERRAIN } from '../terrain.ts';

// One ground rule of a biome's recipe: `base` fills the biome, `patches` scatter noise blobs, `border`
// grows inward from the biome's edge (`within` tiles, or a [min, max] range wandering along a field).
export interface GroundRule {
  material: string;
  base?: boolean;
  patches?: { scale: number; coverage: number };
  border?: { within: number | [number, number]; scale?: number };
}

// Depth extras (lib/depth/): what a valley's floor may be, by weight, and the stairs' style. Defaults in
// lib/config/depth.ts.
export interface BiomeDepth {
  floors?: { land: number; water: number; void: number };
  stairs?: 'dirt' | 'stone' | 'log';
}

// One props rule of a biome (lib/props/): the world is cut into `block`-tile squares; each square rolls
// `chance` for one prop, picked by weight from `objects` and jittered inside the square.
//   objects   sheet object name → weight; a `*` pattern (`fir-tree-small-*`) shares its weight among
//             the objects it matches
//   block     square size; at least the largest object + 2 * PROPS.ring (blocking) so props never touch
//   on        ground materials it may stand on (default: any land, or any water with `water`)
//   water     stands on water (lily pads) instead of land
//   shore     only within this many tiles of water
//   canCross  may spread into the neighbouring biome's blend band (default true)
// Rules run largest `block` first, so big trees claim their ground before the small stuff.
export interface PropRule {
  objects: Partial<Record<string, number>>;
  block: number;
  chance: number;
  on?: string[];
  water?: boolean;
  shore?: number;
  canCross?: boolean;
}

// A biome's forest (lib/forest/): the world's one forest field, thresholded by each biome's `cover`, grows
// denser from a scattered edge to a solid core. `trees` give the objects (same name / `*` patterns as props
// rules, weighted) that stand at each density tier; `fill` plugs the core's gaps, tallest first.
export type ForestTier = 'edge' | 'mid' | 'core';
export interface ForestRule {
  cover: number; // share of the biome that is forest, 0 … 1
  on?: string[]; // ground materials trees may stand on (default SOIL)
  trees: Record<ForestTier, Partial<Record<string, number>>>;
  fill: Partial<Record<string, number>>;
}

export interface Biome {
  id: string;
  // `mountainous`: how much height the biome gets, 0 flat … 1 mountainous (lib/depth/).
  climate: { temp: number; moisture: number; mountainous: number };
  depth?: BiomeDepth;
  dirt: number;
  riverSource?: Partial<typeof RIVERS>;
  ground: GroundRule[];
  // Object sheets (`<name>.json` served URLs) the biome's props and forest objects live in (lib/props/catalog.ts).
  sheets: string[];
  props?: PropRule[];
  forest?: ForestRule;
}

// One biome as content/data/biomes/*.yaml writes it. Only the fields the generator paints from; the rest
// (nameKey, spawnTables, ambient, weather, effects) are for the game and the content tests.
interface BiomeEntry {
  id: string;
  climate: Biome['climate'];
  dirt: number;
  stairs: NonNullable<BiomeDepth['stairs']>;
  riverSource: boolean;
  ground: GroundRule[];
  sheets: string[];
  props: PropRule[];
  // `growth` + `species` expands to the standard living / dead tiers (lib/config/forest.ts); otherwise
  // the entry gives its own `trees` + `fill`.
  forest: null | ({ cover: number; on?: string[] } & ({ growth: 'living' | 'dead'; species: string[] } | Pick<ForestRule, 'trees' | 'fill'>));
}

// Pending art. Content names the art a biome is meant to have, drawn or not, so content/content.test.ts can
// list what is still missing. A ground material with no sheet in tilesets.json paints as the world's base
// terrain (dirt) until its sheet is drawn and registered; the objects of a missing sheet paint as the
// placeholder tree (lib/props/catalog.ts). Each stand-in is reported once per run.
const pending = new Set<string>();
function painted(material: string, biome: string): string {
  if (isGroundSheet(material)) return material;
  if (!pending.has(material)) {
    pending.add(material);
    console.warn(`pending art: ground '${material}' (${biome}) has no sheet in tilesets.json; painting ${TERRAIN.material}`);
  }
  return TERRAIN.material;
}
const paintedAll = (materials: string[], biome: string): string[] => [...new Set(materials.map((m) => painted(m, biome)))];

function toBiome(entry: BiomeEntry): Biome {
  const { forest } = entry;
  return {
    id: entry.id,
    climate: entry.climate,
    depth: { stairs: entry.stairs },
    dirt: entry.dirt,
    ...(entry.riverSource ? { riverSource: {} } : {}),
    ground: entry.ground.map((rule) => ({ ...rule, material: painted(rule.material, entry.id) })),
    sheets: entry.sheets.filter((url) => url.endsWith('.json')),
    ...(entry.props.length
      ? { props: entry.props.map((rule) => (rule.on ? { ...rule, on: paintedAll(rule.on, entry.id) } : rule)) }
      : {}),
    ...(forest
      ? {
          forest: {
            cover: forest.cover,
            ...(forest.on ? { on: paintedAll(forest.on, entry.id) } : {}),
            ...('growth' in forest
              ? (forest.growth === 'dead' ? dead : living)(forest.species)
              : { trees: forest.trees, fill: forest.fill }),
          },
        }
      : {}),
  };
}

// Every biome, sorted by id. The engine reads BIOMES in order (props claim ground largest block first, ties
// in list order; climate and coverage ties go to the first biome), so the order must come from the content
// itself, never from which file an entry sits in or where: moving an entry between files changes nothing.
const BIOMES: Biome[] = readEntries<BiomeEntry>('biomes')
  .map(toBiome)
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

// Ground materials, bottom → top. A higher material draws its ragged edge over a lower one, and the
// lower one runs on underneath it (so grass meets sand with a grass edge, no dirt seam). Liquids are
// lowest: land always overlaps them, so shores read right. Dirt is the base under everything. Road
// surfaces (lib/roads/) sit on top, so a road's edge always draws over the ground it crosses.
// `lava`, `clay`, `basalt` and `obsidian` are named by content but not drawn yet (see `painted`): they rank
// here so the sheets slot in the moment they are registered.
const MATERIAL_ORDER: string[] = [
  'water', 'swamp-water', 'lava', 'sand', 'gravel', 'bog', 'packed-dirt', 'clay', 'dead-grass', 'grass', 'forest-floor', 'ash', 'rock', 'basalt', 'obsidian', 'snow',
  'dirt-path', 'gravel-path', 'dirt-road', 'dock-plank', 'sidewalk', 'paved-road',
];

// Liquids: a biome's `dirt` share never lands on them.
const LIQUIDS: (string | null)[] = ['water', 'swamp-water', 'lava'];

const WORLD = {
  cellSize: 120, // tiles per Voronoi cell — biome regions come out ~80-180 tiles across
  jitter: 0.8, // how far a cell's point strays from its grid square's center (0..1)
  climateFreq: 1 / 150, // temperature / moisture field scale: lower = neighbouring cells more alike
  // Domain warp: bends the straight Voronoi borders. Total amplitude must stay < 0.3 * cellSize.
  warp: [
    { freq: 1 / 90, amp: 22 }, // large, blobby
    { freq: 1 / 18, amp: 6 }, // small, jagged
  ],
  // Center tiles: plain, or one of the sheet's four texture variants.
  centerVariantChance: 0.3,
};

// Rivers (lib/biome/rivers.ts): every cell of a biome with `riverSource` sends out rivers, as meandering
// polylines from the cell's center, in the same warped space as the biomes. Tiles unless noted.
const RIVERS = {
  material: 'water',
  riversPerLake: [1, 3],
  wideChance: 0.3, // share of rivers that are wide; the rest are streams
  streamWidth: [1.5, 3],
  wideWidth: [5, 8],
  length: [40, 120], // beyond `reach`: the river proper, past its source's shore
  reach: 60, // tiles walked from the source's center before `length` counts — roughly to the shore
  stepLen: 3, // polyline step
  maxDev: 0.9, // radians a river may swing off its starting heading — meanders, never spirals back
  turnFreq: 0.12, // how fast it swings, per step
  taper: 0.5, // width lost by the far end (widest at the lake)
  minWidth: 1.5, // ≥ 1.5 keeps water 4-connected at any angle
  branchChance: 0.4,
  maxBranchDepth: 1,
  branchAngle: [0.45, 0.9], // radians off the parent's heading
  branchLenScale: 0.6,
  branchWidthScale: 0.6,
  bankAmp: 0.5, // ± tiles of bank wobble; must stay < minWidth / 2
  bankFreq: 0.35,
  bucketSize: 16, // spatial index cell, tiles
  // Sandy banks along some stretches: where a slow field along the river passes 1 - coverage, a strip
  // up to `width` tiles wide (fading in and out) runs beside the water. Never on water or the lake.
  banks: { material: 'sand', coverage: 0.25, width: [0.5, 2], scale: 30 },
};

export { BIOMES, MATERIAL_ORDER, LIQUIDS, WORLD, RIVERS };
