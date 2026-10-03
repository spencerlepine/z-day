# Map Generation

Offline tools that generate the game's maps and world minimap. Nothing here runs at
runtime — the game only ever reads the committed JSON these scripts produce.

## Commands

```bash
# Install dependencies (pngjs, for the minimap)
npm install

# Generate the 10 overworld maps (deletes the old generated map files first)
node generate-maps.mjs

# Check the ground invariants, reachability, and that the player can't leave the map
node verify-maps.mjs

# Rebuild the minimap manifest + debug PNG from the generated maps
node gen-minimap.mjs
```

Run them in that order: the minimap is derived from the map JSON, so regenerating
maps without regenerating the minimap leaves the in-game map screen stale.

Output is **deterministic** — `CONFIG.seed` in `generate-maps.mjs` is a fixed number,
and re-running produces byte-identical JSON. Every `rng()` call feeds one stream, so
adding, removing or reordering calls changes all downstream output; a diff touching
maps you didn't mean to change usually means an rng call moved.

## The layered ground system (V2)

Every overworld map has exactly six tile layers, in bottom-to-top draw order. The names are
the contract between the generator, `MapLayerName` in `src/systems/world/MapSystem.ts`, and
the container routing in `src/systems/world/TileCullingSystem.ts`.

| # | Layer | Contents | Container | Collision |
|---|---|---|---|---|
| 1 | `ground-base` | Grass center tile, wall ring + a noisy margin outside it | ground | none |
| 1b | `ground-underlay` | Sand (patches, beaches, a desert's floor) and a forest's floor | ground | none |
| 2 | `ground-overlay` | Dirt / gravel / water blobs and paths | ground | water only |
| 3 | `ground-decor` | Cosmetics: rocks (pebbles, flowers, stairs to come) | decorations | none |
| 4 | `objects` | Non-destructible tile colliders | wall | blocks |
| 5 | `structures` | Perimeter ring, buildings, wall compounds; `overhead` tiles walk-behind | wall / overhead | blocks |

Layers 1–2 are what replaced V1's single `ground` layer. In V1 every material
boundary needed a hand-painted **opaque** sheet per material *pair* (`grass-with-dirt`,
`dirt-with-gravel`, …) — O(n²) art, with a blocky fallback for any pair nobody had
painted. In V2 each material is one self-contained 80×48 sheet with transparent,
deliberately ragged edges, so stacking layer 2 over layer 1 blends any material over
any other with O(n) art.

Layer 1 is a **shell**, not a full rectangle: grass is filled everywhere inside the
wall ring plus a noisy band `CONFIG.groundBase.outerMargin` tiles wide outside it, and
cells past that are left empty. That makes a transparent gap impossible anywhere the
player can stand — which is why V1's grass fringe/skirt passes are gone — while keeping
the map corners empty, so a room draws on the world minimap as its own silhouette
instead of as a solid green square overlapping its neighbours' bounding boxes.

The margin has to stay wider than half a viewport (~13 tiles at the default zoom, minus
the 3-tile wall the player cannot cross) or the edge of the fill becomes visible from
inside the room.

| Knob | Default | Effect |
|---|---|---|
| `outerMargin` | `10` | Tiles of grass kept outside the wall ring |
| `noiseAmplitude` | `3` | Raggedness of the shell's outer edge, in tiles |
| `noiseFrequency` | `0.09` | Noise scale for that edge (smaller = longer wobbles) |

### Sand is the underlay

Sand is the one material that has to **touch** the others: a beach meets water, a
desert has gravel lying on it, and a sand patch may run under a dirt patch. The
overlay's grass gap forbids all three, so sand gets a layer of its own, BENEATH the
overlay. Every overlay edge drawn over sand then shows sand through its ragged
border instead of grass, which is all "layers properly" needs. `generateGroundUnderlay`
builds it from the FINISHED overlay, and the overlay never reads it back.

Everything is tuned in `CONFIG.biome.sand` and `CONFIG.biome.deserts`, and it is all
sampled in world tiles (`sandWanted`), so a chunk's margin matches the world-map gaps:

| Source | Rule |
|---|---|
| Patches | Sparse blobs on grass. They may sit under dirt, but keep `gravelGap` tiles of grass from gravel and `patchWaterClearance` from water |
| Beaches | Where the beach noise fires, sand runs `width` (1-3) tiles up the shore **and under the water there**, so the water's edge shows sand. Sparse, so most water stays grass-bordered |
| Deserts | A noisy blob, anchored on a chunk (`anchors`, room indices), whose floor is sand outright. Inside one, the chunk's patches are `deserts.patches` (gravel only), dirt paths stop at its edge, there are no ponds, and every structure floor is gravel. Nothing grows on sand, so a desert has no trees |

**The forest floor is the forest's fill**, exactly as sand is the desert's: every forest blob
(`CONFIG.biome.forests.floor`, null to turn it off) is floored with it, water and patches
included, and a full tile of it holds a tree just as full grass does. A desert wins where
the two overlap. Sand and forest floor share the layer, so they cannot touch — sand keeps
a tile of grass off any forest floor, and `verify-maps.mjs` asserts it.

**A beach never leaves a hairline of grass.** Land sand may not touch (8-way) water
with no sand under it, or that water's ragged edge would show grass between the two.
So a beach either runs under the water it meets or stops a tile short of it.
`verify-maps.mjs` asserts this.

### Texture variants of the full tile

Grass, dirt, gravel, sand, forest floor and water each carry a **row 3** in their sheet: four
variants of the CENTER tile (gids `firstgid + 15..18` — each sheet has 20 gids reserved),
drawn by `tools/generate-ground-tiles`. `applyCenterVariants` swaps every plain CENTER
cell for plain-or-a-variant by `CONFIG.groundVariants.weights`, hashed from the world
tile, so it is fixed at build time and never rolled at runtime. It runs LAST in
`generateRoom`, so every earlier pass — footing, underlay, reachability — still reads a
full tile as the one plain CENTER gid. Edge pieces are never varied, and the world-map
gaps stay plain. Water's variants #3 and #4 animate at runtime (`tilesets.json`
`animations`, played by `TileCullingSystem`); the map stores only their frame-0 gid, and
every water variant gid carries a `true` collider like the plain centre.

