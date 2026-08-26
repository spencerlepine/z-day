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
 *                                                   is what the game loads.
 *   ../../src/assets/maps/world-minimap.debug.png — scaled composite image, for
 *                                                   eyeballing only; not shipped to
 *                                                   the runtime.
 *
 * Usage: node gen-minimap.mjs
 */
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { PNG } from 'pngjs';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** How many tiles merge into one output pixel. 1 = each tile is 1px. 3 = a 3×3 tile area averages into 1px. */
const TILES_PER_PIXEL = 1;

/** Debug PNG scale — multiplies the output image size for easier visual inspection. */
const DEBUG_PNG_SCALE = 2;

const GAME_ROOT = resolve(import.meta.dirname, '..', '..');
const MAPS_DIR = join(GAME_ROOT, 'src/assets/maps');
const GROUND_DIR = join(GAME_ROOT, 'src/assets/sprites/tiles/ground');
const OBJECTS_DIR = join(GAME_ROOT, 'src/assets/sprites/tiles/objects');
const OUT_JSON = join(MAPS_DIR, 'world-minimap.json');
const OUT_PNG = join(MAPS_DIR, 'world-minimap.debug.png');

// ---------------------------------------------------------------------------
// Tileset loading
// ---------------------------------------------------------------------------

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
    }
  }

  return tilesets;
}

function loadTilesetImage(imagePath) {
  // imagePath is like "/sprites/tiles/ground/16x16-grass.png"
  // Resolve relative to src/assets (the publicDir)
  const diskPath = join(GAME_ROOT, 'src/assets', imagePath);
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
 * Every map that belongs on the WORLD minimap, i.e. the outdoor chunks.
 *
 * Indoor rooms are excluded. They have no meaningful `globalPosistion` — a room is behind a
 * door, not at a place in the world — so including them stacked every one of them at the world
 * origin and painted a block of interior floor over whatever chunk happens to be there. The
 * in-game map shows an indoor room in MapView.ROOM instead, rendered from the live chunk.
 */
function loadAllMaps() {
  const files = readdirSync(MAPS_DIR).filter((f) => f.endsWith('.json') && !f.startsWith('world-minimap'));
  return files
    .map((f) => JSON.parse(readFileSync(join(MAPS_DIR, f), 'utf-8')))
    .filter((map) => !map.indoor);
}

// ---------------------------------------------------------------------------
// Compositing
// ---------------------------------------------------------------------------

function generateMinimap() {
  const maps = loadAllMaps();
  if (maps.length === 0) {
    console.error('No map files found.');
    process.exit(1);
  }

  // Compute world bounds in tiles
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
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
    rooms: [],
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

  for (const map of maps) {
    const pos = map.globalPosistion || { x: 0, y: 0 };
    const offsetX = pos.x - minX;
    const offsetY = pos.y - minY;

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
    });
  }

  // Write manifest
  writeFileSync(OUT_JSON, JSON.stringify(manifest));

  // Write debug PNG (scaled up for easier visual inspection)
  const pngW = manifest.imageWidth * DEBUG_PNG_SCALE;
  const pngH = manifest.imageHeight * DEBUG_PNG_SCALE;
  const debugPng = new PNG({ width: pngW, height: pngH });
  debugPng.data.fill(0);
  for (const room of manifest.rooms) {
    const { rect, pixels } = room;
    let pixelIdx = 0;
    let strIdx = 0;
    while (strIdx < pixels.length && pixelIdx < rect.w * rect.h) {
      const tileX = rect.x + (pixelIdx % rect.w);
      const tileY = rect.y + Math.floor(pixelIdx / rect.w);
      if (pixels[strIdx] === '.') {
        strIdx += 1;
      } else {
        const r = parseInt(pixels.slice(strIdx, strIdx + 2), 16);
        const g = parseInt(pixels.slice(strIdx + 2, strIdx + 4), 16);
        const b = parseInt(pixels.slice(strIdx + 4, strIdx + 6), 16);
        for (let sy = 0; sy < DEBUG_PNG_SCALE; sy++) {
          for (let sx = 0; sx < DEBUG_PNG_SCALE; sx++) {
            const idx = ((tileY * DEBUG_PNG_SCALE + sy) * pngW + (tileX * DEBUG_PNG_SCALE + sx)) * 4;
            debugPng.data[idx] = r;
            debugPng.data[idx + 1] = g;
            debugPng.data[idx + 2] = b;
            debugPng.data[idx + 3] = 255;
          }
        }
        strIdx += 6;
      }
      pixelIdx++;
    }
  }
  writeFileSync(OUT_PNG, PNG.sync.write(debugPng));

  console.log(`Generated: ${OUT_JSON}`);
  console.log(`Generated: ${OUT_PNG} (debug only)`);
  console.log(`Rooms: ${manifest.rooms.length}`);
}

// Delete existing outputs before regenerating
[OUT_JSON, OUT_PNG].forEach((f) => { if (existsSync(f)) rmSync(f); });

generateMinimap();
