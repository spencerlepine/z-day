/**
 * EnemyTypes — type definitions, stats, spawn configuration, and difficulty scaling.
 *
 * Re-exports the Difficulty enum (used by map chunks; declared in world/Difficulty.ts), per-difficulty enemy caps and
 * wave timing, and per-enemy-type stat blocks (health, damage, speed, hitbox, etc.).
 * SPAWN_WEIGHTS_BY_DIFFICULTY controls the probability distribution for random enemy selection.
 *
 * What a type can *do* once it reaches the player is declared separately, as an ability
 * list — see EnemyAbilities.ts.
 */
import {
	AbilityKind,
	POISON_BALL_SOUNDS,
	type EnemyAbility,
} from './EnemyAbilities';
import {
	DEFAULT_FLEE_SEARCH,
	DEFAULT_PATHING,
	type FleeConfig,
	type GaitConfig,
	type PathingConfig,
	type Range,
	type WanderConfig,
} from './AiConfig';
// Both moved to leaf modules of their own — an item rarity tier and a player-and-enemy sound
// set had no business being declared in the enemy roster. Re-exported below so every existing
// `from './EnemyTypes'` import keeps working.
import { DeathAnimationKind, type DeathAnimationSet } from '../DeathAnimation';
import type { EntitySounds } from '../EntitySounds';
import { ItemId } from '../items/ItemId';
import type { LootTableEntry } from '../items/Rarity';
import type { SprintConfig, StaminaConfig } from '../traits/Stamina';
import { DebuffType } from '../traits/Debuffs';
import { Difficulty } from '../world/Difficulty';
import {
	CHARACTERS,
	CharacterId,
	StorySceneId,
	type DialogSceneDef,
} from '../world/StoryScenes';
export type { EntitySounds } from '../EntitySounds';
export { Rarity, type LootTableEntry } from '../items/Rarity';
export { Difficulty } from '../world/Difficulty';

/** Ceiling on simultaneously alive enemies per difficulty. SAFE (0) disables spawning. */
export const MAX_ENEMY_COUNT: Record<Difficulty, number> = {
	[Difficulty.SAFE]: 0,
	[Difficulty.MODERATE]: 6,
	[Difficulty.DANGEROUS]: 12,
	[Difficulty.HOSTILE]: 20,
	[Difficulty.NIGHTMARE]: 35,
	[Difficulty.HELL]: 99,
};

/**
 * Indoor rooms allow one enemy per this many tiles, so a small room can't hold the full cap — an
 * 8×8 cellar holds one, a 24×16 hall seven. That cap is also the room's whole spawn budget for a
 * visit (`EnemySystem.spawnForChunk`), so a room can be cleared rather than refilling forever.
 */
export const INDOOR_TILES_PER_ENEMY = 50;

/**
 * Ceiling on live enemies within `SPAWN_RING_TILES.max + NEARBY_MARGIN_TILES` of the player.
 * Waves refill this local count, not the room total, so a player crossing a large room always
 * has company. `MAX_ENEMY_COUNT` remains the room-wide ceiling. Deliberately flat across tiers:
 * difficulty mostly changes *what* spawns (`SPAWN_WEIGHTS_BY_DIFFICULTY`), not how many.
 */
export const NEARBY_ENEMY_CAP: Record<Difficulty, number> = {
	[Difficulty.SAFE]: 0,
	[Difficulty.MODERATE]: 3,
	[Difficulty.DANGEROUS]: 4,
	[Difficulty.HOSTILE]: 5,
	[Difficulty.NIGHTMARE]: 6,
	[Difficulty.HELL]: 8,
};

/**
 * At night (`isSleepTime`) every tier's caps — `MAX_ENEMY_COUNT`, `NEARBY_ENEMY_CAP` and an indoor
 * room's budget — are scaled by this, so the dark is a little more crowded without a second table.
 */
export const NIGHT_SPAWN_CAP_MULTIPLIER = 1.25;

export function nightScaledCap(cap: number, night: boolean): number {
	return night ? Math.round(cap * NIGHT_SPAWN_CAP_MULTIPLIER) : cap;
}

/** Seconds an indoor room stays quiet after its last wave enemy dies, before the next wave. */
export const ROOM_CLEARED_RESPAWN_DELAY = 900;

/** Wave enemies appear this many tiles (Chebyshev) from the player: out of reach, near enough to matter. */
export const SPAWN_RING_TILES = { min: 6, max: 14 };

/** Enemies beyond the spawn ring by more than this don't count toward `NEARBY_ENEMY_CAP`. */
export const NEARBY_MARGIN_TILES = 4;

/**
 * Wave pacing for one difficulty tier.
 *
 * `initialCount` spawns immediately on chunk load. Afterwards a batch of
 * `batchMin`..`batchMax` enemies spawns every `intervalMin`..`intervalMax` seconds
 * until MAX_ENEMY_COUNT is reached.
 */
export interface SpawnWaveConfig {
	initialCount: number;
	batchMin: number;
	batchMax: number;
	intervalMin: number;
	intervalMax: number;
}

export const SPAWN_WAVE_CONFIG: Record<Difficulty, SpawnWaveConfig> = {
	[Difficulty.SAFE]: {
		initialCount: 0,
		batchMin: 0,
		batchMax: 0,
		intervalMin: 0,
		intervalMax: 0,
	},
	[Difficulty.MODERATE]: {
		initialCount: 2,
		batchMin: 1,
		batchMax: 2,
		intervalMin: 6,
		intervalMax: 10,
	},
	[Difficulty.DANGEROUS]: {
		initialCount: 3,
		batchMin: 1,
		batchMax: 2,
		intervalMin: 5,
		intervalMax: 9,
	},
	[Difficulty.HOSTILE]: {
		initialCount: 3,
		batchMin: 1,
		batchMax: 3,
		intervalMin: 5,
		intervalMax: 8,
	},
	[Difficulty.NIGHTMARE]: {
		initialCount: 4,
		batchMin: 2,
		batchMax: 3,
		intervalMin: 4,
		intervalMax: 7,
	},
	[Difficulty.HELL]: {
		initialCount: 5,
		batchMin: 2,
		batchMax: 4,
		intervalMin: 3,
		intervalMax: 6,
	},
};

/** Fallback "spotted you" vocalization for enemy types that don't declare a `spotSound`. */
export const DEFAULT_SPOT_SOUND = '/audio/sfx/voice/zombie/spot.ogg';

/**
 * Per-enemy-type combat and perception tuning.
 *
 * `attack` is damage dealt to the player per hit; `speed` is tiles per second
 * while chasing (halved while wandering). `attackRadius` and `awarenessRadius` are
 * in tiles — awareness is the distance at which the enemy starts chasing. It keeps
 * chasing until the player is `ENEMY_AI_CONFIG.loseRadiusFactor` times that far away,
 * then drops back to idle: the gap between the two radii is what stops an enemy at the
 * edge of its awareness flickering between chase and idle every frame. The hitbox is
 * smaller than the sprite frame; the offsets position the frame around the hitbox.
 */
export interface EnemyStats {
	health: number;
	attack: number;
	speed: number;
	attackRadius: number;
	attackCooldown: number;
	awarenessRadius: number;
	hitboxW: number;
	hitboxH: number;
	hitboxOffsetX: number;
	hitboxOffsetY: number;
}

/** Ordinary mobs: zombies, swamp lurkers and wildlife. Add new non-boss mobs here. */
export enum HostileMobType {
	WALKER_ZOMBIE = 'walker-zombie', // bite
	SOLDIER_ZOMBIE = 'soldier-zombie', // grenade throw, bite
	SPRINTER_ZOMBIE = 'sprinter-zombie', // bite
	LAZY_ZOMBIE = 'lazy-zombie', // bite, never moves
	HUNCHBACK_ZOMBIE = 'hunchback-zombie', // bite
	CRAWLER_ZOMBIE = 'crawler-zombie', // bite
	TANK_ZOMBIE = 'tank-zombie', // bite
	SKELE_ZOMBIE = 'skele-zombie', // bite
	LAB_ZOMBIE = 'lab-zombie', // bite
	CONSTRUCTION_ZOMBIE = 'construction-zombie', // bite
	TUNDRA_ZOMBIE = 'tundra-zombie', // bite
	SUNDRIED_ZOMBIE = 'sundried-zombie', // bite
	GRAVEYARD_ZOMBIE = 'graveyard-zombie', // bite
	PRISON_ZOMBIE = 'prison-zombie', // bite
	/** Placed on swamp water by the map, never rolled from SPAWN_WEIGHTS — see SubmergedConfig. */
	SWAMP_LURKER_ZOMBIE = 'swamp-lurker-zombie', // poison ball
	/** Forest wildlife, rolled by `EnemySystem.spawnBears` and never from SPAWN_WEIGHTS — see BEAR_SPAWN_WEIGHTS. */
	GRIZZLY_BEAR = 'grizzly-bear', // swipe, bite
	SPIRIT_BEAR = 'spirit-bear', // swipe, bite
}

