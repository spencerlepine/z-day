## Output / Task

I need to extend my map generation tool to populate the “areas” of the map like a town. 

We’lol need to import the game content and list of objects from the games content/data/*.yml files, then import the art tilesets.

With these, we can develop algorithms and layers of the area placement to procedurally generate the areas based on a static world seed. 

I want to develop the algorithm (and/or combinations of algorithms) that will place my buildings. 

Please edit the map v2 gen source code and implement the new algorithms

### Where things actually live today (verified against the repo, 2026-10-15)

- Area, building and prop content is under `content/data/world/`, not flat in `content/data/`:
  - `content/data/world/areas/*.yaml` — 45 areas in 8 group files. `_common.yaml` is the schema. Every area already lists `buildings` (slots of `pick` items), `roads` (sheet → weight), `walls` (materials, damage, overgrown), `fences` (family → weight), `interactables` (types, count, `at:` site), `props`/`decals` scatter rules.
  - `content/data/world/buildings/*.yaml` — 198 building models in 52 families. The YAML is thin (`id`, `sheets`, `enters`); footprint, door cell, sprite size and per-tile `solid` boxes live in the art JSON `content/art/world/outdoor/structures/buildings/buildings-<family>.json`. Variants are named `<model>-<facing>-h<height>-<condition>`.
  - `content/data/world/props/*.yaml` — 389 entries: interactables (breakables, chain-link `metal_fence_*`, `fence_gate`, hatches) and decor families (yard-fences, barriers, street, vehicles, junk, industrial, …). Size/hitbox/layer come from the sheet object, not the YAML.
  - Outdoor wall art: `content/art/world/outdoor/structures/walls-fence/outdoor-walls-{brick,concrete,hedge,sandstone,stone}.json` (4×4 nine-slice ring + 4 step pieces, 10 damage/overgrown blocks); fences in `fences.json` (1×1 straights/corners/ends/gaps) and `chain-link-fence.json`.
  - Road/path autotiles: `content/art/world/tilesets.json` → dirt-path, gravel-path, dirt-road, paved-road, sidewalk, rail-road (CORNER/EDGE/INNER/CHAMFER/VARIANT pieces).
- The v2 generator is `.claude/tools/data/maps/` (TypeScript, entry `index.ts` → `lib/build.ts:buildWorld`). `lib/areas/{openings,place,canvas,stamp,buildings,zones,paths}.ts` exist. `placeBuildings` in `stamp.ts` is a first-fit stub and `CONTENT[id].buildings` is forced to `[]`; `FEATURES.zones/areaPaths/roads` are all `false`. Nothing is stamped yet.
- Seed: `lib/config/seed.ts` `WORLD_SEED`; `lib/random.ts` gives `seeded(scope)` (forked mulberry32 stream per scope string) and `hashAt(salt, x, y)` (stateless positional hash). `Math.random`/`Date` are lint-banned under `lib/`.
- The game: collision is per-gid from each sheet's `solid` box; walk-behind depth is derived from any collider box with `y > 0` (`TilesetSystem.getDepthBaseline`). Breakable fences are `interactables`, not tiles.

### Pipeline proposal (one pass per area, in this order)

Everything below runs inside `stampArea()` on the existing `Canvas`, after terrain, depth, world roads and area placement, and before biome props. Each layer owns a seeded scope (`seeded(`${area.id}:<layer>`)`) and a positional salt, so adding or re-ordering a later layer never changes an earlier one.

| # | Layer | Module (new unless noted) | Reads | Writes |
|---|---|---|---|---|
| 0 | Layout profile | `lib/areas/layout.ts` | area YAML `layout:` (new, see Spacing) with defaults derived from `roads`/`chunks` | `LayoutProfile {urbanity, clusters, density, lot, fill}` |
| 1 | Legality grid | `lib/areas/legal.ts` | canvas `taken/reserved/water/objects/decor`, `terrain.level/floor/stair`, zones | `buildable: Uint8Array`, `levelOf: Int8Array` |
| 2a | Envelope | `lib/areas/envelope.ts` | profile, attractors, foundations | `E: Float32Array` (normalised distance from the core, warped), `env` mask, `uLocal(c)` |
| 2 | Skeleton | `lib/areas/skeleton.ts` | profile, foundations, legality, envelope | cluster attractors, street segments grown inside the envelope (structured), seed points (sprawled fringe) |
| 3 | Buildings | `lib/areas/buildings-place.ts` (replaces `placeBuildings` in `stamp.ts`) | slots, skeleton, legality, visual-occlusion mask | `StructureRecord[]`, `structures` layer, `taken`, `shadow` |
| 3b | Condition pass | `lib/areas/condition.ts` | `StructureRecord[]`, envelope `E`, area `layout.decay` / `layout.fire`, difficulty | per-building condition swap (same sprite size), scorch decals, ash blobs |
| 4 | Lots & compounds | `lib/areas/lots.ts` | structures, profile | `Lot[]`, `Compound[]` |
| 5 | Walls & fences | `lib/areas/walls.ts` + `lib/areas/wall-autotile.ts` (port of v1 `autotileWallCells`) | compounds, lots, doors, roads reserve | `structures` (walls), `objects` (decor fences), interactables (chain-link/gates) |
| 6 | Intra-area roads | `lib/areas/roads.ts` (extends existing `paths.ts`) | profile, lanes, door fronts, gates, exits | `ground-overlay` (autotiled), `road` mask, `signal` field |
| 6b | Desire paths + loop fix | `lib/areas/desire.ts` | roads, door/gate/exit nodes, walkable mask | thin `dirt-path` shortcuts, one connecting alley when the street graph is a tree, dead-end fixes |
| 7 | Terrain patches | `lib/areas/patches.ts` | structures, lots, compounds, props-to-come | `ground-overlay` (gravel/dirt/packed-dirt), under everything else |
| 7b | Reclaim | `lib/areas/reclaim.ts` | envelope `E`, biome prop/forest tables, world forest density | biome trees, bushes and ground cover inside the foundation outside the town, fringe road and wall weathering |
| 8 | Props, decor, interactables | `lib/areas/props.ts` | area YAML `props/decals/interactables`, structure sites, `signal` | `objects`, `ground-decor`, interactables |
| 8a | Story props | `lib/areas/story.ts` | trunk/street segments, exits, vista mask, enclosures, signal | traffic jam + roadblocks, the secret pocket, loot breadcrumbs (run before the general props of layer 8) |
| 9 | Verify | `lib/areas/verify.ts` + `scripts/verify-maps.ts` | all masks | asserts (structures-aware reachability, occlusion, ledge, border) |
| 9b | Zone tags | `lib/areas/zones-tag.ts` | every mask above | per-tile zone enum (core, fringe, street, alley, yard, secret, vista) written next to the map layers |

Fallback philosophy: no layer throws when it cannot fit something (today `stamp.ts` throws "has no room"). A slot that does not fit degrades (shorter height → smaller model in the pick list → skipped) and the shortfall is reported in `stats` so content can be tuned in YAML, not in code.

## Background

i have a 2d world with tile sets for my game. i already built biomes. now i want to render the “area” on the map, which are a collection of buildings or structures - ranging from 1 log cabin, or and entire abandoned city. Each area can have a collection of buildings, small medium large. They could also contain “building” structures like radio signal tower of observation towers - these are treated as building too. A building does not have an interior. We are simply drawing the exterior of each building and have a 2d pixel art illusion of the building shape by combining tiles from a tilesheet. 

The map generator is seed-based, so everything derives off that seed. Keep that in mind.

I built a really early prototype of these in the old v1 map generation, but the placement was terrible. The only thing i can reference is the corner connections for the walls wall-corners, but otherwise everything else was bad placement. We’re primarily just looking at the old code to see how they placed the large building sprites and added variations to buildings. They figured out wall placements and building base hit-boxes.

SOURCE: content/data/*.yml (areas, props, buildings)
SOURCE: .dev/seed-map-generator
v1 map tool:  .dev/seed-map-generator (old)
DESTINATION: .claude/tools/data/map

### What v1 got right (keep) and wrong (replace)

Keep, by porting:
- **Outdoor wall autotile** — `.dev/seed-map-generator/lib/perimeter.mjs:604-729` `autotileWallCells`. Rules worth preserving exactly: (1) a wall is a *mask first, art second*; (2) each maximal N–S chain of wall cells gets one handedness (LEFT if the yard is to its east, RIGHT if west, majority vote along the chain); (3) piece selection is cardinal-connectivity first, then yard side — `N+S → L/R`, `E+W → T/B by yard-north`, `S+E → TL or STEP_E_TO_S`, `S+W → STEP_W_TO_S or TR`, `N+E → BL or STEP_E_TO_N`, `N+W → STEP_W_TO_N or BR`, lone `E/W → BAND_END`; (4) there are no T or cross pieces, so every wall must be a *simple closed curve or an open run* — enforce with the ring clean-up passes `fillDiagonalElbows`, `thinWallBlocks`, `pruneWallStubs`, `simplifyRing`, each checked by `isRingClosed`; (5) material skin is an arithmetic gid remap `firstgid + block*16 + (gid − 4181)` with damage rolled per cell.
- **Building sprite model** — pre-rendered sheet buildings (`structures.mjs:563-690`): sprite is W×(D+h) cells, bottom D rows are the solid footprint, top h rows are roof over open ground. The generator records the *footprint* as the collision rect and the *sprite* as the visual rect. Door cell left empty on the `structures` layer and emitted as an interactable; E/W side doors are a separate frame on the cell just outside the footprint. Already how v2 `buildings.ts:SheetObject` reads the art.
- **Variation axes** — sheet → model → facing → height → condition, with a re-roll on missing combinations; companions placed beside/behind; boarded-door and side-door rolls; yard-wall material paired to the building. v2 already resolves the first five from the YAML `pick` lists (`lib/config/buildings.ts`).
- **Prop anchoring vocabulary** — `BUILDING_SIDE / BUILDING_SOUTH / COMPOUND / PEN / TRAIL / OPEN` and the container "flush against wall + lane out + simple-point + route check" rules (`props.mjs:407-477`, `containers.mjs:207-231`). The area YAML `interactables[].at` already uses these names.
- **Ground blob shaping** — `ground-overlay.mjs` jitter → smooth → round → min-feature → separate-materials fixed point. Port as the patch shaper (layer 7).

Replace:
- Uniform random rejection over a bounding box (`placeSheetBuilding`, 60 tries, first fit) → scored candidate selection on a skeleton (below).
- Random facing → facing chosen by what the door looks at (lane, open front, cluster centre).
- Paths drawn after buildings, unaware of doors → roads/paths grown from the skeleton and the door fronts.
- Square "spacing ring" measured from the roof top → separate *solid* and *visual* reservations (below).
- One shared `rng()` stream that shifts every chunk when a retry count changes → per-layer `seeded()` scopes + `hashAt` (v2 already does this).

## Building

Each building is comprised of a collage of smaller square tiles made up from a larger tilesheet. The base of the building has a hitbox only. The stories of the building and roof do not need a hit box vertically and they are above 1 tile unit ground level (player is 1 unit high). So the player can walk behind buildings partially if they are tall. We calculate a shape/rectangle for the overall building shape in the tilesheet, then the game calculates a smaller hit box for the actual building base layer shape.

each building can be sealed off, or they can have a door. These doors can be south-facing, east, or west. there is no north facing door because it breaks the illusion of the games top-down 3/4 2d axonometric view..

Notice how the v1 map generation code was pretty complex and had MANY variations,  shapes, and textures for buildings. it allowed us to building TONS of variation in our game. The art generation tool handles this and generates and large static sheet of art, then the map gen tool just imports this and applies the variations.


One random thing to keep in mind with the building place, for TALL buildings. A tall building only has a hit-box and the bottom base, but it still visually stands tall in the game. We can allow the player to walk behind these buildings, and that’s okay, but we don’t want to render other building fronts directly behind them. We don’t want the taller building stories/roofs to be covering the other building sprites. We can place a road behind the building and that’s okay could be hidden, but there needs to be at least 1 tile gap between the top-most roof tile and the next buildings south-most tile.

We keep the 2d top-down world perspective in mind when placing the building base hit boxes - but we keep the 2d OUTPUT in mind too, what would actually appear on the screen. It looks and if all the buildings overlap each other in a city, the player needs to be able to run between buildings. 

### Algorithm: building record and the two rectangles

Every placed building becomes a `StructureRecord` that every later layer reads:

```ts
interface StructureRecord {
  id: string;                 // `${area.id}:b${n}`
  slot: number;               // index into area YAML buildings[]
  variant: BuildingVariant;   // model, facing, height, condition, sheet, object
  sprite: Rect;               // visual rect, W × (D+h), map-local tiles
  footprint: Rect;            // solid rect = bbox of sheet `solid` cells (bottom D rows)
  roofRows: number;           // sprite.h - footprint.h  (0 for flat structures like a radio tower base)
  level: number;              // depth.level shared by every sprite cell
  door?: { x: number; y: number; facing: 's'|'e'|'w'; front: Rect };  // front = the 2×3 approach apron below/beside the door
  cluster: number;            // which attractor it belongs to
  lot?: Lot;                  // filled in by layer 4
}
```

Reservation masks on the canvas (replace the single `taken`):
- `solid` — footprint cells. Nothing may overlap. Expanded by the *walk gap* `g` (2 tiles urban, 3 rural; the player is 1 tile, 2 leaves a lane) on E/W/S sides when testing other buildings' footprints, so the player can always run between bases.
- `visual` — sprite cells **plus one extra row north** (`sprite.y − 1`). This encodes the tall-building rule: another building's *sprite* (not just its footprint) may not intersect this band, so there is always ≥ 1 empty tile between a roof top and the next building's south-most tile. Roads, patches and ground decals *may* enter `visual`; props/fences/other buildings may not.
- `front` — the door apron (door column ±1, 3 rows out). Must stay free of solids forever; props may not use it; roads should want it.

Placement test for a candidate (sprite at `(x,y)`), all cells of the *sprite* rect (not just footprint, so a roof never hangs over a ledge or water):
1. inside one foundation rect and `buildable` (layer 1): land floor, no liquid, no ledge/cliff art in `objects`, no stair in `ground-decor`, not `reserved` by a world road;
2. one `depth.level` for every sprite cell (the structure is on the ledge or off it, never spanning it);
3. `footprint ⊕ g` ∩ `solid` = ∅ and `sprite ⊕ 1 north` ∩ `visual` = ∅ (both directions — the new building's visual band must not swallow an existing building either);
4. the door `front` is buildable and not inside another building's `solid`;
5. for E/W doors, the side-door cell outside the footprint is buildable.

Door facing: candidates are generated for every facing in the slot's `pick`; the scorer (next section) prefers S when the lane/open ground is south, E/W when the building sits on the side of a lane or alley. N variants are facades only (no door) and are allowed exactly as the YAML lists them.

Height: candidate heights come from the pick list; in structured areas taller heights are preferred toward the cluster centre (skyline), in sprawled areas the lowest listed height is preferred. If the chosen height does not fit the visual rule, the placer tries the next lower height before trying a smaller model — this is the degradation chain that replaces the v1 throw.

Stamping is unchanged from `stamp.ts` today: each sheet cell gid onto `structures`, door cell skipped and emitted as a `StampedDoor`, so the game's per-gid `solid` boxes give the hitbox and the roof rows' offset collider gives the walk-behind baseline for free.

## World Objects

The “area” can also have world object props  (with hitbox) and decor (no hitbox) scattered throughout. These could be tire piles, wood boxes, shipping containers, lamp posts, cars. They are typically 1x1 up to 3x3.. they aren’t treated as buildings but placed in and around the area. These include the interactable objects such as “chest” barrels, boxes that can be broken. These need to be placed around buildings or clusters like a fenced in area.

### Algorithm: site-anchored placement with a signal field

Inputs: area YAML `props` (scatter rules, biome-shaped), `decals`, `interactables[] {types, count:[min,max], at:[sites]}`; the `StructureRecord[]`, `Lot[]`, `Compound[]`, the `road` mask and the `signal` field from layer 6.

1. **Sites** — build candidate cells per `at:` value, each with an outward `normal`:
   - `building_side`: cells flush with the footprint's E/W faces, rows 1..D−1 (never the row of a side door).
   - `building_south`: the row below the footprint, excluding the door `front` columns ±1.
   - `compound`: yard cells touching a compound wall from the inside.
   - `pen`: yard cells inside a fence pen.
   - `trail`: cells 1 tile beside an intra-area road/path, not on it.
   - `open`: any buildable, unreserved cell in the foundation farther than 2 tiles from any structure.
2. **Signal/noise weighting** — the `signal` field is `S(c) = clamp(1 − dist(c, nearest road ∪ door front) / R, 0, 1)` with `R = 6`. Clutter density for a rule is `chance × (1 − S)^k` for junk/industrial/vehicle families (`k = 1`), `chance × S` for "street furniture" families (lamp posts, hydrants, mailboxes — they *are* the road), and plain `chance` for interactable chests/crates (so loot is spread, with a bonus `×1.5` where `S < 0.2` to reward poking into alleys). Rules are tagged by family in YAML (`signal: clutter | furniture | neutral`, default `neutral`), falling back to a name heuristic in code (`junk-*, tire-*, scrap-*, trash-*` → clutter; `lamp-*, hydrant*, mailbox*, bench*` → furniture).
3. **Fit test** (port of v1 `tryPlace`/`fits`): every cell of the object's sprite is buildable, unreserved, not `solid`, not `front`, not in another building's `visual` band, same level; `flush` objects must touch their wall along the whole wall-side edge; keep `groupSpacing = 2` from other groups; an `open` site needs its 8-neighbourhood walkable; a wall site needs a 1-wide `lane` of walkable cells out along the normal; and the **route check**: flood from the area entrance over the walkable mask must lose exactly the object's blocking cells, no more (an object never pinches off a region).
4. **Groups** — `count` rolls the number of groups per area from `seeded(`${area.id}:interactables`)`; each group fills kin along the wall `groupGap` apart (shipping containers 2–3 in a row, barrels 1–3). Orientation variants (NS/EW containers, car wrecks) follow the nearest road heading.
5. **Decals** last, on `ground-decor`, only on cells whose ground material matches `on:`.

Ordering: interactables (loot) first so they always find a site, then blocking decor, then walk-through decor. Everything goes through `canvas.put()` (blocking → `objects`, walk-through → `ground-decor`), so verify-maps' "no `objects` inside a foundation" rule must be relaxed to "no `objects` inside a foundation that the area layer did not record".

## Walls

In addition to buildings and props, these map areas can have “outdoor walls”. These are fences, hedge bushes, brick walls, short stone walls, and more. These can block of areas, create alleyways, be connected to buildings, and add a lot more exploration to the game because the player has to navigate and explore sectioned off portions, instead of just an open field of buildings. Note, we implemented a feature in this game for breakable fences- which applies here. If a world object is breakable, we can incorporate this into our design, blocking off sections unless the player has the tool or destroys that barricade. 

### Algorithm: enclosures from lots, with a navigability guarantee

Three enclosure kinds, chosen per lot/compound from the YAML `walls.materials` and `fences` weights and the layout profile:

| Kind | Art | Where it comes from | Typical use |
|---|---|---|---|
| **Compound wall** | `outdoor-walls-<material>` nine-slice on `structures` (collides; top run walk-behind) | a `Compound` = union of 1–4 adjacent lots grown to a rectangle, optional corner notch and 1–2 tile corner rounding (v1 `stampWallCompound`) | military, prison, warehouse yards, city blocks |
| **Yard fence** | decor fence family on `objects` (`picket-fence-*`, `iron-fence-*`, `farm-fence-*`, `stone-wall-*`, 1×1 pieces picked by 4-bit join mask N=1,E=2,S=4,W=8) | a single `Lot`: U-shape from the building's SW corner, down the lot front, across, up to the SE corner; gate column aligned with the door | suburbs, farms, cabins |
| **Pen / cut-through** | chain-link `metal_fence_*` interactables (cuttable, `removesColliderOnDamage`) + `fence_gate` | a 3–5 cell ring in a lot's back yard, or a short run closing an alley between two lots | junkyard, motorpool, "needs wire cutters" shortcuts |

Steps:
1. **Choose** — for each cluster, roll `wallShare = urbanity × 0.5 + 0.1` of lots to be walled/fenced (`seeded(`${area.id}:walls`)`); adjacent chosen lots merge into one compound when `urbanity > 0.5` (city block), else stay as yards. Material is one roll per compound (v1 `pairCompoundWalls`: prefer the material the YAML pairs with the building family, e.g. hedge for homes, concrete for bunkers).
2. **Shape** — wall mask = cells of the enclosure rect with an outside cardinal neighbour, minus any cell that is `solid`, `front`, `reserved`, in a `visual` band, on a different level, or on a road. A building on the rect edge *is* the wall there (the run stops at the footprint and resumes after it — fences "connected to buildings"). Run the v1 clean-up passes so the mask is a simple curve/run with no 2×2 blocks, no stubs, no diagonal-only touches.
3. **Gates** — group the mask into straight runs (`straightWallRuns`); cut one 2–3 cell gate per enclosure on the run that faces the nearest road or the cluster centre, aligned with the main building's door column when it lies on that run; a second gate with probability `0.35`; gate mouths get a 2-tile `keepOut` on both sides. Breakable enclosures (`metal_fence_c` in the YAML) may replace the gate with an intact cuttable segment with probability `0.25` — that enclosure's contents become "needs a tool" loot and the route check (next step) treats cuttable cells as *soft* passable.
4. **Navigability guarantee** — flood-fill the walkable mask from the area entrances (foundation south edges + ends of world-road lanes). Every door `front`, every gate mouth and every `open` prop site must be reached. Any region that is not: open the shortest gate on its wall facing the reached side (never on the north run of a compound — the top run is walk-behind art and a gap there looks wrong), or delete the enclosure if it has no run facing a reached region. "Rare hard-to-find" pockets are allowed only through soft (cuttable) segments, so the hard reachability invariant still holds for a player with the tool.
5. **Autotile and skin** — `wall-autotile.ts` (ported `autotileWallCells`, yard = enclosure interior), then `skinWalls` by material/damage/overgrown from the YAML. Decor fences use the join-mask table and draw gaps with the family's `-gap` piece. Chain-link rings use the `tl/t/tr/l/c/r/bl/b/br` interactable by position.

Alleyways come for free from the lot gaps (`g` tiles between footprints) and are made legible by the signal field: an alley has low `S`, so it is where clutter lands.

## Roads

With all the structures and buildings in place in each area, we could then add some road and paths to the location. These could be straight paved roads / rail-roads and structure man-made roads (more like cities), OR they could just be rough paths from windy to somewhat straight, like a more rural town or path through the woods near a cabin. OR it has no paths at all sometimes.

Themis derive from the sprawled vs structured - keep that in mind.

### Algorithm: roads are the skeleton painted, tiered by urbanity

The intra-area road layer never routes between areas (the world-road layer in `lib/roads/` already links areas and reserves its tiles); it only serves the area's own doors, gates and exits. Material is rolled from the area YAML `roads` weights, filtered by tier.

| urbanity `u` | What gets painted | Material (from YAML weights) | Width |
|---|---|---|---|
| `u ≥ 0.7` structured | the skeleton's lane lines (full grid) + sidewalk strips along lane edges + a walk from every door front to the nearest lane | `paved-road`, `sidewalk`, `rail-road` where listed | lanes 3–4, sidewalks 1–2, walks 2 |
| `0.35 ≤ u < 0.7` mixed | a tree: door fronts + gates + exits joined by MST, routed with the existing `paths.ts` Dijkstra (`TURN = 0.3`, shared tiles ×0.25) so trunks are reused; 60% of leaf walks painted | `gravel-path`, `dirt-road` | 2–3 |
| `u < 0.35` sprawled | with probability `u × 1.5`: one `dirt-path` from the main door front toward the nearest exit, wobbled by a sine lead-in (v1 `trail-lead`); otherwise nothing | `dirt-path` | 1–2 |

Routing cost (shared with the island-join routing in `paths.ts`): buildable foundation cell `1`; cell inside a `visual` band `1.2` (roads may hide behind tall buildings, that is acceptable); lot yard cell `4`; `solid`/`front`-of-another-door/`reserved`/different-level `∞`; stairs allowed via `roads/walk.ts`. Every painted road also widens `front` to meet it, so a door always opens onto its walk. Painting goes through `paintTiles` → `biome/autotile.paintGround` + `removeSlivers`, and sets the canvas `road` mask that the props layer reads.

Rail: a `rail-road` weight in YAML plus a foundation ≥ 32 wide yields one straight E–W track along the foundation's south third (v1 `rail.mjs` L-shape is dropped; straight reads better and the sheet has `TRACK_*` pieces for ends); buildings are placed *after* the track is reserved, so the track behaves like a world road inside the area.

## Terrain Patches

I also imagine some of these areas to have “patches “ of ground tile/terrain around. These could be things like gravel/dirt, on TOP OF the existing  biome terrain. Because man made structure might dig out portions of the land and then place a patch of gravel before placing a building down for example.
I haven’t quite defined this, but you could imagine, it could be like a patch poking 1 tile out surround a building BASE, with a little bumpiness/variation so it’s not perfect. This could also be a generic patch, where cars/junk piles/shipping containers, fenced off areas are all placed. They can be rectangular sometimes or more oval, or even patchy/blobs connected. But the idea is that we associate this ground tile patch area to objects/structure/walls

I don’t want to rewrite any biome logic, this ground tiles will be on TOP of biome, it’s fine.

### Algorithm: structure-owned blobs on `ground-overlay`

Patches are generated from the structure records, never from free noise, so every patch belongs to something:

1. **Seed masks** (one per owner):
   - building apron: `footprint ⊕ 1` (dilate by one tile, S/E/W sides; north edge is under the sprite anyway);
   - compound floor: the whole enclosure rect including under the wall cells;
   - prop cluster floor: union of a `kin` group's cells `⊕ 1`;
   - yard: the lot rect, with probability `0.4` in rural areas (bare dirt yard around a cabin) and `0.8` in industrial ones.
   Shape class per owner from `seeded(`${area.id}:patches`)`: `rect` (keep the dilated rect), `oval` (keep cells inside the inscribed ellipse ×1.15), `blob` (rect, then the jitter below with a stronger amplitude).
2. **Material** — rolled once per cluster from a short table keyed by urbanity and biome: urban → `gravel` .5 / `packed-dirt` .5; mixed → `gravel` .65 / `dirt` .35; rural → `dirt` .8 / `forest-floor` .2 (desert biomes force `gravel`/`sand`). A patch adopts the material of any patch it touches (v1 `rollFloorMaterial`), so adjacent lots merge into one surface.
3. **Shape** — port the v1 overlay passes, applied to the union of all patch masks of one material: `jitterBoundaries` using `hashAt(`${area.id}:patch`, x, y)` (erode if `n < −0.1`, grow if `n > 0.1` with ≥ 2 same-material neighbours), `smoothCurvature` ×2, `roundBlobs` ×3, `eraseUndersizedBlobs(minFeatureSize = 4)`, `enforceMinThickness(2)`, `separateMaterials` (1-tile biome gap between two different patch materials). Writes are gated by `planAllows`: never over water, ledge art, stairs, a world-road tile, or outside the foundation.
4. **Paint** — into `ground-overlay` via `paintGround`, which autotiles against the biome ground beneath (the ground sheets share the 5×3 CORNER/EDGE/INNER layout, so edges resolve with the existing 4-bit cardinal + diagonal rule). Biome `ground-base`/`ground-underlay` are untouched.
5. **Wear** — `wearStructureFloors`: nibble the outer 2 cells of compound floors with chance `.33` so a paved yard is not a perfect rectangle; skip for `condition: intact` buildings in structured areas (a tidy downtown) and double for `abandoned-*`/`collapsed`.

Patches run *after* props are decided but are painted *before* props are stamped (layer 7 computes masks from layer 8's planned sites, then layer 8 stamps), so a junk pile always sits on its own dirt.

## Spacing

The last aspect of this feature is the spacing of buildings and structure WITHIN these areas. The map will draw biomes and calculate and sizable area that crops a section of the map, and we must place buildings within that area. We can’t hard-code the number of buildings/structure/objects because they have to dynamically fit inside that area, without spilling out of the area border and touching edge/forest wilderness. The games content *tank files define a list of POSSIBLE objects and buildings to place, and we place as many as we can. Maybe we can move from the center outwards and start sprawling them to fill the area. We don’t want it to cluster from the center directly every time, we can add variation of course and in/around the center. 

I think a good solution to this spacing is have a threshold / value for SPRAWLED vs STRUCTURED. It’s basically urban vs rural. There can be a spectrum and value set, so sprawled areas are more rural like log cabins the in the forest and the mines. Then structured/urban areas have more grid like and closer building. we could even have clustered - so a few clustered urban groups, or clustered sprawls structured. Or clusters of single things like cabins. We can have variation.  The more urban something is, the more likely we are to have structured roads like paved. The middle, it can have some roads/paths but rougher like gravel. then very sprawled and rural can rarely have “roads”. 

### Data: a `layout` block per area (additive YAML)

```yaml
# content/data/world/areas/_common.yaml (new field, every area lists it; null = derive)
layout:
  urbanity: 0.85        # 0 = sprawled/rural … 1 = structured grid (drives alignment, gaps, roads, walls)
  clusters: [1, 3]      # [min, max] settlement clusters rolled per area (1 = one town core)
  density: 0.45         # target share of foundation tiles covered by footprints before the placer stops
  fill: repeat          # repeat = cycle the weighted slot list until density/space runs out; once = each slot at most once
  lot: { front: 3, side: 2, back: 1 }   # yard margin round a footprint, in tiles (rural defaults larger)
  skyline: center       # center = tallest picks near the cluster core; flat = ignore height in scoring
```

Derivation when `layout: null` (so nothing breaks before the YAML is filled in): `urbanity = (paved-road + sidewalk + rail-road weight share of roads)`, clamped to `[0.1, 0.9]`, `+0.1` if `walls.materials` lists `concrete|brick`; `clusters = [1, foundations.length]`; `density = 0.35 + 0.25 × urbanity`; `fill = repeat` when the slot list has ≤ 4 entries else `once`; `lot` = `{3,2,1}` rural → `{2,1,1}` urban by lerp on urbanity.

Slots keep their current `pick` shape; two optional keys are added per slot: `weight` (default 1, used by `fill: repeat`) and `max` (cap per area, default ∞; e.g. one church). A `role: anchor` slot is placed first at the cluster core (the gas canopy on a highway, the mine head in quarry-mines, the radio tower).

### Algorithm: skeleton → scored placement (replaces first-fit)

**Step A — clusters.** Roll `k ∈ clusters` with `seeded(`${area.id}:layout`)`. Attractors are chosen by farthest-point sampling over buildable foundation cells, the first one jittered up to `0.25 × foundation size` from the largest foundation's centre (so it is *near* the centre, not at it). Each attractor has a radius `r = sqrt(demand / (π × density))` where `demand` is the summed footprint area of the slot list. A cell's **pull** is `P(c) = max_i exp(−(dist(c, a_i)/r_i)²)`.

**Step B — skeleton, blended by urbanity.**
- *Structured (`u ≥ 0.7`)*: lay a lane grid over each foundation: N–S lanes every `pitch = lotDepth + laneWidth` columns and E–W lanes every `pitch` rows, where `lotDepth` is the 80th-percentile sprite height of the slot list `+ lot.front + lot.back`; grid phase and a 0–1 lane dropout per direction come from the seed so blocks are not identical. Lanes are reserved as `road`-to-be; each block cell gets *parcels* along its south lane edge (buildings face south onto the lane) and, when the block is deep enough, along its E/W edges (E/W-facing picks). Parcels are the candidate list.
- *Sprawled (`u < 0.35`)*: Poisson-disc sampling of candidate anchor points over buildable cells with minimum distance `d_min = lerp(10, 4, u)` tiles, accepted with probability `P(c)` (so density falls off from the cluster core but never clusters *at* the exact centre); candidates are top-left corners snapped to no grid.
- *Mixed*: both lists, with the lane grid only partially drawn (dropout `1 − u`) and parcels snapped to the lanes that survived; Poisson points fill the remainder with `d_min` lerped.

**Step C — slot order.** Anchor-role slots first, then by footprint area descending (big things need room), ties by the seeded stream. With `fill: repeat` the list is re-drawn by `weight` after each pass until the density target or no candidate fits; `max` caps per slot.

**Step D — score every legal candidate** (legality test from the Building section) and take the best; ties broken by `hashAt(`${area.id}:place:${slot}`, x, y)` so the choice is positional, not order-dependent:

```
score = 3.0 × P(c)                              // pull toward (not onto) the cluster core
      + 2.0 × u × aligned(c)                    // sprite flush with a parcel/lane edge (structured)
      + 1.5 × facingOpen(c)                     // door front looks onto road/lane/open ground, not another wall
      + 1.0 × packing(c)                        // share of the g-gap ring already adjacent to solids (compact towns)
      − 1.0 × u × misalign(c)                   // off-grid in a structured area
      − 2.0 × shadowed(c)                       // candidate's front would fall inside another building's visual band
      + skyline(c)                              // +0.5 × height × P(c) when skyline: center
```
Only the top `N = 12` candidates by `P` are fully scored per slot (the pull is cheap, the legality test is the expensive part), which keeps a 64² foundation under a few ms per building.

**Step E — fit or degrade.** If no candidate is legal: try the next lower `height` in the pick → next `building` in the pick → skip the slot and record `stats.unplaced[slot]`. `stampArea` never throws on content; the verify script turns a non-empty `unplaced` into a warning with the suggestion to grow `chunks` or lower `density`.

**Step F — lots.** Every building gets `lot = footprint grown by lot.front (S), lot.side (E/W), lot.back (N, under the roof rows)`, clipped to the foundation and to the half-way line toward any neighbouring lot. Lots are the unit for walls, patches and `at: compound|pen` prop sites.

Center-outward feel without centre-stacking: the pull `P` peaks at the attractor but the Poisson minimum distance and the `front` reservations keep the core from piling up; with `k > 1` the area reads as a few hamlets threaded through the wilderness (foundations are already split squares, e.g. `chunks: [{48,1},{24,5}]`, so each small foundation naturally hosts one cluster).

### Settlement envelope: towns grow from a point, they do not fill the square

*Added after the first mockups.* Foundations are clear **squares** (`openings.ts` markers), and Step B as first written laid lanes across the whole foundation. A structured area therefore took the foundation's shape: streets ran edge to edge and the outermost lane made a ruler-straight town border. Real towns grow outward from a core along their roads: dense and gridded in the middle, thinning to scattered lots, then wilderness. The foundation stays the **legality bound** (where building is allowed); a new per-cluster **envelope** decides where the town actually is.

**Step A2 — envelope field** (after Step A, before Step B). For each attractor `a` with target area `T = 0.75 × demand_share` (tiles), radius `R = clamp(sqrt(T/π), 5, 0.47 × foundation size)`:

```
(wx, wy) = (x, y) + R × 0.9 × (fbm(seed:env:x, x, y, 10) − 0.5, fbm(seed:env:y, x, y, 10) − 0.5)   // domain warp → lobes, not a circle
dy'      = (wy − a.y) × (wy > a.y ? stretch : 1)                                              // stretch = 0.8 toward the main exit: towns grow along their road in
E(c)     = hypot(wx − a.x, dy') / R + 0.25 × (fbm(seed:env:r, x, y, 5) − 0.5)                  // fine ragged edge
E(c)     = max(E(c), 1.01) within 2 tiles of the foundation edge                             // the town never touches the square's sides
env(c)   = E(c) < 1
uLocal(c)= u × clamp((1 − E(c)) / 0.5, 0.2, 1)                                                 // full urbanity in the core, falls to 0.2u at the fringe
```

With several attractors in one foundation, `E` is the minimum over them, so neighbouring cores merge into one irregular blob, the way two villages grow together. Optional YAML knobs live under `layout.envelope: { warp: 0.9, stretch: 0.8, ragged: 0.25, fill: 0.75 }`; `null` uses these defaults.

**What changes downstream** (everything else in the doc stays as written):

1. **Buildings** — the legality test gains one rule: every **footprint** cell is inside `env` (roof rows and the door front may hang over the edge). The scorer uses `uLocal` at the candidate instead of the area-wide `u` for the `aligned`, `misalign` and skyline terms. Candidates come from street parcels where `uLocal ≥ 0.4` and from Poisson anchors where `uLocal < 0.55`. The overlap band gives a mixed ring, so the core is gridded, the edge is scattered, and density falls off without a hard line.
2. **Streets grow from the core** (replaces "lay a lane grid over each foundation" in Step B). E–W streets sit at `pitch` offsets from the attractor row, not from the foundation's south edge. N–S streets sit at `pitchX` offsets from the attractor column. Each street's extent is the **run of envelope cells along its row or column that contains the core**, plus a random 0–2 tile overshoot. Shorter than 8 tiles: dropped. E–W streets are split at the N–S streets into segments, and each segment may **jog** ±1 row (35% when `u < 0.92`), so block edges stagger like an old town. A **trunk** street runs from the core to the main exit, so the town visibly grows along its way in. Segments whose centre has `uLocal < 0.4` are painted with the mixed-tier material (gravel/dirt) instead of paved, so paving gives out toward the edge. Sidewalks are only laid where `uLocal ≥ 0.5`.
3. **Walls** — the compound-wall weight uses `uLocal` at the enclosure's main building (`0.5 + 2·uLocal`), so walled blocks cluster in the core and yards at the edge get fences.
4. **Patches, props, roads** — unchanged rules. They already follow the structures, so they inherit the organic outline.
5. **Fill** — `density` and `fill: repeat` are measured against `env` cells, not foundation cells, so a small envelope does not get crammed and a repeat-filled hamlet stays a hamlet-sized blob.
6. **Growth before degradation** — Step E's degrade chain gains a first step. When slots are still unplaced after the main pass, the town **grows**: `env` is recomputed at thresholds `E < 1.15`, then `1.3`, then `1.5`, and only the missing slots are retried at each step. The edge stays ragged because it is the same warped field, just one contour further out. Only if the slot still doesn't fit does the envelope open to the whole foundation, and only after that does the old chain apply (lower height → smaller model → skip). `stats.envGrowth` records how far it grew, so content that always forces growth can get bigger `chunks` in YAML. In the mockups this placed every slot of all 45 areas on every biome they fit.
7. **Foundation sizing** — because the town no longer fills its square, the square must be roomier than the town: request foundations for `1.3 × need` (the mockups needed 80² markers for Downtown, and MAP-V2-AREAS-DESIGN measured 33 of those on the current seed).

**Verification addition** (Verification list, item 8) — *organic edge*: for foundations of 32 tiles or more, fewer than 6% of the outer 3-tile band (excluding the entrance reserve and rail) may be skeleton street, footprint or wall. Door walks that have to reach an exit are exempt. A square-filling layout fails this at 12–16%; the grown towns in the mockups score 0–4%.

## Notes

A random note - the biome can generate topology and render ledges in the game. Feel free to place buildings on elevated surfaces even if the player cannot reach it, but be cognizant of the ledged tiles and make sure a building never overlaps these.  The structure is either on the elevated/depressed ledge, or it’s not - it can’t span the ledge like a porch, that’s not supported.

### Legality grid (layer 1)

`buildable[c]` is true when: `depth.floor[c] == 0` (land), no `LIQUIDS` gid on any ground layer, `objects[c] == 0` (ledge/cliff/pond art, trees), `ground-decor[c] == 0` (stairs), `reserved[c] == 0` (world road keep-clear), `zone[c] == 0` (airfield paving). This is `openings.buildable` plus `reserved` and `zone`, computed once per area into a `Uint8Array`. `levelOf[c] = depth.level[c]`. Every multi-cell test (sprite, wall run, patch, prop) is "all cells buildable AND all cells one level", implemented as a summed-area table over `buildable` plus a min/max-level check, so a W×H query is O(1) and the scorer can afford hundreds of candidates. Foundations are already same-level squares by construction (`openings.ts`), so the level check only matters for lots and roads that leave a foundation.

## Playability

The map generation system is artistic. There’s a balance between maintainable code with clever algorithms (and importing content dynamically from the yaml file), and playability and visual output. Our end goal is a playable and visually appealing map. We want to render the towns and add as much content to make the game visually interesting.. and we want to keep in mind the navigability and player walking paths so they can actually reach places and move between buildings . For example, we wouldn’t want the player to have to wind through a maze of walls/fences.

The navigabiltiy should be too complex,  and the building placement spawning should handle most of this, making the area compact and populated when necessary. The main concern will be walls and alleyways, make sure it’s not too hard to get too (but of course we can spawn rare hard-to-find areas for discoverability). There are many layers to this, so we’ll try to add as much logic to the yaml when possible and then update the  map gen code as fallback when necessary.

Another high-level theme of game development is NOISE vs SIGNAL on a map. We show blank and open areas that encourage the player to walk towards them. And on the opposite, we show busy and cluttered noise areas for places the player doesn’t need to walk. Of course, we can hide chests and actually use busy areas, but I was thinking this could be a general rule for world object/prop placement. On roads and in front of buildings, we can keep them more open so it’s a signal for the player to traverse there. And then for alley ways and other non essential areas if can have more clutter and objects  (e.g junkyard). 

Note, I’ve already built out the biomes for this game, which have ground terrain, objects like trees, and decor like bushes, pebbles, rocks, etc. For this task, we’re only worried about the more man-made structures and objects, or objects that are not already placed by the biome.

Some games have full roads connecting all towns and areas - but this game does not.  The areas across the world are not connected by roads - so there’s no need to link them. Each area is standalone. The wilderness separates each area. 

### Verification (layer 9) — what the generator must prove, every run

1. **Structures-aware reachability.** `lib/reach.ts:blockedOf` currently ignores the `structures` layer; it must treat any gid whose sheet `solid` is `true` or a full-cell box as blocked (buildings, wall runs) and any `y > 0` walk-behind box as *walkable* (roof rows, wall tops). Flood from the area spawn: every door `front`, every gate mouth, every interactable and the area's exits must be reached; cuttable chain-link counts as passable for the "with tool" flood and blocked for the "without tool" flood, and the "without" flood must still reach every door and exit.
2. **No sprite over a ledge/stair/water** and **one level per sprite** — assert over `StructureRecord[]`.
3. **Occlusion rule** — for every pair of buildings, `spriteA ⊕ 1 north` ∩ `spriteB` = ∅.
4. **Walk gap** — no two footprints closer than `g` on E/W/S sides (a 1-tile player can always pass).
5. **Walls are simple curves** — every wall cell has degree ≤ 2 in the wall mask, no 2×2 block; every enclosure has ≥ 1 gate or is wholly cuttable.
6. **Signal sanity** — mean clutter density on `road ∪ front` cells < half the density on alley cells (catches a mis-tagged family).
7. **Budget report** — `stats`: placed/unplaced per slot, footprint coverage vs `density`, road tiles, wall cells, props per family, chest count (the loot-table cross-check the game's unit tests already want).
8. **Organic edge** — on foundations of 32+ tiles, fewer than 6% of the outer 3-tile band is skeleton street, footprint or wall (see *Settlement envelope*).

Determinism contract: each layer is a pure function of `(WORLD_SEED, area.id, inputs from earlier layers)` through `seeded(scope)` and `hashAt(salt, x, y)`; no layer draws from another layer's scope. Re-running produces byte-identical maps, and changing the props layer cannot move a building.

### Implementation order (small, verifiable steps)

1. `legal.ts` + the `StructureRecord`/mask changes to `canvas.ts`; fix `reach.ts` for structures. Flip nothing yet; verify passes as before.
2. `layout.ts` with `layout: null` derivation; add the `layout` field, slot `weight/max/role`, and the `signal` tag to `_common.yaml` and the content test.
3. `envelope.ts` (field + `uLocal`), then `skeleton.ts` (streets grown inside the envelope) + `buildings-place.ts`; wire `BUILDING_SLOTS` into `CONTENT[id].buildings` (the adapter from `BuildingSlot.candidates` to the stamper is the missing piece today); remove the throw. Render with `scripts/render-areas.ts` and eyeball a suburb, a cabin and a military base.
4. `lots.ts`, `walls.ts`, `wall-autotile.ts` (port), gates + navigability guarantee.
5. `roads.ts` on top of `paths.ts`; set `FEATURES.areaPaths = true`.
6. `patches.ts` (port of the overlay shaper).
7. `props.ts` with the signal field and `at:` sites; relax the verify rule for recorded objects.
8. Verify layer, stats, then tune `layout` values per area in YAML rather than in code.
9. Landmark + vista + sightline reservations (layer 3 additions), no-identical-neighbour and setback jitter in the scorer; condition pass (decay, fire).
10. Desire paths and the loop/dead-end fix; two-exits rule for big enclosures (layer 5 addition).
11. Reclaim pass, then story props (traffic, secret pocket, breadcrumbs); difficulty knobs last, since every map is `moderate` today.
12. Zone tag layer and its chunk/manifest output; verify items 9–16.

## Additions: organic polish and playability

*Agreed after the mockup review, 2026-10-15.* Each item reuses masks, sheets and props the pipeline above already has, and each draws from its own `seeded(`${area.id}:<name>`)` scope, so none of them can move a building placed by an earlier layer. Pipeline rows 3b, 6b, 7b, 8a and 9b in the table at the top show where they run; the YAML knobs live in the area's `layout` block and default by area group when `null`.

```yaml
# content/data/world/areas/_common.yaml (additive, inside `layout`; null = group default)
layout:
  landmark: null        # building id to use as the landmark; null = slot with `landmark: true`, else derived (below)
  decay:  { strength: 0.5, pool: [abandoned-1, abandoned-2, mossy-1, mossy-2, damaged] }
  fire:   { chance: 0.35, radius: [5, 9] }       # chance of one fire cluster per settlement cluster
  traffic:{ jam: [3, 8], roadblocks: [0, 2], vehicles: { car-wreck-sedan: 3, car-wreck-pickup: 2, box-truck: 1 } }
  secret: { types: { metal_crate: 2, supply_crate_stack: 1 }, count: [2, 3] }
# per building slot (additive): landmark: true
```

### Organic look

**Decay gradient** (layer 3b). After placement, each building may swap its `condition` for another variant of the **same model, facing and height**, and only if that variant has the same `size` and `footprint` in the sheet. Nothing moves, and hitboxes, lots and walls stay valid. Decay score per building: `d = strength × smoothstep(0.3, 1.0, E(c)) + 0.35 × (fbm(seed:decay, x, y, 14) − 0.5)`, where `c` is the footprint centre. That gives a clean core, a run-down fringe and patches of rot anywhere. `d < 0.25` keeps the slot's rolled condition. Above that, the building takes the `pool` entry at index `floor((d − 0.25) / 0.75 × pool.length)`. If the slot's YAML lists several conditions, the pool is filtered to those, so an author can still pin a building to `intact`. `fortified-*` conditions are never decay targets; they're a story choice, set by the slot or the difficulty knob.

**Fire clusters** (layer 3b, after decay). With `fire.chance` per settlement cluster, pick one seed building, weighted toward `0.4 < E < 0.9`, so fires sit between the core and the edge. Every building whose footprint lies within `radius` tiles of the seed's centre becomes `burnt`, or `collapsed` with p = 0.3 when within half the radius, again only if a same-size variant exists. Burnt and collapsed variants may lose their door (`door: null` in the sheet). The record then drops its door and `front`, and verify item 1 simply has one fewer door to reach. Ground dressing: an `ash` patch blob centred on the seed (layer 7 shaper, rect class), plus `scorch-mark` decals on 15% of open cells in the radius (`decals.yaml` already has `scorch-mark`).

**Nature reclaiming the edge** (layer 7b). *Why this is needed:* biome-to-biome edges already blend (`lib/props/place.ts` fades neighbouring biome props over `PROPS.blendWidth = 8`). But `lib/props/index.ts` reserves the **whole foundation square** for the forest and the scatter pass. With the envelope, that leaves bare ground between the ragged town edge and the square, and trees that stop in a straight line at the square's edge, which is the same straight border the envelope removed. The fix lives in the area layer, because the envelope is only known there:
- Reclaim weight `r(c) = smoothstep(0.85, 1.35, E(c))`: 0 inside town, 1 at the foundation edge.
- For each buildable foundation cell outside every `solid`, `front`, `visual`, road, lane, wall and gate: place the biome's own forest species and scatter objects from its YAML (`forest.species`, `props[]`), at density `forestDensity(nearest cell outside the foundation) × r(c)`. `buildForest` already returns `forest.density`, so the wilderness continues into the square without a seam. Walk-through ground cover (bushes, tall grass) uses `1.6 ×` that density.
- Blocking objects go through the same route check as props (layer 8 rule 3), so reclaim can never cut off a door, gate or exit.
- Fringe weathering inside town: road cells get `asphalt-crack`, `moss-patch` or `leaf-litter` decals with chance `0.12 × (1 − uLocal/u)`. Wall cells raise their `walls_overgrown_N` chance by `0.4 × (1 − uLocal/u)`.
- Lot interiors of buildings whose decay put them in the second half of the pool, or that are burnt, get ground cover at `0.5 × r`-equivalent density, so abandoned yards read as overgrown.

**No identical neighbours** (layer 3 scorer). New term `− 1.2 × same(c)`, where `same` counts already-placed buildings within `2g + 4` tiles that share the candidate's **model id** (1.0 each) or only its **colour family** (0.5 each; the model id minus its last token, e.g. `homes-box-*`). When the slot's pick list has alternatives, the variant roll is redone per placement attempt with the same penalty, so rows alternate models instead of repeating the first roll.

**Setback jitter** (layer 3 candidates). Lane-aligned candidates get `y −= j` (or `x ±= j` for E/W facings), with `j = floor(hashAt(seed:setback, x, laneId) × 2)`, so 0 or 1 tile. The lane stays where it is; only the building's distance from it varies. `front` still has to touch the lane or a walk, so a set-back building gets a 1-tile longer walk.

**Desire paths** (layer 6b). Candidate pairs are door fronts, gate mouths and exits in the same cluster with straight distance ≤ 20. For each pair, compare the routed road/walk distance `D_road` with a route over open ground (`cost 1`, lots `2`, everything blocked as usual) `D_open`. If `D_open < 0.65 × D_road`, paint the open route as `dirt-path` width 1, dropping 25% of the cells in its first and last 3 tiles so it fades in and out. At most `1 + clusters` per area, in order of biggest saving. Skipped when `uLocal ≥ 0.85` on most of the route, because sidewalks already serve the core.

**Apocalypse traffic** (layer 8a). An evacuation jam on the street that leads to the **secondary exit** if one exists, otherwise on the trunk **beyond the vista band**:
- `jam` vehicles from `traffic.vehicles` (filtered by area group, e.g. `ambulance` for hospital, `police-cruiser` for downtown), placed nose-to-tail 1–3 tiles apart and oriented along the road. The queue is densest at the exit end and thins toward the core.
- Traffic is the one prop class allowed **on road cells**, under a width guard: at every jam cell the road keeps ≥ 2 contiguous passable tiles across. The route check still applies.
- `roadblocks` places `jersey-barrier` / `road-barricade` runs across side-street mouths, leaving a 1-tile gap, or no gap if the barricade is a breakable interactable.
- `tyre-skid` and `oil-stain` decals around the jam.

### Playability

**One landmark per area** (layer 3, Step C). The landmark is the slot flagged `landmark: true` or named by `layout.landmark`. Otherwise it's derived: the slot whose first variant has the greatest `h`, ties broken by footprint area, with a bonus for these families: `churches-*`, `silos-water-tank`, `radio-*`, `broadcast-transmitter-hall`, `firestations-*`. It's placed first, at the main cluster's attractor, with the skyline bonus doubled. **Sightline:** from the arrival point (where the trunk enters the envelope), trace a 3-wide corridor to the landmark's sprite centre. Corridor cells become `sightline` reserved for every *other* building sprite and for reclaim trees. Low props, roads and walls under 1 tile are allowed. If the landmark has no clear corridor from any legal spot, it takes the best-scoring spot and the shortfall is reported in `stats`.

**Arrival vista** (layers 2–8). `vista` = trunk cells from the arrival point inward for `10 + 4 × u` tiles, widened by 2 on each side. Inside it: no clutter or traffic props, no buildings with `h ≥ 2` whose sprite comes within 2 tiles, and the signal field is forced to 1. The town opens up as the player walks in.

**Loops, not dead ends** (layer 6b). Two checks:
1. *Street graph:* street segments are edges and their junctions and ends are nodes. If there are ≥ 3 segments and the graph has no cycle, route one connecting alley (width 2, `gravel-path` or the walk material) between the two closest dead-end street ends, using the layer 6 router.
2. *Walkable dead ends:* on the walkable mask inside the envelope, downsample to 2×2 cells and repeatedly prune degree-1 nodes. Pruned chains longer than 6 tiles are dead-end corridors. Yards behind a gate and the secret pocket are exempt. For each one, if a wall or fence cell or a prop separates its tip from another reached region by ≤ 2 tiles, turn that cell into a gate (wall) or remove the prop. Otherwise leave it and report it in `stats`.

**Two ways out of big enclosures** (layer 5 addition). An enclosure with ≥ 60 interior tiles, or a perimeter ≥ 28, must have ≥ 2 exits on different non-north runs. The second exit is a normal gate (p = 0.6) or a breakable section (a cuttable chain-link segment, or a breakable barricade interactable). This replaces the flat 35% second-gate roll for big enclosures; small ones keep it.

**Exactly one secret pocket per area** (layer 8a). Choose the enclosure with the lowest mean signal that is farthest (walking distance) from the arrival point and not in the sightline or vista. If none qualifies, create a 4×4 to 6×5 pen in the lowest-signal open spot of the envelope fringe. Make its **only** access soft: replace its gates with one cuttable `metal_fence_*` segment or one breakable barricade interactable. Fill it with `secret.count` containers from `secret.types` (the area's higher-tier loot tables), placed with the normal prop rules. Hard guarantee: reachable in the with-tool flood, unreachable in the without-tool flood, and it contains no building door.

**Loot breadcrumbs** (layer 8a, after the pocket). Route from the main-road cell nearest the pocket to its access point. Along the route, at spacing 4–6 tiles, place 2–4 low-value containers (`cardboard_box_pile`, `wooden_crate`, `wooden_barrel`) at wall sites flush beside the route, never on it. They pass the normal fit rules. If the route is shorter than 8 tiles, place one breadcrumb at the alley mouth only.

**Difficulty knobs** (layers 3b, 5, 8, 8a). Read `difficulty` from `content/data/maps/overworld.yaml` (the generator does not read it yet; today every map is `moderate`, so this is a hook until values vary):

| difficulty | loot groups | barricades/roadblocks | fortified share of eligible slots | breakable second exits |
|---|---|---|---|---|
| easy | ×1.3 | ×0.5 | 0 | 0.3 |
| moderate | ×1.0 | ×1.0 | 0.1 | 0.4 |
| hard | ×0.8 | ×1.5 | 0.25 | 0.55 |
| deadly | ×0.6 | ×2.0 | 0.4 | 0.7 |

The secret pocket stays exactly one at every difficulty; only its container count follows the loot multiplier (minimum 1).

### Small outputs for other systems

**Zone tag layer** (layer 9b). A per-tile `Uint8` enum computed from masks that already exist, assigned in priority order:

| value | zone | rule |
|---|---|---|
| 6 | secret | inside the secret pocket |
| 7 | vista | `vista` mask |
| 3 | street | road or walk cell |
| 5 | yard | enclosure interior or lot cell (not road) |
| 4 | alley | walkable, inside the envelope, signal < 0.3, with a footprint or wall within 3 tiles |
| 1 | core | inside the envelope, `uLocal ≥ 0.6 u` |
| 2 | fringe | inside the envelope, otherwise |
| 0 | wild | everything else |

Written per area as `zones: { legend, rle }` on the area `GameMap`, and per overworld chunk as a non-rendered `zones` RLE beside `layers` (the same `[value, run, …]` encoding), so `MapSystem` ignores it until a consumer reads it. Uses: zombie spawn tables prefer `alley` and `fringe`, ambience and music can shift in `core`, loot balancing can count containers per zone, and the minimap can tint `secret` once found. `verify-maps.ts` extends the chunk-equals-area check to this field.

### Verification additions

9. **Landmark** — exactly one landmark per area with ≥ 2 buildings, and its sightline corridor holds no other building sprite.
10. **Loops** — a street graph with ≥ 3 segments has ≥ 1 cycle, and unexempted walkable dead-end corridors longer than 6 tiles are reported (warning, not failure).
11. **Big enclosures** — every enclosure with ≥ 60 interior tiles or a perimeter ≥ 28 has ≥ 2 exits.
12. **Secret pocket** — exactly one per area; reached by the with-tool flood, not by the without-tool flood; no door inside.
13. **Vista** — no clutter or traffic props in `vista`, and no `h ≥ 2` sprite within 2 tiles of it.
14. **Traffic width** — every jam cell keeps ≥ 2 contiguous passable tiles across its road.
15. **Condition swaps** — every swapped variant has the same `size` and `footprint` as the variant it replaced.
16. **Zones** — every envelope cell has a non-zero zone, and chunk `zones` equal the area maps' `zones` pasted over the world.