### The 15-tile material sheet

5 columns × 3 rows of 16×16 tiles. Only the center tile is fully opaque.

```
col:    0        1        2        3          4
row 0   ┌ NW     ─ N      ┐ NE     inner SE   inner SW
row 1   │ W      █ CENTER │ E      inner NE   inner NW
row 2   └ SW     ─ S      ┘ SE     ╲ back     ╱ forward
```

`pickOverlayTile` chooses one per cell from the 8-neighbourhood: group 1 for straight
edges and convex corners, group 2 for a concave notch where a single diagonal is
grass, group 3 for two opposite diagonal notches at once.

> **Deviation from the sheet spec:** group 2 tiles are named here by the corner that
> is **cut away**, which is the opposite of the spec's naming. Verified against the
> art's alpha — tile (3,0) is opaque in NW/NE/SW and ~48% in SE, so it is the tile for
> a notch to the south-east.

### The grass-gap invariant

The generator keeps at least `CONFIG.groundOverlay.materialGap` (default 1) tiles of
grass between any two *different* overlay materials. Consequently the only transition
that ever occurs is **material-over-grass**, so the layer beneath any overlay edge tile
is always the layer-1 grass fill — which is exactly why two ground layers suffice.
There is deliberately no general n-layer blending engine. `verify-maps.mjs` asserts
this invariant; don't relax it without re-deriving the layer count.

### Water is solid

All 15 water gids (4061–4075) have a `colliders` entry in `tilesets.json`, so the
player, enemies and dogs cannot enter water — collision is per-*tile*, not per-layer,
which is what lets a "ground" layer block.

The 8 group-1 edge tiles are part grass, so each narrows its box to the half the water
actually covers — 8px wide for the E/W edges, 8px tall for N/S, an 8×8 quadrant for the
four corners. The center tile and the group 2/3 tiles are (nearly) all water, so they
declare `true` and block their whole footprint:

```json
"colliders": {
  "4061": { "x": 8, "y": 8, "width": 8, "height": 8 },
  "4062": { "x": 0, "y": 8, "width": 16, "height": 8 },
  "4067": true
}
```

