/**
 * EnemyTypes — the shape of an enemy type, and the AI tuning every type shares.
 *
 * The types themselves are content: `content/data/hostile-mobs/` and `content/data/bosses/`, loaded
 * into `ENEMY_TYPES` by `src/content/enemies.ts`. What spawns where is `content/data/spawn-tables/`
 * (`src/content/spawnTables.ts`), and how many and how fast `content/config/enemy-spawning.yaml`
 * (`src/content/enemySpawning.ts`). Re-exports the Difficulty enum (used by map chunks; declared in
 * world/Difficulty.ts).
 *
 * What a type can *do* once it reaches the player is declared separately, as an ability
 * list — see EnemyAbilities.ts.
 */
import type { EnemyAbility } from './EnemyAbilities';
import {
	DEFAULT_FLEE_SEARCH,
	DEFAULT_PATHING,
	type FleeConfig,
	type GaitConfig,
	type PathingConfig,
	type Range,
	type WanderConfig,
} from './AiConfig';
import type { DeathAnimationSet } from '../DeathAnimation';
import type { EntitySounds } from '../EntitySounds';
import type { ItemId } from '../items/ItemId';
import type { SprintConfig, StaminaConfig } from '../traits/Stamina';
import type { DialogSceneDef } from '../world/StoryScenes';
export type { EntitySounds } from '../EntitySounds';
export { Rarity, type LootTableEntry } from '../items/Rarity';
export { Difficulty } from '../world/Difficulty';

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

/**
 * A mob type's id: a `content/data/hostile-mobs/` or `content/data/bosses/` entry. Saved in room
 * snapshots, the Monsterdex and boss records, so an id is never renamed. The defs themselves are
 * `ENEMY_TYPES` in `src/content/enemies.ts`.
 */
export type EnemyType = string;

/** The balance band a type is tuned to (`content/data/balance/targets.yaml` time-to-kill, hits-to-kill-player). */
export type EnemyRole = 'fodder' | 'tank' | 'elite' | 'boss';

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
 * Full definition of one enemy type: art, audio, combat stats, abilities and drops — one entry of
 * `content/data/hostile-mobs/` or `content/data/bosses/`, as `src/content/enemies.ts` loads it. Each
 * field's YAML spelling is documented in that folder's `_common.yaml`; the notes here are what the
 * engine does with it.
 */
export interface EnemyTypeDef {
	/** Player-facing name (its `nameKey`), as the Monsterdex card titles it and a boss's health bar reads. */
	name: string;
	/** One line of flavour under the name on the Monsterdex card (its `descKey`). */
	description: string;
	/** The balance band it is tuned to — see `EnemyRole`. */
	role: EnemyRole;
	sprite: string;
	/** How the folder names its sheets: 0 = `<anim>.json`, N = `<N>x<N>-<anim>-sheet.json`. Every type in a folder agrees. */
	sheetCell: number;
	/** Every animation set the folder loads for this type; `EnemySystem.init` unions them per folder. */
	animations: string[];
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
	 * sprinting sprinter's legs keep up with it. `speed` is the pace the frames were drawn for.
	 */
	run: GaitConfig;
	/**
	 * The `content/data/loot-tables/` table a kill rolls (`resolveLoot`): its `dropChance`, then the
	 * weighted picks, then each `entries` row on its own. Null drops nothing. Zombies are for XP, not
	 * loot — the containers are the supply line — so an ordinary type's table drops a few percent.
	 */
	lootTableId: string | null;
	/**
	 * Chance (0..1) that one of this type's **melee** strikes opens a bleeding wound on the player —
	 * `DebuffType.BLEED`, rolled per landed hit in `EnemySystem.executeAbility`.
	 *
	 * **Absent means never**, which keeps the whole feature off the update path of any type that
	 * doesn't want it (no boss declares one: a boss's damage comes from its abilities, and a
	 * 200-damage bleed on top of a ground smash is not a fight). Melee only, by construction: the
	 * roll lives in the `MELEE` case, so a throw can't cause bleeding no matter what this says.
	 */
	biteCausesBleed?: number;
	/**
	 * Stacks this type spawns carrying and can consume on itself — see `EnemyInventoryEntry`.
	 * Absent for the great majority of types, which carry nothing and never reach the item-use path.
	 */
	inventory?: EnemyInventoryEntry[];
	/**
	 * The strikes this type can perform once it has closed on the player, with per-ability
	 * range, cooldown, and windup. See EnemyAbilities.ts.
	 *
	 * Absent, the type gets a single melee ability synthesized from `stats.attack`,
	 * `stats.attackRadius`, and `stats.attackCooldown`. "Stops at throwing range instead of walking
	 * into melee" is not a type flag either — it is `holdAtRange` on the ability that reaches, so the
	 * stand-off distance can never disagree with the attack it exists to serve.
	 */
	abilities?: EnemyAbility[];
	/** Makes this a stationary popup enemy that lurks under liquid. See SubmergedConfig. */
	submerged?: SubmergedConfig;
	/**
	 * The death throes this type plays as it despawns — see DeathAnimation.ts. Every YAML type names
	 * one; absent (a test fixture) falls back to `PLACEHOLDER_DEATH_ANIMATIONS` in the `Enemy`
	 * constructor.
	 */
	deathAnimations?: DeathAnimationSet;
	/**
	 * Present only on boss types. Carries the persisted-health, auto-heal, music and
	 * activation-gate behaviour; see BossDef. Absent on every ordinary enemy, and its absence
	 * is what keeps all of that off their update path.
	 */
	boss?: BossDef;
	/**
	 * A conversation this type can trigger the first time a boss of it notices the player — see
	 * StoryScenes.ts. Played at most once ever (the scene's `StorySceneId` is recorded in
	 * `gameStore.completedScenes` on completion).
	 */
	dialogScene?: DialogSceneDef;
	/**
	 * Exertion pool for this type, or absent for an enemy that never runs out of breath — which is
	 * every type that declares neither `sprint` below nor a `staminaCost` on any ability. See Stamina.ts.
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
	 */
	sprint?: SprintConfig;
	/**
	 * Fauna rather than a zombie: it neither counts against the wave caps nor holds a cleared room
	 * open, and may always drop.
	 */
	wildlife?: boolean;
	/**
	 * Never attacks: charges toward the player, stops `stopDistance` tiles short, pauses
	 * `pauseDuration` seconds, then flees. Absent fights.
	 */
	passive?: { stopDistance: number; pauseDuration: number };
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
