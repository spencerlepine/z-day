import { describe, expect, it } from 'vitest';
import { passiveMobsFor, PASSIVE_MOBS } from '../content/passiveMobs';
import { rollSpawnCount, SPAWN_TABLES } from '../content/spawnTables';
import { RODENT_AI_CONFIG } from '../content/aiTypes';

describe('the passive mob registry', () => {
	it('hands the rodent AI its mobs by aiType, in file order', () => {
		expect(passiveMobsFor('rodent').map((m) => m.id)).toEqual(['mouse', 'rat']);
		expect(PASSIVE_MOBS.rat.stats.hitboxW).toBe(8);
	});

	it('loads the rodent tuning with the shared pathing defaults', () => {
		expect(RODENT_AI_CONFIG.spawnSafetyRadius).toBe(4);
		expect(RODENT_AI_CONFIG.flee.totalDuration).toBe(2.5);
	});

	it('spawns exactly the table count without rolling when min equals max', () => {
		expect(rollSpawnCount(SPAWN_TABLES['ambient-rodents'].count)).toBe(3);
	});
});
