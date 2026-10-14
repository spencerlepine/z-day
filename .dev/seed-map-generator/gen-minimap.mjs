/**
 * gen-minimap.mjs — Build-time world minimap generator.
 *
 * Reads all map JSONs, resolves each tile GID to its tileset region, averages the
 * 16×16 pixel block to a single color, and composites all rooms into one world image
 * positioned by their globalPosistion fields.
 *
 * Layers are composited bottom-to-top with src-over alpha, which the V2 ground
 * system depends on: `ground-overlay` tiles are partially transparent, so a dirt
 * edge has to blend with the `ground-base` grass beneath it rather than replace it.
 * Compositing top-down, or treating each tile as opaque, would leave the minimap
 * ground full of holes and hard-edged blobs.
 *
 * Outputs:
 *   ../../src/assets/maps/world-minimap.json      — manifest: pin coords, room
 *                                                   rects, and each room's pixels
 *                                                   as a compact hex string. This
 *                                                   is what the game loads. Indoor
 *                                                   rooms are encoded too, into a
 *                                                   separate `interiors` list that
 *                                                   is never composited into the
 *                                                   world image or the debug PNG.
 *                                                   Also a `terrain` raster: the world
 *                                                   biome (grass, patches, lakes, rivers,
 *                                                   trees) over the WHOLE world, gaps
 *                                                   between chunks included, replayed
 *                                                   from the generator's own plan.
 *                                                   Led by `worldId`, a hash of the rest,
 *                                                   so a save can tell its world moved.
 *   ../../src/assets/maps/world-minimap.debug.png — scaled composite image, for
 *                                                   eyeballing only; not shipped to
 *                                                   the runtime.
 *
 * Usage: node gen-minimap.mjs
 */
import { createHash } from 'crypto';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { PNG } from 'pngjs';
import { servedFile } from '../../content/servedPaths.ts';
import { biomeTerrain, planWorld } from './generate-maps.mjs';
import { paintLinkPaths } from './lib/world-links.mjs';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** How many tiles merge into one output pixel. 1 = each tile is 1px. 3 = a 3×3 tile area averages into 1px. */
const TILES_PER_PIXEL = 1;

/** Debug PNG scale — multiplies the output image size for easier visual inspection. */
const DEBUG_PNG_SCALE = 2;

/**
 * The tile object whose cells are a solid, unenterable building footprint. Every gid it declares
 * is written to a room's `blocked` runs, which the in-game minimap HUD paints flat "no data" gray
 * so a building reads as "can't go there" rather than as a patch of roof-coloured terrain.
 *
 * A separate field rather than baking the gray into `pixels`: the full-screen map overlay and
 * the debug PNG read `pixels` and must stay as they were, and the gray is a UI_THEME token that
 * belongs to the runtime, not a hex frozen into generated JSON.
 */
const BLOCKED_TILE_OBJECT = { sheet: 'building-and-door', object: 'building' };

const GAME_ROOT = resolve(import.meta.dirname, '..', '..');
const MAPS_DIR = join(GAME_ROOT, 'src/assets/maps');
const GROUND_DIR = join(GAME_ROOT, 'content/art-v1/tiles/ground');
const OBJECTS_DIR = join(GAME_ROOT, 'content/art-v1/tiles/objects');
const OUT_JSON = join(MAPS_DIR, 'world-minimap.json');
const OUT_PNG = join(MAPS_DIR, 'world-minimap.debug.png');

// ---------------------------------------------------------------------------
// Tileset loading
// ---------------------------------------------------------------------------

/** Every gid of `BLOCKED_TILE_OBJECT`, found by the sheet's own `objects` declaration. */
const blockedGids = new Set();

/**
 * Object-sheet tiles that declare a `minimapColor` (`#rrggbb`), drawn that solid colour instead of
 * their art's average. For art whose average lands on the ground's own colour: a tree averages
 * to within a few shades of grass, so a forest drew as nothing at one pixel per tile.
 */
