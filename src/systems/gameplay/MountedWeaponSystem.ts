/**
 * MountedWeaponSystem — heavy guns fixed in the world: the player walks up, mounts one with the
 * use key, stands on its axis and turns on the spot firing at a cursor; the use key again
 * dismounts. Every gun is data (`MountedWeaponRegistry`); this system has no per-gun code.
 *
 * **Mounting is an input mode, not a flag.** It switches `Input`'s gameplay mode to MOUNTED, whose
 * key map turns the arrows into aim keys. So `getMovementVector` reads zero and the player can't
 * walk with no movement code knowing guns exist, the held item can't fire (CombatSystem skips its
 * attack in MOUNTED), and every menu that closes "back to gameplay" lands back on the gun.
 *
 * **The gun and the player are separate sprites.** The gun's sheet frames are anchored on the
 * turret axis (`frameAnchor`), the player's on their feet (`PLAYER_FRAME_ANCHOR`), so standing the
 * player's feet on the axis lines the two up in every direction with no offsets. The gun turns in
 * its own steps (its def's `facings` — twelve for the .50 cal) to whichever is nearest the cursor's
 * screen angle; the gunner, whose art is eight-way, faces the nearest of their eight. The gun draws
 * over the player except when it points away from the camera (the gunner's back is then nearest).
 *
 * **A gun with a `_coneDegreeSize` only traverses that arc** about its `_directionFacing` (a tripod
 * sentry, say): `clampCursor` keeps the cursor inside it, and the facing, the gunner and the shots
 * all follow the clamped angle. Left, it goes back to its placed facing.
 *
 * **The muzzle flash plays one at a time.** A round fired while a flash is still running doesn't
 * restart it; the next flash starts on the first round after it ends — so a held trigger reads as
 * a flicker, not a strobe of frame 0.
 *
 * **Firing is the M4's** (`CombatSystem.fireMountedShot`: hitscan, tracer, `damageEnemy`), aimed
 * along the exact line to the cursor rather than through aim assist. Ammo is infinite; each gun's
 * `OverheatGauge` is what stops it — hold the trigger long enough and it locks out until it cools.
 * Heat keeps cooling on an unmanned gun. All of it is transient: nothing here is persisted, so a
 * reload starts dismounted with every gun cold.
 *
 * Guns are spawned from the chunk-load sites in `index.ts` via `spawnForChunk`, like every other
 * chunk population. Each has a small base collider (`baseBox`, registered once in `index.ts`), so
 * enemies path around it; the gunner stands inside it, which works because an anchored player
 * skips collision resolution (`PlayerSystem.setAnchored`). A manned gun's base drops out of the
 * colliders, so enemies reach and hit the gunner exactly as they would a player on foot.
 *
 * **A gun with a `hull` (the tank) is a turret on a still hull sprite.** The hull's box is its base,
 * and it stays solid while manned: the gunner is shut inside, out of reach. Everything that measured
 * from the axis — mount range, the dismount step, where rounds leave — measures from the hull's edge.
 * A hull with a `gunnerLift` (the humvee) shows the gunner up in its hatch, sorted between the hull
 * and the turret rather than at their feet, which are inside the hull.
 */
import { Assets, Container, Sprite, Texture } from 'pixi.js';
import { Camera } from '../../components/Camera';
import { CollisionWorld } from '../../components/CollisionWorld';
import { HitFlash, HitFlashColor } from '../../components/HitFlash';
import { Action, Input, InputMode } from '../../components/Input';
import { AABB } from '../../components/Physics';
import { CAMERA_SHAKE_INTENSITY, debugRuntime, TILE_SIZE } from '../../constants';
import { PLAYER_FRAME_ANCHOR, PLAYER_STATS } from '../../entities/actors/PlayerConfig';
import { player } from '../../entities/actors/Player';
import { angleFromDirection, Direction, facing8FromAngle } from '../../entities/Direction';
import { OverheatGauge } from '../../entities/traits/Overheat';
import {
  AimCone,
  aimCone,
  clampToCone,
  isInCone,
  MapMountedWeapon,
  MOUNTED_WEAPON_DEFS,
  MountedWeaponDef,
  MountedWeaponId,
} from '../../entities/world/MountedWeaponRegistry';
import { resolveAssetPath } from '../../utils/assetPath';
import type { PlayerSystem } from '../actors/PlayerSystem';
import { SoundSystem } from '../audio/SoundSystem';
import type { AnchorProvider } from '../feedback/WorldTooltipSystem';
import { HeatBar } from '../feedback/HeatBar';
import { AnimationSystem } from '../render/AnimationSystem';
import { createOutlineTexture, OUTLINE_COLOR_SECONDARY } from '../render/SpriteOutline';
import type { MapChunk } from '../world/MapSystem';
import type { CombatSystem } from './CombatSystem';
import { THROWABLE_HITBOX } from './ThrowableSystem';
import { simRandom } from '../../Rng';

const CURSOR_TEXTURE_URL = resolveAssetPath('/sprites/hud/15x11-crosshair.png');

/**
 * The cursor is never let nearer the screen edge than this fraction of the view, each side —
 * wider horizontally, where the HUD corners sit.
 */
const CURSOR_SCREEN_PAD_X = 0.15;
const CURSOR_SCREEN_PAD_Y = 0.1;

