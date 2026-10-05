/**
 * DeathAnimationSystem — plays an entity's death throes after the entity is gone.
 *
 * **The corpse is a detached sprite, not a dying entity.** That is the load-bearing decision
 * here. The alternative — keeping the dead enemy in `EnemySystem.enemies` in a `DYING` state —
 * would mean every AI, targeting, collision, loot, wave-count and line-of-sight path had to
 * learn to skip it, and any one of them forgetting would leave the player fighting a corpse.
 * Instead `killEnemy` hands the entity's *last* facing, position and depth to this system and
 * removes the entity outright: the hitbox is gone, the loot has dropped, and what remains is
 * purely a picture. Which is why this lives in `feedback/` — it is telling the player something
 * happened, never a game rule.
 *
 * Each particle plays **once** and then removes itself. `AnimationSystem` loops, so the frame
 * count is read from the atlas up front and the elapsed time is what ends the animation, not the
 * frame index wrapping.
 *
 * Layering: this reaches down into `render/` for `AnimationSystem` and across into `entities/`
 * for the sheet declarations, which is data. It imports no sibling system.
 */
import { Container, Sprite, Texture } from 'pixi.js';
import { AnimationSystem, FRAME_DURATION } from '../render/AnimationSystem';
import {
  DeathAnimationDef,
  DeathAnimationSet,
  resolveDeathAnimation,
} from '../../entities/DeathAnimation';
import {
  Direction, animationRow, facingFromVelocity, isLeftFacing, vectorFromDirection,
} from '../../entities/Direction';
import { DEER_TYPES } from '../../entities/actors/DeerTypes';
import { ENEMY_TYPES } from '../../entities/actors/EnemyTypes';
import { PLAYER_DEATH_ANIMATIONS } from '../../entities/actors/PlayerConfig';
import type { Entity } from '../../entities/Entity';

interface Corpse {
  /** AnimationSystem state key. Unique per death and never reused, so it must be `reset`. */
  id: string;
  sprite: Sprite;
  /** Seconds elapsed, against `duration` — the whole sequence played exactly once. */
  timer: number;
  duration: number;
  frameDuration: number;
}

export class DeathAnimationSystem {
  private animationSystem: AnimationSystem;
  private container: Container;
  private corpses: Corpse[] = [];
  private nextId = 0;
  /** Frame count per atlas+animation, read once at load so playback can stop after one pass. */
  private frameCounts = new Map<string, number>();

  constructor(animationSystem: AnimationSystem, container: Container) {
    this.animationSystem = animationSystem;
    this.container = container;
  }

  /**
   * Loads every distinct death sheet declared anywhere in the game.
   *
   * Driven off `ENEMY_TYPES`, `DEER_TYPES` and the player's own set rather than a hand-written list — the same
   * arrangement `EnemySystem.init` uses — so pointing a new type at its own sheet needs no change
   * here. Distinct atlases are deduped by path, which is also the `AnimationSystem` set name, so
   * the twenty types sharing the placeholder cost one load.
   *
   * A missing sheet is non-fatal: the death simply isn't drawn, exactly as it wasn't before this
   * system existed.
   */
  async init() {
    const sets: DeathAnimationSet[] = [PLAYER_DEATH_ANIMATIONS];
    for (const def of Object.values(ENEMY_TYPES)) {
      if (def.deathAnimations) sets.push(def.deathAnimations);
    }
    for (const def of Object.values(DEER_TYPES)) sets.push(def.deathAnimations);

    const defs = new Map<string, DeathAnimationDef>();
    for (const set of sets) {
      // A tier is optional, so the values can include `undefined`.
      for (const def of Object.values(set)) if (def) defs.set(def.atlas, def);
    }

    await Promise.all([...defs.values()].map(async (def) => {
      try {
        await this.animationSystem.load(def.atlas, def.atlas);
        const set = this.animationSystem.getSet(def.atlas);
        // Every row has the same column count, so any one of them gives the sequence length.
        const frames = set?.frameCounts[`${def.animation}_${Direction.DOWN}`] ?? 0;
        if (frames > 0) this.frameCounts.set(def.atlas, frames);
      } catch {
        /* purely cosmetic — a missing death sheet just means no death animation */
      }
    }));
  }

  /**
   * Spawns the corpse animation for an entity that has just reached zero health.
   *
   * Call this **while the entity is still intact but already doomed** — it reads the position,
   * facing and hitbox it needs and copies them, so the caller is free to tear the entity down
   * immediately afterwards. A no-op for an entity that declares no `deathAnimations`, which is
   * what keeps the dog and the rodents vanishing as before.
   */
  play(entity: Entity) {
    const set = entity.deathAnimations;
    if (!set) return;

    const def = resolveDeathAnimation(set, entity.deathAnimationKind);
    const frames = this.frameCounts.get(def.atlas);
    if (frames === undefined) return;

    const atlas = this.animationSystem.getSet(def.atlas);
    // An eight-way type dying on a diagonal against a four-way death sheet (the placeholder) falls
    // back to the four-way facing it would have had, rather than an invisible corpse.
    const heading = vectorFromDirection(entity.direction);
    const facing = atlas?.frameCounts[`${def.animation}_${animationRow(entity.direction)}`]
      ? entity.direction
      : facingFromVelocity(heading.x, heading.y);
    const animation = `${def.animation}_${animationRow(facing)}`;
    const textures = atlas?.textures;
    const sprite = new Sprite(textures?.[`${animation}_0`] ?? Texture.EMPTY);

    // Anchored bottom-centre (or on its declared ground row), so a death sheet whose cells are a different size from the
    // entity's walk sheet still lands on the same feet. That also makes the left-facing mirror a
    // bare `scale.x = -1`: `applyDirectionalMirror` flips the anchor instead, which only works
    // for the top-left anchoring every live entity sprite uses.
    sprite.anchor.set(0.5, def.groundRowPx === undefined ? 1 : def.groundRowPx / sprite.texture.height);
    sprite.x = entity.centerX;
    sprite.y = entity.y + entity.hitboxH;
    sprite.scale.x = isLeftFacing(facing) ? -1 : 1;
    // Computed rather than copied from `entity.sprite.zIndex`: the player's sprite is positioned
    // in screen space and never gets a depth key, and this is the same feet-based quantity
    // `Entity.syncSpriteToPosition` uses. +1 so the corpse draws over the blood under it.
    sprite.zIndex = entity.y + entity.hitboxH + 1;
    this.container.addChild(sprite);

    const id = `death_${this.nextId++}`;
    this.animationSystem.play(id, animation, def.atlas);

    const frameDuration = def.frameDuration ?? FRAME_DURATION;
    this.corpses.push({ id, sprite, timer: 0, duration: frames * frameDuration, frameDuration });
  }

  /** Advances every corpse and removes those that have played their last frame. */
  update(dt: number) {
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      const corpse = this.corpses[i];
      corpse.timer += dt;

      if (corpse.timer >= corpse.duration) {
        this.remove(i);
        continue;
      }

      const tex = this.animationSystem.update(corpse.id, dt, corpse.frameDuration);
      if (tex) corpse.sprite.texture = tex;
    }
  }

  clearAll() {
    for (let i = this.corpses.length - 1; i >= 0; i--) this.remove(i);
  }

  private remove(index: number) {
    const corpse = this.corpses[index];
    corpse.sprite.removeFromParent();
    // Ids are unique and never reused, so a missed reset leaks one animation state per death.
    this.animationSystem.reset(corpse.id);
    this.corpses.splice(index, 1);
  }
}
