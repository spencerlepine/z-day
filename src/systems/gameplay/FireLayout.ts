/**
 * FireLayout — where a molotov's flame sprites stand on the ground. Pure, so it can be tested.
 *
 * A small, irregular cluster rather than a tiling of the damage circle: a handful of flames
 * scattered at random inside `spreadPx` of the centre, each kept at least `minGapPx` from the
 * others (so they overlap without stacking on one spot). Rolled once per molotov, so no two burns
 * look alike and none reads as a geometric shape. The first flame is always the centre, so even
 * a tiny spread shows one.
 *
 * The visual is deliberately smaller than the damage radius: a real molotov is a low, patchy burn,
 * and its flames overfill their anchor by most of a sprite's width anyway.
 *
 * Each point also carries how early it goes out: the outer flames die first and the centre
 * last, over `fadeSeconds`, so the burn shrinks inward instead of vanishing at full size.
 */import { cosmeticRandom } from '../../Rng';

export interface FlamePoint {
  /** Offset from the burn centre, px. */
  x: number;
  y: number;
  /** Seconds before the end of the burn this flame goes out (0 for the centre). */
  endEarly: number;
}

/** Placement tries per flame before giving up on it — a crowded cluster just gets fewer flames. */
const PLACE_ATTEMPTS = 12;

export function fireLayout(
  count: number,
  spreadPx: number,
  minGapPx: number,
  fadeSeconds: number,
  rand: () => number = cosmeticRandom,
): FlamePoint[] {
  const points: FlamePoint[] = [{ x: 0, y: 0, endEarly: 0 }];
  for (let n = 1; n < count; n++) {
    for (let attempt = 0; attempt < PLACE_ATTEMPTS; attempt++) {
      // Uniform over the disk (sqrt), so the cluster isn't bunched at its centre.
      const angle = rand() * Math.PI * 2;
      const dist = Math.sqrt(rand()) * spreadPx;
      const x = Math.round(Math.cos(angle) * dist);
      const y = Math.round(Math.sin(angle) * dist);
      if (points.some((p) => Math.hypot(p.x - x, p.y - y) < minGapPx)) continue;
      points.push({ x, y, endEarly: spreadPx > 0 ? fadeSeconds * Math.min(1, Math.hypot(x, y) / spreadPx) : 0 });
      break;
    }
  }
  return points;
}
