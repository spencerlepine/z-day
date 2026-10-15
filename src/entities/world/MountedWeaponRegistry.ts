/**
 * MountedWeaponRegistry — the heavy guns fixed in the world that the player mounts, aims with a
 * cursor and fires (see `MountedWeaponSystem`).
 *
 * **A new mounted gun is one YAML entry under `content/data/mounted-weapons/` plus its sprite sheet
 * and a `MountedWeaponId` — no other code.** Everything that differs between guns (art, anchor,
 * ballistics, how fast it overheats, how far its cursor reaches) is a field on the def; this file
 * keeps only the ids, the def's type and the aim-cone maths. Mounted guns have infinite ammo; `heat`
 * is what limits them.
 *
 * Each gun has two sheets in its `sprite` folder, built by `.claude/tools/art/characters/mounted-weapons` at the
 * player's scale (see `models/mounted-50cal.model`): `idle.json` (`idle_<row>_0`, the gun at rest)
 * and `fire.json` (`fire_<row>_<n>`, the same gun with its muzzle flash). Rows are the gun's own
 * `facings`, not the player's eight: a gun can turn in finer steps than the gunner. The gun and
 * the player are separate sprites: the live player sprite is drawn standing on the gun's axis.
 * A gun with a `floor` also has `floor.png`, the deck the gunner stands on, drawn on the ground under
 * them (see `.claude/tools/art/characters/mounted-weapons/scripts/mounted-weapons/`). A gun with a `hull` (the
 * tank) is a turret on a still sprite of its own, which is what collides.
 */
import { angleFromDirection, Direction } from '../Direction';
import { MOUNTED_WEAPONS } from '../../content/mountedWeapons';
import type { ItemId } from '../items/ItemId';
import { OverheatConfig } from '../traits/Overheat';

export enum MountedWeaponId {
	FIFTY_CAL = 'mounted_50cal',
	MINIGUN = 'mounted_minigun',
	MK19 = 'mounted_mk19',
	TWIN_AA = 'mounted_twin_aa',
	POTATO_CANNON = 'mounted_potato_cannon',
	SCRAP_BALLISTA = 'mounted_scrap_ballista',
	RECOILLESS = 'mounted_recoilless',
	CUPOLA = 'mounted_cupola',
	ROCKET_PODS = 'mounted_rocket_pods',
	SONIC_DISH = 'mounted_sonic_dish',
	SENTRY_M1919 = 'sentry_m1919',
	MORTAR = 'sentry_mortar',
	TANK_OLIVE_HORIZONTAL = 'mounted_tank_olive_horizontal',
	TANK_OLIVE_VERTICAL = 'mounted_tank_olive_vertical',
	TANK_TAN_HORIZONTAL = 'mounted_tank_tan_horizontal',
	TANK_TAN_VERTICAL = 'mounted_tank_tan_vertical',
	HUMVEE_OLIVE_HORIZONTAL = 'mounted_humvee_olive_horizontal',
	HUMVEE_OLIVE_VERTICAL = 'mounted_humvee_olive_vertical',
	HUMVEE_TAN_HORIZONTAL = 'mounted_humvee_tan_horizontal',
	HUMVEE_TAN_VERTICAL = 'mounted_humvee_tan_vertical',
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
	 * The gun is a turret on a hull — the tank's, which never drives. `sprite` is one frame anchored
	 * like the sheets, drawn y-sorted at the bottom of `box` with the turret just over it. `box` (px,
	 * from the axis) is the hull's solid footprint and replaces `baseBox`: it stays solid while manned
	 * (the gunner is shut inside), the mount range is measured from its edge, a dismount steps
	 * `dismountStepPx` clear of it, and rounds leave from past it.
	 */
	hull?: {
		sprite: string;
		box: { x: number; y: number; width: number; height: number };
	};
	/**
	 * The folder also holds `manned.json` (`manned_<row>_0`), shown in place of `idle` while someone
	 * is on the gun — the tank's hatch shut over the hidden gunner, open while it stands empty.
	 */
	mannedSheet?: boolean;
	/**
	 * For a gun the gunner stands inside, like the cupola's waist-high wall: while mounted, the
	 * gunner's bottom this many pixels — measured up from their feet, the axis — aren't drawn, so the
	 * wall reads as wrapping their legs whichever way the whole sprite sorts. Unset draws them whole.
	 */
	gunnerCropBottom?: number;
	/**
	 * For a hull gun the gunner stands up out of, like the humvee's roof hatch: pixels above the axis
	 * their feet are drawn, and while mounted they sort with the hull and turret (over the hull, and
	 * over or under the turret as on an unhulled gun) rather than at their own feet. Unset, a hull's
	 * gunner is shut inside it.
	 */
	gunnerLift?: number;
	/**
	 * For a hull gun whose gunner is shut inside (the tank): while mounted they're drawn as a flat
	 * grey, half-clear silhouette over the turret, so the player can still see where they are.
	 * Replaces `gunnerCropBottom`; unset, nothing marks the hidden gunner.
	 */
	gunnerSilhouette?: boolean;
	/**
	 * For a gun whose gunner stands off the axis, like a sentry's behind its tripod: pixels from the
	 * axis to where their feet stand, for the unmirrored rows (x flips with a mirrored placement). The
	 * gunner stays put while the gun swings, so the draw order follows the placed facing. Unset, the
	 * gunner stands on the axis.
	 */
	gunnerOffset?: { x: number; y: number };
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
	fireSound: string;
	/** Played once as the player takes the gun — the charging handle racked. */
	mountSound: string;
	/**
	 * Pixels from the axis, along the aim, where rounds and tracers start — at or past the drawn
	 * muzzle, so a shell never shows up beside the gunner. Measured on the ground plane, not up at the
	 * barrel: hits are tested against enemies' ground centres, so a raised ray would pass over
	 * anything level with the gun. A hull gun's round leaves from past the hull when that's further.
	 */
	_projectileSpacer: number;
	/**
	 * Pixels past the muzzle before the tracer is drawn (rounds still hit from the muzzle). The
	 * sprite turns in 30-degree steps while the ray follows the cursor exactly, so near the gun the
	 * two visibly disagree; starting the tracer further out hides that.
	 */
	tracerSkipPx: number;
	/**
	 * An item atlas frame (pointing right) flown along the ray at native size in place of the orange
	 * line tracer — the ballista's bolt, the dish's wave. Unset, the M4's line.
	 */
	tracerSprite?: string;
	/**
	 * Fires a real round instead of a hitscan ray: the `ammo` item's own `ThrowType` flight, sprite,
	 * trail and explosion (the player's grenade, potato, rocket), aimed at the cursor. The def keeps
	 * the numbers — `damage` is the round's hit, `impactRadiusTiles` its blast (or impact) radius and
	 * `maxRangeTiles` its reach; `throwSpeed` is tiles/s and `fuseSeconds` overrides a grenade's fuse.
	 * `count` rounds (default 1) leave side by side per shot, `spacingPx` apart across the aim, each
	 * dealing the full `damage`.
	 */
	round?: {
		ammo: ItemId;
		throwSpeed: number;
		fuseSeconds?: number;
		count?: number;
		spacingPx?: number;
	};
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
	/**
	 * The one way the gun points as placed (UP = north, up the screen); a placement's `facing`
	 * overrides it. For guns that don't turntable — a sentry on a tripod, the gunner standing in one
	 * spot — paired with `_coneDegreeSize`. Unset, the gun rests facing down.
	 */
	_directionFacing?:
		Direction.UP | Direction.DOWN | Direction.LEFT | Direction.RIGHT;
	/**
	 * Total width, in screen degrees, of the arc the gun may traverse, centred on its facing (60 is
	 * 30 either side). The cursor, the shots, the gun's row and the gunner all stay inside it. Unset,
	 * the gun turns the full 360.
	 */
	_coneDegreeSize?: number;
	/**
	 * Shakes the screen on every shot, at this fraction (0-1) of the standard shake intensity — for
	 * guns with a kick, like the tank's cannon. Unset, firing doesn't shake.
	 */
	_shakeExplosion?: number;
	/**
	 * Its mount prompt stays up during combat, when proximity prompts are otherwise hidden — a gun is
	 * most wanted mid-fight. Unset, the prompt hides in combat like any other.
	 */
	_alwaysOverrideTooltip?: boolean;
}