const minimapColorOverrides = new Map();

function loadTilesetRegistry() {
  const registryPath = join(GROUND_DIR, 'tilesets.json');
  const registry = JSON.parse(readFileSync(registryPath, 'utf-8'));
  const tilesets = [...registry.tilesets];

  // Auto-discover object sheets, the same way TilesetSystem does: by SHAPE, not by folder.
  // `tiles/objects/` also holds sprite atlases, which have `frames` instead of `objects`,
  // and it is nested (`static/`, `interactable/`) — so walk it recursively.
  for (const entry of readdirSync(OBJECTS_DIR, { recursive: true })) {
    if (!entry.endsWith('.json')) continue;
    const sheet = JSON.parse(readFileSync(join(OBJECTS_DIR, entry), 'utf-8'));
    if (sheet.objects && sheet.firstgid) {
      tilesets.push({
        name: sheet.name,
        image: sheet.image,
        tileWidth: sheet.tileWidth,
        tileHeight: sheet.tileHeight,
        columns: sheet.size.x,
        rows: sheet.size.y,
        firstgid: sheet.firstgid,
      });
      for (const object of Object.values(sheet.objects)) {
        for (const tile of Object.values(object.tiles)) {
          if (tile.minimapColor) minimapColorOverrides.set(tile.gid, tile.minimapColor);
        }
      }
      const blockedObject = sheet.name === BLOCKED_TILE_OBJECT.sheet && sheet.objects[BLOCKED_TILE_OBJECT.object];
      if (blockedObject) {
        for (const tile of Object.values(blockedObject.tiles)) blockedGids.add(tile.gid);
      }
    }
  }
  if (blockedGids.size === 0) {
    throw new Error(`No gids found for ${BLOCKED_TILE_OBJECT.sheet}/${BLOCKED_TILE_OBJECT.object}`);
  }

  return tilesets;
}

function loadTilesetImage(imagePath) {
  // imagePath is like "/sprites/tiles/ground/16x16-grass.png"
  // Resolve the served URL to its file (content/art-v1 for /sprites/)
  const diskPath = join(GAME_ROOT, servedFile(imagePath));
  const buffer = readFileSync(diskPath);
  return PNG.sync.read(buffer);
}

const tilesetRegistry = loadTilesetRegistry();
const imageCache = new Map();

function getTilesetImage(imagePath) {
  if (!imageCache.has(imagePath)) {
    imageCache.set(imagePath, loadTilesetImage(imagePath));
  }
  return imageCache.get(imagePath);
}

function findTilesetForGid(gid) {
  if (gid <= 0) return null;
  for (const ts of tilesetRegistry) {
    const count = ts.columns * ts.rows;
    if (gid >= ts.firstgid && gid < ts.firstgid + count) {
      return ts;
    }
  }
  return null;
}

/**
 * Returns the average RGBA color of a tile's region in its tileset image.
 *
 * RGB is weighted BY ALPHA, while alpha is a plain mean over the region. Most V2
 * ground-overlay tiles are partially transparent by design, and a transparent PNG
 * pixel usually stores rgb(0,0,0) — averaging those in unweighted would drag every
 * ragged edge toward black, so a dirt path would render with a dark halo.
 * Weighting by alpha makes the color that of the material actually painted there,
 * and the mean alpha then blends it over the layer below by exactly its coverage.
 */
