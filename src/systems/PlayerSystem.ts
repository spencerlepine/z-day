/**
 * PlayerSystem — movement, animation, collision, and camera tracking for the player.
 *
 * Reads input vector each frame, applies speed, resolves collision through CollisionWorld
 * (static tiles plus every dynamic obstacle), then writes the result through the `player`
 * entity. Drives animation state (idle/run/attack/roll/interact × direction)
 * and syncs the camera to keep the player centered.
 *
 * **This system owns the player's *presentation*, not its state.** Position, facing,
 * health, and the hitbox live on the `player` entity (see entities/Player.ts), which is
 * itself a façade over `gameStore`. What lives here is the sprite, the animation set, the
 * debug overlays, the two floating bars, and the roll/interact timers — none of which are
 * persisted. The split matters because other systems read the player's position constantly
 * and must not have to know which system happens to own it.
 *
 * **The sprite draws in world space; everything attached to it draws in screen space.**
 * The sprite is parented to the depth-sorted entity layer in world units, because it has
 * to y-sort against wall and fence tiles — see `TilesetSystem.getDepthBaseline`. Its
 * `zIndex` is the player's FEET (hitbox bottom), so a wall whose base is below the feet
 * draws in front and one whose base is above draws behind.
 *
 * The health bar, roll bar, and debug overlays stay parented to the stage and positioned
 * through `camera.worldToScreen` at the world zoom scale. They are readouts, not part of
 * the scene, so they must never be occluded by a wall — which is also why they keep the
 * scaled geometry below, and why `Player.syncSpriteToPosition` is still a no-op.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../components/Camera';
import { CollisionWorld } from '../components/CollisionWorld';
import { Action, Input } from '../components/Input';
import { HitFlash, HitFlashColor } from '../components/HitFlash';
import { AABB } from '../components/Physics';
import {
    debugRuntime,
    ENTITY_LAYER_Z,
    HEALTH_BAR_COLORS,
    HEALTH_BAR_VISIBLE_DURATION,
    SMOOTH_CAMERA,
    TILE_SIZE,
} from '../constants';
import { Direction } from '../entities/Enemy';
import { ITEM_REGISTRY } from '../entities/ItemRegistry';
import {
    PLAYER_ROLL_COOLDOWN,
    PLAYER_ROLL_DISTANCE_TILES,
    PLAYER_ROLL_SOUND,
    PLAYER_ROLL_SPEED,
    PLAYER_STATS,
    PLAYER_WALK_SOUND,
    PLAYER_WALK_SOUND_INTERVAL,
} from '../entities/PlayerConfig';
import { player } from '../entities/Player';
import { gameStore } from '../state/gameStore';
import { AnimationSystem, FRAME_DURATION } from './AnimationSystem';
import { drawBar } from './BarRenderer';
import { DustSystem } from './DustSystem';
import { EnemySystem } from './EnemySystem';
import { SoundSystem } from './SoundSystem';

/** Default player animation set, used when no armor sprite sheet is equipped. */
const DEFAULT_PLAYER_SPRITE_SHEET = '/sprites/entities/player/default/';

/** Pixel height of the floating health bar and its gap above the sprite. */
const HEALTH_BAR_HEIGHT = 4;
const HEALTH_BAR_GAP = 2;

/**
 * Roll-cooldown bar — thinner than the health bar. Empty state is white, refilling
 * with green as the cooldown elapses.
 */
/**
 * Stage zIndex for the player's screen-space readouts (bars, debug overlays).
 *
 * Above ENTITY_LAYER_Z so a wall the player is standing behind cannot hide their health,
 * and below the loot-label and speech-bubble layers, which is the order these had when
 * they were all plain stage children at zIndex 0 and sorted by insertion.
 */
const PLAYER_READOUT_Z = ENTITY_LAYER_Z + 10;

const ROLL_COOLDOWN_BAR_HEIGHT = 2;
const ROLL_COOLDOWN_BAR_COLORS = {
  background: 0xffffff,
  fill: 0x44dd44,
  border: 0x000000,
};

