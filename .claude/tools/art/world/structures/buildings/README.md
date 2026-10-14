# outdoor-building-generator

Turns building models written as text (`models/**/*.building.yaml`) into building exterior sprites in
the game's projection: every facing (S, E, W, N) and wall height (h1-h3), plus mockups to judge them.
Exteriors only. Status: **prerequisite tool, phases 1-6** — box shapes, rotations, heights, flat roofs,
wall materials; multi-block shapes (L, T, main + side shed / back wing / attached garage); overlays
(windows, door states, boarding, holes, signs, awnings, chimneys, porches, moss / grime / rust);
condition variants (abandoned x2, damaged, burnt, collapsed roof, opt-in fortified x2, mossy x2); cross-cutting layers
(painted messages and symbols, blood, barricades, rust / water drips, north-side moss); pitched roofs (gable, hip, shed,
quonset, saltbox, gambrel, mansard, barrel, spire) in shingle, shake, tin, sod and split logs, valley
joins and dormers; roof equipment and clutter (AC units, fans, vents, hatches, skylights, dishes, tanks,
solar panels, rocks, puddles, moss, scrap); canopies on posts; shelled concrete ruins; game sheets +
door atlases (`sheet`, not shipped). Sheet packing / gids / shipping to `content/art-v2` come later; nothing here touches the game.

```bash
cd .claude/tools/art/world/structures/buildings
python3 -m bldgen mockups                         # the box family -> output/mockups/box/*.png
python3 -m bldgen mockups models/shapes           # any family folder -> output/mockups/<folder>/
python3 -m bldgen mockups-all --out DIR            # EVERY models/<family>/ folder's sheets -> DIR/<family>/ + DIR/failures.log
python3 -m bldgen mockups-contact --before D --after D   # every model, flags off | on, contact sheets -> <after>/contact-*
python3 -m bldgen overlays                        # every overlay on the test house -> output/mockups/overlays/
python3 -m bldgen mockups --shadow-enabled false  # any command: no cast shadows (building or ground)
python3 -m bldgen render models/box/small.building.yaml --condition burnt   # one condition variant
python3 -m bldgen sheet sheets/buildings-box.sheet.yaml           # pack the game sheet -> output/sheets/
python3 -m bldgen sheet sheets/buildings-box.sheet.yaml --ship    # ...and into content/art-v2 (see below first)
python3 -m bldgen render models/box/*.building.yaml   # per model: every facing x height + preview.png
```

## Quick look (`--preview-only`)

Iterate with this, not a full build: it renders only what one or two small previews need and writes them to `output/preview-only/` (git-ignored). It never writes `content/art-v2`, sheets, JSON, keys, locks or registries. Run the full command once the preview looks right.

```bash
python3 -m bldgen render --preview-only models/<family>/<name>.building.yaml
python3 -m bldgen sheet --preview-only sheets/<sheet>.sheet.yaml     # its first two objects
```

Needs numpy, pillow, pyyaml (`pip install -r requirements.txt`). On a box without them:
`uv run --python 3.12 --with 'numpy<2.3' --with 'pillow<12' --with pyyaml python -m bldgen mockups`.
A full mockup run takes ~2 s. Deterministic: same file, same pixels.

## The projection (why this is not a fork of the object/character tools)

Those tools render a 35° orthographic camera, which foreshortens the ground, so a 4x3 footprint
would not land on 4x3 map cells. Here a screen row is the line `y + z = const`: one tile north on the
ground and one tile up a wall are both 16 px up the screen. So a building of footprint `W x D` tiles
and wall height `h` tiles is a sprite of exactly `W x (D + h)` cells:

- the **bottom D rows are the footprint** — solid, the collider (red in `grid-4x.png`);
- the **top h rows are roof over open ground** — walk-behind (blue): an entity there is drawn behind;
- only **top faces and south faces are visible**; east/west walls are edge-on (the 16-bit town look).

Consequence for facings: a door on an east, west or north wall cannot be seen, and the game only has
south doors (`AGENTS.md`). E/W/N facings are the same parts turned — footprint swapped, roof
features and the visible wall moved — so they suit `facade` buildings or a second, south door.

## How it works

- `bldgen/geometry.py` — solids are convex polytopes (planes `n.p <= d`): a box today; a wedge, gable
  prism or hip roof is the same code with other planes. A scene is additive solids minus subtractive
  ones (door recess now; later window recesses, holes, missing chunks). Rays are cast exactly
  (Cyrus-Beck), one per pixel centre, so edges sit on whole pixels.
- `bldgen/model.py` — model -> solids. A building is one or more **blocks** (boxes on the ground, each
  with its own height and material overrides). Blocks of one height share one roof: the parapet is
  the union's outline eroded by `rim`, so an L has one continuous ring, while a lower block keeps its
  rim against a taller block's wall. Authored facing south; `build(model, facing, height)` rotates by
  90° steps and re-anchors the footprint. Roof builders live in `ROOFS` (only `flat` so far: parapet
  ring, trim band down the facade, recessed deck). Upper storeys get a band (trim + shadow line).
  Open ground inside the sprite (an L's notch) takes the building's cast shadow, translucent.
  `--shadow-enabled false` (any command, default true) drops every cast shadow, on the building and on
  that ground; tones, bevels, outlines and inner lines stay, so a roof still reads.
- `bldgen/render.py` — N.L tone bands per material, cast shadows (light from the south-west, high:
  the parapet's west/south rims shade the deck, a door lintel shades its recess), a lit bevel on top
  edges that fold over a south face, inner lines on the far side of depth jumps, and the silhouette
  outline drawn *inside* the sprite (a building fills its cells exactly; nothing hangs over a neighbour).
- `bldgen/textures.py` — 16-periodic wall patterns in (px along face, px up from ground) and roof
  patterns in (x, y): clapboard, planks, brick, cinder, corrugated, tar, gravel, door boards.
- `palettes/buildings.yaml` — ramps (5 tones, dark -> light) and materials (ramp + pattern + flags).
  Add colours there, never inline. A patterned material added later carries `prop: true` so the older
  families' `materials-3x.png` (every patterned material) stays as it was.
- `bldgen/mockup.py`, `cli.py` — previews on real ground tiles with the player sprite for scale.

## Model file

```yaml
name: box-small
footprint: [4, 3]          # tiles, W x D, facing south
heights: [1, 2]            # wall heights to render (tiles, 3 max); the first is the default
facings: [S, E, W, N]      # default all four
entry: enter               # enter | facade (metadata for map gen later)
seed: 13                   # reseeds texture noise
materials: {wall: siding_grey, roof: roof_tar, trim: trim_concrete, door: door_wood}
roof: {type: flat, fascia: 3, parapet: 2, rim: 2, storey_band: 1}   # px
door: {x: 12, w: 9, h: 13, depth: 2, sill: 1, frame: 1}             # px; x may be "center"
parts:                     # extra boxes, px, south-facing coordinates; may use W D H deck door_x ...
  - {box: [6, "D-10", "deck", 12, "D-5", "deck+3"], mat: metal_ribbed, tag: roof-hatch}
    # subtract: true cuts a hole; decal: true only repaints the surface inside it
    # uncut: true (opt-in) stands through subtractive parts: a pavilion's posts in its cut-open band
    # conditions: [intact, damaged-1] limits a part to those variants, like a feature's `conditions`
```

Multi-block (`models/shapes/`): `blocks` replaces `footprint`; the bounds are the footprint.

```yaml
blocks:
  - {rect: [0, 1, 4, 5]}                                        # tiles [x0, y0, x1, y1], south-facing
  - {rect: [4, 0, 6, 4], h: 1, materials: {wall: metal_ribbed}} # h: tiles or an expression in h ("h-1"), 1..3
door: {block: 0, x: 26, w: 9, h: 13}       # x/parts are relative to that block; W D H deck are the block's
parts:
  - {block: 1, box: [3, -1, 1, 29, 2, 12], mat: door_rollup, subtract: true, tag: garage-door}
```

Opt-in, for taller and sloped city buildings (`models/city/`; unused keys change nothing):
`max_height: 5` on a model lifts the 1..3 clamp on its blocks' `h` (an office tower h5 behind a
podium h1, the sprite grows to `D + 5` rows); `ramp: east|west|north|south` on a part slopes its
box's top down from `z1` at that end to `low` px above `z0` at the other (a ramp; pair
with `uncut: true` to stand it in a cut-away block).

