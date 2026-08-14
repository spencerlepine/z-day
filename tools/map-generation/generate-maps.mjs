#!/usr/bin/env node
/**
 * World Map Generator for Z-Day — V2 layered ground system.
 *
 * Generates 10 interconnected map rooms with organic circular shapes, scattered
 * across the world like towns rather than a grid.
 *
 * ── V2 layer model ──────────────────────────────────────────────────────────
 * Ground is TWO layers rather than one:
 *
 *   ground-base     grass center tile, filled out to `CONFIG.groundBase.outerMargin`
 *                   tiles past the perimeter wall and empty beyond that. Guarantees
 *                   the player can never see through the ground anywhere they can
 *                   stand, while leaving the map corners transparent so a room's
 *                   minimap footprint is its silhouette rather than a green square.
 *   ground-overlay  dirt / gravel / water blobs and paths, drawn with the 15-tile
 *                   edge schema. Those tiles have transparent, deliberately ragged
 *                   border pixels, so the grass beneath shows through and the
 *                   transition reads as organic instead of as a stair-step.
 *
 * This replaces V1's single `ground` layer plus `applyGroundTransitions`, which
 * needed one hand-painted OPAQUE sheet per material *pair* (grass+dirt,
 * dirt+gravel, …) — O(n²) art, with a blocky fallback for every pair nobody had
 * painted yet. Each V2 material is self-contained on its own transparent sheet, so
 * any material blends over any other with O(n) art.
 *
 * The generator enforces a >= 1 tile grass gap between dirt, gravel and water
 * (see `separateMaterials`). That means the only transition that ever occurs is
 * material-over-grass, which is exactly why two ground layers suffice — the layer
 * beneath any overlay edge tile is always the `ground-base` grass fill. There is
 * deliberately no general n-layer blending engine here.
 *
 * Usage: node generate-maps.mjs
 * Output: ../../src/assets/maps/overworld_N.json (10 files)
 */

import { readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

const GAME_ROOT = resolve(import.meta.dirname, '..', '..');

// ─────────────────────────────────────────────────────────────────────────────
// Layer names — must match MapLayerName in src/systems/MapSystem.ts, which is
// what routes each layer to its render container.
// ─────────────────────────────────────────────────────────────────────────────
const LayerName = {
  GROUND_BASE: 'ground-base',
  GROUND_OVERLAY: 'ground-overlay',
  GROUND_DECOR: 'ground-decor',
  OBJECTS: 'objects',
  STRUCTURES: 'structures',
};

// ─────────────────────────────────────────────────────────────────────────────
// V2 tilesheet schema
//
// Each ground material is one 80×48 PNG: 5 columns × 3 rows of 16×16 tiles.
// Only the center tile is fully opaque; every other tile has transparent,
// ragged border pixels so the layer beneath shows through.
//
//   Group 1 — edges (cols 0-2, rows 0-2), a standard 3×3 block
//   Group 2 — inner (concave) corners (cols 3-4, rows 0-1)
//   Group 3 — diagonals (cols 3-4, row 2): back slash, forward slash
//
// NOTE ON GROUP 2: the sheet spec names these tiles by the corner the *material*
// occupies; this generator keys them by the corner that is CUT AWAY, which is
// what the neighbour test actually produces. Verified against the sheets' alpha:
// tile (3,0) is opaque in NW/NE/SW and ~48% in SE, i.e. its bottom-right corner
// is the transparent one, so it is the tile for a notch to the SOUTH-EAST.
// ─────────────────────────────────────────────────────────────────────────────
const SHEET_COLUMNS = 5;

/** Local tile index within a material sheet, from its grid position. */
function sheetTile(col, row) {
  return row * SHEET_COLUMNS + col;
}

const Tile = {
  // Group 1 — edges. Named for the side(s) the background lies on.
  CORNER_NW: sheetTile(0, 0),
  EDGE_N: sheetTile(1, 0),
  CORNER_NE: sheetTile(2, 0),
  EDGE_W: sheetTile(0, 1),
  CENTER: sheetTile(1, 1),
  EDGE_E: sheetTile(2, 1),
  CORNER_SW: sheetTile(0, 2),
  EDGE_S: sheetTile(1, 2),
  CORNER_SE: sheetTile(2, 2),

  // Group 2 — inner/concave corners, named for the notched diagonal.
  INNER_SE: sheetTile(3, 0),
  INNER_SW: sheetTile(4, 0),
  INNER_NE: sheetTile(3, 1),
  INNER_NW: sheetTile(4, 1),

  // Group 3 — diagonals, for two opposite diagonal notches at once.
  BACK_SLASH: sheetTile(3, 2),     // ╲ — cut at NE and SW
  FORWARD_SLASH: sheetTile(4, 2),  // ╱ — cut at NW and SE
};

// ─────────────────────────────────────────────────────────────────────────────
// GID allocation. Contiguous per sheet; must match tilesets.json.
//
//   grass  4001-4015    dirt  4021-4035    gravel 4041-4055   water 4061-4075
//   wall   4081         wall-overhead 4082
//   door   4091         chest 4092
//   rocks  3205  (V1 sheet, retained for ground-decor)
// ─────────────────────────────────────────────────────────────────────────────
const Material = {
  GRASS: 'grass',
  DIRT: 'dirt',
  GRAVEL: 'gravel',
  WATER: 'water',
};

const MATERIAL_FIRSTGID = {
  [Material.GRASS]: 4001,
  [Material.DIRT]: 4021,
  [Material.GRAVEL]: 4041,
  [Material.WATER]: 4061,
};

/** Resolve a material + local sheet tile to a global tile id. */
function gidFor(material, tile) {
  return MATERIAL_FIRSTGID[material] + tile;
}

const GRASS_CENTER_GID = gidFor(Material.GRASS, Tile.CENTER);

/**
 * Water is IMPASSABLE — every tile of the water sheet has a `colliders` entry in
 * tilesets.json, so the player, enemies and dogs are all blocked by it.
 *
 * It is the one exception to "ground layers don't collide", and it works because
 * collision is a property of the tile ID rather than of the layer (MapSystem walks
 * every layer). Each of the 8 ragged edge tiles narrows its box to the half of the
 * cell the water actually covers; the center and the mostly-water group 2/3 tiles
 * block their whole footprint.
 *
 * Everything the generator places must therefore avoid water, or it lands somewhere
 * the player can never reach. `markWaterOccupied` is what enforces that.
 */
const WATER_FIRSTGID = MATERIAL_FIRSTGID[Material.WATER];
const TILES_PER_SHEET = SHEET_COLUMNS * 3;

function isWaterGid(gid) {
  return gid >= WATER_FIRSTGID && gid < WATER_FIRSTGID + TILES_PER_SHEET;
}

// Overlay materials, i.e. everything that is painted ON grass. Grass itself is
// never an overlay — it is the base layer, so it never needs an edge tile.
const OVERLAY_MATERIALS = [Material.DIRT, Material.GRAVEL, Material.WATER];

// ─────────────────────────────────────────────────────────────────────────────
// CONFIG — tweak these to control generation
// ─────────────────────────────────────────────────────────────────────────────
const CONFIG = {
  outputDir: join(GAME_ROOT, 'src', 'assets', 'maps'),
  mapPrefix: 'overworld',

  // Room definitions — positions will be computed by the scatter algorithm
  rooms: [
    { name: 'Outskirts West', difficulty: 'nightmare' },
    { name: 'Outskirts East', difficulty: 'moderate' },
    { name: 'Industrial Zone', difficulty: 'dangerous' },
    { name: 'Suburban West', difficulty: 'moderate' },
    { name: 'Town Center', difficulty: 'dangerous' },
    { name: 'Factory Grounds', difficulty: 'hostile' },
    { name: 'Southern Fields', difficulty: 'safe' },
    { name: 'Residential South', difficulty: 'moderate' },
    { name: 'Warehouse District', difficulty: 'dangerous' },
    { name: 'The Dead Zone', difficulty: 'nightmare' },
  ],

  // Room size range
  roomSize: {
    min: 60,
    max: 97,
  },

  // Scatter placement — rooms are scattered like towns on a map
  scatter: {
    worldRadius: 100,
    minDistance: 20,
    maxOverlap: 12,
    jitter: 16,
  },

  // Seed for reproducibility. Set to a number for byte-identical reruns;
  // null picks a random seed and logs it.
  seed: 1337,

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
  groundBase: {
    // Tiles of grass kept outside the wall ring.
    outerMargin: 10,
    // Ragged outer edge of that band, so the shell is not a clean circle.
    noiseAmplitude: 3,
    noiseFrequency: 0.09,
    noiseOffset: 2300,
  },

  // Circular perimeter — organic rounded boundary.
  perimeter: {
    wallGid: 4081,
    noiseAmplitude: 3,
    noiseFrequency: 0.12,
    radiusShrink: 0.42,
    // Thickness of the wall ring, in tiles.
    thickness: 3,
  },

  // Layer 2 — dirt / gravel / water blobs and paths.
  groundOverlay: {
    // Organic blotches, per material. `frequency` is the noise scale (smaller =
    // larger, smoother patches) and `threshold` the fraction of the noise range
    // that becomes material (higher = more coverage).
    patches: [
      // Thresholds are calibrated for the TWO-octave `groundNoise`, whose values
      // cluster nearer 0.5 than a single octave's — retune them if the octave
      // weighting changes, or coverage collapses.
      { material: Material.DIRT, frequency: 0.10, threshold: 0.44, noiseOffset: 300 },
      { material: Material.GRAVEL, frequency: 0.12, threshold: 0.36, noiseOffset: 700 },
      { material: Material.WATER, frequency: 0.07, threshold: 0.31, noiseOffset: 1100 },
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
  },

  // Paths — walkable routes across the room.
  paths: {
    count: { min: 2, max: 4 },
    // Must stay >= groundOverlay.minThickness. A 1-wide path cannot be ragged on
    // BOTH banks — that needs a tile with two opposite transparent edges, which the
    // 15-tile sheet does not contain — so it would draw with a hard seam down one
    // side. Painting one anyway just gets it erased by enforceMinThickness.
    width: { min: 2, max: 3 },
    material: [Material.DIRT, Material.GRAVEL],
    curveStrength: 0.3,
    curveSegments: 10,
  },

  // Interactables
  interactables: {
    containersPerRoom: { min: 40, max: 60 },
    containerTypes: ['wooden_barrel', 'metal_barrel', 'wooden_crate', 'metal_crate', 'metal_box'],
    containerWeights: [0.3, 0.15, 0.3, 0.15, 0.1],
    signsPerRoom: { min: 2, max: 4 },
    fenceEnclosures: { min: 3, max: 5 },
  },

  // Walk-behind wall segments — horizontal runs the player can pass behind.
  // Rendered above entities with a 6px collider at their base (see the
  // `wall-overhead` tileset), so they block horizontally but not visually.
  overheadWalls: {
    gid: 4082,
    segmentsPerRoom: { min: 6, max: 12 },
    length: { min: 4, max: 10 },
    // Tiles of clearance kept above and below a run so it never seals a path
    clearance: 2,
  },

  // Layer 3 — non-collider cosmetics. Only rocks exist as V2-era art so far.
  decor: {
    rockGid: 3205,
    density: 0.04,
    clusterChance: 0.4,
    clusterSize: { min: 2, max: 4 },
  },

  // Doors between rooms
  connections: {
    doorType: 'industrial_door',
    requiresKey: 'doorKey',
    maxConnectionDist: 55,
  },

  // Ambient
  ambientMusic: '/sfx/manually-added/ambient/music/outdoor-night.mp3',
  ambientSounds: ['/sfx/manually-added/ambient/oneshots/eerie-1.wav', '/sfx/manually-added/ambient/oneshots/eerie-2.wav'],
};

// ─────────────────────────────────────────────────────────────────────────────
// DEFERRED — code kept for revival, not run in this pass
//
// Buildings, vehicles / military props and the map border are all out of scope
// for V2 because no V2 art exists for them yet. Rather than delete the working
// generation code, the pieces are parked here.
//
// 1. BUILDINGS — see `generateBuilding` further down, which is retained but
//    never called. It painted a rectangular wall ring (V1 gid 1746, from the
//    `buildings` sheet) with a floor pad and a random door gap. To revive:
//    give CONFIG a `buildings` block back ({count, minSize, maxSize, wallGid,
//    spacing, doorChance}), add the wall gid to the STRUCTURES layer, and call
//    it from generateRoom between the perimeter and the paths.
//
// 2. VEHICLES / MILITARY PROPS — the multi-tile object sheets in
//    world/collidable-objects/*.json (humvee, tank, helicopter, shipping
//    container, sandbag wall, lmtv). Their loader and placement pass are
//    retained below as `loadObjectSheets` / `placeVehicles`, both uncalled. They
//    are self-describing sheets with their own firstgids (5001-5081), so they
//    need no tilesets.json entry — only a name in the map's `tilesets` array and
//    a call from generateRoom. Solid tiles go on STRUCTURES; walk-behind tiles
//    also go on STRUCTURES (the engine reparents them to the overhead
//    container); everything else on GROUND_DECOR.
//
// 3. MAP BORDER — the world should eventually be ringed by fence or tree art so
//    the edge of a room reads as deliberate rather than as the map running out.
//    That art does not exist. The circular stone wall ring
//    (`generateCircularPerimeter`) is the stand-in. When border art lands, it
//    replaces the ring rather than adding to it.
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Seeded PRNG (mulberry32)
// ─────────────────────────────────────────────────────────────────────────────
function createRng(seed) {
  let s = seed | 0;
  return function () {
    s |= 0; s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ s >>> 15, 1 | s);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/**
 * DEFERRED (see note 2 above) — loads multi-tile object definitions from the
 * object sheet JSONs. Uncalled in this pass; kept so vehicles can be revived.
 */
function loadObjectSheets() {
  const defs = [];
  const sheetNames = [];
  const dirs = [
    join(GAME_ROOT, 'src', 'assets', 'sprites', 'world', 'map-tiles'),
    join(GAME_ROOT, 'src', 'assets', 'sprites', 'world', 'collidable-objects'),
  ];

  for (const dir of dirs) {
    let files;
    try { files = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'tilesets.json'); }
    catch { continue; }
    for (const file of files) {
      const sheetData = JSON.parse(readFileSync(join(dir, file), 'utf-8'));
      if (!sheetData.objects) continue;
      if (sheetData.name && !sheetNames.includes(sheetData.name)) sheetNames.push(sheetData.name);
      for (const [name, obj] of Object.entries(sheetData.objects)) {
        // Mirrors objectSheetToTileset() in TilesetSystem.ts: on a multi-row object
        // the top row is walk-behind (drawn above entities and NOT solid), so the
        // player can step behind the object's far side. Explicit per-tile
        // `walkBehind` wins.
        const isMultiRow = obj.size.y > 1;
        const tiles = Object.entries(obj.tiles).map(([key, t]) => {
          const parts = key.split('-');
          const col = parseInt(parts[parts.length - 2]);
          const row = parseInt(parts[parts.length - 1]);
          const walkBehind = t.walkBehind ?? (isMultiRow && row === 0);
          return { gid: t.gid, col, row, solid: t.solid && !walkBehind, walkBehind };
        });
        defs.push({ name, width: obj.size.x, height: obj.size.y, tiles });
      }
    }
  }

  return { defs, sheetNames };
}

const rngSeed = CONFIG.seed ?? Math.floor(Math.random() * 0xFFFFFFFF);
console.log(`Using seed: ${rngSeed}`);
const rng = createRng(rngSeed);

function randInt(min, max) {
  return Math.floor(rng() * (max - min + 1)) + min;
}

function randFloat(min, max) {
  return rng() * (max - min) + min;
}

function pick(arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function weightedPick(items, weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (let i = 0; i < items.length; i++) {
    r -= weights[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

// ─────────────────────────────────────────────────────────────────────────────
// Value noise
// ─────────────────────────────────────────────────────────────────────────────
function createNoise2D() {
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

  function hash(x, y) {
    return perm[(perm[((x % 256) + 256) % 256] + ((y % 256) + 256) % 256) & 255] / 255;
  }

  function lerp(a, b, t) {
    const s = t * t * (3 - 2 * t);
    return a + (b - a) * s;
  }

  return function noise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const v00 = hash(ix, iy);
    const v10 = hash(ix + 1, iy);
    const v01 = hash(ix, iy + 1);
    const v11 = hash(ix + 1, iy + 1);
    return lerp(lerp(v00, v10, fx), lerp(v01, v11, fx), fy);
  };
}

const noise = createNoise2D();

// Rotation applied before sampling noise for ground materials. Value noise is built
// on an integer lattice, so its iso-contours — and therefore every blob outline
// traced from a threshold — tend to run along the X and Y axes, which is what makes
// untreated patches look square. Sampling in a rotated frame tilts those contours
// off-grid so no long edge lines up with the tile grid. The angle is deliberately
// irrational-ish (not 30/45/60°) so the contours never re-align with the axes.
const NOISE_ROTATION = 0.4014; // ~23°
const NOISE_COS = Math.cos(NOISE_ROTATION);
const NOISE_SIN = Math.sin(NOISE_ROTATION);

/**
 * Two-octave rotated value noise in [0,1].
 *
 * The second octave, at double frequency and half weight, adds fine wobble to the
 * outline so a boundary never follows a single smooth contour for long. Combined
 * with the rotation above, this is what breaks up long straight edges — a single
 * octave of axis-aligned noise produces exactly the blocky, squared-off blobs this
 * replaces.
 */
function groundNoise(x, y, frequency, offset) {
  const rx = (x * NOISE_COS - y * NOISE_SIN) * frequency + offset;
  const ry = (x * NOISE_SIN + y * NOISE_COS) * frequency + offset;
  return noise(rx, ry) * (2 / 3) + noise(rx * 2 + 13.7, ry * 2 + 7.3) * (1 / 3);
}

// ─────────────────────────────────────────────────────────────────────────────
// Scatter placement — position rooms like towns on a map
// ─────────────────────────────────────────────────────────────────────────────

function scatterRoomPositions(rooms) {
  const { worldRadius, minDistance, jitter } = CONFIG.scatter;
  const { min: sizeMin, max: sizeMax } = CONFIG.roomSize;

  const placed = [];

  // Place first room near center
  placed.push({
    cx: randInt(-jitter, jitter),
    cy: randInt(-jitter, jitter),
    w: randInt(sizeMin, sizeMax),
    h: randInt(sizeMin, sizeMax),
  });

  // Place remaining rooms using rejection sampling
  for (let i = 1; i < rooms.length; i++) {
    let bestPos = null;
    let bestScore = -Infinity;

    for (let attempt = 0; attempt < 200; attempt++) {
      const angle = rng() * Math.PI * 2;
      const dist = randFloat(minDistance, worldRadius);
      const cx = Math.round(Math.cos(angle) * dist + randFloat(-jitter, jitter));
      const cy = Math.round(Math.sin(angle) * dist + randFloat(-jitter, jitter));
      const w = randInt(sizeMin, sizeMax);
      const h = randInt(sizeMin, sizeMax);

      let tooClose = false;
      let minSep = Infinity;
      for (const p of placed) {
        const ddx = Math.abs(cx - p.cx);
        const ddy = Math.abs(cy - p.cy);
        const sep = Math.sqrt(ddx * ddx + ddy * ddy);
        const minAllowed = (w + p.w) / 2 * 0.4;
        if (sep < minAllowed) { tooClose = true; break; }
        minSep = Math.min(minSep, sep);
      }
      if (tooClose) continue;

      // Prefer positions that are close but not overlapping too much
      const idealDist = minDistance + (sizeMin + sizeMax) / 2 * 0.5;
      const score = -Math.abs(minSep - idealDist);

      if (score > bestScore) {
        bestScore = score;
        bestPos = { cx, cy, w, h };
      }
    }

    if (bestPos) {
      placed.push(bestPos);
    } else {
      const angle = rng() * Math.PI * 2;
      const dist = worldRadius * 0.7;
      placed.push({
        cx: Math.round(Math.cos(angle) * dist),
        cy: Math.round(Math.sin(angle) * dist),
        w: randInt(sizeMin, sizeMax),
        h: randInt(sizeMin, sizeMax),
      });
    }
  }

  // Normalize positions so the top-left of the world is near (0,0)
  let minX = Infinity, minY = Infinity;
  for (const p of placed) {
    minX = Math.min(minX, p.cx - Math.ceil(p.w / 2));
    minY = Math.min(minY, p.cy - Math.ceil(p.h / 2));
  }

  return placed.map((p, i) => ({
    ...rooms[i],
    width: p.w,
    height: p.h,
    globalX: p.cx - Math.ceil(p.w / 2) - minX,
    globalY: p.cy - Math.ceil(p.h / 2) - minY,
    centerX: p.cx - minX,
    centerY: p.cy - minY,
  }));
}

// ─────────────────────────────────────────────────────────────────────────────
// Find connections — connect nearby rooms with doors (MST + extra loops)
// ─────────────────────────────────────────────────────────────────────────────

function findConnections(placedRooms) {
  const { maxConnectionDist } = CONFIG.connections;
  const connections = [];

  const connected = new Set([0]);
  const remaining = new Set(placedRooms.map((_, i) => i).slice(1));

  while (remaining.size > 0) {
    let bestDist = Infinity;
    let bestFrom = -1, bestTo = -1;

    for (const from of connected) {
      for (const to of remaining) {
        const dx = placedRooms[from].centerX - placedRooms[to].centerX;
        const dy = placedRooms[from].centerY - placedRooms[to].centerY;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < bestDist) {
          bestDist = dist;
          bestFrom = from;
          bestTo = to;
        }
      }
    }

    if (bestTo >= 0) {
      connections.push([bestFrom, bestTo]);
      connected.add(bestTo);
      remaining.delete(bestTo);
    }
  }

  // Add extra connections for loops
  for (let i = 0; i < placedRooms.length; i++) {
    for (let j = i + 1; j < placedRooms.length; j++) {
      const dx = placedRooms[i].centerX - placedRooms[j].centerX;
      const dy = placedRooms[i].centerY - placedRooms[j].centerY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < maxConnectionDist && rng() < 0.3) {
        const exists = connections.some(([a, b]) => (a === i && b === j) || (a === j && b === i));
        if (!exists) connections.push([i, j]);
      }
    }
  }

  return connections;
}

// ─────────────────────────────────────────────────────────────────────────────
// Grid helpers
// ─────────────────────────────────────────────────────────────────────────────

function createLayer(width, height, fill = 0) {
  return new Array(width * height).fill(fill);
}

function idx(x, y, width) {
  return y * width + x;
}

function inBounds(x, y, width, height) {
  return x >= 0 && x < width && y >= 0 && y < height;
}

function isPlayable(x, y, width, height, structureLayer) {
  return inBounds(x, y, width, height) && structureLayer[idx(x, y, width)] === 0;
}

const CARDINAL_OFFSETS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

// ─────────────────────────────────────────────────────────────────────────────
// Layer 1 — ground base + perimeter wall
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Stamps an organic circular wall ring into `structureLayer`, and fills `baseLayer`
 * with grass out to `groundBase.outerMargin` tiles past that ring.
 *
 * The fill is a shell, not the whole rectangle: cells beyond the margin stay empty,
 * which is what keeps a room's minimap footprint the shape of the room instead of a
 * solid green square. Inside the ring it is still unconditional, so the player can
 * never see through the ground anywhere they can stand — see the note on
 * `CONFIG.groundBase` for the margin that guarantees it.
 */
function generateBaseAndPerimeter(baseLayer, structureLayer, width, height) {
  const { wallGid, noiseAmplitude, noiseFrequency, radiusShrink, thickness } = CONFIG.perimeter;
  const base = CONFIG.groundBase;

  const cx = width / 2;
  const cy = height / 2;
  const baseRadius = Math.min(width, height) * radiusShrink;

  function getRadius(x, y) {
    const dx = x - cx;
    const dy = y - cy;
    const angle = Math.atan2(dy, dx);
    const n = noise(
      Math.cos(angle) * 3 + x * noiseFrequency,
      Math.sin(angle) * 3 + y * noiseFrequency
    );
    return baseRadius + (n - 0.5) * noiseAmplitude * 2;
  }

  /** Outer edge of the grass shell: the wall radius plus a noisy margin. */
  function getBaseRadius(x, y) {
    const n = groundNoise(x, y, base.noiseFrequency, base.noiseOffset);
    return getRadius(x, y) + base.outerMargin + (n - 0.5) * base.noiseAmplitude * 2;
  }

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const radius = getRadius(x, y);

      if (dist <= getBaseRadius(x, y)) {
        baseLayer[idx(x, y, width)] = GRASS_CENTER_GID;
      }

      if (dist <= radius && dist > radius - thickness) {
        structureLayer[idx(x, y, width)] = wallGid;
      }
    }
  }

  sealPerimeterGaps(structureLayer, width, height);
}

/**
 * Flood-fill from all edge tiles inward. Any non-wall tile reachable from the map
 * edge without crossing a wall is outside the room — if it also borders the
 * interior, it is a hole in the ring, so seal it.
 */
function sealPerimeterGaps(structureLayer, width, height) {
  const { wallGid } = CONFIG.perimeter;
  const visited = new Uint8Array(width * height);

  const queue = [];
  for (let x = 0; x < width; x++) {
    if (structureLayer[idx(x, 0, width)] === 0) { queue.push(x, 0); visited[idx(x, 0, width)] = 1; }
    if (structureLayer[idx(x, height - 1, width)] === 0) { queue.push(x, height - 1); visited[idx(x, height - 1, width)] = 1; }
  }
  for (let y = 1; y < height - 1; y++) {
    if (structureLayer[idx(0, y, width)] === 0) { queue.push(0, y); visited[idx(0, y, width)] = 1; }
    if (structureLayer[idx(width - 1, y, width)] === 0) { queue.push(width - 1, y); visited[idx(width - 1, y, width)] = 1; }
  }

  let qi = 0;
  while (qi < queue.length) {
    const qx = queue[qi++];
    const qy = queue[qi++];
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = qx + dx;
      const ny = qy + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (visited[ni] || structureLayer[ni] !== 0) continue;
      visited[ni] = 1;
      queue.push(nx, ny);
    }
  }

  for (let x = 1; x < width - 1; x++) {
    for (let y = 1; y < height - 1; y++) {
      const i = idx(x, y, width);
      if (structureLayer[i] !== 0) continue;
      if (!visited[i]) continue; // interior tile, fine

      let bordersInterior = false;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const ni = idx(nx, ny, width);
        if (structureLayer[ni] === 0 && !visited[ni]) {
          bordersInterior = true;
          break;
        }
      }
      if (bordersInterior) structureLayer[i] = wallGid;
    }
  }
}

