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
import { Input } from '../components/Input';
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
    PLAYER_STATS,
    PLAYER_WALK_SOUND,
    PLAYER_WALK_SOUND_INTERVAL,
} from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AnimationSystem, FRAME_DURATION } from './AnimationSystem';
import { InteractableSystem } from './InteractableSystem';
import { MapSystem } from './MapSystem';
import { SoundSystem } from './SoundSystem';

/** Default player animation set, used when no armor sprite sheet is equipped. */
const DEFAULT_PLAYER_SPRITE_SHEET = '/sprites/entities/player/default/';

/** Pixel height of the floating health bar and its gap above the sprite. */
const HEALTH_BAR_HEIGHT = 4;
const HEALTH_BAR_GAP = 2;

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
  private walkSoundTimer = 0;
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

  getFacingDirection(): Direction {
    return this.currentDir;
  }

  async init(stage: Container) {
    await this.animationSystem.load('idle', `${DEFAULT_PLAYER_SPRITE_SHEET}idle.json`);
    await this.animationSystem.load('run', `${DEFAULT_PLAYER_SPRITE_SHEET}run.json`);
    await this.animationSystem.load('attack', `${DEFAULT_PLAYER_SPRITE_SHEET}attack.json`);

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

    const initState = gameStore.getState();
    this.lastHealth = initState.health;
    this.camera.follow(
      initState.playerPosition.x + this.hitboxW / 2,
      initState.playerPosition.y + this.hitboxH / 2,
    );
    this.syncSpritePosition(initState.playerPosition.x, initState.playerPosition.y);
  }

  setAttacking(attacking: boolean) {
    this.isAttacking = attacking;
  }

  setVisible(visible: boolean) {
    this.sprite.visible = visible;
    this.healthBar.visible = false;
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

    const velocity = {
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
    const allExtra = extraColliders ? entityColliders.concat(extraColliders) : entityColliders;
    const resolved = Physics.resolveCollision(playerBox, velocity, tileColliders, allExtra);

    if (resolved.x !== 0 || resolved.y !== 0) {
      state.updatePosition({
        x: state.playerPosition.x + resolved.x,
        y: state.playerPosition.y + resolved.y,
      });
    }

    // Vertical input wins over horizontal, so a diagonal press keeps the up/down pose.
    if (movement.x !== 0 || movement.y !== 0) {
      if (movement.y > 0) this.currentDir = Direction.DOWN;
      else if (movement.y < 0) this.currentDir = Direction.UP;
      else if (movement.x < 0) this.currentDir = Direction.LEFT;
      else if (movement.x > 0) this.currentDir = Direction.RIGHT;
    }

    const isMoving = resolved.x !== 0 || resolved.y !== 0;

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
    if (this.isAttacking && !isMoving) {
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
    ]).then(() => {
      this.loadingArmorSheet = false;
    });
  }
}