/** The arc a coned gun may turn within: screen radians (y-down) about `centre`, `halfWidth` either side. */
export interface AimCone {
	centre: number;
	halfWidth: number;
}

/** A def's cone about `facing` (a placement's, else `_directionFacing`), or null for a full-turn gun. */
export function aimCone(
	def: MountedWeaponDef,
	facing?: Direction,
): AimCone | null {
	if (def._coneDegreeSize === undefined) return null;
	return {
		centre: angleFromDirection(
			facing ?? def._directionFacing ?? Direction.DOWN,
		),
		halfWidth: (def._coneDegreeSize * Math.PI) / 360,
	};
}

/** `angle` (screen radians) pulled to the nearer edge of `cone` when outside it; unchanged when no cone. */
export function clampToCone(angle: number, cone: AimCone | null): number {
	if (!cone) return angle;
	const off = Math.atan2(
		Math.sin(angle - cone.centre),
		Math.cos(angle - cone.centre),
	);
	return cone.centre + Math.max(-cone.halfWidth, Math.min(cone.halfWidth, off));
}

/** Whether `angle` lies inside `cone`, with a hair of slack for rows exactly on its edge. */
export function isInCone(angle: number, cone: AimCone | null): boolean {
	if (!cone) return true;
	return (
		Math.abs(
			Math.atan2(Math.sin(angle - cone.centre), Math.cos(angle - cone.centre)),
		) <=
		cone.halfWidth + 1e-6
	);
}

/** Every gun's def, loaded from `content/data/mounted-weapons/` (documented in its `_common.yaml`). */
export const MOUNTED_WEAPON_DEFS = MOUNTED_WEAPONS as Readonly<
	Record<MountedWeaponId, MountedWeaponDef>
>;

/**
 * One placed gun on a map. Tile coordinates; the axis is the tile's centre. Authored per map like
 * `boss` — emitted by `.claude/tools/data/maps/generate-maps.mjs`, never typed into a map JSON.
 */
export interface MapMountedWeapon {
	id: string;
	/** A `MountedWeaponId`; typed loosely because the value comes from JSON. */
	type: string;
	x: number;
	y: number;
	/**
	 * Which way the gun points before anyone mounts it, and a coned gun's cone centre. Defaults to
	 * the def's `_directionFacing`, else down.
	 */
	facing?: Direction;
}
