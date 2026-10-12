// Where props go. Every biome's `props` rules (lib/config/biomes/) run over a grid of `block`-tile squares;
// a square rolls `chance` for one prop, jittered inside it. All positional (`hashAt`), so a prop is a pure
// function of its square — no stream, any region on its own.
//
// Blend (MAP-V2-BIOMES-DESIGN.md §8): the prop's biome is its tile's own, or — with probability up to 0.5
// at a border, fading to 0 over PROPS.blendWidth — the neighbouring biome's. Ground never blends, only props.
import { hashAt, saltId } from '../random.ts';
import { sampleBiome } from '../biome/voronoi.ts';
import { smoothstep } from '../biome/noise.ts';
import { dilate } from '../depth/morph.ts';
import { KIND } from '../roads/walk.ts';
import type { Walk } from '../roads/walk.ts';
import { BIOMES, LIQUIDS, WORLD } from '../config/biomes/index.ts';
import type { PropRule } from '../config/biomes/index.ts';
import { PROPS } from '../config/props.ts';
import { matching } from './catalog.ts';
import type { PropObject } from './catalog.ts';
import type { Grid } from '../types.ts';

export interface Placed {
  obj: PropObject;
  x: number; // grid-local top-left cell
  y: number;
  biome: string; // the biome whose table placed it
  crossed: boolean; // from the neighbouring biome's table
  borderDist: number;
}

interface Compiled {
  biome: string;
  rule: PropRule;
  picks: { obj: PropObject; weight: number }[];
  total: number;
  salt: Record<'present' | 'kind' | 'jx' | 'jy' | 'blend', number>;
}

// Every rule of every biome, its objects resolved, largest block first (stable: config order within).
function compile(): Compiled[] {
  const out: Compiled[] = [];
  for (const biome of BIOMES) {
    (biome.props ?? []).forEach((rule, i) => {
      const picks = Object.entries(rule.objects).flatMap(([pattern, weight]) => {
        const found = matching(pattern);
        return found.map((obj) => ({ obj, weight: (weight ?? 0) / found.length }));
      });
      for (const { obj } of picks) {
        const need = (obj.blocking ? 2 * PROPS.ring : 0) + Math.max(obj.w, obj.h);
        if (rule.block < need) throw new Error(`props: ${biome.id} rule ${i}: block ${rule.block} < ${need} for ${obj.name}`);
      }
      const s = (k: string) => saltId(`props:${biome.id}:${i}:${k}`);
      out.push({ biome: biome.id, rule, picks, total: picks.reduce((sum, p) => sum + p.weight, 0), salt: { present: s('present'), kind: s('kind'), jx: s('jx'), jy: s('jy'), blend: s('blend') } });
    });
  }
  return out.sort((a, b) => b.rule.block - a.rule.block);
}

export interface Inputs {
  grid: Grid;
  walk: Walk;
  materials: string[]; // per tile, the ground material (roads/walk.ts materialsOf)
  objects: number[]; // the grid's `objects` and `ground-decor` layers: ledge / cliff art, stairs
  decor: number[];
  reserved: number[]; // roads' keep-clear mask
  taken?: Uint8Array; // cells the forests (lib/forest/) already hold, and their colliders
  blocked?: Uint8Array;
}

function placeProps(inp: Inputs): Placed[] {
  const { grid, walk, materials, objects, decor, reserved } = inp;
  const { width: w, height: h } = grid;
  if (PROPS.blendWidth > 0.25 * WORLD.cellSize) throw new Error('props: blendWidth must be <= 0.25 * WORLD.cellSize');
  const nearStair = dilate(walk.stair, w, h, PROPS.stairClear);
  const water = Uint8Array.from(walk.kind, (k) => (k === KIND.water ? 1 : 0));
  const nearWater = new Map<number, Uint8Array>();
  const near = (r: number) => nearWater.get(r) ?? nearWater.set(r, dilate(water, w, h, r)).get(r)!;

  const taken = inp.taken ?? new Uint8Array(w * h); // any prop
  const blocked = inp.blocked ?? new Uint8Array(w * h); // a blocking prop
  const placed: Placed[] = [];

  // Whether `obj` fits with its top-left at grid cell (gx, gy).
  const fits = (c: Compiled, obj: PropObject, gx: number, gy: number): boolean => {
    const { rule } = c;
    const want = rule.water ? KIND.water : KIND.land;
    const shore = rule.shore ? near(rule.shore) : null;
    let level: number | null = null;
    for (const { dx, dy } of obj.cells) {
      const x = gx + dx;
      const y = gy + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) return false;
      const i = y * w + x;
      if (walk.kind[i] !== want || nearStair[i] || objects[i] || decor[i] || reserved[i] || taken[i]) return false;
      if (rule.on && !rule.on.includes(materials[i]!)) return false;
      if (shore && !shore[i]) return false;
      if (rule.water && !LIQUIDS.includes(materials[i]!)) return false;
      if (level !== null && walk.level[i] !== level) return false;
      level = walk.level[i]!;
      if (obj.blocking) {
        for (let ry = -PROPS.ring; ry <= PROPS.ring; ry++) {
          for (let rx = -PROPS.ring; rx <= PROPS.ring; rx++) {
            if (blocked[(y + ry) * w + x + rx] && x + rx >= 0 && y + ry >= 0 && x + rx < w && y + ry < h) return false;
          }
        }
      }
    }
    return true;
  };

  for (const c of compile()) {
    const { rule, salt } = c;
    for (let by = Math.floor(grid.y / rule.block); by <= Math.floor((grid.y + h - 1) / rule.block); by++) {
      for (let bx = Math.floor(grid.x / rule.block); bx <= Math.floor((grid.x + w - 1) / rule.block); bx++) {
        if (hashAt(salt.present, bx, by) >= rule.chance) continue;
        let roll = hashAt(salt.kind, bx, by) * c.total;
        const obj = (c.picks.find((p) => (roll -= p.weight) < 0) ?? c.picks.at(-1)!).obj;
        const margin = obj.blocking ? PROPS.ring : 0;
        const wx = bx * rule.block + margin + Math.floor(hashAt(salt.jx, bx, by) * (rule.block - obj.w - 2 * margin + 1));
        const wy = by * rule.block + margin + Math.floor(hashAt(salt.jy, bx, by) * (rule.block - obj.h - 2 * margin + 1));

        // Whose table decides: sampled at the prop's foot.
        const s = sampleBiome(wx + Math.floor(obj.w / 2), wy + obj.h - 1);
        const pOther = s.neighbor ? 0.5 * (1 - smoothstep(Math.min(1, Math.max(0, s.borderDist / PROPS.blendWidth)))) : 0;
        const crossed = hashAt(salt.blend, bx, by) < pOther;
        if ((crossed ? s.neighbor!.id : s.biome.id) !== c.biome) continue;
        if (crossed && rule.canCross === false) continue;

        const gx = wx - grid.x;
        const gy = wy - grid.y;
        if (!fits(c, obj, gx, gy)) continue;
        for (const { dx, dy } of obj.cells) {
          const i = (gy + dy) * w + gx + dx;
          taken[i] = 1;
          if (obj.blocking) blocked[i] = 1;
        }
        placed.push({ obj, x: gx, y: gy, biome: c.biome, crossed, borderDist: s.borderDist });
      }
    }
  }
  return placed;
}

export { placeProps };