/** Bosses. Authored onto a map by id, never rolled from SPAWN_WEIGHTS — see BossDef. */
export enum BossMobType {
	SAND_GOLEM_BOSS = 'sand-golem-boss', // ground smash, fireball, swing
	FOREST_DRUID_BOSS = 'forest-druid-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
	JUNKYARD_TITAN = 'junkyard-titan-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
	MT_ROCKY_BOSS = 'mt-rocky-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
	SEWER_SLUDGE_BOSS = 'sewer-sludge-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
	SWAMP_BOSS = 'swamp-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
	TRICKSTER_BOSS = 'trickster-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
	BUFF_TANK_BOSS = 'buff-tank-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
	MINER_CAVE_BOSS = 'miner-cave-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
	MUTANT_PLANT_BOSS = 'mutant-plant-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
	MAD_SCIENTIST = 'mad-scientist-boss', // TODO: mechanics not implemented, see its ENEMY_TYPES entry
}

/** Every mob type: `HostileMobType | BossMobType`, usable as both a type and a value (`EnemyType.SAND_GOLEM_BOSS`). */
export type EnemyType = HostileMobType | BossMobType;
export const EnemyType = { ...HostileMobType, ...BossMobType } as const;

/**
 * What makes an enemy type a *boss*, as a block on its type definition.
 *
 * **A boss is deliberately not a subclass.** Everything a boss has that a shambler doesn't is
 * a field, and every behavioural difference is a conditional in an update path `EnemySystem`
 * already runs. The fight itself — abilities, pathing, damage, loot — is the ordinary enemy
 * code, unchanged; a `Boss extends Enemy` layer would have overridden nearly all of it to
 * change none of it.
 *
 * The presence of this block is what flips those conditionals on. Placement is separate and
 * lives on the map (`MapBoss` in MapSystem.ts), because *which* map a boss stands on and
 * *what* it does are independent questions — the same type could headline two rooms.
 */
export interface BossDef {
	/**
	 * Health regained per second while the player is on the boss's map. Slow on purpose: it
	 * punishes a stalled fight without ever out-healing sustained damage.
	 *
	 * It keeps ticking while the boss is DORMANT (before the player has come close enough for
	 * its geometry to render). That is deliberate — backing off just out of range must not be a
	 * safe place to heal up from, and the boss doing the same is the symmetric rule.
	 */
	autoHealPerSecond: number;
	/**
	 * Track that takes over the music layer at MusicPriority.BOSS when the boss first notices
	 * the player, and hands back to the map's ambient on its death or on leaving the map.
	 */
	music: string;
	/** One-shot music sting when the boss is defeated, over the battle track fading out. */
	defeatSting: string;
	/** Shown above the boss's floating health bar. */
	name: string;
	/**
	 * Width of the floating health bar relative to an ordinary enemy's; the height is unchanged.
	 * It is the same bar with the same show-on-hit timer — a boss simply wears a wider one, raised
	 * above its sprite rather than its hitbox, with its name over it.
	 */
	healthBarScale: number;
}

/**
 * One stack an enemy type spawns carrying. Not loot — this is what the enemy *uses*.
 *
 * Today the only thing an enemy does with its inventory is drink a power-up (see
 * `EnemySystem.updateItemUse`): any entry whose item declares `_buff` is a stimulant it will
 * take when it isn't already under that buff. The shape is a stack rather than a plain id so a
 * finite supply is expressible — a Sand Golem with 3 tubes runs out; one with 99 does not.
 *
 * Deliberately separate from `lootTable`. A carried item is not a dropped item: the Sand Golem's
 * poison tubes are `droppable: false` precisely so they can't be farmed off its corpse.
 */
export interface EnemyInventoryEntry {
	itemId: ItemId;
	quantity: number;
}

/**
 * A stationary popup enemy that lurks under liquid and rises to attack — opt-in by data, so a type
 * without this block never reaches the submerged path in `EnemySystem`. It never walks: it only
 * cycles under → emerge → notice → surfaced (throwing) → sink, and can't be hit while under or
 * mid-emerge/sink. Its sheets are `underwater`, `emerge`, `notice`, `creep`, `throw` and `plop`.
 */
export interface SubmergedConfig {
	/** Tiles from the player (with a clear line) at which it rises. */
	emergeRadius: number;
	/** Tiles past which a surfaced one loses interest and sinks. */
	sinkRadius: number;
	/** Throws it makes in one surfacing before sinking. */
	throwsPerSurface: number;
	/** Seconds it stays up at most, throwing or not. */
	maxSurfacedSeconds: number;
	/** Seconds under before it may rise again. */
	resurfaceDelay: number;
	emergeSound: string | null;
	sinkSound: string | null;
}

/**
 * Full definition of one enemy type: art, audio, combat stats, and drops.
 * `maxDrops` caps how many loot rolls a kill makes (1..maxDrops).
 */
