// Link styles: what a link between two forest chunks is, so its two ends (one in each chunk) match.

import { CONFIG } from './config.mjs';
import { cellHash } from './biome.mjs';

/** The key of `weights` (`{ key: weight }`) that `roll` (in [0, 1)) lands on. */
function pickWeighted(weights, roll) {
  const entries = Object.entries(weights);
  let left = roll * entries.reduce((sum, [, w]) => sum + w, 0);
  for (const [k, w] of entries) if ((left -= w) < 0) return k;
  return entries.at(-1)[0];
}

/**
 * The style of the link between chunks `a` and `b` (`{ id, trail }`: the chunk's map number and its area type's
 * own trail material, or null) — `{ kind, name, material, curve, climb }`. `kind` (`opening.kinds`) is a `trail` laid
 * in `material`, a plain `gap` in the trees, or a `ledge`: a plateau at the `climb` chunk's edge whose top holds the
 * trigger, the other end a gap. Rolled from hashes of the two ids, never `rng()`, so both ends agree and no other
 * draw moves. A chunk whose area type lays its own trail (a city's paved road, which its streets carry on) keeps it
 * for the whole link, the lower-numbered end's first.
 */
export function linkStyle(a, b) {
  const [low, high] = a.id < b.id ? [a, b] : [b, a];
  const forced = low.trail ?? high.trail;
  if (forced) return { kind: 'trail', name: 'area', material: forced, curve: false, climb: null };
  const { styles, kinds, salt } = CONFIG.border.forest.opening;
  const kind = pickWeighted(kinds, cellHash(low.id, high.id, salt + 1));
  if (kind === 'gap') return { kind, name: 'gap', material: null, curve: false, climb: null };
  if (kind === 'ledge') return { kind, name: 'ledge', material: null, curve: false, climb: cellHash(low.id, high.id, salt + 2) < 0.5 ? low.id : high.id };
  const total = styles.reduce((sum, s) => sum + s.weight, 0);
  let roll = cellHash(low.id, high.id, salt) * total;
  for (const style of styles) {
    if ((roll -= style.weight) < 0) return { kind, climb: null, ...style };
  }
  return { kind, climb: null, ...styles.at(-1) };
}
