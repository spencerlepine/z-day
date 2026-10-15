import { parse } from 'yaml';

/** `content/config/game.yaml`: game-wide constants. Only the keys the game reads are typed here. */
export interface GameConfig {
	/** How many buffs an entity can carry at once. Raising it widens the stat card's boost row (StatHUD.ts). */
	maxActiveBuffs: number;
	/** A night's sleep (SleepSystem); each key is documented in the YAML. */
	sleep: {
		rangePx: number;
		fromTimeOfDay: number;
		untilTimeOfDay: number;
		wakeTimeOfDay: number;
		holdMs: number;
		sound: string;
		/** Object-sheet object names a use press sleeps in. */
		spotObjects: string[];
	};
}

const MODULES = import.meta.glob<string>('/content/config/game.yaml', {
	query: '?raw',
	import: 'default',
	eager: true,
});

export const GAME_CONFIG = parse(Object.values(MODULES)[0]) as GameConfig;
