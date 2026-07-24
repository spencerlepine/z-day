import { Input } from '../components/Input';
import { SoundSystem } from './SoundSystem';
import { EnemySystem } from './EnemySystem';
import { AnimationSystem } from './AnimationSystem';
import { PLAYER_ATTACK, PLAYER_SOUNDS } from '../entities/EnemyTypes';
import { gameStore } from '../state/gameStore';

const TILE_SIZE = 16;

export class CombatSystem {
  private input: Input;
  private soundSystem: SoundSystem;
  private enemySystem: EnemySystem;
  private animationSystem: AnimationSystem;
  private attackCooldownTimer = 0;
  private isAttacking = false;
  private attackAnimTimer = 0;
  private onPlayerDeath: () => void;

  constructor(
    input: Input,
    soundSystem: SoundSystem,
    enemySystem: EnemySystem,
    animationSystem: AnimationSystem,
    onPlayerDeath: () => void,
  ) {
    this.input = input;
    this.soundSystem = soundSystem;
    this.enemySystem = enemySystem;
    this.animationSystem = animationSystem;
    this.onPlayerDeath = onPlayerDeath;
  }

  get playerIsAttacking(): boolean {
    return this.isAttacking;
  }

  update(dt: number) {
    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer -= dt;
    }

    if (this.isAttacking) {
      this.attackAnimTimer += dt;
      const movement = this.input.getMovementVector();
      if (movement.x !== 0 || movement.y !== 0 || this.attackAnimTimer >= 0.36) {
        this.isAttacking = false;
        this.attackAnimTimer = 0;
      }
    }

    if (this.input.isActive('attack') && this.attackCooldownTimer <= 0 && !this.isAttacking) {
      this.performPlayerAttack();
    }

    const state = gameStore.getState();
    if (state.health <= 0) {
      this.handlePlayerDeath();
    }
  }

  private performPlayerAttack() {
    this.isAttacking = true;
    this.attackAnimTimer = 0;
    this.attackCooldownTimer = PLAYER_ATTACK.attackCooldown;
    this.soundSystem.play(PLAYER_SOUNDS.attackSound);

    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + 6;
    const playerCY = state.playerPosition.y + 7;
    const radius = PLAYER_ATTACK.attackRadius * TILE_SIZE;

    const enemies = this.enemySystem.getEnemies();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.state === 'spawning') continue;
      const dx = enemy.centerX - playerCX;
      const dy = enemy.centerY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= radius) {
        const dead = enemy.takeDamage(PLAYER_ATTACK.damage);
        this.soundSystem.play(enemy.typeDef.sounds.hurtSound);
        if (dead) {
          this.enemySystem.killEnemy(i);
        }
      }
    }
  }

  private handlePlayerDeath() {
    console.log('[CombatSystem] Player died — inventory drop placeholder');
    const state = gameStore.getState();
    state.modifyHealth(state.maxHealth);
    state.updatePosition({ x: 96, y: 128 });
    this.onPlayerDeath();
  }
}
