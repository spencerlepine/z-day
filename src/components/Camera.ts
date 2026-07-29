/**
 * Camera — viewport offset calculations and frustum culling.
 *
 * Centers the viewport on a target world position (player).
 * follow() snaps instantly; followSmooth() eases toward the target with a short
 * catch-up lag (used for the gameplay camera when SMOOTH_CAMERA is enabled).
 * worldToScreen() converts world coordinates to screen-relative for rendering.
 * isVisible() performs frustum culling — returns whether a rect is within the viewport.
 */
import { CAMERA_FOLLOW_SPEED, CAMERA_MAX_LAG, CAMERA_SHAKE_INTENSITY, CAMERA_SHAKE_DURATION, screenShakeEnabled } from '../constants';

export class Camera {
  x = 0;
  y = 0;
  viewportWidth: number;
  viewportHeight: number;

  private shakeTimeRemaining = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;

  constructor(viewportWidth: number, viewportHeight: number) {
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
  }

  follow(targetX: number, targetY: number) {
    this.x = targetX - this.viewportWidth / 2;
    this.y = targetY - this.viewportHeight / 2;
  }

  /**
   * Eases the camera toward centering on the target instead of snapping.
   * Uses frame-rate-independent exponential decay so the feel is identical at any
   * FPS, then clamps the residual offset to CAMERA_MAX_LAG so the player can never
   * drift out of view no matter how fast they move or how low the framerate drops.
   */
  followSmooth(targetX: number, targetY: number, dt: number) {
    const destX = targetX - this.viewportWidth / 2;
    const destY = targetY - this.viewportHeight / 2;

    // t → 1 as dt grows; equivalent to lerping by a fixed fraction each frame but
    // corrected for variable dt. Guard against a non-finite/negative dt.
    const t = 1 - Math.exp(-CAMERA_FOLLOW_SPEED * Math.max(0, dt));
    this.x += (destX - this.x) * t;
    this.y += (destY - this.y) * t;

    // Hard clamp: never let the camera trail the target by more than the max lag.
    const dx = destX - this.x;
    const dy = destY - this.y;
    if (dx > CAMERA_MAX_LAG) this.x = destX - CAMERA_MAX_LAG;
    else if (dx < -CAMERA_MAX_LAG) this.x = destX + CAMERA_MAX_LAG;
    if (dy > CAMERA_MAX_LAG) this.y = destY - CAMERA_MAX_LAG;
    else if (dy < -CAMERA_MAX_LAG) this.y = destY + CAMERA_MAX_LAG;
  }

  /**
   * Trigger a camera shake. Any system can call this (explosions, boss attacks, etc.).
   * Uses the global defaults from constants.ts; pass overrides for per-event tuning later.
   */
  shake(intensity: number = CAMERA_SHAKE_INTENSITY, duration: number = CAMERA_SHAKE_DURATION) {
    if (!screenShakeEnabled) return;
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
    this.x += (Math.random() * 2 - 1) * magnitude;
    this.y += (Math.random() * 2 - 1) * magnitude;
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