/**
 * Tiles enclosed by the perimeter wall, plus the interior bounding box so
 * placement sampling can aim inside the ring instead of across the whole map.
 */
function computeInterior(structureLayer, width, height) {
  const outside = new Uint8Array(width * height);
  const queue = [];

  const seed = (x, y) => {
    const i = idx(x, y, width);
    if (structureLayer[i] === 0 && !outside[i]) { outside[i] = 1; queue.push(x, y); }
  };
  for (let x = 0; x < width; x++) { seed(x, 0); seed(x, height - 1); }
  for (let y = 0; y < height; y++) { seed(0, y); seed(width - 1, y); }

  let qi = 0;
  while (qi < queue.length) {
    const qx = queue[qi++];
    const qy = queue[qi++];
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = qx + dx;
      const ny = qy + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (outside[ni] || structureLayer[ni] !== 0) continue;
      outside[ni] = 1;
      queue.push(nx, ny);
    }
  }

  const mask = new Uint8Array(width * height);
  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (structureLayer[i] !== 0 || outside[i]) continue;
      mask[i] = 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < 0) return { mask, minX: 0, maxX: width - 1, minY: 0, maxY: height - 1 };
  return { mask, minX, maxX, minY, maxY };
}

/** True only if the whole w×h footprint at (x,y) sits inside the perimeter. */
function footprintInside(interior, width, height, x, y, w, h) {
  for (let ix = x; ix < x + w; ix++) {
    for (let iy = y; iy < y + h; iy++) {
      if (!inBounds(ix, iy, width, height)) return false;
      if (!interior.mask[idx(ix, iy, width)]) return false;
    }
  }
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// Layer 2 — ground overlay
//
// Built in three stages over a per-cell MATERIAL grid (not GIDs):
//   1. paint   — noise blobs + curved paths write material names
//   2. clean   — erase undersized blobs, then force a grass gap between
//                different materials (separateMaterials)
//   3. resolve — turn the material grid into GIDs by picking an edge tile per
//                cell from its 8-neighbourhood (pickOverlayTile)
//
// Keeping paint and resolve apart is what lets stage 3 assume a clean invariant:
// every neighbour of an overlay cell is either the same material or grass.
// ─────────────────────────────────────────────────────────────────────────────

/** Scatter organic noise blobs of each overlay material across the interior. */
function paintMaterialPatches(materials, width, height, interior) {
  for (const patch of CONFIG.groundOverlay.patches) {
    const { material, frequency, threshold, noiseOffset } = patch;
    for (let x = 0; x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = idx(x, y, width);
        if (!interior.mask[i]) continue;
        if (materials[i] !== null) continue;
        const n = groundNoise(x, y, frequency, noiseOffset);
        if (n < threshold) materials[i] = material;
      }
    }
  }
}