function getTileAverageColor(gid) {
  if (gid <= 0) return null;
  const override = minimapColorOverrides.get(gid);
  if (override) {
    const [r, g, b] = [1, 3, 5].map((o) => parseInt(override.slice(o, o + 2), 16));
    return { r, g, b, a: 255 };
  }

  const ts = findTilesetForGid(gid);
  if (!ts) return null;

  const img = getTilesetImage(ts.image);
  const local = gid - ts.firstgid;
  const sx = (local % ts.columns) * ts.tileWidth;
  const sy = Math.floor(local / ts.columns) * ts.tileHeight;

  let r = 0, g = 0, b = 0, a = 0;
  let count = 0;
  let alphaWeight = 0;

  for (let py = 0; py < ts.tileHeight; py++) {
    for (let px = 0; px < ts.tileWidth; px++) {
      const x = sx + px;
      const y = sy + py;
      if (x >= img.width || y >= img.height) continue;
      const idx = (y * img.width + x) * 4;
      const pixelA = img.data[idx + 3];
      r += img.data[idx] * pixelA;
      g += img.data[idx + 1] * pixelA;
      b += img.data[idx + 2] * pixelA;
      a += pixelA;
      alphaWeight += pixelA;
      count++;
    }
  }

  if (count === 0 || alphaWeight === 0) return null;
  return {
    r: Math.round(r / alphaWeight),
    g: Math.round(g / alphaWeight),
    b: Math.round(b / alphaWeight),
    a: Math.round(a / count),
  };
}

// ---------------------------------------------------------------------------
// Map loading
// ---------------------------------------------------------------------------

/**
 * Every map, split into the outdoor chunks (`world`) and the indoor rooms (`interiors`).
 *
 * Only `world` is laid out on the world image. Indoor rooms have no meaningful
 * `globalPosistion` — a room is behind a door, not at a place in the world — so compositing them
 * stacked every one of them at the world origin and painted a block of interior floor over
 * whatever chunk happens to be there. They are still encoded, into the manifest's separate
 * `interiors` list, because the minimap HUD draws whichever map the player is standing in.
 */
function loadAllMaps() {
  const files = readdirSync(MAPS_DIR)
    .filter((f) => f.endsWith('.json') && !f.startsWith('world-minimap'))
    .sort();
  const maps = files.map((f) => JSON.parse(readFileSync(join(MAPS_DIR, f), 'utf-8')));
  return {
    world: maps.filter((map) => !map.indoor),
    interiors: maps.filter((map) => map.indoor),
  };
}

// ---------------------------------------------------------------------------
// Compositing
// ---------------------------------------------------------------------------

/**
 * Encodes one map at `TILES_PER_PIXEL`: its composited `pixels` string and its `blocked` and
 * `background` runs.
 * Shared by world chunks and interiors, which differ only in where they are placed.
 */
function encodeMap(map, getCachedColor) {
  // Step 1: composite layers per-tile at full resolution (walls over ground)
  const fullBuf = new Uint8Array(map.width * map.height * 4);
  for (const layer of map.layers) {
    for (let ty = 0; ty < map.height; ty++) {
      for (let tx = 0; tx < map.width; tx++) {
        const gid = layer.data[ty * map.width + tx];
        if (gid <= 0) continue;

        const color = getCachedColor(gid);
        if (!color || color.a === 0) continue;

        const idx = (ty * map.width + tx) * 4;
        const srcA = color.a / 255;
        const dstA = fullBuf[idx + 3] / 255;
        const outA = srcA + dstA * (1 - srcA);

        if (outA > 0) {
          fullBuf[idx] = Math.round((color.r * srcA + fullBuf[idx] * dstA * (1 - srcA)) / outA);
          fullBuf[idx + 1] = Math.round((color.g * srcA + fullBuf[idx + 1] * dstA * (1 - srcA)) / outA);
          fullBuf[idx + 2] = Math.round((color.b * srcA + fullBuf[idx + 2] * dstA * (1 - srcA)) / outA);
          fullBuf[idx + 3] = Math.round(outA * 255);
        }
      }
    }
  }

  // Step 2: downsample by averaging TILES_PER_PIXEL × TILES_PER_PIXEL blocks
  const roomW = Math.ceil(map.width / TILES_PER_PIXEL);
  const roomH = Math.ceil(map.height / TILES_PER_PIXEL);
  const roomBuf = new Uint8Array(roomW * roomH * 4);

  for (let oy = 0; oy < roomH; oy++) {
    for (let ox = 0; ox < roomW; ox++) {
      let r = 0, g = 0, b = 0, a = 0, count = 0;
      for (let dy = 0; dy < TILES_PER_PIXEL; dy++) {
        for (let dx = 0; dx < TILES_PER_PIXEL; dx++) {
          const tx = ox * TILES_PER_PIXEL + dx;
          const ty = oy * TILES_PER_PIXEL + dy;
          if (tx >= map.width || ty >= map.height) continue;
          const idx = (ty * map.width + tx) * 4;
          if (fullBuf[idx + 3] === 0) continue;
          r += fullBuf[idx];
          g += fullBuf[idx + 1];
          b += fullBuf[idx + 2];
          a += fullBuf[idx + 3];
          count++;
        }
      }
      if (count === 0) continue;
      const outIdx = (oy * roomW + ox) * 4;
      roomBuf[outIdx] = Math.round(r / count);
      roomBuf[outIdx + 1] = Math.round(g / count);
      roomBuf[outIdx + 2] = Math.round(b / count);
      roomBuf[outIdx + 3] = Math.round(a / count);
    }
  }

  // Encode pixels as compact hex string (RRGGBB per pixel, skip fully transparent)
  let pixels = '';
  for (let i = 0; i < roomW * roomH; i++) {
    const idx = i * 4;
    if (roomBuf[idx + 3] === 0) {
      pixels += '.';
    } else {
      const r = roomBuf[idx].toString(16).padStart(2, '0');
      const g = roomBuf[idx + 1].toString(16).padStart(2, '0');
      const b = roomBuf[idx + 2].toString(16).padStart(2, '0');
      pixels += r + g + b;
    }
  }

  return {
    roomW,
    roomH,
    pixels,
    blocked: encodeBlockedRuns(map, roomW, roomH),
    background: encodeBackgroundRuns(map, roomW, roomH),
  };
}

