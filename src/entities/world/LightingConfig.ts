/**
 * Every tuning number for the day/night lighting and weather pass. Data only — no PixiJS.
 *
 * The pass is four blended quads (see `systems/render/LightingSystem.ts`): a per-tile ambient
 * map and an additive interior glow in world space, and a whole-screen tint and vignette in
 * screen space, plus an optional rain layer. The per-tile maps are derived once per map load
 * (`LightMap.ts`); everything here that varies with the hour is a per-frame tint or alpha, so
 * nothing is rebuilt as time passes.
 *
 * Cosmetic apart from the clock's night window (`isSleepTime`), which sleep and the enemy spawn caps read.
 */

/** What a tile is, for the ambient map. Interior is decided by the flood fill, not by this. */
export enum TileClass {
  FIELD = 'field',
  PATH = 'path',
  WATER = 'water',
}

/** An RGB multiplier, each channel 0..1. */
export type Rgb = readonly [number, number, number];

/**
 * Relative ambient brightness and hue per kind of tile, multiplied over the world.
 *
 * Static per map: water is always cooler than the field around it and a path always slightly
 * lifted, at every hour, so this belongs in the map texture rather than the clock.
 */
export const AMBIENT_RGB: Record<TileClass, Rgb> = {
  [TileClass.FIELD]: [0.88, 0.91, 0.90],
  [TileClass.PATH]: [0.97, 0.96, 0.93],
  [TileClass.WATER]: [0.80, 0.87, 0.96],
};

/** Ambient for a building interior — warm and lifted relative to the field. */
export const INTERIOR_AMBIENT_RGB: Rgb = [1.00, 0.97, 0.94];

/**
 * An enclosed pocket smaller than this many tiles is treated as outdoors. The flood fill
 * treats the `objects` layer as solid, so a dense tree cluster could otherwise seal off a
 * couple of grass cells and light them up like a room.
 */
export const MIN_INTERIOR_TILES = 6;

/** 3×3 box-blur passes over both maps, so a lit room bleeds through its doorway. */
export const LIGHT_MAP_BLUR_PASSES = 2;

/** Real seconds in one in-game day. The one knob for how fast the cycle runs. */
export const DAY_LENGTH_SECONDS = 1440;

/**
 * The persisted clock is written when it crosses one of this many equal slices of a day — about
 * every 30 s of real time at the default day length, so ≤ 2 IndexedDB writes a minute.
 */
export const TIME_PERSIST_BUCKETS = 48;

/** One point on the day curve. Colours are sRGB hex; the system interpolates them in linear RGB. */
export interface LightingKeyframe {
  /** Fraction of a day, 0..1. */
  t: number;
  /** Whole-screen multiply tint, outdoors. */
  screenTint: number;
  /**
   * Whole-screen multiply tint on an `indoor` map, in place of `screenTint`. A room is
   * interior on every tile, so it takes the lamp-lit colour directly rather than the night's
   * blue with a glow added back on top — which lifts the blacks and still reads cold.
   */
  indoorTint: number;
  /**
   * Additive tint of the interior glow, for enclosed interiors on an outdoor map. Hidden on an
   * indoor map, where `indoorTint` already does the job.
   */
  interiorTint: number;
  /** Alpha of the interior glow. 0 = invisible. */
  interiorAlpha: number;
  /** How much the vignette darkens the screen's corners, 0..1. */
  vignette: number;
}

/**
 * The day curve, sorted by `t`, linearly interpolated and wrapping from the last keyframe back
 * to the first across midnight.
 */