/**
 * Paint one curved path of `material` between two points.
 *
 * Width comes from CONFIG.paths.width. A width of 1 is allowed but cannot be
 * ragged on both banks — see the note on that config field.
 */
function paintPath(materials, width, height, interior, material, pathWidth, startX, startY, endX, endY) {
  const { curveStrength, curveSegments } = CONFIG.paths;

  const midX = (startX + endX) / 2 + randFloat(-curveStrength * width * 0.5, curveStrength * width * 0.5);
  const midY = (startY + endY) / 2 + randFloat(-curveStrength * height * 0.5, curveStrength * height * 0.5);

  const points = [];
  for (let i = 0; i <= curveSegments; i++) {
    const t = i / curveSegments;
    const u = 1 - t;
    const px = u * u * startX + 2 * u * t * midX + t * t * endX;
    const py = u * u * startY + 2 * u * t * midY + t * t * endY;
    points.push({ x: Math.round(px), y: Math.round(py) });
  }

  // Offsets covering a pathWidth×pathWidth brush centred on the spine. For even
  // widths the brush is biased one tile up/left, which is arbitrary but stable.
  const lo = -Math.floor((pathWidth - 1) / 2);
  const hi = lo + pathWidth - 1;

  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const ddx = p1.x - p0.x;
    const ddy = p1.y - p0.y;
    const steps = Math.max(Math.abs(ddx), Math.abs(ddy)) + 1;

    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 0 : s / steps;
      const pcx = Math.round(p0.x + ddx * t);
      const pcy = Math.round(p0.y + ddy * t);

      for (let pw = lo; pw <= hi; pw++) {
        for (let ph = lo; ph <= hi; ph++) {
          const px = pcx + pw;
          const py = pcy + ph;
          if (!inBounds(px, py, width, height)) continue;
          const pi = idx(px, py, width);
          if (!interior.mask[pi]) continue;
          materials[pi] = material;
        }
      }
    }
  }
}

/**
 * Label 4-connected components of each material. Returns per-cell component ids
 * (-1 for grass) and each component's tile count.
 */
function labelMaterialBlobs(materials, width, height) {
  const label = new Int32Array(width * height).fill(-1);
  const sizes = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = idx(x, y, width);
      if (label[start] !== -1) continue;
      const material = materials[start];
      if (material === null) continue;

      const id = sizes.length;
      let size = 0;
      const queue = [x, y];
      label[start] = id;

      let qi = 0;
      while (qi < queue.length) {
        const qx = queue[qi++];
        const qy = queue[qi++];
        size++;
        for (const { dx, dy } of CARDINAL_OFFSETS) {
          const nx = qx + dx;
          const ny = qy + dy;
          if (!inBounds(nx, ny, width, height)) continue;
          const ni = idx(nx, ny, width);
          if (label[ni] !== -1) continue;
          if (materials[ni] !== material) continue;
          label[ni] = id;
          queue.push(nx, ny);
        }
      }
      sizes.push(size);
    }
  }

  return { label, sizes };
}

/** Erase blobs below `minFeatureSize` back to grass. Returns tiles erased. */
function eraseUndersizedBlobs(materials, width, height, minFeatureSize) {
  const blobs = labelMaterialBlobs(materials, width, height);
  let erased = 0;
  for (let i = 0; i < width * height; i++) {
    const id = blobs.label[i];
    if (id === -1 || blobs.sizes[id] >= minFeatureSize) continue;
    materials[i] = null;
    erased++;
  }
  return erased;
}

/**
 * Force at least `gap` tiles of grass between any two DIFFERENT overlay
 * materials, by erasing cells that sit too close to a foreign material.
 *
 * This is the invariant the whole two-layer design rests on: with no
 * material-vs-material adjacency anywhere, every overlay edge tile is guaranteed
 * to have the `ground-base` grass fill beneath it, so a single overlay layer can
 * express every transition on the map. It also means `pickOverlayTile` only ever
 * has to answer "same material or grass?" about a neighbour.
 *
 * Erasing the higher-indexed material rather than both keeps the result
 * deterministic and stops two adjacent blobs from mutually annihilating.
 */
function separateMaterials(materials, width, height, gap) {
  const priority = new Map(OVERLAY_MATERIALS.map((m, i) => [m, i]));
  const doomed = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const material = materials[i];
      if (material === null) continue;

      let foreignNearby = false;
      for (let dy = -gap; dy <= gap && !foreignNearby; dy++) {
        for (let dx = -gap; dx <= gap && !foreignNearby; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (!inBounds(nx, ny, width, height)) continue;
          const other = materials[idx(nx, ny, width)];
          if (other === null || other === material) continue;
          // Only the lower-priority material yields, so exactly one side erases.
          if (priority.get(other) < priority.get(material)) foreignNearby = true;
        }
      }
      if (foreignNearby) doomed.push(i);
    }
  }

  for (const i of doomed) materials[i] = null;
  return doomed.length;
}

/**
 * Roughen every material outline with a high-frequency noise, so boundaries wobble
 * per-tile instead of running straight.
 *
 * Without this, edges follow either a noise iso-contour or the square path brush,
 * and both produce long axis-aligned runs that read as machine-made. Only BOUNDARY
 * cells are touched — interiors are left alone, so blobs keep their mass — and a
 * cell is only added where two or more cardinal neighbours already share the
 * material, which keeps additions attached rather than sprouting speckles.
 */
function jitterBoundaries(materials, width, height, interior) {
  const { amplitude, frequency, noiseOffset } = CONFIG.groundOverlay.edgeJitter;
  const source = materials.slice();

  const countSame = (x, y, material) => {
    let n = 0;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!inBounds(nx, ny, width, height)) continue;
      if (source[idx(nx, ny, width)] === material) n++;
    }
    return n;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;

      // Signed offset in [-amplitude/2, +amplitude/2]: positive grows, negative eats.
      const n = (groundNoise(x, y, frequency, noiseOffset) - 0.5) * amplitude;
      const material = source[i];

      if (material !== null) {
        // Erode only where the cell is already on the outline.
        if (n < -0.1 && countSame(x, y, material) < 4) materials[i] = null;
        continue;
      }

      // Grow into grass, but only alongside an existing edge, and never into the
      // gap between two materials — separateMaterials reopens those below, and
      // filling one here would only be undone.
      if (n <= 0.1) continue;
      let candidate = null;
      let mixed = false;
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const other = source[idx(nx, ny, width)];
        if (other === null) continue;
        if (candidate !== null && other !== candidate) mixed = true;
        candidate = other;
      }
      if (candidate === null || mixed) continue;
      if (countSame(x, y, candidate) >= 2) materials[i] = candidate;
    }
  }
}

