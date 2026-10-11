/**
 * StoryScenes — the data layer behind every full-screen story pause.
 *
 * Three surfaces share it, and the split between them is what each one *shows*, not how it
 * is driven:
 *
 * | Kind | Shows | Persisted | Renderer |
 * |---|---|---|---|
 * | Sign | one page of text in the dialog box | no — a sign is re-readable | `DialogOverlay` |
 * | Dialog scene | a portrait beside the dialog box, one speaker per frame | yes, on completion | `DialogOverlay` |
 * | Cutscene | full-screen background/foreground art with captions | yes, on completion | `CutsceneOverlay` |
 *
 * A sign carries no `StorySceneId` at all — that absence is what makes it repeatable, rather
 * than a flag somewhere saying so. Everything else names one, and the id is the key
 * `gameStore.completedScenes` is written under, so **an id is a permanent contract**: rename
 * one and every existing save forgets that scene was played.
 *
 * Nothing here reaches for PixiJS, the store, or the DOM. It is stat-block data in the sense
 * `entities/` means it — a developer authoring a conversation edits this file (or, for a
 * boss's pre-fight taunt, that boss's `dialogScene` in `EnemyTypes.ts`) and nothing else.
 */

/**
 * Every scene that can be marked complete, keyed by a stable string.
 *
 * **Never renamed once shipped** — see the file docblock. Add a member per authored scene;
 * a sign deliberately has none.
 */
export enum StorySceneId {
	/** The opening cutscene, played once on a fresh save. */
	INTRO = 'intro',
	/** The Sand Golem's pre-fight taunt. Lives on its `EnemyTypeDef.dialogScene`. */
	SAND_GOLEM_BOSS_TAUNT = 'sandGolemBossTaunt',

	// --- Progression item unlocks. One per progression item, named on its `_cutscene`. ---
	// The scene is the reward ceremony for finding a progression item, and it plays exactly once
	// because `completedScenes` is keyed by these ids. A progression item added later brings its own
	// member and entry here — that pair *is* the feature, with no branching anywhere.
	FOUND_JOURNAL = 'foundJournal',
	FOUND_COMPASS = 'foundCompass',
	FOUND_RADAR = 'foundRadar',
	FOUND_DOOR_KEY = 'foundDoorKey',
	FOUND_VAULT_KEY_CARD = 'foundVaultKeyCard',
	FOUND_WAREHOUSE_KEY_CARD = 'foundWarehouseKeyCard',
	FOUND_LAB_KEY_CARD = 'foundLabKeyCard',
	FOUND_HOSPITAL_KEY_CARD = 'foundHospitalKeyCard',
	FOUND_POWER_PLANT_KEY_CARD = 'foundPowerPlantKeyCard',
	FOUND_BIOLAB_KEY_CARD = 'foundBiolabKeyCard',

	// --- Legendary finds. One per Legendary-tier weapon, named on its `_cutscene`. ---
	// The same reward ceremony as a progression item's, on the legendary plate. What makes this play once
	// is `completedScenes`, checked by `StoryDirector.playCutscene`.
	FOUND_DEAGLE = 'foundDeagle',
}

/**
 * Who is speaking a dialog line. A line names a character rather than an image path so the
 * portrait *and* the side it slides in from are decided in one table below — a scene author
 * writes `CharacterId.SAND_GOLEM_BOSS`, never a `.png`.
 */
export enum CharacterId {
	PLAYER = 'player',
	SAND_GOLEM_BOSS = 'sand-golem-boss',
}

/** Which edge a portrait is anchored to, and therefore which way it slides in. */
export enum PortraitSide {
	LEFT = 'left',
	RIGHT = 'right',
}

export interface CharacterDef {
	/** Display name shown above the dialog box. */
	name: string;
	/** Root-relative portrait path (`/sprites/...`), or null to resolve at runtime. */
	portrait: string | null;
	side: PortraitSide;
}

/**
 * The cast. `PLAYER.portrait` is null because the player's is not authored here —
 * `DialogOverlay` fills it from `PLAYER_PORTRAIT`, the same constant the inventory and the
 * stat card read.
 */
export const CHARACTERS: Record<CharacterId, CharacterDef> = {
	[CharacterId.PLAYER]: {
		name: 'You',
		portrait: null,
		side: PortraitSide.LEFT,
	},
	[CharacterId.SAND_GOLEM_BOSS]: {
		name: 'Sand Golem',
		portrait:
			'/sprites/characters/enemy/placeholder-boss/128x128-dialog-potrait.png',
		side: PortraitSide.RIGHT,
	},
};

/** One frame of a conversation: a speaker and everything they say in that beat. */
export interface DialogLine {
	speaker: CharacterId;
	text: string;
}

export interface DialogSceneDef {
	id: StorySceneId;
	lines: DialogLine[];
}

/**
 * One slide of a cutscene. `bgImage` is required and `fgImage` optional, which is what lets
 * consecutive slides reuse a background and differ only by a foreground element or a caption
 * — the text and the art are deliberately not one-to-one.
 */
export interface CutsceneSlide {
	bgImage: string;
	fgImage?: string;
	/**
	 * Draws `fgImage` as a small nearest-neighbour plate in the middle of the frame rather than
	 * full-bleed. Set it for a 16×16 item sprite — a story plate is a photograph and wants
	 * smoothing and the whole screen; an item sprite wants neither.
	 */
	fgIsItemSprite?: boolean;
	text: string;
}

