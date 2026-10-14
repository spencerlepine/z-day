// The ground: base, perimeter, border, overlays, rail, paths, structure ground.

import { Material } from '../tiles.mjs';
import { BorderKind, Flora, ObjectRole, Region, TreeSize } from '../vocabulary.mjs';
import { gamePlayerBox } from './game.mjs';

// Layer 1 — the grass shell around the room.
//
// The base fill is NOT the whole rectangle. It is the wall ring plus a noisy
// band of grass `outerMargin` tiles wide outside it; everything past that is
// left empty (gid 0). Filling the rectangle made every room read as a solid
// green square on the world minimap, so neighbouring rooms whose bounding
// boxes overlap painted over each other. An outlined shell keeps the corners
// transparent, so only the actual room silhouettes can ever overlap.
//
// The margin still has to be wide enough that the player, standing against the
// inside of the wall with the camera looking past it, never sees the edge of the
// fill — that is what the unconditional rectangle fill used to guarantee. Keep
// `outerMargin` above roughly half a viewport in tiles.
export const groundBase = {
  // Tiles of grass kept outside the ring, at least — `chunkShellMargin` grows it to what the
  // largest view needs (`border.forest.view`).
  outerMargin: 10,
  // Ragged outer edge of that band, so the shell is not a clean circle.
  noiseAmplitude: 3,
  noiseFrequency: 0.09,
  noiseOffset: 2300,
};

// Circular perimeter — organic rounded boundary, drawn with real nine-slice wall
// pieces (see `resolveWallGids`). The gid per cell is derived, not configured.
export const perimeter = {
  noiseAmplitude: 3,
  noiseFrequency: 0.12,
  radiusShrink: 0.42,
  // Thickness of the wall ring, in tiles. ONE tile now that the ring is drawn with
  // real wall art: each piece already blocks only the strip its rail covers (5px on
  // the sides, 6px at the base of a top run), so a single course is impassable while
  // reading as a wall rather than as a 3-deep block of stone.
  thickness: 1,
};

