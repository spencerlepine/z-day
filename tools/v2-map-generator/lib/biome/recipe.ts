// A biome's ground recipe (content/data/biomes/*.yaml) → the material at one tile. Rules apply in order,
// later over earlier; dirt patches go last, on land only. Every roll is positional, salted by biome + material.
import { noise } from './noise.ts';
import { LIQUIDS } from '../config/biomes/index.ts';
import type { Biome, GroundRule } from '../config/biomes/index.ts';
import type { Noise } from './noise.ts';

type CompiledRule = GroundRule & { n: Noise; reach: Noise };

const PATCH_OCTAVES = 2; // few octaves keep patches smooth, whole blobs rather than chips
const DIRT_SCALE = 28;
const WOBBLE = 4; // ± tiles a `border` rule's edge wanders, so shores aren't perfect rings

// A `border` rule's reach at (x, y): fixed, or for `within: [min, max]` wandering between the two along
// a slow field (~`scale` tiles per swing).
function borderWithin(rule: CompiledRule, x: number, y: number): number {
  const { within, scale = 40 } = rule.border!;
  if (!Array.isArray(within)) return within;
  return within[0] + (within[1] - within[0]) * rule.reach.field(x, y, scale);
}

// Each biome's rules, with their noise fields resolved once.
const compiled = new Map<Biome, { rules: CompiledRule[]; dirt: Noise }>();
function compile(biome: Biome) {
  if (!compiled.has(biome)) {
    const rules = biome.ground.map((rule) => ({
      ...rule,
      n: noise(`biome:${biome.id}:${rule.material}`, rule.patches ? PATCH_OCTAVES : undefined),
      reach: noise(`biome:${biome.id}:${rule.material}:reach`, 3),
    }));
    compiled.set(biome, { rules, dirt: noise(`biome:${biome.id}:dirt`, PATCH_OCTAVES) });
  }
  return compiled.get(biome)!;
}

function groundAt(biome: Biome, x: number, y: number, borderDist: number): string | null {
  const { rules, dirt } = compile(biome);
  let material: string | null = null;
  for (const rule of rules) {
    if (rule.base) material = rule.material;
    else if (rule.patches && rule.n.field(x, y, rule.patches.scale) > 1 - rule.patches.coverage) material = rule.material;
    else if (rule.border && borderDist < borderWithin(rule, x, y) + (rule.n.field(x, y, 12) - 0.5) * 2 * WOBBLE) material = rule.material;
  }
  if (biome.dirt && !LIQUIDS.includes(material) && dirt.field(x, y, DIRT_SCALE) > 1 - biome.dirt) material = 'dirt';
  return material;
}

export { groundAt };
