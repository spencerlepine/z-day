# Roofs to draw
Status: [TODO] | [IN-PROGRESS] | [PENDING-APPROVAL] | [DONE] | [DEFERRED]

Tool: `tools/outdoor-building-generator` (README "Roofs", "Overlays"). New demo models go in
`models/roofs2/` (shapes) and `models/roof-accessories/` (accessories). Every existing model must stay
pixel-identical (regression: `tmp/regen.sh` + `tmp/diff.py` against `tmp/output-baseline/`).

Accessories are `features` entries in block-local roof px, like `chimney`: `{type: <kind>, block, x, y, ...}`.
On a flat roof they stand on the deck; on a pitched roof they start on the slope under them.

## Existing (baseline, must stay pixel-identical)
- [DONE] flat parapet (`roof_tar`, `roof_gravel`): parapet ring, fascia, recessed deck, shared ring across blocks
- [DONE] gable (ridge x / y), hip, shed (lean-to), quonset; `shingles`, `tin`, `sod`, `roof_logs` patterns, `crease`
- [DONE] roof features: `chimney`, `roof_moss`, `roof_hole` (beams, slabs, debris), `rim_bite`, `char`; condition recipes
- [DONE] `parts` boxes (ad-hoc AC unit / hatch / skylight / stovepipe stand-ins on the box family)

## Chunk 1: flat-roof equipment
- [DONE] `ac_unit`: boxy condenser, fan grille on top, louvred south face; `w d h`. Stores, offices, clinic, police, motel
- [DONE] `vent_fan`: low square housing with a round fan grille (ref roof-fan-and-moss). Warehouses, diner, stores
- [DONE] `turbine_vent`: small whirlybird (stub + ribbed cap). Warehouses, garages, barracks; also pitched roofs
- [DONE] `roof_hatch`: raised curb + lid, `open: true` shows the dark shaft. Any flat roof
- [DONE] `vent_pipe`: thin pipe + cap, `h`; on flat or pitched roofs (plumbing stack). Houses, everything
- [DONE] `skylight`: curb with a glass pane (or `broken`). Stores, clinic, greenhouse-ish

## Chunk 2: flat-roof surface clutter + condition scatter
- [DONE] `roof_rocks`: a few lumpy stones / ballast heaps (ref roof-rocks), `count`, area `x y w d`
- [DONE] `puddle`: dark wet patch on the deck (decal, ragged blotch)
- [DONE] `moss_patch`: local moss blotch on any roof, `x y w d` (the existing `roof_moss` stays the whole-roof version)
- [DONE] `stain`: water stain / tar patch decal (darken), `x y w d`
- [DONE] `scrap_sheet`: a loose sheet of tin / plywood lying on the roof, slightly tilted
- [DONE] `roof_scatter`: opt-in generator `{type: roof_scatter, kinds: [...], count, seed}` that places the above by seed,
  and a `conditions: [...]` filter on any feature so a model can add clutter only to e.g. abandoned variants
  (existing recipes untouched, so existing condition art stays identical)

## Chunk 3: rooftop kit
- [DONE] `satellite_dish`: dish on a post, tilted south-ish. Houses, trailers, radio shack
- [DONE] `water_tank`: stub tank on legs (cut short, fits the h3 cap). Downtown, industrial
- [DONE] `solar_panel`: tilted panel row (dark glass grid), `broken`. Survivor-fortified, ranger station
- [DONE] `antenna`: mast + crossbars stub. Radio shack, police station

## Chunk 4: pitched shapes A (planes only)
- [DONE] steep / shallow pitch demos (`pitch: 1.4` chapel, `pitch: 0.3` shed/warehouse): check the north slope vanishes past 1.0
- [DONE] `saltbox`: asymmetric gable, `ridge_at` (0..1 across the span) or `pitch2` for the back slope. Farmhouses
- [DONE] `gambrel`: barn roof, steep lower slopes + shallow upper (`knee` = lower slopes' share of each half span, `pitch_low` <= 1.4, `pitch`). Barn
- [DONE] `mansard`: steep lower hip on all four sides + flat (or shallow hip) cap. Downtown, police station, motel office

## Chunk 5: rounded
- [DONE] `barrel`: arched roof on top of walls (`rise` px, `facets`), ends are walls with a curved barge. Hangars, warehouse, arched barn

## Chunk 6: joins
- [DONE] cross-gable / valley: `extend: {north|south|east|west: px}` pushes a block's roof into its neighbour so two
  gables meet in a valley (L / T houses, house + garage). Also hip-into-gable
- [DONE] `dormer`: small gable box on a south slope (ridge x) with a window, `x y w h pitch window`. 2-storey houses, church

## Chunk 7: church (approved unsupervised: user asked to run 7-9 without check-ins)
- [DONE] `spire` roof type: pyramid on a tower block, `sides: 4|8`, `height` px, `cut` px = a snapped-off hollow stub;
  spire solids are `smooth` (no inner lines down steep faces). Demo `roofs2/church` (4x6: `h2` nave, steep gable,
  `h3` front tower + spire), `roofs2/ruined-steeple` (2x2 tower, octagonal stub)
- [DONE] window state `louvred` (belfry openings)

## Chunk 8: canopy
- [DONE] `kind: canopy` block: flat slab on posts (`thick`, `post`, `inset`, `posts_x`, `top`/`fascia`/`stripe` mats),
  open underneath with its shadow on the ground, roof features stand on it. Demos `canopies/gas-canopy` (6x4),
  `canopies/gas-station` (kiosk + canopy), `canopies/carport` (rusted tin, 6 posts)
- [DEFERRED] posts-only collider for canopies (sheet metadata; the block rect still collides)

## Chunk 9: ruins
- [DONE] `ruin_edge`: corner (`ne nw se sw`) or side break stepping down storeys (`levels`), slab ledges with holes,
  dark inside, ragged bites, rebar, rubble; `concrete` wall material (formwork). Demos `ruins/shelled-block`,
  `ruins/broken-front`, `ruins/corner-west`
- [DEFERRED] slab ledges on pitched-roof ruins; the flat "just foundations" ruin (`h1`, walkable inside) is a model task