// What closes each chunk in: `BorderKind.FOREST` (the default) or `BorderKind.WALL`, overridden per
// room by its own `border`. Either way the ring above is the playable area's edge — `computeInterior`
// reads it — and only what is drawn along it differs:
//
//  - WALL draws the ring itself, one course of the `walls` autotile, at `perimeter.radiusShrink`.
//  - FOREST clears the ring and packs tree clusters into the band outside it (`placeForestBorder`),
//    so the ground and the trees run on past the playable edge instead of stopping at a wall.
//
// Walled compounds INSIDE a town (`wallCompounds`) are a separate thing and stay whatever this says.
export const border = {
  default: BorderKind.FOREST,
  // A FOREST border's perimeter is cut into RUNS by bearing round the ring — `areaTypes[*].border.runs`:
  // `length` tiles of the ring each (a hashed span), each a `weights` roll of `trees` (the band alone) or
  // one of these — so the edge the player walks along changes every few tiles and never reads as one line.
  // A run of `pieces` (catalogue objects or `CONFIG.props` props whose names match) packs the band's first
  // `depth` tiles (a hashed `min`–`max`, so it bumps in and out) before the trees fill the rest round it;
  // `wall` keeps the ring's own cells there as a run of the `walls` autotile, in the chunk's wall material
  // (`skinWalls`). Either way the trees stand behind and the leak test and its caps hold it shut.
  runs: {
    boulders: { pieces: /^(rock-(large|cluster-[23])|rock-mossy-(large|cluster-2)|log-horizontal)-/, depth: { min: 1, max: 2 } },
    // Logs, not the broadcast station's `log-periodic-antenna` (`broadcast-yard-props`).
    deadwood: { pieces: /^(swamp|oak|hemlock|fir)-tree-(medium|large)-dead|-stump-small$|^log-(?!periodic)/, depth: { min: 1, max: 3 } },
    junk: { pieces: /^(scrap-pile|tire-pile-[23]|trash-bag-pile|oil-drum-rusty-cluster)-/, depth: { min: 1, max: 2 } },
    barriers: { pieces: /^(jersey-barrier|road-barricade)-(horizontal|vertical)/, depth: { min: 1, max: 1 } },
    containers: { pieces: /^shipping-container-/, depth: { min: 2, max: 3 } },
    wall: { wall: true },
  },
  forest: {
    // Tiles of band outside the ring that a FOOTPRINT may stand in (1 = the ring's own cells).
    // Crowns may hang past it, or over the playable edge. About 5 already seals — a whole cluster in
    // every lattice column, on every side, over the ring's staircase; 8 makes it read as a forest.
    depth: 8,
    // Tiles of ground every REACHABLE cell must have around it, so the camera never shows the void
    // past the map: half the largest view `ViewportSystem` allows (32×18 tiles — `capVisible` holds
    // it on any canvas up to its MAX_SCALE) plus one for the cell the player stands part-way into,
    // the camera's 4 px lag and its 3 px shake. The camera does not clamp to the map. Every
    // chunk's map, a wall chunk's too, is sized from its ring to hold this (`chunkMapSize`) and its grass shell grown to
    // match (`chunkShellMargin`); `verify-maps.mjs` asserts it on every reachable cell.
    view: { x: 17, y: 10 },
    // Tiles past the ring a reachable pocket of the band can reach (a crown gap open to the
    // playable side), counted on top of `view`.
    pocketSlack: 3,
    // The player's collider, in px — the game's own (`gamePlayerBox`, 14×10). Two side-by-side clusters
    // must leave a slot NARROWER than `w` between their boxes, or the band has a seam you can walk
    // through (see `BORDER_LATTICE`), and the closure check (`borderLeakTest`) floods with a box this size.
    player: gamePlayerBox(),
    // The sealing lattice: columns `columnWidth` tiles wide (a cluster's width), each a stack of
    // clusters cut by `bands` (heights, repeating down the column, each holding a cluster exactly
    // that tall), every odd column shifted `shift` rows down. Per region, with the `families` that
    // grow in it. Bands of 3 and 4 only: a 5-tall cluster's three crown rows leave a gap no
    // neighbour can bridge. `shift` must put a neighbour's box beside every gap in a column — 1 or
    // 2 for `[3]`, 2 for `[3, 4]`.
    //
    // The lattice's phase is the world's, not the ring's, so where a band would put a footprint on
    // the playable side the cluster is dropped and the forest's inner edge is left ragged. `edge`
    // dresses those cells: single trees and bushes (`ObjectRole.TREE` and bushes from
    // `SCATTER`; a single tree may be a pair) of those family weights, at `edgeChance` per free band
    // cell, sized by `sizeByDepth`. Not part of the seal — the lattice is shut without them.
    // The lattice stands only in the band's first `sizeByDepth.seal` tiles; past them, see below.
    columnWidth: 2,
    regions: {
      // Against the 14 px-wide player every cluster qualifies for both column kinds; the clusters' boxes are
      // padded so the crown gaps shut to its 10 px height — see "Forest borders" in the README.
      [Region.FOREST]: {
        bands: [3, 4], shift: 2, families: { [Flora.FIR]: 2, [Flora.HEMLOCK]: 1 },
        edge: { [Flora.FIR]: 2, [Flora.HEMLOCK]: 2, [Flora.BUSH]: 1 },
      },
      [Region.DOWNTOWN]: {
        bands: [3, 4], shift: 2, families: { [Flora.OAK]: 1, [Flora.PRUNUS]: 1 },
        edge: { [Flora.OAK]: 2, [Flora.PRUNUS]: 2, [Flora.BUSH]: 1 },
      },
      [Region.SWAMP]: {
        bands: [3, 4], shift: 2, families: { [Flora.HEMLOCK]: 1, [Flora.OAK]: 1 },
        edge: { [Flora.HEMLOCK]: 1, [Flora.OAK]: 1, [Flora.BUSH]: 2 },
      },
    },
    edgeChance: 0.9,
    // Trees grow bigger the deeper into the forest they stand (`lib/forest-depth.mjs`). A foot's depth
    // is how many tiles in from the edge the player walks along it is: `distOut` in this band (1 = the
    // ring's cells), the distance from walkable ground in a grove. Sizes are weighted `near` at depth 1,
    // easing to `far` at `full` tiles and past; those weights size the edge dressing, the openings'
    // dressing and the DEEP FILL. The sealing lattice (whose sizes are its `bands`, never large) stands
    // only in the first `seal` tiles — about 5 seal alone — (a grove's first `groveSeal`: its edge is
    // ragged along a winding trail, and verify's pixel flood finds a way through 5) and past them the deep fill packs clusters,
    // trios, pairs and singles of the lattice's `families`, bottom row first, trying a cluster before a
    // pair or single at `clusterShare` of feet and falling back to smaller sizes where one won't fit.
    sizeByDepth: {
      seal: 5,
      groveSeal: 8,
      full: 8,
      // A little large at the edge too: the edge dressing is what covers the openings' flanks
      // (verify's 5-tile opening width), and small trees cover fewer cells.
      near: { [TreeSize.SMALL]: 2, [TreeSize.MEDIUM]: 3, [TreeSize.LARGE]: 1 },
      far: { [TreeSize.SMALL]: 0, [TreeSize.MEDIUM]: 1, [TreeSize.LARGE]: 4 },
      clusterShare: 0.85,
    },
    // Caps (`capBorderLeaks`). The lattice's rows are walls north–south — side by side, two clusters' boxes
    // leave ≤ 12 px, under the player's 14 — but the crown rows between two rows run east–west, and no
    // tree closes one: a cluster's box is 21 px of its 32 px foot, so any two on the 16 px grid leave a gap
    // of 11 px or more, over the player's 10. So wherever the leak test gets out, the first cluster whose
    // cells its route crosses is swapped for a CAP — deadfall: a stack of logs and boulders down one of its
    // columns, crown row to foot, and one more at the foot of the other — from 1-wide pieces of `families`
    // whose boxes reach within `maxInset` px of their cells' top and bottom, so stacked they leave ≤ 8 px.
    // A cap goes `from` tiles into the band or deeper where one will do (`min`–`max`, hashed per route, so
    // the caps down a side don't line up), and the edge the player walks along stays trees: only the pocket
    // under its crowns is open. A grove (`placeGroves`) is capped the same way wherever the box gets more than
    // `groveReach` tiles into it; and the band wherever the box stands `canopy` tiles deep under the trees —
    // objects on every cell that near — which `verify-maps.mjs` asserts of every map. Up to `rounds` a chunk.
    cap: { families: { [Flora.LOG]: 1, [Flora.ROCK]: 2 }, maxInset: { top: 5, bottom: 3 }, from: { min: 2, max: 3 }, groveReach: 2, canopy: 2, rounds: 400 },
    // Inside the ring, tiles of bare ground (no dirt, gravel or water) kept along the forest's edge,
    // so no pond can touch the forest floor the clusters stand on.
    clearInside: 2,
    // A link is an OPENING (`planOpenings`): a straight corridor `width` tiles across (3-5), cut through
    // the band from the playable edge out to the map's edge on the side facing the neighbour, with a
    // trail down it, and an invisible `type` rectangle across it — the transition.
    opening: {
      type: 'area_exit',
      width: 4,
      // Tiles of forest kept between two openings' corridors, anywhere along them.
      spacing: 6,
      // Bearings tried, in degrees off the one straight at the neighbour, until one fits (clear of the
      // other openings and of water, and leaving the border shut). A bearing picks the side — the
      // nearest of the four — and where along it the corridor runs.
      sweep: [0, 10, -10, 20, -20, 30, -30, 40, -40, 50, -50, 60, -60, 75, -75, 90, -90],
      // The trigger: `depth` tiles thick, `inset` tiles out past the corridor's mouth (its first row
      // clear of the playable area in every lane). It spans the corridor, plus up to `flank` tiles
      // into the trees either side — the first of these that leaves the border shut, since a cut
      // through the lattice can leave a crown pocket running alongside it. Overlapping a tree is
      // harmless; the player only ever touches the part they can stand in.
      // `inset` is the least; each trigger stands as far out as `far` tiles at most, where the ground still reaches
      // a view (and `slack`) beyond it, the corridor is dry and the border stays shut — so a player walks the trail
      // as far toward the next chunk as the map's ground allows — and a player coming in lands `landing` tiles
      // short of that chunk's trigger, so the two ends of a link are as close as they can be.
      trigger: { inset: 2, far: 12, landing: 2, slack: 1, depth: 2, flank: [0, 1, 2, 3] },
      // Tiles inside the playable edge, on the trail, that a player coming in lands on.
      arrival: 2,
      // Lanes of the corridor kept clear, from its first: the trail's and a strip beside it — the gap's
      // visible width. Trees may stand in the rest (`openingAt`'s `beside`).
      clear: 3,
      // The trail: `width` lanes down the corridor (its middle north and south, its north lanes east
      // and west — see `openingAt`), from `inward` tiles inside the playable
      // edge out to the end of the ground (never over water): a rutted dirt road, gravel in a desert.
      path: { width: 3, inward: 7, material: Material.DIRT_ROAD, desertMaterial: Material.GRAVEL },
      // What a link is (`linkStyle`, hashed from the two chunks, so both ends match; a chunk's own `ground.trail`
      // makes it a trail): a `trail` laid in one of `styles`, a plain `gap` — the corridor and its trigger on the
      // ground as it is — or a `ledge` (`ledge`, lib/link-ledge.mjs), its other end a gap.
      kinds: { trail: 1, gap: 1, ledge: 1 },
      // A trail's material. `curve`: a trail that wanders (`lead`, `link`); the others run straight.
      salt: 7300,
      styles: [
        { name: 'dirt', material: Material.DIRT_ROAD, curve: true, weight: 2 },
        { name: 'gravel', material: Material.GRAVEL_PATH, curve: true, weight: 3 },
        { name: 'road', material: Material.PAVED_ROAD, curve: false, weight: 3 },
        { name: 'rail', material: Material.RAIL_ROAD, curve: false, weight: 2 },
      ],
      // The trail carried on inside the ring past `path.inward` (`planLeadIn`): `length` tiles, and for a curving
      // style a sine of `amplitude` tiles either side and `period` tiles long, eased in over `ramp` tiles.
      lead: { salt: 7400, length: { min: 10, max: 22 }, amplitude: { min: 2, max: 4.5 }, period: { min: 14, max: 24 }, ramp: 5 },
      // The link's path across the gap on the world map (lib/world-links.mjs): a curving style bows out of each trail
      // end by `reach` tiles (at most, at least) and sways `wander` tiles on `bends` waves.
      link: { salt: 7500, reach: { min: 3, max: 16 }, wander: 2.5, bends: 1.5 },
      // A ledge link's plateau (`placePlateaus`'s `pin`, keys as `CONFIG.plateaus.areas`): one or two levels, no hole
      // or cliff, at the ring's edge facing the neighbour, its stair climbing away from the edge. Its trigger is a 2x2
      // across the top's outer end; a player coming in lands `landing` tiles clear of it, on the top.
      ledge: {
        salt: 7600,
        landing: 2,
        plateau: {
          count: { min: 1, max: 1 },
          size: { w: { min: 10, max: 14 }, h: { min: 9, max: 12 } }, parts: { min: 1, max: 1 }, cutChance: 0.4,
          levels: { 1: 3, 2: 1 }, holeChance: 0, holeDepth: { 1: 1 },
          // Grass only: the band's ground (`planBorderGround`) runs right up to it.
          stairs: { length: { min: 2, max: 3 } }, stairStyle: { dirt: 2, log: 1, stone: 1 }, overgrownChance: 0.4,
        },
      },
      // The flanks' dressing (`dressOpenings`): trees and bushes on every free cell within `reach`
      // tiles of a corridor, so the cut reads `width` wide however many lattice clusters it took out.
      dressing: { reach: 4 },
    },
  },
};

