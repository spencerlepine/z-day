# COMPLETE-A-BIOME: finish ONE biome's terrain + props

You are a coding agent completing ONE named biome of the Z-Day overworld. The user names it (e.g.
"finish implementing the badlands") and its art is already drawn and shipped. Every biome is already
registered and generating with placeholder ground (usually dirt) and no props — your job is to swap in
the real art: ground tiles, ledges, and prop objects. Do not draw art.

## Inputs you get

- The biome name — find its entry (and any **PENDING ART** note) in
  `/home/spenlep/workplace/z-day/.dev/TODO-BIOME.md`.
- The shipped art:
  - Ground sheets: `/home/spenlep/workplace/z-day/content/art-v2/world/tilesets.json`
    (firstgids live here — the generator reads this registry, never hardcodes gids).
  - Ledge/cliff/shore sets: keys files in `/home/spenlep/workplace/z-day/.claude/tools/art/world/terrain/ledges/outdoor/`
    (`ledges.keys.json`, `water-ledges.keys.json`, `void-ledges.keys.json`) + the matching sheets in
    `/home/spenlep/workplace/z-day/content/art-v2/world/shared/cliffs-ledges/` (`ledges-*`, etc).
  - Prop sheets: `/home/spenlep/workplace/z-day/content/art-v2/world/` (`indoor/props`, `outdoor/structures/props`, `outdoor/biome/props`, ...)
    (per-object footprints and gids are in the JSON — read them, never hardcode).

## The tool

`/home/spenlep/workplace/z-day/tools/v2-map-generator` — read its `README.md` and
`/home/spenlep/workplace/z-day/MAP-V2-BIOMES-DESIGN.md` first. A biome is pure data; finishing one is
normally a config-only change:

1. **The biome file** — `/home/spenlep/workplace/z-day/tools/v2-map-generator/lib/config/biomes/<id>.ts`.
   Replace the placeholder `ground` recipe with the real materials (`base` fill, `patches`, `border`
   rules — copy the idiom from `lake.ts` / `ashland.ts`), and add its `props` table (copy `taiga.ts` /
   `scrubland.ts`). Delete the file's `TODO(art)` comment.
2. **Material order** — new ground materials go into `MATERIAL_ORDER` in
   `/home/spenlep/workplace/z-day/tools/v2-map-generator/lib/config/biomes/index.ts`, at the right
   layer (a higher material draws its ragged edge OVER a lower one; liquids lowest, snow near the top).
3. **Ledge mapping** — if the ground material's name differs from its ledge family, map it in
   `DEPTH.art.ledgeMaterial` in
   `/home/spenlep/workplace/z-day/tools/v2-map-generator/lib/config/depth.ts` (e.g. `bog: 'mud'`).
4. **Prop sheets** — a brand-new sheet must be listed in `PROPS.sheets` in
   `/home/spenlep/workplace/z-day/tools/v2-map-generator/lib/config/props.ts`. Prop rule syntax
   (weights, `block` sizing, `on` materials, `shore`, `water`, `canCross`) is documented on `PropRule`
   in `lib/config/biomes/index.ts`; a rule's `block` must be ≥ the biggest object footprint + 2.

## Rules

- **Probe ledge coverage before trusting it.** Ledge pieces are cut from fixed shape families; not
  every material has every piece (e.g. `snow`/`ash` have ledges but NO water/void pond-shore sets —
  the depth painter then swaps another ground under the art). Check the material appears in all three
  keys files; if a set is missing, say so in `.dev/TODO-BIOME.md` rather than shipping ugly fallbacks.
- **Deterministic only.** All randomness through `hashAt`/`seeded` from
  `/home/spenlep/workplace/z-day/tools/v2-map-generator/lib/random.ts`; `Math.random`/`Date` are
  lint errors. Same seed ⇒ byte-identical maps.
- **Every biome must still appear.** The coverage pass + the check in `index.ts` guarantee at least one
  cell per biome; if generation throws "biomes missing", your climate edits collided — adjust the
  biome's `climate.temp/moisture` so it keeps a distinct spot in climate space.
- **Match the codebase.** Pure-data biome files, existing comment style, minimal comments.

## Verify (all must pass)

```bash
cd /home/spenlep/workplace/z-day/tools/v2-map-generator
npm run release        # lint + typecheck + regen + verify-maps (~5 min)
```

- Check the `biomes:` share line in the output (the biome appears, sane %) and the `props:` counts.
- Run `npm run regen:maps` twice; output must be byte-identical.
- Find a dense patch of the biome and LOOK at it with
  `npm run render:crop -- <x> <y> 80 60` — ground edges, cliffs/ledges, props, and a biome border
  (prop blend) all read right at 1x and zoomed.
- Flip the biome's entry in `/home/spenlep/workplace/z-day/.dev/TODO-BIOME.md` from **PENDING ART** to
  done, noting anything still missing.