export class PlayerSystem {
  private sprite!: Sprite;
  private debugBox: Graphics | null = null;
  private debugAttackRadius: Graphics | null = null;
  private healthBar!: Graphics;
  private healthBarTimer = 0;
  private lastHealth = 0;
  /**
   * Red, where the enemy's is white — the color is the tell for who got hit, so a flash at
   * the center of the screen isn't mistaken for a hit landing on something else.
   *
   * Driven from here rather than from `Player.takeDamage` for the same reason the health bar
   * is: `PlayerSystem` owns the player's sprite, because the player is the one entity drawn
   * in screen space. It's triggered off a drop in the store's health rather than off the
   * damage call, so chip damage from any source — enemies, explosions, burning ground —
   * flashes without each having to remember to ask.
   */
  private hitFlash = new HitFlash(HitFlashColor.RED);
  private animationSystem: AnimationSystem;
  private collisionWorld: CollisionWorld;
  private camera: Camera;
  private input: Input;
  private scale: number;
  /** Reused scratch buffer for the per-frame tile-collider broadphase query. */
  private tileColliderBuf: AABB[] = [];
  private isAttacking = false;
  private currentArmorSpriteSheet: string | null = null;
  private loadingArmorSheet = false;
  private soundSystem: SoundSystem;
  private enemySystem: EnemySystem | null = null;
  private dustSystem: DustSystem | null = null;
  private walkSoundTimer = 0;
  /**
   * Roll state. `rolling` gates the whole feature; the direction vector and remaining
   * distance are captured at roll start so movement input can't steer mid-roll.
   */
  private rolling = false;
  private rollDirX = 0;
  private rollDirY = 0;
  private rollRemaining = 0;
  /**
   * Roll cooldown. `rollCooldownTimer` counts down from PLAYER_ROLL_COOLDOWN after a
   * roll ends; a roll is blocked while it's above zero. The same timer drives the
   * small refill bar above the player's head, which hides once it hits zero.
   */
  private rollCooldownTimer = 0;
  private rollCooldownBar!: Graphics;
  /**
   * Seconds left on the one-shot interact pose (opening a door, looting, handing a dog a
   * bone). Purely cosmetic — it gates no gameplay, and anything that actually moves the
   * player (walking, a roll) cuts it short so the pose never slides across the ground.
   */
  private interactTimer = 0;
  // Play-test debug logging — tracks the last logged pose so movement logs only
  // fire when the tile/direction actually changes, and "stopped" fires once.
  private debugLastTileX = NaN;
  private debugLastTileY = NaN;
  private debugLastDir: Direction | null = null;
  private debugWasMoving = false;

  constructor(
    animationSystem: AnimationSystem,
    collisionWorld: CollisionWorld,
    camera: Camera,
    input: Input,
    scale: number,
    soundSystem: SoundSystem,
  ) {
    this.animationSystem = animationSystem;
    this.collisionWorld = collisionWorld;
    this.camera = camera;
    this.input = input;
    this.scale = scale;
    this.soundSystem = soundSystem;
  }

  /** Enemies are colliders for the roll only — see `enemyColliders`. */
  setEnemySystem(system: EnemySystem) {
    this.enemySystem = system;
  }

  /** Optional — used only to kick up a dust puff where a roll starts. */
  setDustSystem(system: DustSystem) {
    this.dustSystem = system;
  }

  /** True while a roll is in progress; the game loop suppresses attacks during it. */
  get isRolling(): boolean {
    return this.rolling;
  }

  /**
   * Ends any in-progress roll without moving the player, leaving them wherever the roll
   * got to. Called from the game loop's single mode-transition choke point so opening a
   * menu, dying, or a map transition can't leave a roll half-run across the gap.
   */
  cancelRoll() {
    this.rolling = false;
    this.rollRemaining = 0;
  }

  getFacingDirection(): Direction {
    return player.direction;
  }

  /**
   * Plays the interact pose once, held for the sheet's own frame count so the animation
   * never outlives its sequence. Callers are the systems that own an interaction the
   * player visibly reaches for — opening containers and doors, picking loot up, taming a
   * dog. Deliberately *not* wired to eating, attacking, or throwing.
   */
  playInteractAnimation() {
    if (this.rolling) return;
    const frames = this.animationSystem.getSet('interact')?.frameCounts['interact_down'] ?? 0;
    if (frames === 0) return;
    this.interactTimer = frames * FRAME_DURATION;
    // play() ignores a re-request of the animation already running, so two interactions in
    // a row would otherwise resume mid-sequence instead of restarting.
    this.animationSystem.reset('player');
  }