export interface EnemyTypeDef {
	/**
	 * Player-facing name, as the Monsterdex card titles it. Required, so `tsc` catches a new type
	 * that forgets one. A boss takes its name from `CHARACTERS` — the same single source
	 * `BossDef.name` reads — rather than repeating the string.
	 */
	name: string;
	/** One line of flavour under the name on the Monsterdex card. Required for the same reason. */
	description: string;
	sprite: string;
	attackSprite: string;
	/**
	 * Hand-authored portrait for the enemy stat card and the Monsterdex — a 128×128 face crop, not
	 * a frame of the walk sheet, so it can be drawn with detail the 32×32 sprite has no room for.
	 * Omitted leaves the portrait hole empty (the Monsterdex keeps a blank square of the same size).
	 */
	portrait?: string;
	sounds: EntitySounds;
	stats: EnemyStats;
	/**
	 * How the `run` sheet was authored, so its cadence scales with the speed the enemy actually
	 * moves at: a half-speed wander plays its legs at half rate instead of skating, and a
	 * sprinting sprinter's legs keep up with it. Set `speed` to the pace the frames were drawn
	 * for — `stats.speed` for every type today. No enemy folder ships a `walk` set yet; one that
	 * does would declare a second `GaitConfig` here and `EnemySystem` would pick it for a wander.
	 */
	run: GaitConfig;
	lootTable: LootTableEntry[];
	maxDrops: number;
	/**
	 * Chance (0..1) that a kill rolls its `lootTable` at all. Zombies are for XP, not loot — the
	 * containers are the supply line — so an ordinary type keeps this to a few percent and only a
	 * boss is a guaranteed drop.
	 */
	dropChance: number;
	/**
	 * Items rolled independently of `lootTable`, each at its own chance, whenever the kill drops at
	 * all. For a trophy that must stay rare however short the table is — a literal table entry
	 * competes for weight with its siblings, so it cannot.
	 */
	rareDrops?: { itemId: ItemId; chance: number }[];
	/**
	 * Chance (0..1) that one of this type's **melee** strikes opens a bleeding wound on the player —
	 * `DebuffType.BLEED`, rolled per landed hit in `EnemySystem.executeAbility`.
	 *
	 * **Entirely optional, and absent means never**, which is what keeps the whole feature off the
	 * update path of any type that doesn't want it (the Sand Golem declares none: a boss's damage comes
	 * from its abilities, and a 200-damage bleed on top of a ground smash is not a fight). Tune it
	 * per type here — a lunging sprinter bites more reliably than a shambling corpse.
	 *
	 * Melee only, by construction: the roll lives in the `MELEE` case, so a fireball or a thrown
	 * grenade can't cause bleeding no matter what this says. That matches the fiction (a *bite*
	 * bleeds) and means a ranged type can carry a high value harmlessly.
	 */
	biteCausesBleed?: number;
	/**
	 * Stacks this type spawns carrying and can consume on itself — see `EnemyInventoryEntry`.
	 * Omit for the great majority of types, which carry nothing and never reach the item-use path.
	 */
	inventory?: EnemyInventoryEntry[];
	/**
	 * The strikes this type can perform once it has closed on the player, with per-ability
	 * range, cooldown, and windup. See EnemyAbilities.ts.
	 *
	 * Omit it and the type gets a single melee ability synthesized from `stats.attack`,
	 * `stats.attackRadius`, and `stats.attackCooldown` — which is what every enemy did before
	 * abilities existed, so leaving this absent changes nothing. Declare it to give a type
	 * more than one attack (a boss with a ground smash *and* a filler swing).
	 *
	 * "Stops at throwing range instead of walking into melee" is not a type flag either — it
	 * is `holdAtRange` on the ability that reaches, so the stand-off distance can never
	 * disagree with the attack it exists to serve.
	 */
	abilities?: EnemyAbility[];
	/**
	 * Animation sets this type ships beyond the four every enemy folder has ('idle', 'run',
	 * 'attack', 'spawn') — loaded by `EnemySystem.init` alongside them.
	 *
	 * It exists so an ability can name its own animation: the boss's ground smash plays
	 * `'smash'`, a sheet only its folder has. Without this the animation would silently fall
	 * back and every one of the boss's attacks would look like the same swing.
	 */
	extraAnimations?: string[];
	/**
	 * Replaces the standard four ('idle', 'run', 'attack', 'spawn') for a folder that ships a
	 * different set — the swamp zombie has none of them. Every type sharing the folder must agree.
	 */
	animations?: string[];
	/** Makes this a stationary popup enemy that lurks under liquid. See SubmergedConfig. */
	submerged?: SubmergedConfig;
	/**
	 * The death throes this type plays as it despawns — see DeathAnimation.ts.
	 *
	 * Omit it and the type falls back to `PLACEHOLDER_DEATH_ANIMATIONS` (applied in the `Enemy`
	 * constructor), so every enemy and every boss animates its death today and adding per-type art
	 * later is a one-line data edit here rather than a change to any system.
	 *
	 * TODO-HUMAN: add sprite sheet — no type declares its own yet, so every enemy dies as the
	 * same zombie.
	 */
	deathAnimations?: DeathAnimationSet;
	/**
	 * Present only on boss types. Carries the persisted-health, auto-heal, music and
	 * activation-gate behaviour; see BossDef. Absent on every ordinary enemy, and its absence
	 * is what keeps all of that off their update path.
	 */
	boss?: BossDef;
	/**
	 * A conversation this type can trigger, authored right here beside its stats — see
	 * StoryScenes.ts. Written by hand by a developer, played at most once ever (the scene's
	 * `StorySceneId` is recorded in `gameStore.completedScenes` on completion).
	 *
	 * It lives on the type rather than in a scene registry because a boss's taunt belongs beside
	 * the boss: whoever writes the fight writes the words. Ordinary enemies may have one too —
	 * nothing here is boss machinery.
	 */
	dialogScene?: DialogSceneDef;
	/**
	 * Exertion pool for this type, or omit for an enemy that never runs out of breath — which is
	 * every type that declares neither `sprint` below nor a `staminaCost` on any ability, and is
	 * why a shambler's behaviour is untouched by any of this. See Stamina.ts.
	 *
	 * What spends it: a chase `sprint`, and abilities that price themselves. What running dry
	 * does to an enemy is stand still for `exhaustionDuration` — no movement, no attacks — which
	 * is the buffer that stops a boss chaining its heaviest attack back to back.
	 */
	stamina?: StaminaConfig;
	/**
	 * Chase burst: while stamina lasts, this type closes at `speedMultiplier` times its normal
	 * speed and pays `drainPerSecond` for it. Requires `stamina` — without a pool there is
	 * nothing to spend, so the sprint is ignored rather than free.
	 *
	 * This is the sprinter zombie's charge, expressed as a resource rather than as bespoke
	 * timers: it rushes, gasses out, stands panting, then rushes again once recovered.
	 */
	sprint?: SprintConfig;
	/**
	 * Roams a map as part of its fauna rather than arriving in a zombie wave: it neither counts
	 * against the wave caps nor holds a cleared room open. See `EnemySystem.spawnBears`.
	 */
	wildlife?: boolean;
	/** If true, enemy never attacks — charges toward player, stops short, pauses, then flees. */
	passive?: boolean;
	/** Tiles away from player where a passive enemy stops its charge. */
	passiveStopDistance?: number;
	/** Seconds the passive enemy pauses before fleeing. */
	passivePauseDuration?: number;
}

/**
 * AnimationSystem set-name prefix for an enemy type's animation sets, derived from the
 * last segment of its `sprite` folder — `/art/world/characters/hostile/enemies/placeholder-zombie/` becomes
 * `enemy_placeholder-zombie_`.
 *
 * Derived rather than declared so it cannot fall out of sync with the folder the art
 * actually lives in. It previously *was* a hand-written string match against
 * `characters/enemy/<name>`, and when that folder was renamed to `entities/` every type
 * silently fell through to the shambler's animations. Two enemy types may legitimately
 * share one folder (the sprinter reuses the shambler's art), which is why the prefix is
 * keyed on the folder and not on the EnemyType.
 */
export function enemyAnimPrefix(spritePath: string): string {
	const folder = spritePath.replace(/\/+$/, '').split('/').pop() ?? '';
	return `enemy_${folder}_`;
}

/** Every distinct sprite folder across all enemy types, for bulk animation loading. */
export function enemySpriteFolders(): string[] {
	return [...new Set(Object.values(ENEMY_TYPES).map((def) => def.sprite))];
}

/**
 * Seconds per `run` frame at the authored speed — the global 10fps every enemy sheet was
 * built at. One constant rather than five literals, since all five sheets share the cadence.
 */
const ENEMY_RUN_FRAME_DURATION = 0.1;

/**
 * The basic zombies built by `.claude/tools/art/characters/body-sheets` (`models/<folder>.model`): eight
 * directions, 12 fps run sheets, and their own death sheet in the folder. Feet sit on row 18 of
 * the 24×24 cell (`camera.anchor: auto`), so the hitbox and the corpse register there, not on the
 * bottom row the hand-drawn sheets use.
 */
const GENERATED_ZOMBIE_RUN_FRAME_DURATION = 1 / 12;
const GENERATED_ZOMBIE_GROUND_ROW_PX = 18;

/** The body's footprint in the 24×24 cell, measured off the sheets: 12×17, feet on the ground row. */
const GENERATED_ZOMBIE_HITBOX = {
	hitboxW: 12,
	hitboxH: 17,
	hitboxOffsetX: 6,
	hitboxOffsetY: GENERATED_ZOMBIE_GROUND_ROW_PX - 17,
};

const GENERATED_ZOMBIE_SOUNDS: EntitySounds = {
	attackSound: '/audio/sfx/voice/zombie/attack.ogg',
	hurtSound: '/audio/sfx/voice/zombie/hurt.ogg',
	deathSound: '/audio/sfx/voice/zombie/death.ogg',
	spawnSound: '/audio/sfx/voice/zombie/idle.ogg',
	walkSound: '/audio/sfx/footsteps/shuffle.ogg',
	idleSound: '/audio/sfx/voice/zombie/idle.ogg',
	idleSoundInterval: [4, 8],
};

/**
 * Folders whose sheets are named `<cell>x<cell>-<anim>-sheet.json` rather than the legacy
 * `<anim>.json`, with that cell size. Their portraits follow suit: `128x128-dialog-potrait.png`
 * and `64x64-profile-pic.png`.
 */
const PLACEHOLDER_ZOMBIE_FOLDER =
	'/art/world/characters/hostile/enemies/placeholder-zombie/';
const PLACEHOLDER_BOSS_FOLDER =
	'/art/world/characters/hostile/bosses/placeholder-boss/';
const SHEET_NAMED_FOLDERS = new Map([
	[PLACEHOLDER_ZOMBIE_FOLDER, 16],
	[PLACEHOLDER_BOSS_FOLDER, 40],
]);