/**
 * The building footprint as horizontal runs `[x, y, w]` in output pixels. An output pixel is
 * blocked only when every tile it covers is a `BLOCKED_TILE_OBJECT` cell on `structures`, so at
 * `TILES_PER_PIXEL > 1` a pixel half on a building's edge still shows its terrain. Runs rather
 * than a per-pixel mask because footprints are rectangles: a whole chunk is a few dozen numbers.
 */
function encodeBlockedRuns(map, roomW, roomH) {
  const structures = map.layers.find((l) => l.name === 'structures');
  if (!structures) return [];
  return encodeRuns(map, roomW, roomH, (tx, ty) => blockedGids.has(structures.data[ty * map.width + tx]));
}

/**
 * The pixels that are bare `ground-base` grass and nothing else, as runs `[x, y, w]`. A chunk's
 * grass margin reaches well past its wall ring, so on the world image it lands on neighbouring
 * chunks; the world composite paints every chunk's background first and everything else after,
 * so one chunk's margin can never cover another's terrain, walls or buildings. Same all-tiles
 * rule as `blocked`: a pixel that covers any real content is not background.
 */
function encodeBackgroundRuns(map, roomW, roomH) {
  const base = map.layers.find((l) => l.name === 'ground-base');
  if (!base) return [];
  const upper = map.layers.filter((l) => l !== base);
  return encodeRuns(map, roomW, roomH, (tx, ty) => {
    const i = ty * map.width + tx;
    return base.data[i] > 0 && upper.every((l) => !(l.data[i] > 0));
  });
}

/** Horizontal runs `[x, y, w]` of output pixels whose every covered tile satisfies `isTileInRun`. */
function encodeRuns(map, roomW, roomH, isTileInRun) {
  const runs = [];
  for (let oy = 0; oy < roomH; oy++) {
    let runStart = -1;
    for (let ox = 0; ox <= roomW; ox++) {
      let inRun = ox < roomW;
      for (let dy = 0; inRun && dy < TILES_PER_PIXEL; dy++) {
        for (let dx = 0; inRun && dx < TILES_PER_PIXEL; dx++) {
          const tx = ox * TILES_PER_PIXEL + dx;
          const ty = oy * TILES_PER_PIXEL + dy;
          if (tx >= map.width || ty >= map.height) continue;
          inRun = isTileInRun(tx, ty);
        }
      }
      if (inRun && runStart < 0) runStart = ox;
      if (!inRun && runStart >= 0) {
        runs.push([runStart, oy, ox - runStart]);
        runStart = -1;
      }
    }
  }
  return runs;
}

