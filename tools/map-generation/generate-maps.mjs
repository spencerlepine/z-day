#!/usr/bin/env node
/**
 * World Map Generator for Z-Day
 * Generates 10 interconnected map rooms with organic circular shapes,
 * scattered across the world like towns rather than a grid.
 *
 * Usage: node generate-maps.mjs
 * Output: ../../src/assets/maps/overworld_N.json (10 files)
 */

import { readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';

const GAME_ROOT = resolve(import.meta.dirname, '..', '..');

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

  // Seed for reproducibility (null = random each run)
  seed: null,

  // Circular perimeter — organic rounded boundary
  perimeter: {
    wallGid: 3204,
    edgeSoftness: 3,
    noiseAmplitude: 3,
    noiseFrequency: 0.12,
    radiusShrink: 0.42,
    outerGrassFringe: 25,
    outerGrassNoise: 0.08,
    // Tiles of unbroken grass immediately outside the wall ring before the
    // patchy fringe starts — guarantees the player never sees the transparent
    // background right past a wall.
    outerGrassSolid: 5,
  },

  // Ground tiles.
  //
  // These are the solid-fill centers of the 3x3 rounded sheets, NOT the old
  // standalone grass.png / dirt.png / gravel.png (3201 / 3202 / 3203). Those
  // were single 64x64 images declared as `columns: 1` tilesets, so the engine
  // squeezed them into one 16px cell and rendered them downscaled 4x — which is
  // where their coarse, obviously-repeating motif came from.
  //
  // Taking the fill from the same sheets that supply the transition tiles also
  // guarantees seamlessness: the center tile of `*-rounded` is pixel-identical
  // to the interior of the corresponding `*-rounded-with-*` sheet, so a plain
  // fill cell and its rounded neighbour share the exact same texture. The old
  // gravel.png was noticeably darker than the gravel baked into the `-with-`
  // sheet backgrounds, so this switch also removes a real seam.
  //
  // The plain (transparent-background) `-rounded` sheets are used here rather
  // than a `-with-` variant precisely because a fill tile has no second
  // material to blend against — their centers are fully opaque, so the
  // transparent edges of those sheets are never sampled.
  ground: {
    baseGid: 3235,  // grass-rounded   (3231) center — row 1, col 1
    pathGid: 3255,  // gravel-rounded  (3251) center — row 1, col 1
  },

  // Rounded / transitional ground tiles.
  //
  // The generation stages below all write plain whole-tile material GIDs
  // (grass / dirt / gravel). `applyGroundTransitions` then runs as a final
  // post-pass over the finished ground layer and rewrites each cell to a
  // rounded (convex) or donut (concave) transition tile based on its
  // 8-neighbourhood. See TERRAIN_PRECEDENCE / SHEET_SHAPE below.
  groundTransitions: {
    // Master switch. Set false to reproduce the old blocky output exactly.
    enabled: true,
    // Connected material blobs smaller than this are not worth rounding — a
    // single stray tile rounded on all four corners reads as a blob of mush.
    // Measured in tiles.
    minFeatureSize: 4,
    // What to do with a blob below `minFeatureSize`:
    //   true  — erase it, repainting it with its most common neighbour material
    //   false — keep it, but leave it as plain square tiles (no rounding)
    // Erasing looks distinctly better for the noise-generated dirt speckle.
    eraseUndersizedFeatures: true,
    // Round the diagonal-only cases using the DONUT sheet's inner corners.
    // These are the tiles that make an enclosed hole read as a smooth circle
    // rather than a square notch. Disable to see the difference.
    roundDiagonalCorners: true,
    // NOTE on path width: `CONFIG.paths.width` must be >= 2 for a path to show
    // two rounded grass banks — at width 1 every path tile has differing
    // neighbours on both sides at once (the N|S / E|W mask cases), which no
    // 3x3 sheet can express, so the whole path falls back to plain tiles and
    // looks exactly like it does today.
  },

  // Dirt patches — organic blotches of bare earth over the grass
  dirt: {
    gid: 3215,  // dirt-rounded (3211) center — row 1, col 1 (see CONFIG.ground)
    // Noise scale: smaller = larger, smoother patches
    frequency: 0.09,
    // Fraction of noise range that becomes dirt (higher = more dirt coverage)
    threshold: 0.42,
    // Patches also spread this far past the wall ring into the grass skirt
    includeOuterSkirt: true,
  },

  // Paths
  paths: {
    count: { min: 2, max: 3 },
    width: 2,
    curveStrength: 0.3,
    curveSegments: 10,
  },

  // Buildings
  buildings: {
    count: { min: 2, max: 5 },
    minSize: 4,
    maxSize: 8,
    wallGid: 1746,
    spacing: 2,
    doorChance: 0.7,
  },

  // Interactables
  interactables: {
    containersPerRoom: { min: 40, max: 60 },
    containerTypes: ['wooden_barrel', 'metal_barrel', 'wooden_crate', 'metal_crate', 'metal_box'],
    containerWeights: [0.3, 0.15, 0.3, 0.15, 0.1],
    signsPerRoom: { min: 2, max: 4 },
    fenceEnclosures: { min: 3, max: 5 },
  },

  // Vehicles (multi-tile objects from map-tiles/*.json, excluding tilesets.json)
  misc: {
    perRoom: { min: 25, max: 40 },
    spacing: 1,
    tilesetDir: join(GAME_ROOT, 'src', 'assets', 'sprites', 'world', 'map-tiles'),
  },

  // Walk-behind wall segments — horizontal runs the player can pass behind.
  // Rendered above entities with a 2px collider at their base (see the
  // `stone-wall-overhead` tileset), so they block horizontally but not visually.
  overheadWalls: {
    gid: 3206,
    segmentsPerRoom: { min: 6, max: 12 },
    length: { min: 4, max: 10 },
    // Tiles of clearance kept above and below a run so it never seals a path
    clearance: 2,
  },

  // Decorations
  decorations: {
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
  ambientMusic: '/sfx/background/bg-ambient-nightlands.mp3',
  ambientSounds: ['/sfx/NPC/shade/shade8.wav', '/sfx/NPC/shade/shade9.wav'],
};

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

// Load vehicle definitions from all object sheet JSONs in map-tiles/ and collidable-objects/
const VEHICLE_DEFS = [];
const objectSheetNames = [];
const objectSheetFiles = [];
const objectSheetDirs = [
  CONFIG.misc.tilesetDir,
  join(GAME_ROOT, 'src', 'assets', 'sprites', 'world', 'collidable-objects'),
];

for (const dir of objectSheetDirs) {
  let files;
  try { files = readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'tilesets.json'); }
  catch { continue; }
  objectSheetFiles.push(...files);
  for (const file of files) {
    const sheetData = JSON.parse(readFileSync(join(dir, file), 'utf-8'));
    if (!sheetData.objects) continue;
    if (sheetData.name && !objectSheetNames.includes(sheetData.name)) objectSheetNames.push(sheetData.name);
    for (const [name, obj] of Object.entries(sheetData.objects)) {
      // Mirrors objectSheetToTileset() in TilesetSystem.ts: on a multi-row object the
      // top row is walk-behind (drawn above entities and NOT solid), so the player can
      // step behind the object's far side. An explicit per-tile `walkBehind` wins.
      const isMultiRow = obj.size.y > 1;
      const tiles = Object.entries(obj.tiles).map(([key, t]) => {
        const parts = key.split('-');
        const col = parseInt(parts[parts.length - 2]);
        const row = parseInt(parts[parts.length - 1]);
        const walkBehind = t.walkBehind ?? (isMultiRow && row === 0);
        return { gid: t.gid, col, row, solid: t.solid && !walkBehind, walkBehind };
      });
      VEHICLE_DEFS.push({ name, width: obj.size.x, height: obj.size.y, tiles });
    }
  }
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
// Map Generation Helpers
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

function isPlayable(x, y, width, height, wallLayer) {
  return inBounds(x, y, width, height) && wallLayer[idx(x, y, width)] === 0;
}

// Generate organic circular perimeter using distance-from-center with noise
function generateCircularPerimeter(wallLayer, groundLayer, width, height) {
  const { wallGid, noiseAmplitude, noiseFrequency, radiusShrink, outerGrassFringe, outerGrassNoise, outerGrassSolid } = CONFIG.perimeter;
  const { baseGid } = CONFIG.ground;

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

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const radius = getRadius(x, y);

      if (dist > radius + outerGrassSolid + outerGrassFringe) {
        // Far outside — empty
        groundLayer[idx(x, y, width)] = 0;
      } else if (dist > radius + outerGrassSolid) {
        // Outer fringe — grass patches thinning out with distance. `t` goes
        // 0 -> 1 across the fringe band, and the noise threshold rises with it
        // so coverage is near-total at the solid band and sparse at the far edge.
        const fn = noise(x * outerGrassNoise + 50, y * outerGrassNoise + 50);
        const t = (dist - radius - outerGrassSolid) / outerGrassFringe;
        if (fn > t) {
          groundLayer[idx(x, y, width)] = baseGid;
        }
      } else if (dist > radius) {
        // Solid grass skirt just past the wall — always filled, no gaps
        groundLayer[idx(x, y, width)] = baseGid;
      } else if (dist > radius - 3) {
        // Wall ring for sealing
        wallLayer[idx(x, y, width)] = wallGid;
        groundLayer[idx(x, y, width)] = baseGid;
      } else {
        // Interior — always base floor tile
        groundLayer[idx(x, y, width)] = baseGid;
      }
    }
  }

  sealPerimeterGaps(wallLayer, width, height);
  fillGrassSkirt(wallLayer, groundLayer, width, height);
}

