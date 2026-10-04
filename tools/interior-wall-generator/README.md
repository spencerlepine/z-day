# interior-wall-generator

Redraws the grayscale `indoor-rooms` interior tileset (`template/`) in real materials — drywall,
wood panelling, cinder block, bunker concrete, timber-shored earth (cellars, mines) — into
`src/assets/sprites/tiles/objects/static/16x16-indoor-rooms-<material>.png` + `indoor-rooms-<material>.json`
(sheet name `indoor-rooms-<material>`), and can replace the canonical `16x16-indoor-rooms.*` sheet
in-place (`--ship-base`) so every existing room map draws the material with no gid changes.
The map generator assembles rooms from these pieces (`tools/seed-map-generator/lib/interiors.mjs`,
gid tables in `lib/tiles.mjs`).

```bash
cd tools/interior-wall-generator
python3 generate-interior-walls.py                           # every material, to output/ only
python3 generate-interior-walls.py drywall concrete          # just these
python3 generate-interior-walls.py --shadows-enabled false   # no baked shadows (default: true)
python3 generate-interior-walls.py --ship                    # material sheets into src/assets too
python3 generate-interior-walls.py --ship-base drywall       # ALSO overwrite 16x16-indoor-rooms.*
```

Needs numpy and pillow (`pip install -r requirements.txt`; the venv at
`tools/character-sprite-generator/.venv` already has both). A run takes a few seconds. Look at, per
material, `output/mockups/<material>-sheet-4x.png` (every named piece, labelled, solid pieces framed
red) and `<material>-rooms-3x.png` (five floorplans — a small box, a partitioned suite, a two-pier
corridor hall, a long hallway, and a 2-high mass-wall demo — assembled the way interiors.mjs
assembles them), and `output/mockups/compare-3x.png` (every material beside the grayscale template).

## How it works

- **The template is the source of truth, strictly.** `template.py` reads
  `template/16x16-indoor-rooms.png` by its SEVEN exact colours — outline `#3A3A50`, two cap whites,
  three face sages, two floor greys — so the template's own shading variants (the alt side runs, the
  grout) survive every re-skin, and `template/16x16-indoor-rooms.json` for pieces, names,
  descriptions and colliders. Nothing about a piece's shape is in code. The 32px authoring sheet
  (`template/32x32-walls-palette.*`) is the editing master: change it, re-halve, rerun.
- **Indoor walls are flush, full-tile art.** Unlike the outdoor walls there is no damage pass that
  removes pixels: a material only recolours classes and draws texture INSIDE them (seams, courses,
  baseboard, grime), and the build fails if a painted piece's silhouette differs from the template's
  by a pixel. Corners and seams therefore join exactly the way the template's do.
- **Textures are 16-periodic** (`materials.py`, `paint.py`), functions of a pixel's cell coordinates
  and — on a face — of its depth below the wall top. `template.face_depth` keeps a 4px-period
  texture (block courses) continuous up a 2-high wall's stacked cells (cap cell, `face_fill`,
  `face_end`).
- **Shadows are a flag.** `--shadows-enabled true|false` (default true) gates every baked shading
  touch — the under-cap face shade, the wall-base contact shadow, the cap's south lip — so the whole
  set can be regenerated flat later without touching art code.
