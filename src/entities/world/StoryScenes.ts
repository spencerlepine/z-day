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
  /** The Brute's pre-fight taunt. Lives on its `EnemyTypeDef.dialogScene`. */
  BRUTE_TAUNT = 'bruteTaunt',

  // --- Collectible unlocks. One per progression item, named on its `_cutscene`. ---
  // The scene is the reward ceremony for finding a collectible, and it plays exactly once
  // because `completedScenes` is keyed by these ids. A collectible added later brings its own
  // member and entry here — that pair *is* the feature, with no branching anywhere.
  FOUND_JOURNAL = 'foundJournal',
  FOUND_COMPASS = 'foundCompass',
  FOUND_RADAR = 'foundRadar',
  FOUND_DOOR_KEY = 'foundDoorKey',
  FOUND_VAULT_DOOR_KEY = 'foundVaultDoorKey',
  FOUND_WAREHOUSE_DOOR_KEY = 'foundWarehouseDoorKey',
  FOUND_LAB_DOOR_KEY = 'foundLabDoorKey',
}

/**
 * Who is speaking a dialog line. A line names a character rather than an image path so the
 * portrait *and* the side it slides in from are decided in one table below — a scene author
 * writes `CharacterId.BRUTE`, never a `.png`.
 */
export enum CharacterId {
  PLAYER = 'player',
  BRUTE = 'brute',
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
 * The cast. `PLAYER.portrait` is null because the player's portrait depends on equipped
 * armor — `DialogOverlay` fills it from `portraitForArmor`, the same table the inventory and the
 * stat card read, so a dialog shows the suit you are actually wearing.
 */
export const CHARACTERS: Record<CharacterId, CharacterDef> = {
  [CharacterId.PLAYER]: { name: 'You', portrait: null, side: PortraitSide.LEFT },
  [CharacterId.BRUTE]: {
    name: 'The Brute',
    portrait: '/sprites/characters/enemy/brute/brute-dialog-portrait.png',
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
  text: string;
}

export interface CutsceneDef {
  id: StorySceneId;
  slides: CutsceneSlide[];
}

/**
 * TODO-HUMAN-ADD-ART: the plate every collectible scene opens on. One shared placeholder
 * rather than seven, because the art is the part that doesn't exist yet — a real plate per
 * collectible is a one-field edit at that entry below.
 */
const COLLECTIBLE_PLATE = '/sprites/cutscene/intro-1-bg.jpeg';

/**
 * The find-a-collectible scenes, built from a table so the seven of them can't drift apart.
 *
 * Each is deliberately a **single slide captioned with the item's name** — the placeholder
 * shape of a reward beat, not the finished one. The caption is spelled out rather than read
 * from `ITEM_REGISTRY`: this module is a leaf that imports nothing, which is exactly what lets
 * `ItemRegistry` name a `StorySceneId` without closing a cycle. So the two names are duplicated
 * on purpose, and the copy here is the one the player reads in the cutscene.
 */
const COLLECTIBLE_CUTSCENES: Partial<Record<StorySceneId, CutsceneDef>> = Object.fromEntries(
  (
    [
      [StorySceneId.FOUND_JOURNAL, 'Journal'],
      [StorySceneId.FOUND_COMPASS, 'Compass'],
      [StorySceneId.FOUND_RADAR, 'Radar'],
      [StorySceneId.FOUND_DOOR_KEY, 'Door Key'],
      [StorySceneId.FOUND_VAULT_DOOR_KEY, 'Vault Door Key'],
      [StorySceneId.FOUND_WAREHOUSE_DOOR_KEY, 'Warehouse Door Key'],
      [StorySceneId.FOUND_LAB_DOOR_KEY, 'Lab Door Key'],
    ] as const
  ).map(([id, name]) => [id, { id, slides: [{ bgImage: COLLECTIBLE_PLATE, text: name }] }]),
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
      { bgImage: '/sprites/cutscene/intro-1-bg.jpeg', text: 'Once upon a time..' },
      {
        bgImage: '/sprites/cutscene/intro-1-bg.jpeg',
        fgImage: '/sprites/cutscene/intro-3-fg.png',
        text: 'It was a sunny day',
      },
      { bgImage: '/sprites/cutscene/intro-2-bg.jpeg', text: 'Render image 2' },
      { bgImage: '/sprites/cutscene/intro-4-bg.jpeg', text: 'Then we rendered image 3!' },
    ],
  },
  ...COLLECTIBLE_CUTSCENES,
};