// Guarantee ground within `outerGrassSolid` tiles of every wall. The radial
// bands above give the skirt its organic shape, but where a room's noisy radius
// nearly fills the map the band can get clipped, leaving transparent gaps just
// past a wall. This BFS dilation from the wall tiles closes those directly.
function fillGrassSkirt(wallLayer, groundLayer, width, height) {
  const { outerGrassSolid } = CONFIG.perimeter;
  const { baseGid } = CONFIG.ground;

  const dist = new Int16Array(width * height).fill(-1);
  const queue = [];
  for (let i = 0; i < width * height; i++) {
    if (wallLayer[i] !== 0) { dist[i] = 0; queue.push(i % width, Math.floor(i / width)); }
  }

  let qi = 0;
  while (qi < queue.length) {
    const qx = queue[qi++];
    const qy = queue[qi++];
    const d = dist[idx(qx, qy, width)];
    if (d >= outerGrassSolid) continue;
    for (const [nx, ny] of [[qx - 1, qy], [qx + 1, qy], [qx, qy - 1], [qx, qy + 1]]) {
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (dist[ni] !== -1) continue;
      dist[ni] = d + 1;
      if (groundLayer[ni] === 0) groundLayer[ni] = baseGid;
      queue.push(nx, ny);
    }
  }
}

// Flood-fill from all edge tiles inward. Any non-wall tile reachable from the
// edge without crossing a wall is outside the room — if it's also not already
// walled and is adjacent to the interior, it's a gap. We seal those.
function sealPerimeterGaps(wallLayer, width, height) {
  const { wallGid } = CONFIG.perimeter;
  const visited = new Uint8Array(width * height);

  // BFS from all edge tiles that are not walls
  const queue = [];
  for (let x = 0; x < width; x++) {
    if (wallLayer[idx(x, 0, width)] === 0) { queue.push(x, 0); visited[idx(x, 0, width)] = 1; }
    if (wallLayer[idx(x, height - 1, width)] === 0) { queue.push(x, height - 1); visited[idx(x, height - 1, width)] = 1; }
  }
  for (let y = 1; y < height - 1; y++) {
    if (wallLayer[idx(0, y, width)] === 0) { queue.push(0, y); visited[idx(0, y, width)] = 1; }
    if (wallLayer[idx(width - 1, y, width)] === 0) { queue.push(width - 1, y); visited[idx(width - 1, y, width)] = 1; }
  }

  let qi = 0;
  while (qi < queue.length) {
    const qx = queue[qi++];
    const qy = queue[qi++];
    for (const [nx, ny] of [[qx-1,qy],[qx+1,qy],[qx,qy-1],[qx,qy+1]]) {
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (visited[ni] || wallLayer[ni] !== 0) continue;
      visited[ni] = 1;
      queue.push(nx, ny);
    }
  }

  // Any non-wall tile NOT visited from the edge is interior (good).
  // Any non-wall tile that IS visited but has an interior (non-visited, non-wall)
  // neighbor is a gap — seal it.
  for (let x = 1; x < width - 1; x++) {
    for (let y = 1; y < height - 1; y++) {
      const i = idx(x, y, width);
      if (wallLayer[i] !== 0) continue;
      if (!visited[i]) continue; // interior tile, fine

      // This tile is reachable from outside. Check if it borders interior.
      let bordersInterior = false;
      for (const [nx, ny] of [[x-1,y],[x+1,y],[x,y-1],[x,y+1]]) {
        if (!inBounds(nx, ny, width, height)) continue;
        const ni = idx(nx, ny, width);
        if (wallLayer[ni] === 0 && !visited[ni]) {
          bordersInterior = true;
          break;
        }
      }
      if (bordersInterior) {
        wallLayer[i] = wallGid;
      }
    }
  }
}

