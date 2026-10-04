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
 */
import { Direction } from '../Direction';
import { OverheatConfig } from '../traits/Overheat';

export enum MountedWeaponId {
  FIFTY_CAL = 'mounted_50cal',
}

export interface MountedWeaponDef {
  id: MountedWeaponId;
  name: string;
  /** Folder holding the gun's `idle.json` atlas. */
  sprite: string;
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