/**
 * While a gun is locked out it pulses orange (`HitFlash`), once per this many seconds — under the
 * three-flashes-a-second ceiling `HitFlash` itself keeps.
 */
const OVERHEAT_PULSE_PERIOD = 0.34;

/**
 * Mounted, the camera leans toward the cursor: it centres this fraction of the way from the gunner
 * to the cursor, but never more than `CAMERA_LEAD_MAX` of the view's size off the gunner on either
 * axis — which keeps the gunner inside the middle half of the screen.
 */
const CAMERA_LEAD_FRACTION = 0.35;
const CAMERA_LEAD_MAX = 0.25;

/**
 * The secondary grey rim around the gun a use press would mount — the chest highlight's, traced
 * from the gun's current frame at runtime (see SpriteOutline). One art pixel thick, just behind the gun.
 */
const MOUNT_OUTLINE_COLOR = OUTLINE_COLOR_SECONDARY;
const MOUNT_OUTLINE_DEPTH_BIAS = -0.25;

/**
 * Where the mount prompt's tail tip points: the middle of what's drawn. A hull gun's is its hull box's
 * centre raised by `PROMPT_LIFT_PX` (the box is a ground footprint, below the drawn middle). An
 * unhulled gun's is `UNHULLED_PROMPT_TIP_PX` above its axis — the middle of the visible art in every
 * one of those sheets (their frame anchors all sit 3-6 px below it).
 */
const PROMPT_LIFT_PX = 14;
const UNHULLED_PROMPT_TIP_PX = 6;

/** Played on a trigger press while overheated, and once when the gun locks out. */
const DRY_FIRE_SOUND = '/sfx/firearms/dry-fire.ogg';

/**
 * One way a gun can point: the sheet row it shows, whether that row is drawn mirrored (the left
 * half of the turn), and the screen angle it points along (radians, y-down).
 */
interface GunFacing {
  row: string;
  mirror: boolean;
  angle: number;
}

/** A def's full turn — its right-hand `facings` plus each one's mirrored left-hand twin. */
function expandFacings(def: MountedWeaponDef): GunFacing[] {
  const out: GunFacing[] = [];
  for (const { row, screenAngle } of def.facings) {
    const angle = (screenAngle * Math.PI) / 180;
    out.push({ row, mirror: false, angle });
    // Straight up or down is its own mirror image.
    if (Math.abs(Math.cos(angle)) > 1e-6) out.push({ row, mirror: true, angle: Math.PI - angle });
  }
  return out;
}

const FACINGS = new Map<MountedWeaponDef, GunFacing[]>(
  Object.values(MOUNTED_WEAPON_DEFS).map((def) => [def, expandFacings(def)]),
);