A shaped building's sprite is still its bounds' cells; cells no block covers are transparent ground
(collider: one rect per block, `colliders_px` in the per-sprite JSON; red in `grid-4x.png`).

Open floor inside the footprint (a ruin's slab, `models/concrete/foundation`): `walkable: [[x0, y0, x1,
y1], ...]` tile rects, south-facing like `blocks`. Those cells leave the colliders (the rest of the
footprint is cut into rects round them), so in a sheet they carry no collider: walkable, not depth
sorted, drawn under entities. Keep any wall that would fall over them (a wall facing the camera,
its top rising into the cell north of it) out of the model, or the facing out of `facings`.

Opt-in round shapes (`models/airport/`): a part may be a `prism` instead of a `box` — an n-sided
upright prism in block-local px, `{prism: {c: [cx, cy], r: R or [rx, ry], z: [z0, z1], sides: 16,
taper: 1, angle: 0, clip: [x0, y0, x1, y1]}}`: `taper` < 1 narrows the top (a tower shaft), > 1 flares it
(a glass control-tower cab); `angle` turns it (0 = a flat face square to the south); `clip` cuts it to a
plan rect (a half-hex bay, one facet's broken pane as a `decal`). `mat`, `decal`, `subtract`,
`uncut`, `conditions` as on a box. A part may rise above every block (the sprite grows to fit). A block
with `kind: footprint` draws nothing and only gives its rect as a collider, so prisms standing on it are the
building (a rotunda, a tower shaft); conditions, windows and walls skip it.

Rules: the highest point is `H` at the north edge (so the sprite top is the parapet); nothing may stick
out south at ground level (it would fall below the sprite). The build warns if a solid leaves the sprite.

## Overlays (`bldgen/features.py`)

Built once, used by every building. Wall features are authored in a **wall frame** — `wall:` is the
model's own `south | east | north | west`, `x` px along it from its left end as seen from outside
(or `center`), `z` px up — so one definition works on any wall of any block, and turning the model
brings each wall to the camera. Features on a wall that is edge-on in a facing are left out (they
would only notch the outline).

```yaml
door: {x: 34, w: 9, h: 13, state: closed}   # closed | open | broken | boarded | barricaded; wall/block as below
windows:                                    # auto rows: every storey of every listed wall, spaced,
  spacing: 20                               #   skipping the door and wall another block covers
  w: 8                                      # opening px (h: 7, z: 4 above each storey's floor)
  walls: [south, east, north, west]
  state: intact                             # or weights: {intact: 3, broken: 1, boarded: 1, shuttered: 1}
features:
  - {type: window, wall: east, x: 10, z: 20, state: shuttered}   # intact | broken | boarded | shuttered | empty | scrap
  - {type: hole, size: medium, x: 52, z: 20}                     # small | medium | large, or w/h; ragged
  - {type: sign, x: 28, z: 18, w: 24, h: 6}
  - {type: awning, x: 30, z: 14, w: 17, depth: 5}
  - {type: chimney, x: 60, y: 24, h: 8}                          # block-local roof px
  - {type: weather, kind: moss}                                  # moss | grime | rust_streaks; u0/u1/z0/z1/band
  - {type: roof_moss}
  - {type: ac_unit, x: 8, y: 40}                                 # roof equipment: see Roofs
blocks:                                     # a porch is a block with `kind: porch`: deck, posts,
  - {rect: [1, 0, 4, 1], kind: porch, h: 1} #   rails with a gap for the steps, its own roof
