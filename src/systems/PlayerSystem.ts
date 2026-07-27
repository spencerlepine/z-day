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
import { Physics } from '../components/Physics';
import { DEBUG_MODE, SMOOTH_CAMERA, TILE_SIZE } from '../constants';
import { ITEM_REGISTRY } from '../entities/ItemRegistry';
import { PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AnimationSystem } from './AnimationSystem';
import { InteractableSystem } from './InteractableSystem';
import { MapSystem } from './MapSystem';
import { SoundSystem } from './SoundSystem';

type Direction = 'down' | 'up' | 'left' | 'right';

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
  private currentDir: Direction = 'down';
  private hitboxW = 0;
  private hitboxH = 0;
  private hitboxOffsetX = 0;
  private hitboxOffsetY = 0;
  private isAttacking = false;
  private interactableSystem: InteractableSystem | null = null;
  private currentArmorSpriteSheet: string | null = null;
  private loadingArmorSheet = false;
  private soundSystem: SoundSystem;
  private walkSoundTimer = 0;
  private static WALK_SOUND = '/sfx/misc/footstep-stone.wav';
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
    await this.animationSystem.load('idle', '/sprites/entities/player/default/idle.json');
    await this.animationSystem.load('run', '/sprites/entities/player/default/run.json');
    await this.animationSystem.load('attack', '/sprites/entities/player/default/attack.json');

    // Character body within 24x24 frame: x=6..17, y=8..23 (measured from pixel data).
    // Height is inset 1px top+bottom so it's < tileSize (16) — otherwise a 16px-tall
    // hitbox needs pixel-perfect grid alignment to pass through a 1-tile-tall gap.
    this.hitboxW = 12;
    this.hitboxH = 14;
    this.hitboxOffsetX = 6 * this.scale;
    this.hitboxOffsetY = 9 * this.scale;

    const initialTexture = this.animationSystem.getSet('idle')!.textures['idle_down_0'];
    this.sprite = new Sprite(initialTexture);
    this.sprite.scale.set(this.scale);
    stage.addChild(this.sprite);

    if (DEBUG_MODE) {
      this.debugBox = new Graphics();
      this.debugBox.rect(0, 0, this.hitboxW * this.scale, this.hitboxH * this.scale).stroke({ color: 0xff0000, width: 1 });
      stage.addChild(this.debugBox);

      const attackRadiusPx = PLAYER_STATS.attackRadius * TILE_SIZE * this.scale;
      this.debugAttackRadius = new Graphics();
      this.debugAttackRadius.circle(this.hitboxW * this.scale / 2, this.hitboxH * this.scale / 2, attackRadiusPx);
      this.debugAttackRadius.stroke({ color: 0xff4444, width: 1, alpha: 0.5 });
      stage.addChild(this.debugAttackRadius);
    }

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
      this.healthBarTimer = 0.5;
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
      x: movement.x * state.getPlayerSpeed(),
      y: movement.y * state.getPlayerSpeed(),
    };

    const playerBox = {
      x: state.playerPosition.x,
      y: state.playerPosition.y,
      width: this.hitboxW,
      height: this.hitboxH,
    };

    const currentChunk = this.mapSystem.getChunk(state.currentMap);
    const tileColliders = currentChunk ? this.mapSystem.getColliders(currentChunk) : [];
    const entityColliders = this.interactableSystem ? this.interactableSystem.getColliders() : [];
    const allExtra = extraColliders ? entityColliders.concat(extraColliders) : entityColliders;
    const resolved = Physics.resolveCollision(playerBox, velocity, tileColliders, allExtra);

    if (resolved.x !== 0 || resolved.y !== 0) {
      state.updatePosition({
        x: state.playerPosition.x + resolved.x,
        y: state.playerPosition.y + resolved.y,
      });
    }

    if (movement.x !== 0 || movement.y !== 0) {
      if (movement.y > 0) this.currentDir = 'down';
      else if (movement.y < 0) this.currentDir = 'up';
      else if (movement.x < 0) this.currentDir = 'left';
      else if (movement.x > 0) this.currentDir = 'right';
    }

    const isMoving = resolved.x !== 0 || resolved.y !== 0;

    if (DEBUG_MODE) this.logDebugMovement(isMoving);

    if (isMoving) {
      this.walkSoundTimer -= dt;
      if (this.walkSoundTimer <= 0) {
        this.walkSoundTimer = 0.4;
        this.soundSystem.playAt(PlayerSystem.WALK_SOUND, state.playerPosition.x, state.playerPosition.y);
      }
    } else {
      this.walkSoundTimer = 0;
    }

    const lookupDir = this.currentDir === 'left' ? 'right' : this.currentDir;

    let animKey: string;
    if (this.isAttacking && !isMoving) {
      animKey = `attack_${lookupDir}`;
    } else if (isMoving) {
      animKey = `run_${lookupDir}`;
    } else {
      animKey = `idle_${lookupDir}`;
    }

    this.animationSystem.play('player', animKey);
    const tex = this.animationSystem.update('player', dt);
    if (tex) this.sprite.texture = tex;

    this.sprite.scale.x = this.currentDir === 'left' ? -this.scale : this.scale;
    this.sprite.anchor.x = this.currentDir === 'left' ? 1 : 0;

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
    const barH = 4;
    const state = gameStore.getState();
    const pct = Math.max(0, state.health / state.maxHealth);
    const fillW = barW * pct;

    this.healthBar.clear();
    this.healthBar.rect(0, 0, barW, barH).fill({ color: 0x555555 });
    if (fillW > 0) {
      this.healthBar.rect(0, 0, fillW, barH).fill({ color: 0xdd2222 });
    }
    this.healthBar.rect(0, 0, barW, barH).stroke({ color: 0x888888, width: 1 });
    this.healthBar.x = screenX;
    this.healthBar.y = screenY - barH - 2;
  }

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

    const basePath = targetSheet ?? '/sprites/entities/player/default/';
    Promise.all([
      this.animationSystem.load('idle', `${basePath}idle.json`),
      this.animationSystem.load('run', `${basePath}run.json`),
      this.animationSystem.load('attack', `${basePath}attack.json`),
    ]).then(() => {
      this.loadingArmorSheet = false;
    });
  }
}
