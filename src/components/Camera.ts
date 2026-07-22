/**
 * Camera — viewport offset calculations and frustum culling.
 *
 * Centers the viewport on a target world position (player).
 * worldToScreen() converts world coordinates to screen-relative for rendering.
 * isVisible() performs frustum culling — returns whether a rect is within the viewport.
 */
export class Camera {
  x = 0;
  y = 0;
  viewportWidth: number;
  viewportHeight: number;

  constructor(viewportWidth: number, viewportHeight: number) {
    this.viewportWidth = viewportWidth;
    this.viewportHeight = viewportHeight;
  }

  follow(targetX: number, targetY: number) {
    this.x = targetX - this.viewportWidth / 2;
    this.y = targetY - this.viewportHeight / 2;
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