```

Roof equipment and clutter (`ac_unit`, `vent_fan`, `turbine_vent`, `roof_hatch`, `vent_pipe`,
`skylight`, `satellite_dish`, `water_tank`, `solar_panel`, `antenna`, `roof_rocks`, `puddle`, `stain`,
`moss_patch`, `scrap_sheet`, `roof_scatter`, `dormer`, `ruin_edge`) are features too: see Roofs. Window
state `louvred` is a belfry's slatted opening.

How they are made: openings are cut (subtractive solids; the cut shows glass or the dark inside, a
hole's floor shows the wall). Frames, mullions, storey bands are decals. Sills, shutters, signs and
awnings stand 1 px proud and cast shadows. **Boarding** is separate planks, `uncut` so the opening
behind does not cut them: one of four jobs per opening by seed — rows (uneven ends, odd short one),
an X, rows with one thrown across, sparse with one hanging off a nail — tilted planks are slanted
prisms (`Wall.add_planes`), three plank tones mixed, the dark inside showing through the gaps.
Weathering decals carry a `coverage` noise (textures `COVERAGE`): moss blotches thinning upwards,
streaks running down; `darken: 1` keeps the wall and drops a tone (grime) instead of repainting.

Game note: the door in these sprites is art; the game's door is an interactable in the door cell,
south walls only. Cutting that cell out (and the open/closed frames) comes with sheet packing.

Flat-roof coping (opt-in, `roof.edge`, flat roofs only): `bevel` = a lit 1 px top lip over a dark under-lip
(`edge_w` = lip px); `chamfer` = a 45 degree cut, `edge_w` px legs (default 2), foreshortened like any
prism; `round` = three facets (lit, mid, shaded) of radius `edge_w` (default 2). Chamfer and round cut
only the edge that faces the camera in that facing, so the sprite still fills its cells. Prototypes:
`output/mockups/revamp/models/`.

Flat-roof ring styles (opt-in, flat roofs only, round 2; one wins: lip, then wide chamfer, then cap, then `edge`; the sprite
size and the `deck` / `rim` / `parapet` the roof features read stay consistent; prototypes `output/mockups/revamp/round2/models/`):

- `lip: inset` (+ `lip_w` ring px, default 3; `lip_h` px from the ring top down to the deck, default 2): a chunky raised ring
  grown inward from the edge, the deck recessed. Its top is a tone lighter; the far side's inner wall (the face the camera sees)
  a tone darker, so the height reads. `lip_h` over `fascia` lowers the deck below the wall top (a door recess or hole cannot cut it).
  Flags `--roof-lip inset-wide` (3 / 2) and `inset-tall` (2 / 4).
- `edge: chamfer` + `edge_blend: true` (+ `edge_w` 4..6, `edge_rise` default half of `edge_w`, at most `fascia`): the ring is `edge_w`
  px wide and its top falls from the roof height at the inside to `edge_rise` px lower at the outer edge, on the camera side and the
  two sides (the far side stays square, so the sprite height is unchanged; the top corners are cut). The outer half of the facet is the
  wall material, the inner half the roof material, mitred at the corners. It covers the top `edge_rise` px of the facade. Flag `--roof-chamfer N`.
- `cap: overhang` (+ `cap_w` default 1: overhang is `cap_w + 1` px on the camera side, 1 px on the sides where the sprite clip
  swallows it; `cap_h` default 2; `cap_mat` default `cap_dark`): a dark coping ring over the parapet that overhangs the facade. The
  cap throws no cast shadow (that would drop a detached band down the wall); a 2 px shade band sits under it instead (`cap_shadow`).
  It hides the top of the facade (a sign in the top 4 px). Flag `--roof-cap dark`.

Vertical corners (opt-in, flat-roofed blocks; keys on a block or the model): `corner: chamfer|round|notch`,
`corner_r` px (chamfer: leg along each wall; round: radius, 3 tangent facets; notch: square side, default 16 =
one cell; others default 8), `corner_which: [sw, se, nw, ne]` (default all, model-local). Vertical prisms, so
they foreshorten like any wall; the cut goes through wall, deck and parapet and the parapet is rebuilt along
it (plain trim, no `roof.edge` coping there). A corner touching another block is an error; keep doors and
windows off the cut. Pitched blocks keep `roof.chamfer` (same planes, `bldgen/corners.py`). Prototypes
`corner-a|b|c` in `output/mockups/revamp/models/`.

Shaped footprints (opt-in, `cut_colliders: true` on the model; `bldgen/footprint.py`): the colliders follow the plan
instead of one rect per block. The plan is each block's rect minus its `corner` cuts (chamfer / round / notch, so
chamfered front corners are `corner: chamfer, corner_which: [sw, se]` plus the key), plus any prism part with
`collide: true` (a rounded end, an angled half-hex bay: stand the prism on a `kind: footprint` block, whose own rect
then adds nothing). L / T / setback wings are plain blocks (`h: "h-1"` steps one down). It is sampled on a `cut_step`
px grid (default 4, divides 16) and cut into vertical strips (`colliders_px`, the sheet's `footprint`). In a sheet a cell
the plan fills is `solid: true`, a half-filled cell lists its strips as `solid: [boxes]`, and roof cells over open
ground carry every strip under their columns. Strips are vertical so depth sorting stays right: a notch open to the
south leaves strips touching the cell top (never sorted, so an entity in the notch stands in front), one open to the
north leaves strips on the cell floor (sorted at the cell bottom, so an entity there stands behind). The collider is a
staircase (up to `cut_step` px inside or outside the art). Keep the door cell whole (the sheet warns), and the plan
must still span its bounds (the build warns). Not with `walkable`. Map placement: `placeSheetBuilding` takes the
footprint bbox of the strips, which is the block bounds, so nothing changes for it; the cut cells keep their tiles
(ground shows through, no collider), so props and spacing treat the corner as built-up. Prototypes `footprint-a|b|c`
(chamfered front corners, T with a stepped wing and notched back, diner with rounded end and angled bay) in
`output/mockups/revamp/models/`.

Wall relief (opt-in, `bldgen/walls.py`; built on the wall that faces the camera, so every facing has it; not on quonset blocks or
blocks with `corner` cuts; flags `--ledges`, `--base seeded`; prototypes `output/mockups/revamp/round2/models/`):

- `ledge: {w: 1-3, mat, storeys}` a real cornice box at each storey line `k * 16` of a multi-storey block (h1 has none): `w` px out of
  the wall, lit top face (material `bevel`), 1-2 px front face, the wall a tone darker under it (`ledge_shadow` decal; the solid throws no
  cast shadow, a 3 px cornice's would run 10 px down the wall). `mat` defaults to the block's `trim`; `storeys` is `true` or a list of k.
  It sits in the free band between window rows (rows `k*16-3 .. k*16+1`, shifted up to 3 px to clear a sign or door) and stops short of
  doors, windows, signs and holes (and where another block stands against the wall). It replaces the decal `storey_band` on that storey.
  Side walls are edge-on in a facing, so the ends run flush with the sprite edge (no clip warning). Doors taller than 12 px leave a gap.
- `base: {kinds: [plinth, footing, curb, bevel, panels], seed}` the foot of the wall is cut into seeded 6-16 px segments (same in every
  facing), each plain, one of the enabled kinds, or stepped up: `plinth` (3-5 px), `footing` (2-3), `curb` (a pale lip), `bevel` (a splayed
  plinth) stand 1 px proud with a lit top row; `panels` are 5-9 px skirt panels, proud or flush with the wall bottom raised 1-2 px. A
  stepped-up segment (`footing`, `curb` or `panels` enabled) has the wall cut away below 1-2 px (the ground shows), so the silhouette
  steps instead of one dead-straight line. Height is capped under window sills, signs and parts near the ground, and the door's whole
  cell, a bay door and anything not open air stay clear. Footprint rows, colliders and sprite size do not change (nothing goes more than
  1 px out). Materials `base_*` pick pale on dark walls and dark on light ones (override with `mats: {plinth, footing, curb, panels}`).

Masonry depth (opt-in material keys): `indent: indent_brick|indent_course` replaces `pattern` on walls with real
1 px joint lines (shadow in the joint, a lit lip on the row under it); `jitter: n` drifts each unit up to n tones.
`indent_course` is cut stone in 4 / 8 / 4 px courses with a rusticated bottom 8 px (bossed 8 x 8 blocks, deep
joints). Materials `brick_indent`, `brick_jitter`, `stone_course` (`prop: true`); prototypes `masonry-a|b|c`
in `output/mockups/revamp/models/`.

Varied brick (opt-in, round 2; `bldgen/textures.py` `brick_varied`, `render._varied`): individually toned bricks in the same
8 x 4 running bond. Each brick draws its tone from a triangular spread on a 9-tone ramp (half-tone steps, up to +-3, so most
bricks sit within a step of the plain one), now and then (`off`) a brick takes an off-hue ramp, and the mortar is a light ramp.
With `quoin: true` the wall's two end columns are light stone blocks, 8 px high, alternately 8 and 4 px wide, a joint row
under each and a lit top row (cel-shaded, no outline; the ends are the wall solid's x extent, so a wall under a gable or
cut by other blocks may show a partial quoin, a door recess never does). Materials `brick_varied`, `brick_buff_varied`,
`brick_brown_varied` and `*_quoin` (`prop: true`, ramps `brickv_*`; key `varied: {spread, off, quoin, ramps: {off, mortar, quoin}}`,
`offset: 2` because a lit south wall is tone 2). Use on a model with `brick_varied: true|quoin` (swaps the wall material of the
model and its blocks), or for a whole run with `--brick-varied` (+ `--brick-quoin`, `--brick-strength`). A paint decal laid
over a varied wall (blood smear) loses the mortar pattern. Mockups: `output/mockups/revamp/round2/make_8.py`.

## Roofs (`bldgen/roofs.py`)

`roof:` on the model or on one block. `flat` (default) is the parapet roof above; the rest are one
convex solid each over walls inset under the eaves, so the roof still sits exactly on the cells and
the sprite grows upward to fit the ridge (`img_h` = the highest point, rounded up to a tile).

```yaml
roof: {type: gable, ridge: x, pitch: 0.6, overhang: 2, fascia: 2}   # ridge x: across the camera; y: at it
roof: {type: hip, pitch: 0.6}
roof: {type: shed, low: north, pitch: 0.35}       # lean-to: tall front, falling away (low: south = rising)
roof: {type: quonset, ridge: y}                   # half cylinder, block height tall; ends are walls
                                                  # (roof features can't stand on it: see models/quonsets/ for a flat spine block under the crown)