That is the whole collision model, for every sheet: presence of a GID key means the
tile blocks, and the value says how much of it. Sub-tile boxes used to require a second
field declared per *sheet* rather than per tile, which couldn't express 15 different
shapes; both it and the old parallel `solid` id list are gone.

Note this only affects *physics*. `getSolidGrid` is a per-cell boolean, so pathfinding
still treats a half-covered water tile as fully blocked and routes enemies around it —
the same conservative approximation walk-behind walls already get.

Three knock-on rules the generator enforces, all easy to break by accident:

- Nothing is placed in water — water cells are marked in the occupancy grid before any
  decor, rock, fence, container or overhead wall is scattered.
- `clearWaterAroundDoor` scrubs water from each door's approach corridor, or a
  connection becomes a dead end.
- The spawn point must be dry land; failing the random probes, a deterministic
  nearest-to-center interior sweep picks one.

`verify-maps.mjs` checks all three, plus a flood fill from the spawn point proving no
blob strands an interactable behind itself.

### Overlay generation stages

`generateGroundOverlay` builds a per-cell *material* grid, cleans it, and only then
resolves GIDs. Keeping paint and resolve apart lets the tile picker assume the clean
invariant above.

1. `paintMaterialPatches` — noise blobs per material
2. `paintPath` × N — curved routes, painted after the blobs so a route is never chopped up
3. the biome's ground (lakes, rivers, the margin's patches) stamped over both
4. **the ground plan applied** — enclosure floors in, everything it blocks back to grass
5. `jitterBoundaries` — high-frequency noise wobble on the outlines, so edges don't run straight
6. `smoothCurvature` × `curvaturePasses` — 3×3 majority filter; the main roundness lever
7. `roundBlobs` × `smoothPasses` — shave protruding knobs, fill single-tile notches
8. `fillWaterNotches` — flood grass inlets narrower than `waterMinWidth` cutting into a lake
9. `wearStructureFloors` — nibble the inside edge of each compound floor
10. `eraseUndersizedBlobs` / `separateMaterials` / `enforceMinThickness` / `enforceWaterMinWidth`,
    iterated to a fixed point
