/**
 * MountedWeaponRegistry — the heavy guns fixed in the world that the player mounts, aims with a
 * cursor and fires (see `MountedWeaponSystem`).
 *
 * **A new mounted gun is one entry here plus its sprite sheet — no code.** Everything that differs
 * between guns (art, anchor, ballistics, how fast it overheats, how far its cursor reaches) is a
 * field on the def. Mounted guns have infinite ammo; `heat` is what limits them.
 *
 * Each gun has two sheets in its `sprite` folder, built by `tools/character-sprite-generator` at the
 * player's scale (see `models/mounted-50cal.model`): `idle.json` (`idle_<row>_0`, the gun at rest)
 * and `fire.json` (`fire_<row>_<n>`, the same gun with its muzzle flash). Rows are the gun's own
 * `facings`, not the player's eight: a gun can turn in finer steps than the gunner. The gun and
 * the player are separate sprites: the live player sprite is drawn standing on the gun's axis.
 * A gun with a `floor` also has `floor.png`, the deck the gunner stands on, drawn on the ground under
 * them (see `tools/character-sprite-generator/scripts/mounted-weapons/`).
 */
import { Direction } from '../Direction';
import { OverheatConfig } from '../traits/Overheat';

export enum MountedWeaponId {
  FIFTY_CAL = 'mounted_50cal',
  M60_NEST = 'mounted_m60_nest',
  MINIGUN = 'mounted_minigun',
  MK19 = 'mounted_mk19',
  TWIN_AA = 'mounted_twin_aa',
  POTATO_CANNON = 'mounted_potato_cannon',
  SCRAP_BALLISTA = 'mounted_scrap_ballista',
  RECOILLESS = 'mounted_recoilless',
}

export interface MountedWeaponDef {
  id: MountedWeaponId;
  name: string;
  /** Folder holding the gun's `idle.json` atlas. */
  sprite: string;
  /**
   * The folder also holds `floor.png`: one frame, anchored like the sheets, of the deck plate the
   * gunner stands on. It is drawn on the ground layer, under the gunner, so it never covers their
   * boots the way it would as part of the gun sprite (drawn over the gunner when facing down).
   */
  floor?: boolean;
  /**
   * The turret axis, in pixels within one frame — the point the gun turns around and the player's
   * feet stand on. The character-sprite-generator's `camera.anchor`.
   */
  frameAnchor: { x: number; y: number };
  /**
   * The sheet rows and where each points **on screen** (degrees, 0 = right, +90 = down, y-down).
   * Only the right-hand half is drawn; every row that isn't straight up or down is also shown
   * mirrored for its left-hand twin. The gun shows whichever is nearest the cursor's angle.
   */
  facings: Array<{ row: string; screenAngle: number }>;
  /** Seconds per frame of the `fire` (muzzle flash) animation. */
  flashFrameDuration: number;
  /** Damage per round, through `EnemySystem.damageEnemy`. */
  damage: number;
  /** Seconds between rounds while the trigger is held. */
  fireInterval: number;
  /** Tiles a round travels; Infinity runs to the edge of the hitscan budget, like the M4. */
  maxRangeTiles: number;
  /** Tiles either side of the ray that a round hits within. */
  impactRadiusTiles: number;
  /** Radians a round is randomly deflected within, around the line to the cursor. */
  spreadRadians: number;
  /** Rounds pass through trees and fences (`strongBulletCanPenetrate`), like rifle ammo. */
  strongBullet: boolean;
  fireSound: string;
  /** Played once as the player takes the gun — the charging handle racked. */
  mountSound: string;
  /**
   * Pixels from the axis, along the aim, where rounds and tracers start (about the drawn muzzle).
   * Measured on the ground plane, not up at the barrel: hits are tested against enemies' ground
   * centres, so a raised ray would pass over anything level with the gun.
   */
  muzzleLength: number;
  /**
   * Pixels past the muzzle before the tracer is drawn (rounds still hit from the muzzle). The
   * sprite turns in 30-degree steps while the ray follows the cursor exactly, so near the gun the
   * two visibly disagree; starting the tracer further out hides that.
   */
  tracerSkipPx: number;
  /** Tiles from the axis within which the player can mount. */
  mountRangeTiles: number;
  /**
   * Pixels the player steps off the axis on dismounting — back behind the gun (away from where it
   * points) when that spot is clear — so getting off reads as moving, not as the gun vanishing.
   */
  dismountStepPx: number;
  /**
   * The solid footprint at the gun's base, in pixels — like a stump's, small, centred on the axis
   * with its bottom edge `bottom` px below it. Blocks enemies and bullets; a mounted player stands
   * in it (anchored players skip collision).
   */
  baseBox: { width: number; height: number; bottom: number };
  /** The aiming cursor: arrow-key speed (px/s) and the ring it is kept within (tiles from the axis). */
  cursor: { speed: number; minRangeTiles: number; maxRangeTiles: number };
  heat: OverheatConfig;
}

