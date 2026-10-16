// The loot economy as content (content/data/balance/targets.yaml, loot-tables/, items/, containers/,
// world/props breakables): what one placed container is expected to yield at a map tier, and what a tier's
// region floor asks of an area. lib/areas/supply.ts tops an area up to its floor; src/__tests__/lootTables.test.ts
// holds the same floors against the written maps, with the same expected-value rule
// (chance × mean quantity, entries gated by `minDifficulty` rolled only at or above that tier).
import fs from 'fs';
import path from 'path';
import { CONTENT_DATA } from '../paths.ts';
import { readContent, readEntries } from './content.ts';

export const TIERS = ['safe', 'moderate', 'dangerous', 'hostile', 'nightmare', 'hell'] as const;
export type Tier = (typeof TIERS)[number];
const RARITIES = ['common', 'rare', 'epic', 'legendary'];

export interface RegionFloor {
  minutes: number;
  health: number;
  bandages: number;
  strongHeals: number;
  ammo: number;
  crowbar: number;
  weapons: number;
}

interface Targets {
  reference: { health: number; hunger: number; hungerMinutes: number };
  tiers: Record<Tier, string>;
  'region-floors': Record<Tier, RegionFloor>;
}

export const TARGETS = readContent<Targets>('balance/targets.yaml');

// What a container contributes toward each floor metric, in expectation.
export interface Yield {
  food: number; // hunger points
  health: number;
  bandages: number;
  strongHeals: number;
  ammo: number;
  crowbar: number;
  weapons: number; // at or above the tier's expected rarity
}
export const METRICS = ['food', 'health', 'bandages', 'strongHeals', 'ammo', 'crowbar', 'weapons'] as const;
export type Metric = (typeof METRICS)[number];

interface Item {
  id: string;
  category: string;
  metadata?: { hungerRestore?: number; healAmount?: number; _rarity?: string };
}
interface LootEntry {
  itemId: string;
  chance: number;
  minQuantity: number;
  maxQuantity: number;
  minDifficulty: string;
}
interface Container {
  id: string;
  lootTableId: string | null;
  interactable?: { requiresItemId?: string | null } | null;
}

const ITEMS = new Map(readEntries<Item>('items').map((i) => [i.id, i]));
const TABLES = new Map(readEntries<{ id: string; entries: LootEntry[] }>('loot-tables').map((t) => [t.id, t.entries]));
const CONTAINERS = new Map(
  [...readEntries<Container>('containers'), ...readEntries<Container>('world/props')].filter((c) => c.lootTableId).map((c) => [c.id, c]),
);

export const tierRank = (t: string): number => Math.max(0, TIERS.indexOf(t as Tier));
const rollsOn = (e: LootEntry, tier: string) => !e.minDifficulty || tierRank(tier) >= tierRank(e.minDifficulty);
const STRONG_HEAL = 50;
const isAmmo = (id: string) => /^ammo/.test(id) && !/TankShell|MortarShell/.test(id);
const isWeapon = (i: Item) => (i.category === 'handheldWeapons' || i.category === 'guns') && i.id !== 'crowbar' && !isAmmo(i.id) && !i.metadata?.hungerRestore;

/** True if opening the container needs a tool (a crowbar): its loot is gated. */
export const gated = (type: string): boolean => !!CONTAINERS.get(type)?.interactable?.requiresItemId;

/** Whether a prop / container type has a loot table at all. */
export const stocks = (type: string): boolean => CONTAINERS.has(type);

const cache = new Map<string, Yield>();
/** One `type` container's expected yield at `tier`. Zero for a type with no loot table. */
export function yieldOf(type: string, tier: string): Yield {
  const key = `${type}@${tier}`;
  if (cache.has(key)) return cache.get(key)!;
  const out: Yield = { food: 0, health: 0, bandages: 0, strongHeals: 0, ammo: 0, crowbar: 0, weapons: 0 };
  const rarity = RARITIES.indexOf(TARGETS.tiers[tier as Tier] ?? 'common');
  for (const e of TABLES.get(CONTAINERS.get(type)?.lootTableId ?? '') ?? []) {
    if (!rollsOn(e, tier)) continue;
    const item = ITEMS.get(e.itemId);
    if (!item) continue;
    const q = e.chance * ((e.minQuantity + e.maxQuantity) / 2);
    const m = item.metadata ?? {};
    out.food += (m.hungerRestore ?? 0) * q;
    out.health += (m.healAmount ?? 0) * q;
    if (e.itemId === 'bandage') out.bandages += q;
    if ((m.healAmount ?? 0) >= STRONG_HEAL) out.strongHeals += q;
    if (isAmmo(e.itemId)) out.ammo += q;
    if (e.itemId === 'crowbar') out.crowbar += q;
    if (isWeapon(item) && RARITIES.indexOf(m._rarity ?? 'common') >= rarity) out.weapons += q;
  }
  cache.set(key, out);
  return out;
}

/** The floor an area at `tier` must meet; `food` in hunger points from the floor's minutes. */
export function floorOf(tier: string): Record<Metric, number> {
  const f = TARGETS['region-floors'][tier as Tier] ?? TARGETS['region-floors'].moderate;
  const { hunger, hungerMinutes } = TARGETS.reference;
  return { food: (f.minutes * hunger) / hungerMinutes, health: f.health, bandages: f.bandages, strongHeals: f.strongHeals, ammo: f.ammo, crowbar: f.crowbar, weapons: f.weapons };
}

/** Metrics that only count containers a player can open bare-handed. */
export const FREE_ONLY: ReadonlySet<Metric> = new Set<Metric>(['food', 'bandages', 'crowbar']);

/** Every content file the loot economy reads: what a stamped area's cache key depends on besides its entry. */
export function balanceFiles(): string[] {
  const dir = (d: string) => fs.readdirSync(path.join(CONTENT_DATA, d)).filter((f) => f.endsWith('.yaml')).map((f) => path.join(CONTENT_DATA, d, f));
  return [path.join(CONTENT_DATA, 'balance/targets.yaml'), ...dir('loot-tables'), ...dir('containers'), ...dir('items'), ...dir('world/props')];
}