  /**
   * `entityLayer` is the depth-sorted world-space layer the sprite is parented to;
   * `stage` takes the screen-space readouts. The two are separate parameters rather than
   * one because the split is the point — see the class docblock.
   */
  async init(stage: Container, entityLayer: Container) {
    await this.animationSystem.load('idle', `${DEFAULT_PLAYER_SPRITE_SHEET}idle.json`);
    await this.animationSystem.load('run', `${DEFAULT_PLAYER_SPRITE_SHEET}run.json`);
    await this.animationSystem.load('attack', `${DEFAULT_PLAYER_SPRITE_SHEET}attack.json`);
    await this.animationSystem.load('roll', `${DEFAULT_PLAYER_SPRITE_SHEET}roll.json`);
    await this.loadInteractSet(DEFAULT_PLAYER_SPRITE_SHEET);

    const initialTexture = this.animationSystem.getSet('idle')!.textures['idle_down_0'];
    this.sprite = new Sprite(initialTexture);
    // Scale 1: the entity layer already carries the world zoom, so the sprite lives in
    // unscaled world units like every enemy and dog sprite. The x-scale sign is the
    // LEFT mirror, which is why it is set rather than left at the default.
    this.sprite.scale.set(1);
    entityLayer.addChild(this.sprite);

    this.debugBox = new Graphics();
    this.debugBox.rect(0, 0, player.hitboxW * this.scale, player.hitboxH * this.scale).stroke({ color: 0xff0000, width: 1 });
    this.debugBox.zIndex = PLAYER_READOUT_Z;
    stage.addChild(this.debugBox);
    debugRuntime.register(this.debugBox);

    const attackRadiusPx = PLAYER_STATS.attackRadius * TILE_SIZE * this.scale;
    this.debugAttackRadius = new Graphics();
    this.debugAttackRadius.circle(player.hitboxW * this.scale / 2, player.hitboxH * this.scale / 2, attackRadiusPx);
    this.debugAttackRadius.stroke({ color: 0xff4444, width: 1, alpha: 0.5 });
    this.debugAttackRadius.zIndex = PLAYER_READOUT_Z;
    stage.addChild(this.debugAttackRadius);
    debugRuntime.register(this.debugAttackRadius);

    this.healthBar = new Graphics();
    this.healthBar.visible = false;
    this.healthBar.zIndex = PLAYER_READOUT_Z;
    stage.addChild(this.healthBar);

    this.rollCooldownBar = new Graphics();
    this.rollCooldownBar.visible = false;
    this.rollCooldownBar.zIndex = PLAYER_READOUT_Z;
    stage.addChild(this.rollCooldownBar);

    this.lastHealth = player.health;
    this.camera.follow(
      player.centerX,
      player.centerY,
    );
    this.syncSpritePosition(player.x, player.y);
  }

  /**
   * Re-applies the world zoom after a viewport change.
   *
   * Only the screen-space readouts need this. The sprite is parented to the entity layer,
   * which carries the zoom on its own transform, so it is deliberately untouched here —
   * rescaling it would apply the zoom twice.
   */
  setScale(scale: number) {
    if (scale === this.scale) return;
    this.scale = scale;

    if (this.debugBox) {
      this.debugBox.clear();
      this.debugBox.rect(0, 0, player.hitboxW * scale, player.hitboxH * scale).stroke({ color: 0xff0000, width: 1 });
    }

    if (this.debugAttackRadius) {
      const attackRadiusPx = PLAYER_STATS.attackRadius * TILE_SIZE * scale;
      this.debugAttackRadius.clear();
      this.debugAttackRadius.circle(player.hitboxW * scale / 2, player.hitboxH * scale / 2, attackRadiusPx);
      this.debugAttackRadius.stroke({ color: 0xff4444, width: 1, alpha: 0.5 });
    }

    this.syncSpritePosition(player.x, player.y);
  }

  setAttacking(attacking: boolean) {
    this.isAttacking = attacking;
  }