// Compute the set of tiles enclosed by the perimeter wall. Flood-fills the
// non-wall tiles reachable from the map edge (= outside), then everything
// non-wall that wasn't reached is interior. Also returns the interior bounding
// box so placement sampling can aim inside the perimeter instead of the whole map.
function computeInterior(wallLayer, width, height) {
  const outside = new Uint8Array(width * height);
  const queue = [];

  const seed = (x, y) => {
    const i = idx(x, y, width);
    if (wallLayer[i] === 0 && !outside[i]) { outside[i] = 1; queue.push(x, y); }
  };
  for (let x = 0; x < width; x++) { seed(x, 0); seed(x, height - 1); }
  for (let y = 0; y < height; y++) { seed(0, y); seed(width - 1, y); }

  let qi = 0;
  while (qi < queue.length) {
    const qx = queue[qi++];
    const qy = queue[qi++];
    for (const [nx, ny] of [[qx - 1, qy], [qx + 1, qy], [qx, qy - 1], [qx, qy + 1]]) {
      if (!inBounds(nx, ny, width, height)) continue;
      const ni = idx(nx, ny, width);
      if (outside[ni] || wallLayer[ni] !== 0) continue;
      outside[ni] = 1;
      queue.push(nx, ny);
    }
  }

  const mask = new Uint8Array(width * height);
  let minX = width, maxX = -1, minY = height, maxY = -1;
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (wallLayer[i] !== 0 || outside[i]) continue;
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

// True only if the whole w×h footprint at (x,y) sits inside the perimeter.
function footprintInside(interior, width, height, x, y, w, h) {
  for (let ix = x; ix < x + w; ix++) {
    for (let iy = y; iy < y + h; iy++) {
      if (!inBounds(ix, iy, width, height)) return false;
      if (!interior.mask[idx(ix, iy, width)]) return false;
    }
  }
  return true;
}

// Scatter organic dirt patches over the grass. Uses a second noise field at a
// low frequency so patches read as large connected blotches rather than static.
// Only repaints tiles that are currently plain grass — paths, building floors,
// and vehicle tiles are laid down later or already special-cased.
function generateDirtPatches(groundLayer, wallLayer, width, height, interior) {
  const { gid, frequency, threshold, includeOuterSkirt } = CONFIG.dirt;
  const { baseGid } = CONFIG.ground;

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      const i = idx(x, y, width);
      if (wallLayer[i] !== 0) continue;
      if (groundLayer[i] !== baseGid) continue;
      if (!includeOuterSkirt && !interior.mask[i]) continue;

      // Offset the sample origin so dirt doesn't correlate with the grass fringe
      const n = noise(x * frequency + 300, y * frequency + 300);
      if (n < threshold) groundLayer[i] = gid;
    }
  }
}

// Generate a curved path between two points
function generatePath(groundLayer, width, height, wallLayer, startX, startY, endX, endY) {
  const { pathGid } = CONFIG.ground;
  const { width: pathWidth, curveStrength, curveSegments } = CONFIG.paths;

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

      for (let pw = -Math.floor(pathWidth / 2); pw <= Math.floor(pathWidth / 2); pw++) {
        for (let ph = -Math.floor(pathWidth / 2); ph <= Math.floor(pathWidth / 2); ph++) {
          const px = pcx + pw;
          const py = pcy + ph;
          if (inBounds(px, py, width, height) && wallLayer[idx(px, py, width)] === 0) {
            groundLayer[idx(px, py, width)] = pathGid;
          }
        }
      }
    }
  }
}

// Generate a building
function generateBuilding(wallLayer, groundLayer, width, height, occupancy, interior) {
  const { minSize, maxSize, wallGid, spacing } = CONFIG.buildings;

  const bw = randInt(minSize, maxSize);
  const bh = randInt(minSize, maxSize);

  for (let attempt = 0; attempt < 50; attempt++) {
    const bx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - bw));
    const by = randInt(interior.minY, Math.max(interior.minY, interior.maxY - bh));

    if (bx < 2 || by < 2 || bx + bw >= width - 2 || by + bh >= height - 2) continue;
    // Keep the building (plus its spacing margin) fully inside the wall perimeter
    if (!footprintInside(interior, width, height, bx - spacing, by - spacing, bw + spacing * 2, bh + spacing * 2)) continue;

    let fits = true;
    for (let x = bx - spacing; x < bx + bw + spacing && fits; x++) {
      for (let y = by - spacing; y < by + bh + spacing && fits; y++) {
        if (!inBounds(x, y, width, height)) { fits = false; break; }
        if (wallLayer[idx(x, y, width)] !== 0) { fits = false; break; }
        if (occupancy[idx(x, y, width)]) { fits = false; break; }
      }
    }
    if (!fits) continue;

    for (let x = bx; x < bx + bw; x++) {
      for (let y = by; y < by + bh; y++) {
        if (x === bx || x === bx + bw - 1 || y === by || y === by + bh - 1) {
          wallLayer[idx(x, y, width)] = wallGid;
        } else {
          groundLayer[idx(x, y, width)] = CONFIG.ground.baseGid;
        }
        occupancy[idx(x, y, width)] = true;
      }
    }

    for (let x = bx - spacing; x < bx + bw + spacing; x++) {
      for (let y = by - spacing; y < by + bh + spacing; y++) {
        if (inBounds(x, y, width, height)) {
          occupancy[idx(x, y, width)] = true;
        }
      }
    }

    if (rng() < CONFIG.buildings.doorChance) {
      const side = randInt(0, 3);
      let doorX, doorY;
      switch (side) {
        case 0: doorX = randInt(bx + 1, bx + bw - 2); doorY = by; break;
        case 1: doorX = randInt(bx + 1, bx + bw - 2); doorY = by + bh - 1; break;
        case 2: doorX = bx; doorY = randInt(by + 1, by + bh - 2); break;
        case 3: doorX = bx + bw - 1; doorY = randInt(by + 1, by + bh - 2); break;
      }
      wallLayer[idx(doorX, doorY, width)] = 0;
      groundLayer[idx(doorX, doorY, width)] = CONFIG.ground.baseGid;
    }

    return { x: bx, y: by, w: bw, h: bh };
  }
  return null;
}