- **Decor is baked variants, not openings** (`decor.py`). Fake windows (boarded / curtained / dark),
  posters, vents, grime streaks, riser pipes with a valve, hairline cracks, and the lore set — wall
  calendar, blood symbol, pinned area map, and the veteran bunkers' checklist / tally marks / last
  words / bare outline / empty brackets, and the shelter set's tornado-safety `emergency_poster` and
  yellow-and-black `shelter_sign` (storm cellar), and the root cellar's `root_tendrils` (roots broken
  through the lagging) and `root_tendrils_hanging` (a fringe of dangling roots, a cobweb), and the
  trailer's `window_blinds` / `window_blinds_broken` (a small aluminium window, venetian blinds shut or
  torn half out) and `ceiling_sag` (a water stain blooming under the cap), and the log cabin's
  `window_shuttered` (four panes between green plank shutters), `antlers` (a mounted rack) and
  `fireplace` (fieldstone chimney breast, mantel, embered firebox), and the garage / workshop's
  `pegboard` / `pegboard_empty` (tools hung in their painted outlines, or only the outlines left), a closed
  roll-up door three cells wide (`rollup_door_west` / `rollup_door` / `rollup_door_east`, run pieces) and
  `rollup_track` (the open door's steel track, on the band ends beside an entrance), and the storefront's
  `window_storefront` / `window_storefront_boarded` (a full-width plate-glass pane in an aluminium frame, a run
  of them one long shop window; plywood nailed over it), per-shop run decor (`movie_posters`, `new_releases`,
  `pharmacy_cross`, `health_poster`, `beer_neon`, `lotto_sign`) and `employees_only` (door casing plus an
  EMPLOYEES ONLY plate, on the band ends beside the stock-room doorway), and the motel's `art_cheap` /
  `art_cheap_crooked` (a seascape print in a thin gilt frame; knocked askew, torn to the backing),
  `window_curtain_heavy` (heavy lined drapes drawn shut under a valance) and `key_rack` / `key_rack_empty`
  (the office's key board, every hook with its key and fob — the key mechanic's prop — or stripped), and the gas station kiosk's `cigarette_ad` (tobacco price board) and
  `ice_cold_sign` (blue ICE COLD drinks sign), and the farmhouse's `cross_stitch` / `cross_stitch_crooked`
  (a framed stitched-heart sampler; knocked askew, glass cracked), `shotgun_rack` / `shotgun_rack_empty`
  (a two-peg wall rack with its double-barrel, or bare) and `cellar_door` (the root cellar's padlocked
  Z-braced plank door, decor only) — are drawn over a COPY of a face-bearing piece, on face
  pixels only, so the variant keeps its base piece's silhouette, collider and connecting edges and
  drops into any run the base can. 1-high walls use `wall_run_north_*`; tall walls use
  `mass_face_start_*` (streaks), `face_fill_*` (windows, posters, lore, pipes, cracks) and
  `face_end_*` (vents, pipes, cracks). A pipe runs off its face top and bottom, so stacked tall-wall
  cells continue it. They sit in rows 10+ of each material sheet, `firstgid + 100 + k`; past 100 tiles
  they continue at `firstgid + 300` (rows 30-39, `DECOR_OVERFLOW`, after the weathered rows), and `DECOR`
  is append-only: a new kind goes at the end so no shipped gid moves.
- **See-through walls are materials, not new pieces.** `cage` (1px bars + crossbar over a fixed dim
  "beyond" tone) and `glass` (panes, mullions, a diagonal glint) re-skin the same template pieces,
  so they corner and join exactly like every other wall. The beyond-tone is not any floor, so a
  cage reads right in whatever room it stands.
- **Gids are append-only.** Each material owns 1000 gids (`FIRSTGIDS`): drywall 60001,
  wood-panel 61001, cinderblock 62001, concrete 63001, wallpaper 64001, clinical 65001,
  sewer-brick 66001, steel 67001, stone 68001, cage 69001, glass 70001, wallpaper-floral 71001, wallpaper-trellis 72001,
  drywall-painted 73001, shored-earth 74001, wood-panel-dark 75001 (dark 70s trailer paneling), log 76001 (stacked
  round logs, chinking, sawn log ends at cap corners — cabins, sheds, ranger stations, barns), stud-plywood 77001
  (bare 2x4 studs and fire blocking over plywood sheathing — garages, auto shops, sheds, barns), drywall-commercial
  78001 (storefront mauve-taupe drywall; its face `ceiling_trim` bakes a drop-ceiling edge strip along every
  wall top, black vinyl cove base), cinderblock-painted 79001 (motel block under cheap cream-peach paint,
  soft painted-over joints, brown rubber base) (50001-54xxx are the
  outdoor wall materials).
  A new material takes the next free thousand. Piece k of a material is `firstgid + k`, with k the
  template gid minus 4201 — same layout, names, and colliders as the template.
- **Weathered twins** (`weather.py`). Every named base piece again at `firstgid + 200 + k` (rows
  20-29), recoloured only — grime blotches, a water streak down a face, a chipped cap, floor dust —
  and nothing within 2px of a cell edge or on an outline, so a weathered piece meets a plain one
  exactly. The build fails if a twin moves its silhouette or touches the margin. Decor keeps 100-199 and 300-399.
- **`--ship-base` ships only the 10x10.** `trees` owns gid 4301+, so the canonical
  `16x16-indoor-rooms.*` can never grow; decor exists only in the per-material sheets. The game
  registers every `static/*.json` (`SpriteAtlas.ts` glob), so a shipped material sheet is live as
  soon as a map uses its gids. Currently shipped base: **drywall**.

## Rules

- Never edit a generated PNG or JSON; edit the template, a palette or a texture recipe and rerun.
- Never delete `template/` — it is the only copy of the grayscale master; the shipped
  `16x16-indoor-rooms.*` gets overwritten by `--ship-base`.
- Rooms are 1 or 2 walls tall at most (`wh1`/`wh2` in `.dev/features/INDOOR-ROOM-CHECKLIST.md`).

## In the map generator

`tools/seed-map-generator` paints every room in the template gids, then `skinInteriorWalls`
(`lib/interiors.mjs`) moves it onto its material as the room's last pass and lists
`indoor-rooms-<material>` as the room's tileset. The material is rolled per building from
`rooms[].interiorWalls` (e.g. `INDUSTRIAL_INTERIORS` on the industrial chunks), else
`CONFIG.interiorMaterials.byRegion[region]`, and nested back rooms inherit it. Decor:
`CONFIG.interiorMaterials.decor` (chance per plain north-run cell, weights per kind, `byMaterial`
multipliers — bunkers grow pipes, stone grows cracks and blood), with `windowless` materials never
rolling a fake window and `noDecor` (cage, glass) never rolling any. **The house wall set** — drywall,
drywall-painted, wallpaper, wallpaper-floral, wallpaper-trellis, wood-panel, clinical, plus the
`photo_frame` / `photo_frame_crooked` / `light_switch` / `outlet` / `door_trim` decor — is drawn per
zone by `CONFIG.houseInteriors` (`HOUSE_WALL_SET`, lib/houses.mjs), `door_trim` on every band end
beside a doorway. A new material here needs only
a sheet shipped with `--ship` and a weight in one of those tables.

**Mixed-material rooms.** `rollPartitionMaterials` can build a room's interior partitions — each
pier, and the side room's wall — in a second material (`CONFIG.interiorMaterials.partitions`, per
room material, e.g. concrete rooms get cage bars, clinical rooms get observation glass). One
partition material per room, each partition taking it with `partitionShare`. Only a partition's
body changes; its tees into the ring stay in the room's material, so a material seam never crosses
the ring. The room lists every sheet it drew from in `tilesets`.

