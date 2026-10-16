import { parse } from 'yaml';
import type { Difficulty } from '../entities/world/Difficulty';
import type { Rarity } from '../entities/items/Rarity';

/**
 * `content/data/balance/targets.yaml`: the design bands the tests hold the live data to (see
 * `.dev/GAME-BALANCE-DESIGN.md`). The map generator reads the same file to stock every overworld
 * area up to its tier's region floor (`.claude/tools/data/maps/lib/areas/supply.ts`), so the
 * floors here are what the written maps already meet — the tests prove it stays that way.
 */
export interface RegionFloor {
	/** Minutes of hunger drain the area's food covers, from containers that need no tool to open. */
	minutes: number;
	/** Instant healing (bandages, syringes, med kits), every container. */
	health: number;
	/** The bleed cure, free containers only. */
	bandages: number;
	/** Items healing 50+ in one use, every container. */
	strongHeals: number;
	/** Rounds of any gun ammo, every container. */
	ammo: number;
	/** The gating tool, free containers only: it must be findable without itself. */
	crowbar: number;
	/** Weapons at or above the tier's expected rarity, every container. */
	weapons: number;
}

export interface BalanceTargets {
	reference: { health: number; hunger: number; hungerMinutes: number };
	/** Map tier → the weapon rarity a player reaching it should hold. */
	tiers: Record<Difficulty, Rarity>;
	'dps-bands': Record<string, { min?: number; max: number }>;
	'time-to-kill': Record<string, { min: number; max: number }>;
	'hits-to-kill-player': Record<string, number>;
	'region-floors': Record<Difficulty, RegionFloor>;
}

const MODULES = import.meta.glob<string>('/content/data/balance/targets.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

export const BALANCE = parse(Object.values(MODULES)[0]) as BalanceTargets;

/** An item that heals this much in one use counts as strong medicine (BALANCE region floors). */
export const STRONG_HEAL = 50;