// Place containers
function placeContainers(interactables, width, height, occupancy, wallLayer, mapId, idCounter, interior) {
  const { containersPerRoom, containerTypes, containerWeights } = CONFIG.interactables;
  const count = randInt(containersPerRoom.min, containersPerRoom.max);

  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = randInt(interior.minX, interior.maxX);
      const y = randInt(interior.minY, interior.maxY);

      if (!isPlayable(x, y, width, height, wallLayer)) continue;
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

// Place decorations
function generateDecorations(decoLayer, groundLayer, width, height, wallLayer, occupancy, interior) {
  const { rockGid, density, clusterChance, clusterSize } = CONFIG.decorations;
  const { baseGid } = CONFIG.ground;

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      if (wallLayer[idx(x, y, width)] !== 0) continue;
      if (!interior.mask[idx(x, y, width)]) continue;
      if (occupancy[idx(x, y, width)]) continue;
      if (groundLayer[idx(x, y, width)] === 0) continue;

      if (rng() < density) {
        decoLayer[idx(x, y, width)] = rockGid;
        if (groundLayer[idx(x, y, width)] === 0) groundLayer[idx(x, y, width)] = baseGid;

        if (rng() < clusterChance) {
          const cSize = randInt(clusterSize.min, clusterSize.max);
          for (let c = 0; c < cSize; c++) {
            const ncx = x + randInt(-2, 2);
            const ncy = y + randInt(-2, 2);
            if (inBounds(ncx, ncy, width, height)
              && wallLayer[idx(ncx, ncy, width)] === 0
              && interior.mask[idx(ncx, ncy, width)]
              && !occupancy[idx(ncx, ncy, width)]
              && groundLayer[idx(ncx, ncy, width)] !== 0) {
              decoLayer[idx(ncx, ncy, width)] = rockGid;
              if (groundLayer[idx(ncx, ncy, width)] === 0) groundLayer[idx(ncx, ncy, width)] = baseGid;
            }
          }
        }
      }
    }
  }
}