/** The facing of `def` nearest a screen angle — among those inside `cone`, when it has any. */
function nearestFacing(def: MountedWeaponDef, angle: number, cone: AimCone | null = null): GunFacing {
  const inCone = FACINGS.get(def)!.filter((facing) => isInCone(facing.angle, cone));
  const candidates = inCone.length > 0 ? inCone : FACINGS.get(def)!;
  let best = candidates[0];
  let bestDiff = Infinity;
  for (const facing of candidates) {
    const diff = Math.abs(Math.atan2(Math.sin(angle - facing.angle), Math.cos(angle - facing.angle)));
    if (diff < bestDiff) {
      best = facing;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Where the cursor appears on mount: within this many degrees either side of the way the player
 * was facing, at this fraction of the way from the cursor's min to its max range.
 */
const CURSOR_START_SPREAD_DEGREES = 30;
const CURSOR_START_DISTANCE: [number, number] = [0.25, 0.6];

// TODO-HUMAN: remove before release. One of every mountable weapon beside the first world's spawn
// (the eight tank/humvee variants, plus the rest), hard-coded for play-testing them, each on clear
// ground. Real placements come from the map generator (`mountedWeapons` on a map).
const DEV_TEST_PLACEMENTS: Record<string, MapMountedWeapon[]> = {
  // '001_overworld': [
  //   { id: 'dev_tank_olive_horizontal', type: MountedWeaponId.TANK_OLIVE_HORIZONTAL, x: 62, y: 47, facing: Direction.RIGHT },
  //   { id: 'dev_tank_tan_horizontal', type: MountedWeaponId.TANK_TAN_HORIZONTAL, x: 69, y: 47, facing: Direction.RIGHT },
  //   { id: 'dev_tank_tan_vertical', type: MountedWeaponId.TANK_TAN_VERTICAL, x: 78, y: 47, facing: Direction.DOWN },
  //   { id: 'dev_tank_olive_vertical', type: MountedWeaponId.TANK_OLIVE_VERTICAL, x: 54, y: 54, facing: Direction.DOWN },
  //   { id: 'dev_humvee_olive_horizontal', type: MountedWeaponId.HUMVEE_OLIVE_HORIZONTAL, x: 60, y: 52, facing: Direction.RIGHT },
  //   { id: 'dev_humvee_tan_horizontal', type: MountedWeaponId.HUMVEE_TAN_HORIZONTAL, x: 67, y: 52, facing: Direction.RIGHT },
  //   { id: 'dev_humvee_olive_vertical', type: MountedWeaponId.HUMVEE_OLIVE_VERTICAL, x: 61, y: 58, facing: Direction.DOWN },
  //   { id: 'dev_humvee_tan_vertical', type: MountedWeaponId.HUMVEE_TAN_VERTICAL, x: 66, y: 58, facing: Direction.DOWN },
  //   { id: 'dev_50cal', type: MountedWeaponId.FIFTY_CAL, x: 80, y: 52 },
  //   { id: 'dev_minigun', type: MountedWeaponId.MINIGUN, x: 75, y: 54 },
  //   { id: 'dev_mk19', type: MountedWeaponId.MK19, x: 72, y: 55 },
  //   { id: 'dev_twin_aa', type: MountedWeaponId.TWIN_AA, x: 78, y: 55 },
  //   { id: 'dev_potato_cannon', type: MountedWeaponId.POTATO_CANNON, x: 81, y: 55 },
  //   { id: 'dev_scrap_ballista', type: MountedWeaponId.SCRAP_BALLISTA, x: 70, y: 58 },
  //   { id: 'dev_recoilless', type: MountedWeaponId.RECOILLESS, x: 79, y: 58 },
  //   { id: 'dev_cupola', type: MountedWeaponId.CUPOLA, x: 50, y: 59 },
  //   { id: 'dev_rocket_pods', type: MountedWeaponId.ROCKET_PODS, x: 55, y: 60 },
  //   { id: 'dev_sonic_dish', type: MountedWeaponId.SONIC_DISH, x: 75, y: 60 },
  //   { id: 'dev_sentry_m1919', type: MountedWeaponId.SENTRY_M1919, x: 78, y: 61 },
  // ],
};

interface MountedGun {
  id: string;
  def: MountedWeaponDef;
  sprite: Sprite;
  /** The deck under the gunner (`def.floor`), on the ground layer — or null for a gun without one. */
  floor: Sprite | null;
  /** The hull the turret sits on (`def.hull`), y-sorted with entities — or null for a gun without one. */
  hull: Sprite | null;
  /** The turret axis in world pixels — where the gunner's feet stand. */
  axisX: number;
  axisY: number;
  facing: GunFacing;
  /** The arc it may turn within (`def._coneDegreeSize`), or null for a full turn. */
  cone: AimCone | null;
  /** The facing it is placed in, and a coned gun goes back to when left. */
  restFacing: GunFacing;
  heat: OverheatGauge;
  /** Its solid base box (`def.baseBox` placed on the axis, or `def.hull`'s box). */
  base: AABB;
  /** Seconds into the muzzle flash now playing, or null when none is. */
  flashTime: number | null;
  /** The orange overheat tint, and the countdown to its next pulse. */
  overheatFlash: HitFlash;
  overheatPulseTimer: number;
}

/** Sheet keys in AnimationSystem for a gun type: at rest, and firing (with the flash). */
const idleKey = (def: MountedWeaponDef) => `mounted:${def.id}:idle`;
const fireKey = (def: MountedWeaponDef) => `mounted:${def.id}:fire`;
const mannedKey = (def: MountedWeaponDef) => `mounted:${def.id}:manned`;

/** Pixels past a hull's edge that a round leaves from, so its own hull never stops it. */
const HULL_ROUND_CLEARANCE_PX = THROWABLE_HITBOX / 2 + 2;

/** How far a ray from (x, y), a point inside `box`, runs along unit (dx, dy) before leaving it. */
function exitDistance(box: AABB, x: number, y: number, dx: number, dy: number): number {
  const tx = dx > 1e-9 ? (box.x + box.width - x) / dx : dx < -1e-9 ? (box.x - x) / dx : Infinity;
  const ty = dy > 1e-9 ? (box.y + box.height - y) / dy : dy < -1e-9 ? (box.y - y) / dy : Infinity;
  return Math.max(0, Math.min(tx, ty));
}

export class MountedWeaponSystem {
  private entityLayer: Container;
  private groundLayer: Container;
  /** Each `def.floor` gun type's deck texture, and each `def.hull`'s, loaded in `init`. */
  private floorTextures = new Map<MountedWeaponId, Texture>();
  private hullTextures = new Map<MountedWeaponId, Texture>();
  private camera: Camera | null = null;
  private input: Input;
  private animationSystem: AnimationSystem;
  private soundSystem: SoundSystem;
  private collisionWorld: CollisionWorld;
  private combatSystem: CombatSystem | null = null;
  private playerSystem: PlayerSystem | null = null;
  private guns: MountedGun[] = [];
  /**
   * The base boxes of every gun but the manned one, rebuilt only when that changes
   * (`syncColliders`). A manned gun's base is left out because the gunner's body stands in for
   * it: the gunner overlaps the base, so with it solid an enemy parked against the base was
   * never close enough to touch them, and its reach line to their centre always crossed the box.
   */
  private colliders: AABB[] = [];
  private mounted: MountedGun | null = null;
  private cursor: Sprite;
  private cursorX = 0;
  private cursorY = 0;
  private fireTimer = 0;
  /** The heat bar over the gunner's head — the shared one, see HeatBar.ts. */
  private heatBar: HeatBar;
  /** The one outline sprite, behind whichever gun `findMountable` offers. */
  private mountOutline = new Sprite(Texture.EMPTY);
  /** Per gun frame, its traced outline — or null where the pixels couldn't be read. */
  private outlineCache = new WeakMap<Texture, Texture | null>();

  /**
   * `overlayLayer` is a world-space layer above everything else in the world, lighting included:
   * the aiming cursor and the heat bar are UI, and must never sit behind a wall or in the dark.
   * `groundLayer` is below every entity: the guns' decks go there, under the gunner's feet.
   */
  constructor(
    entityLayer: Container,
    groundLayer: Container,
    overlayLayer: Container,
    input: Input,
    animationSystem: AnimationSystem,
    soundSystem: SoundSystem,
    collisionWorld: CollisionWorld,
  ) {
    this.entityLayer = entityLayer;
    this.groundLayer = groundLayer;
    this.input = input;
    this.animationSystem = animationSystem;
    this.soundSystem = soundSystem;
    this.collisionWorld = collisionWorld;
    this.mountOutline.visible = false;
    entityLayer.addChild(this.mountOutline);
    this.cursor = new Sprite(Texture.EMPTY);
    this.cursor.anchor.set(0.5);
    this.cursor.visible = false;
    overlayLayer.addChild(this.cursor);
    this.heatBar = new HeatBar(overlayLayer, animationSystem);
  }

  /** Loads every gun type's sheet and the cursor art. Await before the first `spawnForChunk`. */
  async init() {
    const [cursorTexture] = await Promise.all([
      Assets.load<Texture>(CURSOR_TEXTURE_URL),
      ...Object.values(MOUNTED_WEAPON_DEFS).flatMap((def) => [
        this.animationSystem.load(idleKey(def), `${def.sprite}idle.json`),
        this.animationSystem.load(fireKey(def), `${def.sprite}fire.json`),
        ...(def.mannedSheet ? [this.animationSystem.load(mannedKey(def), `${def.sprite}manned.json`)] : []),
      ]),
      ...Object.values(MOUNTED_WEAPON_DEFS).filter((def) => def.floor).map(async (def) => {
        const texture = await Assets.load<Texture>(resolveAssetPath(`${def.sprite}floor.png`));
        texture.source.scaleMode = 'nearest';
        this.floorTextures.set(def.id, texture);
      }),
      ...Object.values(MOUNTED_WEAPON_DEFS).map(async (def) => {
        if (!def.hull) return;
        const texture = await Assets.load<Texture>(resolveAssetPath(def.hull.sprite));
        texture.source.scaleMode = 'nearest';
        this.hullTextures.set(def.id, texture);
      }),
    ]);
    cursorTexture.source.scaleMode = 'nearest';
    this.cursor.texture = cursorTexture;
  }

  setCombatSystem(system: CombatSystem) { this.combatSystem = system; }

  setPlayerSystem(system: PlayerSystem) { this.playerSystem = system; }

  /** The view the cursor is kept inside. */
  setCamera(camera: Camera) { this.camera = camera; }

  /** Solid base boxes, for `CollisionWorld.registerColliderProvider`. */
  getColliders(): AABB[] {
    return this.colliders;
  }

  private syncColliders() {
    this.colliders = this.guns.filter((g) => g.def.hull || g !== this.mounted).map((g) => g.base);
  }

  /** True while the player is on a gun. */
  isMounted(): boolean {
    return this.mounted !== null;
  }

  /** The manned gun's display name, or null when dismounted — for `MountedWeaponHUD`. */
  getMountedName(): string | null {
    return this.mounted?.def.name ?? null;
  }

  /** The manned gun's heat, 0..1, and whether it is locked out — for a heat bar or flash shader. */
  getMountedHeat(): { fraction: number; overheated: boolean } | null {
    if (!this.mounted) return null;
    return { fraction: this.mounted.heat.fraction, overheated: this.mounted.heat.isOverheated };
  }

  /** Replaces the guns with the chunk's. Called from the three chunk-load sites in `index.ts`. */
  spawnForChunk(chunk: MapChunk) {
    this.clearAll();
    for (const placement of [...(chunk.mountedWeapons ?? []), ...(DEV_TEST_PLACEMENTS[chunk.id] ?? [])]) {
      const def = MOUNTED_WEAPON_DEFS[placement.type as MountedWeaponId];
      if (!def) {
        console.warn(`[mounted] unknown mounted weapon type '${placement.type}' (${placement.id})`);
        continue;
      }
      const axisX = placement.x * TILE_SIZE + TILE_SIZE / 2;
      // Tile centre, nudged half a pixel down so both sheets' .5 anchors land on whole pixels.
      const axisY = placement.y * TILE_SIZE + TILE_SIZE / 2 + 0.5;
      const box = def.baseBox;
      const floorTexture = this.floorTextures.get(def.id);
      const floor = floorTexture ? new Sprite(floorTexture) : null;
      if (floor) {
        floor.position.set(axisX - def.frameAnchor.x, axisY - def.frameAnchor.y);
        this.groundLayer.addChild(floor);
      }
      const hullTexture = this.hullTextures.get(def.id);
      const hull = def.hull && hullTexture ? new Sprite(hullTexture) : null;
      const hullBox = def.hull ? { ...def.hull.box, x: axisX + def.hull.box.x, y: axisY + def.hull.box.y } : null;
      if (hull && hullBox) {
        hull.position.set(axisX - def.frameAnchor.x, axisY - def.frameAnchor.y);
        hull.zIndex = hullBox.y + hullBox.height;
        this.entityLayer.addChild(hull);
      }
      const direction = placement.facing ?? def._directionFacing ?? Direction.DOWN;
      const cone = aimCone(def, direction);
      const restFacing = nearestFacing(def, angleFromDirection(direction), cone);
      const gun: MountedGun = {
        id: placement.id,
        def,
        sprite: new Sprite(Texture.EMPTY),
        floor,
        hull,
        axisX,
        axisY,
        facing: restFacing,
        cone,
        restFacing,
        heat: new OverheatGauge(def.heat),
        base: hullBox ?? { x: axisX - box.width / 2, y: axisY + box.bottom - box.height, width: box.width, height: box.height },
        flashTime: null,
        overheatFlash: new HitFlash(HitFlashColor.ORANGE),
        overheatPulseTimer: 0,
      };
      this.entityLayer.addChild(gun.sprite);
      this.guns.push(gun);
      this.syncGunSprite(gun);
    }
    this.syncColliders();
  }

  /** Dismounts and removes every gun — before a chunk change or a new game. */
  clearAll() {
    this.dismount();
    for (const gun of this.guns) {
      gun.sprite.destroy();
      gun.floor?.destroy();
      gun.hull?.destroy();
    }
    this.guns = [];
    this.syncColliders();
    this.mountOutline.visible = false;
  }

  /** World y the mount prompt's tail tip points at — see `PROMPT_LIFT_PX`. */
  private promptTipY(gun: MountedGun): number {
    return gun.hull ? gun.base.y + gun.base.height / 2 - PROMPT_LIFT_PX : gun.axisY - UNHULLED_PROMPT_TIP_PX;
  }

  /**
   * The gun a use press would mount, or null — nearest within its `mountRangeTiles`. Null while
   * mounted, so the prompt and the W chain never offer it twice.
   */
  getMountableInRange(): { name: string; anchor: AnchorProvider; showInCombat: boolean } | null {
    const gun = this.findMountable();
    if (!gun) return null;
    return {
      name: gun.def.name,
      anchor: () => ({ x: gun.axisX, y: this.promptTipY(gun) }),
      showInCombat: gun.def._alwaysOverrideTooltip === true,
    };
  }

  /**
   * The W-chain link (`SlotBarHUD`): mounts the gun in range on a fresh use press. Returns
   * whether it claimed the press.
   */
  tryMount(): boolean {
    if (this.mounted || !this.input.justPressed(Action.CONSUME)) return false;
    const gun = this.findMountable();
    if (!gun) return false;
    this.mount(gun);
    return true;
  }

  /** Aiming, turning and firing. Call every live-gameplay frame, before `playerSystem.update`. */
  update(dt: number) {
    for (const gun of this.guns) {
      gun.heat.update(dt);
      this.advanceFlash(gun, dt);
      this.pulseOverheat(gun, dt);
    }
    this.fireTimer = Math.max(0, this.fireTimer - dt);
    this.updateMountOutline();

    const gun = this.mounted;
    if (!gun) {
      this.heatBar.hide();
      return;
    }

    if (this.input.justPressed(Action.CONSUME)) {
      this.dismount();
      this.stepOff(gun);
      return;
    }

    const aim = this.input.getAimVector();
    if (aim.x !== 0 || aim.y !== 0) {
      const len = Math.hypot(aim.x, aim.y);
      this.cursorX += (aim.x / len) * gun.def.cursor.speed * dt;
      this.cursorY += (aim.y / len) * gun.def.cursor.speed * dt;
    }
    this.clampCursor(gun);

    this.faceCursor(gun);

    if (this.input.isActive(Action.ATTACK)) {
      if (!gun.heat.canFire) {
        if (this.input.justPressed(Action.ATTACK)) this.soundSystem.play(DRY_FIRE_SOUND);
      } else if (this.fireTimer <= 0) {
        this.fire(gun);
        this.fireTimer = gun.def.fireInterval;
        if (gun.flashTime === null) gun.flashTime = 0;
        if (gun.heat.addShot()) {
          this.heatBar.flashPeak();
          this.soundSystem.play(DRY_FIRE_SOUND);
          debugRuntime.log(`[DEBUG] mounted: ${gun.id} overheated`);
        }
      }
    }

    this.syncGunSprite(gun);
    this.cursor.position.set(this.cursorX, this.cursorY);
    this.heatBar.update(dt, gun.heat);
    this.leanCamera(gun);
  }

  /** Points the camera's lead toward the cursor, capped — see `CAMERA_LEAD_FRACTION`. */
  private leanCamera(gun: MountedGun) {
    const cam = this.camera;
    if (!cam) return;
    const maxX = cam.viewportWidth * CAMERA_LEAD_MAX;
    const maxY = cam.viewportHeight * CAMERA_LEAD_MAX;
    const leadX = (this.cursorX - gun.axisX) * CAMERA_LEAD_FRACTION;
    const leadY = (this.cursorY - gun.axisY) * CAMERA_LEAD_FRACTION;
    cam.setLead(Math.max(-maxX, Math.min(maxX, leadX)), Math.max(-maxY, Math.min(maxY, leadY)));
  }

  /** Pulses a locked-out gun orange, mounted or not; a cool gun is left untinted. */
  private pulseOverheat(gun: MountedGun, dt: number) {
    if (gun.heat.isOverheated) {
      gun.overheatPulseTimer -= dt;
      if (gun.overheatPulseTimer <= 0) {
        gun.overheatFlash.trigger();
        gun.overheatPulseTimer = OVERHEAT_PULSE_PERIOD;
      }
    } else {
      // So the next lockout flashes on its first frame.
      gun.overheatPulseTimer = 0;
    }
    gun.overheatFlash.update(dt, gun.sprite);
  }

  private findMountable(): MountedGun | null {
    if (this.mounted) return null;
    let best: MountedGun | null = null;
    let bestDist = Infinity;
    for (const gun of this.guns) {
      // From the hull's edge for a gun that has one: a tank is mounted from beside it, any side.
      const { base } = gun;
      const fromX = gun.def.hull ? Math.max(base.x, Math.min(base.x + base.width, player.centerX)) : gun.axisX;
      const fromY = gun.def.hull ? Math.max(base.y, Math.min(base.y + base.height, player.centerY)) : gun.axisY;
      const dist = Math.hypot(player.centerX - fromX, player.centerY - fromY);
      if (dist <= gun.def.mountRangeTiles * TILE_SIZE && dist < bestDist) {
        best = gun;
        bestDist = dist;
      }
    }
    return best;
  }

  private mount(gun: MountedGun) {
    this.mounted = gun;
    this.syncColliders();
    this.soundSystem.play(gun.def.mountSound);
    // Feet on the axis: the player sprite's frame anchor lands exactly on the gun's. A gun with a
    // `gunnerOffset` stands them that far off it instead, mirrored with the placement.
    const offset = gun.def.gunnerOffset ?? { x: 0, y: 0 };
    player.setPosition(
      gun.axisX + offset.x * (gun.restFacing.mirror ? -1 : 1) - PLAYER_FRAME_ANCHOR.x + PLAYER_STATS.hitboxOffsetX,
      gun.axisY + offset.y - (gun.def.gunnerLift ?? 0) - PLAYER_FRAME_ANCHOR.y + PLAYER_STATS.hitboxOffsetY,
    );
    this.playerSystem?.setAnchored(true);
    this.playerSystem?.setCropBottom(gun.def.gunnerCropBottom ?? 0);
    // Up in the hatch: over the hull, with the turret half a step either side (`syncGunSprite`).
    if (gun.hull && gun.def.gunnerLift) this.playerSystem?.setDepthOverride(gun.hull.zIndex + 0.5);
    // Shut inside: the silhouette draws over the hull and the turret (which sits at + 0.5).
    if (gun.hull && gun.def.gunnerSilhouette) {
      this.playerSystem?.setSilhouette(true);
      this.playerSystem?.setDepthOverride(gun.hull.zIndex + 1);
    }
    this.input.setGameplayMode(InputMode.MOUNTED);
    // The camera stays where it was and glides onto the new spot rather than jumping.
    this.camera?.glide();

    // The cursor starts somewhere along the way the player was looking, so the gun swings to
    // where their attention already was rather than to a fixed default.
    const { minRangeTiles, maxRangeTiles } = gun.def.cursor;
    const spread = (CURSOR_START_SPREAD_DEGREES * Math.PI) / 180;
    const angle = clampToCone(angleFromDirection(player.direction) + (simRandom() * 2 - 1) * spread, gun.cone);
    const [lo, hi] = CURSOR_START_DISTANCE;
    const tiles = minRangeTiles + (maxRangeTiles - minRangeTiles) * (lo + simRandom() * (hi - lo));
    this.cursorX = gun.axisX + Math.cos(angle) * tiles * TILE_SIZE;
    this.cursorY = gun.axisY + Math.sin(angle) * tiles * TILE_SIZE;
    this.faceCursor(gun);
    this.cursor.position.set(this.cursorX, this.cursorY);
    this.cursor.visible = true;
    this.leanCamera(gun);
    this.syncGunSprite(gun);
    debugRuntime.log(`[DEBUG] mounted: ${gun.id} facing:${gun.facing.row}${gun.facing.mirror ? ' (mirrored)' : ''}`);
  }

  /** Off the gun, where they stand. Safe to call when not mounted. */
  dismount() {
    const gun = this.mounted;
    if (!gun) return;
    this.mounted = null;
    this.syncColliders();
    this.playerSystem?.setAnchored(false);
    this.playerSystem?.setCropBottom(0);
    this.playerSystem?.setSilhouette(false);
    this.playerSystem?.setDepthOverride(null);
    this.input.setGameplayMode(InputMode.GAMEPLAY);
    // Back to centring on the player, gliding there rather than snapping.
    this.camera?.setLead(0, 0);
    this.camera?.glide();
    this.cursor.visible = false;
    this.heatBar.hide();
    if (gun.cone) gun.facing = gun.restFacing;
    this.syncGunSprite(gun);
    debugRuntime.log(`[DEBUG] dismounted: ${gun.id}`);
  }

  /**
   * Moves a just-dismounted player `dismountStepPx` off the axis — past the hull's edge, for a gun
   * with one: behind the gun first, then to either side, then in front — the first spot
   * `isBoxClear` allows. Stays put if all are blocked.
   */
  private stepOff(gun: MountedGun) {
    const back = { x: Math.cos(gun.facing.angle), y: Math.sin(gun.facing.angle) };
    const candidates = [
      { x: -back.x, y: -back.y },
      { x: -back.y, y: back.x },
      { x: back.y, y: -back.x },
      back,
    ];
    // The hull grown by the player's half-size, so its edge is where their box stops touching it.
    const { base } = gun;
    const grown = { x: base.x - player.hitboxW / 2, y: base.y - player.hitboxH / 2, width: base.width + player.hitboxW, height: base.height + player.hitboxH };
    for (const dir of candidates) {
      const clear = gun.def.hull ? exitDistance(grown, player.centerX, player.centerY, dir.x, dir.y) : 0;
      const x = player.x + dir.x * (clear + gun.def.dismountStepPx);
      const y = player.y + dir.y * (clear + gun.def.dismountStepPx);
      if (this.collisionWorld.isBoxClear({ x, y, width: player.hitboxW, height: player.hitboxH }, true)) {
        player.setPosition(x, y);
        return;
      }
    }
  }

  /**
   * Rims the gun the mount prompt is offering. Same predicate as the prompt (`findMountable`), so
   * the two can't disagree; hidden while mounted, since nothing is on offer then.
   */
  private updateMountOutline() {
    const gun = this.findMountable();
    const outline = gun ? this.outlineFor(gun.sprite.texture) : null;
    this.mountOutline.visible = outline !== null;
    if (!gun || !outline) return;
    this.mountOutline.texture = outline;
    this.mountOutline.position.copyFrom(gun.sprite.position);
    this.mountOutline.scale.x = gun.sprite.scale.x;
    this.mountOutline.anchor.x = gun.sprite.anchor.x;
    // On a tank, between the hull and the turret: only the turret, the part you mount, is rimmed.
    this.mountOutline.zIndex = gun.sprite.zIndex + MOUNT_OUTLINE_DEPTH_BIAS;
  }

  /** A frame's outline, traced on first sight — one per idle row, so a handful per gun type. */
  private outlineFor(texture: Texture): Texture | null {
    if (!this.outlineCache.has(texture)) {
      const { width, height } = texture.frame;
      this.outlineCache.set(texture, createOutlineTexture(texture, MOUNT_OUTLINE_COLOR, 1 / Math.max(width, height, 1)));
    }
    return this.outlineCache.get(texture)!;
  }

  /**
   * Keeps the cursor in the gun's ring — out of point-blank, where the facing would spin — and its
   * cone, swung to the nearer edge at the same distance; then inside the view, padded off its
   * edges. The view wins: the cursor never leaves the screen even where the ring reaches past it.
   */
  private clampCursor(gun: MountedGun) {
    const min = gun.def.cursor.minRangeTiles * TILE_SIZE;
    const max = gun.def.cursor.maxRangeTiles * TILE_SIZE;
    let dx = this.cursorX - gun.axisX;
    let dy = this.cursorY - gun.axisY;
    let len = Math.hypot(dx, dy);
    if (len < 1e-3) {
      dx = Math.cos(gun.facing.angle);
      dy = Math.sin(gun.facing.angle);
      len = 1;
    }
    const clamped = Math.min(max, Math.max(min, len));
    const angle = clampToCone(Math.atan2(dy, dx), gun.cone);
    this.cursorX = gun.axisX + Math.cos(angle) * clamped;
    this.cursorY = gun.axisY + Math.sin(angle) * clamped;

    const cam = this.camera;
    if (!cam) return;
    const padX = cam.viewportWidth * CURSOR_SCREEN_PAD_X;
    const padY = cam.viewportHeight * CURSOR_SCREEN_PAD_Y;
    this.cursorX = Math.min(cam.x + cam.viewportWidth - padX, Math.max(cam.x + padX, this.cursorX));
    this.cursorY = Math.min(cam.y + cam.viewportHeight - padY, Math.max(cam.y + padY, this.cursorY));
  }

  /**
   * The screen angle from the axis to the cursor, kept in the gun's cone — the view clamp in
   * `clampCursor` can nudge the cursor itself a little outside it.
   */
  private aimAngle(gun: MountedGun): number {
    return clampToCone(Math.atan2(this.cursorY - gun.axisY, this.cursorX - gun.axisX), gun.cone);
  }

  /**
   * One round along the line to the cursor, with the gun's spread, from its muzzle. A gun with a
   * `round` lobs it (or its `count`, side by side) to the cursor's distance along that line instead.
   */
  private fire(gun: MountedGun) {
    if (!this.combatSystem) return;
    const { def } = gun;
    if (def._shakeExplosion !== undefined) this.camera?.shake(CAMERA_SHAKE_INTENSITY * def._shakeExplosion);
    const angle = this.aimAngle(gun) + (simRandom() - 0.5) * def.spreadRadians;
    const dirX = Math.cos(angle);
    const dirY = Math.sin(angle);
    const hullExit = def.hull ? exitDistance(gun.base, gun.axisX, gun.axisY, dirX, dirY) + HULL_ROUND_CLEARANCE_PX : 0;
    const spacer = Math.max(def._projectileSpacer, hullExit);
    const flash = Math.max(def.muzzleLength, hullExit);
    // A gunner standing up in a hatch (the humvee) fires from where they are, not from the hull's axis.
    const originY = gun.axisY - (def.gunnerLift ?? 0);
    const muzzleX = gun.axisX + dirX * spacer;
    const muzzleY = originY + dirY * spacer;
    if (def.round) {
      const reach = Math.hypot(this.cursorX - muzzleX, this.cursorY - muzzleY);
      const count = def.round.count ?? 1;
      for (let i = 0; i < count; i++) {
        // Across the aim (the left-hand normal), centred on the line to the cursor.
        const side = (i - (count - 1) / 2) * (def.round.spacingPx ?? 0);
        const fromX = muzzleX - dirY * side;
        const fromY = muzzleY + dirX * side;
        this.combatSystem.fireMountedRound(
          fromX, fromY, fromX + dirX * reach, fromY + dirY * reach, def.round,
          def.maxRangeTiles, def.impactRadiusTiles, def.damage, def.fireSound,
        );
      }
      return;
    }
    this.combatSystem.fireMountedShot(
      muzzleX, muzzleY, dirX, dirY,
      def.maxRangeTiles, def.impactRadiusTiles, def.damage, def.fireSound,
      def.tracerSkipPx,
      gun.axisX + dirX * flash, originY + dirY * flash, def.tracerSprite,
    );
  }

  /** Turns the gun to the facing nearest the cursor, and the gunner to the nearest of their eight. */
  private faceCursor(gun: MountedGun) {
    gun.facing = nearestFacing(gun.def, this.aimAngle(gun), gun.cone);
    // From the gun's facing rather than the raw cursor, so gunner and gun turn together. Read by
    // PlayerSystem this same frame. A coned gun's gunner whose nearest eighth falls outside the
    // cone faces its centre instead.
    let direction = facing8FromAngle(Math.cos(gun.facing.angle), Math.sin(gun.facing.angle));
    if (gun.cone && !isInCone(angleFromDirection(direction), gun.cone)) {
      direction = facing8FromAngle(Math.cos(gun.cone.centre), Math.sin(gun.cone.centre));
    }
    player.direction = direction;
  }

  /** Steps a running muzzle flash, ending it after its last frame. Dt-driven, so pause freezes it. */
  private advanceFlash(gun: MountedGun, dt: number) {
    if (gun.flashTime === null) return;
    gun.flashTime += dt;
    if (this.flashFrame(gun) === null) gun.flashTime = null;
    this.syncGunSprite(gun);
  }

  /** The flash frame showing now, or null when no flash is running (or it has just ended). */
  private flashFrame(gun: MountedGun): number | null {
    if (gun.flashTime === null) return null;
    const count = this.animationSystem.getSet(fireKey(gun.def))?.frameCounts[`fire_${gun.facing.row}`] ?? 0;
    const frame = Math.floor(gun.flashTime / gun.def.flashFrameDuration);
    return frame < count ? frame : null;
  }

  /** Frame, mirror, position and depth for a gun's current facing and flash. */
  private syncGunSprite(gun: MountedGun) {
    const flash = this.flashFrame(gun);
    const manned = gun.def.mannedSheet && gun === this.mounted;
    const texture = flash !== null
      ? this.animationSystem.getSet(fireKey(gun.def))?.textures[`fire_${gun.facing.row}_${flash}`]
      : manned
        ? this.animationSystem.getSet(mannedKey(gun.def))?.textures[`manned_${gun.facing.row}_0`]
        : this.animationSystem.getSet(idleKey(gun.def))?.textures[`idle_${gun.facing.row}_0`];
    if (texture) gun.sprite.texture = texture;
    // The left half of the turn: the right-hand row, flipped about the frame's centre column,
    // which is where the axis sits (same trick as `applyDirectionalMirror`).
    gun.sprite.scale.x = gun.facing.mirror ? -1 : 1;
    gun.sprite.anchor.x = gun.facing.mirror ? 1 : 0;
    gun.sprite.position.set(gun.axisX - gun.def.frameAnchor.x, gun.axisY - gun.def.frameAnchor.y);
    // The player's depth key is their feet (`player.y + hitboxH`), which on the axis is just under
    // it; half a pixel either side puts the gun over or under the gunner. Pointing up-screen, the
    // gunner's back is nearest the camera, so they draw over the gun. An off-axis gunner doesn't
    // turn with the gun, so theirs follows the placed facing.
    const pointsAway = Math.sin((gun.def.gunnerOffset ? gun.restFacing : gun.facing).angle) < -1e-6;
    gun.sprite.zIndex = gun.axisY + (pointsAway ? 0 : 1);
    // A turret always sits on its hull, which sorts at its own bottom edge; a gunner up in the hatch
    // sorts at + 0.5 between them, so the turret goes a quarter either side of that.
    if (gun.hull) {
      const lifted = gun.def.gunnerLift && gun === this.mounted;
      gun.sprite.zIndex = gun.hull.zIndex + 0.5 + (lifted ? (pointsAway ? -0.25 : 0.25) : 0);
    }
  }
}
