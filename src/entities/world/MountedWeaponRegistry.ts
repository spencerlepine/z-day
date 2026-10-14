/**
 * MountedWeaponRegistry — the heavy guns fixed in the world that the player mounts, aims with a
 * cursor and fires (see `MountedWeaponSystem`).
 *
 * **A new mounted gun is one entry here plus its sprite sheet — no code.** Everything that differs
 * between guns (art, anchor, ballistics, how fast it overheats, how far its cursor reaches) is a
 * field on the def. Mounted guns have infinite ammo; `heat` is what limits them.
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
import { ItemId } from '../items/ItemId';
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
	 * Pixels from the axis, along the aim, where the muzzle flash VFX appears (about the drawn muzzle; a
	 * hull gun's, past the hull when that's further). Where rounds and tracers start is `_projectileSpacer`.
	 */
	muzzleLength: number;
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

/**
 * A sentry's rows, placed facing right: the gun swung -75 to +75 degrees on its tripod in 15-degree
 * steps, at the screen angles the 35-degree camera foreshortens them to (see
 * scripts/sentry-weapons/make-sheets.py). Only right-hand rows, so a 120-degree cone never mirrors.
 */
const SENTRY_RIGHT_FACINGS: MountedWeaponDef['facings'] = [
	{ row: 'cone_0', screenAngle: 65.0 },
	{ row: 'cone_1', screenAngle: 44.8 },
	{ row: 'cone_2', screenAngle: 29.8 },
	{ row: 'cone_3', screenAngle: 18.3 },
	{ row: 'cone_4', screenAngle: 8.7 },
	{ row: 'cone_5', screenAngle: 0 },
	{ row: 'cone_6', screenAngle: -8.7 },
	{ row: 'cone_7', screenAngle: -18.3 },
	{ row: 'cone_8', screenAngle: -29.8 },
	{ row: 'cone_9', screenAngle: -44.8 },
	{ row: 'cone_10', screenAngle: -65.0 },
];

/** The mortar's 90-degree cone: seven rows at 15-degree traverse steps. */
const MORTAR_RIGHT_FACINGS: MountedWeaponDef['facings'] = [
	{ row: 'cone_0', screenAngle: 29.8 },
	{ row: 'cone_1', screenAngle: 18.3 },
	{ row: 'cone_2', screenAngle: 8.7 },
	{ row: 'cone_3', screenAngle: 0 },
	{ row: 'cone_4', screenAngle: -8.7 },
	{ row: 'cone_5', screenAngle: -18.3 },
	{ row: 'cone_6', screenAngle: -29.8 },
];