// Place fence enclosure
function placeFenceEnclosure(interactables, width, height, occupancy, wallLayer, mapId, idCounter, interior) {
  const fenceW = randInt(3, 5);
  const fenceH = randInt(3, 5);

  for (let attempt = 0; attempt < 40; attempt++) {
    const fx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - fenceW));
    const fy = randInt(interior.minY, Math.max(interior.minY, interior.maxY - fenceH));

    // Enclosure plus its 1-tile margin must sit fully inside the wall perimeter
    if (!footprintInside(interior, width, height, fx - 1, fy - 1, fenceW + 3, fenceH + 3)) continue;

    let fits = true;
    for (let x = fx - 1; x <= fx + fenceW + 1 && fits; x++) {
      for (let y = fy - 1; y <= fy + fenceH + 1 && fits; y++) {
        if (!isPlayable(x, y, width, height, wallLayer) || occupancy[idx(x, y, width)]) {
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

// Place horizontal walk-behind wall runs. These go on the walls layer like any
// other solid tile — the engine derives both the above-player draw order and the
// 2px base collider from the tile's tileset, so nothing here is special-cased.
//
// Only horizontal runs are generated: the collider sits along the bottom edge, which
// blocks north/south movement across the run. A vertical run would need a collider on
// its side edge instead, so those are out of scope.
function placeOverheadWalls(wallLayer, groundLayer, width, height, occupancy, interior) {
  const { gid, segmentsPerRoom, length, clearance } = CONFIG.overheadWalls;
  const count = randInt(segmentsPerRoom.min, segmentsPerRoom.max);

  for (let s = 0; s < count; s++) {
    const runLength = randInt(length.min, length.max);

    for (let attempt = 0; attempt < 60; attempt++) {
      const sx = randInt(interior.minX, Math.max(interior.minX, interior.maxX - runLength));
      const sy = randInt(interior.minY, interior.maxY);

      // The run itself plus vertical clearance must be free interior floor, so a
      // segment can never wall off a corridor or box in an object.
      if (!footprintInside(interior, width, height, sx, sy - clearance, runLength, clearance * 2 + 1)) continue;

      let fits = true;
      for (let x = sx; x < sx + runLength && fits; x++) {
        for (let y = sy - clearance; y <= sy + clearance && fits; y++) {
          const i = idx(x, y, width);
          if (wallLayer[i] !== 0 || occupancy[i]) fits = false;
        }
      }
      if (!fits) continue;

      for (let x = sx; x < sx + runLength; x++) {
        const i = idx(x, sy, width);
        wallLayer[i] = gid;
        occupancy[i] = true;
      }
      break;
    }
  }
}

// Place misc (multi-tile objects)
function placeVehicles(wallLayer, groundLayer, width, height, occupancy, interior) {
  if (VEHICLE_DEFS.length === 0) return;
  const { perRoom, spacing } = CONFIG.misc;
  const count = randInt(perRoom.min, perRoom.max);

  for (let v = 0; v < count; v++) {
    const vehicle = VEHICLE_DEFS[randInt(0, VEHICLE_DEFS.length - 1)];
    const vw = vehicle.width;
    const vh = vehicle.height;

    for (let attempt = 0; attempt < 80; attempt++) {
      const px = randInt(interior.minX, Math.max(interior.minX, interior.maxX - vw));
      const py = randInt(interior.minY, Math.max(interior.minY, interior.maxY - vh));

      // Vehicle plus its spacing margin must sit fully inside the wall perimeter
      if (!footprintInside(interior, width, height, px - spacing, py - spacing, vw + spacing * 2, vh + spacing * 2)) continue;

      let fits = true;
      for (let x = px - spacing; x < px + vw + spacing && fits; x++) {
        for (let y = py - spacing; y < py + vh + spacing && fits; y++) {
          if (!inBounds(x, y, width, height)) { fits = false; break; }
          if (wallLayer[idx(x, y, width)] !== 0) { fits = false; break; }
          if (occupancy[idx(x, y, width)]) { fits = false; break; }
        }
      }
      if (!fits) continue;

      const coveredSet = new Set(vehicle.tiles.map(t => `${t.col},${t.row}`));
      for (let x = 0; x < vw; x++) {
        for (let y = 0; y < vh; y++) {
          if (!coveredSet.has(`${x},${y}`)) {
            groundLayer[idx(px + x, py + y, width)] = CONFIG.ground.baseGid;
          }
        }
      }
      for (const tile of vehicle.tiles) {
        const tx = px + tile.col;
        const ty = py + tile.row;
        // Walk-behind tiles go on the walls layer alongside solid ones: the engine
        // reparents them to the overhead container so they draw above entities. Putting
        // them on the ground layer would render them *under* the player instead.
        if (tile.solid || tile.walkBehind) {
          wallLayer[idx(tx, ty, width)] = tile.gid;
        } else {
          groundLayer[idx(tx, ty, width)] = tile.gid;
        }
      }

      for (let x = px - spacing; x < px + vw + spacing; x++) {
        for (let y = py - spacing; y < py + vh + spacing; y++) {
          if (inBounds(x, y, width, height)) {
            occupancy[idx(x, y, width)] = true;
          }
        }
      }
      break;
    }
  }
}

// Place connection door — finds edge of circular room facing the neighbor
function placeConnectionDoor(interactables, wallLayer, groundLayer, width, height, room, neighbor, destId, mapId, idCounter) {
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
    if (wallLayer[idx(tx, ty, width)] === wallGid) {
      doorX = tx;
      doorY = ty;
      break;
    }
    doorX = tx;
    doorY = ty;
  }

  // Clear only the door tile and the tile behind it (toward interior).
  const inwardX = Math.round(Math.cos(angle + Math.PI));
  const inwardY = Math.round(Math.sin(angle + Math.PI));

  wallLayer[idx(doorX, doorY, width)] = 0;
  if (groundLayer[idx(doorX, doorY, width)] === 0) {
    groundLayer[idx(doorX, doorY, width)] = CONFIG.ground.baseGid;
  }

  for (let step = 1; step <= 2; step++) {
    const px = doorX + inwardX * step;
    const py = doorY + inwardY * step;
    if (inBounds(px, py, width, height)) {
      wallLayer[idx(px, py, width)] = 0;
      if (groundLayer[idx(px, py, width)] === 0) {
        groundLayer[idx(px, py, width)] = CONFIG.ground.baseGid;
      }
    }
  }

  // Ensure walls flank the door on both perpendicular sides
  const perpX = Math.round(Math.cos(angle + Math.PI / 2));
  const perpY = Math.round(Math.sin(angle + Math.PI / 2));
  for (const sign of [-1, 1]) {
    const wx = doorX + perpX * sign;
    const wy = doorY + perpY * sign;
    if (inBounds(wx, wy, width, height) && wallLayer[idx(wx, wy, width)] === 0) {
      wallLayer[idx(wx, wy, width)] = wallGid;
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
// Rounded / transitional ground tiles
//
// Every generation stage above writes only plain whole-tile material GIDs. This
// section is the single post-pass that turns those hard 90° stair-steps into
// rounded blobs, by inspecting each cell's 8-neighbourhood and swapping in a
// tile from one of the 3×3 transition sheets registered in tilesets.json.
// ─────────────────────────────────────────────────────────────────────────────

// The three whole-tile ground materials, and the only consistent stacking order
// the painted art supports: grass rounds over dirt and gravel, dirt rounds over
// gravel, gravel is never the top material. Higher rank = drawn on top.
const Material = {
  GRAVEL: 'gravel',
  DIRT: 'dirt',
  GRASS: 'grass',
};

const TERRAIN_PRECEDENCE = {
  [Material.GRAVEL]: 0,
  [Material.DIRT]: 1,
  [Material.GRASS]: 2,
};

const MATERIAL_GIDS = {
  [Material.GRASS]: CONFIG.ground.baseGid,
  [Material.DIRT]: CONFIG.dirt.gid,
  [Material.GRAVEL]: CONFIG.ground.pathGid,
};

const GID_TO_MATERIAL = new Map(
  Object.entries(MATERIAL_GIDS).map(([material, gid]) => [gid, material])
);

// Sheets that supply the plain solid-fill center tile for each material (the
// GIDs in CONFIG.ground / CONFIG.dirt). These replace the old standalone
// grass / dirt / gravel tilesets — see the comment on CONFIG.ground.
const FILL_TILESET_NAMES = ['grass-rounded', 'dirt-rounded', 'gravel-rounded'];

// Which 3×3 sheet to use for a given (top material over background material)
// pair. Only the opaque `-with-` sheets are listed: their background is baked
// into the pixels, which is what lets the whole map stay on one ground layer.
// The transparent-background variants in tilesets.json are a fallback for a
// future layered-floor design and are deliberately unused here.
const TRANSITION_SHEETS = {
  [`${Material.GRASS}|${Material.DIRT}`]: {
    rounded: { name: 'grass-rounded-with-dirt', firstgid: 3281 },
    donut: { name: 'grass-donut-with-dirt', firstgid: 3271 },
  },
  [`${Material.GRASS}|${Material.GRAVEL}`]: {
    rounded: { name: 'grass-rounded-with-gravel', firstgid: 3321 },
    donut: { name: 'grass-donut-with-gravel', firstgid: 3311 },
  },
  [`${Material.DIRT}|${Material.GRAVEL}`]: {
    rounded: { name: 'dirt-rounded-with-gravel', firstgid: 3301 },
    donut: { name: 'dirt-donut-with-gravel', firstgid: 3291 },
  },
};

const TRANSITION_TILESET_NAMES = Object.values(TRANSITION_SHEETS)
  .flatMap((pair) => [pair.rounded.name, pair.donut.name]);

const SheetShape = {
  ROUNDED: 'rounded',
  DONUT: 'donut',
};

// Both sheets are 3 columns × 3 rows of 16×16 tiles, row-major.
const SHEET_COLUMNS = 3;

function sheetGid(sheet, row, col) {
  return sheet.firstgid + row * SHEET_COLUMNS + col;
}

// Cardinal neighbour bits. A bit is SET when that neighbour belongs to the same
// blob (same-or-higher precedence material, or a non-material tile we must not
// cut into). It is CLEAR when the neighbour is background.
const N = 1, E = 2, S = 4, W = 8;

// BITMASK -> {shape, row, col}, keyed by the 4-bit cardinal mask.
//
// ROUNDED sheet layout          DONUT sheet layout
//   0,0 tl_round  0,1 top     0,0 tl_inner  0,1 top_inner
//   1,0 left      1,1 fill    1,0 l_inner   1,1 hole
//   2,0 bl_round  2,1 bottom  2,2 br_inner  ...
//
// A cleared cardinal bit means "background lies that way", so we want the
// ROUNDED tile whose open side faces it. Two adjacent cleared bits give a
// convex corner. Opposite cleared bits (N+S or E+W) and three-or-more cleared
// bits describe a one-tile-wide spur that no 3×3 sheet can draw — those map to
// null and fall back to the plain whole tile.
const CARDINAL_TILE_TABLE = {
  [N | E | S | W]: null,                                   // fully enclosed — diagonals decide
  [E | S | W]: { shape: SheetShape.ROUNDED, row: 0, col: 1 }, // open north
  [N | S | W]: { shape: SheetShape.ROUNDED, row: 1, col: 2 }, // open east
  [N | E | W]: { shape: SheetShape.ROUNDED, row: 2, col: 1 }, // open south
  [N | E | S]: { shape: SheetShape.ROUNDED, row: 1, col: 0 }, // open west
  [S | W]: { shape: SheetShape.ROUNDED, row: 0, col: 2 },     // open north+east
  [S | E]: { shape: SheetShape.ROUNDED, row: 0, col: 0 },     // open north+west
  [N | W]: { shape: SheetShape.ROUNDED, row: 2, col: 2 },     // open south+east
  [N | E]: { shape: SheetShape.ROUNDED, row: 2, col: 0 },     // open south+west
  [E | W]: null,                                             // open N+S — 1-wide spur
  [N | S]: null,                                             // open E+W — 1-wide spur
  [N]: null, [E]: null, [S]: null, [W]: null, 0: null,       // 3+ open sides — stray tile
};

// When all four cardinals belong to the blob but a diagonal does not, the
// background pokes in as a concave notch — that is what the DONUT sheet's inner
// corners are for. The donut sheet is drawn as a hole at (1,1) surrounded by
// eight wrapping tiles, so the tile we want sits *opposite* the notch: a cell
// with background to its north-west is the sheet's bottom-right inner corner.
const DIAGONAL_TILE_TABLE = [
  { dx: -1, dy: -1, tile: { shape: SheetShape.DONUT, row: 2, col: 2 } }, // NW notch
  { dx: 1, dy: -1, tile: { shape: SheetShape.DONUT, row: 2, col: 0 } },  // NE notch
  { dx: -1, dy: 1, tile: { shape: SheetShape.DONUT, row: 0, col: 2 } },  // SW notch
  { dx: 1, dy: 1, tile: { shape: SheetShape.DONUT, row: 0, col: 0 } },   // SE notch
];

const CARDINAL_OFFSETS = [
  { dx: 0, dy: -1, bit: N },
  { dx: 1, dy: 0, bit: E },
  { dx: 0, dy: 1, bit: S },
  { dx: -1, dy: 0, bit: W },
];

function materialOf(gid) {
  return GID_TO_MATERIAL.get(gid) ?? null;
}

/**
 * Label 4-connected components of each plain material across the ground layer.
 * Returns { label, sizes } where `label` is a per-cell component id (-1 for
 * cells holding something that is not a plain material) and `sizes[id]` is that
 * component's tile count.
 */
function labelMaterialBlobs(groundLayer, width, height) {
  const label = new Int32Array(width * height).fill(-1);
  const sizes = [];

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const start = idx(x, y, width);
      if (label[start] !== -1) continue;
      const material = materialOf(groundLayer[start]);
      if (!material) continue;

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
          if (materialOf(groundLayer[ni]) !== material) continue;
          label[ni] = id;
          queue.push(nx, ny);
        }
      }
      sizes.push(size);
    }
  }

  return { label, sizes };
}

/**
 * Repaint every blob smaller than `minFeatureSize` with its most common
 * neighbouring material. Single stray tiles look worse rounded than square, and
 * erasing them also stops the noise speckle from producing a field of unpaired
 * convex corners. Returns the number of tiles repainted.
 */
function eraseUndersizedBlobs(groundLayer, width, height, blobs, minFeatureSize) {
  const replacement = new Map(); // blob id -> gid
  const votes = new Map();       // blob id -> Map<gid, count>

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const id = blobs.label[i];
      if (id === -1 || blobs.sizes[id] >= minFeatureSize) continue;

      if (!votes.has(id)) votes.set(id, new Map());
      const tally = votes.get(id);
      for (const { dx, dy } of CARDINAL_OFFSETS) {
        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny, width, height)) continue;
        const ni = idx(nx, ny, width);
        if (blobs.label[ni] === id) continue;
        const material = materialOf(groundLayer[ni]);
        if (!material) continue;
        tally.set(groundLayer[ni], (tally.get(groundLayer[ni]) ?? 0) + 1);
      }
    }
  }

  for (const [id, tally] of votes) {
    let bestGid = null;
    let bestCount = 0;
    for (const [gid, count] of tally) {
      if (count > bestCount) { bestCount = count; bestGid = gid; }
    }
    if (bestGid !== null) replacement.set(id, bestGid);
  }

  let repainted = 0;
  for (let i = 0; i < width * height; i++) {
    const id = blobs.label[i];
    if (id === -1) continue;
    const gid = replacement.get(id);
    if (gid === undefined) continue;
    groundLayer[i] = gid;
    repainted++;
  }
  return repainted;
}

