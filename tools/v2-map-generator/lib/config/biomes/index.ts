// Biomes: the world's natural terrain, an endless pure function of (WORLD_SEED, x, y). They ignore the
// areas entirely — areas are cut out of the biome map afterwards, and only the world window is sampled.
//
// Each biome is one file in this folder (pure data: where it sits in climate space, how much dirt shows,
// its ground recipe — later its props and buildings). Add a biome = add a file + list it below.
// Engine: lib/biome/.

import plains from './plains.ts';
import desert from './desert.ts';
import lake from './lake.ts';
import forest from './forest.ts';
import swamp from './swamp.ts';
import mangrove from './mangrove.ts';
import ocean from './ocean.ts';
import stone from './stone.ts';
import deepMountain from './deep-mountain.ts';
import rockySnow from './rocky-snow.ts';
import tundra from './tundra.ts';
import mountainPass from './mountain-pass.ts';
import badlands from './badlands.ts';
import savanna from './savanna.ts';
import scrubland from './scrubland.ts';
import basalt from './basalt.ts';
import volcano from './volcano.ts';
import ashland from './ashland.ts';
import meadow from './meadow.ts';
import autumnWood from './autumn-wood.ts';
import denseForest from './dense-forest.ts';
import taiga from './taiga.ts';
import pineBarrens from './pine-barrens.ts';
import deadForest from './dead-forest.ts';
import urban from './urban.ts';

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
  props?: PropRule[];
  forest?: ForestRule;
}

const BIOMES: Biome[] = [
  plains, desert, lake, forest, swamp,
  mangrove, ocean, stone, deepMountain, rockySnow, tundra, mountainPass,
  badlands, savanna, scrubland, basalt, volcano, ashland,
  meadow, autumnWood, denseForest, taiga, pineBarrens, deadForest, urban,
];

// Ground materials, bottom → top. A higher material draws its ragged edge over a lower one, and the
// lower one runs on underneath it (so grass meets sand with a grass edge, no dirt seam). Liquids are
// lowest: land always overlaps them, so shores read right. Dirt is the base under everything. Road
// surfaces (lib/roads/) sit on top, so a road's edge always draws over the ground it crosses.
const MATERIAL_ORDER: string[] = [
  'water', 'swamp-water', 'sand', 'gravel', 'bog', 'packed-dirt', 'dead-grass', 'grass', 'forest-floor', 'ash', 'rock', 'snow',
  'dirt-path', 'gravel-path', 'dirt-road', 'dock-plank', 'sidewalk', 'paved-road',
];

// Liquids: a biome's `dirt` share never lands on them.
const LIQUIDS: (string | null)[] = ['water', 'swamp-water'];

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