  setVisible(visible: boolean) {
    this.sprite.visible = visible;
    this.healthBar.visible = false;
    this.rollCooldownBar.visible = false;
  }

  update(dt: number) {
    const state = gameStore.getState();

    if (player.health !== this.lastHealth) {
      this.healthBarTimer = HEALTH_BAR_VISIBLE_DURATION;
      // Strictly less-than: the bar shows for heals too, but only damage flashes.
      if (player.health < this.lastHealth) this.hitFlash.trigger();
    }
    this.lastHealth = player.health;
    this.hitFlash.update(dt, this.sprite);

    if (this.healthBarTimer > 0) {
      this.healthBarTimer -= dt;
      this.healthBar.visible = true;
    } else {
      this.healthBar.visible = false;
    }

    this.syncArmorSpriteSheet(state);

    const movement = this.input.getMovementVector();

    // Vertical input wins over horizontal, so a diagonal press keeps the up/down pose.
    // Resolved before the roll check below so a roll starting this frame locks onto the
    // direction the player is actually pressing.
    if (movement.x !== 0 || movement.y !== 0) {
      if (movement.y > 0) player.direction = Direction.DOWN;
      else if (movement.y < 0) player.direction = Direction.UP;
      else if (movement.x < 0) player.direction = Direction.LEFT;
      else if (movement.x > 0) player.direction = Direction.RIGHT;
    }

    this.updateRollState(movement);

    const velocity = this.rolling
      ? {
          x: this.rollDirX * PLAYER_ROLL_SPEED * dt,
          y: this.rollDirY * PLAYER_ROLL_SPEED * dt,
        }
      : {
          x: movement.x * state.getPlayerSpeed() * dt,
          y: movement.y * state.getPlayerSpeed() * dt,
        };

    const playerBox = {
      x: player.x,
      y: player.y,
      width: player.hitboxW,
      height: player.hitboxH,
    };

    // Enemies block the roll but not a walk, so they are the one obstacle passed in per
    // mover rather than read from CollisionWorld's shared list.
    const rollOnly = this.rolling ? this.enemyColliders() : undefined;
    const resolved = this.collisionWorld.resolve(playerBox, velocity, this.tileColliderBuf, rollOnly);

    if (resolved.x !== 0 || resolved.y !== 0) {
      player.setPosition(player.x + resolved.x, player.y + resolved.y);
    }

    if (this.rolling) {
      const travelled = Math.hypot(resolved.x, resolved.y);
      this.rollRemaining -= travelled;
      // A fully-blocked frame ends the roll on the spot, cutting the animation abruptly.
      // TODO: scale the roll animation's frame duration to the distance actually
      // travelled so a short roll plays out fully instead of visually truncating.
      if (travelled === 0 || this.rollRemaining <= 0) {
        this.cancelRoll();
        // Cooldown starts only on a roll that ran to its natural end (or hit a wall),
        // not on a UI cancel — so opening a menu mid-roll doesn't burn the cooldown.
        this.rollCooldownTimer = PLAYER_ROLL_COOLDOWN;
      }
    }

    if (this.rollCooldownTimer > 0) {
      this.rollCooldownTimer = Math.max(0, this.rollCooldownTimer - dt);
    }

    const isMoving = resolved.x !== 0 || resolved.y !== 0;

    // Moving or rolling out of an interaction drops the pose immediately.
    if (this.interactTimer > 0) {
      this.interactTimer = isMoving || this.rolling ? 0 : Math.max(0, this.interactTimer - dt);
    }

    this.logDebugMovement(isMoving);

    if (isMoving) {
      this.walkSoundTimer -= dt;
      if (this.walkSoundTimer <= 0) {
        this.walkSoundTimer = PLAYER_WALK_SOUND_INTERVAL;
        this.soundSystem.playAt(PLAYER_WALK_SOUND, player.x, player.y);
      }
    } else {
      this.walkSoundTimer = 0;
    }

    // Left-facing art is the right-facing sheet mirrored below, so both share a row.
    const lookupDir = player.direction === Direction.LEFT ? Direction.RIGHT : player.direction;

    let animKey: string;
    if (this.rolling) {
      animKey = `roll_${lookupDir}`;
    } else if (this.interactTimer > 0) {
      animKey = `interact_${lookupDir}`;
    } else if (this.isAttacking && !isMoving) {
      animKey = `attack_${lookupDir}`;
    } else if (isMoving) {
      animKey = `run_${lookupDir}`;
    } else {
      animKey = `idle_${lookupDir}`;
    }

    this.animationSystem.play('player', animKey);
    const isRunAnim = animKey.startsWith('run_');
    const runFrameDuration = isRunAnim
      ? FRAME_DURATION * (PLAYER_STATS.speed / state.getPlayerSpeed())
      : undefined;
    const tex = this.animationSystem.update('player', dt, runFrameDuration);
    if (tex) this.sprite.texture = tex;

    this.sprite.scale.x = player.direction === Direction.LEFT ? -1 : 1;
    this.sprite.anchor.x = player.direction === Direction.LEFT ? 1 : 0;

    const camTargetX = player.centerX;
    const camTargetY = player.centerY;
    if (SMOOTH_CAMERA) {
      this.camera.followSmooth(camTargetX, camTargetY, dt);
    } else {
      this.camera.follow(camTargetX, camTargetY);
    }
    this.syncSpritePosition(player.x, player.y);
  }

