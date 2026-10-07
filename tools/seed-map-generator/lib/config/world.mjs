// `CONFIG.world`, `CONFIG.biome`, `CONFIG.seed` — the world layout, biome and seeding.

import { Material } from '../tiles.mjs';
import { Flora, Footing, ObjectRole, Region, TreeSize } from '../vocabulary.mjs';

// World layout — where each chunk sits on the world map, and how big it is. Layout only: none of
// this changes what is inside a chunk, and nothing at runtime reads it except through
// `globalPosistion` (the world map) and the connection doors it decides.
//
// Coordinates are WORLD TILES, origin top-left, y down — the same space as `globalPosistion`. The
// world map crops to the chunks' bounding box, so the origin itself never shows.
//
// Redesigning the world is an edit here and nothing else: move a region's `center`, give it more
// `radius` or bigger `chunkSize`, retag rooms into it, or draw a barrier between two regions.
// Anything that cannot be satisfied (a region too small for its chunks, a barrier that walls a
// region off completely) throws and names what to change.
export const world = {
  // A region is a group of chunks that sit close together. Its chunks start at random spots
  // within `radius` of `center` and are then pulled in toward `center` until they pack — so the
  // radius is room to start in, not the size of the cluster, which is set by how many chunks it
  // holds and how big they roll. `chunkSize` is that w/h range, and is what makes a region read
  // as big or small on the map. Keep a region's disc on its own side of every barrier.
  regions: {
    [Region.FOREST]: { name: 'Forest', center: { x: 115, y: 110 }, radius: 170, chunkSize: { min: 72, max: 86 } },
    [Region.DOWNTOWN]: { name: 'Downtown', center: { x: 295, y: 110 }, radius: 190, chunkSize: { min: 90, max: 104 } },
    [Region.SWAMP]: { name: 'Swamp', center: { x: 205, y: 300 }, radius: 120, chunkSize: { min: 60, max: 66 } },
  },

  // A barrier is a polyline band of world space, `width` tiles across, that no chunk may sit in
  // and no connection may cross — so the two sides only meet by going around it, through some
  // other region. Purely layout: nothing is drawn in it yet, it reads as open ground on the map.
  barriers: [
    // Forest and Downtown face each other across it; the way between them is south, via the Swamp.
    { name: 'Ridge Mountains', width: 20, points: [{ x: 202, y: -40 }, { x: 205, y: 95 }, { x: 201, y: 215 }] },
  ],

  // Empty tiles kept between two chunks' footprints — the WHOLE footprint, grass margin included.
  // At least 1, or two chunks touch on the map. The inter-region gap is what makes regions read
  // as separate groups rather than one sprawl.
  intraRegionGap: 3,
  interRegionGap: 24,

  // Starting spots sampled per chunk before its region is declared too crowded to fit it.
  placementAttempts: 1500,

  // Fewest links a chunk must hold (`chunkShape`'s `doorCapacity`); sizes below it are re-rolled.
  // At least 2, so a chunk on the spanning tree can always link onward.
  minDoorCapacity: 2,
};

