/**
 * Ambient effects the map generator places in a map's `effects` array (`CONFIG.worldEffects` in
 * `.claude/tools/data/maps/lib/config.mjs`) — smouldering fires and steam over grates. Purely
 * visual: no collider, no interactable, never saved; the map is their only source.
 *
 * Mirrors `WorldEffect` in `.claude/tools/data/maps/lib/vocabulary.mjs`. A new effect is an enum
 * value there and here plus one entry in `content/data/world/effects/` (loaded by
 * `src/content/worldEffects.ts`); `WorldEffectSystem` switches on nothing.
 */

import { WORLD_EFFECTS } from '../../content/worldEffects';

export enum WorldEffectType {
	SMOLDER_SMALL = 'smolder_small',
	/** `SMOLDER_SMALL`'s fire with a tall smoke column; the bottom 16 px are the same art. */
	SMOLDER_TALL = 'smolder_tall',
	STEAM = 'steam',
}

export interface WorldEffectDef {
	/** `AnimationSystem` set name the sheet is loaded under — also its animation name. */
	sheet: string;
	/** Root-relative atlas path; the json names its own png and carries fps / loop / anchor. */
	atlas: string;
	/**
	 * Pixel row of the effect's tile its anchor lands on. The sprite's anchor (`meta.anchor`, its
	 * ground point or source) is placed at `(x * 16 + 8, y * 16 + groundRow)`, and that y is also
	 * its depth in the entity layer.
	 */
	groundRow: number;
}

/** The YAML under `content/data/world/effects/`, keyed by every `WorldEffectType` (`worldEffects.test.ts` holds the two in sync). */
export const WORLD_EFFECT_DEFS = WORLD_EFFECTS as Record<
	WorldEffectType,
	WorldEffectDef
>;

/**
 * One placed effect on a map, in tiles. Emitted by `.claude/tools/data/maps/generate-maps.mjs`, never
 * typed into a map JSON.
 */
export interface MapWorldEffect {
	id: string;
	/** A `WorldEffectType`; typed loosely because the value comes from JSON. */
	type: string;
	x: number;
	y: number;
}

export function isWorldEffectType(value: string): value is WorldEffectType {
	return Object.values(WorldEffectType).includes(value as WorldEffectType);
}

/**
 * A stable starting frame in `[0, frameCount)` for an effect, from its id — so neighbouring fires
 * don't flicker in step, and a revisit shows the same phase pattern.
 */
export function effectPhase(id: string, frameCount: number): number {
	let h = 0x811c9dc5;
	for (let k = 0; k < id.length; k++)
		h = Math.imul(h ^ id.charCodeAt(k), 0x01000193);
	return frameCount > 0 ? (h >>> 0) % frameCount : 0;
}
