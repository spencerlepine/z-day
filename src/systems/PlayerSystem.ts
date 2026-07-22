import { Container, Graphics, Sprite } from 'pixi.js';
import { AnimationSystem } from './AnimationSystem';
import { MapSystem } from './MapSystem';
import { Camera } from '../components/Camera';
import { Input } from '../components/Input';
import { Physics } from '../components/Physics';
import { gameStore } from '../state/gameStore';

const PLAYER_SPEED = 3;

type Direction = 'down' | 'up' | 'left' | 'right';

export class PlayerSystem {
  private sprite!: Sprite;
  private debugBox!: Graphics;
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

  constructor(
    animationSystem: AnimationSystem,
    mapSystem: MapSystem,
    camera: Camera,
    input: Input,
    scale: number,
  ) {
    this.animationSystem = animationSystem;
    this.mapSystem = mapSystem;
    this.camera = camera;
    this.input = input;
    this.scale = scale;
  }

  async init(stage: Container) {
    await this.animationSystem.load('idle', '/sprites/16x16-player/idle.json');
    await this.animationSystem.load('run', '/sprites/16x16-player/run.json');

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

    this.debugBox = new Graphics();
    this.debugBox.rect(0, 0, this.hitboxW * this.scale, this.hitboxH * this.scale).stroke({ color: 0xff0000, width: 1 });
    stage.addChild(this.debugBox);

    const initState = gameStore.getState();
    this.camera.follow(
      initState.playerPosition.x + this.hitboxW / 2,
      initState.playerPosition.y + this.hitboxH / 2,
    );
    this.syncSpritePosition(initState.playerPosition.x, initState.playerPosition.y);
  }

  update(dt: number) {
    const state = gameStore.getState();
    const movement = this.input.getMovementVector();

    const velocity = {
      x: movement.x * PLAYER_SPEED,
      y: movement.y * PLAYER_SPEED,
    };

    const playerBox = {
      x: state.playerPosition.x,
      y: state.playerPosition.y,
      width: this.hitboxW,
      height: this.hitboxH,
    };

    const currentChunk = this.mapSystem.getChunk(state.currentMap);
    const colliders = currentChunk ? this.mapSystem.getColliders(currentChunk) : [];
    const resolved = Physics.resolveCollision(playerBox, velocity, colliders);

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
    const prefix = isMoving ? 'run' : 'idle';
    const lookupDir = this.currentDir === 'left' ? 'right' : this.currentDir;
    const animKey = `${prefix}_${lookupDir}`;

    this.animationSystem.play('player', animKey);
    const tex = this.animationSystem.update('player', dt);
    if (tex) this.sprite.texture = tex;

    this.sprite.scale.x = this.currentDir === 'left' ? -this.scale : this.scale;
    this.sprite.anchor.x = this.currentDir === 'left' ? 1 : 0;

    this.camera.follow(
      state.playerPosition.x + this.hitboxW / 2,
      state.playerPosition.y + this.hitboxH / 2,
    );
    this.syncSpritePosition(state.playerPosition.x, state.playerPosition.y);
  }

  private syncSpritePosition(worldX: number, worldY: number) {
    const screenPos = this.camera.worldToScreen(worldX, worldY);
    this.sprite.x = screenPos.x * this.scale - this.hitboxOffsetX;
    this.sprite.y = screenPos.y * this.scale - this.hitboxOffsetY;
    this.debugBox.x = screenPos.x * this.scale;
    this.debugBox.y = screenPos.y * this.scale;
  }
}