blocks:
  - {rect: [0, 0, 4, 3], roof: {type: gable}}     # per block: a gable house with a flat-roofed garage
```

The eave board sits on the wall top so a one-storey wall stays readable. Faces keep their material
through rotation (`face_mats`, by the model's own normals): gable ends are wall with barge boards on
both sloped edges, eave boards trim, quonset ends wall. Roof materials take `roof_pattern` in
(along, down) the slope — `shingles`, `tin`, `sod` — and `crease: 1` darkens the shaded side of a
ridge or hip. Wall material `logs` (round logs, chinks) for cabins, `fieldstone` (rounded stones in 4 px
courses) for a stone chimney (`{type: chimney, mat: fieldstone}`) or a low wall. Chimneys on a pitched roof rise
from just under the ridge; roof holes and collapses cut through the slope (beams lean from the wall
top); parapet bites only happen on flat roofs.

Glazing (palette only, `prop: true`): `glass_pane` (greenhouse glass, walls and roof: a sheen on walls,
lapped panes on a slope) and `polycarb` (corrugated polycarbonate) work as both `wall` and `roof`
materials; glazing bars are 1 px `decal` part slabs in `frame_white` or `frame_galv` (an x-slab through
the whole model is a mullion on the south / north walls and a rafter down a ridge-x slope).
`glass_beds` is a blotchy wall/roof decal band for plants seen through the glass; `glass_cracked` /
`polycarb_crazed` are broken panes, laid as `{type: stain, mat: glass_cracked, ...}` with `conditions`.
Demo: `models/greenhouses/`.

More shapes (all one convex solid, or a few, so nothing new in the engine):

```yaml
roof: {type: gable, ridge: y, pitch: 1.4}          # steep (chapel): past 1.0 the back slope drops out of sight
roof: {type: gable, ridge: x, pitch: 0.3}          # shallow (tin shed, warehouse)
roof: {type: saltbox, ridge: x, pitch: 0.8, ridge_at: 0.35}   # ridge forward of centre, long back slope
roof: {type: gambrel, ridge: y, pitch: 0.45, pitch_low: 1.4, knee: 0.4}   # barn: steep lower, shallow upper
roof: {type: mansard, pitch_low: 1.4, knee: 0.45, pitch: 0.2}  # steep sides all round, low cap (0 = flat cap)
roof: {type: barrel, ridge: x, rise: 10, facets: 10}   # an arch from eave to eave, rise px above the eaves
roof: {type: spire, sides: 4, height: 40}          # a pyramid on a tower; sides: 8, cut: 14 = a snapped-off stub
roof: {type: dome, rise: 30, sides: 16, rings: 5, lantern: {r: 7, h: 8, cap: 9, cap_mat: roof_tin_dull}}   # glass conservatory dome
roof: {type: spire, sides: 8, chamfer: 17.5}       # opt-in `chamfer` (any pitched roof): the walls' corners cut at 45 degrees, px
blocks:                                            # valley join: run the wing's roof into the main one
  - {rect: [0, 2, 6, 5], roof: {type: gable, ridge: x}}
  - {rect: [0, 0, 3, 2], roof: {type: gable, ridge: y, extend: {north: 24}}}