/**
 * Where an indoor room sits on the WORLD image: the overworld door its building is entered by, in
 * world-image pixels (the door tile's centre). The full-screen map marks an indoor player here —
 * there is no mapping the inside of a building, only where in the world it was entered.
 *
 * Derived from the id tree rather than tracked at runtime. A child's id is its parent's path plus
 * one segment (`001-002-001_room` → `001-002_room` → `001_overworld`), and doors only ever join a
 * room to its parent or children, so the one way in from outside is the chunk's door whose
 * destination is the top-level room. However deep the player has gone, that door is the last one
 * they came through from the overworld — which is why nothing needs to be saved to know it.
 *
 * That holds only while each building has a single overworld door, so a second one fails the
 * generator rather than letting the map pick one: two entrances would need the door actually used
 * to be recorded as the player walks through it.
 */
function overworldEntrance(roomId, chunkMaps, chunkRooms) {
  const segments = roomId.replace(/_room$/, '').split('-');
  const chunkId = `${segments[0]}_overworld`;
  const topRoomId = `${segments.slice(0, 2).join('-')}_room`;
  const chunk = chunkMaps.find((m) => m.id === chunkId);
  const placed = chunkRooms.find((r) => r.mapId === chunkId);
  if (!chunk || !placed) throw new Error(`${roomId}: no overworld chunk ${chunkId}`);
  const doors = (chunk.interactables || []).filter((i) => i.destination === topRoomId);
  if (doors.length !== 1) {
    throw new Error(`${roomId}: expected exactly one door into ${topRoomId} on ${chunkId}, found ${doors.length}`);
  }
  return {
    x: placed.rect.x + (doors[0].x + 0.5) / TILES_PER_PIXEL,
    y: placed.rect.y + (doors[0].y + 0.5) / TILES_PER_PIXEL,
  };
}

/**
 * The terrain's hex pixels as a palette and run-length list: `runs` is flat pairs of
 * `[paletteIndex, length]` in row-major order. Gap terrain is a handful of flat colours (a material
 * centre tile, a tree) in long runs, so this is a small fraction of the per-room hex encoding —
 * which, at the whole world's size, would be most of the manifest.
 */
function encodeTerrainRuns(pixels) {
  const palette = [];
  const paletteIndex = new Map();
  const runs = [];
  for (let i = 0; i < pixels.length; i += 6) {
    const hex = pixels.slice(i, i + 6);
    if (!paletteIndex.has(hex)) {
      paletteIndex.set(hex, palette.length);
      palette.push(hex);
    }
    const index = paletteIndex.get(hex);
    if (runs.length > 0 && runs[runs.length - 2] === index) runs[runs.length - 1]++;
    else runs.push(index, 1);
  }
  return { palette, runs };
}

/** A room's pixels as `[r, g, b] | null` per pixel, plus which of them are background. */
function decodeForDebug(room) {
  const { w, h } = room.rect;
  const colors = new Array(w * h).fill(null);
  let strIdx = 0;
  for (let i = 0; i < w * h && strIdx < room.pixels.length; i++) {
    if (room.pixels[strIdx] === '.') {
      strIdx += 1;
      continue;
    }
    colors[i] = [0, 2, 4].map((o) => parseInt(room.pixels.slice(strIdx + o, strIdx + o + 2), 16));
    strIdx += 6;
  }
  const isBackground = new Array(w * h).fill(false);
  for (const [x, y, runW] of room.background) isBackground.fill(true, y * w + x, y * w + x + runW);
  return { colors, isBackground };
}

