/**
 * Camera — viewport offset calculations and frustum culling.
 *
 * Centers the viewport on a target world position (player).
 * follow() snaps instantly; followSmooth() eases toward the target with a short
 * catch-up lag (used for the gameplay camera when SMOOTH_CAMERA is enabled).
 * worldToScreen() converts world coordinates to screen-relative for rendering.
 * isVisible() performs frustum culling — returns whether a rect is within the viewport.
 */
import {
  CAMERA_FOLLOW_SPEED,
  CAMERA_MAX_LAG,
  CAMERA_SHAKE_INTENSITY,
  CAMERA_SHAKE_DURATION,
  CAMERA_SHAKE_MAX_DISTANCE,
  screenShakeEnabled,
} from '../constants';
import { player } from '../entities/actors/Player';
import { cosmeticRandom } from '../Rng';

export class Camera {
  x = 0;
  y = 0;
  viewportWidth: number;
  viewportHeight: number;

  /** Set by `glide`: easing the whole way to the target, with the max-lag clamp off. */
  private gliding = false;
  /**
   * World units the camera centres away from its target — a lean toward where the player is
   * aiming (`setLead`). Zero except on a mounted gun.
   */
  private leadX = 0;
  private leadY = 0;

  private shakeTimeRemaining = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;

  constructor(viewportWidth: number, viewportHeight: number) {
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
  }

  follow(targetX: number, targetY: number) {
    this.x = targetX + this.leadX - this.viewportWidth / 2;
    this.y = targetY + this.leadY - this.viewportHeight / 2;
  }

  /**
   * Centres the camera this far off its target from now on (0, 0 to stop). The follow eases the
   * change in like any other target move; a caller making a sudden one pairs it with `glide`.
   * The caller keeps it small enough that the target stays on screen.
   */
  setLead(x: number, y: number) {
    this.leadX = x;
    this.leadY = y;
  }

  /**
   * Eases the camera toward centering on the target instead of snapping.
   * Uses frame-rate-independent exponential decay so the feel is identical at any
   * FPS, then clamps the residual offset to CAMERA_MAX_LAG so the player can never
   * drift out of view no matter how fast they move or how low the framerate drops.
   */
  followSmooth(targetX: number, targetY: number, dt: number) {
    const destX = targetX + this.leadX - this.viewportWidth / 2;
    const destY = targetY + this.leadY - this.viewportHeight / 2;

    // t → 1 as dt grows; equivalent to lerping by a fixed fraction each frame but
    // corrected for variable dt. Guard against a non-finite/negative dt.
    const t = 1 - Math.exp(-CAMERA_FOLLOW_SPEED * Math.max(0, dt));
    this.x += (destX - this.x) * t;
    this.y += (destY - this.y) * t;

    // Hard clamp: never let the camera trail the target by more than the max lag.
    const dx = destX - this.x;
    const dy = destY - this.y;
    if (this.gliding) {
      // A glide runs unclamped until it is back within the max lag, where the clamp below can
      // resume without moving anything — so walking off straight after never leaves it unclamped.
      if (Math.abs(dx) <= CAMERA_MAX_LAG && Math.abs(dy) <= CAMERA_MAX_LAG) this.gliding = false;
      return;
    }
    if (dx > CAMERA_MAX_LAG) this.x = destX - CAMERA_MAX_LAG;
    else if (dx < -CAMERA_MAX_LAG) this.x = destX + CAMERA_MAX_LAG;
    if (dy > CAMERA_MAX_LAG) this.y = destY - CAMERA_MAX_LAG;
    else if (dy < -CAMERA_MAX_LAG) this.y = destY + CAMERA_MAX_LAG;
  }

  /**
   * For a deliberate jump of the target — the player snapping onto a mounted gun, or stepping off
   * it: the next `followSmooth` calls ease the camera the whole way there at the usual rate,
   * instead of the max-lag clamp yanking it to within `CAMERA_MAX_LAG` on the first frame. Only for
   * short jumps; a long one would leave the player off-screen while the camera catches up.
   */
  glide() {
    this.gliding = true;
  }

  /**
   * Trigger a camera shake at full strength, regardless of where the player is.
   * Reserve this for events that are about the player rather than about a place;
   * anything that happens *somewhere* in the world should use `shakeAt`.
   */
  shake(intensity: number = CAMERA_SHAKE_INTENSITY, duration: number = CAMERA_SHAKE_DURATION) {
    if (!screenShakeEnabled) return;
    this.applyShake(intensity, duration);
  }

  /**
   * Trigger a shake for something that happened at a world position — an explosion, a
   * boss's ground smash. Intensity falls off linearly with the player's distance from
   * the source and is fully suppressed past `CAMERA_SHAKE_MAX_DISTANCE`, the same way
   * `SoundSystem.playAt` suppresses a sound you're too far away to hear. `intensity` is
   * therefore the *maximum* — a hit at the player's feet — never exceeded.
   */
  shakeAt(
    worldX: number,
    worldY: number,
    intensity: number = CAMERA_SHAKE_INTENSITY,
    duration: number = CAMERA_SHAKE_DURATION,
  ) {
    if (!screenShakeEnabled) return;
    const dx = player.centerX - worldX;
    const dy = player.centerY - worldY;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist >= CAMERA_SHAKE_MAX_DISTANCE) return;
    this.applyShake(intensity * (1 - dist / CAMERA_SHAKE_MAX_DISTANCE), duration);
  }

  /**
   * Shakes deliberately do **not** stack: two grenades landing together shake as hard as
   * the nearer one alone, not twice as hard. A new shake restarts the effect only if it
   * is at least as strong as what the current one has left to give, so a closer/bigger
   * blast takes over mid-shake while a distant one can't cut a violent shake short.
   */
  private applyShake(intensity: number, duration: number) {
    if (intensity <= 0) return;
    if (this.shakeTimeRemaining > 0) {
      const remaining = this.shakeIntensity * (this.shakeTimeRemaining / this.shakeDuration);
      if (intensity < remaining) return;
    }
    this.shakeIntensity = intensity;
    this.shakeDuration = duration;
    this.shakeTimeRemaining = duration;
  }

  /**
   * Call once per frame AFTER follow/followSmooth. Applies a random displacement
   * that decays linearly over the shake duration, then snaps back to zero.
   */
  updateShake(dt: number) {
    if (this.shakeTimeRemaining <= 0) return;
    this.shakeTimeRemaining -= dt;
    if (this.shakeTimeRemaining <= 0) {
      this.shakeTimeRemaining = 0;
      return;
    }
    const progress = this.shakeTimeRemaining / this.shakeDuration;
    const magnitude = this.shakeIntensity * progress;
    this.x += (cosmeticRandom() * 2 - 1) * magnitude;
    this.y += (cosmeticRandom() * 2 - 1) * magnitude;
  }

  worldToScreen(worldX: number, worldY: number): { x: number; y: number } {
    return {
      x: worldX - this.x,
      y: worldY - this.y,
    };
  }

  isVisible(worldX: number, worldY: number, width: number, height: number): boolean {
    return (
      worldX + width > this.x &&
      worldX < this.x + this.viewportWidth &&
      worldY + height > this.y &&
      worldY < this.y + this.viewportHeight
    );
  }
}