/**
 * Curvature smoothing — a majority filter over the 3×3 neighbourhood.
 *
 * Each cell takes whatever most of its nine neighbours are. This is the main
 * roundness lever: on a convex corner only 4 of 9 neighbours are material, so the
 * corner is cut; on a concave dent 6 of 9 are, so the dent fills; along a straight
 * edge it is exactly 6 of 9 either way and nothing moves. Iterating therefore
 * chamfers a square blob toward a circle while leaving overall mass alone — which is
 * why this rounds without eroding the way a plain shave-and-fill pass does.
 *
 * `threshold` is how many of the nine must be material for a cell to be material.
 * 5 = round aggressively, 6 = gentler (a corner needs a clearer majority to survive).
 *
 * Only ONE material is considered per cell — the dominant neighbouring one — and a
 * cell is never filled where two materials compete, so the grass gap is preserved.
 */
function smoothCurvature(materials, width, height, interior, threshold) {
  const source = materials.slice();

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;

      // Tally the 3×3 block, including the cell itself.
      const tally = new Map();
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          // Off-map mirrors the cell itself, so an edge-touching blob is neither
          // eaten nor grown by the map boundary.
          const material = inBounds(nx, ny, width, height) ? source[idx(nx, ny, width)] : source[i];
          if (material === null) continue;
          tally.set(material, (tally.get(material) ?? 0) + 1);
        }
      }

      if (tally.size !== 1) continue; // grass gap, or a tie — leave it alone
      const [[material, count]] = [...tally];
      materials[i] = count >= threshold ? material : null;
    }
  }
}

/**
 * Round blobs off: shave protruding knobs, then fill single-tile notches.
 *
 * A cell with at most one same-material cardinal neighbour is a spike or a lone
 * speckle — erasing it is what turns a jagged outline into a curved one. Filling a
 * grass cell that has three or more material neighbours closes the matching concave
 * dent, so rounding does not just eat the blob from outside.
 *
 * Both halves read from a snapshot so the result does not depend on scan order.
 */
function roundBlobs(materials, width, height, interior) {
  const source = materials.slice();

  const sameCount = (x, y, material) => {
    let n = 0;
    for (const { dx, dy } of CARDINAL_OFFSETS) {
      const nx = x + dx;
      const ny = y + dy;
      // Off-map counts as same, so a blob touching the edge is not shaved away.
      if (!inBounds(nx, ny, width, height)) { n++; continue; }
      if (source[idx(nx, ny, width)] === material) n++;
    }
    return n;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      if (!interior.mask[i]) continue;
      const material = source[i];

      if (material !== null) {
        if (sameCount(x, y, material) <= 1) materials[i] = null;
        continue;
      }

      // Concave notch: pick the dominant neighbouring material, and only if it is
      // unambiguous — filling between two materials would break the grass gap.
      const tally = new Map();
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const other = source[idx(nx, ny, width)];
        if (other === null) continue;
        tally.set(other, (tally.get(other) ?? 0) + 1);
      }
      if (tally.size !== 1) continue;
      const [[material2, count]] = [...tally];
      if (count >= 3) materials[i] = material2;
    }
  }
}

/**
 * Erase anything narrower than `minThickness`, measured per axis.
 *
 * A cell is too thin when it has background on BOTH sides along either axis, which
 * is exactly the geometry the tilesheet cannot draw — a 1-tile peninsula, spur or
 * path. `pickOverlayTile` would fall back to a single edge tile there, leaving one
 * bank hard-seamed against the grass. Iterated to a fixed point, since erasing one
 * cell can expose its neighbour as thin in turn.
 */
function enforceMinThickness(materials, width, height, minThickness) {
  if (minThickness <= 1) return 0;
  let erased = 0;

  for (let pass = 0; pass < width + height; pass++) {
    const doomed = [];

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = idx(x, y, width);
        const material = materials[i];
        if (material === null) continue;

        // Off-map counts as same material — the wall ring hides that boundary, so
        // a blob running off the edge is not actually a thin spur.
        const same = (nx, ny) => {
          if (!inBounds(nx, ny, width, height)) return true;
          return materials[idx(nx, ny, width)] === material;
        };

        const thinHorizontally = !same(x - 1, y) && !same(x + 1, y);
        const thinVertically = !same(x, y - 1) && !same(x, y + 1);
        if (thinHorizontally || thinVertically) doomed.push(i);
      }
    }

    if (doomed.length === 0) break;
    for (const i of doomed) materials[i] = null;
    erased += doomed.length;
  }

  return erased;
}

// Cardinal bits used by the overlay tile picker. A bit is SET when that
// neighbour is the SAME material (so no edge is needed on that side) and CLEAR
// when it is grass (so the tile must be ragged that way).
const N = 1, E = 2, S = 4, W = 8;

/**
 * BITMASK -> group 1 edge tile, keyed by the 4-bit cardinal mask of same-material
 * neighbours. A cleared bit means grass lies that way, so we want the tile whose
 * ragged side faces it.
 *
 * Two entries are unrepresentable and deliberately absent:
 *   E|W  (grass to N and S)  — a 1-tile-tall horizontal strip
 *   N|S  (grass to E and W)  — a 1-tile-wide vertical strip
 * No tile in the 15-tile sheet has two OPPOSITE transparent edges. Those cells,
 * and the 0-3 bit cases below them, fall through to the single-side fallback in
 * pickOverlayTile.
 */
const CARDINAL_TILE_TABLE = {
  [N | E | S | W]: Tile.CENTER,      // fully surrounded — diagonals decide
  [E | S | W]: Tile.EDGE_N,          // grass north
  [N | S | W]: Tile.EDGE_E,          // grass east
  [N | E | W]: Tile.EDGE_S,          // grass south
  [N | E | S]: Tile.EDGE_W,          // grass west
  [S | W]: Tile.CORNER_NE,           // grass north + east
  [S | E]: Tile.CORNER_NW,           // grass north + west
  [N | W]: Tile.CORNER_SE,           // grass south + east
  [N | E]: Tile.CORNER_SW,           // grass south + west
};

/**
 * When all four cardinals are the same material but a DIAGONAL is grass, the
 * grass pokes in as a concave notch — that is what the group 2 inner corners are
 * for. Two opposite notches at once are covered by the group 3 slashes.
 */
const DIAGONAL_TILES = [
  { dx: -1, dy: -1, key: 'NW', tile: Tile.INNER_NW },
  { dx: 1, dy: -1, key: 'NE', tile: Tile.INNER_NE },
  { dx: -1, dy: 1, key: 'SW', tile: Tile.INNER_SW },
  { dx: 1, dy: 1, key: 'SE', tile: Tile.INNER_SE },
];

/**
 * Pick the sheet tile for one overlay cell from its 8 neighbours.
 *
 * Out-of-bounds and non-interior neighbours count as SAME material, so a blob
 * running into the map edge or the wall ring is not given a pointless ragged
 * edge against something the player cannot see past.
 *
 * `stats.hardEdge` counts cells that fell back to a single-side tile because the
 * geometry needs two opposite ragged edges (1-wide paths and spurs). Those cells
 * are ragged on one side and hard-edged on the other — a known limitation of the
 * art, not a bug. See CONFIG.paths.width.
 */
function pickOverlayTile(materials, width, height, x, y, material, stats) {
  const sameAt = (nx, ny) => {
    if (!inBounds(nx, ny, width, height)) return true;
    return materials[idx(nx, ny, width)] === material;
  };

  let mask = 0;
  if (sameAt(x, y - 1)) mask |= N;
  if (sameAt(x + 1, y)) mask |= E;
  if (sameAt(x, y + 1)) mask |= S;
  if (sameAt(x - 1, y)) mask |= W;

  const tile = CARDINAL_TILE_TABLE[mask];

  if (tile === Tile.CENTER) {
    // Fully surrounded: only the diagonals can still need cutting.
    const open = DIAGONAL_TILES.filter((d) => !sameAt(x + d.dx, y + d.dy));
    if (open.length === 0) return Tile.CENTER;
    if (open.length === 1) return open[0].tile;

    const keys = new Set(open.map((d) => d.key));
    if (open.length === 2) {
      if (keys.has('NE') && keys.has('SW')) return Tile.BACK_SLASH;
      if (keys.has('NW') && keys.has('SE')) return Tile.FORWARD_SLASH;
    }
    // Three or four open diagonals, or two adjacent ones: no single tile draws
    // it. Cut the first in a fixed order so output stays deterministic.
    stats.ambiguousDiagonals++;
    return open[0].tile;
  }

  if (tile !== undefined) return tile;

  // Unrepresentable: grass on two opposite sides, or on three or four sides.
  // Fall back to the edge tile for one of the open sides, preferring west then
  // north so a 1-wide vertical path is consistently ragged on its west bank and
  // a 1-wide horizontal path on its north bank.
  stats.hardEdge++;
  if (!(mask & W)) return Tile.EDGE_W;
  if (!(mask & N)) return Tile.EDGE_N;
  if (!(mask & E)) return Tile.EDGE_E;
  return Tile.EDGE_S;
}

/**
 * Turn the cleaned material grid into overlay GIDs. Runs after
 * separateMaterials, so every neighbour of an overlay cell is either the same
 * material or grass.
 */
