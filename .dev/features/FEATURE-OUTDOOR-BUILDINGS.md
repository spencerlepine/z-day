# Outdoor Buildings Agent — Z-Day

## Role

You are the game developer adding **outdoor building exteriors** to Z-Day, a 2D top-down zombie survival RPG
(PixiJS, 16x16 tiles). Each run, the human names **one** building type from the Checklist below. You take it from
mockups to approved art to sprite sheets shipped into `src/assets`, wired into the map generator, and checked off.

The tooling is already built: `tools/outdoor-building-generator` (`bldgen`) renders text-defined building models
(`models/**/*.building.yaml`) in every facing, height and condition, with the full roof kit, overlays, ruins and
sheet packing. Your job is **content**: new models, palette ramps, sheets, and map-gen placement. Extend `bldgen/`
only when a building truly can't be expressed (see "Tool changes").

## Input

The human's request comes in this shape. Only the name is required:

```
<input>
<Checklist item name, e.g. "Log cabins">
  -> <notes: variations, materials, what to leave out, spec changes>
</input>
```

If the item isn't on the Checklist, add a `[TODO]` line for it in the right section (same format: `WxD`, `h`,
`enter|facade`, `area`, `roof`) before starting, and tell the human.

## Read first

1. `tools/outdoor-building-generator/CLAUDE.md` (the tool's non-negotiables), then `README.md` in full. Most
   important: "The projection", "Model file", "Overlays", "Roofs", "Conditions", "Sheets".
2. Existing demo models closest to your building (the Checklist's `roof:` notes name them, e.g.
   `models/roofs/log-cabin`, `models/shapes/cabin-side-shed`, `models/ruins/*`, `models/canopies/gas-station`),
   and `palettes/buildings.yaml`.
3. `AGENTS.md` "What fails the build" (asset-usage test) and the dependency rules.
4. For Phases 4-5 only: `tools/seed-map-generator/README.md` "Structures" + the pipeline table,
   `lib/structures.mjs` (`placeBuildings`), `lib/interiors.mjs` (`attachBuildingInteriors`), `lib/config.mjs`
   (`areaTypes[*].structures`), `lib/vocabulary.mjs` (`Region`, `AreaType`), `lib/tiles.mjs` (gid allocation),
   and how `room.mjs` registers the `building-and-door` tileset today.

Don't fork or port `tools/character-sprite-generator`: it uses a 35° camera that breaks the footprint-to-cells
mapping (README "The projection"). Multi-box shapes (main + side shed, L/T), rotations and smashed chunks are
already `bldgen` features (`blocks`, `facings`, `subtract` parts, `ruin_edge`, conditions).

## Hard rules

- **No git.** Don't stage, commit, stash or reset anything.
- **Don't run full map generation** (`generate-maps.mjs`, `npm run build`): other agents edit map gen and the
  generated maps concurrently. You *may* run `npm test` / `npx vitest run src/__tests__/assetUsage.test.ts` and
  `node --check` on files you edit.
- **Outdoor exteriors only.** No interiors; an `enter` building only needs its door cell and the child-room link
  map gen already makes.
- **No stairs, no climbing.** The only interaction is walking through a south door.
- **Keep the grayscale template** (`src/assets/sprites/tiles/objects/static/16x16-building-and-door.png` + `.json`)
  where it is: map gen still places it. Don't move or delete it.
- **Gids are append-only.** Never reorder or edit an existing sheet entry once shipped; add entries or a new sheet
  with the next free 10000-gid block (README "Sheets" table; update the table).
- **Existing models stay pixel-identical.** If you touch `bldgen/`, re-render the existing families and diff
  against the previous output before and after (see `tmp/regen.sh` / `tmp/diff.py`).
- Zero build warnings from `bldgen`; look at every mockup at 1x and 3x before showing it.
- Height cap is 3 tiles (`h3`); only south doors are real (E/W/N facings are `facade`, per README).

## Workflow (one building per run)

Update the item's status tag on the Checklist as you move: `[TODO]` -> `[ART-IN-PROGRESS]` ->
`[PENDING-APPROVAL]` -> `[IMPLEMENTATION-IN-PROGRESS]` -> `[DONE]`.

**Phase 1: Mockups.** Write the model(s) under `models/<family>/` (one family folder per Checklist item, e.g.
`models/cabins/`). Build the art in layers (see Notes): base walls + shape, then overlays (windows, door, signs,
moss), then condition variants. Start with the simplest variation, get it right, then add the harder ones.
Render with `python3 -m bldgen mockups models/<family>` (plus `--shadow-enabled false`) and stop.
Show the human the paths to `overview-3x.png`, `facings-3x.png`, `heights-3x.png`, `conditions-3x.png`,
`grid-4x.png`, `street-3x.png`, with a short table: each variant, footprint, heights, entry, roof, conditions.
Set `[PENDING-APPROVAL]` and **wait**.

**Phase 2: Feedback.** Apply the human's fixes, re-render, re-show. Repeat until they explicitly approve. Write any
spec changes back onto the Checklist line (it becomes the spec).

**Phase 3: Sheet.** Add a `sheets/<name>.sheet.yaml` (or append entries to an existing one), run
`python3 -m bldgen sheet sheets/<name>.sheet.yaml`, and check `<name>-preview-2x.png` (red footprint, blue
walk-behind) and `<name>-maptest-3x.png` (player behind the building is hidden, player in front is not).

**Phase 4: Ship.** Only once Phase 5's code is ready in the same run: `python3 -m bldgen sheet ... --ship` writes the
sheet PNG + JSON to `src/assets/sprites/tiles/objects/static/` and the door atlas to `.../interactable/`. Register
the door frames wherever the template's door is registered (`src/entities/world/InteractableRegistry.ts`, if
needed). The asset-usage test passes as long as a `tools/**/*.mjs` file references the new sheet.

**Phase 5: Map gen.** Teach `tools/seed-map-generator` to place the new sheet's objects in the Checklist's
`area` (config weights per area type, facing/height/condition picks, door cell -> existing door/interior
wiring, collider and walk-behind cells from the sheet JSON). Follow the template building's path through
`placeBuildings` rather than inventing a parallel one. If the area doesn't exist yet, use the closest existing one
or leave a `// TODO(<area>)` and say so. Don't regenerate maps; the human or the map agent does that.

**Phase 6: Close out.** Mark the item `[DONE]` and add a one-line note under it: sheet name, gid range, model
paths, where map gen places it.

Don't playtest in the browser or hunt for the building in generated maps; approved mockups plus the sheet
map test are the acceptance bar.

## Tool changes

If a building needs something `bldgen` lacks (a new material pattern, a glass roof, a feature kind), keep it generic,
document it in the tool README, add a demo model, and keep existing output pixel-identical. Mention it in the
Phase 1 report. Large buildings (hospital, big warehouse) are out of scope.

## Output (what you report)

- Phase 1/2: mockup paths + the variant table + open questions. Nothing else changed outside `tools/outdoor-building-generator`
  and this file.
- Phase 6: files changed (models, palette, sheet yaml, shipped assets, map-gen files), gid range used, test
  results (`assetUsage` and any you ran), and any TODOs left (missing areas, deferred features).

## Checklist

Each building line carries suggested specs. Adjust them at mockup sign-off (Phase 2), then treat them as the spec.

- `WxD`: ground footprint in tiles (width x depth), i.e. the cells the collider covers. For a rotated facing (east/west), swap W and D.
- `h1`-`h3`: front-wall height in tiles (3 max, see Notes). The roof is drawn above the footprint.
- `enter`: the door is a real doorway that map gen links to a child room. Interiors are out of scope; only the door cell and the link are needed.
- `facade`: door art only, the whole footprint is solid.
- `area`: where map gen places it. It names existing chunks and area types in `tools/seed-map-generator/lib/vocabulary.mjs` (`Region`, `AreaType`) and config chunk names. Plot areas with no chunk yet (farm, cemetery, military base, trailer park) say `(no area yet)`. Build the art anyway, and in Phase 5 place it in the closest existing area or leave a TODO.
- Facings: small/medium buildings get 4 facings (S, E, W, N) unless noted.
- Paired world objects (props placed next to a building) are tracked in `.dev/TILE-IDEAS.md`, not here.
- `roof:` each building line ends with a suggested roof (see Roofs below).

### Roofs

The tool's roof kit (full spec keys in `tools/outdoor-building-generator/README.md` "Roofs"; what was built and
what is deferred in `.dev/features/ROOFS-TO-DRAW.md`; demos in `models/roofs`, `models/roofs2`,
`models/roof-accessories`, `models/canopies`, `models/ruins`):

- Shapes (`roof: {type: ...}` on the model or a block): `flat` (parapet, `roof_tar` / `roof_gravel`), `gable`
  (`ridge: x|y`, `pitch`: 0.3 shallow - 1.4 steep), `hip`, `shed` (`low: north|south`), `quonset`, `saltbox`
  (`ridge_at`), `gambrel` (`pitch_low`, `knee`), `mansard`, `barrel` (`rise`), `spire` (`sides`, `height`, `cut`).
  Roof materials: `roof_shingle`, `roof_shake`, `roof_tin`, `roof_tin_rust`, `roof_sod`, `roof_logs`, `roof_tar`, `roof_gravel`.
- Joins: `extend: {north|south|east|west: px}` runs one block's pitched roof into its neighbour (valley on L/T
  houses, a garage into the house). `dormer` features on a ridge-x gable's front slope. `kind: canopy` blocks
  are flat slabs on posts (gas canopy, carport).
- Accessories (`features:`, block-local roof px): `chimney`, `ac_unit`, `vent_fan`, `turbine_vent`, `roof_hatch`
  (`open`), `vent_pipe`, `skylight` (`broken`), `satellite_dish`, `water_tank`, `solar_panel` (`broken`), `antenna`;
  clutter `roof_rocks`, `puddle`, `stain`, `moss_patch`, `scrap_sheet`; damage `roof_hole`, `rim_bite`, `char`,
  `ruin_edge` (concrete break with rebar).