export const LIGHTING_CYCLE: readonly LightingKeyframe[] = [
  { t: 0.00, screenTint: 0x5a6ba0, indoorTint: 0xffd79a, interiorTint: 0xffd79a, interiorAlpha: 0.45, vignette: 0.46 }, // midnight
  { t: 0.22, screenTint: 0xb08a86, indoorTint: 0xffdcae, interiorTint: 0xffc98a, interiorAlpha: 0.28, vignette: 0.40 }, // dawn
  { t: 0.32, screenTint: 0xf2ead8, indoorTint: 0xfff4e4, interiorTint: 0xfff2d8, interiorAlpha: 0.06, vignette: 0.30 }, // morning
  { t: 0.50, screenTint: 0xffffff, indoorTint: 0xffffff, interiorTint: 0xffffff, interiorAlpha: 0.00, vignette: 0.26 }, // noon
  { t: 0.70, screenTint: 0xd79a62, indoorTint: 0xffcf98, interiorTint: 0xffc07a, interiorAlpha: 0.30, vignette: 0.42 }, // dusk
  { t: 0.82, screenTint: 0x6274a8, indoorTint: 0xffd79a, interiorTint: 0xffd79a, interiorAlpha: 0.44, vignette: 0.46 }, // night
];

/** Side of the generated vignette mask, in texels. Stretched to the screen. */
export const VIGNETTE_TEXTURE_SIZE = 256;
/** Fraction of the mask's radius that stays fully clear before the falloff starts. */
export const VIGNETTE_INNER_RADIUS = 0.3;

/** When it rains: at most one shower a day, placed on the day/night clock. Fractions of a day. */
export const RAIN_SCHEDULE = {
  /** Chance a given day has a shower at all. */
  chancePerDay: 0.4,
  /** Shower length range. */
  minDuration: 0.05,
  maxDuration: 0.15,
  /** A shower never starts before this, nor ends after the day's last `1 - maxEnd`. */
  minStart: 0.03,
  maxEnd: 0.97,
} as const;

/** Rain tuning. Screen-space, in CSS pixels at the canvas's own resolution. */
export const RAIN = {
  /** Pooled streak sprites, allocated once and recycled at the bottom edge. */
  dropCount: 260,
  /** Desaturating cool multiply applied over the screen tint while it rains. */
  tint: 0xc3cbd6,
  /** Seconds to fade the rain (streaks and tint) fully in or out. */
  fadeSeconds: 2,
  /** Fall speed range, px/s. */
  minSpeed: 760,
  maxSpeed: 1280,
  /** Horizontal drift as a fraction of fall speed; also the streaks' lean. */
  slant: 0.22,
  /** Per-drop alpha range before the fade. */
  minAlpha: 0.18,
  maxAlpha: 0.48,
  /** Streak scale ranges over the 2×12 base texture. */
  minScaleX: 1,
  maxScaleX: 1.6,
  minScaleY: 2.2,
  maxScaleY: 4.6,
  /** Spawn band beyond each side edge, so slanted drops enter from off-screen. */
  edgeMargin: 100,
} as const;

/**
 * The pitch dark of a `_void` map (`systems/render/VoidDarkness.ts`), always on there. Unlike the grade
 * above it is not cosmetic and ignores the hour: stepped rings out from the player, then solid black,
 * drawn in hard-edged art pixels. Radii in tiles, from the player's centre. Worn `_lightRadius` gear clears
 * a circle of its own first and pushes the same rings, at the same widths, out past its edge.
 */
export const VOID_DARKNESS = {
  /** Fully clear around the player; 0 starts straight on the first ring. */
  clearRadius: 0,
  /** Each ring runs from the previous radius out to its own, innermost first. */
  rings: [
    { radius: 0.75, alpha: 0.55 },
    { radius: 1.5, alpha: 0.8 },
    { radius: 2.25, alpha: 0.95 },
  ],
  /** Everything past the last ring. */
  outerAlpha: 1,
  /** World px per art pixel of the rings' stepped edge. */
  pixelSize: 2,
} as const;

/**
 * A worn light's `_shadeColor` in a `_void` map: the world's brightness re-drawn in that colour (one
 * colour-matrix filter), mixed with the world's own colours by the item's `_shadeStrength`.
 */
export const VOID_SHADE = {
  /** Brightness gain on the tinted part — night vision amplifies, so the scene reads lit, not dimmed. */
  gain: 1.35,
  /** Lift added to every channel of the tinted part, so blacks glow faintly instead of staying flat. */
  lift: 0.04,
} as const;
