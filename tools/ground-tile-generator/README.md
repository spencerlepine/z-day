# Ground tiles

```bash
cd tools/ground-tile-generator/ && python3 generate-ground-tiles.py
```

Writes one sheet per terrain to `src/assets/sprites/tiles/ground/16x16-<name>.png`:

- **Rows 0-2** — the 15-tile edge sheet, recolored from `template-grayscale-16x16.png`. Every tile,
  the centre included, is one flat color.
- **Row 3** — the centre tile four more times, each with a texture variant drawn
  over it. The map generator picks plain-or-variant per tile at build time
  (`CONFIG.groundVariants` in `tools/seed-map-generator/generate-maps.mjs`).

The variant art is stand-alone, one transparent 64×16 strip of four overlays per terrain in
`variants/<name>-variants.png`. The script draws a strip from `VARIANTS` only when it is missing,
so **hand-edit the strip PNGs freely** — rerunning just composites them. To throw an edit away and
redraw from `VARIANTS`:

```bash
python3 generate-ground-tiles.py --redraw-variants            # every terrain
python3 generate-ground-tiles.py --redraw-variants sand grass # just these
```

**Animated variants.** A variant written as `{"frames": n, "ops": [...]}` animates — water's #3
(swaying ripples) and #4 (glints fading in turn) do. Its frames get a second hand-editable strip,
`variants/<name>-frames.png` (one row per animated variant, one 16×16 overlay per frame), and
the tool ships them as `16x16-<name>-frames.png` and writes the sheet's `animations` block into
`tilesets.json` (gid → frame indices, `FRAME_DURATION` seconds each). Frame 0 is what row 3
holds, so a map stores one gid either way; for an animated slot the frames strip wins over the
variants strip. A looping motion should come back to where it started — `ripples` sways
0, 1, 2, 1 rather than drifting, so the last frame meets the first with no jump.

Keep a 1px transparent margin round each overlay: a feature touching the tile's edge is cut off
where a plain tile sits beside it.

