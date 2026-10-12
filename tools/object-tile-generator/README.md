# object-tile-generator

Turns small 3D models written as text (`models/**/*.object.yaml`) into the pixel-art **map object
sheets** the game loads from `src/assets/sprites/tiles/objects/static/`: a PNG of 16×16 cells plus
the JSON that gives every cell a gid, a collider and its depth line.

A fork of `tools/character-sprite-generator` (same signed-distance shapes, 35° camera, light, cel shading and
outline), minus bones and animation, plus what static objects need:

- **procedural generators**: `scatter` (leaf clumps), `branches` (recursive limbs), `tiers`
  (conifer skirts), and `noise` on any part, so a tree is 10 lines, not 60 ellipsoids;
- **ramps of 3-6 tones** and an ambient-occlusion term, so crowns read as clumps of leaves;
- **instances**: one object may be several shapes, each with its own foot, collider and shadow:
  that is how a 2×2 cluster of four trees is one object;
- **ground shadows**, translucent ellipses under everything;
- **views**: `views: [0, 90, 180, 270]` renders a chest or a car from several sides (`render --yaw`);
- **palette lock**: `enforce_palette: true` snaps every colour to `palettes/objects.yaml`;
- **sheet packing**: writes the game's object-sheet JSON with per-cell colliders.

```
models/<kind>/*.object.yaml ──► python3 -m objgen render <file>   ──► output/<name>/preview.png
sheets/<name>.sheet.yaml    ──► python3 -m objgen sheet <sheet>   ──► src/assets/.../16x16-<name>.png + <name>.json
                                python3 -m objgen forest [sheets] ──► output/forest/forest.png  (mock map)
```

Needs numpy, pillow, pyyaml (`pip install -r requirements.txt`). A small tree renders in ~1-2 s.
Everything is deterministic: same file, same pixels.

---

## How objects fit the map (read this before drawing anything)

The rules come from the engine (`src/systems/world/TilesetSystem.ts`, `MapSystem.ts`):

1. **A map cell holds one gid per layer, and trees live on the single `objects` layer.** So an
   object is a rectangle of whole 16×16 cells and two objects can never share a cell. Art must
   stay inside its own cells; nothing may hang over a neighbour.
2. **Each cell sorts against entities on its own collider.** `getDepthBaseline` takes the lowest
   box bottom among the cell's boxes with `y > 0`. The sheet builder therefore gives *every* cell
   of an object the object's foot box(es), translated into that cell's pixels, so a crown three
   cells above the trunk still sorts at the trunk's foot: an entity north of the foot is drawn
   behind the whole tree, one south of it in front. (`trees.json`'s hand-made canopy does the same
   with `y: 25`.)
3. **Colliders are only the foot.** A 6×4 px box where the trunk meets the ground, so the player
   can walk right up behind a tree, under its crown. A cluster's collider is the bounding box of
   all four trunk feet (`collider: bbox`), so nobody slips in between its trees.

### Standard sizes

Every tree of a size class uses the same cells, foot and box, so they are interchangeable on the
map. `foot` is the pixel where the trunk meets the ground, in the object image; the box is
centred on foot x with its bottom edge on foot y.

| class | cells (w×h) | foot | box | notes |
|---|---|---|---|---|
| bush / stump | 1×1 | `[8, 14]` | `[6, 4]` | low; crown top no higher than ~y 2 |
| small tree, small dead | 1×2 | `[8, 29]` | `[6, 4]` | same footprint as the hand-drawn `prunus-tree-small-variation-1` |
| medium tree, medium dead | 1×3 | `[8, 45]` | `[6, 4]` | one tile wide, taller |
| large tree, large dead | 2×4 | `[16, 61]` | `[8, 5]` | two tiles wide; the trunk is centred on the seam |
| small cluster | 2×3 | 4 feet | `collider: bbox` | footprint = bottom 2 rows; top row is crown |
| medium cluster | 2×4 | 4 feet | `collider: bbox` | footprint = bottom 2 rows |
| large cluster | 2×5 | 4 feet | `collider: bbox` | footprint = bottom 2 rows |
| small trio | 2×3 | 3 feet | `collider: bbox` | a cluster with one front slot open; same box as a cluster |
| medium trio | 2×4 | 3 feet | `collider: bbox` | |
| large trio | 2×5 | 3 feet | `collider: bbox` | |
| small pair | 2×2 | 2 feet, y ≈ 29 | `collider: bbox` | footprint = bottom row; top row is crown |
| medium pair | 2×3 | 2 feet, y ≈ 45 | `collider: bbox` | |
| large pair | 2×4 | 2 feet, y ≈ 61 | `collider: bbox` | tall medium trees, as a large cluster's |

### Clusters (how a forest gets dense)

Single trees can't stand closer than one per cell, and tall ones block the cells above them, so
the bulk of a forest is **2×2-footprint clusters of four trees**. Two trees stand in the back
footprint row (feet around y = h·16 − 20) and two in the front (feet around y = h·16 − 4), x
jittered around 8 and 24, with sizes and seeds varied so no two look alike. No dead trees in
clusters.

So forests don't tile in a visible grid, there are smaller groupings too, on the same rules:

- **Trios** (`<family>-tree-trio-<size>-variation-N`): a cluster's cells with one front slot left
  open. Their `bbox` collider is a cluster's (the three feet still span both columns and both
  rows), so the map generator treats them as clusters (`ObjectRole.CLUSTER`) and they seal like one.
- **Pairs** (`<family>-tree-pair-<size>-variation-N`): two trees side by side on one footprint row,
  one cell shorter than the size's cluster. The generator places them where single trees go.
- **Mixed clusters** (`cluster-<size>-variation-4`): four trees of different sizes, e.g. one
  towering over young ones; trios mix sizes too. Every tree still stands in its size class's cells.

Every collider is the `bbox` round its trunks, so nobody slips between trees of one object. The
clusters and trios of the four forest families pad it `collider_pad: [3, 2]`, to rows 5-30 of their
32 px footprint: the border lattice's crown gaps are only shut to the player's 10 px-tall box if a
column's box overlaps its neighbour's gap by 7 px or less, and the bare trunk box (rows 7-28) leaves 11. The
border lattice (`tools/seed-map-generator`, "Forest borders") seals a column only with clusters whose
box is ≤ 5 px in from each side for its tight columns (≤ 6 px for the wide ones): outermost feet at
x 8 and 24. A tree there needs `stretch` ≤ 0.95 across to keep its crown 1 px off the image edge.
Fir and hemlock groupings take the single trees (`include`); oak and prunus take trees out of their
clusters (`include` + `instance`), whose broad crowns read as a stand where the singles' long bare
trunks read as lollipops.

Clusters must **tile**: placed side by side, or one band directly south of another (the southern
band's crown row covers the ground in front of the northern band's trunks), they should read as
one continuous wood. So a cluster's crowns fill its full width (to the 1 px edge margin) and its
top row. Check with `objgen forest`.

### Size classes are different trees, not scaled copies

A medium tree is not a small tree scaled up. Small = a young tree: thin trunk, one compact crown.
Medium = taller trunk, crown in two or three masses. Large = mature: thick trunk, root flare, a
crown of several big masses with gaps and visible limbs. Draw each class from its own parts.

---

## Making a new object (start here)

1. Read this README and `palettes/objects.yaml`.
2. Copy the closest model: `models/prunus/small-variation-2.object.yaml` is the boilerplate
   single tree (read its comments). Name the file after the object, inside a folder per kind.
3. `python3 -m objgen render models/<kind>/<file>.object.yaml` and **look at**
   `output/<name>/preview.png`. Top row: 3× on the game's three ground colours. Bottom row: 8×,
   and an 8× copy with the tile grid (yellow), the collider (red) and each foot (blue).
   Judge it at 1× and 3×: that is what players see.
4. Iterate until it reads, then fix every `WARNING` (art touching the image edge: shrink it or
   move it in. A warning is an error).