```

- `extend: {north|south|east|west: px}` runs a block's roof past its walls along its ridge into a
  neighbour; where the two roofs cross is the valley (L / T houses, a garage run into a house's slope).
  Extend to about the other roof's ridge; the rest is buried.
- `dome` (opt-in): facets tangent to a half ellipsoid on the wall top, radius the walls' half span, `rise` px
  tall, `sides` x `rings`, `smooth`; an optional glazed `lantern` drum with a pointed cap on the crown. Pair it
  with `chamfer` for an octagonal rotunda; z-slab decal parts make the dome's rings, x-slabs its ribs
  (`models/botanical/`). `chamfer` clips only the wall solid. A pavilion is a block cut open by a subtractive
  part band with `uncut` posts standing through it (`models/botanical/bandstand`).
- Keep `pitch_low` (and any slope seen side-on) at 1.4 or less: past ~1.5 px of depth per px a slope
  turns into inner lines. Spires set `smooth` on their solid (no inner lines between two pixels of one
  plane, `render.py`), so they can be steeper.
- A church is blocks: a gable nave (`h: 2`) behind a tower block (`h: 3`, `roof: {type: spire}`), with
  `louvred` windows for the belfry.
- `{type: dormer, x, w, y, h, pitch, window}` on the front (south) slope of a ridge-x gable: a box with a
  gable front and a window, its roof run back into the main one.

### Roof equipment and clutter

Roof features in block-local roof px (`x`, `y` = the thing's south-west corner), like `chimney`. They
stand on the roof under them: the deck on a flat roof, the slope on a pitched one (`roofs.surface`).
A feature over a `roof_hole` (a collapse) is dropped. On a flat roof keep `y + d + h <= D + parapet`
or the sprite grows a row.

| type | keys (defaults) | what |
|---|---|---|
| `ac_unit` | w d h (10 8 5) | condenser: louvred sides, fan grille on top |
| `vent_fan` | w d h (8 8 3) | low exhaust fan housing, round grille |
| `turbine_vent` | r h (3 2) | whirlybird: stub + ribbed dome; flat or pitched |
| `roof_hatch` | w d h (9 8 2), open | curb + lid; `open: true` stands the lid up, shows the shaft |
| `vent_pipe` | r h (1 5) | plumbing stack + cap; flat or pitched |
| `skylight` | w d h (10 7 2), broken | curb, pane with a glazing bar; `broken` shows the dark inside |
| `satellite_dish` | r h tilt (3.5 3 50) | dish on a post, tipped to the south sky |
| `water_tank` | r legs h cap (6 4 8 3), mat, cap_mat | staved tank stub on legs, conical tin cap |
| `solar_panel` | w d count tilt (8 6 2 25), broken | a row of tipped panels; `broken` shatters most |
| `antenna` | h bars w (12 3 7) | mast stub with crossbars |
| `roof_rocks` | w d count size (10 8 5 2.5), seed | a heap of stones in three tones |
| `puddle` / `stain` / `moss_patch` | w d | ragged-edged decals (`pool` coverage) |
| `scrap_sheet` | w d lift angle, mat (scrap_tin / scrap_ply) | a loose sheet lying askew, one end propped |
| `roof_scatter` | kinds count seed | expands to that many of `kinds` at seeded spots (see Conditions) |
| `dormer` | x w y h pitch window | see above |
| `ruin_edge` | at depth levels rebar rubble floor_holes seed | see Ruins |

### Canopies

A block with `kind: canopy` is a flat slab on posts with nothing under it (gas station canopy,
carport): `thick` (fascia px, 5), `post` (px, 3), `inset` (posts from the edge, 6), `posts_x` (2),
`top` / `fascia` / `stripe` materials (canopy_top / canopy_fascia / canopy_stripe). The ground under
it stays open and takes its shadow; roof features stand on it. Its collider is still the block's
rect (posts-only collision is sheet metadata, a follow-up). The condition recipes skip a canopy (no walls, no parapet), so
author its clutter per condition (`models/gas/canopy-*`). Walk-under (posts-only collider, slab drawn
over entities) is blocked on the game side, not here: a sheet cell can only sort over an entity by
carrying a collider box, and any collider marks the cell solid in `MapSystem.getSolidGrid`, which
paths, bullets and sight lines read, so a canopy would become a no-path / no-shoot zone. It needs a
sort-only tile rule in `TilesetSystem` first.

### Ruins

`{type: ruin_edge, at: ne, depth: 0.55, levels: 2, rebar: 5, rubble: 10, seed: 4}` blows the top of a
block off on one corner (`ne nw se sw`) or side (`north south east west`), stepping down a storey at a
time (`levels`): each floor's slab stays as a ledge (`concrete_slab`) broken through by a hole, the
dark inside behind the break, ragged bites along it, bent rebar up from the slab edges, rubble on the
ledges. A one-storey block breaks down to half its wall. Pair it with wall material `concrete`
(formwork panels and tie holes). South and west breaks show the most inside; a north-east break
mostly reads as a stepped-down roof until the building is turned.

## Conditions (`bldgen/conditions.py`)

`condition: <kind>[-n]` on a model (or `--condition` on `render`, or the `conditions-3x.png` sheet)
turns into ordinary features from a recipe, seeded by the model seed + kind + n, so a variant is the
same in every facing and height:

| condition | windows | door | also |
|---|---|---|---|
| `intact` | as authored | closed | — |
| `abandoned-1` | mostly boarded / broken | broken | overgrown: moss up the walls and over the roof, grime |
| `abandoned-2` | boarded up | boarded | grime and rust runs, a hole or two, a parapet bite |
| `damaged` | broken / empty | broken or open | 2-4 wall holes, parapet bites, a hole in the roof |
| `burnt` | empty / broken | open or broken | soot over the walls, a charred roof, roof holes with a beam |
| `collapsed` | broken / empty / boarded | broken or boarded | most of the roof down: a ragged hole off-centre, a fallen slab, broken beams, rubble; moss |
| `fortified-1` (opt-in) | boarded / scrap | barricaded | survivors holed up: `barricade` round every wall, SOS on the roof, HELP on the front wall if it fits, grime |
| `fortified-2` (opt-in) | boarded / scrap / broken | boarded | the same place overrun: barricades, DEAD INSIDE (or DEAD) on the roof, blood smears and a red X on the front wall, rust runs |
| `mossy-1` (opt-in) | as `intact` | as `intact` | `intact` plus `north_moss` on every roof block and water streaks under the sills |
| `mossy-2` (opt-in) | as `abandoned-2` | as `abandoned-2` | `abandoned-2` plus `north_moss` and water streaks |

`fortified` and `mossy` are opt-in: not in the default `conditions-3x.png` columns (a family
shows them when a model lists e.g. `mockup_conditions: [fortified-1, mossy-1]`); sheets bake them in
appended entries (see "Sheets"). `mossy` is a layered kind (`conditions.LAYERED`): the base
condition's recipe, planned and seeded as the base, plus layer features. An opt-in condition is also
LIKE a base for a model's condition-limited features (`conditions.LIKE`: windows authored per condition,
awnings, roof kit): `fortified-1` takes `abandoned-1`'s, `fortified-2` `damaged`'s, a layered kind its
base's. Layer features (paint, smear, barricade, drips, north moss) are not borrowed: name the
condition to opt them in.

New pieces they use, available to any model as features too: `{type: roof_hole, block, x, y, w, d,
beams, slabs, debris}`, `{type: rim_bite, block, count}`, `{type: char, block}`, and the `soot`
weather kind. Beams and slabs are slanted prisms, `uncut`, so the hole does not cut them.

Any feature may carry `conditions: [abandoned, damaged-1, ...]` (a kind, or kind-n): it is only used in
those variants (no `conditions` = always). With `roof_scatter` that gives rooftop clutter that only
shows up once a building is abandoned, without touching the recipes:

```yaml
features:
  - {type: roof_scatter, count: 4, seed: 3, conditions: [abandoned, damaged, collapsed]}
```

## Layers (cross-cutting, `bldgen/features.py` "cross-cutting layers")

Opt-in features built once for any building (demos: `models/layers/`, `output/mockups/overlays/layers-3x.png`).
They are laid after the door, windows, signs and awnings, and know where those are, so marks with no
`x` find a blank stretch of wall (seeded, the same in every facing) and are left out if there is none.

```yaml
features:
  - {type: paint, text: HELP, wall: south, drips: true}       # painted words: 3x5 px letters A-Z, ! - 1-4, `scale`
  - {type: paint, glyph: arrow_r, x: 20, z: 20}                # symbols: x cross arrow_l arrow_r arrow_u arrow_d circle_x
  - {type: paint, surface: roof, text: SOS, scale: 2}          # on a roof: square to the camera on any roof, any facing
  - {type: smear, x: 46, z: 4}                                # blood: a ragged stain with runs off it (w h, default 8 x 5)
  - {type: barricade}                                         # scrap sheets + a plank against the wall feet, between openings
  - {type: drips, kind: rust, under: [sign, awning]}          # streaks run down under sills (window), signs, awnings
  - {type: drips, kind: water}                                #   water (dark rain run-off, default) or rust
  - {type: north_moss}                                        # roof moss thick on the world-north side, thinning south