function resolveOverlayGids(materials, overlayLayer, width, height) {
  const stats = { cells: 0, hardEdge: 0, ambiguousDiagonals: 0 };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const material = materials[i];
      if (material === null) continue;
      const tile = pickOverlayTile(materials, width, height, x, y, material, stats);
      overlayLayer[i] = gidFor(material, tile);
      stats.cells++;
    }
  }

  return stats;
}

/**
 * Full Layer 2 build: paint blobs and paths, clean up, resolve to GIDs.
 *
 * `spine` points are returned so the spawn point can be dropped on a path.
 */
function generateGroundOverlay(overlayLayer, width, height, interior) {
  const { minFeatureSize, materialGap } = CONFIG.groundOverlay;
  const materials = new Array(width * height).fill(null);

  paintMaterialPatches(materials, width, height, interior);

  // Paths go on after the blobs so a route is never chopped up by a patch.
  const pathCount = randInt(CONFIG.paths.count.min, CONFIG.paths.count.max);
  const spanX = Math.floor(width * 0.3);
  const spanY = Math.floor(height * 0.3);
  const mcx = Math.floor(width / 2);
  const mcy = Math.floor(height / 2);

  for (let p = 0; p < pathCount; p++) {
    const pathWidth = randInt(CONFIG.paths.width.min, CONFIG.paths.width.max);
    const material = pick(CONFIG.paths.material);
    const sx = mcx + randInt(-spanX, spanX);
    const sy = mcy + randInt(-spanY, spanY);
    const ex = mcx + randInt(-spanX, spanX);
    const ey = mcy + randInt(-spanY, spanY);
    paintPath(materials, width, height, interior, material, pathWidth, sx, sy, ex, ey);
  }

  // Cleanup. Order matters: roughen the outlines first so the rounding passes have
  // something irregular to round, and run the thickness rule LAST of the shape
  // passes, since jitter and rounding can both leave a 1-tile spur behind.
  jitterBoundaries(materials, width, height, interior);
  for (let pass = 0; pass < CONFIG.groundOverlay.curvaturePasses; pass++) {
    smoothCurvature(materials, width, height, interior, CONFIG.groundOverlay.curvatureThreshold);
  }
  for (let pass = 0; pass < CONFIG.groundOverlay.smoothPasses; pass++) {
    roundBlobs(materials, width, height, interior);
  }

  let erased = eraseUndersizedBlobs(materials, width, height, minFeatureSize);
  let separated = 0;
  let thinned = 0;

  // Separation only erases, which can expose a thin spur; thinning only erases,
  // which can widen a gap but never close one. So a couple of rounds reach a fixed
  // point where both invariants hold at once.
  for (let round = 0; round < 3; round++) {
    const s = separateMaterials(materials, width, height, materialGap);
    const t = enforceMinThickness(materials, width, height, CONFIG.groundOverlay.minThickness);
    separated += s;
    thinned += t;
    if (s === 0 && t === 0) break;
  }

  // Both passes can strand fragments below the size floor.
  erased += eraseUndersizedBlobs(materials, width, height, minFeatureSize);
  thinned += enforceMinThickness(materials, width, height, CONFIG.groundOverlay.minThickness);

  const stats = resolveOverlayGids(materials, overlayLayer, width, height);
  return { ...stats, erased, separated, thinned };
}

/**
 * Marks water as occupied so nothing is ever placed in it, and reports which cells
 * it covers.
 *
 * Water is solid (see isWaterGid), so a container, sign or rock sitting in it would
 * be unreachable, and a spawn point in it would trap the player. Occupancy is the
 * single gate every placement pass already checks, so flagging water here means none
 * of them need to know about water individually.
 */
function markWaterOccupied(overlayLayer, occupancy) {
  let count = 0;
  for (let i = 0; i < overlayLayer.length; i++) {
    if (!isWaterGid(overlayLayer[i])) continue;
    occupancy[i] = true;
    count++;
  }
  return count;
}

/** True if the cell is free of water — i.e. actually standable. */
function isDryLand(overlayLayer, width, x, y) {
  return !isWaterGid(overlayLayer[idx(x, y, width)]);
}

/**
 * Clears water from a door tile and the corridor behind it.
 *
 * A door punched through the perimeter can land on a water blob, and since water
 * blocks, that would make the connection impassable — the map would look connected
 * while being a dead end.
 */
function clearWaterAroundDoor(overlayLayer, width, height, doorX, doorY, inwardX, inwardY) {
  for (let step = -1; step <= 3; step++) {
    const px = doorX + inwardX * step;
    const py = doorY + inwardY * step;
    // Clear the corridor and one tile to either side, so the player can't be
    // pinched by water lapping against the doorway.
    for (let side = -1; side <= 1; side++) {
      const sx = px + (inwardY === 0 ? 0 : side);
      const sy = py + (inwardX === 0 ? 0 : side);
      if (!inBounds(sx, sy, width, height)) continue;
      const i = idx(sx, sy, width);
      if (isWaterGid(overlayLayer[i])) overlayLayer[i] = 0;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Layers 3-5 — decor, objects, structures
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Layer 3 — scatter cosmetic rocks. No collision: the player draws on top of
 * these. Only `rocks.png` exists as decor art so far, so this is deliberately
 * thin; pebbles, flower patches and stairs land in the next pass.
 */
function generateDecor(decorLayer, width, height, structureLayer, occupancy, interior) {
  const { rockGid, density, clusterChance, clusterSize } = CONFIG.decor;

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (structureLayer[i] !== 0) continue;
      if (!interior.mask[i]) continue;
      if (occupancy[i]) continue;

      if (rng() < density) {
        decorLayer[i] = rockGid;

        if (rng() < clusterChance) {
          const cSize = randInt(clusterSize.min, clusterSize.max);
          for (let c = 0; c < cSize; c++) {
            const ncx = x + randInt(-2, 2);
            const ncy = y + randInt(-2, 2);
            if (!inBounds(ncx, ncy, width, height)) continue;
            const ni = idx(ncx, ncy, width);
            if (structureLayer[ni] !== 0 || !interior.mask[ni] || occupancy[ni]) continue;
            decorLayer[ni] = rockGid;
          }
        }
      }
    }
  }
}

/**
 * Layer 5 — horizontal walk-behind wall runs. These go on the structures layer
 * like any other solid tile; the engine derives both the above-player draw order
 * and the sub-tile base collider from the tile's tileset, so nothing here is
 * special-cased.
 *
 * Only horizontal runs are generated: the collider sits along the bottom edge,
 * which blocks north/south movement across the run. A vertical run would need a
 * collider on its side edge instead, so those are out of scope.
 */
function placeOverheadWalls(structureLayer, width, height, occupancy, interior) {
  const { gid, segmentsPerRoom, length, clearance } = CONFIG.overheadWalls;
  const count = randInt(segmentsPerRoom.min, segmentsPerRoom.max);

  for (let s = 0; s < count; s++) {
    const runLength = randInt(length.min, length.max);

    for (let attempt = 0; attempt < 60; attempt++) {
      const sx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - runLength));
      const sy = randInt(interior.minY, interior.maxY);

      // The run plus vertical clearance must be free interior floor, so a segment
      // can never wall off a corridor or box in an object.
      if (!footprintInside(interior, width, height, sx, sy - clearance, runLength, clearance * 2 + 1)) continue;

      let fits = true;
      for (let x = sx; x < sx + runLength && fits; x++) {
        for (let y = sy - clearance; y <= sy + clearance && fits; y++) {
          const i = idx(x, y, width);
          if (structureLayer[i] !== 0 || occupancy[i]) fits = false;
        }
      }
      if (!fits) continue;

      for (let x = sx; x < sx + runLength; x++) {
        const i = idx(x, sy, width);
        structureLayer[i] = gid;
        occupancy[i] = true;
      }
      break;
    }
  }
}

