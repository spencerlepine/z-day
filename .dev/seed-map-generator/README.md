# Map Generation

Offline tools that generate the game's maps and world minimap. Nothing here runs at
runtime — the game only ever reads the committed JSON these scripts produce.

## Commands

```bash
# Install dependencies (pngjs, for the minimap)
npm install

# Generate the 17 overworld maps and their rooms (deletes the old generated map files first)
node generate-maps.mjs

# Check the ground invariants, reachability, and that the player can't leave the map
node verify-maps.mjs

# Rebuild the minimap manifest + debug PNG from the generated maps
node gen-minimap.mjs

# Optional: draw whole maps to PNG from their layers (default every chunk, to /tmp/z-day-renders)
node render-chunk.mjs [001_overworld ...] [--shrink 2] [--out DIR]
```

Run them in that order: the minimap is derived from the map JSON, so regenerating
maps without regenerating the minimap leaves the in-game map screen stale.

Output is **deterministic** — `CONFIG.seed` in `lib/config.mjs` is a fixed number,
and re-running produces byte-identical JSON. Every `rng()` call feeds one stream, so
adding, removing or reordering calls changes all downstream output; a diff touching
maps you didn't mean to change usually means an rng call moved.

## Caching

`npm run release` (and so `npm run build:maps`) goes through `cache/run-cached.mjs`, which skips the whole
generate + minimap step when nothing it depends on has changed.

- **Inputs are discovered, not listed.** Both scripts run under `cache/track.mjs` (`node --import`), which records
  every file read (`readFileSync`, `existsSync`, `statSync`, `fs.promises.readFile`), every directory listed (the sorted
  listing, so an added or removed sheet counts), every module loaded (so new `lib/` files and their `package.json`s
  count) and every file written (the outputs). A new `readFileSync` from a new folder, or a new `.mjs` import, is
  picked up with no edits here.
- **Manifest:** `.cache/manifest.json` (gitignored) holds sha256 hashes of every input file, directory listing and
  output, plus the Node version and the commands run. It is written only after both scripts succeed.
- **Skip** only if every input hash, listing and output hash matches, every output exists, and the Node version and
  commands match. Otherwise it regenerates and logs the first thing that changed.
- **Force a regen:** `MAPGEN_NO_CACHE=1 npm run release`, `MAPGEN_NO_CACHE=1`, or delete `.cache/`.
  `npm run release:uncached` runs the scripts with no tracking.
- **Never needs updating** when generator code, config or assets are added. Per-chunk caching is deliberately not done:
  every chunk draws from one shared `rng()` stream.

## Where the code lives

`generate-maps.mjs` is the entry point (design docblock, `main()`, re-exports for the other two
scripts); everything else is in `lib/`, one module per phase, imported in a one-way ladder:

| File | Holds |
|---|---|
| `lib/tiles.mjs` | layer names, sheet schema, `Material`/`Tile`, GID allocation, nine-slice wall/building/indoor gids |
| `lib/vocabulary.mjs` | map ids, regions, `AreaType`, `InteriorFloor`, `Footing`, `ObjectRole`, `Flora`, `BorderKind`, `Side`/`Facing`, `ContainerType`, `ContainerSite`, `PropAnchor` |
| `lib/config.mjs` | `CONFIG` — every tuning knob, the area-type profiles (`areaTypes`) and the man-made `props` included; assembled from the section modules under `lib/config/` |
| `lib/area-profile.mjs` | `areaProfile(room)` and `borderRegionOf(room)` — the one lookup of a room's area-type profile |
| `lib/rng.mjs` | the single seeded `rng()` stream and `randInt`/`randFloat`/`pick`/`weightedPick` |
| `lib/noise.mjs` | value noise and `groundNoise` |
| `lib/world-layout.mjs` | chunk sizes and shapes, scatter/compaction, barriers, `findConnections` |
| `lib/biome-objects.mjs` | object catalogue, colliders, per-role grids, border lattice |
| `lib/biome.mjs` | object candidates, lakes/rivers/forests/deserts/sand, `biomeTerrain`, `planWorld` |
| `lib/grid.mjs` | `createLayer`, `idx`, `inBounds`, neighbour offsets |
| `lib/perimeter.mjs` | layer 1: ground base, ring, wall autotile, `computeInterior` |
| `lib/forest-border.mjs` | forest border placement and `borderLeakTest` |
| `lib/openings.mjs` | forest openings, exits and trails |
| `lib/ground-plan.mjs` | structure ground plans |
| `lib/ground-overlay.mjs` | layer 2: overlay materials, blob shaping, tile resolve, fords |
| `lib/ground-underlay.mjs` | sand/forest-floor underlay, water occupancy |
| `lib/structures.mjs` | decor, mounted weapons, compounds, buildings, fences, doors — each leaving a structure record |
| `lib/districts.mjs` | districts (`CONFIG.districts`): a planned block inside a chunk — walled or open, rows of buildings on lanes or a cluster round an anchor — laid before the chunk's own structures |
| `lib/props.mjs` | man-made tile props (`CONFIG.props`: shipping containers, …) against those structures and by paths |
| `lib/containers.mjs` | crates and barrels against the walls of those structures, and in indoor rooms |
| `lib/world-effects.mjs` | ambient effects (`CONFIG.worldEffects`: smoulders, steam over grate), the sparse `effects` array; own seeded stream, occupies nothing |
| `lib/collision.mjs` | real collider boxes per gid and a player-box flood that returns its route (`createPixelWorld`) |
| `lib/river.mjs` | a RIVER chunk's own river: `riverCourse`, `layRiver`, `sealRiver` |
| `lib/area-content.mjs` | a FOREST_PATH's trail (`planAreaTrail`) and a forest's groves (`planGroves`, `placeGroves`) |
| `lib/interiors.mjs` | indoor `*_room` generation |
| `lib/floors.mjs` | indoor floor sets (`CONFIG.floorSets`, `paintZoneFloors`): a floor material per named zone (`skinZones` per skin), an entry doormat by the front door, a `thresholds` strip across each partition doorway, rugs, painted stall lines (or one center line, either axis; a list of passes — a trench drain, then stall lines), an aisle carpet runner down the door's column and stamps on `ground-overlay`, stain/debris decals on `ground-decor`, per skin; `paintFrontingMats` lays `fronting` mats in front of named furniture after the furniture pass |
| `lib/infection.mjs` | the tentacle-infection reskin (`CONFIG.infection`, lib/config/infection.mjs): `rollInfection` rolls a map's level 0-3 from a network's / interior kind's `infection` knob; `paintInfectionFloor` lays `CONFIG.infection.floor[level]` over the finished floor set — the walkable `biomass-flesh` grown in ragged-edged blobs on `ground-overlay` (level 2 patches, level 3 ~85% full flesh; reusable by name, e.g. the boss lair at 3), and on `ground-decor` the `infection-floor-decals` 2x2 `pustule_mound` stamps, straight vein runs (`vein_ns` / `_ew`, `_tip_<n|s|w|e>` ends) across bare floor, and decal passes (spores / tendrils / flecks / slime at 1; creep patches, pustules, ooze at 2; digested remains, pores on the flesh at 3; a `lab-floor-decals` biomass pass), off liquid and level links. Called after a network room's floor links (lib/networks.mjs) and a house kind's floor / furniture / link-decal passes (lib/interiors.mjs, `house.infection`). `placeInfectionObjects` lays `CONFIG.infection.objects[level]` on `objects` right after the furniture, before containers: `swallowFurniture` swaps `swallow` of the placed lab / bunker pieces for their half-swallowed `infection-props` twin (`swallowed`, same cells), then `placeInfectionGrowths` scatters tentacle growths / pustule sacs / flesh mounds (one per `per` open cells, `max`, `wall` share against a wall) off passages, links and the start, each taken back up if it would cut the floor in two. `CONFIG.furnitureSets.infected` (lib/config/furniture/infection.mjs) is the full-flesh set by name for the boss lair. Walls (`CONFIG.infection.walls[level]`): `infectDecor` merges the level's `decor` ({ chance, kinds }: `biomass_creep`, `tentacle_burst_small` / `_medium` / `_large`, `ooze_drip`, `pustule_wall`, `vein_spread`, `biomass_corner`) into a network's face START decor (lib/networks.mjs) and a house kind's run decor (`skinInteriorWalls`), the room's own decor keeping its rate; `infectCorners` pins `biomass_corner` on face START ends (networks) / `biomass_corner_west` / `_east` on the north-run ends (`rollHouse`) with `corners`; `infectedMaterial` swaps the network's / each house zone's walls to `material.to` (`bunker-infested`, the boss lair's cavern wall) at level 3. All own-stream; level 0 changes nothing |
| `lib/furniture.mjs` | indoor furniture sets (`CONFIG.furnitureSets`, `placeZoneFurniture`): `house-furniture` / `trailer-furniture` / `cabin-furniture` / `motel-furniture` / `station-furniture` / `garage-props` / `retail-props` / `diner-props` / `dock-props` / `church-props` / `police-props` / `comms-props` / `utility-props` / `factory-props` pieces per named zone on `objects` (a piece's `sheet` overrides the set's) — against the back, a side or the south wall, beside, in front of or at the foot of another piece, or free-standing, optionally kept off or centred on the front door's column (`doorColumn`) — the skin swapping in ransacked variants; never strands floor or a doorway |
| `lib/plateaus.mjs` | raised ground and holes: level maps (1–3 levels per area type, holes with dirt floors), vertical cliffs (`growCliff`: 2–3 rows with the rock bump at the foot, on the ground, on a slope hill or with a terrace on top), ledge pieces by key from `.claude/tools/art/world/terrain/ledges/outdoor/ledges.keys.json` (cliff keys near a cliff), and a stair per step — a south stair takes a whole cliff face; stone, dirt or log, or a weighted roll of them per plateau (`CONFIG.plateaus`, `cliffs` and `stairStyle` per area type); each plateau's ground (`ground`: grass, or a patch of rock, gravel, dirt, dead grass, bog, snow or ash planned under it, drawn in that ledge material; `overgrownChance`; `rooms[].plateaus` per chunk), and `skinPlateaus` redraws pieces on forest floor or desert sand in their material |
| `lib/indoor-ledges.mjs` | half-height indoor ledges (.claude/tools/art/world/terrain/ledges/indoor): raised platforms, indents, liquid pools, void pits, cliff bays and raised cliff blocks in interior rooms, raised `step`s across network tunnels, pieces by key from `indoor-ledges.keys.json`, a south / east / west stair per level change, tall drops maybe railed (the pieces' railed twins); one or two per eligible room (`CONFIG.interiorLedges`: house kinds, network levels by name, else large industrial / bunker / mine / sewer rooms), placed in `generateInteriorRoom` before a house's furniture and in `generateNetworkRoom` once its walls are skinned, only where the floor stays connected |
| `lib/sunken-water.mjs` | sunken water: a chunk's ponds of `minCells`+ drawn below the ground behind a half-height bank or a 2-3 row cliff (`CONFIG.sunkenWater`, `kinds` per area type), every cell the full water tile and the bank pieces by key from `.claude/tools/art/world/terrain/ledges/outdoor/water-ledges.keys.json`; a pond that can't be drawn (shape, mixed shore, crowded, a key the sheet lacks) stays flat, as do the world's lakes and rivers and swamp water |
| `lib/runway.mjs` | an airfield's runway, taxiway and apron (`rooms[].runway`, `CONFIG.runway`): planned like the rail bed, fronted by street-lot buildings, its airliner wreck and `airfield-decals` paint (thresholds, 09 / 27, centreline, stands) laid before the props |
| `lib/streets.mjs` | a city's street grid (`rooms[].streets`, `CONFIG.streets`): straight paved roads through its districts' lanes and its trails, then every `spacing` tiles, cut short of structures, blocks, water and other floors; laid after the districts, a street for the street lots, open ground for the props once the buildings are down. With `access: true` no grid: one road from each opening's trail round to a district gate's lane (the cheapest straight-legged route of a `width`-square brush; WKZD's hill road) |
| `lib/room.mjs` | `generateRoom`, center variants, biome object placement, boss |

## The layered ground system (V2)

Every overworld map has exactly six tile layers, in bottom-to-top draw order. The names are
the contract between the generator, `MapLayerName` in `src/systems/world/MapSystem.ts`, and
the container routing in `src/systems/world/TileCullingSystem.ts`.

| # | Layer | Contents | Container | Collision |
|---|---|---|---|---|
| 1 | `ground-base` | Grass center tile, the ring + a noisy margin outside it | ground | none |
| 1b | `ground-underlay` | Sand (patches, beaches, a desert's floor) and a forest's floor (a forest border's too) | ground | none |
| 2 | `ground-overlay` | Dirt / gravel / water blobs and paths | ground | water only |
| 3 | `ground-decor` | Cosmetics: rocks (pebbles, flowers), ground cover, a plateau's stairs | decorations | none |
| 4 | `objects` | Non-destructible tile colliders | wall | blocks |
| 5 | `structures` | A wall chunk's ring, buildings, wall compounds; `overhead` tiles walk-behind | wall / overhead | blocks |

Layers 1–2 are what replaced V1's single `ground` layer. In V1 every material
boundary needed a hand-painted **opaque** sheet per material *pair* (`grass-with-dirt`,
`dirt-with-gravel`, …) — O(n²) art, with a blocky fallback for any pair nobody had
painted. In V2 each material is one self-contained 80×48 sheet with transparent,
deliberately ragged edges, so stacking layer 2 over layer 1 blends any material over
any other with O(n) art.

Layer 1 is a **shell**, not a full rectangle: grass is filled everywhere inside the
ring plus a noisy band `CONFIG.groundBase.outerMargin` tiles wide outside it, and
cells past that are left empty. That makes a transparent gap impossible anywhere the
player can stand — which is why V1's grass fringe/skirt passes are gone — while keeping
the map corners empty, so a room draws on the world minimap as its own silhouette
instead of as a solid green square overlapping its neighbours' bounding boxes.

The margin has to stay wider than half the largest view, or the edge of the fill becomes visible
from inside the room. The camera centres on the player and does not clamp to the map, and
`ViewportSystem` caps the view at 32×18 tiles, so every reachable cell needs `border.forest.view`
(17×10) tiles of ground round it. A chunk's map is therefore sized FROM its ring (`chunkMapSize`:
the ring is `perimeter.radiusShrink` of the rolled `chunkSize`, the map that plus `view` plus noise
and `pocketSlack` on each axis), and the shell grown to the view's diagonal (`chunkShellMargin`);
only the map's corners stay empty. `verify-maps.mjs` asserts it from every reachable cell.

| Knob | Default | Effect |
|---|---|---|
| `outerMargin` | `10` | Tiles of grass kept outside the ring, at least (`chunkShellMargin` usually wins) |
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
| Deserts | A noisy blob, anchored on every chunk whose area type says `ground.desert`, whose floor is sand outright. Inside one, the chunk's patches are `deserts.patches` (gravel only), dirt paths stop at its edge, there are no ponds, and every structure floor is gravel. Nothing grows on sand, so a desert has no trees |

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
drawn by `.claude/tools/art/world/terrain/ground`. `applyCenterVariants` swaps every plain CENTER
cell for plain-or-a-variant by `CONFIG.groundVariants.weights`, hashed from the world
tile, so it is fixed at build time and never rolled at runtime. It runs LAST in
`generateRoom`, so every earlier pass — footing, underlay, reachability — still reads a
full tile as the one plain CENTER gid. Edge pieces are never varied, and the world-map
gaps stay plain. Water's variants #3 and #4 animate at runtime (`tilesets.json`
`animations`, played by `TileCullingSystem`); the map stores only their frame-0 gid, and
every water variant gid carries a `true` collider like the plain centre. Dirt-road's sheet comes from
`.claude/tools/art/world/terrain/paths`, and its #1/#2 are ruts running N/S and E/W: by
`CONFIG.groundVariants.headings`, a roll for either lays the one along the road's heading
(`roadHeading` — the longer same-material run through the cell, by 2×), or plain at a junction.

### Path sheets

`dirt-path`, `gravel-path`, `paved-road` and `rail-road` are path sheets (`PATH_SHEETS` in
lib/tiles.mjs, 100-gid blocks from 2001): the ground sheets' 19 tiles slot for slot, then more
pieces, named by their tilesets.json `pieces`. `dressPathSheets` (lib/path-dressing.mjs) redraws
them just before the centre variants: 45° chamfers on diagonal staircases, alternate edges, a
paved road's edge lines and centre dash, and a rail bed's track (straights, sharp and wide turns,
switches, crossing, 45°). A railway is `rooms[].rail` (lib/rail.mjs): a 3-wide L-shaped bed planned
like a trail, placed by `cellHash`, each arm stopping square at the first ground it can't cross.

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

All 15 water gids (1061–1075) have a `colliders` entry in `tilesets.json`, so the
player, enemies and dogs cannot enter water — collision is per-*tile*, not per-layer,
which is what lets a "ground" layer block.

The 8 group-1 edge tiles are part grass, so each narrows its box to the half the water
actually covers — 8px wide for the E/W edges, 8px tall for N/S, an 8×8 quadrant for the
four corners. The center tile and the group 2/3 tiles are (nearly) all water, so they
declare `true` and block their whole footprint:

```json
"colliders": {
  "1061": { "x": 8, "y": 8, "width": 8, "height": 8 },
  "1062": { "x": 0, "y": 8, "width": 16, "height": 8 },
  "1067": true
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

**World water never crosses a border.** A river is a shortest path (`routeRiver`, A* over world
tiles) with every chunk's border (`borderReach`: its ring, and a forest's band) plus `rivers.ringClearance` tiles of bank walled off, so it winds between
the towns and never enters one — which also means no ford is ever cut through it, and at 5-6 tiles
wide it can't be crossed. A grid path is long straight and 45° runs, so it is only the backbone:
`snakeRiver` pushes it sideways by a sine whose wavelength and height drift with noise
(`rivers.snake`), eased out at both ends and shrunk wherever a town is near, so the bends never
cost the clearance. The router also keeps off the world's own border except at the river's mouth. A lake's widest possible shore keeps `lakes.ringClearance` off every
border. The margin's dirt and gravel keep one tile off world water (`gapGroundAt`), or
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
| 1 | `generateBaseAndPerimeter`, `computeInterior`, `doorwayRingCells` | — | Layer 1, the ring (cleared again for a forest) |
| 2 | the biome's ground for this footprint | the world biome | `biomeGround` |
| 2a | RIVER: `riverCourse`, `layRiver` | the links' bearings | `biomeGround` (the river), `plan.keepDry` (its ford) |
| 2b | FOREST: `placeForestOpenings` (`planOpenings`, `placeForestBorder`, `borderLeakTest`), `planBorderGround`, `planTrail` | the ring, `biomeGround` | Layer 4, `area_exit` interactables, occupancy, `plan.blocked` / `plan.borderFloor` / `plan.floor` (trails) |
| 2c | `planAreaTrail`, `planGroves` (area types with a `trail` / `groves`) | the openings | `plan.floor` / `plan.blocked` / `plan.borderFloor`, occupancy |
| 3 | `markPlannedWaterOccupied` | `biomeGround`, `patchMaterialAt` | occupancy |
| 4 | WALL: connection doors | the ring | Layer 5, `plan.keepDry` |
| 4b | `placePlateaus` (`lib/plateaus.mjs`; own seeded stream) | occupancy, `plan` | Layer 4 (ledges and cliffs), Layer 3 (stairs), `plan.blocked`, the hole floors' dirt, occupancy |
| 5 | `placeWallCompounds` | occupancy | Layer 5, `plan.floor` |
| 6 | `placeBuildings` + `attachBuildingInteriors` | occupancy | Layer 5, `plan.blocked`, the door aprons |
| 7 | `placeFenceEnclosure` × N | occupancy | interactables, `plan.floor` |
| 8 | **`generateGroundOverlay`** | `plan` | **Layer 2** |
| 8a | `finishHoleFloors` (`lib/plateaus.mjs`) | the placed holes | Layer 2: every hole floor cell the full dirt tile |
| 8c | `placeSunkenWater` (`lib/sunken-water.mjs`; own seeded stream), after the underlay | Layers 1b and 2 | Layer 2: a sunken pond's cells the full water tile; Layer 4 (its bank), occupancy, `waterReserve` |
| 9 | `markWaterOccupied`, RIVER: `sealRiver`, `markUnreachableOccupied` | Layer 2 | occupancy, Layer 4 (the river's plugs) |
| 9b | `placeChunkProps` (`CONFIG.props`, from the compound, building and path records; own seeded stream per family) | everything above, `plan.path` | Layer 4, occupancy, the prop sheets in `tilesets` |
| 10 | `placeChunkContainers` (from the compound, building, pen and trail records), signs, WALL: wall art, spawn, boss, `placeMountedWeapons` (in compound courtyards, own seeded stream), `placeGroves`, biome objects, `placeWorldEffects` (own seeded stream, walk-through) | everything | the rest, `mountedWeapons`, `effects` |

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

## Structures: the wall perimeter, buildings and wall compounds

All three are drawn from **nine-slice object sheets** in
`src/assets/sprites/tiles/objects/` (`outdoor-walls.json`, `building-and-door.json`; walls are then
redrawn in a material, see "Wall materials" below). Those are
self-describing — they carry their own per-tile collider boxes and walk-behind flags — so
they need no `tilesets.json` entry, only a name in the map's `tilesets` array.

**Buildings** (`placeBuildings`) are squares, minimum 3×3, because that is what a
nine-slice can draw: every cell of a 3×3 is a corner or an edge, and a bigger building
repeats the middle row and column. The roof fill is solid — there are no interiors yet —
and a door tile swapped into the bottom run marks where an entrance will go. A building of
N **storeys** (weights per count in its chunk's area type, `structures.storeys`) has N - 1 extra
rows of plain roof fill (`CENTER`) under the roof's south edge, which continue the facade with no
seam. The door goes in the lowest row and is drawn with the `-lower-storey` door frames (a per-instance `sprites`
override), because the standard door art carries the roof-edge strip in its top 4px.

**Sheet buildings** (`placeSheetBuilding`) are whole building sprites from
`.claude/tools/art/world/structures/buildings` (`CONFIG.buildings.sheets`, e.g. `buildings-cabins`), used where an
area type's `structures.art` rolls the sheet instead of the template (FOREST: log cabins only). A variant
is rolled by model, facing, height and condition and stamped cell by cell from the sheet: footprint cells
solid, the roof rows above them walk-behind. A south facing's door cell is left empty for the door
interactable, which draws that variant's frames from the `<sheet>-doors` atlas (`sprites`); a sealed door
gets the sheet's own door tile back. Turned facings are facades. The building record is the footprint's
bounds, so containers and props line its walls. A sheet's `interiorKind` (or per model, `interiorKinds`)
names the house kind behind its door — the detached garage, the two-box cabin's `cabin-shed` (the cabin
plus its side `shed` zone, `CONFIG.cabinInteriors.kindFloorplans`), the gas station's `kiosk`
(`CONFIG.kioskInteriors`; until that sheet ships, a Town Center interior rolls one `chance` of the time),
the `buildings-ranger` sheet's `ranger-station` (`CONFIG.rangerInteriors`: office, bunk room, lookout storage),
the `buildings-shanties` sheet's `shanty` (`CONFIG.shantyInteriors`: one cramped dirt-floor room).
A chunk's `rooms[].interiorKinds` (sheet -> kind) overrides it there: Southern Fields' homes lead into a
`farmhouse` (`CONFIG.farmhouseInteriors` — the house floorplans with farm floor / wall / furniture sets).
A sheet's `interiorNames` (model -> name) names that model's interior (`Hollis Conservatory Gardens — Palm House`)
instead of `Interior N`. A sheet's `facades` (model names) keep those models' doors as art: no door cell, no interior
(the city bank, whose portico steps under the door are solid in every variant).
Each building door gets its own interior (`NNN-001_room`, `NNN-002_room`, …) up to `CONFIG.interiors.maxPerMap`
(5; a chunk's `rooms[].maxInteriors` overrides it) and the world-wide `maxTotal`; the rest are sealed. Every
door without an explicit kind rolls its own (`rollHouseKind`), never a second of a `CONFIG.interiors.uniquePerMap`
kind already in the chunk (motel office, kiosk, diner, gun shop), so Town Center's shops differ.
A sheet with `anchor: 'water-north'` (`buildings-boathouses`) is stood on a shore instead of a random spot:
planned water (`plannedWaterMask`) right across the row north of its footprint, under the roof, the back of
the footprint allowed out over it, inside a full `waterMinCore`² square of planned water, the door row and its
approach dry, off fords (`plan.keepDry`); the water under the sprite and that core are laid as plan floor, and
`eraseWaterWithoutCore` keeps any pond holding plan-floor water, so the clean-up keeps the shore. No shore in
the chunk: nothing is placed.
A sheet with `anchor: 'opening'` (`buildings-guardshacks`, a checkpoint booth) stands beside a way in
(`openingSpots`): its sprite and `spacing` ring free, the ring clear of every road cell (each opening's trail
inside the playable edge and its arrival, the two cells below a wall door) and the sprite at most two cells past
it. No such spot: a random spot, as any sheet's.
**Street lots.** A chunk's `rooms[].lots` (or its area type's `structures.lots`) — `'street'` for every sheet its
`art` rolls, or a list of sheets — stands those sheets on a street lot (`streetSpots`): the footprint's south edge,
where the door is, faces a road cell `spacing` + 1 to `spacing` + `buildings.streetReach` rows off (under the door, or
anywhere along a doorless front), the sprite's `spacing` ring free and off every road cell. Roads are the chunk's
painted paths — drawn before the buildings rather than with Layer 2 (`planPaths`, `plan.pathSpecs`), every brushed
cell nothing has claimed — plus the openings' trails and the cells below a wall door. One draw picks among the lots;
none fits: the random spot, as before. Every other building of the chunk keeps its ring off the roads too. A
street-lot door that opens gets a 3-wide walk down to the road in the road's material (`planDoorWalk`) instead of
the door apron, whose grass band would cut the road. Opted in: Town Center (`'street'`), Residential South (homes,
garages, trailers, churches), Industrial Zone and Warehouse District (auto shops).
Opting in re-rolls that chunk alone: `generateRoom` builds a street-lot chunk once without its lots, silently, to
learn where that leaves the shared `rng()` stream (`rng.state()`) and the interior budget, then for real from the same
start, and puts both back where the plain chunk left them — so the chunks after it are byte-identical. (Its
interiors can run `interiors.maxTotal` over by the few more doors it opened; should the street pass throw, the
plain chunk is kept.)
A sheet's `companions` (sheet -> chance) stand a small building beside or behind it (an outhouse by a cabin, a
mausoleum by a church); an enterable companion's door joins the door cells after its anchor's own.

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
- **The courtyard is left as open floor** and is not marked occupied, so the later building and
  sign passes fill it exactly as they fill open ground, and the containers line its walls. It is, however,
  *surfaced*: a compound records a gravel or dirt floor over its whole footprint on the ground
  plan, which Layer 2 is then built from — see "Structure floors and the apron band" above.

They are placed **before** buildings — a compound is several times a building's footprint
and finds a spot last if it goes second — and both before Layer 2, which is built from what
they recorded.

The art comes from the same `autotileWallCells` that draws the perimeter, but with the
**courtyard** as the interior mask rather than the room. That matters: a compound's south
run has open floor on both sides, and only the courtyard says which side is inside, hence
which of the two 3/4-view faces the run should show.

**The perimeter** (a `BorderKind.WALL` chunk's — see "Forest borders" for the default) is the
disc's boundary, one tile thick, with its piece chosen per cell by `resolveWallGids`. Three things had to be true at once, and each was a bug first:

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

### Wall materials

The `walls` sheet stays grayscale: it is the autotile's vocabulary, not art a map shows. Once every
pass that reads the structure layer is done, `skinWalls` redraws each piece in a material — the
`walls-<material>` sheets from `.claude/tools/art/world/structures/outdoor-walls/` (brick, concrete, stone, sandstone,
hedge; 1000 gids each from 50001). Every block of a material sheet is the template's 4×4 layout again,
so the remap is arithmetic, `firstgid + 16 × block + (gid − 4181)`, and the autotiler's choice and the
colliders are untouched.

- **One material per wall.** Each compound rolls its own; every wall cell left over is the perimeter
  ring and rolls one for all of it. A wall that changed material mid-run would read as two walls.
- **Damage per cell**, as a block of the same piece: weathered, partly or heavily damaged, overgrown
  (`CONFIG.wallMaterials.levels`). A damaged piece keeps its connecting edges, so it joins any neighbour.
- **Paired with the building inside.** A compound whose courtyard holds a sheet building whose sheet has a
  `CONFIG.buildings.yardWalls` entry (cabins stone/hedge, homes hedge/brick, shops brick/concrete, police and clinics
  concrete/brick, war-torn concrete and industrial concrete/brick heavy, military concrete only, churches and
  mausoleums stone, farm stone/hedge, trailers hedge/concrete — the Walls table in
  .dev/features/FEATURE-OUTDOOR-BUILDINGS.md) rolls its wall from it (`pairCompoundWalls`; absent `damage` /
  `overgrown` are the chunk's), the first such building placed winning. `rooms[].yardWalls` is one entry for every
  sheet building in that chunk (Town Center: sandstone 3, concrete 1, heavy). Same stream, same one roll per wall,
  so a chunk with no paired compound is unchanged. A lone building's own yard wall is not generated yet.
- **Data, not code.** An area type's `structures.walls` gives the material weights, the damage level
  and the overgrowth chance; `rooms[].walls` overrides it (the industrial chunks are concrete).
- Its own seeded stream (`createRng` off the map id), so adding it moved no other roll.

Each sheet used is added to the map's `tilesets`; `verify-maps.mjs` counts every `outdoor-walls*`
sheet's gids as wall.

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

Still commented out in `lib/structures.mjs`, not deleted:

- **Vehicles / military props** — `placeVehicles`, retained and uncalled, because no V2 art
  exists for them yet. There is a note at the definition explaining what to restore.

## Districts

A district (`CONFIG.districts`, `lib/districts.mjs`) is a planned block INSIDE an existing chunk — the plot areas
with no chunk of their own — rather than a chunk or an area type. `generateRoom` lays a room's districts (those
whose `rooms` name it) at step 4b, after the openings, trails, connection doors and the planned-water reservation
and before the plateaus, compounds and buildings, which then fill in round it; its records merge into the chunk's
(compounds, building rects and doors, pens), so containers, props, interiors, wall skins and mounted guns treat
them like the chunk's own.

| District | Host | Block | Layout |
|---|---|---|---|
| `farmstead` | Southern Fields | 18-24 x 16-20, stone / hedge wall, gates S + E, grass yard | barn across the back (silo / shed / outhouse companions), greenhouse, farmhouse (`interiorKinds`), silo, shed, 1-2 pens; dirt-road track in from the S gate |
| `trailer-park` | Residential South (edge) | 24-30 x 13-21, hedge / cinder wall, grass yard | 1-2 rows of trailers (sheds, a shanty) facing a gravel lane each, the lanes out through W + E gates |
| `cemetery` | Residential South (edge) | 16-20 x 18-20, fieldstone / brick wall, gate S, grass yard | the church across the back, a gravel path up to its door, mausoleums round it |
| `military-base` | Outskirts East, The Dead Zone | 22-30 x 16-26, concrete wall (heavy damage), gate S, the compound's floored yard | guard shack inside the gate, then yard rows of motor pool, barracks, Quonsets, radio shack, bunkers |
| `army-post` | Fort Ridgeway | 26-36 x 18-28, concrete wall (heavy damage), gates W + E + S | the military base: guard shack inside the S gate, 2 rows facing a paved parade road out the W + E gates — HQ and mess hall (barracks with an entry `interiorKind`: `command` / `mess-hall`), barracks, motor pool, Quonsets, radio shack, blast bunker (armory), pillbox |
| `downtown` | Warehouse District | 38-46 x 17, open | a 3-wide paved main street: police, fire station, clinic, gun shop, diner and storefronts facing it from the north, storefront facades (N facing) across it |
| `botanical-garden` | Hollis Conservatory Gardens | 34-40 x 24-28, wrought-iron fence (`fence.style`), gates S (under the entrance arch, `fence.gate`) + E, grass yard, a gravel walk round the railings (`fence.walk`) | the palm house across the back, the gravel walk up to its door from the S gate, the curvilinear range, the bandstand and maybe the potting shed (per-entry `models`); `district: 'botanical-garden'` prop families fill the lawn (fountain court, beds, hedges, topiary, arbors) |
| `junkyard` | Industrial Zone | 20-26 x 14-18, chain-link fence (`fence`), gate S, gravel yard | the scrap shanty office across the back, a gravel drive up from the gate, a shed; `district: 'junkyard'` prop families fill the yard (aisles of crushed car stacks, scrap, tires, burnt wrecks, drums, a burn barrel, oil stains) and its crates run to toolboxes / metal boxes (`containerTypes`) |
| `city-avenue` | Hollis Old City | 50-58 x 27, open | a 3-wide paved avenue: two walk-ups, the corner shop, the bank (facade), the office stub and a shelled or standing walk-up facing it from the north (per-entry `models`), 3-4 N-facing facades (walk-ups, the office) across it; the city's street grid carries the avenue on across the chunk |
| `broadcast-station` | WKZD Radio Hill | 36-40 x 26-30, chain-link fence, gate S, gravel yard, `place: 'far'` (farthest from the ways in, 5+ tiles off the playable edge) | the transmitter hall across the back (its 9x13 sprite's crown rows against the north fence, where no prop could stand anyway), the studio wing, the generator shed and the helix house (a facade) round the yard (per-entry `models`); `district: 'broadcast-station'` prop families fill it (guyed mast, giant tower, uplink dish, antennas, cabinets, ice bridge, transformers, drums, small masts) |
| `city-market` | Hollis Old City | 26-32 x 22-26, chain-link fence, gates S + W, paved (asphalt) lot | Hollis Food King across the back, the paved drive up to its doors from the S gate; `district: 'city-market'` prop families fill the lot (cart corrals, cart trains, loose carts, the fallen sign letters, the Guard's barricades) |

- **The rectangle** is rolled from `size` and shrunk 2 at a time (height first) to its minimum until one fits:
  it and a 1-tile ring round it all free interior (unoccupied, no structure) in the region the chunk's ways in
  reach. That ring is a walkway round the block, so laying it can never cut off anything outside; `place: 'edge'`
  takes one of those nearest the playable edge, `place: 'far'` one farthest from the chunk's ways in (openings' arrivals, wall
  doors) and at least 5 tiles off the playable edge. None fitting skips the district with a log line (The Dead Zone's
  river usually leaves no room for the base).
- **Walls**: a district with `walls` is a wall compound on the rectangle (`stampWallCompound` with fixed `gates`
  instead of rolled ones and no corner cut), skinned in its own material (`compound.walls`, which
  `pairCompoundWalls` leaves alone). `yard: 'grass'` clears the courtyard floor the compound plans.
- **Fence**: a district with `fence` (`{ floor }`) is ringed in chain-link instead (`placeFenceRing`: the pens'
  `metal_fence_*` interactables round the rectangle, open at its `gates`, the footprint floored in `floor`), recorded
  as a compound whose `wall` is the fence cells — so the props' `COMPOUND` anchor and the compound crates line it.
  Its free yard is handed back after the pens (`openYards`), for the props (`district` families keep to it) and crates.
  `fence.style` (a `fences` sheet style, `iron-fence`) draws the ring in that style's 1x1 `FencePiece`s on `objects` instead
  of the chain-link interactables; `fence.gate` (prop weights) stands an arch prop over each S gate (its posts on the fence row
  either side, `gateWidth` 2 + 2 posts wide); `fence.walk` (`{ material, width }`) floors a path (`plan.path`, occupied) round
  the outside of the ring; `fence.floor: null` leaves the footprint unfloored. Their sheets join the chunk's `tilesets`
  (`propSheets`). A tile-flood playable mask treats the arch's middle tiles as solid (each tile lists the posts' boxes), so a
  garden with an arch needs a second, plain gate (the botanical garden's E service gate).
- **Lanes** (`lane: { material, width }`) are reserved before any building and floored on the plan (`plan.path`
  too, so path props line them); a gate's approach, inside and out, is reserved likewise.
- **Buildings** are `CONFIG.buildings.sheets` sheets placed with `placeSheetBuilding` against a sub-interior (the
  courtyard, or the rectangle and its ring) that names a tighter `spacing` (1). `rows`: bottom-aligned on each
  lane, a spacing row between door and lane bridged by the street-lot `walk` once the door opens, S facings only
  (`back` entries: N facings across the lane); a yard with no lane opens its next row below the tallest building of
  the last. `cluster`: the `anchor` across the back of the yard (the lane is then laid up to its door), the rest
  anywhere in the yard. A `gate` entry (the guard shack) stands by the gate's approach first (`anchor: 'opening'`).
  An entry's `interiorKind` sends its door into that house kind instead of the sheet's (the base's HQ barracks); its
  `models` are its own model weights over the sheet's (the botanical garden's palm house, its bandstand).
  Sheets a district fills to `perChunk` are dropped from the room's `art` (`remainingArt`), so there is one church.
- **After**: the block is occupied (all but the strip inside its wall, which the containers line) and its unfloored
  ground blocked, so none of the chunk's structures, patches or painted paths (street lots' roads) run into it.
- **Interiors**: each district's `interiors` is added to the room's `maxInteriors` (`interiors.maxPerMap`, 5), and
  its doors queue after the chunk's own, so a landmark keeps first call.
- **The rng**: a district chunk is generated twice, like a street-lot chunk (`generateRoom`): once without its
  districts, silently, then for real from the same `rng()` state, the stream and the interior budget put back where
  the plain run left them. So adding or retuning a district re-rolls its own chunk only; a room with none draws
  nothing in `placeDistricts`. Like street lots, a district chunk's extra interiors run over `interiors.maxTotal`.
- **Limits.** The playable areas are 40-70 tiles across, so blocks are small and drop what does not fit: on seed
  1337 the farmstead loses its greenhouse and pens, the cemetery keeps only the church's own mausoleum, the trailer
  park gets one row, and The Dead Zone fits no base. TODO: grave props for the cemetery, a wrought-iron wall sheet.

## Containers

Crates, barrels and boxes (`ContainerType`, the loot defs in `InteractableRegistry.ts`) stand where
someone would have put them, never at random: `lib/containers.mjs` reads the **structure records** the
structural passes leave and offers, per `ContainerSite`, the cells against each structure's wall:

| Site | Where | Record |
|---|---|---|
| `PEN` | inside a fenced pen, against the fence, off its gap | `placeFenceEnclosure` → `{ x, y, w, h, gap }` |
| `COMPOUND` | inside a walled yard, against the wall, off its gates | `placeWallCompounds` → `{ yard, wall, gaps }` |
| `BUILDING_SIDE` | outside a building, against its east or west wall (from its second row down) | `placeBuildings` → `{ x, y, side, depth }` |
| `BUILDING_SOUTH` | outside a building, below its south wall, off the door's approach and apron | the same |
| `INTERIOR_WALL` | inside an indoor room, against the perimeter, a pier or a partition (not a column) | `generateInteriorRoom` |
| `TRAIL` | open ground within `trailReach` of a forest opening's trail | `planTrail` → `cells` |
| `OPEN` | open ground anywhere, with walkable ground all round — the small per-chunk allowance | — |

Never against a building's NORTH wall, which the camera can't see behind. `CONFIG.containers.sites`
gives each site a `chance` (times the chunk's area type's factor for it, `containers`), a number of `groups`
per structure (per chunk for `OPEN`), a `groupSize` (a run along the wall), a `lane` and the `types`
weights — so the count follows the structures, and a chunk with none gets only the `TRAIL` / `OPEN`
allowance. Two groups keep `groupSpacing` (2) free tiles between them, so they never read as one row. It runs after the unreachable sweep and before the
signs, spawn, boss and biome objects (which keep clear of it); a room's runs once its layout and spawn
are fixed.

A container is solid (its box leaves 1 px a side), so every one is held, on a tile walkability grid, to:
reachable from the map's middle (a room's spawn); a **simple point** (the walkable cells round it stay
one 4-connected piece within its 3x3, so no route through it is lost and nothing is stranded); `lane`
walkable tiles straight out from the wall past it; and off every approach (`doorApproach` below a door,
`clearance` round a trigger, arrival, gate, and a pen's gap or a room's pier gaps by 1). Each map rolls
its own stream (`seedSalt`), and ids are `<map>_container_NNN`, a namespace of their own — the save keys
chest contents and damage by id, so ids move only when containers do.

## Biome objects (trees, stumps, bushes, rocks, logs)

Everything on the `objects` layer comes from the generated object sheets in
`src/assets/sprites/tiles/objects/static/`, read at start-up into `OBJECT_CATALOGUE`
(`loadObjectCatalogue`) — gids are looked up from the sheet JSONs, never written down. All the
tuning is `CONFIG.biome.objects`:

| Key | What it is |
|---|---|
| `sheets` | the sheets the catalogue is read from (also the `tilesets` names a chunk lists when it places from one) |
| `kinds` | regex rules classifying each object name into an `ObjectRole`, a `Flora` family, a size and its allowed `Footing`s |
| `grids` | one placement grid per role: block width, repeating band heights, stagger, foot spot, gutter, `exactHeight`, `forestInset`, `clearance`, `interiorDensity` |
| `flora` | per `Region`, per role: chance per block in a forest blob / in the open, family (and size) weights |

An object is a w×h rectangle of cells; its **footprint** is the cells its collider covers, the
rest is crown the player walks under. Roles are placed in order — `CLUSTER` (the 2×2-footprint
forest walls, tiled band behind band: four-tree clusters and three-tree trios, `*-tree-trio-*`, whose
box is a cluster's), `TREE` (singles and two-tree pairs, `*-tree-pair-*`: forest edges, sparse in the open), `DEAD`
(dead trees and stumps, standalone), `SCATTER` (bushes, rocks, logs) — and each block's candidate
is a pure function of the world tile (`biomeObjectCandidates`), so the world-map gaps
(`gapObjects`) and the chunks (`placeBiomeObjects`) agree. Inside the ring the chance per block is the
chunk's area type's (`objects.inside`, the region's where a role is absent) — each tile is in at most
one ring, so that is still a function of the tile — and every footprint keeps a ring of walkable
floor, so clusters there come out as groves with alleys, never walls (a forest's walls are its
`groves`, see "Area types"). A tile's region is its nearest chunk's.

New art: add the sheet to `sheets` (and a `kinds` rule if its names follow a new pattern); make it
grow somewhere in `flora`. The sheets are append-only (reordering moves gids the maps store).

## Forest borders

What closes a chunk in is its **border**, a `BorderKind`: a room's own `border`, else its area type's
`border.kind`, else `CONFIG.border.default` (`FOREST`). Either way the noisy ring from `generateBaseAndPerimeter` is the playable
area's edge (`computeInterior` floods inside it), and only what is drawn along it differs. `WALL`
draws the ring with the `walls` autotile, as described above, with its connection doors on the north
arc (`doorwayRingCells`) — a DESERT chunk takes it (nothing grows on sand), so Town Center keeps that
pipeline run and verified. `FOREST` clears the ring and fills the band outside it with trees (`placeForestBorder`), so
the ground and the forest carry on past the playable edge. Walled compounds inside a town are
unaffected either way.

All the tuning is `CONFIG.border.forest`:

| Key | What it is |
|---|---|
| `depth` | band width in tiles a footprint may stand in (1 = the ring's own cells) |
| `view`, `pocketSlack` | ground every reachable cell must see round it (half the 32×18 max view, +1), and how far past the ring a reachable band pocket goes — they size every chunk's map (`chunkMapSize`) |
| `player` | the player's collider the seal is built and checked against — the game's `PLAYER_STATS` hitbox (14×10), read by `gamePlayerBox` |
| `columnWidth`, `regions[region]` | the sealing lattice: `bands` (cluster heights down a column), `shift` (odd columns' offset), `families` (cluster species), `edge` (single-tree / bush species for the dressing) |
| `edgeChance` | how much edge dressing |
| `cap` | the deadfall that closes what the lattice leaves open: piece `families`, `maxInset`, `from` depth, `groveReach`, `canopy` — see "Caps" |
| `sizeByDepth` | trees bigger the deeper in (`lib/forest-depth.mjs`): `near` / `far` size weights at depth 1 and at `full` tiles, interpolated; the lattice only within `seal` tiles (a grove's `groveSeal`), the deep fill past them, a cluster tried first at `clusterShare` of its feet — see "Size by depth" |
| `clearInside` | tiles of bare ground (no dirt, gravel, water) kept inside the ring along the trees |
| `opening` | the links: `type` (the trigger's `InteractableType`), corridor `width`, `spacing` between corridors, the bearing `sweep`, the `trigger` (`inset` past the mouth, `depth`, `flank` widths tried), `arrival` depth, the `path` (lanes, `inward` reach, material) and the flanks' `dressing.reach` — see "Openings" |

**Why a lattice of its own.** A cluster's collider is only its bottom 2×2 cells and its crown rows
are walkable, so the biome grid's bands of clusters leave a corridor under every band's
crowns that runs the band's whole length: dense to look at, open to walk along. The border's
lattice is that grid transposed — columns one cluster wide, each a stack of clusters crown over foot,
odd columns shifted down — so every crown gap in a column has a neighbour's box beside it and the
boxes chain shut both across the band and along it. Only 3- and 4-tall clusters work: a 5-tall one's
three crown rows leave a gap no neighbour reaches across.

**Why the columns alternate tight and wide.** A cluster's box is the bounding box of its four trunks,
5-6 px in from each side, so two side by side leave a 10-12 px slot. Even columns take clusters with both
side insets ≤ ⌈(player.w − 1) / 2⌉, odd ones ≤ ⌊(player.w − 1) / 2⌋ (`BORDER_LATTICE`, read from the
sheets' boxes), so every pair leaves less than the player is wide. Against the game's 14 px-wide box that
is 7 and 6, which every cluster meets; the split only bites for a narrower player.

**Why the clusters' boxes are padded.** The player is only 10 px tall, so the lattice is shut along a band
only if a crown gap in one column overlaps the neighbour's crown gap by less than that. A cluster's bare
trunk box covers rows 7-28 of its 32 px foot, which on the 16 px grid leaves 11 px with any `shift`; so the
forest families' clusters and trios pad it (`collider_pad: [3, 2]` in `.claude/tools/art/world/props`) to
rows 5-30, and the overlap is 7. The band was once checked against a 12×14 box while the game's was 14×10,
and every forest chunk leaked — hence `gamePlayerBox`, which reads the box from `PlayerConfig.ts`.

**Caps** (`capBorderLeaks`, `border.forest.cap`). Where the lattice still lets the box through — its
ragged inner edge, an opening's cut, the deep fill's and dressing's own gaps — the flood's route says
where, and the first tree it crosses `cap.from` or more tiles in is swapped for deadfall: a stack of
vertical logs and boulders down one of its columns (1-wide pieces whose boxes reach within `maxInset` of
their cells' edges, so stacked they leave ≤ 8 px), one more at the foot of the other column and a single
tree above that. The flood counts as out once it is `pocketSlack` into the band (the openings' corridors
aside) or stands `canopy` tiles deep under objects. A handful of caps a chunk is normal. `sealRiver` caps
the same way where no free cell of its route takes a plug, the groves are capped where the box gets
`groveReach` into one (`placeGroves`), and once every object stands `capCanopy` caps any pocket a later
pass closed over the player.

**The edge.** The lattice's phase is the world's, not the ring's, so where a band would put a
footprint on the playable side the cluster is dropped. An edge pass fills the band's leftover cells
with single trees, pairs and bushes, sized by depth — dressing only, not part of the seal.

**Size by depth** (`sizeByDepth`, `lib/forest-depth.mjs`). Trees near the edge the player walks along
are mostly small and medium (`near` keeps a little large, which the openings' flanks need for cover), and the further in they stand, the likelier they are large. A foot's depth
is `distOut` in the band, and in a grove its distance from the walkable ground round it. The lattice
can't grade itself (its sizes are its bands, and a large cluster never seals), so it fills only the
band's first `seal` tiles (5; about 5 seal alone, which `borderLeakTest` checks on every chunk), and
past them the DEEP FILL packs every free foot, bottom row first, with the first that fits of one family's
cluster/trio and pair/single of a size rolled from `near` → `far` (then each smaller size). The edge
and the openings' dressing roll their sizes from the same weights. On a north, east or west side the
deep fill's crowns grow away from the ring, so large trees fit; on a south side they grow back over the
lattice, so mostly smaller ones do.

**Ground.** `planBorderGround` floors the band, plus a tile all round, in forest floor
(`plan.borderFloor`, which wins over a desert's sand and keeps a tile of grass from it), so every
footprint is on a full tile; and blocks dirt, gravel and water over the band and `clearInside`
tiles into the playable area. World water keeps off the whole band (`borderReach`).

**Openings.** A forest chunk has no doors to the next chunk: each link is an opening
(`planOpenings`, `placeForestOpenings`). Its side is the nearest of the four to the neighbour's
bearing (`Side`; a bearing in `opening.sweep` off it when that one is wet, crowds another opening or
leaks). A corridor `width` lanes across (whole lattice columns on a north or south side) is kept out of
the band from the playable edge to the map's edge; a trail (`planTrail`, a structure floor of dirt, or
gravel in a desert) runs down its middle lanes from `path.inward` tiles inside; and an `area_exit`
interactable — invisible, `width`×`height` tiles — lies across it `trigger.inset` tiles past the mouth,
so the player walks a few tiles down the trail, sees it carry on between the trees, and is handed on.
Only the corridor's first `clear` lanes (3: the trail's two and a strip beside it) are kept clear;
trees may stand in the rest. East and west the trail runs along the north lanes, against the trees
above, and the strip lies under the crowns of the trees below. The cut still drops every lattice
cluster it touches, so `dressOpenings` then re-dresses every free cell within `dressing.reach` tiles of
a corridor, from the mouth out to the end of the ground, with clusters, large to small trees and bushes
of the region's families (footprints outside the playable area, the ground under them planned like
the band's). Both happen before the cut is checked shut, and dressing only adds colliders. Verify
measures the result: across the trail, from just inside the trigger to 4 tiles past it, the run of
cells with no object must be at most 5 (it is 3 on every opening today). Where the ring bulges out
beside the mouth, the playable area's own open ground still runs up alongside the trail.

The trigger's instance also carries `arrival`, the tile a player coming IN through it lands on (two
inside the edge, mid-corridor), and `arrivalFacing`, a `Direction` value facing into the map; the game
finds both on the destination's door back (`arrivalTile` in `src/entities/world/MapTransition.ts`).
Every door declares them: a wall door two tiles below it, a building door the tile below it (facing
south), a room's exit door the tile below it (facing into the room, south — the exit is in the north
wall), a room's threshold one tile in. No key on any link between chunks: a trail is not a door, and a
wall chunk's doors are `wooden_door`s (smashed open by hand, the same art) — nothing places a key.

**Link kinds.** `linkStyle` (lib/link-style.mjs) hashes each link's two chunk ids, so both ends agree, into
one of `opening.kinds`: a `trail` laid in one of `opening.styles` (dirt and gravel wander — `planLeadIn` carries
them on inside the ring, lib/trail-lead.mjs — paved road and rail run straight), a plain `gap` (the corridor and
its trigger on the band's own ground, no trail), or a `ledge` (lib/link-ledge.mjs): at one end, a plateau
(`opening.ledge.plateau`, `placePlateaus`'s `pin`) just inside the ring facing the neighbour, its stair climbing
away from the edge, the trigger a 2x2 across the top's outer end (tagged `link: 'ledge'`) and the arrival on the
top; no corridor is cut there. The other end is a gap — up there is already its level. A ledge that finds no
room, or falls in a forest path, is a gap. A chunk whose area type has its own `ground.trail` makes every link a
trail. Each trigger stands as far out down its corridor as `trigger.far`, the ground a view beyond it and the
seal allow; a player coming in lands `trigger.landing` tiles short of the neighbour's.

Two chunks' trails need not meet — the one out of A and the one into B face each other across the gap,
and the trip between them is imagined. On the world map `gen-minimap.mjs` draws each trail link's path across
the gap between the two trail ends (lib/world-links.mjs), so they read as one. `chunkShape`'s `doorCapacity` for a forest chunk counts
corridors per side.

**The seal is checked, not argued.** `borderLeakTest` floods the chunk from every interior cell with
a player-sized box over 2 px steps, against every `objects` and `structures` gid's real collider
boxes and world water; getting the box's centre past the band, off the ground fill or within 2 tiles
of the map edge is a leak. It runs with the triggers plugged as the only way out, trying each
`trigger.flank` (how far a trigger reaches into the trees either side — an east or west cut crosses the
lattice's columns and can leave a crown pocket running alongside it, which a wider trigger closes).
If none shuts it, the corridor the box got out beside moves to its next bearing; a leak nowhere near a
corridor is the lattice's own and throws. `verify-maps.mjs`'s containment check runs the same flood on
the output, stopping at the triggers.

## Area types

A chunk's `region` (`CONFIG.rooms`) places it on the world map and decides which species grow in it;
its `area`, an `AreaType`, decides what it IS. Every pass that used to read one global number reads it
from the room's profile, `CONFIG.areaTypes[area]` (via `areaProfile`), so nothing switches on the type
and a new one is a new profile:

| Key | What it decides |
|---|---|
| `border` | `kind` (a `BorderKind`; null for `border.default`) and `species` (whose `border.forest.regions` lattice the band takes) |
| `ground` | `desert` (anchors a world desert on the chunk), `floor` (an `InteriorFloor` for the ring's underlay), `patches`, `paths` |
| `objects` | `inside`: chance per `ObjectRole` per block inside the ring (the region's where absent); `groves` (below) |
| `structures` | `compounds`, `buildings`, `pens`, `signs` as `{ min, max }`; `storeys` weights |
| `containers` | a factor per `ContainerSite` on its `chance` |
| `river`, `trail` | a river across the chunk, a forest path's trail — or null |

| Room | Area | Why |
|---|---|---|
| 001 Outskirts West | FOREST | the start: groves to walk round, a cabin and a pen, the boss |
| 002 Outskirts East | FIELD | a dead end off the start, open |
| 003 Industrial Zone, 006 Factory Grounds, 008 Residential South, 009 Warehouse District | TOWN | the named towns |
| 004 Pinewood Trail | FOREST_PATH | its two links are north and south: one trail straight through |
| 005 Town Center | DESERT | the desert town, `WALL` bordered (the profile's), keeps the wall pipeline exercised |
| 007 Southern Fields | FIELD | a swamp field: the swamp's dead trees and logs |
| 010 The Dead Zone | RIVER | a swamp crossed by a river |
| 011 Fort Ridgeway | FIELD | the military base before the lab: the `army-post` district, military `art`, shelled concrete / gravel patches |
| 012 Haunted Graveyard | GRAVEYARD | Residential South's planted border and trees, no compounds / pens / signs / template buildings: gravel paths, the haunted church (`landmarks`) and a few headstones |
| 013 Vesper Mine | MINES | the mine's surface plant: forest-floor earth under dirt / gravel / rock patches, 6-7 cliffed plateaus, a railway, `buildings-mines` only (the headframe and the magazine as `{ sheet, models }` `landmarks`), the `mine-yard-*` prop families (props/mines.mjs); its portals, collar and hatch are `bunkers` 12, its levels the `mines-*` networks (config/mines.mjs) |
| 015 Hollis Conservatory Gardens | BOTANICAL | the botanical garden north of Residential South (its one link): lawns, dead-grass verges, small dug-over dirt beds, gravel-path walks, the town's oak / prunus border with hedge `wall` runs; the iron-fenced `botanical-garden` district (palm house, curvilinear range, bandstand, potting shed; `buildings-botanical` into the `botanical-*` house kinds, config/interiors/botanical.mjs), the ticket kiosk by the way in (a `landmark`, `anchors`), long greenhouses out in the grounds (`art`), the `botanical-*` prop families (props/botanical.mjs) |
| 014 Hollis County Airport | AIRFIELD | the airport and military airfield south of Fort Ridgeway (its one link): grass and dead-grass verges, no plateaus, `regionPatches: false` (no swamp bog), the asphalt runway / taxiway / apron (`rooms[].runway`, lib/runway.mjs) the terminal, tower and hangars front as street lots (a landmark fronts one when `lots` names its sheet), the MP gatehouse by the north trail (`buildings-airfield` `anchors`: per-model anchor), `buildings-airport` / `-airfield` into the `airport-*` house kinds (config/interiors/airport.mjs), the `airfield-*` prop families (props/airport.mjs) |
| 016 Hollis Old City | CITY | the abandoned city north of the Warehouse District (downtown's main street; its one link): concrete lots, dead-grass verges and ash under a street grid of paved roads (`rooms[].streets`, lib/streets.mjs; the trail in is paved, `ground.trail`), the town's border with concrete wall, junk and barrier runs; the `city-avenue` and `city-market` districts (walk-ups, corner shop, bank, office stub; Hollis Food King in its fenced lot), more `buildings-city-blocks`, storefronts and shelled ruins on street lots (`art`, `lots`), the supermarket into `city-supermarket`, the office stub into `city-office` (config/interiors/city.mjs), the `city-*` prop families (props/city.mjs) and the town's street furniture (`AreaType.CITY` in those families' `areas`) |
| 017 WKZD Radio Hill | BROADCAST | the radio station on a hill on the world's east edge, east of Factory Grounds (its one link): dead grass, bare rock and dirt under 2-3 cliffed outcrops (`plateaus.areas`), a conifer border with boulder runs; the fenced `broadcast-station` district (`buildings-broadcast` into the `broadcast-*` house kinds, config/interiors/broadcast.mjs), the gravel road up from the trail to its gate (`rooms[].streets.access`), relay towers / poles along it and wrecked masts on the slopes (props/broadcast.mjs) |

**Appending a chunk** (`rooms[].place`, `{ x, y }` world tiles): a chunk added to a finished world is pinned there instead of
sampled — its size rolled with the shared `rng()` stream put back, left out of compaction — and the lakes, rivers and forests
are drawn over the layout without it (the terrain still covers it). Its chunk and its rooms put the stream back as they
found it, and the chunk it links to is generated first without that link, silently, to learn where the stream would have
been (as street lots are). Keep it more than `connections.maxLoopGap` tiles from every chunk (no loop roll is drawn for it)
and every other map stays byte-identical; only the chunk it hangs off re-rolls. Vesper Mine is placed so, and Hollis County
Airport, Hollis Conservatory Gardens, Hollis Old City and WKZD Radio Hill (each its own `rooms[].chunkSize`, rolled with the stream put back like
its size).

**Groves** (`lib/area-content.mjs`) are the forest types' dense, uncrossable stands INSIDE the ring.
The biome's own objects can't be that — inside a ring each footprint keeps a ring of walkable floor,
which is what makes them safe anywhere, and turns a forest into groves with alleys. A grove is the
border's sealing lattice packed into a blob of the playable area: `groves.noise` blobs, cut into
`split`-tile pieces, or (no noise) the whole ring but a trail. As in the band, the lattice takes only a
grove's first `sizeByDepth.groveSeal` tiles (8) in from the walkable ground (a grove's edge along a winding trail is ragged, and verify's pixel flood finds a way through 5); deeper cells take the deep fill's
bigger trees, and the edge dressing is sized by depth. The blobs are planned with the ground
(occupied, floored in forest floor, kept free of patches), and their trees go in last, each piece
checked by a flood with the playable mask's rules (any object cell closed): one that would cut off the
spawn, the boss, an arrival, a gun or a reachable side of any interactable, leave a cell reachable only
past a container, or strand more than `maxStranded` cells is taken out again.

**A forest path** (`trail`) runs from each opening's own trail to a clearing round the chunk's middle,
along the opening's axis first and then across (the lattice packs tight against a straight edge and
leaves holes along a diagonal), `width` tiles clear with a `path`-wide dirt trail down it; the groves
fill everything else. Pinewood Trail is an existing chunk converted rather than a new one inserted
into a link: it already sits between the start and the swamp, and a new chunk would move the world
layout, the links and every rng draw after them.

**A river** (`lib/river.mjs`) is the chunk's own water, on the plan like a lake lapping in, so the
minimap draws it from the chunk. Its course (`riverCourse`) is pure geometry — a line through the
middle turned as far from every link's bearing as possible with links on both banks, wobbled — so
`verify-maps.mjs` recomputes it; it is dry (`plan.keepDry`) over `ford.width` tiles, the one crossing,
and runs `reach` tiles into the band, so it disappears into the trees. The band's lattice can't close
round it: clusters keep two tiles off water, and a water edge tile blocks only its wet half, 8 px, so
even a tree on the bank leaves a slot a 12 px player walks through. So `placeForestOpenings` leaves the
band round it to `sealRiver`, which floods the finished chunk from one bank with the ford plugged and,
wherever the box gets round an end (or further into the band than `pocketSlack`), stands a cluster, a
log or a rock across its route, until no route is left.

**A desert** (`ground.desert`) is a world desert anchored on the chunk (`biome.deserts`), so its sand
runs on past the wall onto the world map; nothing grows on it.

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

- **Biome objects** — every `objects` gid is a cell of a catalogue object, every object is whole
  (no half trees; one gid per cell, so an overlap always shows as an incomplete object), each
  footprint cell is on a footing its kind allows, and no cell is over water.
- **Reachability** — every interactable is walkable-to from the spawn point. Conservative:
  a walk-behind run counts as fully blocking, so it over-reports rather than under-reports.
  A biome object blocks only its footprint cells — a crown cell's collider lies in the cell
  below, so the player walks under it. Buildings are what made this bite: a solid shell plus a water blob can pinch off a pocket
  of floor, and a container dropped in one is loot nobody can reach. The generator now folds
  the unreachable region into its occupancy grid (`markUnreachableOccupied`), which every
  placement pass already respects.
- **Structure ground** — a fence pen is floored completely and in ONE material (a 4-6 tile pen is
  right at `minFeatureSize`, so it is the floor most likely to be nibbled away, and a half-floored
  pen is the visible symptom), and a building's footprint is uniformly surfaced: every shell tile
  over the same material, or every shell tile over bare grass. A patch straddling a building's
  footprint *is* a patch running under and past it. Both hold by construction once Layer 2 is built
  from the ground plan, and both fail loudly on the pre-change output.
- **Water vs the border** — no water under a border tile (a wall ring's cells, a forest band's
  cluster footprints) or touching one from both sides, and every
  tile the world plan calls river (2+ tiles inside the drawn ground) is still water, so the clean-up
  never narrowed a river below its planned width.
- **The view** — from every tile the containment flood reaches, a 35×21-tile window (half the
  32×18 max view plus one tile, as `border.forest.view`) is all on the map and all `ground-base`:
  the camera does not clamp, so anything less shows the void.
- **Containment** — the player cannot walk out of the map: a flood from the spawn never reaches
  the outer 2 tiles or a tile with no `ground-base`. This one runs in **pixel space**
  against the real sub-tile collider boxes and the game's 14×10 player box (`gamePlayerBox`), because no tile-level check
  can see the failure it is looking for: collision is sub-tile, so a one-course perimeter can
  be watertight tile-by-tile and still have a 10px slot at a corner where two pieces block
  different strips — and a forest band's clusters block only their 2×2 feet. Interactable colliders
  are included — the connection doors are interactables, and without them the fill walks straight
  out through every doorway; they count as solid. A forest chunk's openings are the one way out: the
  flood stops at a box touching an `area_exit`, every one must be touched, and escaping anywhere else
  fails. Every `arrival` must be clear for the player, off every trigger and in the reached region, and
  every link between two chunks must have one on its far side's door back.
- **The canopy** — from every tile the containment flood reaches, some cell within `border.forest.cap.canopy`
  (2) tiles holds no object: the player can't walk in under a band's or a grove's crowns.
- **The playable mask** — the game's spawn / wander / flee area (`MapSystem.getPlayableMask`: a tile
  flood from the spawn with every transition a wall), recomputed: it must stay off the map's outer 2
  tiles and the void, and hold every arrival.
- **Opening width** — across every trail, from just inside its trigger to 4 tiles past it, at most 5
  tiles with no object on them (printed per opening).
- **Containers** — on every map, rooms included, with the same pixel flood from the spawn: every
  container has a reached box centre within 20 px of its own; every open tile the flood reaches with
  the containers taken away is still reached with them in; none within a tile of a door's face, a
  threshold, a trigger or an arrival; none directly above a building tile (its north wall).
- **Area types** — each chunk against its profile: no more compounds, buildings or pens than its
  `max` (and one at least where `min` asks), clusters inside the ring (`chunkInterior`) only where it
  grows groves, a forest path's walkable area a narrow trail (no 7×7-open ground outside its clearing,
  bar 1%), a desert's floor 85%+ sand, and a river's course water off its ford, with the flood from the
  spawn on one bank when the ford is blocked and on both when it is open. A pen is one 6-tile-max piece of
  chain-link with all four corners; a fenced district's ring (and the pieces its gates cut it into) is not one.
- **Plateaus** — read back from the `ledges` gids: every plateau has a stair, every stair faces south,
  east or west with the top behind it and clear ground in front, and (pixel flood, real colliders)
  per stair: with every stair blocked its landing and its approach never meet, and with the stairs open the approach reaches the landing.
  Vertical cliffs (the sheet's `-cliffs` blocks) are ledges like any other here, so they too are climbable
  only by their stairs; and, from the sheet's keys, no cliff piece on a cliff top's plain north edge is a wall.
- **Sunken water** — read back from the `water-ledges` gids: every sunken pond is full, solid water tiles,
  clear of the map's edge, and holds exactly the bank pieces of its shape's keys for one kind and shore;
  every bank piece belongs to a pond; and, from the sheet's keys, no piece on a plain south shore is solid from its top.
- **The way back** — for every transition A → B on every map, rooms included: from where the player
  lands in B, the 14×10 pixel flood reaches a door back to A without passing a keyed door (no key is
  placed in the world, so every keyed door is shut). And no link between two chunks needs a key.
  This flood (and the containers' one) tests a tile's collider boxes as the game does
  (`MapSystem.getCollidersInRect`): only against a player box touching that tile's cell. A sheet building's roof tiles
  carry its whole footprint as their box, so a flood marking every box everywhere shut each building door whose
  footprint takes in the door's row (the door cell is empty, but the roof rows' boxes overhang it); the game never
  tests a roof tile that far from the player.