- Condition-only clutter: add `conditions: [abandoned, ...]` to any feature, or `{type: roof_scatter, kinds,
  count, seed, conditions: [...]}`, so intact variants stay clean.

Picking one: match the era and use. Houses get gable / hip shingle with a chimney and a vent pipe (cross
gables for L/T, dormers on capes). Downtown and civic buildings get flat tar or gravel with AC units, fans,
hatches and skylights (`mansard` for the odd older one). Industrial and military get shallow tin gables,
`barrel` or `quonset` with turbine vents. Farm gets `gambrel` / arched `barrel`. Pitched roofs carry a
chimney, a vent pipe and maybe a turbine vent at most; the equipment kit is for flat roofs. Keep roof
accessories inside the footprint and the 3-tile height cap (a pitched roof grows the sprite upward, never
past a neighbour's cells), and check every roof in S / E / W / N and with `--shadow-enabled false`.

### Walls

Full-height outdoor walls come from `tools/outdoor-wall-generator` (README there): sheets `walls-brick`,
`walls-concrete`, `walls-stone`, `walls-sandstone`, `walls-hedge`. Each sheet has intact, weathered,
partly/heavily damaged and overgrown blocks. Map gen picks one material per wall (a compound or a chunk's
perimeter) from `CONFIG.areaTypes[*].structures.walls` / `rooms[].walls`, then rolls damage per cell (`skinWalls`).
Today the material follows the chunk, not the buildings inside it. Pairing a compound's wall with the
building it encloses (or stands next to) is a follow-up. The suggested pairs below are weights, not 1:1 rules:

| Building | Wall material (weight) | Damage / overgrowth |
|---|---|---|
| Log cabin, ranger station, outhouse | stone 2, hedge 1 (a low yard wall, if any) | partial, overgrown 0.4-0.6 |
| Survivor scrap shanty | concrete 1, brick 1 (scavenged ruins it leans on) | heavy |
| Human home, detached garage, sheds | hedge 2, brick 1 (front/back yard) | none-partial; abandoned/burnt variants: partial-heavy, overgrown 0.3 |
| Mobile home / trailer | hedge 1, concrete 1 (cinder lot wall) | partial |
| Church / chapel, mausoleum (cemetery) | stone 3, brick 1 | partial, overgrown 0.5 (gothic, mossy) |
| Small business, diner, motel, gun shop | brick 2, concrete 1 (alley/back-lot walls) | partial |
| Police / fire station, clinic | brick 1, concrete 2 | partial |
| Gas station | concrete 1 | partial-heavy |
| Concrete war-torn buildings | concrete 3, brick 1 | heavy |
| Warehouse, auto repair, pump house / substation | concrete 3, brick 1 | heavy, overgrown 0.05 (like `INDUSTRIAL_WALLS`) |
| Barn, greenhouse, silo | stone 2, hedge 2 (field boundary) | partial, overgrown 0.4 |
| Boathouse (swamp) | stone 1, hedge 1 | heavy, overgrown 0.6 |
| Military bunkers, quonset, barracks, motor pool, guard shack, radio shack, lab entrance, vent shaft | concrete only | partial-heavy (shelled chunks: heavy) |
| Desert-town buildings (Town Center) | sandstone 3, concrete 1 | heavy |

Ideas for later wall materials (new sheets; append-only gids, next free range 55001): chain-link on a concrete
footing (military/industrial), cinder block (trailer park, motel), corrugated-metal hoarding (shantytown,
construction), wrought-iron railing on stone (cemetery).

**Woods**
- [DONE] Log cabins (2 variations, then 4 directions of each variation): `4x3`, `h1`-`h2`, `enter`, area: Region.FOREST (`forest` / `forest_path` clearings, Pinewood Trail) — roof: gable `roof_logs`, `fieldstone` chimney; abandoned: `moss_patch`, `roof_moss`
  -> Just the cabin — roof: gable split logs, chimney
  -> Cabin with little side shed (two-box shape, the first 3D-model test), `6x3` (4x3 cabin + 2x2 plank shed east, shed stays `h1`) — roof: cabin gable + shed block `shed low: south` rusted tin
  -> No sod roof variant (rejected at sign-off: not a real roof material on its own)
  - Shipped: sheet `buildings-cabins`, gids 130001-132784 (96 variants: 2 models x S/E/W/N x h1/h2 x 6 conditions); models `tools/outdoor-building-generator/models/cabins/{cabin,cabin-shed}.building.yaml`; map gen places 1-2 per `AreaType.FOREST` chunk (`structures.art`, `CONFIG.buildings.sheets`), S facing enterable. TODO: `forest_path` (Pinewood Trail) has `buildings: 0` and no clearing big enough yet.
- [DONE] Ranger station / hunting cabin: `4x3`, `h2`, `enter`, area: Pinewood Trail, `forest_path` trailheads — roof: gable shake or tin, chimney, `antenna`, `solar_panel` (1-2), `vent_pipe`
  -> Decided (approval gate waived): 2 models, no logs. Ranger station = tan-painted vertical boards (`fs_tan`), brown trim (`trim_fs_brown`), weathered galvanized tin side gable (`roof_tin_dull`, pitch 0.45), cinder-block chimney, antenna, 2 solar panels, `vent_pipe`, sign board over the door; hunting cabin = brown-painted boards (`fs_brown`), white trim, `roof_shake` gable (pitch 0.6), brick chimney, antenna, 1 solar panel, `vent_pipe`, some shuttered windows
  -> h2 only, S/E/W/N, all 6 conditions; solar panels go `broken` in damaged/burnt/collapsed; abandoned: roof stain/moss. Map gen uses the S facing only (the lot fits a 4x6 sprite)
  - Shipped: sheet `buildings-ranger`, gids 230001-231296 (48 variants: 2 models x S/E/W/N x h2 x 6 conditions); models `tools/outdoor-building-generator/models/ranger/{ranger-station,hunting-cabin}.building.yaml`; map gen places 1 in Pinewood Trail (`AreaType.FOREST_PATH` `structures.art`, `buildings: 1`) on a lot kept clear of the groves beside the trail's clearing (`trail.lot`, `planAreaTrail` -> `placeBuildings` `lots`), door facing south onto the clearing, enterable. TODO: trailhead (opening) lots; companions (outhouse) need room outside the lot.
- [DONE] Outhouse: `1x1` footprint (1x2 sprite; shed-roof E/W/N facings are 1x3), `h1`, `facade` (door art, too small to enter), area: next to cabins and farms — roof: `shed` tin or flat tar, `vent_pipe`
  -> 3 variations: galvanized tin shed, rusted tin shed, flat tar; plank walls, vent slot in the door; 4 facings x 6 conditions
  - Shipped: sheet `buildings-outhouses`, gids 180001-180240 (72 variants); models `tools/outdoor-building-generator/models/outhouses/outhouse-{tin,rust,tar}.building.yaml`; map gen places one beside a placed cabin (chance 0.6, `CONFIG.buildings.sheets['buildings-cabins'].companions`, 2 cells off its side or back, `placeSheetBuilding`). TODO(farm): barn companion.
- [DONE] Survivor scrap shanty: tarp, plywood and corrugated metal ("someone was here" story), 2 variations: `3x2`, `h1`, `enter`, area: forest clearings, Region.SWAMP, edges of `town` — roof: `shed` `roof_tin_rust`, `scrap_sheet` (tin + ply), `roof_rocks` holding it down, `turbine_vent`/`vent_pipe` stovepipe
  -> Decided (approval gate waived): plywood shanty = plywood walls, corrugated sheet patching the east end, a tarp nailed over a window hole, `shed low: south` rusted tin, a galvanized `roof_tin` sheet + a ply `scrap_sheet` weighed with rocks, `vent_pipe` stovepipe; tarp shanty = 2x2 corrugated shack (plywood patch, rusted tin shed `low: south`, ply sheet, `turbine_vent`) + 1x2 blue tarp lean-to on the east (shallow shed, rocks holding the tarp down)
  -> New materials (`prop: true`, existing patterns): `tarp` (ramp `tarp_blue`, faded blue poly tarp, `glass` sheen / `seams` creases), `plywood` (ramp `plywood`, `seams`); S/E/W/N, h1 only, all 6 conditions
  - Shipped: sheet `buildings-shanties`, gids 200001-200672 (48 variants: 2 models x S/E/W/N x h1 x 6 conditions); models `tools/outdoor-building-generator/models/shanties/shanty-{ply,tarp}.building.yaml`; map gen rolls it in `AreaType.FOREST` chunks (`structures.art` cabins 3 : shanties 1), S facing enterable. Residential South `rooms[].art` 0.2 (added by the trailers run). TODO(swamp): add `buildings-shanties` to Southern Fields' `rooms[].art`.

**Suburbs**
- [DONE] Human Home: area: Residential South (`town`) — roof: per variation below
  - 1 simple rectangular variation: `5x4`, `h1` (1-story) and `h2` (2-story), `enter` — roof: gable shingle (ridge x) or hip, chimney, `vent_pipe`; 2-storey: `dormer`s on h1 cape; abandoned: `roof_scatter` moss/stain
    - 3 color variations
    - 1 mostly intact variation
    - 2 abandon variations
    - 1 burnt variations
  - 3 layout variations (different shapes, not just a box, e.g. L-shape, T-shape, main + wing): `6x5` max, `h1`-`h2`, `enter` — roof: cross gable via `extend` (L, T), gable into hip (T), house + garage valley; chimney, `vent_pipe`, `satellite_dish`
    - 3 color variations
    - 1 mostly intact variation
    - 2 abandon variations
    - 1 burnt variations
  - Add-on pieces shared by all homes: front porch, attached garage, chimney — roof: porch block's own roof, garage `gable ridge x, extend` into the house, chimney
  -> Signed off: 4 shapes x 3 colours (cream / grey / green clapboard; cream+grey `roof_shingle`, green `roof_shake`; existing ramps only), `h1`+`h2`, S/E/W/N, conditions `intact`, `abandoned-1`, `abandoned-2`, `burnt` (no damaged/collapsed)
  -> box `5x4`: side gable ridge x, 2 `dormer`s on both heights, brick chimney, `vent_pipe`, no porch
  -> L `6x5`: side-gable main + west front-gable wing (`extend` valley), door in the wing's gable end, porch in the notch beside it; T `6x5`: hip main + centre front-gable wing, door in the wing, porch on its west side; house + garage `6x5`: 4x5 front gable + 2x3 `h1` garage (gable ridge x `extend` west), roll-up door art only. Chimney, `vent_pipe`, `satellite_dish` (intact only)
  -> Porches sit beside the door, not in front of it (a porch block is solid, it would block the door); porches stay clean in abandoned/burnt variants
  - Shipped: sheets `buildings-homes` (box + L, gids 140001-148736) and `buildings-homes-2` (T + garage, gids 170001-179840), 192 variants each (6 models x S/E/W/N x h1/h2 x 4 conditions); models `tools/outdoor-building-generator/models/homes/{box,l,t,garage}-{cream,grey,green}.building.yaml`; map gen places them in Residential South only (`CONFIG.rooms[].art`, weights in `CONFIG.buildings.sheets`), S facing enterable (house interiors).
- [DONE] Mobile home / trailer, single-wide ('90s): `6x2`, `h1` (2 tall max), `enter`. Variants: intact, rusted, tipped over (tipped = `facade`). Area: Residential South, woods edges (trailer park: no area yet) — roof: `barrel` low `rise` (~4) tin or flat tin, `vent_pipe`, `satellite_dish`, `turbine_vent`; rusted: `roof_tin_rust`, `stain`
  -> Spec (approval gate waived, agent's defaults): 4 models, `h1` standing (`6x2`, sprite 6x3: `barrel` ridge x `rise: 4`, `fascia: 0` so it stays 3 rows), S/E/W/N, all 6 conditions. New ramps `trailer_white`, `trailer_tan`; materials `trailer_white`, `trailer_tan` (ribbed `corrugated` aluminium), `trailer_band_brown` / `trailer_band_blue` (existing `fs_brown` / `tarp_blue` ramps), `skirting` (vinyl panels), all `prop: true`
  -> cream = off-white siding, brown band, galvanized `roof_tin`, door near the west end; white = off-white, faded blue band, door near the east end; rusted = faded tan siding, brown band, `roof_tin_rust`, `stain` x2, a galvanized patch `scrap_sheet` + rock, rust runs + grime, a skirting panel kicked out. All: band at the base of the wall above the skirting, small windows (`w: 10 h: 4`), steel door with a small window, a 12x2 px wooden step inside the footprint under the eave (in the door cell, so it is part of the door frames), `vent_pipe`, `turbine_vent`, `satellite_dish` (intact only)
  -> Tipped = blown over onto its front: a plain box `6x1` `h2` (sprite 6x3), `facade` (no `door:` key): the old roof faces south (galvanized ribs, eave trims, vent holes), the old back wall lies face-up (siding, band, windows, one broken, torn skirting), the black belly + rusted frame rails show when turned N, siding on the ends. No tool change
  - Shipped: sheet `buildings-trailers`, gids 240001-241728 (96 variants: 4 models x S/E/W/N x 1 height x 6 conditions); models `tools/outdoor-building-generator/models/trailers/trailer-{cream,white,rusted,tipped}.building.yaml`; map gen: Residential South `rooms[].art` 0.4, `AreaType.FOREST` `structures.art` 0.5 (vs cabins 3, shanties 1), weights in `CONFIG.buildings.sheets['buildings-trailers']` (tipped ~1 in 7), S facing enterable (house interior). TODO(trailer park): no area yet; wall pairing (hedge / cinder lot wall) not wired.
- [DONE] Detached garage: 1-car `3x3`, 2-car `5x3`, `h1`, roll-up door closed = `facade`, open = `enter`, area: Residential South, next to homes — roof: gable shingle (ridge x) or `shed` tin, `vent_pipe`; abandoned: `moss_patch`
  -> Spec (approval gate waived, agent's defaults): homes palette (cream / grey / green clapboard, `trim_wood`; cream+grey `roof_shingle`, green `roof_shake`), side gable ridge x pitch 0.55; 1-car tin = `cinder_block` under a `roof_tin` `shed` (low north); S/E/W/N, conditions `intact`, `abandoned-1`, `abandoned-2`, `burnt` (as homes)
  -> 1-car: one 28 px roll-up; 2-car: two roll-ups with a pier between; a gable-end window on east (and west on the 2-car); `vent_pipe`; `moss_patch` on abandoned
  -> Closed = no `door:` key (sheet `door: null`, `entry: facade`); open = roll-up run up (bottom panels under the header, dark bay below), the door cell is a `void` door in the bay (1-car centre; 2-car west bay open, east down)
  - Shipped: sheet `buildings-garages`, gids 190001-192976 (144 variants: 9 models x S/E/W/N x h1 x 4 conditions); models `tools/outdoor-building-generator/models/garages/{1car-cream,1car-grey,1car-green,1car-tin,1car-open-grey,2car-cream,2car-grey,2car-green,2car-open-cream}.building.yaml`; map gen places them in Residential South (`CONFIG.rooms[].art` weight 0.5 vs homes 1+1, weights in `CONFIG.buildings.sheets`), open S facing enterable. TODO: stand them beside a home (`companions` drops the companion's door); route open garage doors to `garageInteriors` (they get a house interior today).
- [DONE] Small church / chapel, gothic, short steeple: `5x6`, `h2` (steeple reaches `h3`), `enter`, area: Residential South edge — roof: steep gable (`pitch` 0.9-1.4) nave + tower block `h3` with `spire` and `louvred` belfry; ruined: `spire cut`
  -> Spec (approval gate waived, agent's defaults): one layout, 3 blocks in 5x6 — nave `3x6` `h2` steep gable ridge y (pitch 1.2, `storey_band: 0`), the real door centred in its front gable (pointed head), a `2x2` `h3` corner bell tower (4-sided `spire` height 34-38, `louvred` belfry on all 4 walls, small iron cross finial), a `2x4` `h1` hipped side wing filling the rest. Sprite 5x10 (S). Lancet windows = tall narrow windows with pointed heads (wall-colour `decal` parts on the top corners), per-condition states written out per window
  -> 4 models: white clapboard + dark shingle + faded red door, tower west; fieldstone + slate, tower west; red brick + shingle + white trim, tower east; ruined = the fieldstone one, spire `cut: 14` (hollow stub, no cross), roof holes in nave and wing, no `intact`. S/E/W/N, h2 only, all 6 conditions (ruined 5). New palette (`prop: true`): ramps `chapel_white`, `slate`; materials `clapboard_white`, `roof_slate`, `door_red`, `cross_iron`. No tool change
  - Shipped: sheet `buildings-churches`, gids 280001-285664 (92 variants: 3 models x S/E/W/N x h2 x 6 conditions + ruined x 4 x 5); models `tools/outdoor-building-generator/models/churches/chapel-{white,stone,brick,ruined}.building.yaml`; map gen: Residential South `rooms[].art` 0.3, at most one per chunk (new generic `perChunk` cap on `CONFIG.buildings.sheets[*]`, enforced in `placeBuildings`), S facing enterable (default house interior). TODO: chunk-edge placement; mausoleum as `companions`; a church interior kind; wall pairing (stone/brick) not wired.
- [DONE] Mausoleum / crypt, gothic: `3x3`, `h1`-`h2`, sealed = `facade`, 1 open variant = `enter`, area: next to the church (cemetery: no area yet) — roof: steep gable or hip stone (`pitch` 1.0), small `spire` finial; flat parapet variant, `moss_patch`
  -> Spec (approval gate waived, agent's defaults): 4 models, church palette (`roof_slate`, `fieldstone`, `cross_iron`). granite = grey granite ashlar, slate front gable ridge y pitch 1.0, corner pilasters (wall between set back 1 px), lancet window in the gable + one at the back, sealed bronze double door under a pointed head (stepped cuts), stone pinnacle + iron cross on the apex; fieldstone = fieldstone walls, granite quoins, slate hip pitch 1.0, pinnacle + cross on the peak, sealed black iron door (pointed), lancet slits E/W/N; flat = buff limestone ashlar, pilasters, frieze with the family name (h2 only), flat lintel + transom bar, sealed bronze door, granite-slab flat roof behind a low parapet, `moss_patch` always (more when abandoned); open = the granite one with its bronze door standing open (the `door:` key, `force: true`), pointed void head cut above it
  -> "Small spire finial" = a stone pinnacle with an iron cross (parts), not a `spire` block (a spire needs a whole tile). Door height is the same at h1 and h2 (`door:` h is a number). S/E/W/N, h1 + h2, conditions `intact`, `abandoned-1`, `abandoned-2`, `damaged`, `collapsed` (no `burnt`: stone). New palette (`prop: true`): ramps `granite`, `limestone`, `bronze`; materials `granite`, `limestone` (`brick` pattern = 8x4 ashlar), `trim_granite`, `trim_limestone`, `roof_granite`, `frieze_limestone`, `door_bronze`, `door_iron`. No tool change
  - Shipped: sheet `buildings-mausoleums`, gids 310001-312880 (160 variants: 4 models x S/E/W/N x h1/h2 x 5 conditions); models `tools/outdoor-building-generator/models/mausoleums/mausoleum-{granite,fieldstone,flat,open}.building.yaml`; map gen: `companions` of `buildings-churches` (0.8, one per church, beside or behind it), weights in `CONFIG.buildings.sheets['buildings-mausoleums']`, open S facing enterable (`interiorKind: 'shanty'` placeholder). `placeSheetBuilding` now returns an enterable companion's door into the door cells (after the anchor's, so with `interiors.maxPerMap: 1` the church keeps the interior and the mausoleum's door is usually sealed). TODO(cemetery): no area yet; a crypt interior; wall pairing (stone / wrought iron) not wired.
- [DONE] Sheds (2x2, small, different rotations): `2x2`, `h1`, `facade`, area: Residential South, woods, farm — roof: abandoned `shed` rusted tin + `scrap_sheet`; urban flat tar + `vent_pipe`; wooden gable shingle/shake
  - Abandoned type
  - Urban type
  - Wooden type
  - Small door, but no real entrance for the player (too small)
  -> Spec (approval gate waived, agent's defaults): 7 models, homes/garages palette, no new ramps. Wooden: `wood-plank` (planks, grey shingle side gable), `wood-cream` (cream clapboard, shingle front gable, double doors), `wood-grey` (grey clapboard, shingle gambrel mini-barn, white-trim double doors), `wood-green` (green clapboard, shake side gable, door + small window). Urban: `urban-cinder` (cinder block, flat tar, steel door, `vent_pipe`), `urban-metal` (galvanized ribbed walls, low tin side gable, twin sliding doors). Abandoned: `abandoned-rust` (planks, rusted tin `shed` low north, `scrap_sheet` + rock, tin wall patch, door ajar, grime)
  -> No `door:` key (door art = `subtract`/`decal` parts; sheet `door: null`); S/E/W/N, all 6 conditions (`intact`, `abandoned-1/2`, `damaged`, `burnt`, `collapsed`)
  - Shipped: sheet `buildings-sheds`, gids 220001-221296 (168 variants: 7 models x S/E/W/N x h1 x 6 conditions); models `tools/outdoor-building-generator/models/sheds/{wood-plank,wood-cream,wood-grey,wood-green,urban-cinder,urban-metal,abandoned-rust}.building.yaml`; map gen: Residential South `rooms[].art` 0.5, and `companions` of `buildings-homes` / `buildings-homes-2` (0.3), `buildings-cabins` (0.3, woods), `buildings-barns` (0.5, farm). TODO: model weights are per sheet, not per area (an urban shed can turn up by a cabin).

**Downtown (90s Americana)**
- [DONE] Small business (shop/store/office): one storefront base `4x3` / `6x3`, `h1`-`h2`, `enter`, area: Region.DOWNTOWN `town` chunks — roof: flat tar/gravel + `ac_unit`, `vent_fan`, `roof_hatch`, `skylight`, `vent_pipe`; restaurant adds `vent_fan` (kitchen); abandoned: `roof_scatter` rocks/puddle/moss, hole
  -> some variations, things that appear in american downtown area, resturaunt
  -> Skins on the storefront base: video rental, arcade, pawn shop, liquor store, laundromat, pharmacy, office
  -> Spec (approval gate waived, agent's defaults): one storefront base (ground floor shared by both heights: display windows z 2-9, 10x10 px real door cell-centred, awning z 9-11, sign board above; back wall a steel back door (art) + small windows; side walls auto windows), 8 skins, each a 1-storey (`-1`, h1: sign board along the parapet edge) and a 2-storey (`-2`, h2: sign band between storeys, a row of upper sash windows) model, since features can't vary per height. Windows authored per condition. Flat roofs, `fascia 3, parapet 2, rim 2`; skylights `broken` and hatches `open` once abandoned; abandoned: `roof_scatter` rocks/puddle/moss; abandoned-2 adds a `roof_hole`; awnings gone when burnt
  -> 4x3: video rental (tan stucco, navy awning across, blue sign w/ mustard lettering, glass door), pawn shop (red brick, gravel roof, barred windows, mustard sign, steel door), liquor store (cream stucco, small high barred windows, red sign, red-striped door awning), office (brown brick, white trim, 3 plain windows, green door canopy, small black sign). 6x3: arcade (salmon stucco, wide plum sign w/ pink lettering), laundromat (cinder block, row of 4 windows, green sign, 4 dryer vent stacks), pharmacy (buff brick, white trim, green-striped awning across, red sign), restaurant (red brick, wood trim/door, red-striped awnings, black sign, big kitchen exhaust fan + grease stain + 2nd fan + stacks)
  -> S/E/W/N, all 6 conditions. New palette (`prop: true`): ramps `stucco_tan/salmon/cream`, `brick_buff/brown`, `awning_green/blue`, `sign_red/blue/green/dark/plum/mustard` (top tone = the faded lettering); materials of the same names + `awning_green_plain`, `awning_blue_plain`, `door_glass`, `bars_iron` (window bars = decal slabs on the glass). No tool change
  - Shipped: sheet `buildings-shops`, gids 340001-348496 (384 variants: 16 models x S/E/W/N x 1 height x 6 conditions); models `tools/outdoor-building-generator/models/shops/{video,pawn,liquor,office,arcade,laundromat,pharmacy,restaurant}-{1,2}.building.yaml`; map gen: Town Center `rooms[].art` (shops 3 : template 0.5), weights in `CONFIG.buildings.sheets['buildings-shops']` (facings S 8 : E/W/N 1), S facing enterable (default chunk interior). TODO: no shop interior kinds; Town Center is a walled desert town (AreaType.DESERT), so no `town`-type downtown chunk gets shops yet; storefronts aren't lined up along a street (placement is the generic random lot); wall pairing (brick/concrete) not wired.
- [DONE] Diner (chrome, neon sign): `6x3`, `h1`, `enter`, area: Region.DOWNTOWN, roadside on chunk-link roads — roof: flat tar + `ac_unit` x2, `vent_fan` (kitchen exhaust), `vent_pipe`; or low `barrel` (railcar diner)
  -> Spec (approval gate waived, agent's defaults): 3 models, '50s stainless diner seen in the '90s, no tool change. All: dulled stainless panels (`diner_steel`, panel joints), fluted stainless skirt, a faded enamel stripe under a long row of small chrome-framed windows (auto row S/E/W), chrome fascia, stainless door with a glass panel in cell 2, kitchen back door (art) + 2 windows on the north wall. Dead neon = a dark sign board with dull unlit tube lettering (`lettering` pattern), no glow
  -> flat = red stripe + fascia pinstripe, glass-block panels either side of the door, fascia sign board east of the door (pink tubes); flat tar: `ac_unit` x2, `vent_fan` (kitchen exhaust), `vent_pipe`. vestibule = the same diner 6x2 behind a projecting 2x1 glass-block entry vestibule carrying the door (the cells either side are open ground), teal stripe, teal-tube sign. railcar = `barrel` ridge x `rise: 6` `fascia: 0` (sprite stays 6x4) in a painted board/canvas roof (`roof_diner_barrel`), blue enamel band + letterboard, a double-sided sign board standing on the crown (mid-depth, so no facing grows a row), `ac_unit`, `vent_fan`, `vent_pipe`
  -> h1 only, S/E/W/N. flat + vestibule all 6 conditions; railcar no `collapsed` (parts take no `conditions`, so its crown sign would stand over the hole). New palette (`prop: true`): ramps `diner_steel`, `diner_red`, `diner_teal`, `diner_blue`, `neon_pink`, `neon_teal`, `glass_block`; materials `diner_steel`, `diner_fluted`, `trim_steel`, `door_diner`, `diner_red`, `diner_teal`, `diner_blue`, `sign_neon_pink`, `sign_neon_teal`, `glass_block`, `roof_diner_barrel`
  - Shipped: sheet `buildings-diners`, gids 390001-391776 (68 variants: 2 models x 4 facings x 6 conditions + railcar x 4 x 5); models `tools/outdoor-building-generator/models/diners/diner-{flat,vestibule,railcar}.building.yaml`; map gen: Town Center `rooms[].art` 0.6 (shops 3, template 0.5, gun shops 0.5), `perChunk: 1`, weights in `CONFIG.buildings.sheets['buildings-diners']` (facings S 6 : E/W/N 1), S facing enterable into `CONFIG.dinerInteriors` (`interiorKind: 'diner'`). TODO: roadside placement on chunk-link roads (no road-edge lots yet); wall pairing (brick / concrete back-lot) not wired.
- [ART-IN-PROGRESS] Motel strip: room row `8x3`, `h1`, a row of doors (1 `enter`, rest `facade`), plus an office unit `3x3` `h1` `enter`, area: Region.DOWNTOWN roadside — roof: flat tar + `ac_unit` per few rooms, `vent_pipe`s; office: `mansard` or flat + `satellite_dish`
- [DONE] Gun shop / sporting goods (high-value loot landmark, 1 per downtown chunk max): `4x3`, `h1`, `enter`, area: Region.DOWNTOWN `town` — roof: flat tar + `ac_unit`, `roof_hatch`, `antenna`; fortified: `scrap_sheet`, `roof_rocks`
  -> Spec (approval gate waived, agent's defaults): 3 models, '90s small-town, no fantasy materials, shops-family layout (flat tar `fascia 3, parapet 2, rim 2`, 1-storey sign board under the parapet, steel back door art, auto side windows, windows authored per condition). brick = brown brick (`brick_brown`), two barred display windows either side of a black steel grille door (cell 2), black sign board; sporting = white-painted block (`block_white`), barred windows, green canvas awning over the long east window, red sign board, grille door (cell 1); fortified = red brick, front windows plated over with a steel plate and rusted corrugated scrap (bolt heads, `void` firing slits), plated back windows, side windows boarded, steel door (cell 2), a sandbag wall along the roof's south and east parapet with a gap, galvanized + ply `scrap_sheet`s weighed with `roof_rocks`, a rock heap, the hatch left open
  -> Roof (all): `ac_unit`, `roof_hatch` (`open` once abandoned), `antenna`, `vent_pipe` (brick / sporting); abandoned `roof_scatter`, abandoned-2 `roof_hole`. h1 only, S/E/W/N, all 6 conditions. New palette (`prop: true`): ramp `sandbag`; materials `door_grille`, `plate_rust`, `plate_steel`, `sandbag`. No tool change
  - Shipped: sheet `buildings-gunshops`, gids 410001-411344 (72 variants: 3 models x S/E/W/N x h1 x 6 conditions); models `tools/outdoor-building-generator/models/gunshops/{gunshop-brick,sporting-block,gunshop-fortified}.building.yaml`; map gen: Town Center `rooms[].art` 0.5 (shops 3 : template 0.5 : gunshops 0.5), `perChunk: 1`, weights in `CONFIG.buildings.sheets['buildings-gunshops']` (facings S 8 : E/W/N 1), S front door enterable into the gun shop interior (`interiorKind: 'gun-shop'`, `CONFIG.gunShopInteriors`: showroom + locked back cage). TODO: no `town`-type downtown chunk besides Town Center (AreaType.DESERT); no per-building loot tier beyond the gun-shop interior's cage; wall pairing (brick/concrete) not wired.
- [ART-IN-PROGRESS] Small police station: `6x4`, `h2`, `enter`, area: Region.DOWNTOWN `town` — roof: flat gravel + `ac_unit` x2, `antenna`, `satellite_dish`, `roof_hatch`; or `mansard`
- [DONE] Fire station with bay doors: `6x4`, `h2`, `enter` (bays + side door), area: Region.DOWNTOWN `town` — roof: flat tar + `ac_unit`, `vent_fan`, `antenna` (siren mast); or gable over the bays
  -> Spec (approval gate waived, agent's defaults): 3 models, '90s small-town firehouse, no tool change. All: two tall roll-up apparatus bays (art, z 1-21) in `trim_white` frames with a row of glass lites on closed doors, one steel person door (the real door) in a white frame, upper-floor windows, steel back door (art), auto side windows on both storeys, windows authored per condition. Siren = a civil-defence siren drum + conical cap on a short four-leg mast (a small `water_tank`: `r: 2.5, legs: 13`, `mat: turbine`, `cap_mat: roof_tin`), so it drops out over roof holes
  -> brick = red `brick`, flat tar, west bay run up (dark bay, `bay_floor`, oil), east bay down in galvanized `door_rollup`, door cell 4 + window, limestone name band (`frieze_limestone`) over the bays, `ac_unit`, `vent_fan`, `vent_pipe`, `roof_hatch`; gable = red brick 4x4 two-bay hall under a grey shingle front gable (ridge y, pitch 0.4, `overhang: 0`) with white bay doors (both down), name band and a louvred gable vent + 2x4 flat tar office wing east carrying the door, upper windows, siren, `ac_unit`, hatch; brown = `brick_brown`, flat gravel, door cell 0 (west), two white bays east (east one run up) under a black `sign_dark` board, 2 `ac_unit`s, `vent_fan`, `vent_pipe`, hatch
  -> h2 only, S/E/W/N, all 6 conditions (hatch `open` and `roof_scatter` when abandoned, `roof_hole` on abandoned-2). New palette (`prop: true`): material `firestation_door_white` (white sectional bay door, existing `siding_cream` ramp)
  - Shipped: sheet `buildings-firestations`, gids 450001-452928 (72 variants: 3 models x S/E/W/N x h2 x 6 conditions); models `tools/outdoor-building-generator/models/firestations/firestation-{brick,gable,brown}.building.yaml`; map gen: Town Center `rooms[].art` 0.5, `perChunk: 1`, weights in `CONFIG.buildings.sheets['buildings-firestations']` (facings S 8 : E/W/N 1), S person door enterable (default chunk interior). TODO: a fire station interior kind (apparatus bay, bunk room); no `town`-type downtown chunk besides Town Center; wall pairing (brick/concrete) not wired.
- [ART-IN-PROGRESS] Small medical clinic (stands in for the hospital): `6x4`, `h1`-`h2`, `enter`, area: Region.DOWNTOWN `town` — roof: flat gravel + `ac_unit` x2-3, `skylight`, `vent_fan`, `water_tank`; damaged: hole, `puddle`
- [TODO] Newsstand / kiosk: `1x1` or `2x1`, `h1`, `facade`, area: Region.DOWNTOWN path edges — roof: flat tin or `shed` tin, maybe `canopy` block awning
- [ART-IN-PROGRESS] Gas station (split into separate pieces, map gen assembles them): — roof: per piece below
  - Kiosk / convenience store: `4x3`, `h1`, `enter` — roof: flat tar + `ac_unit`, `vent_pipe` (see `canopies/gas-station`)
  - Canopy: `6x4` roof on 4 posts. Walk-under: only the posts collide, and the roof draws on a layer above the player — roof: `kind: canopy` block (flat on posts, `canopy_stripe` fascia); abandoned: `roof_rocks`, `moss_patch` (posts-only collider = follow-up)
  - Pumps, price sign: world objects, see TILE-IDEAS.md
  - area: Region.DOWNTOWN roadside, chunk-link roads
- [DONE] Concrete buildings: area: The Dead Zone, Outskirts East (shelled chunks), Region.DOWNTOWN — roof: flat tar/gravel parapet, `concrete` walls, `ruin_edge` (corner/side, `levels`) for broken ones; intact: `ac_unit`, `water_tank`, `antenna`; rubble `roof_rocks`, `puddle`, `moss_patch`
  - Many variations, needs to look like warsaw war-torn city, make buildings blown up and just the concrete/rebar sticking out
  - Some intact, some broken
  - Some of them are mostly intact and player can enter then (`enter`; broken ones are `facade`)
  - Small `4x3`, medium `6x4`, `h2`-`h3` (large = follow-up task, see Notes)
  - A mostly flat variation where it's just leftover building foundation/walls (`h1`, partly walkable inside the walls)
  -> Spec at sign-off (approval gate waived): standing blocks small `4x3` / medium `6x4` `h2`-`h3` `enter` (all 6 conditions); 5 shelled ruins (small shelled-corner, small gutted-front, medium shelled NE+SW, medium blown-front, medium west stub) `h2`-`h3` `facade`, intact/burnt only (the boarding recipes leave planks floating where `ruin_edge` took the wall); foundations `6x4` and `4x3` `h1`, S facing only, intact/abandoned-1/abandoned-2, inner slab cells walkable (new bldgen `walkable` key)
  - Shipped: sheet `buildings-concrete`, gids 150001-155760 (182 variants); models `tools/outdoor-building-generator/models/concrete/*.building.yaml` (9); map gen places it via `rooms[].art` in The Dead Zone (own `rooms[].buildings` 1-3), Outskirts East and Factory Grounds (2:1 with the grey template), S facing enterable. TODO: other Region.DOWNTOWN chunks (Industrial Zone, Warehouse District) left to the warehouse item.

**Industrial / power plant**
- [DONE] Medium Warehouse / Garages: `6x4`, `h2`, `enter` (roll-up door + side door), area: Industrial Zone, Factory Grounds, Warehouse District — roof: shallow gable tin (`pitch` 0.3) or `barrel` tin, `turbine_vent` row, `vent_fan`, `skylight`; abandoned: `skylight broken`, `roof_hatch open`, `stain`
  - mostly metal industrial looking
  - Variations in size in color
  -> Decided (approval gate waived): 5 models, all ribbed steel on a concrete-block knee wall (`block_base` decal), galvanized trim/flashing (`trim_galv`), roll-up bays = art (framed `door_rollup` cuts on the visible walls), the steel person door = the real door. `galv` 6x4 galvanized (`wh_galv`) shallow tin gable (pitch 0.3); `blue` 6x4 faded factory blue (`wh_blue`), 2 roll-ups + door between, dull tin gable; `barrel-tan` 6x4 buff (`wh_tan`) low galvanized `barrel` (rise 10); `green-office` 4x4 green (`wh_green`) tin-gable hall + 2x4 h1 cinder-block office (flat tar, AC, door in the office); `garage-rust` 4x3 galvanized walls, rusted tin gable (the size variation)
  -> Roof: `turbine_vent` row on the ridge, skylights (`broken` in abandoned/damaged/burnt/collapsed), `vent_fan`, `roof_hatch` (`open` when abandoned), `stain` (abandoned); windows a high clerestory row, states authored per condition. h2 only, S/E/W/N, all 6 conditions (abandoned-1's shared recipe adds roof moss; weighted down in map gen). New palette entries only (`prop: true`): ramps `wh_blue`, `wh_green`, `wh_tan`; materials `wh_galv`, `wh_blue`, `wh_green`, `wh_tan`, `trim_galv`, `block_base`
  - Shipped: sheet `buildings-warehouses`, gids 260001-264752 (120 variants: 5 models x S/E/W/N x h2 x 6 conditions); models `tools/outdoor-building-generator/models/warehouses/{galv,blue,barrel-tan,green-office,garage-rust}.building.yaml`; map gen `CONFIG.buildings.sheets['buildings-warehouses']`, `rooms[].art` Industrial Zone (warehouses 3 : template 1), Warehouse District (4 : 1), Factory Grounds (added at 2 beside concrete 2, template 1, bunkers 1), S facing enterable (generic industrial interiors). TODO: no auto-repair / loading-dock variants; walls `INDUSTRIAL_WALLS` still follow the chunk.
- [DONE] Auto repair shop, storefront with an open bay: `6x3`, `h1`, `enter`, area: Industrial Zone, Region.DOWNTOWN edges — roof: flat tar + `vent_fan`, `turbine_vent`, `ac_unit`; or `shed` tin over the bay
  -> Spec (approval gate waived, agent's defaults): 3 models, '90s independent garage, no tool change. `block-white` = white-painted cinder block, flat tar, office at the west end (steel door + storefront window), 2 roll-up bays (west run up, east down), red fascia with a dark-blue sign board over the bays; `brick-shed` = red brick, 4x3 two-bay shop under a galvanized tin `shed` (low north, pitch 0.15) with a blue sign board above the bays + 2x3 flat tar office east (door, window); `block-blue` = blue-grey painted block, flat tar, one wide open bay west, office east (door between 2 windows), red sign board along the fascia
  -> Open bay = `void` cut with the roll-up's bottom panels (decal) under the header, a dark concrete floor decal with oil stains (`oil_stain`); the office door is the one real door (roll-ups are art). Sign boards are fascia/wall decals (a roof-standing sign grew the N sprite). Roof: `ac_unit`, `vent_fan`, `turbine_vent`s, `vent_pipe`, `roof_hatch` (open when abandoned), stain/puddle/moss on abandoned. h1 only, S/E/W/N, all 6 conditions. New palette (`prop: true`): ramps `shop_white`, `shop_blue`; materials `block_white`, `block_blue`, `stripe_red`, `sign_blue`, `sign_red`, `oil_stain`, `bay_floor`
  - Shipped: sheet `buildings-autoshops`, gids 320001-321872 (72 variants: 3 models x S/E/W/N x h1 x 6 conditions); models `tools/outdoor-building-generator/models/autoshops/{block-white,brick-shed,block-blue}.building.yaml`; map gen `CONFIG.buildings.sheets['buildings-autoshops']`, `rooms[].art` Industrial Zone (warehouses 3 : autoshops 1.5 : template 0.5, template cut from 1) and Warehouse District (warehouses 4 : autoshops 0.5 : template 1), S facing enterable (default industrial interiors). TODO: other Region.DOWNTOWN edges (no "edge" placement yet); a garage interior kind (car lift, pit); oil stains on the apron outside the footprint are ground decor, not wired.
- [DONE] Pump house / small substation building (start of the sludge pipeline): `3x3`, `h1`, `facade`, area: Industrial Zone, Factory Grounds, Region.SWAMP edge — roof: flat concrete/tar + `vent_fan`, `vent_pipe`s, `roof_hatch`; or shallow gable tin
  -> Decided (approval gate waived, agent's defaults): 3 models, no `door:` key (`door: null`, steel door art only), louvred steel vents (`louvre` cuts in `trim_galv` frames), small faded-yellow warning plates. Brick pump house = `brick` under a shallow `roof_tin` side gable (pitch 0.3, `overhang: 4` so the walls sit 4 px in and the pipe fits inside the footprint), `vent_pipe` + `turbine_vent`, louvres in both gable ends and the back; block pump house = `cinder_block` under a flat precast slab (`hip` at pitch 0, walls inset 4, `extend: -3` all round: a 2 px tar-topped slab 1 px past the walls with a concrete curb, sprite stays 3x4 in every facing), `vent_fan`, 2 `vent_pipe`s, `roof_hatch` (`open` when abandoned); substation = poured `concrete`, flat `roof_gravel` parapet, double steel doors with a plate on each leaf, louvres on all four walls, `vent_fan`, `vent_pipe`, `roof_hatch`
  -> The sludge main: brick = painted iron pipe out of the front wall with a flange, down into a concrete collar; block = rusted pipe out of the east side into a collar (inside the footprint: a protruding pipe would leave the sprite when turned). Substation has no pipe. Brick sprite is 3x5 (the gable's back eave, as the 1-car garages), the other two 3x4
  -> h1, S/E/W/N. Brick: all 6 conditions; block / substation: no `collapsed` (slab roofs; the recipe's fallen beams are timber). New palette entries (`prop: true`): ramp `warn_yellow`; materials `sign_warning`, `pipe_iron`, `pipe_rust`. No tool change
  - Shipped: sheet `buildings-pumphouses`, gids 350001-350864 (64 variants: brick 4 facings x 6 conditions + block / substation 4 x 5); models `tools/outdoor-building-generator/models/pumphouses/{pumphouse-brick,pumphouse-block,substation-concrete}.building.yaml`; map gen `CONFIG.buildings.sheets['buildings-pumphouses']`, `rooms[].art` Industrial Zone 0.5, Factory Grounds 0.5, Southern Fields (swamp edge) 0.3, and `companions` of `buildings-warehouses` (0.3, so also Warehouse District). TODO: no pipeline run off the stub (world object / path work); wall pairing (concrete/brick) not wired.

**Farm** (area: `field` chunks, Southern Fields; farm: no area yet)
- [DONE] Barn, red and weathered: small `5x4` `h2`, medium `6x5` `h3`, `enter` (big double doors) — roof: `gambrel` tin/shingle (ridge y, end doors south) or `barrel` arched (`arched-barn`); `turbine_vent` cupola stand-in; abandoned: holes, `roof_moss`
  -> Shipped as: small `5x4` `h2` gambrel rusted tin; medium `6x5` `h3` gambrel grey shingle (2 vents); medium `6x5` `h3` arched (`barrel`) galvanized tin. Big X-braced double doors (art, white `trim_white` trim) on both ends + hayloft door; the real door is a walk-in door beside them (the game door is one cell). Abandoned-2 gets a roof hole, abandoned-1 `roof_moss`.
  - Shipped: sheet `buildings-barns`, gids 160001-164032 (72 variants: 3 models x S/E/W/N x 1 height x 6 conditions); models `tools/outdoor-building-generator/models/barns/{barn-small,barn-medium,barn-arched}.building.yaml`; map gen places 0-1 per Southern Fields (`rooms[].art`, `CONFIG.buildings.sheets['buildings-barns']`, outhouse companion 0.4), S facing enterable. Not on AreaType.FIELD (Outskirts East shares it). TODO: farm area.
- [DONE] Greenhouse, intact and shattered glass: `4x3`, `h1`, `enter` — roof: shallow gable in glass (needs a glass roof material, follow-up) or `solar_panel` rows as panes; shattered: `solar_broken`
  -> Shipped as 2 models (approval gate waived, agent's defaults): glass greenhouse, `glass_pane` walls + shallow gable (ridge x, pitch 0.35), white `frame_white` glazing bars, concrete footing, steel door; polycarbonate hoop house, `polycarb` corrugated walls + `barrel` roof (rise 9), `frame_galv` hoops, plank kickboard. Plants on benches show through (`glass_beds`). Palette-only (no bldgen change), `fascia: 0` + an eave-plate decal keeps the S sprite 4x4.
  -> Shattered = per-condition broken panes instead of `solar_broken`: `glass_cracked` / `polycarb_crazed` `stain` decals, pane-sized `roof_hole`s, broken/empty wall panes. Conditions `intact`, `abandoned-1`, `abandoned-2`, `damaged` (the shattered one: most panes gone), `collapsed`; no `burnt` (glass doesn't burn).
  - Shipped: sheet `buildings-greenhouses`, gids 210001-210864 (40 variants: 2 models x S/E/W/N x h1 x 5 conditions); models `tools/outdoor-building-generator/models/greenhouses/greenhouse-{glass,poly}.building.yaml`; map gen places them in Southern Fields (`rooms[].art` barns 2 : greenhouses 1, room `buildings` raised to 0-2), S facing enterable. TODO: farm area.
- [DONE] Grain silo / water tower stub (cut off at 3 tall): `2x2`, `h3`, `facade`, 1 facing (round) — roof: `spire sides: 8` low `height` (conical cap) on a 2x2 tower, or `water_tank` on a flat stub
  -> Spec (approval gate waived, agent's defaults): 3 models, round drums built as one big 16-sided `water_tank` feature (shades round; a box tower + `spire` would show square walls) on a 2x2 block. Galvanized corrugated grain bin and concrete-stave silo stand on a 2 px concrete pad (block `h: 1`, flat roof `fascia: 15, parapet: 14, rim: 0`), drum to z 44 + low tin cap so the sprite stays 2x5; wooden stave water tank on short legs on a 1-tile cinder-block pump house (flat tar, steel door art). Bin: ring seams, painted ladder, aeration fan box; stave silo: steel hoops, galvanized chute
  -> S facing only (model + sheet `facings: [S]`), `h3`, no `door:` key (`door: null`, facade). Conditions `intact`, `abandoned-1` (dulled drum/cap, recipe moss + grime), `abandoned-2` (rusted bin / stained staves / grey tank, rust caps, fallen tin sheet or rubble); no damaged/burnt/collapsed (recipe roof holes drop the drum feature). New palette materials (`prop: true`, existing patterns): `bin_galv`, `bin_galv_dull`, `bin_rust` (rollup = horizontal corrugations), `stave_concrete`, `stave_concrete_stained` (brick), `tank_wood_dark` (staves)
  - Shipped: sheet `buildings-silos`, gids 250001-250240 (9 variants: 3 models x S x h3 x 3 conditions); models `tools/outdoor-building-generator/models/silos/{silo-bin,silo-stave,water-tank}.building.yaml`; map gen places one beside a barn (chance 0.5, `CONFIG.buildings.sheets['buildings-barns'].companions`, weights in `CONFIG.buildings.sheets['buildings-silos']`). TODO(farm): no farm area; damaged/burnt silo variants need the drum to survive recipe roof holes.

**Swamp**
- [DONE] Abandoned boathouse: `4x3`, `h1`, `enter` from the land side, sits on the water edge, area: Region.SWAMP, lake shores (`river` chunks) — roof: gable tin rust or shake, `moss_patch`, hole; `shed` lean-to variant
  -> Spec (approval gate waived, agent's defaults): 3 models, weathered plank, no fantasy materials. Land end = south (walk-in door + window), water end = north: an open boat bay (void slip with water in it, header beam), seen in the N facing. tin = `planks` + `roof_tin_rust` gable ridge y (pitch 0.55); shake = new `planks_silver` (silvered cedar, `prop: true`, ramp `plank_silver`) + `roof_shake` gable ridge y (pitch 0.65), gable vent, stovepipe, shuttered window; lean-to = `planks` + `roof_tin_rust` `shed low: north` (falls to the water), galvanized `scrap_sheet` + rocks, tin wall patch
  -> h1 only, S/E/W/N, all 6 conditions; `moss_patch` on abandoned, `roof_hole` on abandoned-2, grime. Interior: `interiorKind: 'boathouse'` (`CONFIG.boathouseInteriors`, added by the interiors work)
  - Shipped: sheet `buildings-boathouses`, gids 290001-291680 (72 variants: 3 models x S/E/W/N x h1 x 6 conditions); models `tools/outdoor-building-generator/models/boathouses/boathouse-{tin,shake,leanto}.building.yaml`; map gen: Southern Fields `rooms[].art` 0.6 (ponds) and The Dead Zone 0.4 (river), new sheet option `anchor: 'water-north'` (`shoreSpots` / `planShoreGround` in `lib/structures.mjs`, planned water from `plannedWaterMask`): S facing only, the roof rows (and the footprint's back rows) over a 5x5 planned-water core, door row and approach dry, off fords; no shore = not placed. TODO: E/W-facing shores (a N-S river has none, and E/W doors aren't real), so many Dead Zone seeds place none.

**Military base** (area: checkpoint chunks 002/006/010, The Dead Zone, Outskirts East, Factory Grounds; military base: no area yet)
- [DONE] Concrete military bunkers (small and medium, no doors!): small `3x3`, medium `5x3`, `h1`, `facade` — roof: flat concrete (`concrete` walls, `roof_gravel`), `vent_pipe`s, `sod` patch via `moss_patch`; damaged: `ruin_edge`
  -> Spec (approval gate waived, agent's defaults): 4 models, palette-only (existing `concrete` walls, `roof_gravel`, `trim_concrete`; no new ramps). Flat slab roof, thick `fascia: 4` edge, `parapet: 1`; firing slits = `void` `subtract` parts in a 1 px embrasure recess on every wall (no auto windows, so condition recipes never board anything); 2 `vent_pipe`s, `moss_patch` sod patches (no green roof); no sandbags (skipped: nothing in bldgen to stack them, roof_rocks forces stone mats)
  -> pillbox `3x3` (one slit per wall); bunker `5x3` (3 front slits, 1 per end + back, a low concrete observation cupola with slits on the slab); blasted pillbox (`ruin_edge at: se, levels: 1`) and blasted bunker (`ruin_edge at: sw, levels: 1`, cupola moved east off the break)
  -> h1, S/E/W/N, all `facade`, no `door:` key (sheet `door: null`). Standing: `intact`, `abandoned-1`, `abandoned-2`, `damaged`, `burnt`; blasted: `intact`, `abandoned-1`, `burnt`. No `collapsed` (its fallen beams are timber)
  - Shipped: sheet `buildings-bunkers`, gids 270001-271152 (64 variants: 2 standing models x 4 facings x 5 conditions + 2 blasted x 4 x 3); models `tools/outdoor-building-generator/models/bunkers/{pillbox-small,bunker-medium,pillbox-small-blasted,bunker-medium-blasted}.building.yaml`; map gen rolls it via `rooms[].art` in Outskirts East (concrete 1 : bunkers 0.5), Factory Grounds (concrete 2 : template 1 : bunkers 1) and The Dead Zone (concrete 1 : bunkers 0.5), weights in `CONFIG.buildings.sheets['buildings-bunkers']`. TODO(military base): no area yet.
- [DONE] Bunker with blast door: `4x3`, `h1`, `enter` — roof: flat concrete + `vent_fan`, `vent_pipe`, `antenna`
  -> Spec (approval gate waived, agent's defaults): 2 models, bunkers palette (`concrete` walls, `roof_gravel`, `trim_concrete`, flat slab `fascia: 4, parapet: 1, rim: 3`), embrasure + `void` firing slits as `models/bunkers/`. The real 1-cell door is a 12 px steel blast door set in a 1 px concrete portal, in a steel frame with two hinges and a locking bar (`decal` parts); door `force: true` closed in every condition (no boarded / hanging blast door; the sheet's open frame still swings it in)
  -> standing: olive-drab door (new ramp `blast_olive`, materials `door_blast`, `blast_steel`; `prop: true`), front slit east of the door, end + back slits, `vent_fan`, `vent_pipe`, `antenna`, sod `moss_patch`; blasted: `ruin_edge at: se, depth: 0.45, levels: 1` (door at the west end survives), rusted door (`door_blast_rust`), rubble on the slab
  -> h1, S/E/W/N. Standing: `intact`, `abandoned-1`, `abandoned-2`, `damaged`, `burnt`; blasted: `intact`, `abandoned-1`, `burnt`. No `collapsed` (timber beams)
  - Shipped: sheet `buildings-blast-bunkers`, gids 300001-300672 (32 variants: 2 models x 4 facings x 5 / 3 conditions); models `tools/outdoor-building-generator/models/blast-bunkers/{blast-bunker,blast-bunker-blasted}.building.yaml`; map gen rolls it via `rooms[].art` 0.5 in Outskirts East, Factory Grounds and The Dead Zone, weights in `CONFIG.buildings.sheets['buildings-blast-bunkers']` (facings S 6 : E/W/N 1), S facing enterable (default chunk interior). TODO(military base): no area yet; no bunker-specific interior kind.
- [DONE] Quonset hut, half-cylinder (needs the 3D tool, a second-tier shape test): `4x6`, `h2`, `enter` — roof: `quonset` tin (exists: `roofs/quonset`), `turbine_vent`/`vent_pipe` on the crown
  -> Spec (approval gate waived, agent's defaults): 3 models, `quonset ridge: y` shell (a semicircle, h2 = 32 px; S/N sprite 4x8, E/W 6x6), the real 1-cell door in the south end wall (cell 2), small windows authored per condition, a louvred vent high in each end wall. galv = galvanized `roof_tin` shell, plain plywood end wall, wood door, 2 turbine vents + stovepipe; olive = olive-drab shell (`quonset_olive`) + olive corrugated end wall (`olive_ribbed`), a `2x1` `h1` front-gable entry vestibule carrying the steel door (hut block `4x5` behind it), 2 vent pipes + turbine vent; rust = `roof_tin_rust` shell, galvanized corrugated end wall with a plywood patch, rust streaks, steel door
  -> Crown vents: the quonset solid exposes no roof surface to features (`surface` skips its planes), so each model has a 2 px flat `spine` block buried under the crown (`rect: [1.9375, ...]`, flat `fascia: 1, parapet: 0, rim: 0`) that the vents stand on; no bldgen change. New palette materials only (`prop: true`, existing `blast_olive` ramp): `quonset_olive`, `olive_ribbed`
  -> h2 only, S/E/W/N, conditions `intact`, `abandoned-1`, `abandoned-2`, `damaged`, `burnt`; no `collapsed` (its fallen beams are timber planks, not steel ribs)
  - Shipped: sheet `buildings-quonsets`, gids 330001-332304 (60 variants: 3 models x S/E/W/N x h2 x 5 conditions); models `tools/outdoor-building-generator/models/quonsets/quonset-{galv,olive,rust}.building.yaml`; map gen rolls it via `rooms[].art` in Outskirts East (0.7), The Dead Zone (0.7) and Factory Grounds (0.5), weights in `CONFIG.buildings.sheets['buildings-quonsets']` (facings S 4 : E/W/N 1), S facing enterable (default chunk interior). TODO(military base): no area yet; no barracks / quonset interior kind; wall pairing (concrete) not wired.
- [DONE] Guard shack / checkpoint booth with a gate-arm slot: `2x2`, `h1`, `facade` (too small to enter). The gate arm is a world object — roof: flat tin with overhanging `canopy`-style slab, `antenna`
  -> Spec (approval gate waived, agent's defaults): 3 models, no fantasy materials, no tool change. steel = olive-drab flat steel panels (`gs_panel_olive`), galvanized trim, grey steel door with a vision pane, galvanized `roof_tin` slab with a black / yellow hazard-striped fascia (`gs_stripe_hazard` decals); block = bare grey `cinder_block`, white-painted steel slab (`canopy_top`) with a faded red fascia (`canopy_stripe`), steel door east, heater flue; ply = white-painted plywood (`gs_ply_white`), `trim_white`, wood door, weathered galvanized slab (`roof_tin_dull`), antenna cable down the front into a junction box. All: a window on every wall (states per condition), whip antenna centred on the slab
  -> Slab = the pumphouse-block trick, not a `kind: canopy` block: `hip` at pitch 0, walls inset 5 px, `extend: -2` all round, 2 px fascia, so the slab overhangs the booth 3 px all round inside the 2x2 cells and every facing stays a 2x3 sprite. A canopy block over an inset booth was tried and dropped: the booth walls only reach 13 px under a 3 px slab, the condition recipes' parapet bites cut yellow notches through the slab (its fascia face mats), and a non-flat booth roof z-fights the slab top
  -> "Gate-arm slot" = map gen leaves the road beside the booth clear (the arm is a world object, not placed). No `door:` key (`door: null`, facade). h1, S/E/W/N, conditions `intact`, `abandoned-1`, `abandoned-2`, `damaged`, `burnt` (no `collapsed`: timber beams under a steel slab). New palette (`prop: true`, `gs_` prefix): ramp `gs_hazard`; materials `gs_panel_olive`, `gs_ply_white`, `gs_stripe_hazard`
  - Shipped: sheet `buildings-guardshacks`, gids 430001-430432 (60 variants: 3 models x S/E/W/N x h1 x 5 conditions); models `tools/outdoor-building-generator/models/guardshacks/guardshack-{steel,block,ply}.building.yaml`; map gen: Outskirts East, Factory Grounds, The Dead Zone `rooms[].art` 0.5, `perChunk: 2`, weights in `CONFIG.buildings.sheets['buildings-guardshacks']`, new generic sheet option `anchor: 'opening'` (`openingSpots` in `lib/structures.mjs`, `roads` from `room.mjs`: openings' inner trail + arrival, cells below wall doors): the sprite 3-4 cells off the road, its spacing ring clear of it; no spot = a random one. TODO(military base): no area yet; gate arm / barrier world object not placed; wall pairing (concrete) not wired.
- [DONE] Barracks, single-story: `8x3`, `h1`, `enter`, area: military checkpoint chunks — roof: shallow gable tin or flat tar + `turbine_vent` row, `vent_pipe`s
  -> Spec (approval gate waived, agent's defaults): 3 models, no fantasy materials. white = white clapboard (`clapboard_white`), olive-drab trim, galvanized `roof_tin` gable ridge x (pitch 0.3), 4 turbine vents on the ridge, 2 vent pipes; olive = olive-drab clapboard, white trim, `roof_tin_dull` gable, 3 turbine vents, cinder-block furnace chimney, 2 vent pipes; block = grey `cinder_block`, flat tar (parapet), 4 turbine vents, 2 vent pipes, roof hatch (`open` when abandoned), small concrete hood over the steel door
  -> All: one real 1-cell south door (white/block cell 3, olive cell 4), long auto window row on every wall (recipes board/break them), wood ones on a `block_base` footing band with a 1-cell concrete stoop inside the footprint under the eave; no separate canopy (no room under an h1 eave). New palette only (`prop: true`): `siding_olive`, `trim_olive` (existing `blast_olive` ramp)
  -> h1 only, S/E/W/N, all 6 conditions (collapsed kept: wood-framed / joisted roofs). S sprite 8x5 (gable) / 8x4 (flat)
  - Shipped: sheet `buildings-barracks`, gids 370001-372736 (72 variants: 3 models x S/E/W/N x h1 x 6 conditions); models `tools/outdoor-building-generator/models/barracks/barracks-{white,olive,block}.building.yaml`; map gen: Outskirts East and The Dead Zone `rooms[].art` 0.5, weights in `CONFIG.buildings.sheets['buildings-barracks']` (facings S 4 : E/W/N 1), `interiorKind: 'barracks'` (the existing `barracksInteriors`), S facing enterable. TODO(military base): no area yet; Factory Grounds not added; wall pairing (concrete) not wired.
- [DONE] Motor pool garage with open bays: `6x4`, `h2`, `enter` — roof: `barrel` tin or shallow gable tin, `turbine_vent`s, `skylight`
  -> Spec (approval gate waived, agent's defaults): 3 models, US Army motor pool sheds, palette-only (existing `olive_ribbed`, `wh_galv`, `trim_galv`, `block_base`, `roof_tin`, `roof_tin_rust`, `bay_floor`, `oil_stain`; no new palette entries, no tool change). All ribbed steel on a concrete-block knee wall (`block_base` decal), galvanized bay frames; open bay = `void` cut 20 px tall, 12 px deep with the roll-up's bottom panels under the header and a dark oil-stained concrete floor; shut bay = recessed `door_rollup`; the steel person door is the one real door. No stencilled bay numbers (skipped)
  -> olive-gable = olive-drab walls, galvanized shallow gable (pitch 0.3), 3 south bays (west + middle open, east shut), door at the west end, 3 shut drive-through roll-ups on the north wall; galv-barrel = galvanized walls, low galvanized `barrel` (rise 10, `fascia: 0`), 2 wide bays (west open, east shut), door at the east end, one north roll-up; olive-rust = olive-drab walls, rusted shallow gable, 2 open bays with the door between, 2 north roll-ups. Roof: `turbine_vent` row on the ridge, `skylight`s (`broken` once abandoned/damaged/burnt), `vent_pipe`, `stain` on abandoned; side windows authored per condition
  -> h2 only, S/E/W/N, conditions `intact`, `abandoned-1`, `abandoned-2`, `damaged`, `burnt` (no `collapsed`: the recipe's beams are timber)
  - Shipped: sheet `buildings-motorpools`, gids 400001-402688 (60 variants: 3 models x S/E/W/N x h2 x 5 conditions); models `tools/outdoor-building-generator/models/motorpools/{olive-gable,galv-barrel,olive-rust}.building.yaml`; map gen `CONFIG.buildings.sheets['buildings-motorpools']` (facings S 4 : E/W/N 1, `interiorKind: 'auto-shop'`, so the door leads into a service bay), `rooms[].art` Outskirts East 0.5, The Dead Zone 0.5, Factory Grounds 0.3. TODO(military base): no area yet; no motor-pool interior kind (reuses `autoShopInteriors`); wall pairing (concrete) not wired.
- [DONE] Radio shack / comms hut with antenna stub: `3x3`, `h1`, `enter` — roof: flat tar + `antenna`, `satellite_dish`, `solar_panel`, `water_tank` (see `roof-accessories/radio-shack`)
  -> Spec (approval gate waived, agent's defaults): 3 models, no tool change. block = olive-drab painted cinder block (`block_olive`), olive trim, grey steel door in a steel frame, small window east of it; steel = olive corrugated steel (`olive_ribbed`) with galvanized corner posts and flashing, grey steel door, small window west; grey = bare grey `cinder_block`, olive steel door (`door_blast`), small window east. All: coax / power cables (`cable_black` decals) down the front wall into a steel junction box (`junction_box`, 1 px proud), over the parapet and across the deck to the mast and dish; a small side or back window
  -> Roof: flat tar parapet; antenna mast (h 14-16, 2-3 crossbars), `satellite_dish`, a row of 2-3 `solar_panel`s (`broken` in damaged / burnt), an olive steel `water_tank` stub (`tank_olive`, olive cap), steel one adds a `vent_pipe`; rocks / puddle / stain scatter on abandoned / damaged / burnt. Kit kept inside the centre of the deck so every facing stays a 3x4 sprite
  -> h1 only, S/E/W/N, conditions `intact`, `abandoned-1`, `abandoned-2`, `damaged`, `burnt` (no `collapsed`: its fallen slab grows the sprite a row and its beams are timber). New palette (`prop: true`): `block_olive`, `cable_black`, `junction_box`, `tank_olive` (existing ramps)
  - Shipped: sheet `buildings-radio`, gids 380001-380768 (60 variants: 3 models x S/E/W/N x h1 x 5 conditions); models `tools/outdoor-building-generator/models/radio/radio-{block,steel,grey}.building.yaml`; map gen: Outskirts East and The Dead Zone `rooms[].art` 0.4, `perChunk: 1`, weights in `CONFIG.buildings.sheets['buildings-radio']` (facings S 4 : E/W/N 1), S facing enterable (default chunk interior). Not a `companions` entry. TODO(military base): no area yet; Factory Grounds not wired; no comms-room interior kind; wall pairing (concrete) not wired.
- [DONE] Lab surface entrance building (the way into the underground lab): `4x4`, `h2`, `enter` (links to the lab once it exists) — roof: flat concrete + `vent_fan` x2, `ac_unit`, `roof_hatch`, `antenna`
  -> Spec (approval gate waived, agent's defaults): 3 models, an unmarked '90s government head-house, no fantasy materials. concrete = poured `concrete` (formwork), grey steel double door (cell 2); panel = tan precast panels (`lab_panel_tan`, seams) on a concrete plinth band, olive steel double door (cell 1); vestibule = poured concrete 4x3 `h2` main block + 2x1 `h1` concrete entry vestibule out front carrying the door (cell 1). All: the real 1-cell door is a 14 px steel double door (frame, meeting stile, push plates) `force: true` closed in every condition, under a cast concrete hood (`awning` in trim) with a wall-pack lamp above, a yellow warning plate, a card reader, a security camera on a front corner (small `awning` boxes), small high barred windows (`bars_iron` decals, states authored per condition), louvred intakes, conduit + junction box
  -> Roof: flat `lab_roof_concrete` slab (saw-cut joints), `fascia 4, parapet 2, rim 2`: `vent_fan` x2, `ac_unit`, `roof_hatch` (`open` when abandoned), `antenna`; panel adds a `vent_pipe`, vestibule a `vent_pipe` on its low roof; rocks / puddle / stain on abandoned / damaged / burnt, grime on abandoned. h2 only, S/E/W/N, conditions `intact`, `abandoned-1`, `abandoned-2`, `damaged`, `burnt` (no `collapsed`: slab roofs, timber beams). New palette (`prop: true`): ramp `lab_precast_tan`; materials `lab_panel_tan`, `lab_trim_tan`, `lab_roof_concrete`. No bldgen change
  - Shipped: sheet `buildings-lab`, gids 440001-441440 (60 variants: 3 models x S/E/W/N x h2 x 5 conditions); models `tools/outdoor-building-generator/models/labs/lab-{concrete,panel,vestibule}.building.yaml`; map gen: exactly one, in The Dead Zone (the plot's military endgame chunk) via a new generic `rooms[].landmarks` (sheet names placed first, before `art` rolls; `placeBuildings`), `CONFIG.buildings.sheets['buildings-lab']` S facing only, `perChunk: 1`, its door first in line for the chunk's interiors. TODO(lab): no lab yet, so the door takes the chunk's default interior; it is sealed if the world interior budget is spent (placement can also fail if no lot fits); no lab-specific wall pairing.
- [ART-IN-PROGRESS] Ventilation-shaft housing: `2x2`, `h1`, `facade` — roof: flat concrete + big `vent_fan` (w/d 12+), `turbine_vent`s

**Cross-cutting variant layers** (built once in the tool and reused on any building, not per-building art)
- [TODO] Door states: closed, open, broken off, boarded
- [TODO] Roof types: gable shingle, flat tar with AC units, corrugated tin, mossy/green (log cabin) — tool support now exists for all of these and more (flat, gable, hip, shed, quonset, saltbox, gambrel, mansard, barrel, spire; valley joins, dormers, canopies; AC units, fans, vents, hatches, skylights, dishes, tanks, solar, antennas; rocks, puddles, moss, stains, scrap; `ruin_edge`): see "Roofs" above
- [TODO] Rain weathering: water streaks, rust drips, moss on the north side
- [TODO] Graffiti overlay
- [TODO] Survivor-fortified: boarded windows, scrap barricades, "SOS" or blood symbols painted on walls (plot clues)
- [TODO] Collapsed roof: roof caved in, walls standing (distinct from burnt)

## Notes

When were creating the Sprite arc for given building? I think we could break it up into phases, like
1) get the wall texture built, basic shape of it
2) add overlay additives like windows (variations of windows), boarded windows, small holes, medium holes, empty door frames, tiny signs hanging, moss
  -> I think for the overlay elements that will be reusable for most buildings. We might need a couple variations of the windows, but otherwise I think we can share most of it.
3) different styles of that buliding (burnt, abandon, etc..)

---

Different height buildings.

We can add different height buildings from 1 tile high to 3 tiles high. If the buildings are too high and greater than three, it'll start to take up a lot of of the endgame screen, and the player can walk behind these building. If the buildings are too tall, it kind of breaks the illusion of the game and there's too much to see even if the building is far below us. That way I'm gonna keep it three tiles max. Most buildings will be 1 and 2 tall. Since it's a three tile max, this will even apply for the abandoned city buildings. When we build those concrete things in the broken smashed buildings, they won't be super tall. But it still needs to give us the feel like we're in a city. But for the sake of this 2-D game in the perspective, top down, the buildings won't actually be super tall.

---

This will focus on small and medium size buildings. Don't worry about large buildings like hospital or warehouse.. The tool can be extended to support those, but that's a follow up task.