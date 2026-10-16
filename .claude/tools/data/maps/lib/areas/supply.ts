// Layer 8b — the supply floor: once the area YAML's interactable rules have placed what they roll, the area
// is measured against its tier's region floor (content/data/balance/targets.yaml: food minutes, healing,
// bandages, strong heals, ammo, a crowbar, weapons of the tier's rarity) and topped up, one container at a
// time, until it meets it. Resources are finite and never refill, so this is the guarantee that a player
// who reaches an area can live off it until the next one. Floors are minimums: what the rules placed stays.
//   stock      expected yield (chance × mean quantity, tier-gated rows honoured) summed over the area's
//              containers; food, bandages and the crowbar count only containers that need no tool to open
//   top-up     the shortest metric first; a container type from the area's own rules plus the staples at
//              half weight (each weight times how much of the metric it yields; free types only for the
//              free-only metrics), at a site the rules would use (building_side, compound, trail, open);
//              up to SUPPLY_MAX extra
//   short      a metric still under its floor when no site or type can serve it: a violation (verify)
import { hashAt, seeded } from '../random.ts';
import { FREE_ONLY, floorOf, gated, METRICS, stocks, yieldOf } from '../config/balance.ts';
import type { Metric, Yield } from '../config/balance.ts';
import { placeGroup, PLACEABLE, sitesOf } from './props.ts';
import type { PropContext, Site } from './props.ts';
import type { StructureRecord } from './place-buildings.ts';
import type { Enclosure } from './walls.ts';
import type { AreaEntry } from '../config/area-content.ts';

const SUPPLY_MAX = 60;
const SITES = ['building_side', 'compound', 'trail', 'open'];
// Staples every area may draw on beside its own types: the free wooden containers, a dropped first aid kit,
// a pried metal crate (arms).
const STAPLES: [string, number][] = [['wooden_crate', 1], ['wooden_barrel', 1], ['cardboard_box_pile', 0.5], ['first_aid_kit', 0.5], ['metal_crate', 0.5]];

/** The expected stock of the area's placed containers at `tier`, all containers and free ones only. */
function stockOf(types: string[], tier: string): { all: Yield; free: Yield } {
  const zero = (): Yield => ({ food: 0, health: 0, bandages: 0, strongHeals: 0, ammo: 0, crowbar: 0, weapons: 0 });
  const all = zero();
  const free = zero();
  for (const t of types) {
    if (!stocks(t)) continue;
    const y = yieldOf(t, tier);
    for (const m of METRICS) {
      all[m] += y[m];
      if (!gated(t)) free[m] += y[m];
    }
  }
  return { all, free };
}

function ensureSupply(ctx: PropContext, entry: AreaEntry, tier: string, records: StructureRecord[], enclosures: Enclosure[]) {
  const { c } = ctx;
  const id = c.area.id;
  const rng = seeded(`${id}:supply`);
  const floor = floorOf(tier);
  const listed = new Map<string, number>();
  for (const rule of entry.interactables ?? []) for (const [t, w] of Object.entries(rule.types ?? {})) if (PLACEABLE.has(t) && stocks(t)) listed.set(t, (listed.get(t) ?? 0) + w);
  const sites = new Map<string, Site[]>();
  const siteList = (k: string) => {
    if (!sites.has(k)) sites.set(k, sitesOf(ctx, k, records, enclosures));
    return sites.get(k)!;
  };
  const measure = () => {
    const { all, free } = stockOf(c.interactables.map((it) => it.type), tier);
    const short = {} as Record<Metric, number>;
    for (const m of METRICS) short[m] = Math.max(0, floor[m] - (FREE_ONLY.has(m) ? free : all)[m]);
    return { all, free, short };
  };
  let added = 0;
  const dead = new Set<Metric>();
  let state = measure();
  for (let n = 0; n < SUPPLY_MAX; n++) {
    const need = METRICS.filter((m) => state.short[m] > 0 && !dead.has(m)).sort((a, b) => state.short[b] / floor[b] - state.short[a] / floor[a])[0];
    if (!need) break;
    const pool = (list: [string, number][]) => list.map(([t, w]): [string, number] => [t, FREE_ONLY.has(need) && gated(t) ? 0 : w * yieldOf(t, tier)[need]]).filter(([, w]) => w > 0);
    const merged = new Map<string, number>(listed);
    for (const [t, w] of STAPLES) merged.set(t, (merged.get(t) ?? 0) + w * 0.5);
    const options = pool([...merged]);
    if (!options.length) {
      dead.add(need);
      continue;
    }
    let r = rng.next() * options.reduce((s, [, w]) => s + w, 0);
    const type = options.find(([, w]) => (r -= w) < 0)?.[0] ?? options[0][0];
    const kinds = SITES.slice().sort((a, b) => hashAt(`${id}:supply:site`, n, SITES.indexOf(a)) - hashAt(`${id}:supply:site`, n, SITES.indexOf(b)));
    let placed = 0;
    for (const k of kinds) {
      placed = placeGroup(ctx, siteList(k), [[type, 1]], 1, `${id}:supply:${n}`, k === 'open');
      if (placed) break;
    }
    if (!placed) {
      dead.add(need);
      continue;
    }
    added += placed;
    state = measure();
  }
  const round = (y: Yield) => Object.fromEntries(METRICS.map((m) => [m, +y[m].toFixed(1)]));
  const short = Object.fromEntries(METRICS.filter((m) => state.short[m] > 0).map((m) => [m, +state.short[m].toFixed(1)]));
  return { supplyTier: tier, supplyAdded: added, supply: round(state.all), supplyFree: round(state.free), supplyShort: short };
}

export { ensureSupply, stockOf };
