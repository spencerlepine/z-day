// Indoor furniture: per-zone furniture from a named `CONFIG.furnitureSets` entry.

import { readFileSync } from 'fs';
import { join } from 'path';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { hashString } from './containers.mjs';
import { weightedKey } from './biome-objects.mjs';
import { isLiquidGid } from './floors.mjs';

/** A static object sheet's JSON by name, with each object's cells `{ gid, dx, dy }` and its size in cells. */
const sheets = new Map();
export function furnitureSheet(name) {
  if (!sheets.has(name)) {
    const sheet = JSON.parse(readFileSync(join(GAME_ROOT, 'src', 'assets', 'sprites', 'tiles', 'objects', 'static', `${name}.json`), 'utf-8'));
    sheet.cellsOf = new Map(Object.entries(sheet.objects).map(([object, o]) => {
      const tiles = Object.values(o.tiles);
      const x0 = Math.min(...tiles.map((t) => t.position.x));
      const y0 = Math.min(...tiles.map((t) => t.position.y));
      return [object, tiles.map((t) => ({ gid: t.gid, dx: (t.position.x - x0) / 16, dy: (t.position.y - y0) / 16 }))];
    }));
    sheets.set(name, sheet);
  }
  return sheets.get(name);
}

/** A per-skin table's entry for `skin`, else its `default`. */
const bySkin = (table, skin) => table[skin] ?? table.default;

/**
 * Furnishes an interior from the furniture set `setName` (`CONFIG.furnitureSets`), zone by zone — the
 * shared pass any interior with named zones calls (houses through `placeHouseFurniture`).
 *
 * Each zone's `pieces` are tried in order. A piece rolls its `chance` (a number, or per skin), then
 * its object: `skins[skin]` if the skin swaps it (the ransacked house's overturned couch), else
 * `object` — a name or a weights table — from the piece's `sheet`, else the set's. Then the first spot its `at` allows, in order:
 *
 * - `wall`: back against a wall — every cell above its top row is a wall (the north wall, or a
 *   partition's run), scanning the zone's rows north to south, west to east or east to west (one
 *   roll per zone, so a kitchen's pieces line up as one counter run).
 * - `side`: back against the west or east wall — every cell beside its outer column is a wall — its
 *   lane the column in front of it (a shelving rack along a garage's side wall).
 * - `south`: front against the south wall — every cell below its bottom row is a wall — its lane the
 *   row above it (a church's altar at the far end of the nave).
 * - `{ beside: id }`: against the same wall, flush east or west of the piece placed as `id` (bottoms
 *   aligned beside a `south` piece).
 * - `{ front: id, gap }`: free-standing, `gap` rows south of `id`, centred under it (a coffee table).
 * - `{ foot: id }`: in the lane of the wall or south piece `id`, centred on it, its own lane the row
 *   beyond (a footlocker at a bunk's end, a chair at a desk).
 * - `{ lore: decor }`: covering the floor cell right below a `lore` wall pin of that decor (a name or a
 *   list), back to the side wall beside it or to the wall it hangs on (the mess hall's serving line
 *   under its serving window).
 * - `open`: free-standing, every cell round it open floor (a smashed TV kicked into the room).
 * - `aisle`: free-standing, the rows above and below it open, its ends may touch a wall or another
 *   piece; both rows are its lanes (a store's gondola shelf runs).
 * - `water`: afloat — every cell on liquid floor (`isLiquidGid`: a rowboat moored in the boathouse slip).
 *   Liquid floor is never open floor for any other spot.
 * - `shallows`: afloat like `water`, and some cell beside it is dry floor (an arm breaking the pool's surface at its edge).
 * - `shore` / `{ shore: side }`: on open floor, the whole row or column on one side of it liquid — any side, or the
 *   shore on that side of the pool (`'north'`: the liquid right below it: the brain stalk's root on the pool's north brink).
 * - `across`: spanning a corridor wall to wall — walls at both ends of its long axis, open floor along both long
 *   sides (a tripwire strung across a tunnel; give it `walkable` or it cuts the floor in two).
 *
 * `wall`, `side`, `open` and `aisle` scan rows north to south, or south to north for a piece with `southFirst`
 * (a car parked clear of the door); a piece with `scatter` tries its spots in random order instead (a factory's
 * machines spread over the floor). `doorColumn: 'off'` keeps a piece off the front door's column
 * (`start.x`: the church's pews either side of the aisle), `doorColumn: 'on'` only takes spots centred
 * on it (the altar at the aisle's end). A set with `clearDoorways` also keeps every piece off the cells
 * round the room's passages at the start (a doorway, the front door's approach: the armory's cage door);
 * a piece with `clearDoorways: false` may still take those cells (the lab's stairwell, in a vault narrowed by
 * the blast door's sill and the freight-lift deck).
 *
 * A piece goes down whole or not at all: every cell inside its zone's rect, open floor, off every
 * passage and every lane. A wall piece also needs its LANE — the row in front of it — open, and keeps
 * it: no later piece or container lands there. After each piece the room's open floor must still be
 * one region reached from `start` (the front door's approach), or it is taken back up; so furniture
 * never strands a doorway, a pier gap or a corner of floor. Its cells and lane join `passages`.
 *
 * A piece with `interactable` (object name -> `InteractableType`) places that object as an interactable
 * instead of tile art, fitted the same way from the sheet's footprint: its cells are cleared again, join
 * `closed` (so later pieces, containers and the spawn keep off them) and it is appended to
 * `interactables`, at its bottom-left cell (the pump house's broken generator, a 2x2 `generator`).
 *
 * A piece with `walkable` (art with no collider: a tripwire, papers on the floor) goes on `decorLayer` when the caller
 * passes one, so it never counts against the floor's connectivity here or in later passes; its cells still join `passages`.
 *
 * `closed` (a Set of cells: a MULTI-LEVEL floor link) counts as wall to the connectivity check, not to `isWall`.
 * `zoneOf(i)` names the zone of cell i; `zones` are the rects. Rolled from the room's own stream, so
 * the shared `rng` draws nothing here. Returns the sheet names drawn from.
 */