  /**
   * Starts a roll on the roll key, but only from a standing-still-is-not-allowed rule:
   * the player must already be moving, so the roll always has a direction the player
   * chose. The direction vector is the held input (diagonals travel diagonally) while
   * the animation uses the 4-way `currentDir` resolved by the caller.
   */
  private updateRollState(movement: { x: number; y: number }) {
    if (this.rolling) return;
    if (this.rollCooldownTimer > 0) return;
    if (!this.input.justPressed(Action.MISC)) return;
    if (movement.x === 0 && movement.y === 0) return;

    const len = Math.hypot(movement.x, movement.y);
    this.rolling = true;
    this.rollDirX = movement.x / len;
    this.rollDirY = movement.y / len;
    this.rollRemaining = PLAYER_ROLL_DISTANCE_TILES * TILE_SIZE;
    // play() ignores a re-request of the animation already running, so rolling twice in
    // the same direction would otherwise resume mid-sequence instead of restarting.
    this.animationSystem.reset('player');
    this.soundSystem.play(PLAYER_ROLL_SOUND);

    // Kick up ground dust at the spot the roll launched from, at the player's feet.
    this.dustSystem?.spawn(player.centerX, player.y + player.hitboxH);
  }

  /** Enemy AABBs, used as roll-only obstacles so the player can't roll through one. */
  private enemyColliders(): AABB[] {
    if (!this.enemySystem) return [];
    return this.enemySystem.getEnemies().map((e) => ({
      x: e.x,
      y: e.y,
      width: e.hitboxW,
      height: e.hitboxH,
    }));
  }

  private logDebugMovement(isMoving: boolean) {
    if (!debugRuntime.overlayEnabled) { this.debugWasMoving = isMoving; return; }
    const tileX = Math.floor(player.x / TILE_SIZE);
    const tileY = Math.floor(player.y / TILE_SIZE);

    if (isMoving) {
      if (tileX !== this.debugLastTileX || tileY !== this.debugLastTileY || player.direction !== this.debugLastDir) {
        console.log(`[DEBUG] player pos: (${player.x.toFixed(1)}, ${player.y.toFixed(1)}) tile:(${tileX},${tileY}) facing:${player.direction}`);
        this.debugLastTileX = tileX;
        this.debugLastTileY = tileY;
        this.debugLastDir = player.direction;
      }
    } else if (this.debugWasMoving) {
      console.log(`[DEBUG] player stopped at tile:(${tileX},${tileY})`);
    }
    this.debugWasMoving = isMoving;
  }