/**
 * DEFERRED (see note 1 above) — paints a rectangular building: a wall ring with a
 * floor pad and one random door gap. Uncalled in this pass; no V2 building art
 * exists yet. Kept intact so it can be revived by restoring CONFIG.buildings and
 * calling this from generateRoom.
 *
 * function generateBuilding(structureLayer, width, height, occupancy, interior) {
 *   const { minSize, maxSize, wallGid, spacing } = CONFIG.buildings;
 *   const bw = randInt(minSize, maxSize);
 *   const bh = randInt(minSize, maxSize);
 *
 *   for (let attempt = 0; attempt < 50; attempt++) {
 *     const bx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - bw));
 *     const by = randInt(interior.minY, Math.max(interior.minY, interior.maxY - bh));
 *     if (bx < 2 || by < 2 || bx + bw >= width - 2 || by + bh >= height - 2) continue;
 *     if (!footprintInside(interior, width, height, bx - spacing, by - spacing,
 *                          bw + spacing * 2, bh + spacing * 2)) continue;
 *
 *     let fits = true;
 *     for (let x = bx - spacing; x < bx + bw + spacing && fits; x++) {
 *       for (let y = by - spacing; y < by + bh + spacing && fits; y++) {
 *         if (!inBounds(x, y, width, height)) { fits = false; break; }
 *         if (structureLayer[idx(x, y, width)] !== 0) { fits = false; break; }
 *         if (occupancy[idx(x, y, width)]) { fits = false; break; }
 *       }
 *     }
 *     if (!fits) continue;
 *
 *     for (let x = bx; x < bx + bw; x++) {
 *       for (let y = by; y < by + bh; y++) {
 *         const edge = x === bx || x === bx + bw - 1 || y === by || y === by + bh - 1;
 *         if (edge) structureLayer[idx(x, y, width)] = wallGid;
 *         occupancy[idx(x, y, width)] = true;
 *       }
 *     }
 *     for (let x = bx - spacing; x < bx + bw + spacing; x++) {
 *       for (let y = by - spacing; y < by + bh + spacing; y++) {
 *         if (inBounds(x, y, width, height)) occupancy[idx(x, y, width)] = true;
 *       }
 *     }
 *
 *     if (rng() < CONFIG.buildings.doorChance) {
 *       const side = randInt(0, 3);
 *       let doorX, doorY;
 *       switch (side) {
 *         case 0: doorX = randInt(bx + 1, bx + bw - 2); doorY = by; break;
 *         case 1: doorX = randInt(bx + 1, bx + bw - 2); doorY = by + bh - 1; break;
 *         case 2: doorX = bx; doorY = randInt(by + 1, by + bh - 2); break;
 *         case 3: doorX = bx + bw - 1; doorY = randInt(by + 1, by + bh - 2); break;
 *       }
 *       structureLayer[idx(doorX, doorY, width)] = 0;
 *     }
 *     return { x: bx, y: by, w: bw, h: bh };
 *   }
 *   return null;
 * }
 */

/**
 * DEFERRED (see note 2 above) — places multi-tile vehicle / military props from
 * the object sheets. Uncalled in this pass; no V2 art for these yet. Revive by
 * calling loadObjectSheets(), passing its `defs` here, and adding its
 * `sheetNames` to the map's `tilesets` array.
 *
 * function placeVehicles(structureLayer, decorLayer, width, height, occupancy, interior, defs) {
 *   if (defs.length === 0) return;
 *   const { perRoom, spacing } = CONFIG.misc;
 *   const count = randInt(perRoom.min, perRoom.max);
 *
 *   for (let v = 0; v < count; v++) {
 *     const vehicle = defs[randInt(0, defs.length - 1)];
 *     const vw = vehicle.width;
 *     const vh = vehicle.height;
 *
 *     for (let attempt = 0; attempt < 80; attempt++) {
 *       const px = randInt(interior.minX, Math.max(interior.minX, interior.maxX - vw));
 *       const py = randInt(interior.minY, Math.max(interior.minY, interior.maxY - vh));
 *       if (!footprintInside(interior, width, height, px - spacing, py - spacing,
 *                            vw + spacing * 2, vh + spacing * 2)) continue;
 *
 *       let fits = true;
 *       for (let x = px - spacing; x < px + vw + spacing && fits; x++) {
 *         for (let y = py - spacing; y < py + vh + spacing && fits; y++) {
 *           if (!inBounds(x, y, width, height)) { fits = false; break; }
 *           if (structureLayer[idx(x, y, width)] !== 0) { fits = false; break; }
 *           if (occupancy[idx(x, y, width)]) { fits = false; break; }
 *         }
 *       }
 *       if (!fits) continue;
 *
 *       for (const tile of vehicle.tiles) {
 *         const i = idx(px + tile.col, py + tile.row, width);
 *         // Walk-behind tiles go on STRUCTURES alongside solid ones: the engine
 *         // reparents them to the overhead container so they draw above entities.
 *         // On GROUND_DECOR they would render UNDER the player instead.
 *         if (tile.solid || tile.walkBehind) structureLayer[i] = tile.gid;
 *         else decorLayer[i] = tile.gid;
 *       }
 *       for (let x = px - spacing; x < px + vw + spacing; x++) {
 *         for (let y = py - spacing; y < py + vh + spacing; y++) {
 *           if (inBounds(x, y, width, height)) occupancy[idx(x, y, width)] = true;
 *         }
 *       }
 *       break;
 *     }
 *   }
 * }
 */

// ─────────────────────────────────────────────────────────────────────────────
// Interactables
//
// Chests, doors, fences and every other destructible stay in `interactables[]`,
// NOT on a tile layer. Their colliders are dynamic — smashing a fence clears its
// collider at runtime — whereas tile colliders are cached as static geometry in
// MapSystem. Moving a destructible onto Layer 4 would break smash-to-clear.
// Layer 4 (`objects`) is reserved for non-destructible tile colliders.
// ─────────────────────────────────────────────────────────────────────────────

function placeContainers(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior) {
  const { containersPerRoom, containerTypes, containerWeights } = CONFIG.interactables;
  const count = randInt(containersPerRoom.min, containersPerRoom.max);

  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = randInt(interior.minX, interior.maxX);
      const y = randInt(interior.minY, interior.maxY);

      if (!isPlayable(x, y, width, height, structureLayer)) continue;
      if (!interior.mask[idx(x, y, width)]) continue;
      if (occupancy[idx(x, y, width)]) continue;

      const type = weightedPick(containerTypes, containerWeights);
      interactables.push({
        id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
        type, x, y,
      });
      occupancy[idx(x, y, width)] = true;
      break;
    }
  }
}

function placeFenceEnclosure(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior) {
  const fenceW = randInt(3, 5);
  const fenceH = randInt(3, 5);

  for (let attempt = 0; attempt < 40; attempt++) {
    const fx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - fenceW));
    const fy = randInt(interior.minY, Math.max(interior.minY, interior.maxY - fenceH));

    if (!footprintInside(interior, width, height, fx - 1, fy - 1, fenceW + 3, fenceH + 3)) continue;

    let fits = true;
    for (let x = fx - 1; x <= fx + fenceW + 1 && fits; x++) {
      for (let y = fy - 1; y <= fy + fenceH + 1 && fits; y++) {
        if (!isPlayable(x, y, width, height, structureLayer) || occupancy[idx(x, y, width)]) {
          fits = false;
        }
      }
    }
    if (!fits) continue;

    for (let x = fx; x <= fx + fenceW; x++) {
      for (let y = fy; y <= fy + fenceH; y++) {
        const isTop = y === fy;
        const isBot = y === fy + fenceH;
        const isLeft = x === fx;
        const isRight = x === fx + fenceW;

        if (!isTop && !isBot && !isLeft && !isRight) continue;

        let type;
        if (isTop && isLeft) type = 'metal_fence_tl';
        else if (isTop && isRight) type = 'metal_fence_tr';
        else if (isBot && isLeft) type = 'metal_fence_bl';
        else if (isBot && isRight) type = 'metal_fence_br';
        else if (isTop) type = 'metal_fence_t';
        else if (isBot) type = 'metal_fence_b';
        else if (isLeft) type = 'metal_fence_l';
        else if (isRight) type = 'metal_fence_r';

        if (isBot && x === fx + Math.floor(fenceW / 2)) type = 'fence_gate';

        interactables.push({
          id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
          type, x, y,
        });
        occupancy[idx(x, y, width)] = true;
      }
    }

    const innerX = fx + Math.floor(fenceW / 2);
    const innerY = fy + Math.floor(fenceH / 2);
    if (!occupancy[idx(innerX, innerY, width)]) {
      interactables.push({
        id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
        type: pick(['metal_crate', 'metal_box']),
        x: innerX, y: innerY,
      });
      occupancy[idx(innerX, innerY, width)] = true;
    }
    return true;
  }
  return false;
}