/**
 * Final ground pass: rewrite plain material GIDs to rounded / donut transition
 * GIDs. Runs over the whole ground layer, so dirt blotches, gravel paths,
 * building pads and door aprons are all covered in one place.
 *
 * A neighbour counts as "part of this blob" when it holds a material of the
 * same or higher precedence, when it is empty, or when it holds a tile that is
 * not a plain material at all (a vehicle decal, say) — we must not carve a
 * rounded edge against something we don't understand.
 */
function applyGroundTransitions(groundLayer, width, height, mapId) {
  const { enabled, minFeatureSize, eraseUndersizedFeatures, roundDiagonalCorners } = CONFIG.groundTransitions;
  if (!enabled) return { rounded: 0, donut: 0, fallback: 0, erased: 0, ambiguousDiagonals: 0 };

  const blobs = labelMaterialBlobs(groundLayer, width, height);

  let erased = 0;
  let smallBlobs = blobs;
  if (eraseUndersizedFeatures && minFeatureSize > 1) {
    erased = eraseUndersizedBlobs(groundLayer, width, height, blobs, minFeatureSize);
    // Erasing merges blobs, so re-label before deciding what to round.
    smallBlobs = labelMaterialBlobs(groundLayer, width, height);
  }

  const source = groundLayer.slice();
  const stats = { rounded: 0, donut: 0, fallback: 0, erased, ambiguousDiagonals: 0 };
  const unsupportedPairs = new Set();

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = idx(x, y, width);
      const material = materialOf(source[i]);
      if (!material) continue;

      // Leave features we chose not to round as plain square tiles.
      const id = smallBlobs.label[i];
      if (id !== -1 && smallBlobs.sizes[id] < minFeatureSize) continue;

      const rank = TERRAIN_PRECEDENCE[material];

      // Classify the 8 neighbours and find the background material to blend
      // against — the lowest-precedence foreign neighbour, for most contrast.
      let mask = 0;
      let background = null;
      const neighbourMaterial = (nx, ny) => {
        if (!inBounds(nx, ny, width, height)) return material;
        const ng = source[idx(nx, ny, width)];
        if (ng === 0) return material;
        return materialOf(ng) ?? material;
      };

      const consider = (nx, ny) => {
        const nm = neighbourMaterial(nx, ny);
        if (TERRAIN_PRECEDENCE[nm] >= rank) return true;
        if (background === null || TERRAIN_PRECEDENCE[nm] < TERRAIN_PRECEDENCE[background]) {
          background = nm;
        }
        return false;
      };

      for (const { dx, dy, bit } of CARDINAL_OFFSETS) {
        if (consider(x + dx, y + dy)) mask |= bit;
      }
      const openDiagonals = [];
      for (const entry of DIAGONAL_TILE_TABLE) {
        if (!consider(x + entry.dx, y + entry.dy)) openDiagonals.push(entry);
      }

      if (background === null) continue; // interior fill — plain tile is correct

      const pair = TRANSITION_SHEETS[`${material}|${background}`];
      if (!pair) {
        // No painted sheet covers this adjacency. Keep the plain tile.
        unsupportedPairs.add(`${material} over ${background}`);
        stats.fallback++;
        continue;
      }

      let tile = CARDINAL_TILE_TABLE[mask] ?? null;
      if (!tile && mask === (N | E | S | W)) {
        if (!roundDiagonalCorners || openDiagonals.length === 0) continue;
        // More than one open diagonal is a notch no single tile can draw; take
        // the first in a fixed order so the result stays deterministic.
        if (openDiagonals.length > 1) stats.ambiguousDiagonals++;
        tile = openDiagonals[0].tile;
      }
      if (!tile) { stats.fallback++; continue; }

      groundLayer[i] = sheetGid(pair[tile.shape], tile.row, tile.col);
      if (tile.shape === SheetShape.DONUT) stats.donut++;
      else stats.rounded++;
    }
  }

  for (const combo of unsupportedPairs) {
    console.warn(`  WARN: ${mapId}: no transition sheet for ${combo} — using plain tiles`);
  }

  return stats;
}