/** The 50cal's twelve facings: every gun built by `scripts/mounted-weapons/make-sheets.py` has them. */
const TWELVE_FACINGS: MountedWeaponDef['facings'] = [
  { row: 'right', screenAngle: 0 },
  { row: 'down_right', screenAngle: 30 },
  { row: 'down_down_right', screenAngle: 60 },
  { row: 'down', screenAngle: 90 },
  { row: 'up_right', screenAngle: -30 },
  { row: 'up_up_right', screenAngle: -60 },
  { row: 'up', screenAngle: -90 },
];

/** What the generator-built guns share with the 50cal: frame, footprint, mounting, cursor feel. */
const GENERATED_GUN = {
  floor: true,
  frameAnchor: { x: 28, y: 38.5 },
  facings: TWELVE_FACINGS,
  flashFrameDuration: 1 / 30,
  mountSound: '/sfx/firearms/mount.ogg',
  mountRangeTiles: 1.5,
  dismountStepPx: 14,
  baseBox: { width: 8, height: 5, bottom: 2 },
};

/** The 50cal's cooling, which most guns keep; each overrides how fast it heats. */
const COOLING = { max: 100, coolPerSecond: 35, coolJitter: 0.7, coolDelay: 0.4, overheatDuration: 2.5, rearmFraction: 0.4 };