/** Punch a door through the perimeter ring on the side facing `neighbor`. */
function placeConnectionDoor(interactables, structureLayer, overlayLayer, width, height, room, neighbor, destId, mapId, idCounter) {
  const { wallGid } = CONFIG.perimeter;
  const cx = width / 2;
  const cy = height / 2;

  const dx = neighbor.centerX - room.centerX;
  const dy = neighbor.centerY - room.centerY;
  const angle = Math.atan2(dy, dx);

  let doorX = Math.round(cx);
  let doorY = Math.round(cy);

  for (let r = 1; r < Math.max(width, height); r++) {
    const tx = Math.round(cx + Math.cos(angle) * r);
    const ty = Math.round(cy + Math.sin(angle) * r);
    if (!inBounds(tx, ty, width, height)) break;
    if (structureLayer[idx(tx, ty, width)] === wallGid) {
      doorX = tx;
      doorY = ty;
      break;
    }
    doorX = tx;
    doorY = ty;
  }

  // Clear the door tile and the two tiles behind it, toward the interior.
  const inwardX = Math.round(Math.cos(angle + Math.PI));
  const inwardY = Math.round(Math.sin(angle + Math.PI));

  structureLayer[idx(doorX, doorY, width)] = 0;
  for (let step = 1; step <= 2; step++) {
    const px = doorX + inwardX * step;
    const py = doorY + inwardY * step;
    if (inBounds(px, py, width, height)) structureLayer[idx(px, py, width)] = 0;
  }

  // Water is solid, so a blob lapping over the doorway would make the connection a
  // dead end while still looking connected.
  clearWaterAroundDoor(overlayLayer, width, height, doorX, doorY, inwardX, inwardY);

  // Ensure walls flank the door on both perpendicular sides
  const perpX = Math.round(Math.cos(angle + Math.PI / 2));
  const perpY = Math.round(Math.sin(angle + Math.PI / 2));
  for (const sign of [-1, 1]) {
    const wx = doorX + perpX * sign;
    const wy = doorY + perpY * sign;
    if (inBounds(wx, wy, width, height) && structureLayer[idx(wx, wy, width)] === 0) {
      structureLayer[idx(wx, wy, width)] = wallGid;
    }
  }

  interactables.push({
    id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
    type: CONFIG.connections.doorType,
    x: doorX,
    y: doorY,
    destination: destId,
    requiresKey: CONFIG.connections.requiresKey,
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Main generation
// ─────────────────────────────────────────────────────────────────────────────

function generateRoom(roomConfig, allRooms, roomIdx, connections) {
  const { width, height, difficulty, name, globalX, globalY } = roomConfig;
  const mapId = `${CONFIG.mapPrefix}_${roomIdx}`;

  const baseLayer = createLayer(width, height, 0);
  const overlayLayer = createLayer(width, height, 0);
  const decorLayer = createLayer(width, height, 0);
  const objectLayer = createLayer(width, height, 0);
  const structureLayer = createLayer(width, height, 0);
  const occupancy = new Array(width * height).fill(false);
  const interactables = [];
  const idCounter = [1];

  // 1. Layer 1 — grass base fill + perimeter wall ring on Layer 5.
  generateBaseAndPerimeter(baseLayer, structureLayer, width, height);

  // Interior mask — every object and interactable is placed against this so
  // nothing lands on or outside the wall ring. Computed before doors are punched,
  // since an open door would let the outside flood-fill leak into the room.
  const interior = computeInterior(structureLayer, width, height);

  // 2. Layer 2 — dirt / gravel / water blobs and paths.
  const overlay = generateGroundOverlay(overlayLayer, width, height, interior);
  console.log(`  ${mapId}: overlay — ${overlay.cells} cells, ${overlay.erased} erased (undersized), `
    + `${overlay.separated} erased (material gap), ${overlay.thinned} erased (too thin), `
    + `${overlay.hardEdge} single-side fallback, ${overlay.ambiguousDiagonals} ambiguous diagonals`);

  // Walls are occupied ground for placement purposes.
  for (let i = 0; i < width * height; i++) {
    if (structureLayer[i] !== 0) occupancy[i] = true;
  }

  // Water blocks movement, so treat it as occupied too — nothing may be placed in
  // it, or it would be unreachable.
  const waterCells = markWaterOccupied(overlayLayer, occupancy);
  console.log(`  ${mapId}: ${waterCells} impassable water cells`);

  // 3. Connection doors (interactables, punched through the ring).
  const myConnections = connections.filter(([a, b]) => a === roomIdx || b === roomIdx);
  for (const [a, b] of myConnections) {
    const neighborIdx = a === roomIdx ? b : a;
    const neighbor = allRooms[neighborIdx];
    const destId = `${CONFIG.mapPrefix}_${neighborIdx}`;
    placeConnectionDoor(interactables, structureLayer, overlayLayer, width, height, roomConfig, neighbor, destId, mapId, idCounter);
  }

  // 4. Walk-behind wall runs. Placed before containers: they are structural, and
  // the dense object pass would otherwise leave no free band wide enough.
  placeOverheadWalls(structureLayer, width, height, occupancy, interior);

  // 5. Fence enclosures
  const fenceCount = randInt(CONFIG.interactables.fenceEnclosures.min, CONFIG.interactables.fenceEnclosures.max);
  for (let f = 0; f < fenceCount; f++) {
    placeFenceEnclosure(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior);
  }

  // 6. Containers
  placeContainers(interactables, width, height, occupancy, structureLayer, mapId, idCounter, interior);

  // 7. Signs
  const signCount = randInt(CONFIG.interactables.signsPerRoom.min, CONFIG.interactables.signsPerRoom.max);
  for (let s = 0; s < signCount; s++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const x = randInt(interior.minX, interior.maxX);
      const y = randInt(interior.minY, interior.maxY);
      if (isPlayable(x, y, width, height, structureLayer) && interior.mask[idx(x, y, width)] && !occupancy[idx(x, y, width)]) {
        interactables.push({
          id: `${mapId}_${String(idCounter[0]++).padStart(3, '0')}`,
          type: 'wooden_sign',
          x, y,
          dialog: { pages: [`You are in ${name}. Difficulty: ${difficulty}.`] },
        });
        occupancy[idx(x, y, width)] = true;
        break;
      }
    }
  }

  // 8. Layer 3 — cosmetic decor.
  generateDecor(decorLayer, width, height, structureLayer, occupancy, interior);

  // 9. Spawn point. Must be dry land AND unoccupied — water is solid, so spawning in
  // it would wedge the player inside a collider on a fresh game.
  const isValidSpawn = (x, y) =>
    isPlayable(x, y, width, height, structureLayer)
    && !occupancy[idx(x, y, width)]
    && isDryLand(overlayLayer, width, x, y);

  let spawnX = Math.floor(width / 2);
  let spawnY = Math.floor(height / 2);
  let spawnFound = false;

  for (let r = 0; r < 10 && !spawnFound; r++) {
    const tx = spawnX + randInt(-r, r);
    const ty = spawnY + randInt(-r, r);
    if (!isValidSpawn(tx, ty)) continue;
    spawnX = tx;
    spawnY = ty;
    spawnFound = true;
  }

  // Fallback: the random probes above can all miss on a crowded map, and the map
  // center itself may be water or a container. Sweep the interior for the valid tile
  // nearest the center rather than shipping a spawn point inside a collider.
  if (!spawnFound) {
    let bestDist = Infinity;
    for (let y = interior.minY; y <= interior.maxY; y++) {
      for (let x = interior.minX; x <= interior.maxX; x++) {
        if (!isValidSpawn(x, y)) continue;
        const dx = x - width / 2;
        const dy = y - height / 2;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) { bestDist = dist; spawnX = x; spawnY = y; spawnFound = true; }
      }
    }
  }
  if (!spawnFound) console.warn(`  ${mapId}: WARNING no valid spawn tile found`);

  return {
    id: mapId,
    globalPosistion: { x: globalX, y: globalY },
    name,
    width,
    height,
    tileSize: 16,
    difficulty,
    // Reserved for indoor rooms, which do not exist yet. The minimap gates
    // zoom-out on this: an indoor room opens in ROOM view and must not escalate
    // to WORLD view (see MapMenu.ts). Overworld chunks are always false.
    indoor: false,
    spawnX,
    spawnY,
    tilesets: [
      Material.GRASS,
      Material.DIRT,
      Material.GRAVEL,
      Material.WATER,
      'rocks',
      'wall',
      'wall-overhead',
      // 'door' and 'chest' are registered in tilesets.json for Layer 4, but no
      // tile-based objects are generated yet — doors and chests are still
      // interactables. Add them here when Layer 4 gets populated.
    ],
    layers: [
      { name: LayerName.GROUND_BASE, data: baseLayer },
      { name: LayerName.GROUND_OVERLAY, data: overlayLayer },
      { name: LayerName.GROUND_DECOR, data: decorLayer },
      { name: LayerName.OBJECTS, data: objectLayer },
      { name: LayerName.STRUCTURES, data: structureLayer },
    ],
    interactables,
    ambientMusic: CONFIG.ambientMusic,
    ambientSounds: CONFIG.ambientSounds,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Execute
// ─────────────────────────────────────────────────────────────────────────────

// Delete existing overworld map files before regenerating
readdirSync(CONFIG.outputDir)
  .filter((f) => /^overworld_\d+\.json$/.test(f))
  .forEach((f) => rmSync(join(CONFIG.outputDir, f)));

console.log(`Generating ${CONFIG.rooms.length} maps...`);
console.log(`Output directory: ${CONFIG.outputDir}`);

const placedRooms = scatterRoomPositions(CONFIG.rooms);
const connections = findConnections(placedRooms);

console.log(`\nRoom positions (scattered):`);
placedRooms.forEach((r, i) => {
  console.log(`  [${i}] ${r.name}: ${r.width}x${r.height} at global (${r.globalX}, ${r.globalY})`);
});
console.log(`\nConnections: ${connections.map(([a, b]) => `${a}<>${b}`).join(', ')}`);

const generatedMaps = [];

for (let i = 0; i < placedRooms.length; i++) {
  const roomConfig = placedRooms[i];
  const mapData = generateRoom(roomConfig, placedRooms, i, connections);
  generatedMaps.push(mapData);

  const filename = `${mapData.id}.json`;
  const filepath = join(CONFIG.outputDir, filename);

  writeFileSync(filepath, JSON.stringify(mapData));
  console.log(`  WROTE: ${filename} (${roomConfig.name}, ${roomConfig.width}x${roomConfig.height})`);
}

console.log('\nDone! Generated map IDs:');
generatedMaps.forEach(m => {
  console.log(`  ${m.id} — "${m.name}" at global (${m.globalPosistion.x}, ${m.globalPosistion.y}), size ${m.width}x${m.height}`);
});
