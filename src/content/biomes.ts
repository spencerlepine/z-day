import { loadEntries } from './yamlRegistry';

/**
 * The biomes of `content/data/biomes/` as the game reads them: what is in force while the player
 * stands in one. The map generator reads the same files for the terrain; the game only needs the
 * fields below. A null biome is "no opinion" (a room, off the world): nothing is filtered there.
 */
export interface BiomeDef {
	id: string;
	/** Status effects applied while inside (`ambientEffects.ts`). */
	effects: string[];
	/** The weathers that can show here (`content/data/weather/` ids); the shared schedule's weather shows only if listed. */
	weather: string[];
	/** Spawn tables (`content/data/spawn-tables/` ids) allowed here; only the ones a system checks are enforced. */
	spawnTables: string[];
}

export const BIOMES = loadEntries<BiomeDef>(
	import.meta.glob<string>('/content/data/biomes/*.yaml', {
		query: '?raw',
		import: 'default',
		eager: true,
	}),
);

/** The weathers a biome lets show, or null for no opinion (every weather shows). */
export function weatherAllowedIn(
	biomeId: string | null,
): readonly string[] | null {
	return (biomeId && BIOMES[biomeId]?.weather) || null;
}

/** Whether a spawn table may roll in a biome. A null or unknown biome allows everything. */
export function biomeAllowsSpawnTable(
	biomeId: string | null,
	tableId: string,
): boolean {
	const biome = biomeId ? BIOMES[biomeId] : undefined;
	return !biome || biome.spawnTables.includes(tableId);
}
