// Builds every indoor map's plan in memory (lib/rooms/plan.ts; no files written), runs lib/rooms/verify.ts on
// each (and lib/rooms/storeys.ts storey alignment on building maps), paints and skins its walls, and prints the
// stats: the count per `stats.kind`, the fallbacks, the attempts.
// Exits non-zero on a violation. The fast proof for the indoor v2 phases instead of regenerating the map set.
//
//   npm run check:rooms                  the summary
//   npm run check:rooms -- --kinds       plus every map's inferred and built kind
//   npm run check:rooms -- --ascii <id>  plus the plan mask of map <id> (repeatable; add --zones for the zones,
//                                        --classify for a mass plan's wall classification)
import type { Plan } from '../lib/rooms/plan.ts';
import { ROOM_MAPS, ROOM_MAP_BY_ID } from '../lib/rooms/load.ts';
import { FLOOR, LIQUID, ROCK, VOID, WALL, linkNeeds, planOf } from '../lib/rooms/plan.ts';
import { rockProblems, verifyPlan } from '../lib/rooms/verify.ts';
import { classifyRing } from '../lib/rooms/paint-ring.ts';
import { classifyAscii, groundMask, paintWalls } from '../lib/rooms/paint-mass.ts';
import { skinWalls } from '../lib/rooms/skin.ts';
import { alignmentProblems } from '../lib/rooms/storeys.ts';

const args = process.argv.slice(2);
const showKinds = args.includes('--kinds');
const asciiIds = args.flatMap((a, i) => (a === '--ascii' && args[i + 1] ? [args[i + 1]] : []));

// The mask as text: `#` wall, `.` floor, `~` liquid, `%` rock, ` ` void; `D` a wall slot, `S` a floor slot (`U`
// / `L` a lined-up stair up / down to another storey), `+` a doorway; then the zones' legend, each zone's floor
// drawn with its letter (`a`, `b`, …) when `zones` is set.
function ascii(plan: Plan, storey = 0, zones = false): string {
  const glyph: Record<number, string> = { [VOID]: ' ', [ROCK]: '%', [WALL]: '#', [FLOOR]: '.', [LIQUID]: '~' };
  const rows: string[][] = [];
  for (let y = 0; y < plan.h; y++) rows.push(Array.from(plan.cell.subarray(y * plan.w, (y + 1) * plan.w), (c) => glyph[c]));
  if (zones) for (let i = 0; i < plan.cell.length; i++) if (plan.cell[i] === FLOOR && plan.zone[i] >= 0) rows[Math.floor(i / plan.w)][i % plan.w] = String.fromCharCode(97 + (plan.zone[i] % 26));
  for (const way of plan.doorways) for (const p of way) rows[p.y][p.x] = '+';
  for (const s of plan.slots) rows[s.y][s.x] = s.kind === 'wall' ? 'D' : !s.link ? 'S' : (ROOM_MAP_BY_ID.get(s.link)?.storey ?? 0) > storey ? 'U' : 'L';
  const legend = zones ? `\n${plan.zones.map((z, i) => `${String.fromCharCode(97 + (i % 26))} ${z.id} (${z.role}${z.spine ? `, ${z.spine} spine` : ''}) ${z.rect.width}x${z.rect.height}${z.target !== undefined ? ` target ${z.target}` : ''}`).join('\n')}` : '';
  return rows.map((r) => r.join('')).join('\n') + legend;
}

const byKind = new Map<string, number>();
const violations: string[] = [];
const warnings: string[] = [];
let fallbacks = 0;
let attempts = 0;
let rerolled = 0;
let maxAttempts = 0;
let walled = 0;
let massPlans = 0;
let massProblems = 0;
const shapes = new Map<string, number>();
for (const map of ROOM_MAPS) {
  const plan = planOf(map);
  const { errors } = verifyPlan(plan, linkNeeds(map));
  violations.push(...errors.map((e) => `${map.id}: ${e}`));
  violations.push(...alignmentProblems(map).map((e) => `${map.id}: ${e}`));
  warnings.push(...plan.stats.warnings);
  byKind.set(plan.stats.kind, (byKind.get(plan.stats.kind) ?? 0) + 1);
  if (plan.stats.fallback) fallbacks++;
  attempts += plan.stats.attempts;
  if (plan.stats.attempts > 1) rerolled++;
  maxAttempts = Math.max(maxAttempts, plan.stats.attempts);
  // The mass rule (rock between two floors at least 3 rows) on every mass plan.
  if (plan.walls === 'mass') {
    massPlans++;
    const rock = rockProblems(plan);
    massProblems += rock.length;
    violations.push(...rock.map((p) => `${map.id}: ${p}`));
  }
  // The walls paint and skin (a missing piece throws).
  const { gids, role, problems } = paintWalls(plan, map.id);
  if (problems.length) violations.push(...problems.map((p) => `${map.id}: ${p}`));
  const skin = skinWalls(plan, map, gids, role, groundMask(plan));
  if (skin.structures.some((g) => g)) walled++;
  warnings.push(...skin.warnings);
  for (const shape of new Set(skin.shapes)) if (shape) shapes.set(shape, (shapes.get(shape) ?? 0) + 1);
  if (showKinds) console.log(`${map.id.padEnd(48)} ${plan.stats.inferred.padEnd(9)} built ${plan.stats.built.padEnd(8)} ${plan.w}x${plan.h} floor ${plan.stats.floorCells} attempts ${plan.stats.attempts} walls ${[...new Set(skin.materials)].join(',')}${skin.shapes.some((x) => x) ? ` shape ${[...new Set(skin.shapes.filter((x) => x))].join(',')}` : ''}${skin.partitions ? ` partitions ${skin.partitions}` : ''}`);
  if (asciiIds.includes(map.id)) {
    const fp = plan.footprint ? `, building ${plan.footprint.building} storey ${plan.footprint.storey} at (${plan.footprint.x},${plan.footprint.y})` : '';
    console.log(`\n${map.id} (${plan.stats.kind}, ${plan.w}x${plan.h}, northDepth ${plan.northDepth}${fp}, ${classifyRing(plan, map.id).problems.length} junction problems)`);
    console.log(ascii(plan, map.storey, args.includes('--zones')));
    if (plan.walls === 'mass' && args.includes('--classify')) console.log(`\nclassify (. floor, c cap, s face start, e face end, ' ' void, D slot):\n${classifyAscii(plan)}`);
    console.log();
  }
}

console.log(`${ROOM_MAPS.length} maps, ${walled} with walls`);
console.log(`by kind: ${[...byKind].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', ')}`);
console.log(`mass plans: ${massPlans}, ${massProblems} rock-thickness problems; shapes: ${[...shapes].map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}`);
console.log(`attempts: ${attempts} in all, ${rerolled} maps rerolled, at most ${maxAttempts}; fallbacks: ${fallbacks}`);
if (warnings.length) console.log(`${warnings.length} warnings:\n  ${[...new Set(warnings)].join('\n  ')}`);
if (violations.length) {
  console.error(`${violations.length} violations:\n  ${violations.join('\n  ')}`);
  process.exit(1);
}
console.log('no violations');