**Tall walls, weathering, lore, bunkers.** A room's north wall is 2 high with
`interiors.perimeter.tallNorthWallChance` — `wall_run_north` over `face_end`, stacked as the
reference room does, with doorways cut through as a slot and piers dropping through the face. That
lower face row decorates: a pipe on the run continues down into it, else it may roll `decor.lowKinds`
(vents, cracks). Plain cells take their weathered twin with `weathered` (walls) / `weatheredFloor`.
`CONFIG.bunkers` places AUTHORED rooms (`placeBunker`): fixed size and wall height, no pier layout,
and `lore` pinning decor by hand (`resolveLorePins`): `{ decor, x }` on the north run, `{ decor, x, y }`
on an exact cell, or `{ decor, on: ['partition', 'mass', 'north'] }` — the first kind of wall that has
room, picked by seed, so a pin needs no knowledge of the layout its room rolls. Mass faces take lore
through their own decor tiles (`mass_face_start*_calendar` / `_blood_symbol` / `_wall_map` / `_poster`);
cage and glass partitions never take it. Chunk 0's bunker pins the "Day 20" calendar, and
`rooms[].interiorLore` pins into a chunk's first building interior (Residential South: the scientist's
blood mark, `SCIENTIST_MARK`). A room with lore rolls no other run decor. The bunker is entered through the `bunker_hatch` interactable
(tools/object-tile-generator `models/bunker-hatch/`): opened by hand, walked over, the open shaft
the way down. In a 2-high room the side room's partition is 2 high too (`layout.tallPartitions`),
its face row in the same material as its run; piers already show a two-cell face. Wide 2-high rooms
may stand free MASS walls (`interiors.masses`, `paintMasses`): a cap row, maybe a second, the face-start
row and a face end — each placed only where it leaves the floor one connected region. Authored rooms
take `exitType` (the bunker climbs out by the `bunker_ladder`) and `furniture` on the objects layer
(`{ sheet, object, x, y }`, e.g. tools/object-tile-generator's `bunker-props`).

## TODO (next checkpoints)

- Crowbar / body-armor PICKUPS in the bunker (the tool shelf only draws them).
- Research-diagram and zombie-design posters as their own lore kinds (today's `poster` is generic).