export interface CutsceneDef {
	id: StorySceneId;
	slides: CutsceneSlide[];
}

/**
 * The two plates a found-item scene opens on — a radiating sunburst, so the reward beat reads as
 * a fanfare rather than as a location. The legendary variant is the same burst in the legendary
 * tier colour, and which one an item gets is the `legendary` column of the table below (kept in
 * step with that item's `_rarity` by hand, for the same imports-nothing reason the names are).
 */
const COLLECTIBLE_PLATE =
	'/sprites/cutscene/cutscene-sunburst-fullscreen-collectible.png';
const COLLECTIBLE_PLATE_LEGENDARY =
	'/sprites/cutscene/cutscene-sunburst-fullscreen-legendary.png';

/**
 * The find-an-item scenes, built from a table so they can't drift apart. Two kinds share it,
 * because the ceremony is identical and only the trigger differs: every **progression item**, and
 * every **Legendary-tier weapon**.
 *
 * Each is a **single slide: the sunburst plate, the item's own sprite held up in the middle of
 * it, and `Obtained: <name>`.** Both the name and the sprite path are spelled out rather than
 * read from `ITEM_REGISTRY`: this module is a leaf that imports nothing, which is exactly what
 * lets `ItemRegistry` name a `StorySceneId` without closing a cycle. So they are duplicated on
 * purpose, and the copy here is what the player reads in the cutscene.
 *
 * The sprite is the item PNG itself, not an atlas frame name — a cutscene is DOM, so it needs a
 * path `<img>` can take. Every item sheet listed is a single-frame file, which is what makes that
 * safe; a multi-frame sheet would need a real atlas lookup.
 */
const FOUND_ITEM_CUTSCENES: Partial<Record<StorySceneId, CutsceneDef>> =
	Object.fromEntries(
		(
			[
				[
					StorySceneId.FOUND_JOURNAL,
					'Journal',
					'/sprites/items/16x16-placeholder-image-sprite.png',
					false,
				],
				[
					StorySceneId.FOUND_COMPASS,
					'Compass',
					'/sprites/items/16x16-placeholder-image-sprite.png',
					false,
				],
				[
					StorySceneId.FOUND_RADAR,
					'Radar',
					'/sprites/items/16x16-placeholder-image-sprite.png',
					true,
				],
				[
					StorySceneId.FOUND_DOOR_KEY,
					'Door Key',
					'/sprites/items/misc/door-key.png',
					false,
				],
				[
					StorySceneId.FOUND_VAULT_KEY_CARD,
					'Vault Key Card',
					'/sprites/items/misc/vault-key-card.png',
					false,
				],
				[
					StorySceneId.FOUND_WAREHOUSE_KEY_CARD,
					'Warehouse Key Card',
					'/sprites/items/misc/warehouse-key-card.png',
					false,
				],
				[
					StorySceneId.FOUND_LAB_KEY_CARD,
					'Lab Key Card',
					'/sprites/items/misc/lab-key-card.png',
					true,
				],
				[
					StorySceneId.FOUND_HOSPITAL_KEY_CARD,
					'Hospital Key Card',
					'/sprites/items/misc/hospital-key-card.png',
					false,
				],
				[
					StorySceneId.FOUND_POWER_PLANT_KEY_CARD,
					'Power Plant Key Card',
					'/sprites/items/misc/power-plant-key-card.png',
					false,
				],
				[
					StorySceneId.FOUND_BIOLAB_KEY_CARD,
					'Biolab Key Card',
					'/sprites/items/misc/biolab-key-card.png',
					true,
				],
				[
					StorySceneId.FOUND_DEAGLE,
					'Desert Eagle',
					'/sprites/items/projectile-weapons/deagle.png',
					true,
				],
			] as const
		).map(([id, name, fgImage, legendary]) => [
			id,
			{
				id,
				slides: [
					{
						bgImage: legendary
							? COLLECTIBLE_PLATE_LEGENDARY
							: COLLECTIBLE_PLATE,
						fgImage,
						fgIsItemSprite: true,
						text: `Obtained: ${name}`,
					},
				],
			},
		]),
	);

/**
 * Authored cutscenes. Dialog scenes are *not* registered here — they hang off whatever
 * triggers them (a boss's `EnemyTypeDef.dialogScene`), because a conversation belongs beside
 * the thing that starts it. A cutscene has no such owner, so this is its home.
 */
export const CUTSCENES: Partial<Record<StorySceneId, CutsceneDef>> = {
	[StorySceneId.INTRO]: {
		id: StorySceneId.INTRO,
		slides: [
			{
				bgImage: '/sprites/cutscene/intro-1-bg.jpeg',
				text: 'Once upon a time..',
			},
			{
				bgImage: '/sprites/cutscene/intro-1-bg.jpeg',
				fgImage: '/sprites/cutscene/intro-3-fg.png',
				text: 'It was a sunny day',
			},
			{ bgImage: '/sprites/cutscene/intro-2-bg.jpeg', text: 'Render image 2' },
			{
				bgImage: '/sprites/cutscene/intro-4-bg.jpeg',
				text: 'Then we rendered image 3!',
			},
		],
	},
	...FOUND_ITEM_CUTSCENES,
};