11. `fordAcrossWater`, then the invariant passes once more (a ford's square cut leaves slivers)
12. `resolveOverlayGids` — 8-neighbour bitmask → sheet tile

**Water is built of rounded blocks, so it is never thin and never square.** `enforceWaterMinWidth`
is a morphological opening by a `waterMinWidth`² (4×4) square with its four corner tiles cut off
(`roundedStamp`): a water tile survives only if a full stamp of water covers it, so every lake and
river is a union of stamps — no spikes, slivers or necks, and no square convex corner, since every
corner of the union is a stamp's chamfered one, a one-tile step the corner and inner-corner tiles
draw as a curve. `fillWaterNotches` rounds concave corners with the same stamp on the grass; where
the plan forbids flooding (a door's dry approach), `chamferSquareShoreCorners` rounds the corner
from the water side instead. `verify-maps.mjs` asserts both. And a pond is kept only if it holds a full `waterMinCore`²
(5×5) block (`eraseWaterWithoutCore`), so a town has a few real ponds rather than many puddles.
Cells with no `ground-base` count as water for both, like off-map: a world river grazing the
margin lands only a sliver on the ground, and that is the edge of a full river, not a thin one.

**World water never crosses a wall ring.** A river is a shortest path (`routeRiver`, A* over world
tiles) with every ring plus `rivers.ringClearance` tiles of bank walled off, so it winds between
the towns and never enters one — which also means no ford is ever cut through it, and at 5-6 tiles
wide it can't be crossed. A grid path is long straight and 45° runs, so it is only the backbone:
`snakeRiver` pushes it sideways by a sine whose wavelength and height drift with noise
(`rivers.snake`), eased out at both ends and shrunk wherever a town is near, so the bends never
cost the clearance. The router also keeps off the world's own border except at the river's mouth. A lake's widest possible shore keeps `lakes.ringClearance` off every
ring. The margin's dirt and gravel keep one tile off world water (`gapGroundAt`), or
`separateMaterials` would erode the river side of the seam.

Stages 5–8 are the SHAPE passes and every write in them goes through `planAllows`, so a
patch cannot wobble a tile into a structure's apron and a floor is never rounded off. Stage 10
holds the **invariant** passes, and those deliberately *do* run over the floors — they only
ever erase, so the worst they can do to a courtyard is a cosmetic nibble, and in exchange a
floor can never be the thing that ships an undrawable tile or a material-vs-material seam.

### Why Layer 2 is built last

**The overlay is built AFTER the structural passes, and that inversion is the point.** It used
to be step 2 of `generateRoom`, finished and resolved to GIDs before a single wall existed, so
nothing tied the ground to the town: a dirt blob floored half a compound's courtyard, ran
straight out through its wall and kept going into the field, and a building sat in the middle
of a patch that passed it on three sides. The order in `generateRoom` is now:

| # | Pass | Reads | Writes |
|---|---|---|---|
| 1 | `generateBaseAndPerimeter`, `computeInterior` | — | Layer 1, the ring |
| 2 | the biome's ground for this footprint | the world biome | `biomeGround` |
| 3 | `markPlannedWaterOccupied` | `biomeGround`, `patchMaterialAt` | occupancy |
| 4 | connection doors | the ring | Layer 5, `plan.keepDry` |
| 5 | `placeWallCompounds` | occupancy | Layer 5, `plan.floor` |
| 6 | `placeBuildings` + `attachBuildingInteriors` | occupancy | Layer 5, `plan.blocked`, the door aprons |
| 7 | `placeFenceEnclosure` × N | occupancy | interactables, `plan.floor` |
| 8 | **`generateGroundOverlay`** | `plan` | **Layer 2** |
| 9 | `markWaterOccupied`, `markUnreachableOccupied` | Layer 2 | occupancy |
| 10 | containers, signs, wall art, spawn, boss, biome objects | everything | the rest |

The one thing that made this circular is **water**, which is on Layer 2 but is *solid*, so a
compound has to know where it is before it picks a spot. It is broken by splitting the question
in two:

- **`markPlannedWaterOccupied`** (step 3) gives the structural passes a cheap pre-image. Both
  water sources are pure functions of position — the biome's lakes and rivers, and
  `patchMaterialAt` for the chunk's own ponds — so the answer is available with no overlay. It
  is deliberately *conservative*, since the clean-up chain then erodes a good deal of what the
  threshold paints.
- **A floored footprint is the backstop.** Any water that still lands under a structure is
  forced back to grass by `plan.floor`, so correctness never rests on the pre-image being
  exact. The pre-image's job is only that a lake or a river is never the thing that gets
  scrubbed — hence `waterClearance`, kept at 1, since each structure keeps its own `spacing`
  clear on top of it.

`markWaterOccupied` and `markUnreachableOccupied` still run on the FINISHED layer (step 9), so
the containers, signs, spawn point and boss are held to the real water, as before.

### Structure floors and the apron band

`CONFIG.structureGround` is the tuning; `planStructureGround` is the mechanism. A structural
pass does not paint — it **records** what it wants of the ground on a per-cell plan
(`createGroundPlan`), which `generateGroundOverlay` is the only reader of.

| Structure | Floor | Apron |
|---|---|---|
| Wall compound | its WHOLE footprint — courtyard, wall cells and entrance gaps | `apron` (2) |
| Fence pen | its whole footprint, posts included | `fenceApron` (1) |
| Building | none; its roof is solid | `apron` (2) |
| A building door | a `doorApron` (3×2) patch directly south of it, at `doorApronChance` | `apron` (2) |

- **The apron band is the whole proof that the grass-gap invariant still holds.** Inside the
  band every cell is floor or forced grass, so a foreign material can only exist *outside* it —
  at least `apron + 1` tiles from the nearest floor cell, against a `materialGap` of 1. No case
  analysis per structure kind, and nothing to re-derive when two of them land close together.
- **The floor runs UNDER the wall cells, on purpose.** The wall art is a 3/4 view and its tile
  is part transparent, so leaving the wall's own cell as grass draws a stripe of grass hugging
  every wall — the exact artefact this pass exists to remove. It also makes the floor's outline
  *literally* the compound's footprint, so a corner cut and a stepped corner show in the ground.
- **The entrance gaps carry the floor through, and are the one part never worn**
  (`wearStructureFloors` skips a gap cell and its neighbours). Everywhere else the floor's edge
  is under a wall tile, so a nibble there is a speck of grass at the wall's base; at a gate it
  is open ground the player walks over, and bare grass across it reads as a hole in the wall
  rather than as a way in.
- **Nesting works by two rules in `planStructureGround`,** since a building or a pen may well
  land inside a courtyard: an existing floor is **never blocked** (so a building in a yard
  stands *on* the yard instead of punching a ring of grass out of it), and the material is
  **adopted** (`adoptFloorMaterial`) rather than re-rolled when one is already planned in reach,
  so two enclosures a tile apart share one surface instead of needing a gap there is no room for.
- **One material per enclosure, never two** — a second would put a material boundary *inside* a
  courtyard, where the grass gap it needs cannot fit.
- **Wear is noise, not `rng()`.** Wear is a property of the *place*, so re-rolling one
  compound's size does not re-roll every other compound's edges with it.

**Why patches come out round rather than square.** Three things fight grid-alignment, and
all three are needed:

- `groundNoise` samples in a frame rotated ~23° and sums **two octaves**. Value noise
  lives on an integer lattice, so a single axis-aligned octave gives iso-contours — and
  therefore blob outlines — that run along X and Y. That alone is what made early output
  look squared-off.
- `jitterBoundaries` perturbs only boundary cells, breaking up any edge that still
  follows one smooth contour.
- `smoothCurvature` is a majority filter: on a convex corner 4 of 9 neighbours are
  material so the corner is cut, in a concave dent 6 of 9 are so it fills, and along a
  straight edge it's 6 either way so nothing moves. Iterating chamfers a square toward a
  circle at roughly constant area — unlike a shave-only pass, which just erodes.

Patch `threshold` values are calibrated for the two-octave noise, whose values cluster
nearer 0.5 than a single octave's. Change the octave weighting and coverage collapses
until you retune them.

Knobs in `CONFIG.groundOverlay`:

| Knob | Default | Effect |
|---|---|---|
| `patches[]` | — | Per material: noise `frequency` (smaller = larger patches) and `threshold` (higher = more coverage) |
| `minFeatureSize` | `6` | Blobs smaller than this are erased; a 1–2 tile speckle reads as noise |
| `minThickness` | `2` | Narrowest a patch or path may be. **Must stay >= 2** (see below) |
| `materialGap` | `1` | Grass tiles kept between two different materials |
| `edgeJitter` | — | Outline roughening: `amplitude`, `frequency`, `noiseOffset` |
| `curvaturePasses` | `4` | Majority-filter passes; **the knob to turn for roundness** |
| `curvatureThreshold` | `5` | Of 9 neighbours: `5` rounds aggressively, `6` is gentler |
| `smoothPasses` | `3` | More passes = rounder, but smaller, blobs |

`CONFIG.paths.width.min` must stay `>= minThickness`. A 1-tile-wide run needs ragged
edges on two **opposite** sides at once, and no tile in the sheet has that — it could
only be drawn with a hard seam down one bank. `enforceMinThickness` erases anything
narrower, so lowering the path width just deletes the path. The generator logs a
`single-side fallback` count per map; it should be **0**, and a non-zero value means
some geometry slipped past the thickness rule.

## Structures: the perimeter, buildings and wall compounds

All three are drawn from **nine-slice object sheets** in
`src/assets/sprites/tiles/objects/` (`outdoor-walls.json`, `building-and-door.json`). Those are
self-describing — they carry their own per-tile collider boxes and walk-behind flags — so
they need no `tilesets.json` entry, only a name in the map's `tilesets` array.

**Buildings** (`placeBuildings`) are squares, minimum 3×3, because that is what a
nine-slice can draw: every cell of a 3×3 is a corner or an edge, and a bigger building
repeats the middle row and column. The roof fill is solid — there are no interiors yet —
and a door tile swapped into the bottom run marks where an entrance will go. At
`twoStoreyChance` a building gets a **second storey**: one extra row of plain roof fill
(`CENTER`) under the roof's south edge, which continues the facade with no seam. The door goes
in that lowest row and is drawn with the `-lower-storey` door frames (a per-instance `sprites`
override), because the standard door art carries the roof-edge strip in its top 4px.

**Wall compounds** (`placeWallCompounds`) are the large rectangular enclosures — parking
lots, walled yards, and the alleys between a pair of them. They replaced free-floating
horizontal wall runs, which read as a generator artefact: nothing in a real town builds a
wall that encloses nothing, so the unit of generation is an **enclosure**, and every wall
tile belongs to one. Three rules keep them plausible:

- **Rectangles only** — never a circle or a blob. Two irregularities are allowed, both
  rectilinear and both drawn with the step pieces the map perimeter already uses: one whole
  corner squared off (`cornerCutChance`), and a shallow 1–2 tile staircase at any corner
  (`cornerRounding`), so four identical right-angle turns don't make every compound look
  stamped from the same die. Any notch leaves the two arms touching only diagonally, which
  the autotile cannot join — so an **elbow cell is filled in from the courtyard side**, the
  same fix `fillDiagonalElbows` applies to the perimeter.
- **Long walls, small openings.** Entrances are 2–4 tile gaps cut only from the middle of a
  *straight* run (`straightWallRuns`), never within `cornerClearance` of a turn, so a gap
  can never eat a corner or read as a missing side. One or two entrances is the common case
  and a third is rare (`gapCountWeights`) — more than that reads as an unfinished wall.
- **The courtyard is left as open floor** and is not marked occupied, so the later building,
  container and sign passes fill it exactly as they fill open ground. It is, however,
  *surfaced*: a compound records a gravel or dirt floor over its whole footprint on the ground
  plan, which Layer 2 is then built from — see "Structure floors and the apron band" above.

They are placed **before** buildings — a compound is several times a building's footprint
and finds a spot last if it goes second — and both before Layer 2, which is built from what
they recorded.

The art comes from the same `autotileWallCells` that draws the perimeter, but with the
**courtyard** as the interior mask rather than the room. That matters: a compound's south
run has open floor on both sides, and only the courtyard says which side is inside, hence
which of the two 3/4-view faces the run should show.

**The perimeter** is the disc's boundary, one tile thick, with its piece chosen per cell by
`resolveWallGids`. Three things had to be true at once, and each was a bug first:

1. **The ring is the boundary of the filled disc, not an annulus.** `dist <= r && dist > r - 1`
   leaks: the noisy radius can jump more than a tile between neighbouring cells, the
   outside flood-fill escapes through the gap, and the room ends up with no interior at
   all. Taking every inside cell that has an outside cardinal neighbour is watertight by
   construction at exactly one tile.
2. **Diagonal steps get an elbow cell.** The boundary has one cell per row down its side,
   so where that shifts a column the two cells touch only at their corners. That is
   airtight for movement but leaves nowhere for a corner piece to live, and the art draws
   as a ladder of disconnected rails. The elbow is taken from the inside, so the wall
   thickens inward rather than out over unfilled ground.
3. **The piece is chosen by wall connectivity first, interior side second.** Which piece
   joins a run to its neighbours is a fact about the NEIGHBOURS; choosing by interior side
   alone gives corners of the wrong handedness, whose rail ends in mid-air. The interior
   side then picks between the two pieces that share a shape, because the art is a 3/4
   view: the north arc is the far face (walk-behind, collider at its base) and the south
   arc is the near face.

### The wall sheet is a 4x4 autotile, not a nine-slice

`outdoor-walls.json` has 13 pieces, and each addition past the original nine fixed a specific visible
defect. Worth knowing before editing either the art or `resolveWallGids`:

- **Handedness.** Every left-handed piece draws its cream stroke at x9-11 and every
  right-handed one at x5-7, 4px apart, so both sides of a rectangle hug their interior. The two
  cannot be mixed along one run.
- **Four step pieces (row 3).** A nine-slice has one corner per turn direction, each with its
  arm locked to one column. A step turns *twice*, so the second turn needs the same connection
  set with the arm on the other column. Without those the rail jumped 4px mid-wall.
- **Two end caps.** A band's vertical edges carry no outline because a band is drawn to
  continue. A decorative run has to stop, and a dead-end beside a door has to stop, so both
  ends need closing or they show raw fill against the ground.
- **Three tones.** cream = top cap, mid grey = fill, **dark grey = the outline against the
  world**. The outline is only drawn on edges that do NOT continue into a neighbour, and on a
  connected edge only the stroke's cream core stays open — leave the stroke's own border open
  and a step gets a mid-grey dot where its outline should run.

The colliders are 8px halves rather than whole tiles for the same reason the art is: the wall
is one tile thick and should read that way.

### Why the ring is a simple closed curve

Every piece connects exactly two sides, so a cell with one neighbour has no piece (it draws as
an uncapped tick) and a cell with three gets drawn as a turn that abandons one of its arms (a
tick poking out of the wall). Rather than author T-junctions, a cross and four caps, the
generator makes the ring a curve: `pruneWallStubs` removes cells with fewer than two
neighbours and `thinWallBlocks` reduces the 2x2 squares the elbow pass creates.

**Both check every removal against `isRingClosed` instead of arguing for it.** "A cell with one
neighbour cannot be part of a closed curve, so it holds nothing shut" sounds right and is
false — watertightness is a property of the blocking set, not of a curve, so a lone cell can be
the only thing capping a one-cell channel. Reasoned through rather than tested, that pass
opened the perimeter on 8 of 10 maps.

### Deferred

Still commented out in `generate-maps.mjs`, not deleted:

- **Vehicles / military props** — `loadObjectSheets` + `placeVehicles`, retained and
  uncalled, because no V2 art exists for them yet. There is a note at the definition
  explaining what to restore.

## Minimap

`gen-minimap.mjs` resolves every tile to its average color and composites the layers
**bottom-to-top with src-over alpha**. That is load-bearing for V2: overlay tiles are
partially transparent, so a dirt edge has to blend with the grass beneath it. Tile
color is averaged **weighted by alpha**, because a transparent PNG pixel usually
stores `rgb(0,0,0)` and averaging those in unweighted would give every ragged edge a
dark halo.

Outputs into `src/assets/maps/`:

- `world-minimap.json` — the manifest the game loads (`src/ui/components/MapData.ts`): per-room
  pin coordinates, rects, and pixels as a compact hex string
- `world-minimap.debug.png` — scaled composite for eyeballing only; not read at runtime

`TILES_PER_PIXEL` (default `1`) sets how many tiles merge into one output pixel;
`DEBUG_PNG_SCALE` (default `2`) only affects the debug image.

## What `verify-maps.mjs` checks

The ground invariants (base fill, one material per transition, nothing in water) plus two
things about whether a map is *playable*:

- **Reachability** — every interactable is walkable-to from the spawn point. Conservative:
  a walk-behind run counts as fully blocking, so it over-reports rather than under-reports.
  Buildings are what made this bite: a solid shell plus a water blob can pinch off a pocket
  of floor, and a container dropped in one is loot nobody can reach. The generator now folds
  the unreachable region into its occupancy grid (`markUnreachableOccupied`), which every
  placement pass already respects.
- **Structure ground** — a fence pen is floored completely and in ONE material (a 4-6 tile pen is
  right at `minFeatureSize`, so it is the floor most likely to be nibbled away, and a half-floored
  pen is the visible symptom), and a building's footprint is uniformly surfaced: every shell tile
  over the same material, or every shell tile over bare grass. A patch straddling a building's
  footprint *is* a patch running under and past it. Both hold by construction once Layer 2 is built
  from the ground plan, and both fail loudly on the pre-change output.
- **Water vs walls** — no water under a wall-ring tile or touching one from both sides, and every
  tile the world plan calls river (2+ tiles inside the drawn ground) is still water, so the clean-up
  never narrowed a river below its planned width.
- **Containment** — the player cannot walk out of the map. This one runs in **pixel space**
  against the real sub-tile collider boxes and a 12×14 player, because no tile-level check
  can see the failure it is looking for: collision is sub-tile, so a one-course perimeter can
  be watertight tile-by-tile and still have a 10px slot at a corner where two pieces block
  different strips. Interactable colliders are included — the connection doors are
  interactables, and without them the fill walks straight out through every doorway.
