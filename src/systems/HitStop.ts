/**
 * HitStop — the few frames the simulation freezes when the player is hit, for weight.
 *
 * A hit that only subtracts a number reads as a bookkeeping event. Stopping the world for
 * ~55ms while the camera keeps shaking is what makes it read as an impact — and the shake is
 * the load-bearing half of that. A *fully* frozen screen is indistinguishable from a stutter,
 * which is why `index.ts` keeps `camera.updateShake` running through the freeze and skips
 * only the systems that advance the world.
 *
 * Deliberately a countdown and nothing more: no time-scale, no easing curve, no queue. Two
 * hits landing together re-arm the same countdown rather than adding to it (`trigger` assigns,
 * it never accumulates), so a crowd of zombies can't stall the game into a slideshow.
 *
 * **Triggered from `PlayerSystem`'s health-drop check**, alongside the red hit flash, rather than
 * from `EnemySystem.damagePlayer`. That check is the one place every source of incoming damage
 * converges — enemy abilities go through `damagePlayer`, but barbwire (`PlacingSystem`) and
 * explosions (`ThrowableSystem`) write to the store directly — so nothing that hurts the
 * player can ship without the freeze.
 *
 * Incoming damage only. The player's own attacks landing on an enemy are not hit-stopped.
 */

/**
 * Seconds the world holds still. Short end of the usual 30–80ms range: this is a fast game
 * with no attack commitment, and a longer freeze starts to feel like input lag rather than
 * impact. This is the number to turn if the hit wants more weight.
 */
export const HIT_STOP_DURATION = 0.055;

class HitStopController {
  private remaining = 0;

  /**
   * Starts (or restarts) the freeze. Assignment, not addition — overlapping hits must not
   * stack into a long stall, and the cap is therefore `HIT_STOP_DURATION` by construction.
   */
  trigger() {
    this.remaining = HIT_STOP_DURATION;
  }

  /**
   * Bills `dt` against the freeze and reports whether this frame should be frozen.
   *
   * Called once per frame at the top of the live-gameplay branch. The frozen frames cannot
   * accumulate into one giant `dt` when the freeze ends, because the loop advances `lastTime`
   * every frame regardless of which branch it takes — each frozen frame's elapsed time is
   * spent here and never handed to a system afterwards.
   */
  consume(dt: number): boolean {
    if (this.remaining <= 0) return false;
    this.remaining -= dt;
    return true;
  }

  /**
   * Ends any freeze in progress. Called from the loop's "not live gameplay" choke point, so a
   * freeze can never survive a pause, a death, a menu, or a map transition and thaw into a
   * frame the player has already moved on from.
   */
  clear() {
    this.remaining = 0;
  }
}

/** Shared instance — the freeze is global to the simulation, so there is only ever one. */
export const hitStop = new HitStopController();