  private syncSpritePosition(worldX: number, worldY: number) {
    // World space, unscaled — the entity layer applies the zoom and the camera scroll.
    this.sprite.x = worldX - PLAYER_STATS.hitboxOffsetX;
    this.sprite.y = worldY - PLAYER_STATS.hitboxOffsetY;
    // Depth key is the FEET, not the sprite origin: it's the hitbox's bottom edge, the
    // same quantity a tile's baseline measures, so the two are directly comparable.
    this.sprite.zIndex = worldY + player.hitboxH;

    const screenPos = this.camera.worldToScreen(worldX, worldY);
    if (this.debugBox) {
      this.debugBox.x = screenPos.x * this.scale;
      this.debugBox.y = screenPos.y * this.scale;
    }
    if (this.debugAttackRadius) {
      this.debugAttackRadius.x = screenPos.x * this.scale;
      this.debugAttackRadius.y = screenPos.y * this.scale;
    }

    if (this.healthBar.visible) {
      this.drawPlayerHealthBar(screenPos.x * this.scale, screenPos.y * this.scale);
    }

    this.drawRollCooldownBar(screenPos.x * this.scale, screenPos.y * this.scale);
  }

  /**
   * Small bar above the head that refills left-to-right as the roll cooldown elapses,
   * then hides. Fill fraction is inverted from the timer: full timer = empty bar.
   */
  private drawRollCooldownBar(screenX: number, screenY: number) {
    if (this.rollCooldownTimer <= 0) {
      this.rollCooldownBar.visible = false;
      return;
    }
    this.rollCooldownBar.visible = true;

    const barW = player.hitboxW * this.scale;
    const barH = ROLL_COOLDOWN_BAR_HEIGHT;
    // Inverted from the timer: a full timer is an empty bar.
    const fillFraction = 1 - this.rollCooldownTimer / PLAYER_ROLL_COOLDOWN;

    drawBar(this.rollCooldownBar, barW, barH, fillFraction, ROLL_COOLDOWN_BAR_COLORS, 1);
    this.rollCooldownBar.x = screenX;
    // Sits just above the health-bar slot so the two never overlap when both show.
    this.rollCooldownBar.y = screenY - barH - HEALTH_BAR_GAP - HEALTH_BAR_HEIGHT - HEALTH_BAR_GAP;
  }

  private drawPlayerHealthBar(screenX: number, screenY: number) {
    const barW = player.hitboxW * this.scale;
    const barH = HEALTH_BAR_HEIGHT;

    drawBar(this.healthBar, barW, barH, player.healthFraction, HEALTH_BAR_COLORS, 1);
    this.healthBar.x = screenX;
    this.healthBar.y = screenY - barH - HEALTH_BAR_GAP;
  }

  /**
   * Swaps the player's animation set when equipped armor changes, so the character
   * visibly wears it. Reloads under the same set names ('idle'/'run'/'attack'), so
   * the animation keys used during update() are unaffected by which sheet is live.
   * 'roll' is reloaded alongside them so armor doesn't leave a stale roll sheet.
   */
  private syncArmorSpriteSheet(state: ReturnType<typeof gameStore.getState>) {
    let targetSheet: string | null = null;
    if (state.equippedArmor) {
      const def = ITEM_REGISTRY[state.equippedArmor];
      if (def?.metadata?._armorSpriteSheet && state.inventory.some((s) => s.itemId === state.equippedArmor)) {
        targetSheet = def.metadata._armorSpriteSheet;
      }
    }

    if (targetSheet === this.currentArmorSpriteSheet) return;
    if (this.loadingArmorSheet) return;

    this.currentArmorSpriteSheet = targetSheet;
    this.loadingArmorSheet = true;

    const basePath = targetSheet ?? DEFAULT_PLAYER_SPRITE_SHEET;
    Promise.all([
      this.animationSystem.load('idle', `${basePath}idle.json`),
      this.animationSystem.load('run', `${basePath}run.json`),
      this.animationSystem.load('attack', `${basePath}attack.json`),
      this.animationSystem.load('roll', `${basePath}roll.json`),
      this.loadInteractSet(basePath),
    ]).then(() => {
      this.loadingArmorSheet = false;
    });
  }

  /**
   * Loads the interact set for a sprite sheet, falling back to the default body's sheet
   * when that armor ships no `interact.json` (the ghillie suit's interact strip has a
   * different row layout). Without the fallback the pose would silently go missing for
   * that armor instead of just being un-armored for a few frames.
   */
  private loadInteractSet(basePath: string): Promise<void> {
    return this.animationSystem.load('interact', `${basePath}interact.json`).catch(() =>
      this.animationSystem.load('interact', `${DEFAULT_PLAYER_SPRITE_SHEET}interact.json`),
    );
  }
}