export function placeZoneFurniture({ setName, skin, mapId, width, height, baseLayer, structureLayer, objectLayer, passages, zoneOf, zones, start, lore = [], closed = null, interactables = null, decorLayer = null }) {
  const set = CONFIG.furnitureSets[setName];
  if (!set) throw new Error(`${mapId}: no furniture set "${setName}" in CONFIG.furnitureSets`);
  const roll = createRng(rngSeed ^ hashString(mapId) ^ set.seedSalt);
  const drawn = new Set();
  const blocked = new Set(passages);
  const ringed = new Set();
  if (set.clearDoorways) {
    for (const i of passages) for (const j of [i - width, i + width, i - 1, i + 1]) if (structureLayer[j] === 0 && !blocked.has(j)) ringed.add(j);
    for (const j of ringed) blocked.add(j);
  }
  const inMap = (x, y) => x > 0 && y > 0 && x < width - 1 && y < height - 1;
  const open = (x, y) => inMap(x, y) && baseLayer[y * width + x] !== 0 && structureLayer[y * width + x] === 0
    && objectLayer[y * width + x] === 0 && !isLiquidGid(baseLayer[y * width + x]) && !closed?.has(y * width + x);
  const afloat = (x, y) => inMap(x, y) && isLiquidGid(baseLayer[y * width + x]) && structureLayer[y * width + x] === 0
    && objectLayer[y * width + x] === 0;
  const isWall = (x, y) => x >= 0 && y >= 0 && x < width && y < height && structureLayer[y * width + x] !== 0;
  const liquid = (x, y) => inMap(x, y) && isLiquidGid(baseLayer[y * width + x]);
  const dry = (x, y) => inMap(x, y) && baseLayer[y * width + x] !== 0 && structureLayer[y * width + x] === 0 && !isLiquidGid(baseLayer[y * width + x]);
  const placed = {};
  let count = 0;

  for (const [zone, pieces] of Object.entries(set.zones)) {
    const rect = zones[zone];
    if (!rect) continue;
    const eastward = roll() < 0.5;
    const inZone = (x, y) => x >= rect.x && x < rect.x + rect.w && y >= rect.y && y < rect.y + rect.h && zoneOf(y * width + x) === zone;

    for (const piece of pieces) {
      const chance = typeof piece.chance === 'object' ? bySkin(piece.chance, skin) ?? 0 : piece.chance ?? 1;
      if (roll() >= chance) continue;
      const choice = piece.skins?.[skin] ?? piece.object;
      const object = typeof choice === 'string' ? choice : weightedKey(choice, Object.keys(choice), roll());
      const sheetName = piece.sheet ?? set.sheet;
      const cells = furnitureSheet(sheetName).cellsOf.get(object);
      if (!cells) throw new Error(`${mapId}: furniture "${object}" is not an object in ${sheetName}.json`);
      const w = Math.max(...cells.map((c) => c.dx)) + 1;
      const h = Math.max(...cells.map((c) => c.dy)) + 1;

      const fits = (x, y, against, ring, side, aisle, water, south, foot, under) => {
        for (let dy = 0; dy < h; dy++) {
          for (let dx = 0; dx < w; dx++) {
            const i = (y + dy) * width + x + dx;
            if (water ? !inZone(x + dx, y + dy) || !afloat(x + dx, y + dy) : !inZone(x + dx, y + dy) || !open(x + dx, y + dy) || (blocked.has(i) && !under?.has(i) && !(piece.clearDoorways === false && ringed.has(i)))) return false;
          }
        }
        for (let dx = 0; dx < w; dx++) {
          if (foot && !open(x + dx, foot > 0 ? y + h : y - 1)) return false;
          if (against && (!isWall(x + dx, y - 1) || !open(x + dx, y + h))) return false;
          if (aisle && (!open(x + dx, y - 1) || !open(x + dx, y + h))) return false;
          if (south && (!isWall(x + dx, y + h) || !open(x + dx, y - 1))) return false;
        }
        for (let dy = 0; side && dy < h; dy++) {
          if (!isWall(side < 0 ? x - 1 : x + w, y + dy) || !open(side < 0 ? x + w : x - 1, y + dy)) return false;
        }
        if (ring) {
          for (let dy = -1; dy <= h; dy++) for (let dx = -1; dx <= w; dx++) if (!open(x + dx, y + dy)) return false;
        }
        return true;
      };
      const all = (n, f) => Array.from({ length: n }, (_, k) => k).every(f);
      const edgeFits = (x, y, edge) => {
        if (!edge) return true;
        if (edge.shallows) {
          for (let dy = -1; dy <= h; dy++) for (let dx = -1; dx <= w; dx++) if ((dx < 0 || dx >= w) !== (dy < 0 || dy >= h) && dry(x + dx, y + dy)) return true;
          return false;
        }
        if (edge.shore) {
          const sides = {
            north: () => all(w, (dx) => liquid(x + dx, y + h)), south: () => all(w, (dx) => liquid(x + dx, y - 1)),
            west: () => all(h, (dy) => liquid(x + w, y + dy)), east: () => all(h, (dy) => liquid(x - 1, y + dy)),
          };
          return (edge.shore === true ? Object.keys(sides) : [edge.shore]).some((side) => sides[side]());
        }
        return w >= h
          ? all(h, (dy) => isWall(x - 1, y + dy) && isWall(x + w, y + dy)) && all(w, (dx) => open(x + dx, y - 1) && open(x + dx, y + h))
          : all(w, (dx) => isWall(x + dx, y - 1) && isWall(x + dx, y + h)) && all(h, (dy) => open(x - 1, y + dy) && open(x + w, y + dy));
      };

      const spots = [];
      for (const at of [piece.at].flat()) {
        const rows = Array.from({ length: Math.max(0, rect.h - h + 1) }, (_, k) => rect.y + k);
        if (piece.southFirst) rows.reverse();
        if (at === 'wall' || at === 'open' || at === 'aisle' || at === 'water' || at === 'south' || at === 'shallows' || at === 'shore' || at === 'across' || at.shore) {
          const edge = at === 'shallows' ? { shallows: true } : at === 'shore' ? { shore: true } : at.shore ? { shore: at.shore } : at === 'across' ? { across: true } : null;
          for (const y of rows) {
            const xs = [];
            for (let x = rect.x; x <= rect.x + rect.w - w; x++) xs.push(x);
            for (const x of eastward ? xs : xs.reverse()) spots.push({ x, y, against: at === 'wall', ring: at === 'open', aisle: at === 'aisle', water: at === 'water' || at === 'shallows', south: at === 'south', edge });
          }
        } else if (at === 'side') {
          for (const y of rows) {
            for (const side of eastward ? [1, -1] : [-1, 1]) spots.push({ x: side < 0 ? rect.x : rect.x + rect.w - w, y, side });
          }
        } else if (at.beside && placed[at.beside]) {
          const p = placed[at.beside];
          for (const x of eastward ? [p.x + p.w, p.x - w] : [p.x - w, p.x + p.w]) {
            spots.push(p.south ? { x, y: p.y + p.h - h, south: true } : { x, y: p.y, against: true });
          }
        } else if (at.front && placed[at.front]) {
          const p = placed[at.front];
          const x = p.x + Math.floor((p.w - w) / 2);
          for (const dx of [0, 1, -1]) spots.push({ x: x + dx, y: p.y + p.h + (at.gap ?? 1), against: false });
        } else if (at.foot && placed[at.foot]?.lane) {
          const p = placed[at.foot];
          spots.push({ x: p.x + Math.floor((p.w - w) / 2), y: p.south ? p.y - h : p.y + p.h, foot: p.south ? -1 : 1, under: p.lane });
        } else if (at.lore) {
          for (const pin of lore.filter((pin) => [at.lore].flat().includes(pin.decor))) {
            const y = (pin.y ?? 0) + 1;
            for (const side of [1, -1]) spots.push({ x: pin.x, y, side });
            for (let x = pin.x - w + 1; x <= pin.x; x++) spots.push({ x, y, against: true });
          }
        }
      }

      if (piece.scatter) {
        for (let k = spots.length - 1; k > 0; k--) {
          const r = Math.floor(roll() * (k + 1));
          [spots[k], spots[r]] = [spots[r], spots[k]];
        }
      }
      for (const { x, y, against, ring, side, aisle, water, south, foot, under, edge } of spots) {
        if (piece.doorColumn === 'off' && x <= start.x && start.x < x + w) continue;
        if (piece.doorColumn === 'on' && x !== start.x - Math.floor(w / 2)) continue;
        if (!fits(x, y, against, ring, side, aisle, water, south, foot, under) || !edgeFits(x, y, edge)) continue;
        const at = cells.map((c) => (y + c.dy) * width + x + c.dx);
        const layer = piece.walkable && decorLayer ? decorLayer : objectLayer;
        cells.forEach((c, k) => { layer[at[k]] = c.gid; });
        if (layer === objectLayer && !floorConnected(open, width, height, start)) {
          for (const i of at) objectLayer[i] = 0;
          continue;
        }
        const lane = against ? Array.from({ length: w }, (_, dx) => (y + h) * width + x + dx)
          : south || foot < 0 ? Array.from({ length: w }, (_, dx) => (y - 1) * width + x + dx)
          : foot > 0 ? Array.from({ length: w }, (_, dx) => (y + h) * width + x + dx)
          : side ? Array.from({ length: h }, (_, dy) => (y + dy) * width + (side < 0 ? x + w : x - 1))
            : aisle ? Array.from({ length: w }, (_, dx) => [(y - 1) * width + x + dx, (y + h) * width + x + dx]).flat() : [];
        for (const i of [...at, ...lane]) { blocked.add(i); ringed.delete(i); passages.push(i); }
        if (piece.id) placed[piece.id] = { x, y, w, h, south, lane: against || south ? new Set(lane) : undefined };
        const type = interactables && closed && piece.interactable?.[object];
        if (type) {
          for (const i of at) { objectLayer[i] = 0; closed.add(i); }
          interactables.push({ id: `${mapId}_furniture_${String(interactables.length).padStart(3, '0')}`, type, x, y: y + h - 1 });
        } else {
          drawn.add(furnitureSheet(sheetName).name);
        }
        count++;
        break;
      }
    }
  }
  console.log(`  ${mapId}: ${count} furniture piece(s) from ${[...drawn].join(', ') || set.sheet} (${skin})`);
  return [...drawn];
}

/** Whether every open cell is one 4-connected region reached from `start` ({ x, y }). */
function floorConnected(open, width, height, start) {
  let total = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (open(x, y)) total++;
  if (!open(start.x, start.y)) return total === 0;
  const seen = new Uint8Array(width * height);
  const stack = [start];
  seen[start.y * width + start.x] = 1;
  let reached = 0;
  while (stack.length) {
    const { x, y } = stack.pop();
    reached++;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (!open(nx, ny) || seen[ny * width + nx]) continue;
      seen[ny * width + nx] = 1;
      stack.push({ x: nx, y: ny });
    }
  }
  return reached === total;
}
