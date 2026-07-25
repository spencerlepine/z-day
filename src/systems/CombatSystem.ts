/**
 * CombatSystem — player attack execution, damage resolution, and death handling.
 *
 * Attack: radius-based AoE centered on player. Hits all non-spawning enemies within range.
 * Damage uses the equipped weapon's attackStat (or base player damage if unarmed).
 * Killed enemies are removed and their loot table is rolled via ItemSystem.
 *
 * Death: when player health reaches 0, drops all droppable inventory items on the ground,
 * respawns at the current chunk's spawn point, and restores full health.
 */
import { Input } from '../components/Input';
import { TILE_SIZE } from '../constants';
import { PLAYER_SOUNDS, PLAYER_STATS } from '../entities/PlayerConfig';
import { gameStore } from '../state/gameStore';
import { AnimationSystem } from './AnimationSystem';
import { EnemySystem } from './EnemySystem';
import { ItemSystem } from './ItemSystem';
import { MapSystem } from './MapSystem';
import { SoundSystem } from './SoundSystem';

export class CombatSystem {
  private input: Input;
  private soundSystem: SoundSystem;
  private enemySystem: EnemySystem;
  private animationSystem: AnimationSystem;
  private itemSystem: ItemSystem;
  private mapSystem: MapSystem;
  private attackCooldownTimer = 0;
  private isAttacking = false;
  private attackAnimTimer = 0;
  private onPlayerDeath: () => void;

  constructor(
    input: Input,
    soundSystem: SoundSystem,
    enemySystem: EnemySystem,
    animationSystem: AnimationSystem,
    itemSystem: ItemSystem,
    mapSystem: MapSystem,
    onPlayerDeath: () => void,
  ) {
    this.input = input;
    this.soundSystem = soundSystem;
    this.enemySystem = enemySystem;
    this.animationSystem = animationSystem;
    this.itemSystem = itemSystem;
    this.mapSystem = mapSystem;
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
    this.attackCooldownTimer = PLAYER_STATS.attackCooldown;
    this.soundSystem.play(PLAYER_SOUNDS.attackSound);

    const state = gameStore.getState();
    const playerCX = state.playerPosition.x + PLAYER_STATS.hitboxW / 2;
    const playerCY = state.playerPosition.y + PLAYER_STATS.hitboxH / 2;
    const radius = PLAYER_STATS.attackRadius * TILE_SIZE;

    const enemies = this.enemySystem.getEnemies();
    for (let i = enemies.length - 1; i >= 0; i--) {
      const enemy = enemies[i];
      if (enemy.state === 'spawning') continue;
      const dx = enemy.centerX - playerCX;
      const dy = enemy.centerY - playerCY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= radius) {
        const dead = enemy.takeDamage(state.getEquippedDamage());
        this.soundSystem.playAt(enemy.typeDef.sounds.hurtSound, enemy.centerX, enemy.centerY);
        if (dead) {
          const killed = this.enemySystem.killEnemy(i);
          this.itemSystem.dropEnemyLoot(killed);
        }
      }
    }
  }

  private handlePlayerDeath() {
    this.itemSystem.dropPlayerItems();
    const state = gameStore.getState();
    const chunk = this.mapSystem.getChunk(state.currentMap);
    const spawnX = chunk ? chunk.spawnX * TILE_SIZE : 96;
    const spawnY = chunk ? chunk.spawnY * TILE_SIZE : 128;
    state.modifyHealth(state.maxHealth);
    state.updatePosition({ x: spawnX, y: spawnY });
    state.resetInventoryDev(); // TODO-TEMP: hard-coded for dev testing
    this.onPlayerDeath();
  }
}