/** What the generator-built guns share with the 50cal: frame, footprint, mounting, cursor feel. */
const GENERATED_GUN = {
	_alwaysOverrideTooltip: true,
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
const COOLING = {
	max: 100,
	coolPerSecond: 35,
	coolJitter: 0.7,
	coolDelay: 0.4,
	overheatDuration: 2.5,
	rearmFraction: 0.4,
};

/**
 * A broken-down battle tank's turret (`models/mounted-tank-turret.model`) on its hull: one per colour
 * and hull orientation, each colour's folder holding the turret sheets and both hull stills. The
 * hull boxes are the hulls' ground footprints (`tank-hull.model`, 58x20 / 35x33).
 */
const TANK = {
	name: 'Battle Tank',
	_alwaysOverrideTooltip: true,
	floor: false,
	mannedSheet: true,
	frameAnchor: { x: 64, y: 58.5 },
	facings: TWELVE_FACINGS,
	// The gunner is inside, with the hatch shut: only a grey silhouette marks where they are.
	gunnerSilhouette: true,
	flashFrameDuration: 1 / 20,
	damage: 260,
	fireInterval: 2.2,
	maxRangeTiles: 16,
	impactRadiusTiles: 1.75,
	spreadRadians: 0.01,
	fireSound: '/sfx/firearms/tank-cannon.ogg',
	_shakeExplosion: 0.6,
	mountSound: '/sfx/firearms/tank-hatch.ogg',
	// Short of the drawn muzzle in the side views; the shell itself starts further out (`_projectileSpacer`).
	muzzleLength: 30,
	_projectileSpacer: 70,
	tracerSkipPx: 0,
	round: { ammo: ItemId.AMMO_TANK_SHELL, throwSpeed: 40 },
	mountRangeTiles: 1,
	dismountStepPx: 3,
	// Unused: the hull is what collides.
	baseBox: { width: 0, height: 0, bottom: 0 },
	// Past the shell's own blast, so a shot at the cursor's nearest never catches the tank.
	cursor: { speed: 60, minRangeTiles: 5, maxRangeTiles: 14 },
	// Three shells from cold, then a long lockout.
	heat: { ...COOLING, heatPerShot: 34, overheatDuration: 4 },
};
const TANK_HULL_HORIZONTAL = { x: -23, y: -10, width: 58, height: 20 };
const TANK_HULL_VERTICAL = { x: -17, y: -13, width: 35, height: 33 };

/**
 * A broken-down humvee's roof M2 (`models/mounted-humvee-turret.model`) on its hull, laid out like
 * the tank's; the gunner stands in the hatch with head and shoulders out. The hull boxes are the
 * hulls' ground footprints (`humvee-hull.model`).
 */
const HUMVEE = {
	name: 'Humvee M2',
	_alwaysOverrideTooltip: true,
	floor: false,
	frameAnchor: { x: 48, y: 48.5 },
	facings: TWELVE_FACINGS,
	// On the roof, legs hidden in the hatch (make-tank.py's `gunner`: lift 10, crop 6).
	gunnerLift: 10,
	gunnerCropBottom: 6,
	flashFrameDuration: 1 / 24,
	damage: 45,
	fireInterval: 0.09,
	maxRangeTiles: Infinity,
	impactRadiusTiles: 0.3,
	spreadRadians: 0.05,
	fireSound: '/sfx/firearms/heavy-mg.ogg',
	mountSound: '/sfx/firearms/mount.ogg',
	muzzleLength: 20,
	_projectileSpacer: 40,
	tracerSkipPx: 18,
	mountRangeTiles: 1,
	dismountStepPx: 3,
	// Unused: the hull is what collides.
	baseBox: { width: 0, height: 0, bottom: 0 },
	cursor: { speed: 110, minRangeTiles: 1.5, maxRangeTiles: 9 },
	heat: { ...COOLING, heatPerShot: 4 },
};
const HUMVEE_HULL_HORIZONTAL = { x: -23, y: -8, width: 49, height: 14 };
const HUMVEE_HULL_VERTICAL = { x: -12, y: -13, width: 25, height: 24 };

export const MOUNTED_WEAPON_DEFS: Record<MountedWeaponId, MountedWeaponDef> = {
	[MountedWeaponId.FIFTY_CAL]: {
		id: MountedWeaponId.FIFTY_CAL,
		name: 'M2 .50 Cal',
		_alwaysOverrideTooltip: true,
		sprite: '/art/world/shared/mounted-weapons/mounted-50cal/',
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
		fireSound: '/sfx/firearms/heavy-mg.ogg',
		mountSound: '/sfx/firearms/mount.ogg',
		muzzleLength: 16,
		_projectileSpacer: 16,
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
	[MountedWeaponId.MINIGUN]: {
		...GENERATED_GUN,
		id: MountedWeaponId.MINIGUN,
		name: 'M134 Minigun',
		sprite: '/art/world/shared/mounted-weapons/mounted-minigun/',
		flashFrameDuration: 0.042,
		damage: 20,
		fireInterval: 0.035,
		maxRangeTiles: Infinity,
		impactRadiusTiles: 0.3,
		spreadRadians: 0.09,
		fireSound: '/sfx/firearms/heavy-mg.ogg',
		muzzleLength: 17,
		_projectileSpacer: 17,
		tracerSkipPx: 16,
		cursor: { speed: 160, minRangeTiles: 1.5, maxRangeTiles: 9 },
		// ~45 rounds is only ~1.6 s of fire, then a long lockout.
		heat: {
			...COOLING,
			heatPerShot: 2.2,
			coolPerSecond: 30,
			overheatDuration: 3,
		},
	},
	[MountedWeaponId.MK19]: {
		...GENERATED_GUN,
		id: MountedWeaponId.MK19,
		name: 'Mk19 Grenade Launcher',
		sprite: '/art/world/shared/mounted-weapons/mounted-mk19/',
		flashFrameDuration: 0.083,
		damage: 90,
		fireInterval: 0.3,
		maxRangeTiles: 12,
		impactRadiusTiles: 1.5,
		spreadRadians: 0.04,
		fireSound: '/sfx/firearms/launcher.ogg',
		muzzleLength: 14,
		_projectileSpacer: 14,
		tracerSkipPx: 12,
		// 40 mm goes off on landing, not after a hand grenade's fuse.
		round: { ammo: ItemId.GRENADE, throwSpeed: 30, fuseSeconds: 0.1 },
		cursor: { speed: 150, minRangeTiles: 2, maxRangeTiles: 10 },
		heat: { ...COOLING, heatPerShot: 12 },
	},
	[MountedWeaponId.TWIN_AA]: {
		...GENERATED_GUN,
		id: MountedWeaponId.TWIN_AA,
		name: 'Twin AA Gun',
		sprite: '/art/world/shared/mounted-weapons/mounted-twin-aa/',
		flashFrameDuration: 0.0625,
		damage: 40,
		fireInterval: 0.06,
		maxRangeTiles: Infinity,
		impactRadiusTiles: 0.35,
		spreadRadians: 0.07,
		fireSound: '/sfx/firearms/heavy-mg.ogg',
		muzzleLength: 20,
		_projectileSpacer: 20,
		tracerSkipPx: 18,
		tracerSprite: 'twin-tracer',
		cursor: { speed: 150, minRangeTiles: 1.5, maxRangeTiles: 11 },
		heat: { ...COOLING, heatPerShot: 3.5 },
	},
	[MountedWeaponId.POTATO_CANNON]: {
		...GENERATED_GUN,
		id: MountedWeaponId.POTATO_CANNON,
		name: 'Spud Cannon',
		sprite: '/art/world/shared/mounted-weapons/mounted-potato-cannon/',
		flashFrameDuration: 0.1,
		damage: 60,
		fireInterval: 0.7,
		maxRangeTiles: 10,
		impactRadiusTiles: 1.0,
		spreadRadians: 0.05,
		fireSound: '/sfx/firearms/spud-gun.ogg',
		muzzleLength: 20,
		_projectileSpacer: 20,
		tracerSkipPx: 18,
		round: { ammo: ItemId.POTATO, throwSpeed: 25 },
		cursor: { speed: 160, minRangeTiles: 1.5, maxRangeTiles: 9 },
		// Five spuds, then the chamber needs airing out.
		heat: { ...COOLING, heatPerShot: 20 },
	},
	[MountedWeaponId.SCRAP_BALLISTA]: {
		...GENERATED_GUN,
		id: MountedWeaponId.SCRAP_BALLISTA,
		name: 'Scrap Ballista',
		sprite: '/art/world/shared/mounted-weapons/mounted-scrap-ballista/',
		flashFrameDuration: 0.1,
		damage: 120,
		fireInterval: 1.0,
		maxRangeTiles: Infinity,
		impactRadiusTiles: 0.3,
		spreadRadians: 0.01,
		fireSound: '/sfx/melee/throw.ogg',
		muzzleLength: 19,
		_projectileSpacer: 19,
		tracerSkipPx: 16,
		tracerSprite: 'ballista-bolt',
		cursor: { speed: 150, minRangeTiles: 1.5, maxRangeTiles: 10 },
		heat: { ...COOLING, heatPerShot: 25 },
	},
	[MountedWeaponId.RECOILLESS]: {
		...GENERATED_GUN,
		id: MountedWeaponId.RECOILLESS,
		name: 'M40 Recoilless Rifle',
		sprite: '/art/world/shared/mounted-weapons/mounted-recoilless/',
		flashFrameDuration: 0.067,
		damage: 300,
		fireInterval: 2.0,
		maxRangeTiles: 14,
		impactRadiusTiles: 2.5,
		spreadRadians: 0,
		fireSound: '/sfx/firearms/launcher.ogg',
		muzzleLength: 18,
		_projectileSpacer: 26,
		tracerSkipPx: 16,
		round: { ammo: ItemId.AMMO_ROCKET, throwSpeed: 22 },
		cursor: { speed: 140, minRangeTiles: 2, maxRangeTiles: 12 },
		// Two shots, then a long cool-down: the boss gun.
		heat: { ...COOLING, heatPerShot: 50, overheatDuration: 4 },
	},
	[MountedWeaponId.CUPOLA]: {
		...GENERATED_GUN,
		id: MountedWeaponId.CUPOLA,
		name: 'APC Cupola',
		sprite: '/art/world/shared/mounted-weapons/mounted-cupola/',
		// Its fire animation is 24 fps (models/mounted-cupola.model), not the 50cal's 30.
		flashFrameDuration: 1 / 24,
		// Legs only: head and torso stay drawn (the chibi gunner is ~16 px tall; 9 left just the head).
		gunnerCropBottom: 4,
		damage: 30,
		fireInterval: 0.08,
		maxRangeTiles: Infinity,
		impactRadiusTiles: 0.3,
		spreadRadians: 0.06,
		fireSound: '/sfx/firearms/rifle.ogg',
		muzzleLength: 17,
		_projectileSpacer: 17,
		tracerSkipPx: 16,
		cursor: { speed: 170, minRangeTiles: 1.5, maxRangeTiles: 9 },
		heat: { ...COOLING, heatPerShot: 3 },
	},
	[MountedWeaponId.ROCKET_PODS]: {
		...GENERATED_GUN,
		id: MountedWeaponId.ROCKET_PODS,
		name: 'Hydra Rocket Pods',
		sprite: '/art/world/shared/mounted-weapons/mounted-rocket-pods/',
		flashFrameDuration: 0.07,
		damage: 150,
		fireInterval: 0.6,
		maxRangeTiles: 12,
		impactRadiusTiles: 1.5,
		spreadRadians: 0.08,
		fireSound: '/sfx/firearms/launcher.ogg',
		muzzleLength: 15,
		_projectileSpacer: 21,
		tracerSkipPx: 14,
		// One rocket from each pod (+-0.6 m off the axis in the model).
		round: {
			ammo: ItemId.AMMO_ROCKET,
			throwSpeed: 18,
			count: 2,
			spacingPx: 16,
		},
		_shakeExplosion: 0.3,
		cursor: { speed: 140, minRangeTiles: 2, maxRangeTiles: 11 },
		// Fourteen tubes: about one ripple of both pods from cold, then a reload-length lockout.
		heat: { ...COOLING, heatPerShot: 7.5, overheatDuration: 4 },
	},
	[MountedWeaponId.SONIC_DISH]: {
		...GENERATED_GUN,
		id: MountedWeaponId.SONIC_DISH,
		name: 'Sonic Dish',
		sprite: '/art/world/shared/mounted-weapons/mounted-sonic-dish/',
		flashFrameDuration: 0.083,
		// Crowd control rather than a killer: a short, wide, weak pulse that goes through cover.
		damage: 25,
		fireInterval: 0.8,
		maxRangeTiles: 6,
		impactRadiusTiles: 1.2,
		spreadRadians: 0,
		fireSound: '/sfx/melee/ground-slam.ogg',
		muzzleLength: 12,
		_projectileSpacer: 12,
		tracerSkipPx: 14,
		tracerSprite: 'sonic-wave',
		cursor: { speed: 150, minRangeTiles: 1.5, maxRangeTiles: 6 },
		heat: { ...COOLING, heatPerShot: 15 },
	},
	[MountedWeaponId.SENTRY_M1919]: {
		...GENERATED_GUN,
		id: MountedWeaponId.SENTRY_M1919,
		name: 'M1919 .30 Cal Sentry',
		sprite: '/art/world/shared/mounted-weapons/sentry-m1919/',
		floor: false,
		// The tripod's pivot; the gunner stands behind it (`gunner.json`'s right offset, [6, 10]).
		frameAnchor: { x: 28, y: 36.5 },
		gunnerOffset: { x: -6, y: 0 },
		facings: SENTRY_RIGHT_FACINGS,
		_directionFacing: Direction.RIGHT,
		_coneDegreeSize: 120,
		flashFrameDuration: 1 / 24,
		damage: 32,
		fireInterval: 0.1,
		maxRangeTiles: Infinity,
		impactRadiusTiles: 0.3,
		spreadRadians: 0.05,
		fireSound: '/sfx/firearms/rifle.ogg',
		muzzleLength: 11,
		_projectileSpacer: 11,
		tracerSkipPx: 12,
		cursor: { speed: 160, minRangeTiles: 1.5, maxRangeTiles: 10 },
		heat: { ...COOLING, heatPerShot: 3 },
	},
	[MountedWeaponId.MORTAR]: {
		...GENERATED_GUN,
		id: MountedWeaponId.MORTAR,
		name: 'Mortar',
		sprite: '/art/world/shared/mounted-weapons/sentry-mortar/',
		floor: false,
		frameAnchor: { x: 28, y: 36.5 },
		facings: MORTAR_RIGHT_FACINGS,
		_directionFacing: Direction.RIGHT,
		_coneDegreeSize: 90,
		flashFrameDuration: 1 / 18,
		damage: 180,
		fireInterval: 1.8,
		maxRangeTiles: 12,
		impactRadiusTiles: 2.25,
		spreadRadians: 0,
		fireSound: '/sfx/firearms/mortar-fire.ogg',
		muzzleLength: 9,
		_projectileSpacer: 12,
		tracerSkipPx: 0,
		round: {
			ammo: ItemId.AMMO_MORTAR_SHELL,
			throwSpeed: 24,
			fuseSeconds: 0.1,
		},
		cursor: { speed: 135, minRangeTiles: 3, maxRangeTiles: 12 },
		heat: { ...COOLING, heatPerShot: 20, overheatDuration: 3.5 },
	},
	[MountedWeaponId.TANK_OLIVE_HORIZONTAL]: {
		...TANK,
		id: MountedWeaponId.TANK_OLIVE_HORIZONTAL,
		sprite: '/art/world/shared/mounted-weapons/mounted-tank-olive/',
		hull: {
			sprite:
				'/art/world/shared/mounted-weapons/mounted-tank-olive/hull-horizontal.png',
			box: TANK_HULL_HORIZONTAL,
		},
	},
	[MountedWeaponId.TANK_OLIVE_VERTICAL]: {
		...TANK,
		id: MountedWeaponId.TANK_OLIVE_VERTICAL,
		sprite: '/art/world/shared/mounted-weapons/mounted-tank-olive/',
		hull: {
			sprite:
				'/art/world/shared/mounted-weapons/mounted-tank-olive/hull-vertical.png',
			box: TANK_HULL_VERTICAL,
		},
	},
	[MountedWeaponId.TANK_TAN_HORIZONTAL]: {
		...TANK,
		id: MountedWeaponId.TANK_TAN_HORIZONTAL,
		sprite: '/art/world/shared/mounted-weapons/mounted-tank-tan/',
		hull: {
			sprite:
				'/art/world/shared/mounted-weapons/mounted-tank-tan/hull-horizontal.png',
			box: TANK_HULL_HORIZONTAL,
		},
	},
	[MountedWeaponId.TANK_TAN_VERTICAL]: {
		...TANK,
		id: MountedWeaponId.TANK_TAN_VERTICAL,
		sprite: '/art/world/shared/mounted-weapons/mounted-tank-tan/',
		hull: {
			sprite:
				'/art/world/shared/mounted-weapons/mounted-tank-tan/hull-vertical.png',
			box: TANK_HULL_VERTICAL,
		},
	},
	[MountedWeaponId.HUMVEE_OLIVE_HORIZONTAL]: {
		...HUMVEE,
		id: MountedWeaponId.HUMVEE_OLIVE_HORIZONTAL,
		sprite: '/art/world/shared/mounted-weapons/mounted-humvee-olive/',
		hull: {
			sprite:
				'/art/world/shared/mounted-weapons/mounted-humvee-olive/hull-horizontal.png',
			box: HUMVEE_HULL_HORIZONTAL,
		},
	},
	[MountedWeaponId.HUMVEE_OLIVE_VERTICAL]: {
		...HUMVEE,
		id: MountedWeaponId.HUMVEE_OLIVE_VERTICAL,
		sprite: '/art/world/shared/mounted-weapons/mounted-humvee-olive/',
		hull: {
			sprite:
				'/art/world/shared/mounted-weapons/mounted-humvee-olive/hull-vertical.png',
			box: HUMVEE_HULL_VERTICAL,
		},
	},
	[MountedWeaponId.HUMVEE_TAN_HORIZONTAL]: {
		...HUMVEE,
		id: MountedWeaponId.HUMVEE_TAN_HORIZONTAL,
		sprite: '/art/world/shared/mounted-weapons/mounted-humvee-tan/',
		hull: {
			sprite:
				'/art/world/shared/mounted-weapons/mounted-humvee-tan/hull-horizontal.png',
			box: HUMVEE_HULL_HORIZONTAL,
		},
	},
	[MountedWeaponId.HUMVEE_TAN_VERTICAL]: {
		...HUMVEE,
		id: MountedWeaponId.HUMVEE_TAN_VERTICAL,
		sprite: '/art/world/shared/mounted-weapons/mounted-humvee-tan/',
		hull: {
			sprite:
				'/art/world/shared/mounted-weapons/mounted-humvee-tan/hull-vertical.png',
			box: HUMVEE_HULL_VERTICAL,
		},
	},
};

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