**Indoor floors** (the shared house set: `wood-plank`, `carpet-beige`, `linoleum`, `bath-tile`, rugs
`rug-red` / `rug-blue`, decals `floor-stains`; the earthen `packed-dirt` + decals `floor-litter` for cellars/sheds/shanties, with the scrap shanty's plywood-sheet patch `rug-plywood` (a RECTS rug); the trailer's `linoleum-faux-wood`,
`carpet-thin` + decals `floor-rust` — rusted-through holes drawn by the `hole` op, visual only; the shared rustic set — `rustic-plank`, braided rug
`rug-braided`, decals `cabin-floor-decals` with the 3x2 `bear_skin`; the garage / vehicle-bay decals `floor-garage` on `concrete-floor` —
oil, tire marks, a drain drawn by the `grate` op, the 2x2 `oil_slick`, 1x3 `paint_line` / `paint_line_worn` laid by `lines`, and the auto shop's 1x3 covered service pit `service_pit` / `service_pit_open` (grate slid off, ladder showing; visual only) on its own stamp sheet `floor-garage-pit`, with the motor pool's 3x1 east-west trench drain `trench_drain_ew` / `trench_drain_ew_clogged` (silted, a bar bent loose) laid by `lines`; the shared commercial vinyl `vinyl-checker` / `vinyl-plain` + decals
`storefront-floor-decals` — shop debris and the 3x1 entry mats `doormat` / `doormat_worn` / `doormat_red` laid by `doormat`, the gun shop's 3x1 rubber `counter_mat` / `counter_mat_worn` laid in front of the counter by `fronting`, shell casings and spilled ammo; the ugly patterned motel carpets `carpet-motel-burgundy` /
`carpet-motel-brown`, cigarette burns in their variants; the government-green sheet linoleum `linoleum-green` for the ranger station office and institutional rooms; the shared irregular `stone-flag` floor (the `flags` pattern op: nearest-seed slabs with mortar joints; church, mausoleum / crypt) + decals `church-floor-decals` (the 1x3 red aisle `runner` / `runner_worn` / `runner_torn` laid by `runner`, wax, hymnal pages, stained-glass shards, blood, the 2x2 `blood_circle`), and the mausoleum's own `crypt-floor-decals` (cobwebs drawn by `lattice` — which takes an `alpha` — dust drifts and footprints, rat droppings, dried flowers, a wilted wreath, bones, a skull, ribs, lid chips, coffin splinters, the 2x2 `bone_pile`); the shared wet-dock set — gappy `dock-plank` (water dark in the board gaps, a missing-board variant) + decals `dock-floor-decals` (rot holes, fish, bait, the 2x1 `dock_edge` lip laid by `liquidEdge` along the boathouse slip); the diner's black-and-white `diner-checker`, the shared greasy quarry tile
`kitchen-tile-greasy` (floor drain in variant #3 — keep its weight low; diner kitchen, mess hall), the walk-in's frosted diamond plate `freezer-floor`
+ decals `diner-floor-decals` — spills, smashed plates, rotting food, frost / ice, blood drag; the shared pea-gravel walkway `gravel-floor` + decals
`greenhouse-floor-decals` — pane glass, weeds, potting soil, pot shards, the 2x2 `fallen_pane` / `weed_overgrowth` laid by `stamps`; THE shared military set — grey sealed `concrete-military` (expansion-joint variant), olive-drab VCT
`linoleum-olive` + decals `military-floor-decals` — the yellow painted center line as 1x3 `center_line` and 3x1 `center_line_ew` (+ `_worn`) laid by `lines`, boots, brass, dog tags, paperwork, MRE wrappers, blood; the radio shack's bundled cable runs 1x3 `cable_run` / 3x1 `cable_run_ew` (+ `_taped`, silver-taped) laid by `lines`, coils, bends, a floor junction box, a cut cable; THE shared medical set — dirty white / grey 8px checker `medical-tile`, its olive-checkered military twin `medical-tile-olive` + decals `medical-floor-decals` — the blue wayfinding stripe 1x3 `direction_stripe` / 3x1 `direction_stripe_ew` (+ `_worn`) and red-and-white 3x1 `quarantine_tape_ew` laid by `lines`, the 2x1 `blood_trail` by `stamps`, chemical spill, bloody boot prints, clipboard, swabs, biohazard bag, a round floor drain; the warehouse's decals `warehouse-floor-decals` — 3x1 east-west safety-yellow `aisle_line_ew` and yellow/black `hazard_stripe_ew` (+ `_worn`) laid by `lines`, the 2x2 `pallet_ghost` footprint laid by `stamps`, pallet shadows, forklift tracks, shrink wrap, broken pallet boards; the shared utility decals `utility-floor-decals` (pump house / substation, power plant, sewer maintenance, bunker generator room) — sealed round / square hatches and the 2x2 `maintenance_hatch` laid by `stamps` (visual only, no ladder down), pipe stubs, a floor conduit, a sump grate, puddles and leaks, scorch marks, a hose, tools — its machined pieces drawn by the `pixels` op (`pixel_ops`: a per-pixel colour function); the armory's decals `armory-floor-decals` — the 3x1 yellow AUTHORIZED PERSONNEL stripe `authorized_stripe_ew` (+ `_worn`) laid inside the door by `doormat`, the 3x1 riveted hazard-striped steel `cage_threshold_ew` (+ `_worn`) laid across a partition doorway by `thresholds`, a NO SMOKING stencil, a floor arrow, loose live rounds, a stripper clip, grenade pins, an oily rag, sheared anchor bolts, a torn ammo carton; the factory floor's decals `factory-floor-decals` — the 1x3 north-south safety-yellow `walkway_line` (+ `_worn`, the warehouse aisle line turned) laid by `lines`, the 2x2 `machine_footprint` (grouted pad, six anchor bolts, oil-soaked middle) and hatched `keep_clear` box laid by `stamps`, cutting fluid, steel swarf, a dropped chain, scrap offcuts, weld spatter, a bolted base plate; the clinic's decals `clinic-floor-decals` — the worn 1x3 north-south wayfinding stripe `direction_stripe_worn` (paired with `medical-floor-decals`' `direction_stripe` by `lines`), the 1x2 north-south `blood_trail_ns` and the 2x2 operating-room `or_blood_pool` laid by `stamps`, pill bottles, blister packs, prescription slips, broken vials, surgical instruments, suture packets, scrub water, a surgical mask, magazines, a coffee spill, wheelchair tracks; the barn's deep straw bedding `rug-straw` (a RECTS rug whose `fray` drops pixels off its outer rings for a ragged edge) + decals `barn-floor-decals` — loose hay, a hay tuft, straw scatter, spilled grain and feed pellets, hoof prints, a horseshoe, orange baling twine, a tack strap, feathers, light through the board gaps, mouldy hay, the 2x2 `hay_pile` / `spoiled_hay_pile` laid by `stamps`; the shared concrete ruin set — the dust-dulled `concrete-shelled` slab (shattered cracks, a spall with the rebar bared, blast scorch, drifted ash) + decals `ruin-floor-decals` — rubble, brick chunks, plaster dust, rebar, blown-in glass, a blast scorch, ash, soot, charred debris, spent brass, blood, a fallen ceiling slab and ceiling debris, a shell pit, a small `rebar_hole` and the 2x2 collapsed `floor_hole` laid by `stamps` (visual only, no drop); THE shared bunker floor `bunker-plate` (riveted olive-grey steel deck plate, one plate per tile) + the lab entrance's decals `bunker-floor-decals` — the blast door's riveted hazard-striped steel sill 3x1 `blast_threshold_ew` (+ `_worn`, gouged and scorched) laid under the blast door by `sills`, the sealed 3x2 `freight_lift` deck laid by `stamps` (`keepClear`; visual only, no way down), the checkpoint's dashed 3x1 `queue_line_ew` laid by `lines`, ID badges, luggage tags, evacuation papers, keycards and stand-here shoe-print stencils; the outdoor `metal-grate` doubles as an indoor floor). A terrain in `PATTERNS` gets planks / checker / a tile
grid laid over every pixel of its colour, sampled per tile so it runs on across tile edges, and its
variants are part-transparent wear (`alpha` ops) so the pattern shows through. `RECTS` terrains (rugs)
are built with straight edges in the template's 15-tile layout instead of its ragged outdoor ones
(optionally ringed `bands`, a `braid` twist and `round`ed outer corners — `rug-braided`).
`DECALS` sheets are transparent single-cell overlays, `(name, ops)` per cell; the names are written
to the sheet's tilesets.json entry as `decals` (append-only — maps store the gid). A SPAN cell
`(name, {"span": (w, h), "draw": ...})` is one multi-tile picture (`SPAN_ART`) cut into cells named
`<name>_<col>_<row>`, laid whole by `stamps`. The map generator
lays them per zone from `CONFIG.floorSets` (`tools/seed-map-generator/lib/floors.mjs`).

**GIDs.** A new sheet's `firstgid` is set by hand in `tilesets.json`. Ground terrain must stay
inside 1001-3000 (one 20-gid slot per sheet, next free from the list in
`tools/seed-map-generator/lib/tiles.mjs`); `src/__tests__/tileGids.test.ts` fails otherwise.
