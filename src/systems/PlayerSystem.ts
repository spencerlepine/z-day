/**
 * PlayerSystem — movement, animation, collision, and camera tracking for the player.
 *
 * Reads input vector each frame, applies speed, resolves AABB collision against
 * tile colliders and entity colliders (interactables). Updates the Zustand store
 * position, drives animation state (idle/run/attack × direction), and syncs the
 * camera to keep the player centered.
 */
import { Container, Graphics, Sprite } from 'pixi.js';
import { Camera } from '../components/Camera';
import { Action, Input } from '../components/Input';
import { AABB, Physics } from '../components/Physics';
import {
    debugRuntime,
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
import { gameStore } from '../state/gameStore';
import { AnimationSystem, FRAME_DURATION } from './AnimationSystem';
import { DustSystem } from './DustSystem';
import { EnemySystem } from './EnemySystem';
import { InteractableSystem } from './InteractableSystem';
import { MapSystem } from './MapSystem';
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
  private animationSystem: AnimationSystem;
  private mapSystem: MapSystem;
  private camera: Camera;
  private input: Input;
  private scale: number;
  private currentDir: Direction = Direction.DOWN;
  private hitboxW = 0;
  private hitboxH = 0;
  /** Reused scratch buffer for the per-frame tile-collider broadphase query. */
  private tileColliderBuf: AABB[] = [];
  private hitboxOffsetX = 0;
  private hitboxOffsetY = 0;
  private isAttacking = false;
  private interactableSystem: InteractableSystem | null = null;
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
    mapSystem: MapSystem,
    camera: Camera,
    input: Input,
    scale: number,
    soundSystem: SoundSystem,
  ) {
    this.animationSystem = animationSystem;
    this.mapSystem = mapSystem;
    this.camera = camera;
    this.input = input;
    this.scale = scale;
    this.soundSystem = soundSystem;
  }

  setInteractableSystem(system: InteractableSystem) {
    this.interactableSystem = system;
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
    return this.currentDir;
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

  async init(stage: Container) {
    await this.animationSystem.load('idle', `${DEFAULT_PLAYER_SPRITE_SHEET}idle.json`);
    await this.animationSystem.load('run', `${DEFAULT_PLAYER_SPRITE_SHEET}run.json`);
    await this.animationSystem.load('attack', `${DEFAULT_PLAYER_SPRITE_SHEET}attack.json`);
    await this.animationSystem.load('roll', `${DEFAULT_PLAYER_SPRITE_SHEET}roll.json`);
    await this.loadInteractSet(DEFAULT_PLAYER_SPRITE_SHEET);

    // Hitbox dimensions are tuned in PLAYER_STATS; see that block for why the box is
    // inset from the 24x24 sprite frame. Offsets are scaled because they position the
    // already-scaled sprite around the unscaled world-space hitbox.
    this.hitboxW = PLAYER_STATS.hitboxW;
    this.hitboxH = PLAYER_STATS.hitboxH;
    this.hitboxOffsetX = PLAYER_STATS.hitboxOffsetX * this.scale;
    this.hitboxOffsetY = PLAYER_STATS.hitboxOffsetY * this.scale;

    const initialTexture = this.animationSystem.getSet('idle')!.textures['idle_down_0'];
    this.sprite = new Sprite(initialTexture);
    this.sprite.scale.set(this.scale);
    stage.addChild(this.sprite);

    this.debugBox = new Graphics();
    this.debugBox.rect(0, 0, this.hitboxW * this.scale, this.hitboxH * this.scale).stroke({ color: 0xff0000, width: 1 });
    stage.addChild(this.debugBox);
    debugRuntime.register(this.debugBox);

    const attackRadiusPx = PLAYER_STATS.attackRadius * TILE_SIZE * this.scale;
    this.debugAttackRadius = new Graphics();
    this.debugAttackRadius.circle(this.hitboxW * this.scale / 2, this.hitboxH * this.scale / 2, attackRadiusPx);
    this.debugAttackRadius.stroke({ color: 0xff4444, width: 1, alpha: 0.5 });
    stage.addChild(this.debugAttackRadius);
    debugRuntime.register(this.debugAttackRadius);

    this.healthBar = new Graphics();
    this.healthBar.visible = false;
    stage.addChild(this.healthBar);

    this.rollCooldownBar = new Graphics();
    this.rollCooldownBar.visible = false;
    stage.addChild(this.rollCooldownBar);

    const initState = gameStore.getState();
    this.lastHealth = initState.health;
    this.camera.follow(
      initState.playerPosition.x + this.hitboxW / 2,
      initState.playerPosition.y + this.hitboxH / 2,
    );
    this.syncSpritePosition(initState.playerPosition.x, initState.playerPosition.y);
  }

  /**
   * Re-applies the world zoom after a viewport change.
   *
   * The scale is baked into the sprite transform, the hitbox pixel offsets, and the
   * debug geometry, all of which are computed once in the constructor — so a resize
   * needs them recomputed or the player renders at the previous zoom.
   */
  setScale(scale: number) {
    if (scale === this.scale) return;
    this.scale = scale;
    this.hitboxOffsetX = PLAYER_STATS.hitboxOffsetX * scale;
    this.hitboxOffsetY = PLAYER_STATS.hitboxOffsetY * scale;
    // Preserve facing: the sprite's x-scale encodes the LEFT mirror.
    this.sprite.scale.set(scale);
    this.sprite.scale.x = this.currentDir === Direction.LEFT ? -scale : scale;

    if (this.debugBox) {
      this.debugBox.clear();
      this.debugBox.rect(0, 0, this.hitboxW * scale, this.hitboxH * scale).stroke({ color: 0xff0000, width: 1 });
    }

    if (this.debugAttackRadius) {
      const attackRadiusPx = PLAYER_STATS.attackRadius * TILE_SIZE * scale;
      this.debugAttackRadius.clear();
      this.debugAttackRadius.circle(this.hitboxW * scale / 2, this.hitboxH * scale / 2, attackRadiusPx);
      this.debugAttackRadius.stroke({ color: 0xff4444, width: 1, alpha: 0.5 });
    }

    const pos = gameStore.getState().playerPosition;
    this.syncSpritePosition(pos.x, pos.y);
  }

  setAttacking(attacking: boolean) {
    this.isAttacking = attacking;
  }

  setVisible(visible: boolean) {
    this.sprite.visible = visible;
    this.healthBar.visible = false;
    this.rollCooldownBar.visible = false;
  }

  update(dt: number, extraColliders?: { x: number; y: number; width: number; height: number }[]) {
    const state = gameStore.getState();

    if (state.health !== this.lastHealth) {
      this.healthBarTimer = HEALTH_BAR_VISIBLE_DURATION;
    }
    this.lastHealth = state.health;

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
      if (movement.y > 0) this.currentDir = Direction.DOWN;
      else if (movement.y < 0) this.currentDir = Direction.UP;
      else if (movement.x < 0) this.currentDir = Direction.LEFT;
      else if (movement.x > 0) this.currentDir = Direction.RIGHT;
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
      x: state.playerPosition.x,
      y: state.playerPosition.y,
      width: this.hitboxW,
      height: this.hitboxH,
    };

    const currentChunk = this.mapSystem.getChunk(state.currentMap);
    // Broadphase: only the tiles the swept player box can reach this frame, padded a
    // tile so a fast step never tunnels past a wall.
    const tileColliders = currentChunk
      ? this.mapSystem.getCollidersInRect(
          currentChunk,
          Math.min(playerBox.x, playerBox.x + velocity.x) - TILE_SIZE,
          Math.min(playerBox.y, playerBox.y + velocity.y) - TILE_SIZE,
          this.hitboxW + Math.abs(velocity.x) + TILE_SIZE * 2,
          this.hitboxH + Math.abs(velocity.y) + TILE_SIZE * 2,
          this.tileColliderBuf,
        )
      : [];
    const entityColliders = this.interactableSystem ? this.interactableSystem.getColliders() : [];
    let allExtra = extraColliders ? entityColliders.concat(extraColliders) : entityColliders;
    // Enemies block the roll but not a walk, so they're only appended while rolling —
    // walking through an enemy stays as-is.
    if (this.rolling) allExtra = allExtra.concat(this.enemyColliders());
    const resolved = Physics.resolveCollision(playerBox, velocity, tileColliders, allExtra);

    if (resolved.x !== 0 || resolved.y !== 0) {
      state.updatePosition({
        x: state.playerPosition.x + resolved.x,
        y: state.playerPosition.y + resolved.y,
      });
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
        this.soundSystem.playAt(PLAYER_WALK_SOUND, state.playerPosition.x, state.playerPosition.y);
      }
    } else {
      this.walkSoundTimer = 0;
    }

    // Left-facing art is the right-facing sheet mirrored below, so both share a row.
    const lookupDir = this.currentDir === Direction.LEFT ? Direction.RIGHT : this.currentDir;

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

    this.sprite.scale.x = this.currentDir === Direction.LEFT ? -this.scale : this.scale;
    this.sprite.anchor.x = this.currentDir === Direction.LEFT ? 1 : 0;

    const camTargetX = state.playerPosition.x + this.hitboxW / 2;
    const camTargetY = state.playerPosition.y + this.hitboxH / 2;
    if (SMOOTH_CAMERA) {
      this.camera.followSmooth(camTargetX, camTargetY, dt);
    } else {
      this.camera.follow(camTargetX, camTargetY);
    }
    this.syncSpritePosition(state.playerPosition.x, state.playerPosition.y);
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
    const pos = gameStore.getState().playerPosition;
    this.dustSystem?.spawn(pos.x + this.hitboxW / 2, pos.y + this.hitboxH);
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
    const pos = gameStore.getState().playerPosition;
    const tileX = Math.floor(pos.x / TILE_SIZE);
    const tileY = Math.floor(pos.y / TILE_SIZE);

    if (isMoving) {
      if (tileX !== this.debugLastTileX || tileY !== this.debugLastTileY || this.currentDir !== this.debugLastDir) {
        console.log(`[DEBUG] player pos: (${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}) tile:(${tileX},${tileY}) facing:${this.currentDir}`);
        this.debugLastTileX = tileX;
        this.debugLastTileY = tileY;
        this.debugLastDir = this.currentDir;
      }
    } else if (this.debugWasMoving) {
      console.log(`[DEBUG] player stopped at tile:(${tileX},${tileY})`);
    }
    this.debugWasMoving = isMoving;
  }

  private syncSpritePosition(worldX: number, worldY: number) {
    const screenPos = this.camera.worldToScreen(worldX, worldY);
    this.sprite.x = screenPos.x * this.scale - this.hitboxOffsetX;
    this.sprite.y = screenPos.y * this.scale - this.hitboxOffsetY;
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

    const barW = this.hitboxW * this.scale;
    const barH = ROLL_COOLDOWN_BAR_HEIGHT;
    const fillFraction = 1 - this.rollCooldownTimer / PLAYER_ROLL_COOLDOWN;
    const fillW = barW * fillFraction;

    this.rollCooldownBar.clear();
    this.rollCooldownBar.rect(0, 0, barW, barH).fill({ color: ROLL_COOLDOWN_BAR_COLORS.background });
    if (fillW > 0) {
      this.rollCooldownBar.rect(0, 0, fillW, barH).fill({ color: ROLL_COOLDOWN_BAR_COLORS.fill });
    }
    this.rollCooldownBar.rect(0, 0, barW, barH).stroke({ color: ROLL_COOLDOWN_BAR_COLORS.border, width: 1 });
    this.rollCooldownBar.x = screenX;
    // Sits just above the health-bar slot so the two never overlap when both show.
    this.rollCooldownBar.y = screenY - barH - HEALTH_BAR_GAP - HEALTH_BAR_HEIGHT - HEALTH_BAR_GAP;
  }

  private drawPlayerHealthBar(screenX: number, screenY: number) {
    const barW = this.hitboxW * this.scale;
    const barH = HEALTH_BAR_HEIGHT;
    const state = gameStore.getState();
    const healthFraction = Math.max(0, state.health / state.maxHealth);
    const fillW = barW * healthFraction;

    this.healthBar.clear();
    this.healthBar.rect(0, 0, barW, barH).fill({ color: HEALTH_BAR_COLORS.background });
    if (fillW > 0) {
      this.healthBar.rect(0, 0, fillW, barH).fill({ color: HEALTH_BAR_COLORS.fill });
    }
    this.healthBar.rect(0, 0, barW, barH).stroke({ color: HEALTH_BAR_COLORS.border, width: 1 });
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