function generateMinimap() {
  const { world: maps, interiors } = loadAllMaps();
  if (maps.length === 0) {
    console.error('No map files found.');
    process.exit(1);
  }

  // The biome terrain under the whole world. Replayed, not read from disk: `planWorld` is a pure
  // function of the seed, so it hands back the exact plan `generate-maps.mjs` built these maps from.
  const terrainMap = biomeTerrain(planWorld().biome);
  // The links' paths across the gaps between chunks, so each trail meets its neighbour's on the world map.
  console.log(`Link paths: ${paintLinkPaths(terrainMap, maps)} drawn across the gaps`);

  // Compute world bounds in tiles — the terrain's rim reaches past the outermost chunks.
  let minX = terrainMap.x, minY = terrainMap.y;
  let maxX = terrainMap.x + terrainMap.width, maxY = terrainMap.y + terrainMap.height;
  for (const map of maps) {
    const pos = map.globalPosistion || { x: 0, y: 0 };
    minX = Math.min(minX, pos.x);
    minY = Math.min(minY, pos.y);
    maxX = Math.max(maxX, pos.x + map.width);
    maxY = Math.max(maxY, pos.y + map.height);
  }

  const worldWidthTiles = maxX - minX;
  const worldHeightTiles = maxY - minY;
  const imgWidth = Math.ceil(worldWidthTiles / TILES_PER_PIXEL);
  const imgHeight = Math.ceil(worldHeightTiles / TILES_PER_PIXEL);

  console.log(`World bounds: ${worldWidthTiles}×${worldHeightTiles} tiles → ${imgWidth}×${imgHeight}px (${TILES_PER_PIXEL} tile(s) per pixel)`);

  const manifest = {
    imageWidth: imgWidth,
    imageHeight: imgHeight,
    tilesPerPixel: TILES_PER_PIXEL,
    worldOrigin: { x: minX, y: minY },
    terrain: null,
    rooms: [],
    // Same entry shape as `rooms`, but off the world image: `rect` is at 0,0 and the pin is the
    // room's own centre. Nothing that composites the world reads this list. Each also carries an
    // `entrance` — the overworld door it is reached by, on the world image.
    interiors: [],
  };

  // Tile color cache (gid → {r,g,b,a})
  const colorCache = new Map();
  function getCachedColor(gid) {
    if (gid <= 0) return null;
    if (colorCache.has(gid)) return colorCache.get(gid);
    const color = getTileAverageColor(gid);
    colorCache.set(gid, color);
    return color;
  }

  const terrain = encodeMap(terrainMap, getCachedColor);
  manifest.terrain = {
    rect: {
      x: Math.floor((terrainMap.x - minX) / TILES_PER_PIXEL),
      y: Math.floor((terrainMap.y - minY) / TILES_PER_PIXEL),
      w: terrain.roomW,
      h: terrain.roomH,
    },
    ...encodeTerrainRuns(terrain.pixels),
  };

  for (const map of maps) {
    const pos = map.globalPosistion || { x: 0, y: 0 };
    const offsetX = pos.x - minX;
    const offsetY = pos.y - minY;
    const { roomW, roomH, pixels, blocked, background } = encodeMap(map, getCachedColor);

    // Compute pin position (center of room in output pixel coords)
    const pinPx = Math.floor((offsetX + map.width / 2) / TILES_PER_PIXEL);
    const pinPy = Math.floor((offsetY + map.height / 2) / TILES_PER_PIXEL);

    // Room rect in output pixel coords
    const rectX = Math.floor(offsetX / TILES_PER_PIXEL);
    const rectY = Math.floor(offsetY / TILES_PER_PIXEL);

    manifest.rooms.push({
      mapId: map.id,
      name: map.name || map.id,
      difficulty: map.difficulty || 'safe',
      pinX: pinPx,
      pinY: pinPy,
      rect: { x: rectX, y: rectY, w: roomW, h: roomH },
      pixels,
      blocked,
      background,
    });
  }

  for (const map of interiors) {
    const { roomW, roomH, pixels, blocked, background } = encodeMap(map, getCachedColor);
    manifest.interiors.push({
      mapId: map.id,
      name: map.name || map.id,
      difficulty: map.difficulty || 'safe',
      pinX: Math.floor(roomW / 2),
      pinY: Math.floor(roomH / 2),
      rect: { x: 0, y: 0, w: roomW, h: roomH },
      pixels,
      blocked,
      background,
      entrance: overworldEntrance(map.id, maps, manifest.rooms),
    });
  }

  // Write manifest — led by `worldId`, a hash of everything else in it. Hashed from the content
  // rather than taken from the generator's seed, because a CONFIG edit under the same seed moves the
  // world too; anything saved against the old layout (the full-screen map's discovered cells) has
  // to be able to tell. Deterministic like the rest, so a rerun on unchanged maps keeps the id.
  const body = JSON.stringify(manifest);
  const worldId = createHash('sha256').update(body).digest('hex').slice(0, 16);
  writeFileSync(OUT_JSON, JSON.stringify({ worldId, ...manifest }));

  // Write debug PNG (scaled up for easier visual inspection). Composited in the same order as the
  // runtime world image (`drawWorldImage` in MapData.ts): the biome terrain, then every room's
  // background grass, then every room's content over it.
  const pngW = manifest.imageWidth * DEBUG_PNG_SCALE;
  const pngH = manifest.imageHeight * DEBUG_PNG_SCALE;
  const debugPng = new PNG({ width: pngW, height: pngH });
  debugPng.data.fill(0);
  const { rect: terrainRect, palette, runs } = manifest.terrain;
  for (let r = 0, pixel = 0; r < runs.length; r += 2) {
    const color = [0, 2, 4].map((o) => parseInt(palette[runs[r]].slice(o, o + 2), 16));
    for (let n = 0; n < runs[r + 1]; n++, pixel++) {
      const tileX = terrainRect.x + (pixel % terrainRect.w);
      const tileY = terrainRect.y + Math.floor(pixel / terrainRect.w);
      for (let sy = 0; sy < DEBUG_PNG_SCALE; sy++) {
        for (let sx = 0; sx < DEBUG_PNG_SCALE; sx++) {
          const idx = ((tileY * DEBUG_PNG_SCALE + sy) * pngW + (tileX * DEBUG_PNG_SCALE + sx)) * 4;
          debugPng.data.set([...color, 255], idx);
        }
      }
    }
  }
  const decoded = manifest.rooms.map((room) => ({ room, ...decodeForDebug(room) }));
  for (const paintBackground of [true, false]) {
    for (const { room, colors, isBackground } of decoded) {
      for (let i = 0; i < colors.length; i++) {
        if (!colors[i] || isBackground[i] !== paintBackground) continue;
        const tileX = room.rect.x + (i % room.rect.w);
        const tileY = room.rect.y + Math.floor(i / room.rect.w);
        for (let sy = 0; sy < DEBUG_PNG_SCALE; sy++) {
          for (let sx = 0; sx < DEBUG_PNG_SCALE; sx++) {
            const idx = ((tileY * DEBUG_PNG_SCALE + sy) * pngW + (tileX * DEBUG_PNG_SCALE + sx)) * 4;
            debugPng.data[idx] = colors[i][0];
            debugPng.data[idx + 1] = colors[i][1];
            debugPng.data[idx + 2] = colors[i][2];
            debugPng.data[idx + 3] = 255;
          }
        }
      }
    }
  }
  writeFileSync(OUT_PNG, PNG.sync.write(debugPng));

  console.log(`Generated: ${OUT_JSON}`);
  console.log(`Generated: ${OUT_PNG} (debug only)`);
  console.log(`Rooms: ${manifest.rooms.length} world, ${manifest.interiors.length} interior`);
}

// Delete existing outputs before regenerating
[OUT_JSON, OUT_PNG].forEach((f) => { if (existsSync(f)) rmSync(f); });

generateMinimap();