// Texture for the full ground tiles. Each material sheet carries four variants of its CENTER tile
// (row 3, drawn by .claude/tools/art/world/terrain/ground — .claude/tools/art/world/terrain/paths for dirt-road), and every CENTER cell on a chunk's ground layers is
// swapped for one of them — or left plain — by `weights`: [plain, variant 1, 2, 3, 4]. Chosen by a
// hash of the world tile at build time, never at runtime, and LAST of all the passes, so nothing
// that reads a tile as "full dirt" or "full grass" ever sees a variant. Edges are never varied.
export const groundVariants = {
  // Water's variants #3 and #4 ANIMATE — their frames ship on a separate sheet, played at runtime
  // by TileCullingSystem; the map only stores the frame-0 gid, the same as for a still variant.
  materials: [Material.GRASS, Material.DIRT, Material.GRAVEL, Material.SAND, Material.FOREST_FLOOR, Material.WATER, Material.SIDEWALK, Material.DIRT_ROAD, Material.DEAD_GRASS, Material.BOG, Material.SWAMP_WATER, Material.CONCRETE_FLOOR, Material.METAL_GRATE, Material.ROCK, Material.SNOW, Material.ASH,
    Material.DIRT_PATH, Material.GRAVEL_PATH, Material.PAVED_ROAD, Material.RAIL_ROAD, Material.CROP_ROWS, Material.CROP_ROWS_DEAD],
  weights: [0.20, 0.30, 0.166, 0.20, 0.134],
  salt: 8800,
  // Directional variants, by variant number (1-4): dirt-road's #1 is ruts running N/S, #2 E/W. A
  // roll for either lays the one along the road (see `roadHeading` in room.mjs), plain at a junction.
  headings: { [Material.DIRT_ROAD]: { ns: 1, ew: 2 } },
};

