// NIBBLE walls: a mass-wall room whose silhouette steps in 8px instead of 16px (every convex corner cut, every concave
// corner filled by an 8x8 block). The art is baked offline per room (.claude/tools/art/world/structures/interior-walls/smoothing/bake-nibble.py): a
// sheet `indoor-nibble-<map id>` and a patch `patches/<map id>.json` naming which cell takes which tile. This module
// rolls whether a room wears it and applies the patch as the last pass, guarded: if anything it needs has changed (the
// layout hash, a fill cell now holding furniture, a link or liquid, a floor that would be cut off) the room stays on the
// plain 16px grid and says why.
//
// `layoutHash` must stay in step with `layout_hash` in .claude/tools/art/world/structures/interior-walls/smoothing/layout.py.

import { createHash } from 'crypto';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { CONFIG, GAME_ROOT } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { hashString } from './containers.mjs';
import { isLiquidGid } from './floors.mjs';
import { LayerName } from './tiles.mjs';

const PATCHES = join(GAME_ROOT, '.claude', 'tools', 'art', 'world', 'structures', 'interior-walls', 'smoothing', 'patches');
const patches = new Map();

/** A room's baked patch in a style: 'nibble' (8px steps) or 'bevel' (the steps chamfered, with a lit/shaded rim), or null. */
export function nibblePatch(mapId, style = 'nibble') {
  const key = `${mapId}:${style}`;
  if (!patches.has(key)) {
    const file = join(PATCHES, style === 'bevel' ? `${mapId}.bevel.json` : `${mapId}.json`);
    patches.set(key, existsSync(file) ? JSON.parse(readFileSync(file, 'utf-8')) : null);
  }
  return patches.get(key);
}

/** The room's nibble patch if this room rolls the look (own stream; no other roll moves), else null. `NIBBLE_OFF=1` rolls none (to rebake from plain maps). */
export function rollNibble(mapId) {
  const cfg = CONFIG.interiorMaterials.nibble;
  const plain = process.env.NIBBLE_OFF ? null : nibblePatch(mapId);
  if (!plain) return null;
  const roll = createRng(rngSeed ^ hashString(mapId) ^ CONFIG.interiorMaterials.seedSalt ^ cfg.seedSalt);
  if (roll() >= (cfg.chanceByRoom?.[mapId] ?? cfg.chance)) return null;
  // the look: the bevel with chance `bevel` (its own draw, after the existing one), else the plain nibble
  return (roll() < (cfg.bevelByRoom?.[mapId] ?? cfg.bevel) && nibblePatch(mapId, 'bevel')) || plain;
}

/**
 * sha1 of the room's layout before it is skinned: size, then per cell whether floor lies under it and its template piece
 * name ('' for none). `pieceAt(i)` is the cell's template piece name or null.
 */
export function layoutHash(baseLayer, pieceAt, width, height) {
  const cells = [];
  for (let i = 0; i < width * height; i++) {
    const name = pieceAt(i);
    cells.push([baseLayer[i] !== 0 ? 1 : 0, name && !name.startsWith('floor_') && !name.startsWith('unused_') ? name : '']);
  }
  return createHash('sha1').update(JSON.stringify([width, height, cells])).digest('hex');
}

function reachable(open, width, height, start) {
  const seen = new Uint8Array(width * height);
  if (!open[start]) return seen;
  const stack = [start];
  seen[start] = 1;
  while (stack.length) {
    const i = stack.pop();
    const x = i % width;
    const y = Math.floor(i / width);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const n = ny * width + nx;
      if (open[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
    }
  }
  return seen;
}

/**
 * Applies `patch` to the finished room (`layers`: baseLayer, structureLayer, objectLayer, wallDecor | null) or leaves it
 * untouched. Returns `{ sheet, spill }` when applied (`spill`: layers of non-solid slivers on bare floor), else `{ skipped: <why> }`.
 */
export function applyNibble(patch, { mapId, hash, material, width, height, baseLayer, structureLayer, objectLayer, wallDecor, interactables, spawn }) {
  const skip = (why) => { console.warn(`  ${mapId}: nibble walls skipped — ${why}`); return { skipped: why }; };
  if (patch.layoutHash !== hash) return skip('the room layout changed since the bake (run .claude/tools/art/world/structures/interior-walls/smoothing/bake-nibble.py)');
  if (patch.material !== material) return skip(`baked for ${patch.material}, room is ${material}`);

  const taken = new Set(interactables.flatMap((it) => [it.y * width + it.x, ...(it.arrival ? [it.arrival.y * width + it.arrival.x] : [])]));
  if (spawn) taken.add(spawn.y * width + spawn.x);
  for (const cell of patch.fills) {
    if (structureLayer[cell] !== 0 || baseLayer[cell] === 0 || isLiquidGid(baseLayer[cell]) || objectLayer[cell] !== 0 || taken.has(cell)) {
      return skip(`a filled corner at cell ${cell % width},${Math.floor(cell / width)} is not plain floor`);
    }
  }

  const before = { base: baseLayer.slice(), structure: structureLayer.slice(), decor: wallDecor ? wallDecor.slice() : null };
  const open = (struct) => Uint8Array.from(baseLayer, (g, i) => (g !== 0 && struct[i] === 0 && !isLiquidGid(g) ? 1 : 0));
  const wasOpen = open(structureLayer);

  for (const [cell, idx] of Object.entries(patch.structure)) {
    structureLayer[cell] = patch.firstgid + idx;
    if (wallDecor) wallDecor[cell] = 0;
  }
  for (const [cell, src] of Object.entries(patch.floorFrom)) {
    if (baseLayer[cell] === 0 && baseLayer[src] !== 0) baseLayer[cell] = baseLayer[src];
  }

  // Connectivity with the filled cells blocked (the game's path grid blocks a whole cell for any solid tile): every cell
  // that was reachable from the spawn stays reachable, and so does every cell beside a door or link.
  const start = spawn ? spawn.y * width + spawn.x : -1;
  const reachBefore = reachable(wasOpen, width, height, start);
  const nowOpen = open(structureLayer);
  const reachAfter = reachable(nowOpen, width, height, start);
  const fills = new Set(patch.fills);
  for (let i = 0; i < reachBefore.length; i++) {
    if (reachBefore[i] && !reachAfter[i] && !fills.has(i)) {
      before.base.forEach((g, k) => { baseLayer[k] = g; });
      before.structure.forEach((g, k) => { structureLayer[k] = g; });
      if (wallDecor) before.decor.forEach((g, k) => { wallDecor[k] = g; });
      return skip(`it would cut off the floor at ${i % width},${Math.floor(i / width)}`);
    }
  }
  // Inside-corner slivers on bare floor are scenery, on the wall-spill layer (under furniture and entities, never solid).
  const spillCells = Object.entries(patch.spill ?? {}).filter(([cell]) => structureLayer[cell] === 0 && baseLayer[cell] !== 0 && !isLiquidGid(baseLayer[cell]));
  let spill = [];
  if (spillCells.length) {
    const data = new Array(width * height).fill(0);
    for (const [cell, idx] of spillCells) data[cell] = patch.firstgid + idx;
    spill = [{ name: LayerName.WALL_SPILL, data }];
  }
  return { sheet: patch.sheet, spill };
}