// World biome — terrain that spans the whole world rather than one chunk: lakes, rivers that run
// into them, and forests. Planned once from the seed (`planBiome`) and then QUERIED per world tile,
// so a chunk and the world map ask the same question about the same tile and get the same answer.
//
// Where a feature overlaps a chunk, the chunk takes the tiles that fall in its footprint — water
// into `ground-overlay`, trees onto `objects` — margin included, so the view past the wall carries
// the world on. Everywhere else it is only ever pixels on the world map (`gen-minimap.mjs`, which
// replays this plan), the ground the player can see but never reach. Purely additive scaffolding:
// a new feature kind is a block here plus one branch in `biomeCellAt`.
export const biome = {
  // World tiles of terrain drawn past the outermost chunks, so the map has a rim of land instead
  // of stopping at the last chunk's grass.
  margin: 16,
  // Ground outside the chunks' rings — the world-map gaps AND each chunk's grass margin, so the two
  // meet without a seam — is grass with these patches over it, sampled in world coordinates. Same
  // shape as `groundOverlay.patches`, but sparser: a chunk's patches go through clean-up passes
  // that erase much of what it paints, and these are used raw. Water is left out on purpose — out
  // here it comes from lakes and rivers.
  gapPatches: [
    { material: Material.DIRT, frequency: 0.05, threshold: 0.3, noiseOffset: 4100 },
    { material: Material.GRAVEL, frequency: 0.07, threshold: 0.25, noiseOffset: 4700 },
  ],

  // A lake is a noisy disc. `shapeNoise` is how far its radius wanders (0 = a circle). Its widest
  // possible shore keeps `ringClearance` tiles outside every chunk's border (`borderReach`: the ring,
  // and a forest's band), so a lake can lap into a chunk's grass margin but never reaches the
  // border, let alone across it.
  lakes: { count: 4, radius: { min: 10, max: 18 }, shapeNoise: 0.45, ringClearance: 4, attempts: 400 },

  // A river is a meandering band from a point on the world's rim into a lake — every river ends in
  // one, round-robin over `lakes`. It NEVER crosses a chunk's border: its course is a
  // shortest path (`routeRiver`) over world tiles with every border (`borderReach`), grown by `ringClearance` tiles
  // of bank past the river's own half-width, walled off — so it goes around a town, through the
  // gaps between them, and at most runs past one in its grass margin. That path is only the
  // backbone: a shortest path on a tile grid is long straight and 45° runs, so `snake` (below)
  // is what makes it wind. `meander` is how much a noise cost field (sampled at
  // `meanderFrequency`) bends the backbone itself; `controlSpacing` is the tiles between the
  // points it is thinned to before it is smoothed into a curve.
  //
  // `fordWidth` is for the water still inside a chunk — its own patches, and a lake lapping in —
  // which is forded until the chunk's floor is one piece.
  rivers: {
    count: 2,
    // At least 5, so no river can be waded or jumped: it is a hard edge of the world, not a hazard.
    width: { min: 5, max: 6 },
    ringClearance: 3,
    meander: 1.5,
    meanderFrequency: 0.05,
    controlSpacing: 6,
    // The snaking laid over the routed course (`snakeRiver`): a sideways swing of up to
    // `amplitude` tiles, whose wavelength drifts by ±`wavelengthNoise` of `wavelength` so no two
    // bends match, eased in and out over `taper` tiles at each end so the river still leaves the
    // rim and meets its lake head-on. Near a town the swing shrinks so the bank keeps its clearance.
    snake: { amplitude: 11, wavelength: 46, wavelengthNoise: 0.5, taper: 24 },
    fordWidth: 4,
  },

  // A forest is a blob: a disc whose edge is pushed in and out by noise, `edgeNoise` of its radius
  // either way, which makes it concave as often as convex. One is centred on each `anchors` region
  // (jittered), plus `extra` anywhere in the world. What grows in it is `objects` below.
  forests: {
    anchors: [Region.FOREST],
    extra: 2,
    radius: { min: 35, max: 70 },
    edgeNoise: 0.6,
    noiseFrequency: 0.045,
    // A forest's ground, on `ground-underlay` like a desert's sand: the whole blob, under the water
    // and the dirt and gravel too. A full tile of it holds a tree exactly as full grass does. Null
    // leaves forests on grass. A desert wins where the two overlap, and sand keeps a grass gap
    // from it, since two materials on one layer cannot touch.
    floor: Material.FOREST_FLOOR,
  },

  // The biome's objects — trees, stumps, bushes, rocks, logs — on the `objects` layer. All of it is
  // data: the catalogue is read from the sheet JSONs, these rules sort it, and `flora` says what
  // grows where. Adding art is a sheet in `sheets` (plus a `kinds` rule if its names are new);
  // changing a region's look is an edit to `flora`. See "Biome objects" in the biome section.
  objects: {
    // Object sheets in `tiles/objects/static/` the catalogue is built from (their `name`s, which
    // are also the `tilesets` entries a chunk lists when it places one of their objects).
    sheets: ['trees', 'prunus-trees', 'oak-trees', 'hemlock-trees', 'fir-trees', 'shrubs', 'boulders', 'logs', 'ground-cover', 'swamp-trees'],

    // How each object NAME in those sheets is classified: the first rule whose `match` fits wins,
    // and a name no rule fits throws. `family` and `size` come from the named groups unless the
    // rule fixes them. `footings` is the ground every footprint cell must have.
    kinds: [
      { match: /^(?<family>[a-z]+)-tree-cluster-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.CLUSTER, footings: [Footing.FULL_GRASS] },
      // A trio is a cluster with one front slot open — the same cells and box, so it seals like one.
      { match: /^(?<family>[a-z]+)-tree-trio-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.CLUSTER, footings: [Footing.FULL_GRASS] },
      // A pair (two trees on one footprint row) goes wherever a single tree does.
      { match: /^(?<family>[a-z]+)-tree-pair-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.TREE, footings: [Footing.FULL_GRASS] },
      { match: /^(?<family>[a-z]+)-tree-(?<size>small|medium|large)-variation-\d+$/, role: ObjectRole.TREE, footings: [Footing.FULL_GRASS] },
      // Swamp trees before the generic dead rule (it would read their family as "swamp").
      { match: /^swamp-tree-(?<size>medium|large)-dead(?:-bleached)?$/, family: Flora.SWAMP_TREE, role: ObjectRole.DEAD, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^(?<family>[a-z]+)-tree-(?<size>small|medium|large)-dead$/, role: ObjectRole.DEAD, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^(?:dead_trunk(?:_small)?|(?:prunus|oak|fir|hemlock)-stump-small)$/, family: Flora.STUMP, size: TreeSize.SMALL, role: ObjectRole.DEAD, footings: [Footing.FULL_DIRT] },
      { match: /^(?<family>bush)-(?:low-small|dense-variation-\d+)$/, size: TreeSize.SMALL, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS] },
      { match: /^bush-dead-variation-\d+$/, family: Flora.DEAD_BUSH, size: TreeSize.SMALL, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^bramble-variation-\d+$/, family: Flora.BRAMBLE, size: TreeSize.SMALL, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS] },
      // Mossy rocks before plain ones (the plain rule would swallow them): variation-2 of a single
      // is the swamp-moss recolour, everything else carries forest moss.
      { match: /^rock-mossy-(?<size>medium|large)-variation-2$/, family: Flora.SWAMP_ROCK, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^rock-mossy-(?<size>[a-z0-9-]+)-variation-\d+$/, family: Flora.MOSSY_ROCK, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^(?<family>rock)-(?<size>[a-z0-9-]+)-variation-\d+$/, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^(?<family>log)-(?<size>horizontal|vertical|small)-variation-\d+$/, role: ObjectRole.SCATTER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      // Walk-through ground cover: no collider, so it lands on `ground-decor` (see `ObjectRole.GROUND_COVER`).
      { match: /^tall-grass-variation-\d+$/, family: Flora.TALL_GRASS, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS] },
      { match: /^tall-grass-dry$/, family: Flora.DRY_GRASS, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^fern-clump-variation-\d+$/, family: Flora.FERN, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS] },
      { match: /^mushroom-cluster-variation-\d+$/, family: Flora.MUSHROOM, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^mushroom-cluster-swamp$/, family: Flora.SWAMP_MUSHROOM, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^puddle-(?:small|medium|large|pair)-variation-\d+$/, family: Flora.PUDDLE, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_DIRT] },
      { match: /^oil-puddle-(?:small|medium|large|pair)-variation-\d+$/, family: Flora.OIL_PUDDLE, size: TreeSize.SMALL, role: ObjectRole.GROUND_COVER, footings: [Footing.FULL_DIRT] },
      // Water-edge flora: walk-through, and only on a land cell beside water (see `ObjectRole.SHORE`).
      { match: /^cattails-variation-\d+$/, family: Flora.CATTAIL, size: TreeSize.SMALL, role: ObjectRole.SHORE, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^reeds-variation-\d+$/, family: Flora.REED, size: TreeSize.SMALL, role: ObjectRole.SHORE, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      { match: /^(?:cattails|reeds)-dry$/, family: Flora.DRY_REED, size: TreeSize.SMALL, role: ObjectRole.SHORE, footings: [Footing.FULL_GRASS, Footing.FULL_DIRT] },
      // Floating flora: walk-through, on open water only (see `ObjectRole.FLOATING`).
      { match: /^lily-pad-(?:small-|flower-|cluster-)?variation-\d+$/, family: Flora.LILY_PAD, size: TreeSize.SMALL, role: ObjectRole.FLOATING, footings: [Footing.WATER] },
    ],

    // One placement grid per role. The world is cut into rows of `bands` (heights, repeating) and
    // each row into blocks `w` wide; `stagger` shifts every other row one tile, brick-fashion. A
    // block holds at most one object, its foot hashed among the block's `spot.cols` left columns
    // and `spot.rows` bottom rows (the others tried in turn where the ground there holds nothing),
    // and the object must fit inside the block less `gutter` tiles on its right and top — so two
    // objects of one role never touch, and with `gutter: 0` they tile.
    // `exactHeight` takes only objects as tall as their band; `forestInset` requires a forest
    // round the object's footprint that many tiles deep (so clusters stop short of a forest's edge
    // and the singles take it); `clearance` keeps that many tiles round the object free of every
    // other object. Inside a chunk's wall ring a candidate is also thinned to `interiorDensity`.
    grids: {
      [ObjectRole.CLUSTER]: { w: 2, bands: [4, 5, 3, 4, 5, 4, 3, 5], stagger: true, spot: { cols: 1, rows: 1 }, gutter: 0, exactHeight: true, forestInset: 1, clearance: 0, interiorDensity: 0.75 },
      [ObjectRole.TREE]: { w: 3, bands: [4, 5], stagger: false, spot: { cols: 2, rows: 2 }, gutter: 1, exactHeight: false, forestInset: 0, clearance: 0, interiorDensity: 1 },
      [ObjectRole.DEAD]: { w: 5, bands: [6], stagger: true, spot: { cols: 3, rows: 2 }, gutter: 1, exactHeight: false, forestInset: 0, clearance: 1, interiorDensity: 1 },
      [ObjectRole.SCATTER]: { w: 4, bands: [4], stagger: true, spot: { cols: 3, rows: 3 }, gutter: 1, exactHeight: false, forestInset: 0, clearance: 1, interiorDensity: 1 },
      [ObjectRole.SHORE]: { w: 2, bands: [2], stagger: true, spot: { cols: 2, rows: 2 }, gutter: 0, exactHeight: false, forestInset: 0, clearance: 0, interiorDensity: 1 },
      [ObjectRole.FLOATING]: { w: 3, bands: [3], stagger: true, spot: { cols: 3, rows: 3 }, gutter: 0, exactHeight: false, forestInset: 0, clearance: 0, interiorDensity: 1 },
      [ObjectRole.GROUND_COVER]: { w: 3, bands: [3], stagger: true, spot: { cols: 3, rows: 3 }, gutter: 0, exactHeight: false, forestInset: 0, clearance: 0, interiorDensity: 1 },
    },

    // What grows in each region (a tile's region is its nearest chunk's), per role: the chance a
    // block gets one, `forest` where its foot is inside a forest blob and `open` elsewhere, and
    // `families` weights (`sizes` weights too, for trees; uniform when absent). A role a region
    // leaves out never appears there. Variations are chosen so no two neighbouring blocks repeat.
    flora: {
      [Region.FOREST]: {
        [ObjectRole.CLUSTER]: { forest: 0.94, open: 0, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1 } },
        [ObjectRole.TREE]: { forest: 0.85, open: 0.07, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1 }, sizes: { [TreeSize.SMALL]: 2, [TreeSize.MEDIUM]: 3, [TreeSize.LARGE]: 2 } },
        [ObjectRole.DEAD]: { forest: 0.12, open: 0.1, families: { [Flora.FIR]: 1, [Flora.HEMLOCK]: 1, [Flora.STUMP]: 2 } },
        [ObjectRole.SCATTER]: { forest: 0.3, open: 0.25, families: { [Flora.BUSH]: 3, [Flora.BRAMBLE]: 1, [Flora.ROCK]: 1, [Flora.MOSSY_ROCK]: 1, [Flora.LOG]: 1 } },
        [ObjectRole.GROUND_COVER]: { forest: 0.6, open: 0.3, families: { [Flora.TALL_GRASS]: 3, [Flora.FERN]: 3, [Flora.DRY_GRASS]: 1, [Flora.MUSHROOM]: 1, [Flora.PUDDLE]: 1, [Flora.OIL_PUDDLE]: 1 } },
        [ObjectRole.SHORE]: { forest: 0.6, open: 0.6, families: { [Flora.CATTAIL]: 3, [Flora.REED]: 2, [Flora.DRY_REED]: 1 } },
        [ObjectRole.FLOATING]: { forest: 0.35, open: 0.25, families: { [Flora.LILY_PAD]: 1 } },
      },
      [Region.DOWNTOWN]: {
        [ObjectRole.TREE]: { forest: 0.5, open: 0.06, families: { [Flora.PRUNUS]: 1, [Flora.OAK]: 1 }, sizes: { [TreeSize.SMALL]: 3, [TreeSize.MEDIUM]: 2, [TreeSize.LARGE]: 1 } },
        [ObjectRole.DEAD]: { forest: 0.05, open: 0.03, families: { [Flora.PRUNUS]: 1, [Flora.OAK]: 1, [Flora.STUMP]: 2 } },
        [ObjectRole.SCATTER]: { forest: 0.2, open: 0.08, families: { [Flora.BUSH]: 2, [Flora.DEAD_BUSH]: 1, [Flora.ROCK]: 3 } },
        [ObjectRole.GROUND_COVER]: { forest: 0.3, open: 0.1, families: { [Flora.TALL_GRASS]: 1, [Flora.DRY_GRASS]: 2, [Flora.PUDDLE]: 1, [Flora.OIL_PUDDLE]: 1 } },
        [ObjectRole.SHORE]: { forest: 0.3, open: 0.3, families: { [Flora.REED]: 1, [Flora.DRY_REED]: 2 } },
        [ObjectRole.FLOATING]: { forest: 0.15, open: 0.1, families: { [Flora.LILY_PAD]: 1 } },
      },
      [Region.SWAMP]: {
        [ObjectRole.DEAD]: { forest: 0.9, open: 0.75, families: { [Flora.SWAMP_TREE]: 4, [Flora.FIR]: 1, [Flora.HEMLOCK]: 1, [Flora.OAK]: 1, [Flora.PRUNUS]: 1, [Flora.STUMP]: 2 } },
        [ObjectRole.SCATTER]: { forest: 0.6, open: 0.5, families: { [Flora.LOG]: 4, [Flora.DEAD_BUSH]: 2, [Flora.BRAMBLE]: 1, [Flora.BUSH]: 1, [Flora.ROCK]: 1, [Flora.SWAMP_ROCK]: 1 } },
        [ObjectRole.GROUND_COVER]: { forest: 0.3, open: 0.2, families: { [Flora.DRY_GRASS]: 3, [Flora.FERN]: 1, [Flora.SWAMP_MUSHROOM]: 1, [Flora.PUDDLE]: 2 } },
        [ObjectRole.SHORE]: { forest: 0.8, open: 0.8, families: { [Flora.CATTAIL]: 3, [Flora.REED]: 2, [Flora.DRY_REED]: 3 } },
        [ObjectRole.FLOATING]: { forest: 0.55, open: 0.5, families: { [Flora.LILY_PAD]: 1 } },
      },
    },
  },

  // Sand — the one material on `ground-underlay`, BENEATH the overlay, so dirt, gravel and water
  // drawn over it show sand through their ragged edges instead of grass. Three sources, all
  // sampled in WORLD tiles so a chunk's margin and the world-map gaps around it agree:
  //
  //  - `patches`: small sparse blobs on grass, which may run under a dirt patch (the dirt draws
  //    over it) but never near gravel — `gravelGap` tiles of grass are kept between the two —
  //    and never within `patchWaterClearance` of water, so a pond stays grass-bordered.
  //  - `beaches`: a stretch of shore where the noise fires gets sand `width` tiles deep, and sand
  //    under the water there too, so the water's ragged edge shows sand and the beach meets it
  //    with no grass seam. Sparse on purpose — most water stays bordered by grass.
  //  - a desert (below) is sand everywhere.
  sand: {
    patches: { frequency: 0.09, threshold: 0.24, noiseOffset: 6100 },
    patchWaterClearance: 2,
    gravelGap: 1,
    beaches: {
      frequency: 0.05, threshold: 0.32, noiseOffset: 6500,
      width: { min: 1, max: 3 }, widthFrequency: 0.15, widthOffset: 6900,
    },
  },

  // A desert is a blob like a forest, centred on each chunk whose area type says `ground.desert`
  // (`areaTypes`) plus `extra` anywhere, whose floor is sand outright. On top of it the chunk's
  // own patches are replaced by `patches` — gravel only, so the layering stays sand + gravel: no
  // dirt patches, dirt paths or ponds inside one, and every structure floor in it is gravel. A
  // lake or river the world runs through it still shows, over sand, as an oasis. Nothing grows on
  // sand, so a desert has no trees.
  deserts: {
    extra: 0,
    radius: { min: 62, max: 72 },
    edgeNoise: 0.3,
    noiseFrequency: 0.04,
    patches: [
      { material: Material.GRAVEL, frequency: 0.09, threshold: 0.38, noiseOffset: 7300 },
    ],
  },
};

// Seed for reproducibility. Set to a number for byte-identical reruns;
// null picks a random seed and logs it.
export const seed = 1337;