// Layer 2 — dirt / gravel / water blobs and paths.
export const groundOverlay = {
  // Organic blotches, per material. `frequency` is the noise scale (smaller =
  // larger, smoother patches) and `threshold` the fraction of the noise range
  // that becomes material (higher = more coverage).
  patches: [
    // Thresholds are calibrated for the TWO-octave `groundNoise`, whose values
    // cluster nearer 0.5 than a single octave's — retune them if the octave
    // weighting changes, or coverage collapses.
    { material: Material.DIRT, frequency: 0.10, threshold: 0.44, noiseOffset: 300 },
    { material: Material.GRAVEL, frequency: 0.12, threshold: 0.36, noiseOffset: 700 },
    { material: Material.WATER, frequency: 0.05, threshold: 0.31, noiseOffset: 1100 },
  ],
  // Blobs smaller than this are erased rather than drawn. A 1-2 tile speckle
  // reads as noise, not as terrain, and rounding it produces mush.
  minFeatureSize: 6,
  // Narrowest a patch or path may be, in tiles. Must be >= 2: a 1-tile-wide
  // run is a "peninsula" that needs ragged edges on two OPPOSITE sides at once,
  // which no tile in the 15-tile sheet has, so it can only be drawn with a hard
  // seam down one bank. `enforceMinThickness` erases anything narrower.
  minThickness: 2,
  // Boundary roughening. Long axis-aligned edges are the tell-tale of a noise
  // threshold on a square grid (and of the square path brush); this perturbs the
  // outline with a high-frequency noise so it wobbles instead. Higher amplitude =
  // more wobble; frequency is the noise scale, and should stay high so the
  // wobble is per-tile rather than a slow bulge.
  edgeJitter: { amplitude: 0.5, frequency: 0.65, noiseOffset: 1900 },
  // Passes of the round/thicken cleanup. Each pass shaves protruding knobs and
  // fills single-tile notches, so more passes = rounder but smaller blobs.
  smoothPasses: 3,
  // Curvature smoothing (a 3×3 majority filter) — the main roundness control.
  // Each pass chamfers convex corners and fills concave dents while leaving
  // straight edges put, so more passes = rounder outlines at roughly constant
  // area. `threshold` is how many of the 9 neighbours must be material for a cell
  // to stay: 5 rounds aggressively, 6 is gentler.
  curvaturePasses: 4,
  curvatureThreshold: 5,
  // Tiles of grass kept between any two different overlay materials. Must be
  // >= 1: it is what guarantees every transition is material-over-grass, which
  // is what makes two ground layers sufficient.
  materialGap: 1,
  // The building block of every body of water: a `waterMinWidth`² square with its four corner
  // tiles cut off (`roundedStamp`). Every water cell must lie inside a fully-water stamp
  // (`enforceWaterMinWidth`), so a lake is a union of them. That rules out the 1-2 tile spikes and
  // channels a per-axis test lets through — and, because the stamp itself is chamfered, it rules
  // out a SQUARE corner too: at every convex corner one arm steps after a single tile, which the
  // corner and inner-corner tiles draw as a round. A plain square stamp left a right angle
  // wherever two straight shores met. The matching closing (`fillWaterNotches`) uses the same
  // stamp on the grass, so a notch into a lake is rounded the same way. Must be >= 4: at 3 the
  // stamp is a plus sign, whose 1-wide arms the tile sheet cannot draw.
  waterMinWidth: 4,
  // Smallest body of water a chunk keeps, as the side of a square: a pond survives only if it
  // holds one full `waterMinCore`² block of water (`eraseWaterWithoutCore`). Everything smaller
  // — the puddles a noise threshold scatters — goes back to grass, so a town has a few real
  // ponds rather than many specks. Must be >= `waterMinWidth`.
  waterMinCore: 5,
};