// ─────────────────────────────────────────────────────────────────────────────
// FUTURE: rounded walls
//
// Walls are deliberately out of scope for this pass, but the machinery above
// generalises to them with no changes to the bitmask logic itself. When round
// wall art exists, the recipe is:
//
//  1. Paint two 3×3 sheets per wall material, exactly like the ground ones:
//     a ROUNDED sheet (convex outer corners — the outside of a wall ring) and a
//     DONUT sheet (concave inner corners — where a wall wraps a courtyard).
//     Register them in tilesets.json with `columns: 3, rows: 3`.
//  2. Add a `WALL_TRANSITION_SHEETS` map keyed the same way, for
//     `perimeter.wallGid` (3204) and `overheadWalls.gid` (3206).
//  3. Run a second post-pass over `wallLayer` with the same
//     CARDINAL_TILE_TABLE / DIAGONAL_TILE_TABLE, treating "is a wall" as the
//     in-blob predicate instead of terrain precedence. The perimeter ring is
//     ~3 tiles thick (see generateCircularPerimeter), so both the outer and the
//     inner face need rounding, which is why both sheet shapes are required.
//
// Two things must change outside the generator:
//
//  - `sealPerimeterGaps` runs BEFORE any such pass and must keep doing so: it
//     asserts the ring is watertight by writing `wallGid` into gaps. A rounded
//     pass has to be strictly cosmetic and run after it, or a re-rounded tile
//     could reopen a gap the sealer just closed. It also means the sealer's
//     `wallLayer[i] === 0` / `!== 0` tests stay valid — never compare against
//     `wallGid` directly once multiple wall GIDs exist. `placeConnectionDoor`
//     already does compare `=== wallGid`, so it must either run before the pass
//     (it does today) or be widened to a set membership test.
//  - Every new wall GID needs a `solid` entry in tilesets.json, and the corner
//     tiles want a `tileCollider` box matching their painted extent — a convex
//     corner tile is only ~half solid, so reusing the full-tile collider would
//     leave an invisible square lip. `stone-wall-overhead` already shows the
//     shape of that (`{x:0, y:14, width:16, height:2}`); corners would need
//     per-GID colliders, which today are per-tileset. Making `tileCollider`
//     accept a `{ [gid]: box }` map is the smallest change that unblocks it.
// ─────────────────────────────────────────────────────────────────────────────