/** URL of one animation atlas inside an enemy sprite folder, per that folder's naming scheme. */
export function enemyAnimAtlasUrl(folder: string, anim: string): string {
	const cell = SHEET_NAMED_FOLDERS.get(folder);
	return cell
		? `${folder}${cell}x${cell}-${anim}-sheet.json`
		: `${folder}${anim}.json`;
}

/** Feet sit on row 28 of the placeholder boss's 40×40 cell. */
const PLACEHOLDER_BOSS_GROUND_ROW_PX = 28;

/** The body's footprint in the 40×40 cell, measured off the sheets: 20×26, feet on the ground row. */
const PLACEHOLDER_BOSS_HITBOX = {
	hitboxW: 20,
	hitboxH: 26,
	hitboxOffsetX: 10,
	hitboxOffsetY: PLACEHOLDER_BOSS_GROUND_ROW_PX - 26,
};

const PLACEHOLDER_BOSS_DEATH_ANIMATIONS: DeathAnimationSet = {
	[DeathAnimationKind.DEFAULT]: {
		atlas: `${PLACEHOLDER_BOSS_FOLDER}40x40-death-sheet.json`,
		animation: 'death',
		frameDuration: 0.1,
		groundRowPx: PLACEHOLDER_BOSS_GROUND_ROW_PX,
	},
};

const PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS: DeathAnimationSet = {
	[DeathAnimationKind.DEFAULT]: {
		atlas: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-death-sheet.json`,
		animation: 'death',
		frameDuration: 0.1,
		groundRowPx: GENERATED_ZOMBIE_GROUND_ROW_PX,
	},
};

/** What an ordinary zombie can turn out to have had in its pockets — oddities, never gear. */
const ZOMBIE_POCKET_LOOT: LootTableEntry[] = [
	ItemId.WHITE_MONSTER,
	ItemId.VINYL_RECORD,
	ItemId.NICOTINE_POUCH,
];

/**
 * The bears from `.claude/tools/art/characters/body-sheets` (`models/grizzly-bear.model`, `spirit-bear.model`):
 * 32×32 cells, eight directions, 12 fps run sheet, own death sheet. Feet sit on row 20 of the cell.
 * Three strikes — a bite and two claw swipes — rotate through their own cooldowns, so a bear
 * never repeats one attack back to back.
 */
const BEAR_GROUND_ROW_PX = 20;
const BEAR_HITBOX = { w: 16, h: 12 };
const BEAR_MELEE_REACH_TILES = 1.5;
const BEAR_RUN_FRAME_DURATION = 1 / 12;

/** Sand Golem-voiced for now: the closest existing growl. */
const BEAR_SOUNDS: EntitySounds = {
	attackSound: '/audio/sfx/voice/sand-golem-boss/attack.ogg',
	hurtSound: '/audio/sfx/voice/sand-golem-boss/hurt.ogg',
	deathSound: '/audio/sfx/voice/sand-golem-boss/death.ogg',
	spawnSound: null,
	walkSound: '/audio/sfx/voice/deer/hooves.ogg',
	idleSound: '/audio/sfx/voice/sand-golem-boss/idle.ogg',
	idleSoundInterval: [8, 16],
};

const BEAR_LOOT: LootTableEntry[] = [ItemId.RAW_MEAT];

/** Chance (0..1) a bear kill also yields its claw. TODO-HUMAN: dev value. */
const BEAR_CLAW_DROP_CHANCE = 0.05;

function bear(
	folder: string,
	name: string,
	description: string,
	tuning: {
		health: number;
		attack: number;
		speed: number;
		awarenessRadius: number;
		biteCausesBleed: number;
	},
): EnemyTypeDef {
	const sprite = `/art/world/characters/hostile/enemies/${folder}/`;
	const strike = (
		id: string,
		animation: string,
		damageScale: number,
	): EnemyAbility => ({
		kind: AbilityKind.MELEE,
		id,
		animation,
		damage: Math.round(tuning.attack * damageScale),
		rangeTiles: BEAR_MELEE_REACH_TILES,
		cooldown: 2.4,
		cooldownJitter: 0.3,
		recovery: 0.6,
		windup: 0.3,
	});
	return {
		name,
		description,
		sprite,
		portrait: `${sprite}128x128-profile-pic.png`,
		attackSprite: `${sprite}32x32-attack-sheet.png`,
		animations: ['idle', 'run', 'attack', 'swipe_l', 'swipe_r'],
		wildlife: true,
		sounds: BEAR_SOUNDS,
		stats: {
			health: tuning.health,
			attack: tuning.attack,
			speed: tuning.speed,
			attackRadius: BEAR_MELEE_REACH_TILES,
			attackCooldown: 2.4,
			awarenessRadius: tuning.awarenessRadius,
			hitboxW: BEAR_HITBOX.w,
			hitboxH: BEAR_HITBOX.h,
			hitboxOffsetX: (32 - BEAR_HITBOX.w) / 2,
			hitboxOffsetY: BEAR_GROUND_ROW_PX - BEAR_HITBOX.h,
		},
		run: { speed: tuning.speed, frameDuration: BEAR_RUN_FRAME_DURATION },
		lootTable: BEAR_LOOT,
		maxDrops: 2,
		dropChance: 1,
		rareDrops: [{ itemId: ItemId.BEAR_CLAW, chance: BEAR_CLAW_DROP_CHANCE }],
		biteCausesBleed: tuning.biteCausesBleed,
		abilities: [
			strike('swipeRight', 'swipe_r', 1),
			strike('swipeLeft', 'swipe_l', 1),
			strike('bite', 'attack', 1.2),
		],
		deathAnimations: {
			[DeathAnimationKind.DEFAULT]: {
				atlas: `${sprite}death.json`,
				animation: 'death',
				frameDuration: 0.1,
				groundRowPx: BEAR_GROUND_ROW_PX,
			},
		},
	};
}

/**
 * A boss registered ahead of its art and mechanics: the placeholder boss sheets, the Sand Golem's
 * voice and music, and the default melee. Nothing places these on a map yet.
 */
function placeholderBoss(
	name: string,
	description: string,
	health: number,
): EnemyTypeDef {
	return {
		name,
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description,
		sprite: PLACEHOLDER_BOSS_FOLDER,
		attackSprite: `${PLACEHOLDER_BOSS_FOLDER}40x40-attack-sheet.png`,
		portrait: `${PLACEHOLDER_BOSS_FOLDER}128x128-dialog-potrait.png`,
		sounds: {
			attackSound: '/audio/sfx/voice/sand-golem-boss/attack.ogg',
			hurtSound: '/audio/sfx/voice/sand-golem-boss/hurt.ogg',
			deathSound: '/audio/sfx/voice/sand-golem-boss/death.ogg',
			spawnSound: '/audio/sfx/voice/sand-golem-boss/idle.ogg',
			walkSound: '/audio/sfx/footsteps/stomp.ogg',
			idleSound: '/audio/sfx/voice/sand-golem-boss/idle.ogg',
			idleSoundInterval: [3, 6],
		},
		stats: {
			health,
			attack: 20,
			speed: 0.7,
			attackRadius: 1.8,
			attackCooldown: 1.2,
			awarenessRadius: 7,
			...PLACEHOLDER_BOSS_HITBOX,
		},
		run: { speed: 0.7, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_BOSS_DEATH_ANIMATIONS,
		lootTable: [ItemId.MED_KIT],
		maxDrops: 1,
		dropChance: 1,
		boss: {
			autoHealPerSecond: 4,
			music: '/audio/music/boss-3-overload.ogg',
			defeatSting: '/audio/music/victory-sting.ogg',
			name,
			healthBarScale: 2.5,
		},
	};
}

export const ENEMY_TYPES: Record<EnemyType, EnemyTypeDef> = {
	[EnemyType.WALKER_ZOMBIE]: {
		name: 'Walker',
		// TODO-HUMAN: placeholder flavour copy.
		description:
			'A slow, dead-eyed wanderer that drifts toward noise — harmless alone, lethal in a crowd.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 50,
			attack: 5,
			speed: 0.8,
			// 1.3, not 1.0: the chase parks at contact (`ENEMY_AI_CONFIG.contactGapPx`), and a 1.0-tile
			// reach falls 3 px short of the player's centre from a corner-to-corner contact.
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.8, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		// The commonest enemy, so the lowest chance: a bite that bleeds every third swing from the
		// type you meet in packs would leave the player permanently wounded.
		biteCausesBleed: 0.15,
	},
	[EnemyType.HUNCHBACK_ZOMBIE]: {
		name: 'Hunchback',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description:
			'Bent double, long arms dragging — slow, but it takes a beating.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 120,
			attack: 12,
			speed: 0.6,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 3.5,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.6, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.CRAWLER_ZOMBIE]: {
		name: 'Crawler',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description:
			'Legs gone, it drags itself across the ground after anything warm.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 30,
			attack: 6,
			speed: 1.1,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 5,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 1.1, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.TANK_ZOMBIE]: {
		name: 'Tank',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description:
			'A hulking corpse that shrugs off punishment — strong, but slow.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 250,
			attack: 20,
			speed: 0.4,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.4, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.SKELE_ZOMBIE]: {
		name: 'Skeleton',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description: 'Little left but bone and sinew, rattling after the living.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 35,
			attack: 7,
			speed: 1.0,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4.5,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 1.0, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.LAB_ZOMBIE]: {
		name: 'Lab Scientist',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description:
			'A lab worker still in a bloodied coat, shuffling through the halls it once ran.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 45,
			attack: 6,
			speed: 0.8,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.8, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.CONSTRUCTION_ZOMBIE]: {
		name: 'Construction Worker',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description:
			'A site worker in a battered hard hat, still swinging at everything that moves.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 90,
			attack: 10,
			speed: 0.7,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.7, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.TUNDRA_ZOMBIE]: {
		name: 'Tundra Zombie',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description:
			'Frozen blue and wrapped in rags, it keeps walking long after the cold should have stopped it.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 60,
			attack: 7,
			speed: 0.8,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.8, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.SUNDRIED_ZOMBIE]: {
		name: 'Sundried Zombie',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description: 'Sunburnt and shredded, baked leathery by the desert sun.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 45,
			attack: 8,
			speed: 0.9,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4.5,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.9, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.GRAVEYARD_ZOMBIE]: {
		name: 'Graveyard Zombie',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description: 'Grey and pale, freshly clawed out of the ground.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 70,
			attack: 9,
			speed: 0.7,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.7, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.PRISON_ZOMBIE]: {
		name: 'Inmate',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description:
			'Still in its prison uniform, and still looking for a way out.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 65,
			attack: 8,
			speed: 0.85,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.85, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.LAZY_ZOMBIE]: {
		name: 'Lazy Harry',
		// TODO-HUMAN: placeholder flavour copy and tuning.
		description:
			"Too lazy to get up — it won't chase you, but stay out of arm's reach.",
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: GENERATED_ZOMBIE_SOUNDS,
		stats: {
			health: 50,
			attack: 5,
			speed: 0,
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 4,
			...GENERATED_ZOMBIE_HITBOX,
		},
		// The gait's reference pace, not its movement: `gaitFrameDuration` divides by it.
		run: { speed: 0.8, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		biteCausesBleed: 0.15,
	},
	[EnemyType.SOLDIER_ZOMBIE]: {
		name: 'Soldier',
		// TODO-HUMAN: placeholder flavour copy.
		description:
			'A swollen corpse that keeps its distance and lobs grenades, then shuffles off to throw again.',
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: {
			attackSound: '/audio/sfx/voice/soldier-zombie/attack.ogg',
			hurtSound: '/audio/sfx/voice/soldier-zombie/hurt.ogg',
			deathSound: '/audio/sfx/voice/soldier-zombie/death.ogg',
			spawnSound: '/audio/sfx/voice/soldier-zombie/spawn.ogg',
			walkSound: '/audio/sfx/footsteps/shuffle.ogg',
			idleSound: '/audio/sfx/voice/soldier-zombie/idle.ogg',
			idleSoundInterval: [4, 9],
		},
		stats: {
			health: 150,
			attack: 15,
			speed: 0.6,
			attackRadius: 1.5,
			attackCooldown: 1.5,
			awarenessRadius: 5,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 0.6, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		// Slow and uncommon, and its melee is only the filler between grenades — so a solid chance
		// on the rare occasion it does land one.
		biteCausesBleed: 0.3,
		abilities: [
			// The signature attack: holds at 5 tiles and lobs, shuffling between throws. The
			// cooldown range (1.85 ± 0.65s) is the old throwInterval min/max, kept as a range so a
			// group of bloaters doesn't throw in chorus.
			{
				kind: AbilityKind.THROW_GRENADE,
				id: 'grenade',
				rangeTiles: 5,
				cooldown: 1.85,
				cooldownJitter: 0.65,
				windup: 0.3,
				// The attack sheet is a melee swing, which reads wrong for an overarm lob.
				// TODO-HUMAN-ADD-ART: a throw pose for the bloater.
				animation: 'idle',
				priority: 10,
				holdAtRange: true,
				maxUses: 99,
				accuracyRadius: 1.5,
				// Deliberately a little slower than the player's throw — the lob stays readable
				// enough to break line of sight or roll away from.
				throwSpeed: 12,
				fuseTimer: 1.5,
				blastRadius: 2.0,
				damage: 30,
				repositionAfterUse: {
					distanceMin: 0.5,
					distanceMax: 1.5,
					towardPlayerChance: 0.5,
					speedFactor: 1.4,
				},
			},
			// Filler swing, so closing to contact with a thrower is no longer free. Lower priority
			// than the grenade, so it only fires when the player is inside 1.5 tiles.
			{
				kind: AbilityKind.MELEE,
				id: 'swing',
				damage: 15,
				rangeTiles: 1.5,
				cooldown: 1.5,
				windup: 0.08,
			},
		],
	},
	[EnemyType.SPRINTER_ZOMBIE]: {
		name: 'Sprinter',
		// TODO-HUMAN: placeholder flavour copy.
		description:
			'A fresh corpse that charges at full tilt the moment it spots you, until its lungs give out.',
		sprite: PLACEHOLDER_ZOMBIE_FOLDER,
		portrait: `${PLACEHOLDER_ZOMBIE_FOLDER}128x128-dialog-potrait.png`,
		attackSprite: `${PLACEHOLDER_ZOMBIE_FOLDER}16x16-attack-sheet.png`,
		sounds: {
			attackSound: '/audio/sfx/voice/sprinter-zombie/attack.ogg',
			hurtSound: '/audio/sfx/voice/sprinter-zombie/hurt.ogg',
			deathSound: '/audio/sfx/voice/sprinter-zombie/death.ogg',
			spawnSound: '/audio/sfx/voice/sprinter-zombie/idle.ogg',
			walkSound: '/audio/sfx/footsteps/shuffle.ogg',
			idleSound: '/audio/sfx/voice/sprinter-zombie/idle.ogg',
			idleSoundInterval: [3, 6],
		},
		stats: {
			health: 30,
			attack: 0,
			speed: 3.0,
			// Same corner-contact reasoning as the shambler's — see `contactGapPx`.
			attackRadius: 1.3,
			attackCooldown: 1.0,
			awarenessRadius: 6,
			...GENERATED_ZOMBIE_HITBOX,
		},
		run: { speed: 3.0, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_ZOMBIE_DEATH_ANIMATIONS,
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		// A lunging bite connects properly when it connects at all — though this type is `passive`
		// and never attacks today, so the value sits inert until that changes.
		biteCausesBleed: 0.35,
		// The charge is now a resource: ~3s of flat-out running, then 1.2s doubled over, then it
		// recovers and comes again. Its `passive` charge-and-flee loop below is untouched — the
		// stamina layer only decides how fast it moves and when it has to stop for air.
		stamina: {
			max: 100,
			regenPerSecond: 20,
			regenDelay: 0.4,
			exhaustionDuration: 1.2,
		},
		sprint: { speedMultiplier: 1.5, drainPerSecond: 32 },
		passive: true,
		passiveStopDistance: 2.5,
		passivePauseDuration: 0.5,
	},
	// Woods boss (Forest): an antlered druid, found deep in the woods.
	// Fight: the player attacks it with a mounted crossbow (a new MountedWeapon, placed near the lair).
	// Attack: shoots roots up out of the ground (a ground-targeted telegraphed hazard, like GROUND_SMASH).
	[EnemyType.FOREST_DRUID_BOSS]: placeholderBoss(
		'Antler Druid',
		'An antlered druid of the deep woods, wreathed in bark and moss, who calls the forest up against intruders.',
		1000,
	),
	// Junkyard boss: a titan built out of scrap.
	// Attack: throws cars, metal and junk (a lobbed projectile ability, several junk variants).
	[EnemyType.JUNKYARD_TITAN]: placeholderBoss(
		'Junkyard Titan',
		'A hulking heap of scrap and wrecked cars, hurling its own junk at anyone who comes near.',
		1000,
	),
	// Mountain boss (Mt. Rocky): a rock giant.
	// Attack: throws rocks (a lobbed projectile ability).
	[EnemyType.MT_ROCKY_BOSS]: placeholderBoss(
		'Mountain Crusher',
		'A living slab of mountain that tears loose boulders and hurls them down on the valley.',
		1000,
	),
	// Sewer boss: sludge and steam, themed on the pipes.
	// Attacks: steam vents and water jets from the pipes; sludge pools / green sludge water on the floor;
	// sends rats to attack the player.
	[EnemyType.SEWER_SLUDGE_BOSS]: placeholderBoss(
		'Sludge King',
		'A bloated tyrant of the sewers, wired into the pipes and wading in its own filth.',
		1000,
	),
	// Swamp boss: the poison bog boss.
	// Attacks: large poison bombs (a bigger POISON_BALL); leaves sludge on the ground that the player gets stuck in (a slow / root zone).
	[EnemyType.SWAMP_BOSS]: placeholderBoss(
		'Bog Horror',
		'A poison-sodden horror of the bog, lobbing bloated bombs of venom.',
		1000,
	),
	// Psycho boss: a skinny, lanky zombie with Einstein hair; think Green Goblin.
	// Mechanics not designed yet.
	[EnemyType.TRICKSTER_BOSS]: placeholderBoss(
		'The Trickster',
		'A skeletal, lanky lunatic with wild white hair and a manic grin, cackling as it stalks its prey.',
		1000,
	),
	// Brawler boss: pure muscle, possibly with rocky armour.
	// No ranged attacks, it just fights: charges and runs into walls, like the spike mushroom in Core Keeper (stunned on impact).
	[EnemyType.BUFF_TANK_BOSS]: placeholderBoss(
		'Ironhide',
		'Pure muscle wrapped in rocky armour, with nothing on its mind but charging straight through you.',
		1000,
	),
	// Mine / cave boss.
	// Attacks: webs that get the player stuck (a slow / root zone); rocks fall on the player from the ceiling (ground-targeted hazard).
	[EnemyType.MINER_CAVE_BOSS]: placeholderBoss(
		'Cave Weaver',
		'A thing that lives in the mine, strung with webbing and dropping the roof on trespassers.',
		1000,
	),
	// Botanical-area boss: a giant mutant plant / Venus flytrap.
	// Attack: spawns mutant plants (minions).
	[EnemyType.MUTANT_PLANT_BOSS]: placeholderBoss(
		'Overgrowth',
		'A monstrous Venus flytrap grown huge in the botanical gardens, spitting out lesser plants.',
		1000,
	),
	// Final lab boss: half-human.
	// Attacks: zapping / electric powers; closes doors (locks the arena).
	[EnemyType.MAD_SCIENTIST]: placeholderBoss(
		'The Mad Doctor',
		'Half man, half experiment, crackling with current at the heart of the lab.',
		1000,
	),
	/**
	 * The Sand Golem — the first boss. A slow, enormously durable bruiser with three attacks whose
	 * priorities *are* its AI: it lobs fireballs while closing, slams the ground the moment that
	 * comes off cooldown, and swings between the two.
	 *
	 * Nothing here is boss-specific machinery. The stats, abilities and loot table are the same
	 * fields every type declares; the `boss` block is what adds persisted health, auto-heal,
	 * music and the movement gate.
	 */
	[EnemyType.SAND_GOLEM_BOSS]: {
		name: CHARACTERS[CharacterId.SAND_GOLEM_BOSS].name,
		// TODO-HUMAN: placeholder flavour copy.
		description:
			'A towering boss that hurls fireballs as it closes, then flattens everything around it with a ground slam.',
		sprite: PLACEHOLDER_BOSS_FOLDER,
		attackSprite: `${PLACEHOLDER_BOSS_FOLDER}40x40-attack-sheet.png`,
		portrait: `${PLACEHOLDER_BOSS_FOLDER}128x128-dialog-potrait.png`,
		sounds: {
			attackSound: '/audio/sfx/voice/sand-golem-boss/attack.ogg',
			hurtSound: '/audio/sfx/voice/sand-golem-boss/hurt.ogg',
			deathSound: '/audio/sfx/voice/sand-golem-boss/death.ogg',
			spawnSound: '/audio/sfx/voice/sand-golem-boss/idle.ogg',
			walkSound: '/audio/sfx/footsteps/stomp.ogg',
			idleSound: '/audio/sfx/voice/sand-golem-boss/idle.ogg',
			idleSoundInterval: [3, 6],
		},
		stats: {
			// Long by design — see BossDef. At the player's rifle DPS this is a minutes-long fight,
			// which is the whole reason the health is persisted rather than transient.
			health: 2000,
			// Mirrors the 'swing' ability below. Unused while `abilities` is declared (the synthesized
			// default melee is what reads these), but kept consistent so the two can't disagree.
			attack: 25,
			speed: 0.7,
			attackRadius: 1.8,
			attackCooldown: 1.2,
			// Doubles as the boss-music trigger: the override starts when the boss first notices the
			// player, which is this radius.
			awarenessRadius: 7,
			...PLACEHOLDER_BOSS_HITBOX,
		},
		run: { speed: 0.7, frameDuration: GENERATED_ZOMBIE_RUN_FRAME_DURATION },
		deathAnimations: PLACEHOLDER_BOSS_DEATH_ANIMATIONS,
		// The one guaranteed drop: a reward for the fight, not a gear roll.
		lootTable: [
			ItemId.MED_KIT,
			ItemId.MILITARY_MRE,
			ItemId.ANTIDOTE_VIAL,
			ItemId.VINYL_RECORD,
		],
		maxDrops: 3,
		dropChance: 1,
		// No `biteCausesBleed` on purpose. A boss's threat is its abilities, and a 200-damage bleed
		// stacked on a ground smash during a minutes-long fight is not a fight — it is a death
		// sentence for anyone out of bandages. Bleeding is a hazard of the horde, not of the boss.

		/*
		 * The Sand Golem's taunt. Placeholder copy — rewrite it freely, but do NOT change the scene's
		 * `id`: it is the key this scene is recorded under, so renaming it makes every existing save
		 * forget the conversation was played and it fires again.
		 */
		dialogScene: {
			id: StorySceneId.SAND_GOLEM_BOSS_TAUNT,
			lines: [
				{
					speaker: CharacterId.SAND_GOLEM_BOSS,
					text: "Hello, I'll defeat you",
				},
				{ speaker: CharacterId.PLAYER, text: 'Never!' },
				{ speaker: CharacterId.SAND_GOLEM_BOSS, text: 'Wanna bet?' },
				{
					speaker: CharacterId.SAND_GOLEM_BOSS,
					text: "I'll have you on your knees! Muahahaha",
				},
			],
		},
		/*
		 * The Sand Golem self-medicates, and carries one of each kind of thing to take: an antitoxin that
		 * makes it resistant to poison damage, and an energy drink that deepens the pool its ground
		 * slam spends. Effectively endless supplies, so over a minutes-long fight it is buffed most of
		 * the time, with a jittered gap each time one lapses — `EnemySystem.updateItemUse` tops up one
		 * item per attempt, so the two are drunk a beat apart rather than together.
		 *
		 * The poison tube is what makes a poison grenade a *bad* choice against this boss (it takes
		 * 30% of it) while the same grenade hits the player for full. Both items are `droppable: false`
		 * or in no loot table, so an enemy's supply can't be farmed off its corpse.
		 */
		inventory: [
			{ itemId: ItemId.POISON_TUBE, quantity: 99 },
			{ itemId: ItemId.WINGBULL_DRINK, quantity: 99 },
		],
		// The slam's budget, and nothing else — the fireball and the swing are free, like every
		// throw and every ordinary attack. Two slams' worth of reserves that take ~9s to rebuild
		// one, so the slam is paced by breath rather than only by its own 7s cooldown, and the
		// gaps are filled by the cheap attacks.
		//
		// No `movementDrainPerSecond` deliberately: the Sand Golem lumbers, and billing it for the walk
		// would pin the pool near empty for a minutes-long fight and retire the slam after the
		// first one. Something built to charge (see the sprinter) is what movement drain is for.
		stamina: {
			max: 200,
			regenPerSecond: 9,
			regenDelay: 1.5,
			// Only reachable by a slam that lands on an almost-empty pool, so it is rare and
			// self-inflicted — and a generous window to unload into when it happens.
			exhaustionDuration: 2,
		},
		boss: {
			autoHealPerSecond: 4,
			music: '/audio/music/boss-3-overload.ogg',
			defeatSting: '/audio/music/victory-sting.ogg',
			// One name for the boss everywhere: the health-bar label reads the dialog cast's.
			name: CHARACTERS[CharacterId.SAND_GOLEM_BOSS].name,
			healthBarScale: 2.5,
		},
		abilities: [
			// Signature attack, and the highest priority, so it fires the instant it is ready and
			// the other two cover the long cooldown. Its radius exceeds its range, so committing to
			// it is a guaranteed hit unless the player leaves during the (deliberately long) windup.
			{
				kind: AbilityKind.GROUND_SMASH,
				id: 'smash',
				sound: '/audio/sfx/melee/ground-slam.ogg',
				damage: 45,
				rangeTiles: 3,
				radiusTiles: 4,
				cooldown: 7,
				cooldownJitter: 1,
				// The slam is the heaviest thing the boss does, so it is followed by the longest lull —
				// a beat where it is closing but not attacking, and the player's window to punish it.
				recovery: 1.8,
				// Long on purpose: the boss rears up for a full second before it lands, which is what
				// makes the slam read as an event rather than another swing — and the player's cue to
				// leave the radius, since the damage falls off with distance from the centre.
				windup: 1.0,
				// A little heavier and longer than a grenade blast — the slam is the fight's punctuation,
				// so it should read as bigger than the explosions the player throws around.
				shakeIntensity: 4.5,
				shakeDuration: 0.45,
				staminaCost: 80,
				// TODO-HUMAN-ADD-ART: a dedicated smash sheet; the swing's `attack` stands in until then.
				animation: 'attack',
				priority: 20,
			},
			// Reaches most of the way across a room, so it is what the boss does on the approach.
			// No `holdAtRange`: unlike the bloater the Sand Golem is meant to close, and the fireball is
			// pressure while it does, not a reason to stand still. Free, like every throw and every
			// ordinary swing — its own cooldown paces it, and stamina is reserved for the slam.
			{
				kind: AbilityKind.FIREBALL,
				id: 'fireball',
				sound: '/audio/sfx/explosives/fireball.ogg',
				damage: 25,
				rangeTiles: 8,
				cooldown: 3,
				cooldownJitter: 0.8,
				// Stops a throw being immediately followed by a slam coming off its own cooldown, which
				// made the boss read as attacking constantly despite each attack being paced on its own.
				recovery: 1.2,
				windup: 0.4,
				priority: 10,
				accuracyRadius: 1.2,
				throwSpeed: 14,
				// Near-instant on landing — a fireball that sat fizzing would read as a grenade.
				fuseTimer: 0.15,
				// Small: the burn is for whoever it hits or lands beside, not a room-wide blast.
				blastRadius: 1.2,
				debuff: { type: DebuffType.BURN, durationSeconds: 1.5 },
			},
			// Filler, at the default priority: it only wins when both of the above are cooling down.
			// Deliberately free: it is the fallback the boss drops to when it can't afford anything
			// else, so pricing it could leave the Sand Golem with no usable attack at all.
			{
				kind: AbilityKind.MELEE,
				id: 'swing',
				damage: 25,
				rangeTiles: 1.8,
				cooldown: 1.2,
				windup: 0.15,
			},
		],
	},
	[EnemyType.SWAMP_LURKER_ZOMBIE]: {
		name: 'Swamp Lurker',
		// TODO-HUMAN: placeholder flavour copy.
		description:
			'A drowned rotter that never leaves the water. It watches from below, then lobs poison.',
		sprite: '/art/world/characters/hostile/enemies/swamp-lurker-zombie/',
		portrait:
			'/art/world/characters/hostile/enemies/swamp-lurker-zombie/128x128-profile-pic.png',
		attackSprite:
			'/art/world/characters/hostile/enemies/swamp-lurker-zombie/16x16-throw-sheet.png',
		animations: ['underwater', 'emerge', 'creep', 'notice', 'throw', 'plop'],
		submerged: {
			emergeRadius: 6,
			sinkRadius: 9,
			throwsPerSurface: 3,
			maxSurfacedSeconds: 8,
			resurfaceDelay: 2.5,
			emergeSound: '/audio/sfx/enemies/swamp-zombie-emerge.ogg',
			sinkSound: '/audio/sfx/enemies/swamp-zombie-sink.ogg',
		},
		sounds: {
			attackSound: POISON_BALL_SOUNDS.throw,
			hurtSound: '/audio/sfx/enemies/swamp-zombie-hurt.ogg',
			deathSound: '/audio/sfx/enemies/swamp-zombie-death.ogg',
			spawnSound: null,
			walkSound: null,
			idleSound: '/audio/sfx/enemies/swamp-zombie-idle.ogg',
			spotSound: '/audio/sfx/enemies/swamp-zombie-spot.ogg',
			idleSoundInterval: [6, 12],
		},
		stats: {
			health: 60,
			attack: 0,
			speed: 0,
			attackRadius: 0,
			attackCooldown: 2,
			awarenessRadius: 6,
			hitboxW: 12,
			hitboxH: 10,
			hitboxOffsetX: 6,
			hitboxOffsetY: GENERATED_ZOMBIE_GROUND_ROW_PX - 10,
		},
		run: { speed: 0, frameDuration: ENEMY_RUN_FRAME_DURATION },
		lootTable: ZOMBIE_POCKET_LOOT,
		maxDrops: 1,
		dropChance: 0.03,
		abilities: [
			{
				kind: AbilityKind.POISON_BALL,
				id: 'poison-ball',
				sound: POISON_BALL_SOUNDS.throw,
				impactSound: POISON_BALL_SOUNDS.impact,
				damage: 12,
				rangeTiles: 7,
				cooldown: 2,
				cooldownJitter: 0.5,
				// The sheet releases the ball on frame 3 of its 12 fps throw.
				windup: 0.25,
				animation: 'throw',
				accuracyRadius: 1.2,
				throwSpeed: 11,
				fuseTimer: 0.2,
				blastRadius: 1.25,
			},
		],
		deathAnimations: {
			[DeathAnimationKind.DEFAULT]: {
				atlas:
					'/art/world/characters/hostile/enemies/swamp-lurker-zombie/plop.json',
				animation: 'plop',
				groundRowPx: GENERATED_ZOMBIE_GROUND_ROW_PX,
			},
		},
	},
	// TODO-HUMAN: placeholder tuning and flavour copy.
	[EnemyType.GRIZZLY_BEAR]: bear(
		'grizzly-bear',
		'Grizzly Bear',
		'A scarred old bear gone wrong. Nothing in these woods hits harder.',
		{
			health: 250,
			attack: 30,
			speed: 1.1,
			awarenessRadius: 6,
			biteCausesBleed: 0.3,
		},
	),
	[EnemyType.SPIRIT_BEAR]: bear(
		'spirit-bear',
		'Spirit Bear',
		'A pale bear that turns up once in a long while. It is worse than the grizzly ones.',
		{
			health: 375,
			attack: 45,
			speed: 1.2,
			awarenessRadius: 7,
			biteCausesBleed: 0.4,
		},
	),
};

/**
 * Probability distribution used to pick a type for each spawned enemy, per difficulty tier:
 * harder zones swap the fodder for tougher types. Weights are relative (`rollWeighted` sums them).
 *
 * **Combat alignment.** Enemy health is per type, never scaled per area — a tier is harder because
 * of *which* types it rolls here, so a shambler reads the same everywhere. Each tier is tuned
 * against the weapon rarity a player reaching it should be holding (damage per second =
 * `attackStat / attackCooldown`; fists 12):
 *
 * | Tier      | Weapon (dps)     | Fodder hp → time to kill | Tank / elite hp   | Hit (vs 250 hp) |
 * |-----------|------------------|--------------------------|-------------------|-----------------|
 * | moderate  | common (20-30)   | 40-50 → ~2s              | —                 | 5-6             |
 * | dangerous | common/rare      | 60 → ~2s                 | —                 | 8               |
 * | hostile   | rare (45-55)     | 60 → ~1s                 | 120-150 → ~3s     | 12-30           |
 * | nightmare | epic (95-115)    | 60-120 → ~1s             | —                 | 40              |
 * | boss      | legendary (120+) | —                        | Sand Golem 2000 → 15s  | 25-45           |
 */
// Boss types are deliberately absent: a boss is placed on a specific tile of a specific map
// (see MapBoss in MapSystem.ts) and must never turn up in a random wave.
export const SPAWN_WEIGHTS_BY_DIFFICULTY: Record<
	Difficulty,
	{ type: EnemyType; weight: number }[]
> = {
	[Difficulty.SAFE]: [],
	[Difficulty.MODERATE]: [{ type: EnemyType.WALKER_ZOMBIE, weight: 3 }],
	[Difficulty.DANGEROUS]: [
		{ type: EnemyType.WALKER_ZOMBIE, weight: 3 },
		{ type: EnemyType.SPRINTER_ZOMBIE, weight: 1 },
	],
	[Difficulty.HOSTILE]: [
		{ type: EnemyType.WALKER_ZOMBIE, weight: 2 },
		{ type: EnemyType.SPRINTER_ZOMBIE, weight: 2 },
		{ type: EnemyType.SOLDIER_ZOMBIE, weight: 1 },
	],
	[Difficulty.NIGHTMARE]: [
		{ type: EnemyType.SPRINTER_ZOMBIE, weight: 3 },
		{ type: EnemyType.SOLDIER_ZOMBIE, weight: 2 },
	],
	[Difficulty.HELL]: [
		{ type: EnemyType.SPRINTER_ZOMBIE, weight: 3 },
		{ type: EnemyType.SOLDIER_ZOMBIE, weight: 3 },
	],
};

/**
 * What a forest bear turns out to be. Kept out of `SPAWN_WEIGHTS_BY_DIFFICULTY` on purpose: bears
 * are fauna with their own per-chunk roll, not a zombie wave.
 */
export const BEAR_SPAWN_WEIGHTS: { type: EnemyType; weight: number }[] = [
	{ type: EnemyType.GRIZZLY_BEAR, weight: 95 },
	{ type: EnemyType.SPIRIT_BEAR, weight: 5 },
];

/** Chance (0..1) that an outdoor chunk with forest floor has a bear at all. TODO-HUMAN: dev value. */
export const BEAR_SPAWN_CHANCE = 0.25;

/**
 * AI behaviour tuning shared by every enemy type. Per-type numbers (health,
 * damage, speed, perception) live in each EnemyTypeDef's `stats` block above;
 * these govern the state machine itself.
 */
export const ENEMY_AI_CONFIG = {
	/**
	 * Route search and following — see `PathingConfig`. The stall window is longer and its bar
	 * lower than the dog's, because the slowest type here (the bloater, 0.6 tiles/s) covers under
	 * 10px a second: a window the dog's size would read every honest shambling step as a stall.
	 */
	pathing: {
		...DEFAULT_PATHING,
		stuckTimeout: 0.4,
		stuckMinTravel: 2,
	} as PathingConfig,
	/**
	 * A chasing enemy loses the player only beyond `awarenessRadius × this`. Detecting and losing
	 * at the same radius made an enemy at the boundary flip CHASE↔IDLE every frame — re-searching
	 * its path and re-barking each time. See `AiShared.withinHysteresis`.
	 */
	loseRadiusFactor: 1.5,
	/**
	 * Aimless movement — see `WanderConfig`. The enemy's pause between legs is its IDLE state, so
	 * `pause` is what `Enemy.idleDuration` is rolled from. Short legs: a zombie mills about, it
	 * doesn't patrol.
	 */
	wander: {
		legTiles: [0.75, 2.5],
		pause: [2, 5],
		speedFactor: [0.35, 0.65],
		skipPauseChance: 0.15,
		personalityWeight: 0.5,
		arrivalTolerance: 1,
		blockedFraction: 0.5,
		targetAttempts: 6,
	} as WanderConfig,
	/** Seconds between footstep sounds while an enemy is moving. */
	walkSoundInterval: 2.5,
	/**
	 * ± playback-rate jitter on an enemy's idle, attack and death voice, so one sample per event
	 * reads as a crowd of different throats rather than the same clip on repeat.
	 */
	voicePitchVariation: 0.1,
	/** Seconds into the attack animation at which damage lands. */
	attackWindup: 0.08,
	/** Seconds chasing without landing an attack before checking if bored. */
	boredTimeout: 6,
	/**
	 * Where a chase ends: the enemy stops closing once the daylight between its hitbox edge and
	 * the player's (`AiShared.contactGap`, the larger of the two per-axis gaps) is at most this
	 * many pixels. Edge to edge, not centre to centre — the old 5 px centre tolerance parked every
	 * enemy inside the player's box, hidden only by draw order. Overlap (a negative gap) counts as
	 * arrived too, so an enemy the soft separation is still easing out doesn't step back in.
	 *
	 * Reach must still be guaranteed from there: every melee ability's `rangeTiles` has to cover the
	 * centre distance at the worst case, corner to corner at this gap —
	 * `hypot((hitboxW + player) / 2 + gap, (hitboxH + player) / 2 + gap)` — which for a 12x14 body
	 * is ~19 px, over the 16 px a 1.0-tile radius allows. `enemyContact.test.ts` fails the build on
	 * a type that can't reach; widen that type's `attackRadius` / `rangeTiles`, never this.
	 */
	contactGapPx: 1,
	/** How often (seconds) each enemy picks a new wobble offset during chase. */
	wobbleInterval: 0.6,
	/** Max angle (radians) the wobble can deflect from the true path direction. */
	wobbleMaxAngle: 0.35,
	/**
	 * The passive sprinter's retreat — see `FleeConfig`. The escape search itself is the shared
	 * default; only the timings are the enemy's.
	 */
	flee: {
		totalDuration: 8,
		speedFactor: 1.2,
		jitterInterval: 0.25,
		jitterMaxAngle: 0.3,
		stuckTimeout: 0.4,
		stuckMinTravel: 1,
		search: DEFAULT_FLEE_SEARCH,
	} as FleeConfig,
	/** Fraction of an intended shuffle step that must land, else the shuffle is called blocked. */
	repositionBlockedFraction: 0.5,
	/**
	 * Seconds a throw-clearance verdict is reused before being re-measured (see
	 * `Enemy.throwClearance`). A holding thrower asks every frame, and the answer only changes
	 * when something moves — so the cache also drops the moment either endpoint changes tile. At
	 * 0.1 s a grenade is never released on a line more than a few frames stale.
	 */
	throwClearanceCacheSeconds: 0.1,
	/**
	 * Scattered aim points a throw tries before falling back to the straight line at the player.
	 * More attempts means fewer abandoned throws in cluttered rooms, at the cost of that many
	 * swept line-of-sight casts on the frame the grenade is released.
	 */
	throwScatterAttempts: 4,
	/**
	 * [min, max] seconds an enemy waits before drinking another stimulant from its `inventory`.
	 *
	 * Re-rolled after every dose *and* on the expiry notification that triggers a restock, so
	 * refills are deliberately not seamless: the gap is a window where the buff is off and the enemy
	 * is fighting at its base numbers, which is what makes the buff readable to the player instead of
	 * a permanent stat change. Also rolled once at spawn, so a group doesn't dose in chorus — the
	 * same reason ability cooldowns jitter.
	 */
	itemUseDelay: [1.5, 4] as Range,
};