// Layer 2, per `Region` — what a region adds to its chunks' ground whatever their area type. A
// region left out adds nothing.
//
//  - `water`: a `WATER_SKINS` material every water cell of the region is drawn with (its chunks'
//    and, by `regionAt`, the world map's gaps) — a look only: every pass still sees `WATER`.
//  - `patches`: noise blobs put AHEAD of the area type's own `ground.patches`, so where one fires it
//    wins. The usual `materialGap` keeps them a tile off every other material.
//  - `floors`: `{ materials, weights }` replacing `structureGround.floorMaterials` / `floorWeights`
//    for the region's compounds, pens and door aprons. Still one material per enclosure.
export const regionGround = {
  [Region.DOWNTOWN]: {
    // Cracked concrete: the poured lots and yards of the industrial side of town.
    floors: { materials: [Material.GRAVEL, Material.CONCRETE_FLOOR, Material.DIRT], weights: [0.4, 0.4, 0.2] },
  },
  [Region.SWAMP]: {
    water: Material.SWAMP_WATER,
    patches: [
      // Bog: the swamp's wet black muck, walkable.
      { material: Material.BOG, frequency: 0.06, threshold: 0.48, noiseOffset: 1700 },
    ],
  },
};

// Paths — walkable routes across the room. How many, and of which material, is the chunk's area
// type's (`areaTypes[area].ground.paths`).
// A railway (`rooms[].rail`, lib/rail.mjs): its ballast bed's width (3, so the track runs down a
// centre column — see .claude/tools/art/world/terrain/paths), how far in from the playable area's edge its
// turn sits, and the salt of the hash that places it.
export const rail = { width: 3, inset: 14, salt: 9100 };
// An airfield's runway (`rooms[].runway`, lib/runway.mjs; `true`, or keys over these): `width` rows of asphalt, at
// least `minLength` long once `endInset` columns are trimmed off each end, its middle row nearest `rowShare` of the
// way down the playable area; the `apron` (`w` x `h`, narrowed to `minW`) on a `taxiway` north of it. `markings`:
// threshold bars `thresholdDepth` columns deep, the centreline's `dash` (cells on / off), a stand every `stands` columns.
export const runway = {
  width: 7, minLength: 36, endInset: 2, rowShare: 0.62, salt: 9300,
  apron: { w: 28, minW: 14, h: 9 }, taxiway: { width: 3, length: 4 },
  markings: { thresholdDepth: 2, dash: { on: 2, off: 2 }, stands: 7 },
  // The broken-up airliner (`placeRunwayWreck`): its sections west to east from `offset` columns east of the runway's
  // centre, `gap` columns apart, each sprite's top row `top` rows below the runway's. Only the wing section: the nose and
  // tail sections' crown rows over their thin bodies put the player 2+ tiles under objects, which `capCanopy` refuses.
  wreck: {
    offset: 4, gap: 1,
    sections: [
      { object: 'airliner-wing-section-horizontal', top: 0 },
    ],
  },
};