```

- **Paint** materials (`layer_paint_white|red`, `layer_blood`) are flat so 1 px letters
  read at 1x; `mat` picks one, `drips: true` adds runs (`layer_*_drip`, streak coverage) under white, red
  or blood. Letters are pixel masks (`PAINT_GLYPHS`, `PAINT_SYMBOLS`) laid as 1 px decal runs — no fonts.
  On a wall the mark is in the wall frame; `x`, `z` (bottom) as other wall features, `zs: [..]` the
  heights an unplaced mark tries. `surface: roof` builds each run as a prism aligned with the screen (world
  x across, y + z down), so letters stay square on a slope, across a ridge, and when the building is
  turned; on a pitched roof it centres off the ridge on the slope facing the camera (`x`, `y` block-local
  to place it). YAML note: the key is `surface`, not `on` (YAML reads `on` as true).
- **Smear** uses `layer_blood_smear`, the one material with `over: true`: a decal that keeps the surface's
  pattern under it (lap lines, mortar) while taking its own ramp (`render.py`).
- **Barricade**: sheets of `layer_scrap_tin`, `plate_rust`, `layer_scrap_ply`, `layer_scrap_galv`, 1 px
  proud at the foot of the wall (h default 9, `u0`/`u1`), between the ground-floor openings, alternate
  sheets half a pixel further out so overlaps are clean. Window state `scrap` bolts one such sheet over an
  opening; door state `barricaded` is a sheet over the doorway with two planks across it.
- **Drips** (`layer_water_streaks` darkens the wall a tone; `layer_rust_drips` repaints it rust) run
  `length` px (default 8) down from each sill / sign / awning on the visible walls; `walls`, `block`
  narrow it. Rust under a metal sign or awning frame, water under sills; a wall-wide rain band is still
  `weather` `grime` / `rust_streaks`.
- **North moss** (`layer_moss_north`): `blotch` coverage with `north: k`, which thins the moss towards the
  world south in sprite space, so it stays on the north side (the back slope of a gable, the north end of
  a turned roof) in every facing. North walls are never visible in this projection, so it is roof-only.

## Sheets (`bldgen/sheet.py`, `sheets/*.sheet.yaml`)

A sheet lists `entries` (a model plus the `conditions`, `heights`, `facings` to bake; heights and
facings default to the model's). Each entry expands condition x height x facing into one object per
variant, `<model>-<facing>-h<height>-<condition>`, packed first-fit into a PNG of 16x16 cells, and the
object-sheet JSON `TilesetSystem` reads (same format as .claude/tools/art/world/props writes):

- **footprint cells** `solid: true` (nothing stands inside them, so they need no depth sort);
- **roof cells over open ground** (the walk-behind band, a turned building's overhang) carry the
  footprint box below them in cell-local px, unclipped — the same world rectangle, so collision is
  unchanged, and `y > 0` makes `getDepthBaseline` sort the cell at the footprint's south edge: an
  entity behind the building is drawn behind its roof;
- **open cells** (an L's notch, shadow only) no collider.
- **walkable cells** (a model's `walkable` floor) no collider either, art and all.

Each object also records `facing`, `height`, `condition`, `entry`, `footprint` (px rects) and `door`:
for a south facing `{cell: [cx, cy], frames: {closed, open, highlight}}` naming frames in the
`<sheet>-doors` interactable atlas (the door cell itself is left empty on the map and the door
interactable draws those, as `placeBuildings` does with the template); other facings `door: null`
and `entry: facade` — the game's doors face south. Doors snap to the centre of one cell.

`output/sheets/<name>-preview-2x.png` tints footprint cells red and walk-behind cells blue;
`<name>-maptest-3x.png` rebuilds a few variants from the JSON alone, door frames in, with players
sorted against the tiles by baseline — one just behind each building (must be hidden), one in front.

**Gids are append-only.** Never reorder entries or edit an entry's lists once a map places the sheet;
add a new entry. The opt-in layer conditions are such appended entries (under a `# cross-cutting layer
variants` comment); a sheet with no room left gets a `<sheet>-layers` overflow sheet of its own, which map
gen reads through the parent's config (`CONFIG.buildings.sheets[<sheet>].layers`). Blocks: 10000 gids per sheet from 100001 (clear of the ledges, 8001-45048, and the
wall materials, 50001-54160):

| sheet | firstgid | variants | gids used |
|---|---|---|---|
| `buildings-box` | 100001 | 216 | 5088 |
| `buildings-shapes` | 110001 | 240 | 9120 |
| `buildings-roofs` | 120001 | 240 | 7392 |
| `buildings-cabins` | 130001 | 156 | 4416 (shipped; placed by `structures.art`; layers: fortified-1/-2 (no W for cabin-shed), mossy-1/-2) |
| `buildings-homes` | 140001 | 192 | 8736 (shipped; Residential South `rooms[].art`) |
| `buildings-concrete` | 150001 | 182 | 5760 (shipped; The Dead Zone, Outskirts East, Factory Grounds `rooms[].art`) |
| `buildings-barns` | 160001 | 96 | 4992 (shipped; Southern Fields `rooms[].art`; layers: mossy-1/-2) |
| `buildings-homes-2` | 170001 | 192 | 9840 (shipped; Residential South `rooms[].art`) |
| `buildings-outhouses` | 180001 | 72 | 240 (shipped; placed beside cabins, `companions`) |
| `buildings-garages` | 190001 | 144 | 2976 (shipped; Residential South `rooms[].art`) |
| `buildings-shanties` | 200001 | 64 | 864 (shipped; forest `structures.art`, Residential South `rooms[].art` 0.2; layers: fortified-1/-2) |
| `buildings-greenhouses` | 210001 | 40 | 864 (shipped; Southern Fields `rooms[].art`) |
| `buildings-sheds` | 220001 | 224 | 1824 (shipped; Residential South `rooms[].art`, companion of homes, cabins, barns; layers: mossy-1/-2) |
| `buildings-ranger` | 230001 | 52 | 1440 (shipped; Pinewood Trail's lot beside the clearing, FOREST_PATH `trail.lot`; layers: mossy-1/-2, S only) |
| `buildings-trailers` | 240001 | 120 | 2112 (shipped; Residential South `rooms[].art`, forest `structures.art`; layers: fortified-1/-2 (not tipped)) |
| `buildings-silos` | 250001 | 9 | 240 (shipped; companion of barns, `companions`; S only, round) |
| `buildings-warehouses` | 260001 | 120 | 4752 (shipped; Industrial Zone, Warehouse District, Factory Grounds `rooms[].art`) |
| `buildings-bunkers` | 270001 | 64 | 1152 (shipped; Outskirts East, Factory Grounds, The Dead Zone `rooms[].art`; facades, no doors) |
| `buildings-churches` | 280001 | 92 | 5664 (shipped; Residential South `rooms[].art`, `perChunk: 1`) |
| `buildings-boathouses` | 290001 | 78 | 1824 (shipped; Southern Fields, The Dead Zone `rooms[].art`, `anchor: water-north`: on a shore, S only; layers: mossy-1/-2, S only) |
| `buildings-blast-bunkers` | 300001 | 32 | 672 (shipped; Outskirts East, Factory Grounds, The Dead Zone `rooms[].art`; S blast door enterable) |
| `buildings-mausoleums` | 310001 | 160 | 2880 (shipped; companion of churches, `companions`; the open one enterable) |
| `buildings-autoshops` | 320001 | 72 | 1872 (shipped; Industrial Zone, Warehouse District `rooms[].art`; S office door enterable, bays art) |
| `buildings-quonsets` | 330001 | 60 | 2304 (shipped; Outskirts East, Factory Grounds, The Dead Zone `rooms[].art`; S end-wall door enterable) |
| `buildings-shops` | 340001 | 384 | 8496 (shipped; Town Center `rooms[].art`; S front door enterable) |
| `buildings-pumphouses` | 350001 | 64 | 864 (shipped; Industrial Zone, Factory Grounds, Southern Fields `rooms[].art`, companion of warehouses; S steel door enterable, `pumpHouseInteriors`) |
| `buildings-haunted-church` | 360001 | 1 | 576 (shipped; the one haunted gothic church, Haunted Graveyard `rooms[].landmarks`; S only, door sealed until its interior lands) |
| `buildings-barracks` | 370001 | 84 | 3168 (shipped; Outskirts East, The Dead Zone `rooms[].art` 0.5; S entry door enterable, `barracksInteriors`; layers: fortified-2) |
| `buildings-radio` | 380001 | 72 | 960 (shipped; Outskirts East, The Dead Zone `rooms[].art` 0.4, `perChunk: 1`; S steel door enterable; layers: fortified-2) |
| `buildings-diners` | 390001 | 68 | 1776 (shipped; Town Center `rooms[].art` 0.6, `perChunk: 1`; S front door enterable, `dinerInteriors`) |
| `buildings-motorpools` | 400001 | 60 | 2688 (shipped; Outskirts East, The Dead Zone `rooms[].art` 0.5, Factory Grounds 0.3; S person door enterable, bays art, `autoShopInteriors`) |
| `buildings-gunshops` | 410001 | 88 | 1584 (shipped; Town Center `rooms[].art` 0.5, `perChunk: 1`; S front door enterable, `gunShopInteriors`; layers: fortified-1/-2 (not gunshops-fortified)) |
| `buildings-police` | 420001 | 84 | 3408 (shipped; Town Center `rooms[].art` 1, `perChunk: 1`; S front door enterable; layers: fortified-2) |
| `buildings-guardshacks` | 430001 | 60 | 432 (shipped; Outskirts East, Factory Grounds, The Dead Zone `rooms[].art` 0.5, `perChunk: 2`, `anchor: opening`: beside a link's road; facades) |
| `buildings-lab` | 440001 | 60 | 1440 (shipped; The Dead Zone `rooms[].landmarks`, one per world; S steel double door enterable, TODO(lab) destination) |
| `buildings-firestations` | 450001 | 72 | 2928 (shipped; Town Center `rooms[].art` 0.5, `perChunk: 1`; S person door enterable, bays art) |
| `buildings-vents` | 490001 | 60 | 432 (shipped; companion of `buildings-lab` 0.9, The Dead Zone / Outskirts East `rooms[].art` 0.3; facades) |
| `buildings-clinics` | 460001 | 96 | 3312 (shipped; Town Center `rooms[].art` 0.5, `perChunk: 1`; S glass front door enterable) |
| `buildings-motels` | 470001 | 72 | 2640 (shipped; motel room rows, Town Center `rooms[].art` 0.5, `perChunk: 1`; S middle room door enterable, the rest art, `motelInteriors`) |
| `buildings-motel-offices` | 480001 | 48 | 672 (shipped; motel offices, companion of `buildings-motels` 0.9; S glass door enterable, `motelOfficeInteriors`) |
| `buildings-kiosks` | 500001 | 60 | 192 (shipped; companion of `buildings-shops` 0.3, Town Center `rooms[].art` 0.3, `perChunk: 2`, `anchor: opening`; facades) |
| `buildings-gas` | 510001 | 72 | 1296 (shipped; gas station kiosks, companion of `buildings-gas-canopies` 1; S glass front door enterable, `kioskInteriors`) |
| `buildings-gas-canopies` | 520001 | 40 | 1632 (shipped; gas pump canopies, Town Center `rooms[].art` 0.5, `perChunk: 1`, `anchor: opening`; facades, solid throughout) |
| `buildings-homes-layers` | 530001 | 96 | 4560 (shipped; overflow of the full `buildings-homes`: its models' fortified-1/-2; drawn through `CONFIG.buildings.sheets['buildings-homes'].layers`) |
| `buildings-homes-2-layers` | 540001 | 96 | 5040 (shipped; overflow of the full `buildings-homes-2`: its models' fortified-1/-2; drawn through `CONFIG.buildings.sheets['buildings-homes-2'].layers`) |
| `buildings-shops-layers` | 550001 | 128 | 3024 (shipped; overflow of the full `buildings-shops`: its models' fortified-1/-2; drawn through `CONFIG.buildings.sheets['buildings-shops'].layers`) |
| `buildings-train-station` | 3010001 | 112 | 3710 (shipped, art only; not yet placed by the map generator; train station: clapboard / brick station house 6x4, signal box 3x3, platform shelter canopies 5x2 / 8x2; facades, doors art) |
| `buildings-port-warehouses` | 3100001 | 84 | 4944 (shipped, art only; not yet placed by the map generator; shipping port: transit shed, bonded brick warehouse, cold store, sawtooth freight station (S/N only); S person door enterable, bays art) |
| `buildings-port-garages` | 3110001 | 96 | 4032 (shipped, art only; not yet placed by the map generator; shipping port: truck shed, straddle-carrier shed, harbour master, customs shed; S person / front door enterable, bays art) |
| `buildings-botanical` | 3410001 | 96 | 4288 (shipped, art only; not yet placed by the map generator; botanical garden (block 3400001-3499999): palm house 13x5 (dome rotunda + curved wings), curved three-span range 7x4, long greenhouse + boiler house 7x3, potting shed 4x3 (S door enterable); bandstand 4x4 and ticket kiosk 2x2 facades, S only; overflow `buildings-botanical-2` 3420001) |
| `buildings-airport` | 3310001 | 72 | 4800 (shipped, art only; not yet placed by the map generator; airport: passenger terminal 13x6 (arched glass barrel-vault hall, vestibule door, baggage wing, glazed stepped rotunda), control tower 5x5 (tapered octagonal shaft, flared glass cab, `prism` parts), curbside canopy 8x2 (facade); S door enterable; block 3310001-3320000, whole 3300001-3399999 is the airfield's) |
| `buildings-airfield` | 3320001 | 90 | 7872 (shipped, art only; not yet placed; military airfield: barrel-vault maintenance hangar 10x7, camouflaged arch hangar 8x8 h3, hardened aircraft shelter 9x8, MP gatehouse 7x3 (S/E/N; glazed half-hex sentry bay, red-banded pylon); S person door enterable, hangar doors art; block 3320001-3340000) |
| `buildings-city-grocery` | 3500001 | 24 | 3744 (shipped, art only; not yet placed by the map generator; abandoned city: Food King supermarket 13x7, glass-fronted sales wings behind a sign tower (h4), loading-dock wing; S glass entry door enterable; block 3500001-3510000, whole 3500001-3599999 is the abandoned city's) |
| `buildings-city-blocks` | 3510001 | 144 | 7824 (shipped, art only; not yet placed; abandoned city, `models/city/`: walk-up apartments 6x4 h4 (+ shelled twin), corner shop with mansard turret 5x5, bank with pedimented portico 6x4, office tower stub 6x6 h5; S front doors enterable; block 3510001-3540000) |
| `buildings-broadcast` | 3610001 | 80 | 3072 (shipped, art only; not yet placed by the map generator; radio broadcast station WKZD: art-deco transmitter hall 9x5 (h5 fin tower, spire mast + lit beacon, rounded wings via `prism` drums on `kind: footprint` blocks), streamline studio 7x4 h2 (half-round end), generator shed 3x2, helix house 2x2; S door enterable; block 3610001-3620000) |
| `buildings-mines` | 3210001 | 131 | 3312 (shipped, art only; not yet placed by the map generator; the Mines, `.dev/features/MINES-DESIGN.md`: timber headframe + shaft house 4x4 and steel headframe 4x3 (S only, door = the cage to L3), ore bin / tipple 3x3 (facade), mine office, assay shed, powder magazine (S only), hoist house h1/h2, change house 6x3) |

Shipping: `--ship` writes `<sheet>.png` + `<sheet>.json` into
`content/art-v2/world/outdoor/structures/buildings/` and the door atlas into `.../building-doors/` (the
`png`/`json`/`doors_*` paths in the `.sheet.yaml`). Don't ship a
sheet until the map generator places it: `src/__tests__/assetUsage.test.ts` fails the build on an
asset nothing references.

## Preview flags (`bldgen/flags.py`)

Global flags for the round-2 revamp, accepted before or after any subcommand (`render`,
`sheet`, `mockups`). **The round-2 look is the default** (roof lip inset-wide, ledges, seeded base,
round-px, varied brick at normal strength without quoins, half corner cuts where a model has a
`corner_r`; chamfer and cap off, the lip wins over them). `--legacy` turns every round-2 behaviour
off and reproduces the old pixels exactly; A variant whose sprite size, footprint or wall rects would change under the new look (roof equipment re-placed by the wider lip) is built with the old geometry (`model.build` falls back to the pristine model; the sheet run prints `legacy geometry` for it), so gids never move. `--legacy` renders of all sheets are the regression
baseline (compare byte for byte against a previous `--legacy` run). Flags with a value take `off`
(`--roof-lip off`, `--base off`, `--roof-chamfer off`); boolean flags take `on|off` (`--round-px off`,
`--ledges off`). A model with `legacy: true` skips the model-level flags (not the palette ones). A set flag FORCES its model / material keys, overriding
per-model values, so a whole family can be previewed without editing models. The flags live in
`flags.FLAGS` (set once in `cli.main`, inherited by forked workers) and are applied at the end of
`load_model` / `load_palette`. Keys a feature has not implemented are ignored.

| flag | forces |
|---|---|
| `--roof-lip inset-wide\|inset-tall` | `roof.lip: inset`, `lip_w`, `lip_h` |
| `--roof-chamfer 4..6` | `roof.edge: chamfer`, `edge_w`, `edge_blend` |
| `--ledges` | `ledge` |
| `--roof-cap dark` | `roof.cap`, `cap_w`, `cap_mat` |
| `--corner-half` | `corner_r: 6`, `cut_step: 2` (models that have a `corner_r`) |
| `--base seeded` | `base` |
| `--round-px` | render-stage pass (also read directly from `flags.FLAGS`): clears the outermost pixel of every convex 90-degree corner of the sprite silhouette whose two arms run straight >= 3 px, before the outline is drawn so the outline follows the bevel; door pixels and diagonal (chamfered) corners are left alone; footprints and colliders unchanged |
| `--brick-varied` | palette: every `pattern: brick` material on a brick ramp (brick, brick_buff, brick_brown) becomes its varied twin (see Varied brick) |
| `--brick-quoin` | with `--brick-varied`: stone quoins on the wall corners |
| `--brick-strength soft\|normal\|bold` | with `--brick-varied`: tone spread and off-hue rate (2.4 / 0.04, 3.2 / 0.07, 4.2 / 0.12) |
| `--legacy` | everything above off |
| `--round2` | the full preset: the defaults plus `--roof-chamfer 5` and `--roof-cap dark` |

`--roof-lip` and `--roof-cap` are exclusive: with both on, the lip wins on flat roofs and the cap
keys are not set.

## All-buildings preview (`mockups-all`, `mockups-contact`)

`mockups-all [--out DIR] [--jobs N] [flags]` walks every `models/<family>/` folder (all dirs, demo
dirs included) and writes the per-family `mockups` sheets (overview, facings, heights, materials,
grid, conditions, street) into `DIR/<family>/` (default `output/mockups/all`). `mockups` itself is
unchanged (byte-identical output). Families run in parallel (fork Pool, `--jobs`, default 8; flags
are inherited), results are collected in family order. A model that fails to load or render is
skipped, a failing sheet step is skipped; nothing aborts the run. Everything is logged to
`DIR/failures.log` (tab separated: `family model kind text`; `kind` is `ERROR` or `WARNING`,
warnings de-duplicated per model, `[sheet <step>]` marks a failed sheet). The end of the run prints
models, families, failures, warnings and the wall time. A full run takes about 5 minutes (288 s flags off, 321 s `--round2`; 246 models, 16 cores)
at `--jobs 8`; `mockups-contact` about 2.5 minutes.

```
python3 -m bldgen mockups-all --legacy --out output/mockups/baseline     # old look
python3 -m bldgen mockups-all --out output/mockups/round2                # new defaults
python3 -m bldgen mockups-contact --before output/mockups/baseline --after output/mockups/round2
```

`mockups-contact` renders every model directly (south facing, default height, intact, on grass, no
players), legacy | flags on (the given flags, defaults when none), captioned `family-model`, as
`<after>/contact-<first>..<last>-{1x,3x}.png`. The families are grouped alphabetically so no image
exceeds ~4200 px on a side (4 groups). `--before` is only the label of the baseline; it is not read.

## Outputs (`output/`, git-ignored)

| file | what |
|---|---|
| `mockups/<family>/overview-3x.png` | the family by size, south facing, 3x and 1x |
| `mockups/<family>/facings-3x.png` | every model S / E / W / N |
| `mockups/<family>/heights-3x.png` | every model at h1 / h2 / h3 |
| `mockups/<family>/materials-3x.png` | the family's middle model in every wall material |
| `mockups/<family>/conditions-3x.png` | every model in every condition, south facing |
| `mockups/<family>/grid-4x.png` | tile grid, collider (red), walk-behind band (blue) |
| `mockups/<family>/street-3x.png`, `street-1x.png` | the family twice (S, then turned) round a sidewalk, players for scale |
| `<name>/<name>-<F>-h<n>.png` + `.json` | one sprite per facing/height, cells, footprint, collider px |
| `<name>/preview.png` | that model's facing x height table and a 6x grid overlay |
| `mockups/overlays/windows-doors-3x.png` | each window state, each door state |
| `mockups/overlays/features-3x.png` | holes, sign + awning, moss, grime + rust, chimney, porch, a mixed house in S/E/N |
| `mockups/overlays/layers-3x.png` | the cross-cutting layers one by one (paint, smear, drips, north moss, scrap, barricades) and `fortified-1` / `-2` |

Demo families for the roof work: `models/roof-accessories/` (equipment, clutter, kit),
`models/roofs2/` (saltbox, gambrel, mansard, barrel, steep / shallow, valley joins, dormers, church,
spire stub), `models/canopies/` (gas canopy, gas station, carport), `models/ruins/` (shelled concrete).

## Roadmap

1. **Box family** (done in phase 1): outhouse 1x1, shed 2x2, small 4x3, medium house 5x4, garage/store 6x4.
2. **Shapes** (done): `models/shapes/` — L house, T store, cabin + side shed, back wing, house +
   attached garage (roll-up door). Porch and chimney add-ons come with the overlay phase.
3. **Overlays** (done): windows, door states, scrappy boarding, holes, signs, awnings, chimneys,
   porches, moss / grime / rust. The box and shapes families now carry auto windows.
4. **Conditions** (done): abandoned x2, damaged, burnt, collapsed roof. **Layers** (done): fortified x2,
   mossy x2 (opt-in, on the shipped sheets), paint, smear, barricade, drips, north moss (README "Layers"; `models/layers/`).
5. **Roofs** (done): `models/roofs/` — side gable, front gable, hip, lean-to, quonset, log cabin (sod).
   Mossy = `roof_moss` / `abandoned-1`.
   **Roofs 2** (done): saltbox, gambrel, mansard, barrel, spire, valley joins (`extend`), dormers, roof
   equipment and clutter, `roof_scatter` + per-feature `conditions`, canopies, `ruin_edge` concrete ruins
   (see `.dev/features/ROOFS-TO-DRAW.md`). Follow-ups: posts-only canopy colliders in sheets, dormers on
   other slopes, hip-roof dormers, ruin_edge on pitched roofs (it cuts them, but no slab ledges).
6. **Sheets** (done, not shipped): packing, per-cell colliders and depth line, door atlases, map test.
   Next: ship + wire into `tools/v2-map-generator` (the feature prompt's phases 4-5).

The grayscale template (`content/art-v2/world/outdoor/structures/buildings/building-and-door.png`) stays where it is: the map
generator still places it (`building-and-door` in `tools/v2-map-generator/lib/room.mjs`).