// ─────────────────────────────────────────────────────────────────────────────
// Main generation
// ─────────────────────────────────────────────────────────────────────────────

function generateRoom(roomConfig, allRooms, roomIdx, connections) {
  const { width, height, difficulty, name, globalX, globalY } = roomConfig;
  const mapId = `${CONFIG.mapPrefix}_${roomIdx}`;

  const groundLayer = createLayer(width, height, 0);
  const wallLayer = createLayer(width, height, 0);
  const decoLayer = createLayer(width, height, 0);
  const occupancy = new Array(width * height).fill(false);
  const interactables = [];
  const idCounter = [1];

  // 1. Circular perimeter + ground fill
  generateCircularPerimeter(wallLayer, groundLayer, width, height);

  // Interior mask — every object/interactable is placed against this so nothing
  // lands on or outside the wall perimeter. Computed before doors are punched,
  // since an open door would let the outside flood-fill leak into the room.
  const interior = computeInterior(wallLayer, width, height);

  // 1b. Dirt patches over the grass (before paths/buildings so those draw on top)
  generateDirtPatches(groundLayer, wallLayer, width, height, interior);

  // Mark walls as occupied
  for (let i = 0; i < width * height; i++) {
    if (wallLayer[i] !== 0) occupancy[i] = true;
  }

  // 2. Buildings
  const buildingCount = randInt(CONFIG.buildings.count.min, CONFIG.buildings.count.max);
  const buildings = [];
  for (let b = 0; b < buildingCount; b++) {
    const building = generateBuilding(wallLayer, groundLayer, width, height, occupancy, interior);
    if (building) buildings.push(building);
  }

  // 3. Paths
  const pathCount = randInt(CONFIG.paths.count.min, CONFIG.paths.count.max);
  const halfW = Math.floor(width * 0.3);
  const halfH = Math.floor(height * 0.3);
  const mcx = Math.floor(width / 2);
  const mcy = Math.floor(height / 2);

  for (let p = 0; p < pathCount; p++) {
    const sx = mcx + randInt(-halfW, halfW);
    const sy = mcy + randInt(-halfH, halfH);
    const ex = mcx + randInt(-halfW, halfW);
    const ey = mcy + randInt(-halfH, halfH);
    if (isPlayable(sx, sy, width, height, wallLayer) && isPlayable(ex, ey, width, height, wallLayer)) {
      generatePath(groundLayer, width, height, wallLayer, sx, sy, ex, ey);
    }
  }

  for (let i = 0; i < buildings.length - 1; i++) {
    const a = buildings[i];
    const b = buildings[i + 1];
    generatePath(groundLayer, width, height, wallLayer,
      a.x + Math.floor(a.w / 2), a.y + a.h,
      b.x + Math.floor(b.w / 2), b.y);
  }

  // 4. Connection doors
  const myConnections = connections.filter(([a, b]) => a === roomIdx || b === roomIdx);
  for (const [a, b] of myConnections) {
    const neighborIdx = a === roomIdx ? b : a;
    const neighbor = allRooms[neighborIdx];
    const destId = `${CONFIG.mapPrefix}_${neighborIdx}`;
    placeConnectionDoor(interactables, wallLayer, groundLayer, width, height, roomConfig, neighbor, destId, mapId, idCounter);
  }

  // 5. Walk-behind wall runs. Placed before vehicles and containers: they are
  // structural, and the dense object pass would otherwise leave no free band wide
  // enough for a run.
  placeOverheadWalls(wallLayer, groundLayer, width, height, occupancy, interior);

  // 6. Vehicles
  placeVehicles(wallLayer, groundLayer, width, height, occupancy, interior);

  // 7. Fence enclosures
  const fenceCount = randInt(CONFIG.interactables.fenceEnclosures.min, CONFIG.interactables.fenceEnclosures.max);
  for (let f = 0; f < fenceCount; f++) {
    placeFenceEnclosure(interactables, width, height, occupancy, wallLayer, mapId, idCounter, interior);
  }

  // 8. Containers
  placeContainers(interactables, width, height, occupancy, wallLayer, mapId, idCounter, interior);

  // 9. Signs
  const signCount = randInt(CONFIG.interactables.signsPerRoom.min, CONFIG.interactables.signsPerRoom.max);
  for (let s = 0; s < signCount; s++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const x = randInt(interior.minX, interior.maxX);
      const y = randInt(interior.minY, interior.maxY);
      if (isPlayable(x, y, width, height, wallLayer) && interior.mask[idx(x, y, width)] && !occupancy[idx(x, y, width)]) {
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

  // 10. Decorations
  generateDecorations(decoLayer, groundLayer, width, height, wallLayer, occupancy, interior);

  // 10b. Rounded / transitional ground tiles. Runs last over the finished ground
  // layer so dirt blotches, paths, building pads and door aprons are all smoothed
  // by the same pass — see applyGroundTransitions.
  const t = applyGroundTransitions(groundLayer, width, height, mapId);
  console.log(`  ${mapId}: transitions — ${t.rounded} rounded, ${t.donut} donut, `
    + `${t.erased} tiles erased (undersized), ${t.fallback} plain fallback`);

  // 11. Spawn point
  let spawnX = Math.floor(width / 2);
  let spawnY = Math.floor(height / 2);
  for (let r = 0; r < 10; r++) {
    const tx = spawnX + randInt(-r, r);
    const ty = spawnY + randInt(-r, r);
    if (isPlayable(tx, ty, width, height, wallLayer)) {
      spawnX = tx;
      spawnY = ty;
      break;
    }
  }

  return {
    id: mapId,
    globalPosistion: { x: globalX, y: globalY },
    name,
    width,
    height,
    tileSize: 16,
    difficulty,
    spawnX,
    spawnY,
    tilesets: ['terrain', 'buildings', 'military', 'decorations', ...objectSheetNames, 'stone-wall', 'stone-wall-overhead', 'rocks', ...FILL_TILESET_NAMES, ...TRANSITION_TILESET_NAMES],
    layers: [
      { name: 'ground', data: groundLayer },
      { name: 'walls', data: wallLayer },
      { name: 'decorations', data: decoLayer },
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