5. Add it to its `sheets/*.sheet.yaml` (append only: see [gids](#sheets-and-gids)) and run
   `python3 -m objgen sheet sheets/<name>.sheet.yaml`, then look at `output/sheets/<name>.png`.
6. `python3 -m objgen forest sheets/<name>.sheet.yaml` and look at `output/forest/forest.png`:
   clusters (and trios, which it bands with them) must tile without holes, and the red marker figures just north of a collider must be
   hidden by the crown, the ones just south drawn in front.

### Art style

The game: 1990s post-apocalyptic survival horror, dark and grey, rainy, gothic. 3/4 top-down,
16-bit pixel art. Muted earth tones, olive drab, worn blacks; **no bright or saturated greens**.
Thick solid outlines, flat cel shading, no gradients or dithering. Colours come from
`palettes/objects.yaml`; add ramps there, never inline.

What reads at this size (learned on the boilerplate tree):

- **Clumps, not balls.** A crown is a `core` ellipsoid plus a `scatter` of 15-25 clumps on its
  shell (`shell: 0.6-0.8`), with a little `noise`. The AO term darkens the crevices between clumps.
- **Dark underside.** Shift the foliage `bands` up (the boilerplate uses `[-0.1, 0.25, 0.58, 0.86]`)
  so the lower half of a crown sits in shade, like the hand-drawn tree.
- **Crown and trunk in separate groups with `join: 0`**, so the crown has a crisp edge over the trunk.
- **Nothing thinner than ~0.045 m radius** (1.5 px). Thinner branches flicker into a smudge.
  Dead trees: few, thick, widely spread limbs (`depth: 2`, `spread: [35, 60]`), `inner_lines: none`.
- **Conifers: `tiers` with `flat` ≈ 0.45** and `depth_jump` ≈ 0.2, so each skirt's rim draws a
  line over the one below; `tufts` + `droop` make the silhouette ragged. Hemlock: soft, drooping,
  a nodding leader (`lean`). Fir: stiff, regular, narrow spire.
- `inner_lines` (selout) + a too-small `depth_jump` paints long dark arcs across a crown: keep it
  ≥ 0.2 for foliage.

---

## Object file reference

YAML. Units are metres; 1 m = 16 px = one tile wide (`render.px_per_m`). Authoring space:
`+x` east (screen right), `+y` north (away from the camera), `+z` up. The origin is the object's
foot on the ground; nothing renders below `z = 0`.

### Top level

| key | meaning |
|---|---|
| `name` | object name: the key in the sheet JSON and the output folder. Lowercase-kebab |
| `description` | free text, copied into the sheet JSON |
| `palette` | palette in `palettes/` (default `objects`) |
| `cells` | `[w, h]` in 16 px tiles: the image is `w·16 × h·16` |
| `views` | yaw angles in degrees to render (default `[0]`); only the first goes into a sheet |
| `collider` | `instances` (one foot box per instance, default) or `bbox` (one box around all of them) |
| `collider_pad` | `[top, bottom]` px the collider grows up and down (default `[0, 0]`); keep it inside the footprint |
| `enforce_palette` | snap every colour to the palette's colours |
| `deck` | `true`: a walkable deck over water (a dock). Each tile gets `deck: true` in the sheet JSON, and the game clears the liquid collider under it (`TilesetSystem` `deck`); give it `box: null` |
| `render` | renderer overrides, below |
| `materials` | `name: {ramp: <palette ramp>, bands: [...]}` or `{color: <single>}`; `priority` wins tiny details their pixel; `cutout: "<numpy expr in px, py>"` (whole-pixel coords in the object image) makes the material see-through where true: those pixels are transparent and the outline is not drawn into them, e.g. a chain-link mesh, `"((px + py) % 4 != 0) & ((px - py) % 4 != 0)"`. A hole does not show what is behind it in the same instance; put that in an earlier-drawn instance. Keep the pattern's period a divisor of 16 so tiling pieces meet at the seams |
| *single instance* | `foot`, `box`, `shadow`, `seed`, `groups`, `parts` at top level |
| `instances` | or a list of instances, each with the keys above, or `include: <other.object.yaml>` (+ `instance: n` to take one of its instances) + overrides |

### Instances

```yaml
instances:
  - include: ../prunus/small-variation-2.object.yaml   # take its parts, groups, materials, box, shadow
    foot: [10, 27]      # px in THIS object's image
    seed: 5             # reseeds every generator: same tree type, different clumps
    scale: 0.95         # uniform size; stretch: [sx, sy, sz] for proportions
    mirror: true        # flip east-west
    turn: 90            # spin about the vertical through `pivot` ([x, y] m from the foot, default
    pivot: [0, 0.4]     # [0, 0]); same sense as `views` yaw. One model, four facings, one foot/box
  - include: ../oak/cluster-medium-variation-1.object.yaml
    instance: 2         # a file with instances: take that one (0-based), e.g. one tree of a cluster
    foot: [9, 44]
```

- `box: [w, h]` the collider, px; `box: null` for none.
- `shadow: {rx, ry, dx, dy}` ellipse radii in px, offset from the foot.
- `tilt: [pitch, roll]` (degrees, a part's `rot` sense) tips the instance about the ground point at
  `pivot`; `sink: m` lowers it. The ground clip cuts what goes below z = 0 flat, which is how a
  wreck settles half under water or mud (`models/woods-props/rowboat-half-sunk-horizontal`).
- `remat: {old: new}` renames the materials an instance's parts use (and their regions'), so one
  included model shows up twice in different colours: define `new` in this object's `materials`
  (`models/port-yard/container-stack-*`: a stack of differently painted containers).
- Instances are drawn back to front by foot y, each with its own outline.

### Sprite objects

An object drawn elsewhere — the static vehicles, which are `tools/character-sprite-generator`'s
mountable vehicle art (`scripts/mounted-weapons/make-tank.py`'s `static-*.png`) — is pasted in whole
instead of rendered from parts. `foot`, `box`, `shadow` and `cells` work as usual; `parts`, `groups`
and `materials` are not needed:

```yaml
sprite:
  image: sprites/humvee-olive-static-horizontal.png   # relative to this file; committed beside it
  at: [-16, -18]        # px in THIS object's image where the PNG's top-left lands
```

The PNG is used as is (no outline, palette or shading pass); the margin warning still applies.

### Groups and parts

```yaml
groups:
  trunk: {k: 0.04}              # parts in a group blend with radius k (0 = hard)
  crown: {k: 0.07, join: 0.0}   # a later group joins the earlier ones with radius `join`
parts:
  - {name: trunk, group: trunk, mat: bark, cone: {a: [0, 0, 0], b: [0, 0, 0.75], r1: 0.095, r2: 0.08}}
  - {group: crown, mat: leaf, ellipsoid: {c: [0, 0, 1.05], r: [0.32, 0.30, 0.34]}, noise: {amp: 0.03, freq: 8}}
```

| shape | fields |
|---|---|
| `ellipsoid` | `c` centre, `r` radii |
| `cone` | tapered capsule from `a` (radius `r1`) to `b` (radius `r2`) |
| `box` | `c` centre, `half` half-extents, `radius` corner rounding |

Optional on any part: `rot: [pitch, yaw, roll]`, `squash: [sx, sy, sz]` (or `{scale, center}`),
`noise: {amp, freq, seed}` (lumpy surface, metres), `op: subtract`, `regions: [{where, mat}]`
(numpy expression in `x, y, z`, e.g. moss on the north side: `where: "y > 0.1"`).

### Generators

A part entry with one of these keys expands into many parts. `mat`, `group`, `noise` may sit
beside the generator key. Each has a `seed`; the instance's `seed` is mixed in.

```yaml
- scatter: {count: 22, within: {c: [0, 0, 1.05], r: [0.34, 0.32, 0.36]}, shell: 0.75,
            size: [0.11, 0.16], squash: [1, 1, 0.8], zmin: -0.5, seed: 1}
  group: crown
  mat: leaf
- branches: {start: [0, 0, 0], dir: [0, 0, 1], length: 0.75, radius: 0.1, depth: 2,
             split: [2, 3], spread: [35, 60], shrink: [0.6, 0.8], taper: 0.7,
             min_radius: 0.045, side_start: [0.6, 1.0], gravity: 0.0, up_bias: 0.0, seed: 4}
  mat: wood
- tiers: {count: 4, base_z: 0.4, top_z: 1.75, base_r: 0.44, top_r: 0.16, height: 0.5,
          flat: 0.45, tip: 0.1, tufts: 8, tuft_size: [0.06, 0.09], droop: 0.06,
          jitter: 0.06, lean: [0.08, 0], seed: 1}
  mat: leaf
```

- `scatter`: `count` ellipsoid blobs of radius `size` (a number or `[lo, hi]`) at random points
  in the `within` ellipsoid; `shell` 0..1 keeps them near its surface; `zmin` (in units of the
  region's z radius) keeps them off its bottom.
- `branches`: a recursive tree of cones. Each limb ends in `split` children turned `spread`
  degrees away, `shrink` times as long; `gravity` bends tips down, `up_bias` up.
- `tiers`: conifer skirts from `base_z` to `top_z`, radius `base_r` to `top_r`; `flat` squashes
  each into a lampshade; `tufts` ragged rim blobs hanging `droop` below it; `lean` bends the top.

### Render settings

```yaml
render:
  px_per_m: 16          # never change per object: it keeps every object to the same scale
  elevation: 35         # the shared camera
  supersample: 6
  coverage: 0.4
  outline: true
  inner_lines: selout   # selout | black | none
  depth_jump: 0.35
  light: [-0.45, 0.65, 0.62]
  ao: {strength: 1.0, threshold: 0.35}
  margin: 1             # art keeps this many px from the image edge (room for the outline)
```

Default `bands` per ramp length are in `objgen/model.py` (`DEFAULT_BANDS`).

---

## Sheets and gids

`sheets/<name>.sheet.yaml`:

```yaml
name: oak-trees                 # sheet name; tile keys are <name>-<col>-<row>
firstgid: 4701                  # first gid; the sheet owns [firstgid, firstgid + max_tiles)
max_tiles: 300
columns: 16
png: ../../../src/assets/sprites/tiles/objects/static/16x16-oak-trees.png
json: ../../../src/assets/sprites/tiles/objects/static/oak-trees.json
game_image: /sprites/tiles/objects/static/16x16-oak-trees.png
minimap_color: "#2b4232"        # per-object override: minimap_color on the entry
bullet_can_penetrate: true   # game flag: bullets pass through (trees, shrubs, rocks, logs)
description: ...
objects:
  - {model: ../models/oak/small-variation-1.object.yaml}
```

Objects are packed first-fit **in listed order**, so appending one never moves the others. Never
reorder or remove entries once maps place them: that changes gids. 100001-~460000 belongs to the
outdoor building sheets (`tools/outdoor-building-generator/sheets/`, 10000 each): new interior object
sheets take 1000-gid blocks from 700001, up to 2000000 (interior wall materials take 600001+, and their
decor extension sheets 2060001+). Allocated gid blocks:

| sheet | firstgid | |
|---|---|---|
| *ground terrain* | 1001-3000 | reserved for `tiles/ground/tilesets.json`, 20 gids per material; never put an object sheet here |
| `trees` (hand-drawn) | 4301 | not built by this tool |
| `prunus-trees` | 4401 | |
| `oak-trees` | 4701 | |
| `hemlock-trees` | 5001 | |
| `fir-trees` | 5301 | |
| `shrubs` | 5601 | |
| `boulders` | 5901 | not `rocks`: the ground tileset of that name exists |
| `logs` | 6201 | |
| `ground-cover` | 6501 | walk-through (no collider); the generator puts it on `ground-decor` |
| `ledges` | 8001 | plateau edges and stairs; not built by this tool — `tools/ledge-tile-generator/`, 1024 gids per material |
| `swamp-trees` | 6801 | swamp dead trees (medium 1x3, large 2x4) |
| `industrial-props` | 7101 | man-made industrial props (shipping containers 3x2 / 2x3, rusty oil drums 1x1 / 2x2 cluster, pad-mount transformers 2x2, caged substation 3x3, above-ground pipe runs 3x1 / 1x2 / 2x2 corner incl. valve and green-sludge leak, 7158-7196; steel lattice radio masts full 1x4 / medium 1x3 / snapped 1x2 by the radio shacks, 7166-7214); placed by the map generator's `CONFIG.props` pass |
| `street-props` | 7401 | man-made street props (lamp posts, trash cans, wheelie bins, ...); placed by `CONFIG.props` |
| `junk` | 7701 | man-made junk (tires, tire piles, trash bags, scrap, ...); placed by `CONFIG.props` |
| `barriers` | 10101 | road barriers (sawhorse barricades, later jersey barriers, sandbags, wire); placed by `CONFIG.props`. After `ledges`' 8001-10048 |
| `fences` | 10401 | tiling fence runs (picket fence, wrought-iron `iron-fence-*` 10449-10457 with a walkable open gate: straights, corners, walkable broken gaps); placed as front yards by `CONFIG.props` (`PropAnchor.YARD`) |
| `military` | 10701 | military props (sandbag-wall runs, concertina wire, static tanks and humvees (`sprite` objects), guard tower, army tents, searchlights standing 1x2 / toppled 2x1, later crates, signs); placed by `CONFIG.props` |
| `water-ledges` | 11001 | sunken water's banks (11001-15096, 512 per shore ground); not built by this tool — `tools/ledge-tile-generator/sunken.py` |
| `woods-props` | 15101 | backwoods props (firewood stack 2x1, chopping block with axe 1x1, rowboat beached / flipped 4x2, half sunk 3x2 with no collider, for water tiles; tarp lean-to intact / ripped 2x2, 15115-15134, by the scrap shanties and in the open woods / swamp). After `water-ledges` |
| `yard-props` | 46101 | residential yard props, 300 gids (46101-46400): clothesline with hanging rags 2x1 / 1x2, propane tank 2x1, satellite dish on a pole 1x2, driveway basketball hoop on a pole 1x2, field hay bales (barn-props bales `include`d) square 1x1, stacked 2x1, round 2x2 (each + moldy), pyramid stack 3x2, field water trough 2x1 (+ rusted); placed by `CONFIG.props`. After `ledges-grass-overgrown` (43001-45048), before the outdoor walls (50001) |
| `decals` | 46401 | outdoor ground decals, 300 gids (46401-46700): blood splatter / pool, oil stain, scorch mark, newspaper litter, shell casings, shut street manhole cover (+ rusted; `models/manholes/`, shared with the `manholes` interactable atlas), storm-drain grate (+ rusted; `models/drain-grates/`, 46413-46414), all 1x1 with no collider (on `ground-decor`); placed by `CONFIG.props` on roads, lots and yards. After `yard-props` |
| `bunker-props` | 15401 | the player's bunker furniture (sleeping bag 1x2 walked over, desk with a can of beans 2x1, tool shelf with crowbar and body armor 2x1) and the hidden veteran bunkers' (prepper shelves stocked / sparse / stripped 2x2 and toppled 2x1, cots made / bare / with a skeleton 1x2, slumped skeleton 1x1, HAM radio desk 2x1, gun wall 2x2); placed by the map generator's `CONFIG.bunkers` / `bunkerTemplates` `furniture`. After `woods-props` |
| `house-furniture` | 15601 | THE shared house furniture set, 400 gids (15601-16000): couch 3x1, CRT TV on its stand 2x1, coffee table 2x1, double bed 2x2, nightstand 1x1, dresser 2x1, kitchen counter / sink counter 2x1, stove / fridge 1x1 (one row, so they sit flush in a counter run), bathroom sink / toilet 1x1, tub 2x1, plus ransacked variants (overturned couch / coffee table / dresser / fridge, ransacked bed and dresser, emptied TV stand, smashed CRT, fridge wrenched open 2x1); placed by the map generator's `CONFIG.furnitureSets.house` (lib/furniture.mjs). After `bunker-props`, before `ledges-forest-floor` (16001) |
| `shanty-props` | 89001 | the survivor scrap shanty set, 200 gids (89001-89200): burn barrel stoked lit 1x1 (+ gone cold, ash-choked), upturned milk-crate seat with a blanket 1x1, scavenged tin-cans pile 1x1, olive duffel bag 1x1 (+ rifled open), sleeping bag slashed open 1x2 (walked over; the intact one is `bunker-props`'); placed by the map generator's `CONFIG.furnitureSets.shanty` (lib/furniture.mjs). Below `cellar-props`, clear of the interior walls' thousands (60001-83xxx so far) |
| `cellar-props` | 90001 | the shared cellar furniture set, 400 gids (90001-90400; storm cellar, later root / cabin cellars): plank bench seat 2x1 / 1x2, red first-aid kit 1x1, emergency supply tote with kits 2x1, water jugs 1x1 and a crate of them 2x1, battery camp lantern 1x1, weather radio on a crate 1x1; root cellar food stores: preserve-jar shelves full / sparse 2x2 and vertical 1x2, potato / apple crates 1x1, stacked produce crates with a sack 2x1, herb drying rack 2x2, cider barrel and pickle crock 2x1; placed by the map generator's `CONFIG.bunkerTemplates` `furniture`. Clear of the interior walls' thousands (60001-) and the outdoor buildings (100001-) |
| `dock-props` | 91001 | the shared dock / fishing set, 400 gids (91001-91400; boathouse, later the stilt shack / fishing shack): the woods' rowboat moored afloat 4x2 (oars shipped, bow line) and swamped to the gunwales 4x2, both for the boathouse's liquid slip (`at: 'water'`); tackle box 1x1 (+ pried open, spilled), rope coil 1x1, fish-cleaning table 2x1 (+ ransacked, + rotted), crab trap 1x1 and three stacked 2x2 (footprint the bottom row), bait bucket 1x1, the stilt shack's hermit journal crate 1x1 (+ ransacked; a prop, not readable); placed by the map generator's `CONFIG.furnitureSets.boathouse` / `['stilt-shack']` (lib/furniture.mjs) |
| `trailer-furniture` | 92001 | the mobile home / trailer furniture set, 400 gids (92001-92400): mini fridge 1x1 (+ left open), kitchenette counter with hot plate 2x1 (flush with the house counter run), box TV on a laminate cabinet 2x1 (+ smashed), fold-down table 2x1 (+ collapsed), narrow bed 1x2 (+ ransacked), plastic storage cabinet 1x1 (+ ransacked); pairs with `house-furniture`'s sink counter and stove; placed by the map generator's `CONFIG.furnitureSets.trailer` (lib/furniture.mjs) |
| `cabin-furniture` | 93001 | the shared rustic cabin furniture set, 400 gids (93001-93400; log cabin, later ranger station / farmhouse): pine single bed 1x2 (+ ransacked), plank table 2x1, kitchen chair 1x1, table with four chairs 2x2 (+ overturned), record player on a stand 1x1, cast-iron wood stove 1x1, firewood pile 1x1, empty rifle rack 1x1, pine cupboard 1x1 (+ ransacked), pantry shelf 1x1 (+ looted), burlap sacks with a crate 1x1; side shed: tool board with a bow saw, crosscut saw and axe 2x1 (+ picked over); placed by the map generator's `CONFIG.furnitureSets.cabin` (lib/furniture.mjs) |
| `farmhouse-furniture` | 94001 | the farmhouse extras, 400 gids (94001-94400): big scrubbed-pine farmhouse table on turned legs with a bench along each long side and a jug and bowl on top 3x2 (+ overturned: knocked on its side, a bench flipped legs-up, the bowl smashed); pairs with `house-furniture`, `cabin-furniture`'s wood stove / cupboard / rifle rack and `cellar-props`' preserve-jar shelves; greenhouse: raised planter bed 1x3 north-south growing / dead / overgrown / smashed with glass, potting bench 2x1 and 1x2 along a side wall (+ dead), seed shelf 1x2 (+ looted), watering can 1x1 (+ tipped), clay pot stack 1x1; placed by the map generator's Farmhouse interior config and `CONFIG.furnitureSets.greenhouse` |
| `retail-props` | 95001 | THE shared retail set, 400 gids (95001-95400; storefront skins, later gas station kiosk / gun shop / clinic pharmacy): double-sided store gondola stocked / sparse / empty 3x2 and knocked over 3x1, checkout counter with register 3x1 (+ looted), stock-room pallet rack stocked / sparse / empty 2x2, stacked cartons 1x1, carton pallet 2x1; video rental: VHS wall rack 2x2 (+ looted), new-release bin 2x1, return box 1x1; pharmacy: pickup counter 3x1, pill shelf 2x2 (+ looted), medicine gondola 3x2; liquor: bottle shelf 2x2 (+ smashed), liquor gondola 3x2, glass-door drink cooler 2x2 (+ broken), beer cases 2x1; gas station kiosk: snack gondola 3x2 (+ looted), motor oil rack 1x2 along a side wall (+ looted), coffee station 1x1 (+ ransacked); gun shop: glass display counter 3x1 (+ smashed), ammo wall shelf 2x2 (+ looted), side-wall ammo rack 1x2 (+ looted), gun safe 1x2 (+ pried open), camping gear shelf 2x2 (+ looted), hunting-vest mannequin 1x2 (+ toppled 2x1); storefront skins (95138-95274, first-fit): arcade cabinet 1x2 red / blue (+ smashed), cabinet row 3x2 (+ smashed), pinball machine 1x2 (+ smashed), prize counter 3x1 (+ looted), change machine 1x2 (+ pried); pawn shop: jewelry counter 3x1 (+ smashed), guitar wall 2x2, TV stack 2x2, tool shelf 2x2 (each + looted / smashed); laundromat: washer row 3x2 / stacked dryer bank 3x2 (each + broken), folding table 2x1 (+ strewn), soap vending machine 1x2 (+ smashed), laundry cart 1x1 (+ tipped); office: cubicle 2x2 (+ ransacked), water cooler 1x2 (+ tipped), copier 2x2 (+ smashed); placed by the map generator's `CONFIG.furnitureSets.storefront` / `.kiosk` / `['gun-shop']` (lib/furniture.mjs) |
| `station-furniture` | 96001 | the government station set, 400 gids (96001-96400; ranger station, later barracks / police / military offices): grey-green steel ranger desk with a base-station radio set 2x1 (+ radio smashed), the desk with an open ranger logbook, pen and mug 2x1 (+ logbook flung, papers scattered; art only, objects have no readable interaction), two-tier steel bunk bed 1x2 (+ stripped), three-drawer steel filing cabinet 1x1 (+ drawers yanked open), tall olive-drab gun locker 1x2 (+ pried open, empty); the shared military pieces (96015-96064): footlocker 1x1 (+ rifled; a prop, not a container), wall locker 1x2 and four-door locker bank 2x2 (+ doors wrenched open), CO desk with blotter / rotary phone / nameplate 2x1 (+ ransacked), flag on a pole stand 1x2 (+ knocked over), arms rack 2x2 emptied (+ one rifle left), steel folding chair (+ knocked over), bunk bed head to the south (+ stripped); placed by the map generator's `CONFIG.furnitureSets['ranger-station']` and `CONFIG.furnitureSets.barracks` (lib/furniture.mjs) |
| `motel-furniture` | 97001 | the motel set, 400 gids (97001-97400; motel room + office): long low dresser with a CRT on it 2x1 (+ ransacked, screen smashed), hardshell suitcase 1x1 (+ rifled open), front desk with bell, phone and register 3x1 (+ ransacked), soda vending machine 1x2 with a dim lit panel (+ smashed dark); pairs with `house-furniture`'s bed, nightstand and bathroom pieces; placed by the map generator's `CONFIG.furnitureSets.motel` (lib/furniture.mjs) |
| `garage-props` | 98001 | THE shared garage / workshop set, 400 gids (98001-98400; detached garage, later auto repair shop / motor pool / cabin side shed): plywood workbench with a vise and tools 2x1 and along a side wall 1x2 (+ ransacked, buckled leg), grey steel shelving rack stocked / sparse 2x2 and along a side wall 1x2, pulled over 2x1, paint cans 1x1 (+ kicked over), push lawnmower 1x1, gas can with a funnel 1x1, sedan up on cinder blocks 2x3 nose south and 3x2 nose east (each + stripped, engine bay gutted); auto repair shop: the sedan raised on a two-post lift 3x3 (+ stripped; + the bare lift, three instances so only the posts collide), red engine hoist with a slung engine block 2x2, rolling tool chest 2x2 (+ ransacked), parts shelving 2x2 and along a side wall 1x2 (each + looted), upright air compressor 1x2, engine block on the floor 1x1; motor pool: olive NATO jerry cans 1x1, jerry can rack 2x1; placed by the map generator's `CONFIG.furnitureSets.garage` / `['auto-shop']` / `['motor-pool']` (lib/furniture.mjs) |
| `diner-props` | 99001 | the diner set, 400 gids (99001-99400, -99064 used): red vinyl booth with a formica table 2x2 off a side wall (`-horizontal`) and off the back wall (`-vertical`), each + ransacked; lunch counter with register, cake dome and three stools 3x2 (+ ransacked); rotating pie case 1x2 (+ smashed); jukebox 1x2 (+ smashed); kitchen: flat-top grill 2x1 (+ wrecked), deep fryer 1x1 (+ wrecked), prep table 2x1 (+ ransacked); walk-in freezer: frosted shelving of spoiled stock 2x2 and along a side wall 1x2 (each + looted); placed by the map generator's `CONFIG.furnitureSets.diner` (lib/furniture.mjs) |
| `church-props` | 99501 | the church set, 400 gids (99501-99900, 99501-99612 used): dark-oak pews facing south long 4x1 / short 3x1, each + broken and + overturned onto its back; linen-draped altar with brass cross and candlesticks 3x2 (+ desecrated); panelled pulpit 1x2 (+ smashed); brass floor candelabra 1x2 lit (+ toppled) and a lit floor-candle cluster 1x1 (generic: the mausoleum reuses both); pipe organ 3x2 against a wall (+ smashed); vestment wardrobe 1x2 (+ ransacked); mausoleum / crypt: granite family tomb with a limestone effigy 3x2 (+ robbed), limestone sarcophagus 2x1 / 1x2 (each + broken open, bones inside), bronze funerary urn on a pedestal 1x1 (+ knocked down, ashes spilt), skeleton sprawled on the floor 2x1 (walked over); placed by the map generator's `CONFIG.furnitureSets.church` / `.mausoleum` (lib/furniture.mjs) |
| `police-props` | 700001 | the police station set, 1000 gids (700001-701000, -700032 used; moved off 117001, inside `buildings-shapes`): grey-green steel bullpen desk with a beige CRT terminal, keyboard, in-box and mug 2x1 (+ ransacked, screen smashed, papers strewn, drawer yanked out), charcoal-blue office swivel chair 1x1 (+ toppled on its side, + turned to face north, pulled up to a desk), steel slab cell bunk with a striped mattress and folded blanket 1x2 (+ stripped, mattress slashed), stainless cell toilet-sink combo 1x1 (+ filthy, cracked), wall-mounted armory rack of pump shotguns and rifles chained in 2x1 (+ emptied, chain cut, one shotgun left); pairs with `station-furniture`'s filing cabinets and gun lockers; placed by the map generator's `CONFIG.furnitureSets.police` (lib/furniture.mjs) |
| `comms-props` | 703001 | the shared military comms set, 1000 gids (703001-704000, -703032 used): grey-green steel comms desk with two stacked olive radio sets, a headset draped over them, a desk mic and the open transmission log 2x1 (+ ransacked, sets smashed, headset on the floor, log torn; art only), tall steel 19" equipment rack of radio / crypto gear 1x2 powered down (+ still lit, static red / green lamps; + gutted, cut wires hanging), beige CRT terminal on a two-door steel cabinet 1x1 for a side wall (+ smashed); shared: radio shack, later command building / bunker / lab / police dispatch; pairs with `police-props`' CRT terminal desk and `station-furniture`'s steel chair / filing cabinet; placed by the map generator's `CONFIG.furnitureSets['radio-shack']` (lib/furniture.mjs) |
| `mess-props` | 709001 | the military mess hall set, 999 gids (709001-709999, -709065 used): long grey-green steel-framed mess table with a formica top, a bench along each side and stainless trays 4x2 (+ ransacked, shoved askew with a bench flipped; + overturned onto its side); stainless steam-table serving line with hotel pans, sneeze guard and tray slide 3x1 against a wall and 1x3 along a side wall / the kitchen pier (each + looted); tray stack on a dolly 1x1 (+ scattered, walked over); coffee urn on a steel stand 1x1 (+ toppled); kitchen: six-burner industrial range 2x1 (+ wrecked), tilting steam kettle 1x1 (+ wrecked); walk-in pantry: steel shelving of tin cans and olive ration cases 2x2 and along a side wall 1x2 (each + looted); placed by the map generator's `CONFIG.furnitureSets['mess-hall']` (lib/furniture.mjs) |
| `quonset-props` | 705001 | the shared military field set, 1000 gids (705001-706000, -705048 used): olive canvas triage stretcher-cot on folding X legs 1x2 (+ bloodied, + collapsed and stripped), chrome IV drip stand 1x2 (+ knocked over, bag burst), folding camp table with a topo map and field radio 2x1 / laid with med supplies and a red-cross kit 2x1 (+ overturned), kerosene oil heater lit 1x1 (+ tipped, cold), military's supply crate stacks small 1x1 / wide 2x1 / large 2x2 and single ammo crate 1x1 imported as static decor (wide / large + pried open), olive medical chest with a red cross 1x1 (+ wrenched open), jerry can pair 1x1 (+ one kicked over); shared: quonset hut, later infirmary / aid station / motor pool / field HQ; placed by the map generator's `CONFIG.furnitureSets.quonset` (lib/furniture.mjs) |
| `warehouse-props` | 717001 | THE shared warehouse set, 1000 gids (717001-718000, -717084 used): safety-orange pallet-rack runs with grey beams 4x2 (three bays) and short 3x2 (two bays), each stocked (wrapped pallets, cartons, blue drums, totes) / sparse / empty, laid end to end as aisle walls (`at: 'aisle'`); the long run pulled down flat 4x2 (beams sprung, a wrapped pallet burst, stock spilled); dead mustard-yellow forklift 2x3 forks south (+ burnt out); manual pallet jack 1x2; wooden crate stack 2x2; tall shrink-wrapped pallet load 2x2 (+ torn open); shared: warehouse, later factory / power plant stores; pairs with `industrial-props`' pallets / drums and `retail-props`' carton pallet; placed by the map generator's `CONFIG.furnitureSets.warehouse` (lib/furniture.mjs) |
| `firehouse-props` | 713001 | the fire station set, 1000 gids (713001-714000, -713096 used): sun-faded red pumper fire engine 3x6 nose south, chrome bumper and grille, white cab roof and light bar, ground ladder and hard suction hose racked on top, folded hose in the rear bed (+ wrecked: tires flat, windshield smashed, scorched, ladder and hose stripped, compartment doors hanging open, a coat and helmet dropped beside it); open-front galvanized turnout gear locker with helmet, reflective turnout coat, boots and bunker pants 1x2 and a bank of three 2x2 (each + looted, gear gone or strewn on the floor); steel rack of rolled fire hose with a brass nozzle 1x2 (+ emptied); brass fireman pole on a rubber landing pad 1x2 (flavor only); pairs with `station-furniture`'s bunks / footlockers / wall lockers and `garage-props`' shelving; placed by the map generator's `CONFIG.furnitureSets['fire-station']` (lib/furniture.mjs) |
| `utility-props` | 721001 | the shared industrial utility set, 1000 gids (721001-722000, -721032 used): mustard skid-mounted diesel generator 2x2 broken (cold, control box hanging open, parts missing, oil puddle) and running (static lit status lamps), a static pair named for a future broken → repaired interactable (not implemented); pump machinery block 2x2 (finned electric motor coupled to a cast-iron centrifugal pump on a plinth, red valve wheel on the discharge; + wrecked and leaking); pressure-gauge panel 1x2 (+ smashed); spare-parts crate 1x1 (+ rifled); valve station 1x1 (pipe riser, gate valve, red hand wheel; + broken); switchgear cabinet 1x2 for a wall (+ burnt); shared: pump house / substation, later power plant / sewer maintenance / bunker generator room / factory; placed by the map generator's `CONFIG.furnitureSets['pump-house']` (lib/furniture.mjs) |
| `command-props` | 725001 | the military command building set, 1000 gids (725001-726000, -725048 used): long steel briefing table with a topo map, red-stamped folders, an ashtray and a field phone 3x2 (+ overturned onto its side, map and folders strewn); `station-furniture`'s steel folding chairs turned to face north in a row 3x1 / pair 2x1 (`collider: bbox`; each + scattered, one knocked over); slide projector on a steel AV cart 1x1 (+ knocked over, slides scattered); pull-down projection screen on a tripod 2x2 (+ slashed, hanging in flaps); records bank of two security filing cabinets with locking bars, padlocks and red file tabs 2x1 (+ broken into, research files spilt; art only); squat olive-drab office safe 1x1 (+ cracked open; art only, no lock); adjutant's typewriter desk with a gooseneck lamp 2x1 (+ ransacked); shared: command building, later bunker / lab offices, school; placed by the map generator's `CONFIG.furnitureSets.command` (lib/furniture.mjs) |
| `medical-props` | 729001 | THE shared medical set, 1000 gids (729001-730000, -729064 used): chrome-framed ward hospital bed on casters 1x2 (+ stripped, + bloodied with a restraint strap) and the same three head to the south wall (`turn: 180`); wheeled gurney 1x2 (+ overturned); glass-front white enamel medicine cabinet 1x2 (+ looted, glass smashed; a prop, not a container); physician's balance beam scale 1x2 (+ toppled); red biohazard pedal bin with a sharps box 1x1 (+ tipped, bloodied gauze and syringes spilt); teal vinyl exam table 1x2 (+ ransacked, slashed, restraint straps); stainless instrument trolley 1x1 (+ toppled); three-panel sea-green folding privacy screen 1x2 (+ knocked flat); steel lab bench with epoxy top and murky glassware 2x1 (+ smashed); shared: infirmary, later Medical clinic / hospital / Level 3 lab; pairs with `quonset-props`' IV stand / triage cot / medical chest; placed by the map generator's `CONFIG.furnitureSets.infirmary` (lib/furniture.mjs) |
| `armory-props` | 733001 | the shared military armory set, 1000 gids (733001-734000, -733032 used): steel rifle rack of six black M16-style service rifles standing in profile behind a padlocked locking bar 2x1 (+ emptied, one rifle left), launcher rack with a 90 mm recoilless rifle and four olive M72 LAW tubes on J-hook pegs 2x1 (+ emptied, one LAW left askew), open-fronted grenade locker with wooden grenade crates and olive frag grenades 1x2 (+ looted), wooden pallet of olive M2A1 ammo cans 2x1 (+ looted, brass scattered), steel armorer's bench with a field-stripped rifle, cleaning rod, gun oil and a vise 2x1 (+ ransacked); pairs with `quonset-props`' military crate stacks / ammo crate, `station-furniture`'s gun lockers and `retail-props`' gun safes; placed by the map generator's `CONFIG.furnitureSets.armory` (lib/furniture.mjs) |
| `clinic-props` | 737001 | the Medical clinic / small hospital set, 1000 gids (737001-738000, -737064 used): narrow chrome operating table on a pedestal, black pad under a blue-green surgical drape 1x2 (+ bloodied, drape dragged off, restraint strap); mobile twin-head surgical lamp 1x2 (+ toppled, a lens smashed); beige anaesthesia machine with flowmeters, bellows canister, dead monitor and gas cylinders 1x2 (+ wrecked); four linked burnt-orange vinyl waiting-room chairs on a chrome beam 3x1 facing south (+ toppled onto its backs) and facing north for a south wall, the same back to back 3x2 (+ wrenched apart); mauve-laminate reception counter with sign-in clipboard, bell, CRT, phone and patient files 3x1 (+ ransacked); grey steel double-locked narcotics cabinet 1x2 (+ crowbarred open; a prop, not a container); folding chrome wheelchair 1x1 (+ tipped); wheeled X-ray lightbox with a chest film 1x2 (+ smashed); pairs with `medical-props`, `quonset-props`' IV stand and `retail-props`' pharmacy pieces; placed by the map generator's `CONFIG.furnitureSets.clinic` (lib/furniture.mjs) |
| `factory-props` | 745001 | the factory floor set, 1000 gids (745001-746000, -745064 used): steel-blue straight-side stamping press 3x3 (die set, hazard-striped ram, flywheel behind the crown; + broken, ram dropped onto the crushed die, flywheel cocked, oil puddle), grey-green engine lathe 3x2 (+ stripped of chuck, carriage and tailstock, swarf spilled), off-white plastic injection molder 2x2 (yellow guard door, heater-banded barrel, feed hopper; + wrecked), grey-green drill press 1x2 (+ broken), belt conveyor section 4x1 laid end to end (`at: 'aisle'`; + cartons riding it, + jammed, belt torn and cartons tumbled), yellow parts tote hopper 1x1 (+ tipped and spilled), control-room console bank 3x1 with a sloped switch panel and two beige CRTs (+ smashed); pairs with `utility-props`' switchgear / generators, `garage-props`' tool chest / workbench, `warehouse-props`' pallet jack / crate stack, `police-props`' CRT desk and `station-furniture`'s lockers; placed by the map generator's `CONFIG.furnitureSets.factory` (lib/furniture.mjs) |
| `ruin-props` | 741001 | the shared war-torn ruin set, 1000 gids (741001-742000, -741066 used): broken-concrete rubble heaps with bent rebar 2x2 (+ a brick twin with a tipped bonded wall chunk), long low 2x1 and small 1x1, a loose-brick heap 1x1 (all block); a fallen ceiling slab tipped on rubble 2x1; a collapsed reinforced-concrete ceiling beam with its rebar cage bared 3x1 and 1x3; furniture husks in shelled (plaster-dusted) / burnt (charred) twins: loveseat 2x1, kitchen table 2x1, single bed 1x2, wardrobe 1x2, chair 1x1; sandbag firing positions 3x1 (firing slit, spent brass, ammo can) and 2x1 (the military sandbag bags as one self-contained piece); a filing cabinet knocked onto its back spilling files 2x1; an emptied ammo crate 1x1; a concrete stair flight snapped off a few steps up 2x2 (set dressing only); shared: concrete ruin interiors, later collapsed houses / bombed streets; placed by the map generator's `CONFIG.furnitureSets.ruin` (lib/furniture.mjs) |
| `barn-props` | 749001 | the barn set, 1000 gids (749001-750000, -749064 used): square straw bale with orange twine 1x1, three stacked 2x1, big round bale on its side 2x2 (each + spoiled grey-olive with mould), a bale ripped open into a loose heap with a dropped pitchfork 1x1; plank horse-stall divider half-wall 4x1 run off the side wall (+ kicked in, + rotted); plank feed manger 1x2 along a stall wall (+ scraped empty), galvanized stock-tank water trough 1x2 (+ rusted through, dry); sawhorse saddle stand with a western saddle 1x1 (+ stripped), pine tack trunk with a bridle 1x1 (+ thrown open); rear tractor tire lying flat 2x2, rusted disc harrow 2x1; pairs with `cabin-furniture`'s grain sacks / firewood and `garage-props`' workbench / shelving / gas can; placed by the map generator's `CONFIG.furnitureSets.barn` (lib/furniture.mjs) |
| `lab-entrance-props` | 753001 | the lab surface-entrance building set, 1000 gids (753001-754000, -753096 used): long steel security checkpoint counter with a sign-in log, CRT terminal, phone and lamp 3x1 (+ ransacked); CCTV monitor bank of four stacked CRTs on a steel console 2x2 powered down (+ lit on emergency power, static green screens, red alarm lamp; + smashed); tripod turnstile 1x2 (+ broken, + forced into free-exit); hazard-banded keycard reader post 1x1 (+ locked, red lamp; + smashed; a prop, no key gating); evacuee luggage pile 2x1, suitcase stack, duffel bags, steamer trunk 1x1 (each + rifled); olive evacuation crates 2x1 / 1x1 (each + pried); chrome queue stanchions with maroon belts 2x1 (+ knocked over, walked over); the sealed stairwell down, a railed concrete well stepping down into darkness, chained shut with a NO ENTRY plate 2x3 (+ wrecked, + lockdown with hazard tape and a lit red lamp; visual only, the MULTI-LEVEL link is not done); pairs with `station-furniture`'s chairs / filing cabinets, `comms-props`' equipment racks, `police-props`' CRT desks and `quonset-props`' crate stacks; placed by the map generator's `CONFIG.furnitureSets['lab-entrance']` (lib/furniture.mjs) |
| `roadside-signs` | 773001 | outdoor roadside signs on poles, 1000 gids (773001-774000, -773048 used): gas station price sign 1x3 (`gas-price-sign-faded`, + `-broken` leaning with a corner smashed out); motel / diner roadside sign 2x3, dead neon (`motel-sign-faded`, `diner-sign-faded`, + `-broken`); placed by the map generator's `CONFIG.props` (`gas-price-sign`, beside `buildings-gas-canopies`; `motel-sign` / `diner-sign`, beside `buildings-motels` / `buildings-diners`) |
| `vehicles` | 777001 | outdoor vehicle wrecks, 1000 gids (777001-778000, -777208 used): black-and-white police cruiser 3x2 east-west / 2x3 north-south (each + burnt out on its rims), derived from the base `models/vehicles/sedan-horizontal` (not on the sheet; vertical facings `include` it with `turn: -90, pivot: [0.35, 1.1]`); fire engine 8x4 east-west (+ wrecked) and wrecked 3x6 north-south, `include`d from `firehouse-props`' bay trucks (east-west `turn: 90, pivot: [1.15, 2.25]`); later ambulance wrecks; rusted '60s farm tractor wreck 3x3 east-west / 2x3 north-south (`turn: -90, pivot: [0.275, 1.075]`); placed by the map generator's `CONFIG.props` (`police-cruiser-station`, `police-cruiser-wreck`, `fire-truck-station`, `fire-truck-wreck`, `tractor-wreck`) |
| `shore-props` | 781001 | outdoor shore / waterfront props, 1000 gids (781001-782000): weathered plank pier over the water, north-south 2x4 and east-west 4x2 (each + broken, planks missing and the far end sagging), pilings at the ends, collider-less (the water blocks); then 1x1 `dock-planks-*` deck pieces 781013-781032 (straights, end caps, broken) + corners 781037-781040 (`deck: true`, walkable over water), laid as a straight or L run out from the shore beside a boathouse by the map generator's `CONFIG.props` (`dock-pier`) |
| `cemetery` | 785001 | outdoor churchyard / cemetery props, 1000 gids (785001-786000): weathered granite / limestone headstones 1x1 (rounded, cross, broken, tipped) in a churchyard's rows; later wrought-iron fence + gate, open grave / dirt mound; placed by `CONFIG.props` |
| `level-props` | 913001 | the MULTI-LEVEL set, 1000 gids (913001-914000, -913032 used): fireman pole hole in the upstairs floor 2x2 (brass pole, red safety rail on three sides, open south), mechanic's creeper 1x2, oil drain pan 1x1, caged trouble light with orange cord 1x1, collapse debris cone 2x2 and small 1x1 (concrete grey, as `ruin-props`); `barn-props` adds hayloft edge railings 3x1 (+ broken) / 2x1 and `church-props` the bell tower's hung bell 2x2 (+ fallen, cracked) and bell rope coil 1x1; placed by the map generator's multi-level rooms |
| `house-upstairs-props` | 901001 | the two-story house's upstairs set, 1000 gids (901001-902000, -901032 used): short powder-blue kid bed 1x2 (+ ransacked), toy chest 1x1 (+ lid flung open, + kicked over with toys spilt), toy pile 1x1 (walked over), red rocking horse 1x1 (+ toppled), small kid desk with crayons and a red chair 2x1 (+ ransacked); landing: pull-down attic ladder from a dark ceiling hatch 1x2 (+ snapped; set dressing, no attic level), tall linen cupboard 1x2 (+ ransacked), wicker laundry hamper 1x1 (+ tipped), slim hall table with a rotary phone 1x1 (+ toppled); pairs with `house-furniture`'s bed / nightstand / dresser / bookshelf / bathroom; placed by the map generator's `CONFIG.furnitureSets['house-upstairs']` (lib/furniture.mjs) |
| `lower-level-props` | 909001 | the shared MULTI-LEVEL lower-level set, 1000 gids (909001-910000, -909048 used): grey steel evidence shelf of banker's boxes with case numbers, sealed brown evidence bags and a tagged handgun 2x1 and along a side wall 1x2 (each + ransacked), mesh-front temporary evidence locker bank 1x2 (+ pried open), evidence intake counter with the property log and a tag dispenser 2x1 (+ ransacked); stainless autopsy table with a drain gutter and head block 1x2 (+ occupied under a sheet with a toe tag, + bloodied), zipped black body bag 2x1 (+ torn open from the inside; both walked over), hanging-pan organ scale 1x1 (+ toppled); limestone catacomb bone shelf of long bones and skulls 3x1 for the south wall (+ collapsed), small ossuary altar with a skull niche, candle stubs and offerings 2x1 (+ desecrated); placed by the map generator's `CONFIG.furnitureSets['evidence-room']` / `.morgue` / `.crypt` / `.catacomb` (lib/furniture.mjs) |
| `bunker-l1-props` | 925001 | the Level 1 military bunker wing set, 1000 gids (925001-926000, -925064 used): steel guard-post desk with a small CRT, the open sign-in logbook and an olive field phone 2x1 (+ ransacked); sandbag breastwork with an M60 on its bipod aimed north at the entry, a hanging belt, ammo can and brass 3x1 (+ breached, bags burst, gun gone, a dropped helmet); horseshoe sandbag last-stand nest open to the north, an M60 over the front wall aimed south 3x2 (+ overrun, front wall burst, gun knocked flat, helmet, dried blood); barricade of a desk tipped on its side and a wall locker laid flat 2x1 (+ breached); steel ammo staging rack of cans, belt boxes, a grenade crate and a LAW 2x1 (+ looted); jerry-rigged tripod work light 1x2 lit (+ red gel, + dead; static glow); pairs with `station-furniture`'s lockers, `lab-entrance-props`' monitor bank / reader post, `quonset-props`' crates / triage cot, `armory-props`' ammo pallet and `ruin-props`' sandbag nest; placed by the map generator's `CONFIG.furnitureSets['bunker-l1']` (lib/furniture.mjs) |
| `lab-office-props` | 929001 | the shared 90s research-office set (Level 2 — Research offices), 1000 gids (929001-930000, -929100 used), each + damaged twin: beige-CRT research desk 2x1 + back-to-back desk pod 2x2, server cabinet 1x2 (lit / dead / gutted) + rack row 3x2, reel-to-reel tape drive 1x2, three-CRT operator console 3x1 (+ lit / smashed), dot-matrix printer stand, archive shelf 2x2 + side-wall 1x2, walnut conference table with six chairs 4x2, rolling whiteboard 2x2 (+ toppled 2x1), coffee cart, dead office ficus; placed by `CONFIG.furnitureSets` `lab-l2` / `lab-records` / `lab-servers` / `lab-meeting` / `lab-office` |
| `lab-l3-props` | 933001 | the Level 3 experiment labs set, 1000 gids (933001-934000, -933048 used): THE set piece, the specimen tank — a glass cylinder of murky green fluid on a riveted steel plinth with a pallid zombie floating inside (painted through the fluid with `regions`), hoses off the cap 1x2 (+ cracked, fluid dropped, leaking; + shattered, glass stubs round the EMPTY plinth, cap on its rear strut) and the large tank 2x2 round a hulking specimen (`include` + `stretch`; + shattered); growing tube with a curled embryo 1x1 (+ burst) and a row of three 2x1 (+ two burst); open stainless lab table with beakers, microscope and Bunsen burner 2x1 (+ ransacked); low chemical shelf 2x1 and side-wall 1x2 (each + looted), pulled over 2x1; floor centrifuge 1x1 (+ broken); two-tier animal cage bank 2x1 and the rat cage 1x1 (wire `cutout` over an earlier-drawn instance; each + open, empty); tank control console 1x1 (+ smashed); specimen-jar shelf 2x1 (+ smashed); pairs with `vestibule-props`' decon pieces, `clinic-props`' operating table, `medical-props`, `diner-props`' freezer shelving and `lower-level-props`' body bags; placed by the map generator's `CONFIG.furnitureSets['lab-l3']` / `['lab-l3-rooms']` (lib/furniture.mjs) |
| `power-plant-props` | 937001 | the power plant set, 1000 gids (937001-938000, -937080 used; shared later: sludge pipeline galleries, boss lair, sewers): steam turbine-generator 4x3 (+ wrecked, casing torn open on the rotor), reactor console 4x1 with an annunciator board and SCRAM button (+ smashed), open sludge vat 2x2 brimming with glowing green sludge (+ cracked and spilling), hazard-yellow radioactive barrel 1x1 with a trefoil (+ leaking, + toppled) and a 2x1 pair, worker sludge workstation 2x1 (valve desk, bolted stool, chained clipboard, stained shovel; + abandoned), hand-crank sludge feeder 1x2 (+ broken), sludge pipe manifold 2x1 with a sight tube (+ leaking), empty chem-suit hook stand 1x2 with a dosimeter board (+ stripped); the glow is static art. Flat glowing tops need `depth_jump` ≥ 0.15 (a smaller one selouts a level surface seen at 35° into its darkest tone); placed by the map generator's `CONFIG.furnitureSets['power-plant']` / `['power-plant-galleries']` |
| `sludge-gallery-props` | 957001 | the Sludge pipeline galleries set, 1000 gids (957001-958000, -957032 used): abandoned maintenance cart 2x1 (+ overturned, spilled), pipe pressure gauge post 1x2 (+ smashed), emergency chem-suit cabinet 1x2 with the suit inside (+ opened, empty), lead-lined drum cluster 2x1 (+ breached), pipe-repair kit 1x1 (+ scattered); placed by the map generator's `CONFIG.furnitureSets['sludge-galleries']` |
| `sewer-props` | 989001 | the sewer network set, 1000 gids (989001-990000, -989048 used): collapsed-tunnel cave-in of moss-slicked sewer brick and silt 3x2 east-west / 2x3 north-south (`include` + `turn` + `stretch`; blocks its whole footprint, a progression blocker in art only) for the dead-end alcoves; blue-grey steel maintenance locker 1x2 (+ open, + looted); rat nest 1x1 (+ disturbed); washed-up debris pile 1x1 and 2x1; survivor's stash gang box under a trash-bag tarp 1x1 (+ opened); storm-drain sluice gate wheel 1x2 (+ seized); placed by the map generator's `CONFIG.furnitureSets.sewers` / `['sewers-main']` and `bunkerTemplates['sewer-maintenance']` (with `utility-props`' generators and valve stations) |
| `infection-props` | 965001 | the tentacle-infection set, 1000 gids (965001-966000, -965064 used; the seed-map generator's infection reskin at levels 1-3 and the boss lair): tentacle growths bursting from biomass blisters small 1x1 (+ severed), medium 1x2 (+ withered), large 2x2 four out of a pustuled mound (+ withered); pustule sac 1x1 (+ burst) and a cluster of five 2x1 (+ burst); flesh mounds 1x1 / 2x1; half-swallowed twins of `lab-l3-props`' lab table / specimen tank / chemical shelves 2x1 + 1x2 / centrifuge, `lab-office-props`' research desk / server rack, `medical-props`' gurney / hospital bed, `bunker-l1-props`' guard desk and `station-furniture`'s wall locker — each `include`s the source model unchanged (same cells, foot, collider) plus a collider-less biomass instance, so the generator swaps one in place; static (no wobble, sacs not poppable); placed by `CONFIG.infection.objects` and `CONFIG.furnitureSets.infected` |
| `mine-props` | 973001 | the woods' old mine set, 1000 gids (973001-974000, -973048 used): riveted steel ore cart east-west 2x1 empty / ore-filled (+ tipped on its side, ore spilled) and north-south 1x2 empty / ore-filled; timber tool rack with pickaxes and shovels 2x1 (+ picked over); pickaxe and shovel leaning 1x1; miner's lantern post with a hurricane oil lantern 1x2 lit (static glow) / gone out; squared mine-timber stack 2x1 (+ scattered); cave-ins of fallen rock and snapped timber sets 2x2 and 3x2 (alcove blockers); old dynamite crate 1x1 (+ pried open, sticks spilled; props); burlap ore sacks 1x1, ore heap 1x1; rail-end buffer stop 1x1 (+ smashed); miner's skeleton with helmet and pickaxe 2x1; placed by `CONFIG.furnitureSets.mine` / `['mine-deep']`. Its outdoor way in is the `mine-adit` interactable atlas (`mine_adit`: boarded / open) |
| `vent-crawl-props` | 981001 | the ventilation crawl network set, 1000 gids (981001-982000, -981032 used), minimal and nearly all walked over (`box: null`) so it never seals a 1-wide duct: rat nest of shredded insulation round a dark hollow 1x1 (+ abandoned, scattered), dropped flashlight with its beam pooled on the floor 1x1 (+ dead; static glow; flat glows need `depth_jump` ≥ 0.15 and `ao` off), the crawler's skeleton face down, arms reaching ahead 2x1 east-west and 1x2 head north, skull with knocked-off jaw over long bones 1x1, scattered bones 1x1, ammo-can stash with a blanket roll 1x1 and the `shanty-props` duffel scaled 0.9 1x1 (each + rifled; these block), bent kicked-out grille 1x1, clogged filter pad 1x1, loose blower housing 1x1 (+ wrecked; blocks); the network's two entrances are the `vent-links` interactable atlas (`vent-shaft-closed` / `-open`, `wall-vent-closed` / `-open`); placed by the map generator's `CONFIG.furnitureSets['vent-crawl']` |
| `boss-lair-props` | 993001 | the Level 4 boss lair ("brain hub") set, 1000 gids (993001-994000, -993096 used): the BigBrain's pool-edge anchors (the boss and its arms are entity art) — brain-stalk root mass 3x1, a veined biomass hump with thick fleshy cables plunging over the pool's north lip (+ severed, withered, cables hacked to oozing stumps), octopus-arm stump 1x1 rising out of a ring of sludge and curling over (+ severed) and arm coil 2x1 arching out of the sludge and back in (+ limp), afloat or on the shore; mounted machine guns — a heavy MG on a steel pintle behind a split steel gun shield in a sandbag horseshoe open to the south 2x2 and a pintle MG over a two-course sandbag wall 2x1, each manned-ready / abandoned (swung askew, belt empty, brass everywhere) / wrecked (bags burst, gun knocked off a scorched pintle, barrel bent), static art named for a future turret interactable; the doctor's lab ring — his workstation 3x1, a running CRT wired to a brain in a jar, stamped papers, notebook, mug, gooseneck lamp (+ wrecked), brain in a jar on an instrument pedestal 1x2 (+ smashed: glass shards, brain slumped out in ooze), research paper pile 1x1 and scattered research 2x1 (walked over, `box: null`), rolling chalkboard of brain diagrams 2x2 on `lab-office-props`' whiteboard stand (+ toppled 2x1); booby traps — tripwire between rebar stakes with a taped grenade and hung cans 2x1 / 3x1 / 1x2 / 1x3 to span a 2- or 3-wide tunnel (+ triggered: snapped, scorched; walked over), spring bear trap 1x1 (+ sprung, bloodied; walked over), sawn-off shotgun lashed to a cinder block 1x1 (+ fired); thin wires need r ≥ 0.028 m running north-south (a 0.02 m one there vanishes); placed by the map generator's `CONFIG.furnitureSets['boss-lair']` / `['boss-lair-catwalk']` |
| `haunted-crypt-props` | 995001 | the haunted church's Level 1 (the Crypt) and Level 2 (the Catacombs / Ossuary of the Wick candle cult) set, 1000 gids (995001-996000, -995080 used): six-sided wooden coffin closed 2x1 / 1x2 (vertical facings `include` the horizontal with `turn: -90, pivot: [0.335, 0.665]`), opened with a skeleton on the lining 2x1 / 1x2, smashed open 2x1, a leaning stack of four 2x2; bone pile 1x1 / large 2x2, skull pile 1x1, stepped skull pyramid 2x2, scattered skulls 1x1 (walked over; for loose bones reuse `vent-crawl-props`' bones-scattered), ossuary pillar of femur ends and skull rings 1x2, skull candle cluster 1x1; iron maiden 1x2 (+ open, spiked), gibbet hanging cage with a skeleton 1x2 (`cutout` bars over an earlier-drawn skeleton instance), torture rack 3x1, stocks 2x1, broken wrought-iron crypt gate between pier stubs 2x1; limestone floor tomb slab with an effigy relief 2x1 (walked over) and broken open over a black grave shaft 2x1 (blocks); the Wick altar — limestone crusted in black wax, an oxblood wax heart, skull candles 3x2; wax effigy 1x1, blood brazier 1x1, rusted floor chains with manacles 1x1 (walked over), gothic reliquary chest 1x1 (decor, not a container); flames / coals static. A group's `op: subtract` parts cut every part of that group, so each coffin of the stack has its own groups; flat walk-over slabs / chains need `depth_jump` ≥ 0.15 |
| `haunted-depths-props` | 996001 | the haunted church's Level 3 ("The Hollow") set, where the catacombs broke into the Vesper silver mine, 1000 gids (996001-997000, -996048 used): dripstone stalagmite 1x1 (+ broken) and cluster 2x1; skull on a cave rock 1x1; small skulls half buried in dirt 1x1 (three variations) and bone-strewn rubble 1x1 (walked over, `box: null`); collapsed mine timber set 2x1, stacked timber crib roof support 2x2; dropped rope-ladder coil 1x1 (walked over); `mine-props`' ore cart (`include`d unchanged) heaped with bones 2x1; wrecked ore chute on its trestle 2x2; the Wick's shrine to the Hollow Saint: bone altar mortared with wax, skulls in its face and candles lit 3x2, bone throne 2x2, man-high dripped tallow pillar 1x2, candle niche in a rock 1x1; sickly-glowing cave mushrooms 1x1 (walked over), webbed corpse 2x1; flames / glow static; pairs with `mine-props`' lantern posts / cave-ins / timber piles / miner skeleton, `boulders`, `lower-level-props`' catacomb shelf / ossuary altar and `haunted-church-props`' candles |
| `train-cars` | 3000001 | the Train Station's stationary rolling stock, 3000 gids (3000001-3003000, -3001080 used; art only, not yet placed): diesel locomotive, boxcar, passenger coach, tank car, flatcar (lumber / empty), caboose, each east-west 10x4 (caboose 7x4, track along the bottom row) and north-south 3x8 (caboose 3x7, track up the middle column, `include` + `turn: -90`), with burnt / derailed / open / spilled twins (boxcar on its side: `tilt` roll 90 + negative `sink`) |
| `train-props` | 3005001 | the Train Station's platform and track-side set, 1000 gids (3005001-3006000, -3005131 used; art only, not yet placed): platform bench, baggage cart, ticket booth, platform lamp, semaphore / colour-light signals, crossbuck, crossing gates, coal, rail ties, spare rails, hand-cart, switch stand, clock post, mail sacks, departures board, water column (+ wrecked twins) |
| `port-props` | 3150001 | the Shipping Port's interior set (port warehouses, transit sheds, cold store, customs shed, harbor master's office), 1000 gids (3150001-3151000, -3150080 used): north-south belt conveyor runs 1x3 (+ cartons, + jammed) meeting `factory-props`' east-west runs through yellow turntable corners 1x1 (ne / nw / se / sw) and tees (south / north); gravity roller conveyor 4x1 (+ broken); `warehouse-props`' orange racks drawn north-south 1x4 stocked / sparse / empty (built for the view, not turned: a turned run shows only its top deck); pine export crate 1x1 (+ smashed) and a stack of three 2x2; cargo-sack pallet, blue drum pallet, cable reel, hand truck (+ tipped) 1x1; diamond-plate dock leveler 2x1 (walked over); safety bollard 1x1; forklift battery charger 1x2 (+ smashed); dispatch desk 2x1 (+ ransacked); navy baggage locker bank 2x2 (+ pried); customs inspection table 2x1 (+ ransacked). Flat-topped crates and desks use `depth_jump: 0.2` (at 0.05 selout darkens a level top). Art only, not yet placed |
| `port-yard-props` | 3151001 | the Shipping Port's outdoor quay / container-yard set, 1000 gids (3151001-3152000, -3151144 used): shipping-container stacks 2-high east-west 3x3 (two colour mixes), 3-high 3x4, 2-high north-south 2x4 (`include`s of `models/containers/` with `remat` + negative `sink`), a north-south container with its doors open on a dark hold of cargo 2x3, a reefer with its refrigeration unit south 2x3, rusted-through (holed, roof dented) and crushed containers 3x2; dock gantry crane portal on two rail bogies 4x4, colliding only on the bogies (+ rusted, collapsed); mooring bollard 1x1 (+ hawser looped on), double bitt 2x1, cleat with rope 1x1; hawser coil 2x2, anchor-chain heaps 1x1 / 2x1, ship's anchor on its side 2x2; mooring buoy 1x1, beached channel buoys red / green 2x1, life-ring post 1x2; quay flood-light mast 1x3 (+ bent 1x3, snapped 1x2). Fences / gates reuse `chain-link-fence` and `barriers`' boom gates. Art only, not yet placed by the map generator |
| `botanical-props` | 3400001 | the Botanical Garden's outdoor set, 2000 gids (3400001-3402000, -3400160 used; art only, not yet placed): three-tier limestone fountain with a basin of scummy water 3x3 (+ dry and broken), birdbath 1x1 (+ toppled), yew-cone topiary in a planter and box-ball lollipop in an urn 1x2 (each + overgrown, + dead), clipped hedge length 2x2 (+ overgrown, + dead), urn planter on a pedestal 1x2 (+ toppled), dead palm in a terracotta tub 1x2 (+ cracked), brick raised bed 2x2 (+ dead, + dug), wrought-iron rose arbor 2x3 colliding on its posts only (+ collapsed), lattice trellis 2x2 (`cutout`; + fallen, walked over), sundial 1x1 (+ toppled), classical statue 1x2 (+ toppled 2x1), visitor map board 2x2 (+ smashed), finger-board signpost 1x2 (+ fallen), plant label 1x1 and cluster (walked over), wheelbarrow 1x1 (+ tipped), hose reel 1x1 (+ spilled), compost heap 2x1, entrance gate arch of brick piers and an iron overthrow 4x3, gates open (+ chained shut, + forced). Ironwork is generated by `models/botanical-props/garden-ironwork-gen.py`. A hollow (`op: subtract`) does not change which part paints a pixel, so water / soil inside a basin or tray is a `regions` entry on the vessel itself. The garden's whole gid block is 3400001-3499999: `greenhouse-props` 3405001, `botanical-decals` 3406001, `buildings-botanical` 3410001 (outdoor-building-generator) |
| `greenhouse-props` | 3405001 | the Botanical Garden's greenhouse / palm house / potting shed interior set, 1000 gids (3405001-3406000, -3405096 used; models written by `models/greenhouse-props/greenhouse-props-gen.py`): galvanized staging bench with seed trays 3x1 / 1x3 (each + overturned, + collapsed at one end; the vertical and collapsed ones `include` the horizontal with `turn` / `tilt`), seed-tray stack 1x1 (+ spilled, walked over), seed-tray rack 2x1 (+ stripped), hanging-basket stand 2x2 (+ toppled 2x1), shepherd's-hook basket 1x2 (+ bent), misting standpipe 1x2 (+ snapped), misting pump drum 1x1 (+ broken), compost bin 2x1 (+ burst), compost tumbler 1x1 (+ tipped), soil sacks 1x1 (+ torn), hose reel 1x1 (+ unspooled 2x1), terracotta pot cluster with a dead palm 2x1 (+ smashed), cast-iron heating pipes 3x1 / 1x3 (each + burst), tropical bed 3x2 (+ overgrown), oval lily pond 3x2 (+ drained), coal stove-boiler 1x1 lit (static glow; + cold); pairs with `farmhouse-furniture`'s planter rows / potting benches / seed shelf / watering cans / clay pots. Art only, not yet placed |
| `botanical-decals` | 3406001 | the Botanical Garden's outdoor walk-over ground decals, 1000 gids (3406001-3407000, -3406032 used; models written by `models/botanical-decals/botanical-decals-gen.py`), all 1x1 `box: null`: dead leaf litter, wet leaf piles, gravel spill, limestone stepping stones, terracotta shards, dead rose heads, moss patches, hedge clippings, mud boot prints, trampled weeds (x2 each); the speck kinds render `outline: false` so they lie in the ground. For `ground-decor`. Art only, not yet placed |
| `airfield-aircraft` | 3300001 | the Airport / Military Airfield's multi-tile aircraft, 4000 gids (3300001-3304000, -3300800 used; whole block 3300001-3399999 is the airfield's; art only, not yet placed), compressed like the train cars: a wrecked commuter jet in three east-west sections that line up end to end (each section's origin the fuselage's south flank, bottom rows on one map row) — nose 6x4, wing centre with its north wing and crumpled engine 7x6, tail with the navy fin 6x5 — and its debris: torn-off engine pod 3x2, snapped wing lying flat 5x2, seat rows 2x1; an intact commuter jet parked nose north at a gate stand 15x11 (`include`s the off-sheet base `commuter-jet-horizontal` with `turn: 90`); a four-engine transport with its rear ramp lowered 13x12; a Huey-like utility helicopter 7x4 (+ crashed on its side; the off-sheet `utility-helicopter-body` lets the wreck tilt the body without its rotor); a Cobra-like attack helicopter 7x4 (+ burnt; `attack-helicopter-body`); a Phantom-like fighter jet in SEA camouflage 10x5 (+ burnt on its belly); a light high-wing prop plane 5x5 (+ flipped, `tilt` roll 180). Winged aircraft collide on their whole footprint under the wings. A part's `rot` turns it about its own centre, so turn a multi-part assembly with the instance's `turn` instead |
| `airfield-props` | 3305001 | the Airport / Military Airfield's outdoor apron / runway / fuel farm / base-gate set, 1000 gids (3305001-3306000, -3305240 used; art only, not yet placed): ground support equipment east-west — mustard baggage tug 2x2 (+ burnt), covered baggage dolly with blue-grey curtains 2x2 (+ tipped onto its side, wheels to the camera, suitcases burst; `tilt` roll 90 + negative `sink`), pushback tractor 3x2, stair truck 4x3, belt loader 4x3, aviation fuel bowser 5x3 (+ burnt, `remat`), ground power unit 2x2, wheel chocks 1x1; jet bridge 6x4 colliding only on its rotunda column and wheeled drive leg (two instances, the tunnel walked under; + collapsed, tunnel dropped onto the apron); windsock 1x3 (+ limp, torn); runway / taxiway (blue) edge lights 1x1 (+ snapped, walked over); taxiway guidance sign 2x1 (+ knocked flat); PAPI unit 2x1; lattice airport beacon tower 1x4; ASR surveillance radar, open curved bar reflector on a lattice pedestal 3x4 (+ wrecked; no dome); fuel farm — large vertical tank 3x4 and small 2x3 (flat-ended: a capsule `cone` with its caps cut by `op: subtract` boxes, an ellipsoid roof), skid tank 3x2, dispensing stand 1x2, military fuel bladder 3x2; base gate — anti-ram wedge barrier 3x1 raised (+ lowered flush, walked over), concrete dragon's tooth 1x1, czech hedgehog 1x1, warning board 2x2; munitions trailer with two bombs 3x2 (+ empty). Fences, jersey barriers, boom gates, sandbags, concertina, drums, tents reuse their sheets. Note `rot: [pitch, yaw, roll]`: pitch tips +x up (an incline along x), yaw turns in plan |
| `airport-props` | 3306001 | the Airport terminal / hangar / tower-cab interior set, 1000 gids (3306001-3307000, -3306112 used; art only, not yet placed): terminal — check-in counter with agent CRTs and a baggage scale + belt 3x1 (+ ransacked), ticket kiosk 1x1, gate podium 1x1, oval baggage carousel 4x2 (+ luggage, + jammed; the round ends are discs — a capsule-cornered box squashed flat, since `cone` ends are spherical caps and a rounded box with a radius past its half height is a pillow), X-ray scanner 3x1 (+ smashed), walk-through metal detector 1x2 colliding only on its two side panels (+ toppled 1x2), departures / arrivals CRT pylon 1x2 (+ smashed), luggage trolley 1x1 (+ tipped); tower cab — sloped ATC console bank with radar scopes and strip bays 3x1 (+ dead, + smashed) and its north-west corner piece 2x2 (three instances), radar scope console 2x1 (+ dead), signal light gun 1x1, flight-strip board 2x1 (+ torn), binoculars on a tripod 1x1; hangar — turbofan on a transport cradle, intake south 2x2 (+ stripped), tripod aircraft jack 1x1, bomb cart 2x1, drop-tank dolly 2x1, parachute packing table 3x1 (+ ransacked), flight-gear rack 1x2 (+ looted), wheel dolly 1x1. A sloped desk is `rot: [0, 0, -22]` (roll tips +z toward -y: the desk faces south); seats / stanchions / luggage piles / gondolas / racks reuse `clinic-props`, `lab-entrance-props`, `retail-props`, `comms-props`, `station-furniture`, `garage-props` |
| `airfield-decals` | 3307001 | the airfield's collider-less runway / taxiway / apron paint decals, 1000 gids (3307001-3308000, -3307064 used; on `ground-decor`; art only, not yet placed): `sprite` objects painted tile-exact by `models/airfield-decals/paint-decals.py` (ground paint lies on the un-foreshortened map grid, so it is drawn there, not through the 35° camera; `render: {margin: 0}` so lines run edge to edge), worn faded paint — white runway centreline dash, edge stripe, threshold piano keys (each E-W / N-S, 1x1), runway designators 18 / 36 upright and 09 / 27 turned 2x2; yellow taxiway centreline E-W / N-S, quarter curves sw / se / nw / ne, tees south / north, runway holding-position bars across N-S / E-W taxiways, stand stop bar 1x1, stand number box "12" 2x1; tyre skid marks 2x1 / 1x2, jet-blast soot scorch 2x2, tar-sealed asphalt seams E-W / N-S, asphalt patch. Oil stains reuse `decals` |
| `city-street-props` | 3550001 | the Abandoned City's outdoor street set, 1000 gids (3550001-3551000, -3550064 used; whole block 3500001-3599999 is the abandoned city's; art only, not yet placed): dead traffic-light pole 1x3 (+ bent 1x3, knocked down 3x1), cobra-head streetlight 2x3 (+ toppled 3x1), parking meter 1x1 (+ snapped), supermarket cart corral 3x2 (+ full of `street-props`' carts), nested cart train 2x1, concrete planter with a dead shrub 2x2 (+ smashed), subway entrance stair 2x2 (+ chained shut), fallen sign letters 2x1, concrete bollard 1x1, dead street tree in an iron grate 1x2. Hydrants, news boxes, bus shelter, cones, barricades reuse `street-props` / `barriers` |
| `city-vehicles` | 3552001 | the Abandoned City's large vehicle wrecks, 2000 gids (3552001-3554000, -3552176 used; art only, not yet placed): cream / teal city transit bus east-west 7x3 (+ burnt out, + on its side) and north-south 2x6 (+ burnt), box delivery truck east-west 5x3 (+ burnt) and north-south 2x5 (+ burnt). Civilian car wrecks belong to the lootable-trunk task |
| `grocery-props` | 3555001 | the big grocery store's (Food King) interior set, 1000 gids (3555001-3556000, -3555112 used; art only, not yet placed): aisle gondola 4x2 stocked / sparse / looted (+ toppled 4x1), gondola endcap 1x2 (+ looted), checkout lane north-south 1x3 (+ looted), open chest-freezer island 3x2 (+ spoiled), glass-door wall freezer row 3x2 (+ broken), produce bin 2x2 (+ rotten), deli counter 3x2 (+ smashed), bread rack 1x2 (+ empty), milk crate stack 1x1, produce crate stack 2x1, U-boat stock cart 1x2 (+ tipped 2x1), cardboard baler 1x2, spilled cans / broken jar 1x1 (walked over). Pairs with `retail-props`' gondolas / drink coolers / stock racks, `street-props`' carts, `warehouse-props`' pallets and `diner-props`' freezer shelving |
| `radio-towers` | 3600001 | the tall radio towers, 1000 gids (3600001-3601000, -3600240 used; whole block 3600001-3699999 is the radio broadcast station's; art only, not yet placed): three-legged lattice tower 1x6 (lit beacons / dark rusted), leaning 2x6, snapped 2x3, collapsed east-west 7x2; four-legged broadcast tower 2x8 (lit / dark); guyed mast 3x9 with three anchor instances (lit / dark, one guy snapped); microwave relay tower with drum dishes 2x7 (+ damaged); guy anchor, equipment cabinet (+ smashed) 1x1; coax ice bridge 3x1. Generated by `models/radio-towers/radio-towers-gen.py` (radio-mast-gen's legs / bands); tall objects use `collider_pad` so the south piers are in the box; beacon glow static |
| `broadcast-yard-props` | 3601001 | the radio broadcast station's outdoor set, 1000 gids (3601001-3602000, -3601080 used; art only): satellite uplink dish 3x3 (+ damaged), log-periodic antenna 2x4 (+ rusted), whip antennas 1x2, wire dipole between two `include`d telephone poles 4x4, art-deco entrance sign with WKZD letters 3x2 (+ broken). Lettering is a `regions` glyph mask (`models/broadcast/broadcast-gen.py` `text_where`) |
| `broadcast-props` | 3602001 | the radio broadcast station's interior set, 1000 gids (3602001-3603000, -3602064 used; art only): transmitter bank 3x2 (lit / dead / smashed), mixing console 3x2 (+ ransacked), studio desk with boom mic 2x1 (+ ransacked), mic stand 1x2 (+ knocked over), tape reel shelf 2x2 (+ spilled), ON AIR light box on a stand 3x2 (lit / dark), floor cable runs 1x1 E-W / N-S (walked over) |
| `desert-flora` | 3700001 | the desert biome's flora, 300 gids (3700001-3700300, -3700064 used): saguaro small 1x2 / medium 1x3 / large 2x4, a bleached dead saguaro 1x3, barrel cactus x2, prickly pear x2 (one in fruit), yucca x2 (one in bloom), agave, tumbleweed, all 1x1 and standard foot / box; round floor art is foreshortened; placed by the v2 map generator's biome props (`tools/seed-map-generator-v2`). Ramps `cactus_*`, `yucca_leaf`, `agave_leaf` |
| `placeholder-trees` | 3710001 | 100 gids (3710001-3710100, -3710016 used): `placeholder-tree` 1x1, the shared placeholder sprite (magenta no-entry) pasted as a blocking stump-footed object, for biomes whose tree art isn't drawn yet (autumn-wood, savanna, mangrove, badlands, basalt, volcano); placed by the map generator's forest pass. After `desert-flora` |

| `mine-blasting-props` | 3200001 | the Mines' blasting set, 1000 gids (3200001-3201000, -3200048 used; whole block 3200001-3299999 is the Mines'; art only, not yet placed; `.dev/features/MINES-DESIGN.md`): dynamite crate stacks 2x1 / tall 2x2 / on a pallet 2x1, full crate lid off 1x1, tipped crate spilling sticks 2x1, scattered sticks 1x1 (two, walked over), taped bundle with fuse 1x1, plunger detonator with reel 1x1 (+ fired, wire cut), firing-wire coil 1x1, black powder keg 1x1 (+ cracked, + on its side spilling 2x1), keg pyramid 2x2, blasting-cap tins 1x1, magazine shelf 2x1 (+ looted), DANGER sign post 1x2 (+ knocked down 2x1), jackleg drill 1x2, drill-steel rack 2x1, charged rock face 2x1, blast rubble 2x1 |
| `mine-workings-props` | 3201001 | the Mines' L1-L2 workings, 1000 gids (3201001-3202000, -3201112 used; art only): silver-vein rock 1x1 / 2x1 / 2x2, iron-ore and quartz-vein rocks 1x1; walk-over rail pieces matching `mine-floor-decals`' `rail_iron_*` (curves NE / NW 2x2, switch with throw lever 2x2, crossing 1x1, broken rail 1x1, turntable 3x3; generated by `models/mine-workings/rail-gen.py`); windlass over a winze 2x2, hoist drum 2x2, chain-hoist tripod 1x2; mine cage 2x2 (+ crashed); jaw crusher 3x2 (+ broken), stamp mill 3x2; sluice 3x1 / 1x3 (+ broken); timber set 3x2 (+ broken; posts collide), timber post with hook 1x2, crib with jack 1x2; choked raise 2x2; hand pump 1x2, beam pump 2x2, pipe with valve 2x1 |
| `mine-camp-props` | 3202001 | the Mines' office / change house / bunkhouse / lamp room / assay set, 1000 gids (3202001-3203000, -3202080 used; art only): foreman's desk 2x1 (+ ransacked), mine-plan table 2x2 (+ askew), payroll safe 1x1 (+ blown), chalk shift board 1x2 (+ toppled 2x1), pot-belly stove 1x1 (+ cold), locker bank 2x2 (+ looted), basket hoist 2x2 (+ dropped), bunk 1x2 (+ stripped), triple bunk 1x2, footlocker 1x1 (+ rifled), cap-lamp rack 2x1 (+ emptied), check-tag board full / sparse 1x1, assay bench 2x1 (+ smashed), ore sample shelf 2x1, card table 2x1 (+ flipped), lunch pails 1x1, coffee crate 1x1, first-aid box 1x1 (+ opened), sheeted stretcher 2x1 |
| `mine-deep-props` | 3203001 | the Mines' L3 flooded deep and L4 Motherlode set, 1000 gids (3203001-3204000, -3203080 used; art only): walk-over pools 1x1 / 2x1 / 2x2, seep puddle, wet sheen, ore runoff 1x1; half-sunk cart 2x1, drowned timbers 2x1, drowned miner 2x1, staff gauge 1x2, hose out of a winze 2x1; glowing crystals small x2 1x1 / medium 1x2 / large 2x2, crystal boulder 2x1, shattered stump 1x1, crystal through a timber set 2x1; amber shelf fungus post 1x2, giant mushroom 1x2, mushroom ring 2x1; dripstone column 1x2; boss cavern: the Motherlode geode 3x3, the nest 3x2, crushed cage 2x2, offering circle 2x2 (walked over); glow static |
| `mine-yard-props` | 3204001 | the Mines' outdoor (L0) set, 1000 gids (3204001-3205000, -3204112 used; art only): tailings piles 2x1 / 3x2, slag heap 2x2, waste-rock dump with a tipped cart 3x2; rail trestle east-west 3x2, north-south 2x3, end 2x2, broken span 3x2 (bents collide; `models/mine-yard/trestle-gen.py`); cart on a rail stub 2x1, derailed cart 2x1; cable reel 2x2, wire-rope coil 1x1, steam boiler 3x2 (+ burst), ore chute 2x2, wheel sets 1x1, rail pile 2x1, mule trough and pump 2x1, ore wagon wreck 3x2, mule skeleton 2x1, claim sign 1x2, signal bell post 1x2, fallen sheave wheel 2x2, weathered timber stack 3x1. Interactable atlases (no gids): `mine-links` (mine ladder up 1x2, ladder hole open / grated, winze hatch closed / open, ore pass, cage gate closed / open 1x2, rope descent) and `mine-entrances` (timber portal open / boarded, caved portal, concrete portal open / closed, shaft collar open / capped, all 2x2; cliff ladder 1x2; ground hatch closed / open) |
The game auto-discovers any object sheet JSON in `src/assets/sprites/tiles/objects/static/`, so
building a sheet is all the game needs to know about it. A map chunk only loads a sheet it lists
in `tilesets`, and the map generator (`tools/seed-map-generator/generate-maps.mjs`) decides what to place.

`format: atlas` (no `firstgid`/`max_tiles`) writes an interactable sprite atlas instead, into
`src/assets/sprites/tiles/objects/interactable/`: one named frame per object, `solid` = its foot
boxes, in the pixels of the frame's bottom cell (a 1x2 frame is drawn up from the instance's cell, its def's `tileHeight: 2`, and collides and depth-sorts on that cell); `highlight: true` adds a `<name>-highlight` frame ringed 1 px in the palette's `highlight`
colour, so its models need `margin: 2` (the outline takes the first px, the ring the second). A model with
`box: null` gets `solid: []` — walked over, like a flat hatch — since a frame with no `solid` at all
blocks its whole cell.

## Repo layout

```
objgen/        the engine: sdf.py shapes, model.py loader + generators, render.py, sheet.py, preview.py, cli.py
palettes/      objects.yaml, the shared colours
models/<kind>/ one .object.yaml per object
sheets/        one .sheet.yaml per game sheet
output/        previews (git-ignored); the sheets themselves are written into src/assets
```