// A city's street grid (`rooms[].streets`: `true` or keys over this, lib/streets.mjs): straight `material` roads `width`
// wide across the playable area, laid after the districts, before every other structure. The lines run through the
// districts' lanes (an avenue carries on across the city) and the openings' trails, then every `spacing` tiles from
// them; each line is cut wherever it would cross a structure, a district's block, water or another floor, or come
// within a tile of another material, and only runs of `minRun`+ cells are kept. Its cells are a path (`plan.path`) and
// a street for the street lots, held free of structures until the buildings are down, then open ground for the props.
// `access: true` lays no grid: one road from each opening's trail round to a district gate's lane (WKZD's hill road).
export const streets = { material: Material.PAVED_ROAD, width: 3, spacing: 19, minRun: 8 };

export const paths = {
  // Must stay >= groundOverlay.minThickness. A 1-wide path cannot be ragged on
  // BOTH banks — that needs a tile with two opposite transparent edges, which the
  // 15-tile sheet does not contain — so it would draw with a hard seam down one
  // side. Painting one anyway just gets it erased by enforceMinThickness.
  width: { min: 2, max: 3 },
  curveStrength: 0.3,
  curveSegments: 10,
};

// Layer 2, inside the town — the ground a STRUCTURE lays for itself.
//
// The patches and paths above are noise that knows nothing about the town, and that used to be
// visible: a blob would floor half a compound's courtyard, run straight out through its wall and
// keep going into the field or the next compound. A walled yard only reads as a yard if its
// surface is ITS OWN, so every enclosure is now surfaced from its own footprint and the free-form
// paint is clipped out of that footprint and a band around it. See `planStructureGround`.
export const structureGround = {
  // ONE material per enclosure, never two — a second would put a material boundary INSIDE a
  // courtyard, where there is no room for the grass gap it would need. Gravel is the common case
  // because a walled lot is a paved lot; dirt reads as a pen or a yard nobody surfaced.
  floorMaterials: [Material.GRAVEL, Material.DIRT],
  floorWeights: [0.65, 0.35],

  // Tiles of bare grass kept around a floored footprint, and the entire proof that the grass-gap
  // invariant still holds: inside the band every cell is floor or grass, so a FOREIGN material can
  // only exist outside it, at least `apron + 1` tiles from the nearest floor cell against a
  // `groundOverlay.materialGap` of 1. Must stay >= that gap. 2 matches `wallCompounds.spacing`, so
  // the clean band is exactly the clearance a compound already keeps around itself.
  apron: 2,
  // A pen gets the 1-tile ring it already reserves instead. A pen is 4-6 tiles across, and a
  // 2-tile apron round one would scrub a bigger hole in the ground than the pen covers.
  fenceApron: 1,

  // Worn edge. A courtyard floored to a perfect rectangle reads as a stamp, so cells within
  // `depth` of the footprint's edge are nibbled away wherever a high-frequency noise falls below
  // `chance` — ragged along the inside of the wall, untouched in the middle.
  //
  // Noise rather than `rng()`, so wear is a property of the PLACE: re-rolling one compound's size
  // does not re-roll every other compound's edges with it.
  //
  // Compounds only. A 4-6 tile pen and a 3x2 door apron are at `groundOverlay.minFeatureSize`
  // already, so nibbling one just gets the whole thing erased by the clean-up.
  edgeWear: { chance: 0.33, depth: 2, frequency: 0.6, noiseOffset: 5300 },

  // Chance a building's door gets a patch of ground in front of it — the ground worn by people
  // using the door. Buildings have solid roofs and need no floor of their own; this is the only
  // ground they lay. Skipped where there is floor already (a building in a courtyard needs no
  // apron of its own), and never worn, since 3x2 is exactly `minFeatureSize`.
  doorApronChance: 0.5,
  doorApron: { w: 3, h: 2 },

  // Tiles of margin around the water the structural passes must keep out of. Layer 2 does not
  // exist when a compound picks its spot, so "is this water?" is answered from the biome plan and
  // the patch noise — both pure functions of position — and this is the slack covering the tile or
  // two the clean-up chain moves a water edge. Correctness does not rest on it: a floor forces any
  // water that still lands under a structure back to grass. What it buys is that a lake or a river
  // is never the thing that gets scrubbed.
  //
  // 1, not 2, and the pass itself explains why: the pre-image already covers far more than the
  // finished water does, and each structure keeps its own `spacing` clear of it on top — so the real
  // margin is 3 tiles. At 2 the reserved area grew enough to cost a fifth of the compounds and a
  // third of the buildings their spot.
  waterClearance: 1,
};
