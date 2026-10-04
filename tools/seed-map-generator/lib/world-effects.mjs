// Ambient world effects — smouldering fires, steam over grates (`CONFIG.worldEffects`), written to a
// map's sparse `effects` array. Purely visual: nothing here marks occupancy or writes a layer.

import { gidFor, isMaterialGid, isWaterGid, Tile } from './tiles.mjs';
import { CONFIG } from './config.mjs';
import { createRng, rngSeed } from './rng.mjs';
import { CARDINAL_OFFSETS, idx, inBounds } from './grid.mjs';
import { cellFooting, OBJECT_TILE_COLLIDERS } from './biome-objects.mjs';
import { floodReach, hashString, markApproaches } from './containers.mjs';

/**
 * Effects for one outdoor chunk, LAST of the placement passes (after the biome objects), so every
 * gid, interactable and `keepClear` entry they must avoid is already fixed; they occupy nothing, so
 * nothing after them cares. Returns `[{ id, type, x, y }]` in tiles.
 *
 * Reachability is a tile flood from the spawn over cells with no collider gid and no interactable —
 * stricter than the player's pixel box (a part-blocking tile counts as solid), so a cell it reaches
 * the player reaches. `verify-maps.mjs` re-checks against the pixel flood.
 */
export function placeWorldEffects({ mapId, room, width, height, interior, occupancy, interactables, keepClear, spawn, layers }) {
  const cfg = CONFIG.worldEffects;
  const { baseLayer, underlayLayer, overlayLayer, decorLayer, objectLayer, structureLayer } = layers;
  const roll = createRng(rngSeed ^ hashString(mapId) ^ cfg.seedSalt);

  const blockedByInteractable = new Uint8Array(width * height);
  for (const it of interactables) {
    for (let y = it.y; y < it.y + (it.height ?? 1); y++) {
      for (let x = it.x; x < it.x + (it.width ?? 1); x++) if (inBounds(x, y, width, height)) blockedByInteractable[idx(x, y, width)] = 1;
    }
  }
  const walk = new Uint8Array(width * height);
  for (let i = 0; i < walk.length; i++) {
    walk[i] = baseLayer[i] !== 0 && structureLayer[i] === 0 && !isWaterGid(overlayLayer[i])
      && !OBJECT_TILE_COLLIDERS.has(objectLayer[i]) && !blockedByInteractable[i] ? 1 : 0;
  }
  const reach = floodReach(walk, width, height, idx(spawn.x, spawn.y, width));
  const keepOut = new Uint8Array(width * height);
  markApproaches(keepOut, width, height, interactables);

  const open = (x, y) => {
    const i = idx(x, y, width);
    return reach[i] === 1 && interior.mask[i] === 1 && !occupancy[i] && !keepOut[i]
      && objectLayer[i] === 0 && decorLayer[i] === 0
      && keepClear.every((k) => Math.max(Math.abs(k.x - x), Math.abs(k.y - y)) > k.r + cfg.keepClearRadius);
  };
  const fullTileGid = (material) => gidFor(material, Tile.CENTER);
  const matches = (kind, i) => {
    if (kind.avoidUnderlay.some((m) => isMaterialGid(underlayLayer[i], m))) return false;
    const footing = cellFooting(baseLayer[i], overlayLayer[i], underlayLayer[i]);
    return kind.anchors.some((a) => (a.footing !== undefined && a.footing === footing)
      || (a.material !== undefined && overlayLayer[i] === fullTileGid(a.material)));
  };

  const placed = [];
  const clearOfPlaced = (x, y, kind) => placed.every((p) => {
    const d = Math.max(Math.abs(p.x - x), Math.abs(p.y - y));
    return d >= cfg.minSpacing && (p.kind !== kind.name || d >= kind.spacing);
  });
  const shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  const pickType = (kind) => {
    let r = roll() * kind.weights.reduce((a, b) => a + b, 0);
    for (let k = 0; k < kind.types.length; k++) if ((r -= kind.weights[k]) < 0) return kind.types[k];
    return kind.types[kind.types.length - 1];
  };
  /** Takes up to `count` of `cells` (indices), in shuffled order, that keep every spacing. */
  const take = (kind, cells, count) => {
    let n = 0;
    for (const i of shuffle(cells)) {
      if (n >= count) break;
      const x = i % width;
      const y = (i - x) / width;
      if (!clearOfPlaced(x, y, kind)) continue;
      placed.push({ kind: kind.name, type: pickType(kind), x, y });
      n++;
    }
  };

  for (const kind of cfg.kinds) {
    const anchor = new Uint8Array(width * height);
    for (let i = 0; i < anchor.length; i++) if (matches(kind, i)) anchor[i] = 1;
    const candidate = (i) => anchor[i] && open(i % width, Math.floor(i / width));

    if (kind.perArea) {
      const range = kind.perArea[room.area];
      if (!range) continue;
      const count = range.min + Math.floor(roll() * (range.max - range.min + 1));
      const cells = [];
      for (let i = 0; i < anchor.length; i++) if (candidate(i)) cells.push(i);
      take(kind, cells, count);
    }
    if (kind.perPatch) {
      // One patch = a 4-connected run of anchor cells, open or not: its size is the feature's size.
      const seen = new Uint8Array(width * height);
      for (let start = 0; start < anchor.length; start++) {
        if (!anchor[start] || seen[start]) continue;
        const patch = [start];
        seen[start] = 1;
        for (let q = 0; q < patch.length; q++) {
          const x = patch[q] % width;
          const y = (patch[q] - x) / width;
          for (const { dx, dy } of CARDINAL_OFFSETS) {
            if (!inBounds(x + dx, y + dy, width, height)) continue;
            const n = idx(x + dx, y + dy, width);
            if (anchor[n] && !seen[n]) { seen[n] = 1; patch.push(n); }
          }
        }
        const count = Math.min(kind.perPatch.max, Math.floor(patch.length / kind.perPatch.cellsEach));
        if (count > 0) take(kind, patch.filter(candidate), count);
      }
    }
  }
  return placed.map(({ type, x, y }, n) => ({ id: `${mapId}_fx_${String(n + 1).padStart(3, '0')}`, type, x, y }));
}
