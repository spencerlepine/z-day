/**
 * Player — the player character as a first-class entity.
 *
 * Unlike `Enemy` and `Dog`, the player owns no state of its own. Position and health are
 * **persisted**, so `gameStore` remains their single source of truth and this class is a
 * typed façade over it: every accessor reads through to the store, and `setPosition` /
 * `takeDamage` write through the store's own actions. Nothing is cached, so the store and
 * the entity cannot drift.
 *
 * The point of the façade is `centerX` / `centerY` / `bounds`. Before it existed, twenty-
 * seven separate call sites across the combat, throwable, placing, interactable, dog, and
 * enemy systems each wrote out `gameStore.getState().playerPosition.x + PLAYER_STATS.hitboxW / 2`
 * by hand, which meant the definition of "where the player is" was restated everywhere and
 * could be got subtly wrong in any one of them.
 *
 * Exported as a module singleton, matching `gameStore`, `spriteAtlas`, and `debugRuntime`.
 * There is exactly one player, it holds no configuration, and a singleton avoids threading
 * the same object through ten system constructors that already import the store directly.
 *
 * The sprite is NOT owned here — `PlayerSystem` owns it, because the player is drawn in
 * screen space through the camera at the world zoom scale rather than parented to the world
 * container like every other entity. That's also why `syncSpriteToPosition` is overridden
 * to do nothing here.
 */
import { playerBuffs } from '../traits/Buffs';
import { playerDebuffs } from '../traits/Debuffs';
import { CombatEntity } from '../Entity';
import { PLAYER_DEATH_ANIMATIONS, PLAYER_STAMINA, PLAYER_STATS } from './PlayerConfig';
import { StaminaPool } from '../traits/Stamina';
import { gameStore } from '../../state/gameStore';

class PlayerEntity extends CombatEntity {
  constructor() {
    super('player', 0, 0, PLAYER_STATS, PLAYER_STATS.health);
    // Unlike health, stamina is NOT proxied to the store: it is transient, refills on its own,
    // and a reload starting the player fresh-legged is the intended behaviour.
    this.stamina = new StaminaPool(PLAYER_STAMINA);
    // Points the inherited field at the shared singleton rather than keeping the fresh set the
    // base class made, so `player.buffs` and `playerBuffs` are the same object. The store's stat
    // getters read the singleton (they cannot import this module — it imports them), and a second
    // set would mean the HUD and the multipliers disagreed about what the player has drunk.
    this.buffs = playerBuffs;
    // Same reasoning for the afflictions — see playerDebuffs.
    this.debuffs = playerDebuffs;
    // TODO-HUMAN: add sprite sheet — the player currently dies as a zombie. Point this at a
    // player death folder once the art exists; the wiring needs no change.
    this.deathAnimations = PLAYER_DEATH_ANIMATIONS;
  }

  override get x(): number { return gameStore.getState().playerPosition.x; }
  override set x(value: number) { this.setPosition(value, this.y); }

  override get y(): number { return gameStore.getState().playerPosition.y; }
  override set y(value: number) { this.setPosition(this.x, value); }

  /** One store write per move, rather than one per axis. */
  override setPosition(x: number, y: number): void {
    gameStore.getState().updatePosition({ x, y });
  }

  override get health(): number { return gameStore.getState().health; }
  override set health(value: number) {
    // Routed through modifyHealth as a delta so the store's own clamp to [0, maxHealth]
    // applies. Writing `health` directly would bypass it.
    gameStore.getState().modifyHealth(value - this.health);
  }

  /** Varies with worn equipment, so it is read from the store rather than the stat block. */
  override get maxHealth(): number { return gameStore.getState().maxHealth; }

  /**
   * Applies damage through the store, so the clamp and every store subscriber (HUD, death
   * check) see it. Returns true if this brought the player to zero.
   *
   * Note the asymmetry with `Enemy.takeDamage`: there is no hit flash or floating health
   * bar driven from here — `PlayerSystem` owns the player's bar because it is drawn in
   * screen space, and it shows it by watching the store value change.
   */
  override takeDamage(amount: number): boolean {
    // Must be called by hand: this override replaces the base `takeDamage` rather than
    // extending it, so without this the player could never earn the explosive death.
    this.recordDeathAnimationKind(amount);
    gameStore.getState().modifyHealth(-amount);
    this.hitFlash.trigger();
    return this.isDead;
  }

  /** No-op: PlayerSystem positions the player sprite in screen space via the camera. */
  override syncSpriteToPosition(): void {}
}

/** The single player instance. See the class docblock for why this is a singleton. */
export const player = new PlayerEntity();