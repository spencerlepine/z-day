# Biome Generation Spec: Voronoi Cells + Domain Warp + Climate Lookup

**Audience:** AI coding agents. Read the existing map generator first. Integrate with its conventions (naming, tile ids, JSON schema, build/run scripts). Do not rewrite it.

## Goal
Replace the all-dirt world with seed-based biomes. Each tile gets exactly one biome, which picks its **ground tile**. **Props** (trees, rocks, bushes) blend across biome borders probabilistically. Ground tiles never blend.

## Hard constraints
- Node.js + TypeScript (strict). **Zero dependencies.** No `Math.random()`, no `Date`.
- **Pure function of `(seed, x, y)`.** Any tile must be computable independently and in any order, and identical across runs and machines. No running RNG streams. Every random roll is `hash(seed, x, y, salt)`.
- Biomes are **data-driven**: adding a biome means adding one table entry, with no code changes.
- Generator output is still the world `.json`. Extend the existing schema; don't break existing fields.

## Algorithm (per tile `x, y`)

**1. Hashing.** Convert the seed (number or string) to uint32 (FNV-1a for strings). Implement `hash32(seed, a, b, salt): uint32` using `Math.imul` and a murmur3-style finalizer, plus `hash01(...) = hash32(...) / 2**32`. Use named salt constants (`SALT_WARP_X`, `SALT_CELL_JX`, `SALT_TEMP`, `SALT_BLEND`, `SALT_PROP_PRESENT`, `SALT_PROP_KIND`, ...) so streams never collide.

**2. Noise.** Write `valueNoise2(seed, salt, x, y)`: hash the 4 lattice corners to [0,1), then bilinear interpolation with smoothstep fade. Write `fbm2(seed, salt, x, y, octaves, lacunarity=2, gain=0.5)`, normalized to [0,1).

**3. Domain warp.** Before any cell lookup, offset the sample point:
`wx = x + (fbm(SALT_WARP_X, x*warpFreq, y*warpFreq) - 0.5) * 2 * warpAmp`, and the same for `wy` with `SALT_WARP_Y`.
Use two layers: a large low-frequency warp (blobby shapes) plus a small high-frequency warp (jagged edges). Keep total amplitude below `0.3 * cellSize` so cells don't tear.

**4. Jittered-grid Voronoi (no point lists).** Divide the plane into `cellSize`-tile grid cells. Each grid cell `(cx, cy)` owns one feature point at `(cx + jx, cy + jy) * cellSize`, where `jx, jy = 0.5 ± jitter/2` come from `hash01`. For a warped point, check the 3x3 neighborhood of grid cells. The nearest feature point gives `ownCell`. Memoize per-cell data in a `Map<string, Cell>`.

**5. Cell biome via climate (Whittaker-style).** At the cell's feature point, sample two very low-frequency fbm fields: `temperature` and `moisture` (both [0,1]). The cell's biome is the entry in `BIOMES` whose `(temp, moisture)` center is nearest in that 2D space. Neighboring cells therefore tend to be climatically plausible neighbors. Adjacent cells that resolve to the same biome merge naturally.

**6. Ground tile.** `biome = ownCell.biome`; `ground = biome.groundTileId`. Optionally pick a ground variant via `hash32(..., SALT_GROUND_VAR)`.

**7. Border distance (for prop blending).** For every candidate cell `j` in the 3x3 set whose biome differs from `ownCell`'s biome, compute the distance from the warped point `q` to the Voronoi bisector with the own point `p1`:
`d_j = (|q - pj|^2 - |q - p1|^2) / (2 * |pj - p1|)`
`borderDist = min(d_j)` and `neighborBiome` = the biome of the argmin. If no different-biome candidate exists, `borderDist = Infinity` and no blending happens. Constraint: `blendWidth <= 0.25 * cellSize`, so the 3x3 search is sufficient.

**8. Prop placement with blend.**
```
pOther = 0.5 * (1 - smoothstep(0, blendWidth, borderDist))   // 0.5 at the border, 0 at blendWidth
propBiome = hash01(SALT_BLEND) < pOther ? neighborBiome : ownBiome
if hash01(SALT_PROP_PRESENT) < propBiome.propDensity:
    kind = weightedPick(propBiome.props, hash01(SALT_PROP_KIND))
    if propBiome !== ownBiome and !kind.canCross: skip   // e.g. swamp reeds don't cross
    emit prop (max one per tile; skip if the ground tile is non-walkable/blocked per existing rules)
```

## Types (adapt names to the codebase)
```ts
interface PropDef { id: string; weight: number; canCross: boolean }
interface BiomeDef {
  id: string; groundTileId: number;
  temp: number; moisture: number;      // climate-space center, 0..1
  propDensity: number;                 // 0..1 chance per tile
  props: PropDef[];
}
interface BiomeConfig {
  seed: number | string;
  cellSize: number;      // default 48 (tiles)
  jitter: number;        // default 0.8
  warpFreq: number;      // default 1/24
  warpAmp: number;       // default 0.25 * cellSize, split across both layers
  climateFreq: number;   // default 1/(cellSize * 4)
  blendWidth: number;    // default 8, must be <= 0.25 * cellSize
}
interface BiomeSample { biomeIndex: number; groundTileId: number; borderDist: number; neighborBiomeIndex: number | null }
export function sampleBiome(cfg: BiomeConfig, x: number, y: number): BiomeSample
export function samplePropAt(cfg: BiomeConfig, x: number, y: number): PropDef | null
```
All tuning values above are starting points. Expose them in config, not as magic numbers.

## Module layout
- `biomes/hash.ts` (hash32, hash01, seed conversion)
- `biomes/noise.ts` (valueNoise2, fbm2, smoothstep)
- `biomes/voronoi.ts` (cell lookup, border distance, cell cache)
- `biomes/biomes.ts` (BIOMES table, climate-to-biome)
- `biomes/index.ts` (`sampleBiome`, `samplePropAt`)
- Wire into the existing world generator: replace the all-dirt fill with `sampleBiome(...).groundTileId`, then add a prop pass.

## JSON output
Keep the existing fields. Add: `meta.seed`, `meta.biomes` (`[{index, id}]`), a per-tile biome index layer (same shape as the existing ground layer), and `props: [{x, y, id}]`. Follow whatever layer format the generator already uses (row-major array vs nested).

## Acceptance tests (write these)
1. **Determinism:** the same seed produces byte-identical JSON across two runs. Different seeds produce different maps.
2. **Order independence:** `sampleBiome(x, y)` returns the same result whether called in row order, reverse order, or randomly.
3. **Coverage:** on a 512x512 map, every biome in `BIOMES` appears at least once for several seeds, and no single biome exceeds ~60% of tiles. Print the distribution.
4. **Blend:** every prop whose biome differs from its tile's ground biome lies within `blendWidth` of a border. Prop mix near a border is roughly 50/50 and decays to 0% at `blendWidth`.
5. **Shape:** render a debug PNG or ASCII map per seed and eyeball it for straight, crystal-like borders (increase warp) or tiny fragments (increase `cellSize`).

## Pitfalls
- Don't use a per-tile RNG stream or `Math.random`. It breaks order independence.
- Don't blend ground tiles. Only props blend.
- Don't build a global list of points. Use the jittered grid so any region can be generated on demand.
- Cache per-cell climate and biome lookups. Without the cache, each tile re-samples noise 9 times.
- Measure border distance in warped space. That's intentional, and the small distortion is acceptable.