// Forest depth: trees get bigger the deeper into a forest they stand (`CONFIG.border.forest.sizeByDepth`).

import { CONFIG } from './config.mjs';
import { ObjectRole, TreeSize } from './vocabulary.mjs';
import { OBJECTS_BY_ROLE, weightedKey } from './biome-objects.mjs';
import { cellHash } from './biome.mjs';

// ─────────────────────────────────────────────────────────────────────────────
// A forest's DEPTH at a cell is how many tiles in from the edge the player walks along it stands:
// the band's `distOut` (1 = the ring's own cells), or in a grove the distance from the walkable
// ground round it. Near the edge trees are mostly small and medium; deeper in, mostly large — the
// `near` and `far` size weights, interpolated over `full` tiles.
//
// The sealing lattice can't follow it: its cluster heights are the lattice's bands, and a large
// (5-tall) cluster never seals. So the lattice stands only in the first `seal` tiles (about 5 seal
// on their own), and past them the DEEP FILL packs whatever fits — quads, trios, pairs and singles,
// sized by depth — where nothing has to seal. The edge and opening dressing size their trees by the
// same weights. Every roll is `cellHash` of the world tile, so chunks and the world map agree.
// ─────────────────────────────────────────────────────────────────────────────

const LARGEST_FIRST = [TreeSize.LARGE, TreeSize.MEDIUM, TreeSize.SMALL];

/** The `sizeByDepth` size weights for a foot `depth` tiles in (1 = the edge row): `near`, eased to `far` at `full`. */
export function sizeWeightsAt(depth) {
  const { near, far, full } = CONFIG.border.forest.sizeByDepth;
  const t = Math.min(1, Math.max(0, (depth - 1) / (full - 1)));
  return Object.fromEntries(Object.values(TreeSize).map((s) => [s, (near[s] ?? 0) * (1 - t) + (far[s] ?? 0) * t]));
}

/** A size among `sizes` for a foot `depth` tiles in, by `roll` in [0, 1); the smallest when none of them weigh there. */
export function sizeAtDepth(depth, sizes, roll) {
  return weightedKey(sizeWeightsAt(depth), sizes, roll) ?? LARGEST_FIRST.filter((s) => sizes.includes(s)).at(-1) ?? null;
}

/**
 * The deep fill's objects for a foot at world tile (`wx`, `wy`), `depth` tiles in, in the order to try
 * them: one family of `families` (weights) and a size by depth, then every smaller size in turn; within
 * a size a cluster (four trees or three, `ObjectRole.CLUSTER`) and a pair or single (`ObjectRole.TREE`),
 * the cluster first at `clusterShare` of feet. One hashed variant of each. Pure in the tile.
 */
export function deepFillCandidates(families, depth, wx, wy, salt) {
  const { clusterShare } = CONFIG.border.forest.sizeByDepth;
  const ofFamilies = (role) => OBJECTS_BY_ROLE[role].filter((o) => (families[o.family] ?? 0) > 0);
  const clusters = ofFamilies(ObjectRole.CLUSTER);
  const trees = ofFamilies(ObjectRole.TREE);
  const family = weightedKey(families, [...new Set([...clusters, ...trees].map((o) => o.family))], cellHash(wx, wy, salt));
  if (family === null) return [];
  const sizes = LARGEST_FIRST.filter((s) => [...clusters, ...trees].some((o) => o.family === family && o.size === s));
  const size = sizeAtDepth(depth, sizes, cellHash(wx, wy, salt + 1));
  const clustersFirst = cellHash(wx, wy, salt + 2) < clusterShare;
  const out = [];
  for (const s of sizes.slice(sizes.indexOf(size))) {
    const pools = [clusters, trees].map((pool) => pool.filter((o) => o.family === family && o.size === s));
    if (!clustersFirst) pools.reverse();
    pools.forEach((pool, k) => {
      if (pool.length > 0) out.push(pool[Math.floor(cellHash(wx, wy, salt + 3 + k) * pool.length)]);
    });
  }
  return out;
}
