// Builds every indoor map's plan in memory (lib/rooms/plan.ts; no files written), runs lib/rooms/verify.ts on
// each, paints and skins its walls, and prints the stats: the count per `stats.kind`, the fallbacks, the attempts.
// Exits non-zero on a violation. The fast proof for the indoor v2 phases instead of regenerating the map set.
//
//   npm run check:rooms                  the summary
//   npm run check:rooms -- --kinds       plus every map's inferred and built kind
//   npm run check:rooms -- --ascii <id>  plus the plan mask of map <id> (repeatable)
import type { Plan } from '../lib/rooms/plan.ts';
import { ROOM_MAPS } from '../lib/rooms/load.ts';
import { FLOOR, LIQUID, ROCK, VOID, WALL, linkNeeds, planOf } from '../lib/rooms/plan.ts';
import { verifyPlan } from '../lib/rooms/verify.ts';
import { classifyRing, paintRing } from '../lib/rooms/paint-ring.ts';
import { skinWalls } from '../lib/rooms/skin.ts';

const args = process.argv.slice(2);
const showKinds = args.includes('--kinds');
const asciiIds = args.flatMap((a, i) => (a === '--ascii' && args[i + 1] ? [args[i + 1]] : []));

// The mask as text: `#` wall, `.` floor, `~` liquid, `%` rock, ` ` void; `D` a wall slot, `S` a floor slot.
function ascii(plan: Plan): string {
  const glyph: Record<number, string> = { [VOID]: ' ', [ROCK]: '%', [WALL]: '#', [FLOOR]: '.', [LIQUID]: '~' };
  const rows: string[][] = [];
  for (let y = 0; y < plan.h; y++) rows.push(Array.from(plan.cell.subarray(y * plan.w, (y + 1) * plan.w), (c) => glyph[c]));
  for (const s of plan.slots) rows[s.y][s.x] = s.kind === 'floor' ? 'S' : 'D';
  return rows.map((r) => r.join('')).join('\n');
}

const byKind = new Map<string, number>();
const violations: string[] = [];
const warnings: string[] = [];
let fallbacks = 0;
let attempts = 0;
let rerolled = 0;
let maxAttempts = 0;
let walled = 0;
for (const map of ROOM_MAPS) {
  const plan = planOf(map);
  const { errors } = verifyPlan(plan, linkNeeds(map));
  violations.push(...errors.map((e) => `${map.id}: ${e}`));
  warnings.push(...plan.stats.warnings);
  byKind.set(plan.stats.kind, (byKind.get(plan.stats.kind) ?? 0) + 1);
  if (plan.stats.fallback) fallbacks++;
  attempts += plan.stats.attempts;
  if (plan.stats.attempts > 1) rerolled++;
  maxAttempts = Math.max(maxAttempts, plan.stats.attempts);
  // The walls paint and skin (a missing piece throws).
  const { gids, role, problems } = paintRing(plan, map.id);
  if (problems.length) violations.push(...problems.map((p) => `${map.id}: ${p}`));
  const skin = skinWalls(plan, map, gids, role);
  if (skin.structures.some((g) => g)) walled++;
  warnings.push(...skin.warnings);
  if (showKinds) console.log(`${map.id.padEnd(48)} ${plan.stats.inferred.padEnd(9)} built ${plan.stats.built.padEnd(8)} ${plan.w}x${plan.h} floor ${plan.stats.floorCells} attempts ${plan.stats.attempts} walls ${skin.materials.join(',')}${skin.partitions ? ` partitions ${skin.partitions}` : ''}`);
  if (asciiIds.includes(map.id)) {
    console.log(`\n${map.id} (${plan.stats.kind}, ${plan.w}x${plan.h}, northDepth ${plan.northDepth}, ${classifyRing(plan, map.id).problems.length} junction problems)`);
    console.log(ascii(plan));
    console.log();
  }
}

console.log(`${ROOM_MAPS.length} maps, ${walled} with walls`);
console.log(`by kind: ${[...byKind].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
console.log(`attempts: ${attempts} in all, ${rerolled} maps rerolled, at most ${maxAttempts}; fallbacks: ${fallbacks}`);
if (warnings.length) console.log(`${warnings.length} warnings:\n  ${[...new Set(warnings)].join('\n  ')}`);
if (violations.length) {
  console.error(`${violations.length} violations:\n  ${violations.join('\n  ')}`);
  process.exit(1);
}
console.log('no violations');