export const MOUNTED_WEAPON_DEFS: Record<MountedWeaponId, MountedWeaponDef> = {
  [MountedWeaponId.FIFTY_CAL]: {
    id: MountedWeaponId.FIFTY_CAL,
    name: 'M2 .50 Cal',
    sprite: '/sprites/mounted-weapons/mounted-50cal/',
    frameAnchor: { x: 28, y: 38.5 },
    // Twelve facings 30 degrees apart on screen. The 35-degree camera foreshortens north-south, so
    // the 45-degree-yaw diagonals land at ~30 on screen and the steep rows were rendered at ~71.7
    // to land at 60 (see output/mounted-50cal/oneoff/make-12dir-sheets.py).
    facings: [
      { row: 'right', screenAngle: 0 },
      { row: 'down_right', screenAngle: 30 },
      { row: 'down_down_right', screenAngle: 60 },
      { row: 'down', screenAngle: 90 },
      { row: 'up_right', screenAngle: -30 },
      { row: 'up_up_right', screenAngle: -60 },
      { row: 'up', screenAngle: -90 },
    ],
    flashFrameDuration: 1 / 30,
    damage: 45,
    fireInterval: 0.09,
    maxRangeTiles: Infinity,
    impactRadiusTiles: 0.3,
    spreadRadians: 0.05,
    strongBullet: true,
    fireSound: '/sfx/firearms/heavy-mg.ogg',
    mountSound: '/sfx/firearms/mount.ogg',
    muzzleLength: 16,
    tracerSkipPx: 16,
    mountRangeTiles: 1.5,
    dismountStepPx: 14,
    baseBox: { width: 8, height: 5, bottom: 2 },
    cursor: { speed: 160, minRangeTiles: 1.5, maxRangeTiles: 9 },
    // ~25 rounds (2.25 s of held fire) from cold to overheated, then at least 2.5 s locked out.
    heat: {
      max: 100,
      heatPerShot: 4,
      coolPerSecond: 35,
      coolJitter: 0.7,
      coolDelay: 0.4,
      overheatDuration: 2.5,
      rearmFraction: 0.4,
    },
  },
  [MountedWeaponId.M60_NEST]: {
    ...GENERATED_GUN,
    id: MountedWeaponId.M60_NEST,
    name: 'M60 Nest',
    sprite: '/sprites/mounted-weapons/mounted-m60-nest/',
    damage: 30,
    fireInterval: 0.08,
    maxRangeTiles: Infinity,
    impactRadiusTiles: 0.3,
    spreadRadians: 0.06,
    strongBullet: true,
    fireSound: '/sfx/firearms/rifle.ogg',
    muzzleLength: 18,
    tracerSkipPx: 16,
    cursor: { speed: 170, minRangeTiles: 1.5, maxRangeTiles: 9 },
    // ~33 rounds from cold: lighter rounds, a longer burst than the .50.
    heat: { ...COOLING, heatPerShot: 3 },
  },
  [MountedWeaponId.MINIGUN]: {
    ...GENERATED_GUN,
    id: MountedWeaponId.MINIGUN,
    name: 'M134 Minigun',
    sprite: '/sprites/mounted-weapons/mounted-minigun/',
    damage: 20,
    fireInterval: 0.035,
    maxRangeTiles: Infinity,
    impactRadiusTiles: 0.3,
    spreadRadians: 0.09,
    strongBullet: true,
    fireSound: '/sfx/firearms/heavy-mg.ogg',
    muzzleLength: 17,
    tracerSkipPx: 16,
    cursor: { speed: 160, minRangeTiles: 1.5, maxRangeTiles: 9 },
    // ~45 rounds is only ~1.6 s of fire, then a long lockout.
    heat: { ...COOLING, heatPerShot: 2.2, coolPerSecond: 30, overheatDuration: 3 },
  },
  [MountedWeaponId.MK19]: {
    ...GENERATED_GUN,
    id: MountedWeaponId.MK19,
    name: 'Mk19 Grenade Launcher',
    sprite: '/sprites/mounted-weapons/mounted-mk19/',
    damage: 90,
    fireInterval: 0.3,
    maxRangeTiles: 12,
    impactRadiusTiles: 0.9,
    spreadRadians: 0.04,
    strongBullet: false,
    fireSound: '/sfx/firearms/launcher.ogg',
    muzzleLength: 14,
    tracerSkipPx: 12,
    cursor: { speed: 150, minRangeTiles: 2, maxRangeTiles: 10 },
    heat: { ...COOLING, heatPerShot: 12 },
  },
  [MountedWeaponId.TWIN_AA]: {
    ...GENERATED_GUN,
    id: MountedWeaponId.TWIN_AA,
    name: 'Twin AA Gun',
    sprite: '/sprites/mounted-weapons/mounted-twin-aa/',
    damage: 40,
    fireInterval: 0.06,
    maxRangeTiles: Infinity,
    impactRadiusTiles: 0.35,
    spreadRadians: 0.07,
    strongBullet: true,
    fireSound: '/sfx/firearms/heavy-mg.ogg',
    muzzleLength: 20,
    tracerSkipPx: 18,
    cursor: { speed: 150, minRangeTiles: 1.5, maxRangeTiles: 11 },
    heat: { ...COOLING, heatPerShot: 3.5 },
  },
  [MountedWeaponId.POTATO_CANNON]: {
    ...GENERATED_GUN,
    id: MountedWeaponId.POTATO_CANNON,
    name: 'Spud Cannon',
    sprite: '/sprites/mounted-weapons/mounted-potato-cannon/',
    damage: 60,
    fireInterval: 0.7,
    maxRangeTiles: 10,
    impactRadiusTiles: 0.6,
    spreadRadians: 0.05,
    strongBullet: false,
    fireSound: '/sfx/firearms/spud-gun.ogg',
    muzzleLength: 20,
    tracerSkipPx: 18,
    cursor: { speed: 160, minRangeTiles: 1.5, maxRangeTiles: 9 },
    // Five spuds, then the chamber needs airing out.
    heat: { ...COOLING, heatPerShot: 20 },
  },
  [MountedWeaponId.SCRAP_BALLISTA]: {
    ...GENERATED_GUN,
    id: MountedWeaponId.SCRAP_BALLISTA,
    name: 'Scrap Ballista',
    sprite: '/sprites/mounted-weapons/mounted-scrap-ballista/',
    damage: 120,
    fireInterval: 1.0,
    maxRangeTiles: Infinity,
    impactRadiusTiles: 0.3,
    spreadRadians: 0.01,
    strongBullet: true,
    fireSound: '/sfx/melee/throw.ogg',
    muzzleLength: 19,
    tracerSkipPx: 16,
    cursor: { speed: 150, minRangeTiles: 1.5, maxRangeTiles: 10 },
    heat: { ...COOLING, heatPerShot: 25 },
  },
  [MountedWeaponId.RECOILLESS]: {
    ...GENERATED_GUN,
    id: MountedWeaponId.RECOILLESS,
    name: 'M40 Recoilless Rifle',
    sprite: '/sprites/mounted-weapons/mounted-recoilless/',
    damage: 300,
    fireInterval: 2.0,
    maxRangeTiles: Infinity,
    impactRadiusTiles: 1.2,
    spreadRadians: 0,
    strongBullet: true,
    fireSound: '/sfx/firearms/launcher.ogg',
    muzzleLength: 18,
    tracerSkipPx: 16,
    cursor: { speed: 140, minRangeTiles: 2, maxRangeTiles: 12 },
    // Two shots, then a long cool-down: the boss gun.
    heat: { ...COOLING, heatPerShot: 50, overheatDuration: 4 },
  },
};

/**
 * One placed gun on a map. Tile coordinates; the axis is the tile's centre. Authored per map like
 * `boss` — emitted by `tools/seed-map-generator/generate-maps.mjs`, never typed into a map JSON.
 */
export interface MapMountedWeapon {
  id: string;
  /** A `MountedWeaponId`; typed loosely because the value comes from JSON. */
  type: string;
  x: number;
  y: number;
  /** Which way the gun points before anyone mounts it. Defaults to down. */
  facing?: Direction;
}
