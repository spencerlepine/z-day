import { describe, expect, it } from 'vitest';
import { ENEMY_TYPES } from '../content/enemies';
import { CHARACTERS, CharacterId } from '../entities/world/StoryScenes';

/**
 * The invariants of `content/data/hostile-mobs/` and `bosses/` that a `_common.yaml` schema can't
 * hold: they span entries, or tie the YAML to code. Shape and `-> folder` references are
 * `content/content.test.ts`'s.
 */
describe('enemy registry', () => {
	it('loads every hostile mob and boss, bosses with their boss block', () => {
		const types = Object.values(ENEMY_TYPES);
		expect(types.filter((d) => d.boss).length).toBeGreaterThan(0);
		expect(types.filter((d) => !d.boss).length).toBeGreaterThan(0);
		for (const def of types)
			expect(def.role === 'boss', def.name).toBe(def.boss !== undefined);
	});

	it('names sheets one way per sprite folder: every type sharing a folder agrees on sheetCell', () => {
		const cellOf = new Map<string, number>();
		for (const [id, def] of Object.entries(ENEMY_TYPES)) {
			const seen = cellOf.get(def.sprite);
			if (seen !== undefined) expect(def.sheetCell, id).toBe(seen);
			cellOf.set(def.sprite, def.sheetCell);
		}
	});

	it('keeps a boss with a dialog scene named as its dialog cast names it', () => {
		// The dialog cast lives in code (StoryScenes imports nothing), so the two strings must agree by test.
		for (const [id, def] of Object.entries(ENEMY_TYPES)) {
			if (!def.dialogScene) continue;
			const speakers = new Set(def.dialogScene.lines.map((l) => l.speaker));
			expect(speakers.has(id as CharacterId), id).toBe(true);
			expect(def.name, id).toBe(CHARACTERS[id as CharacterId].name);
		}
		expect(ENEMY_TYPES[CharacterId.SAND_GOLEM_BOSS].dialogScene).toBeDefined();
	});

	it('gives a submerged mob the sheets its pop-up cycle plays', () => {
		for (const [id, def] of Object.entries(ENEMY_TYPES)) {
			if (!def.submerged) continue;
			expect(def.animations.sort(), id).toEqual(
				['creep', 'emerge', 'notice', 'plop', 'throw', 'underwater'].sort(),
			);
		}
	});
});
