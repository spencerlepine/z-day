import { debugRuntime, OBJECT_CULL_RADIUS_TILES } from '../../constants';
import { getColliderCounts, getObjectCounts, getTileCounts } from '../../systems/world/ObjectCulling';
import { UILayer } from '../Layers';

export class DebugHUD {
  private static el: HTMLDivElement | null = null;
  private static frames: number[] = [];
  private static lastUpdate = 0;
  private static hidden = false;

  private static init(): HTMLDivElement {
    if (!this.el) {
      const div = document.createElement('div');
      div.style.cssText = [
        'position:fixed',
        'top:8px',
        'left:8px',
        'min-width:140px',
        'padding:4px 8px',
        'background:rgba(0,0,0,0.8)',
        'border:1px solid #555',
        'color:#fff',
        'font-family:monospace',
        'font-size:10px',
        'line-height:14px',
        'pointer-events:none',
        `z-index:${UILayer.DEBUG}`,
        'white-space:pre',
      ].join(';');
      (document.getElementById('game-container') || document.body).appendChild(div);
      this.el = div;
    }
    return this.el;
  }

  static update(now: number): void {
    if (!debugRuntime.overlayEnabled) {
      // Write the style once on the transition, not every frame — this runs from the
      // game loop before its early-outs, so it is the hottest path in the file.
      if (this.el && !this.hidden) {
        this.el.style.display = 'none';
        this.hidden = true;
      }
      return;
    }
    this.hidden = false;

    this.frames.push(now);
    // Keep only last 1s of frame timestamps
    while (this.frames.length > 0 && this.frames[0] <= now - 1000) {
      this.frames.shift();
    }

    // Update text at ~4Hz
    if (now - this.lastUpdate < 250) return;
    this.lastUpdate = now;

    const div = this.init();
    div.style.display = '';

    const fps = this.frames.length;
    const mem = (performance as any).memory;
    let text = `FPS: ${fps}`;
    if (mem) {
      const used = (mem.usedJSHeapSize / 1048576).toFixed(1);
      const total = (mem.totalJSHeapSize / 1048576).toFixed(1);
      text += `\nMEM: ${used} / ${total} MB`;
    }

    // Post-cull object tally. If visible ~= total the distance cull isn't doing
    // anything — either the radius is too large or nothing is reporting.
    // Tile sprites in the display list, plus the visible rect in tiles. If view is
    // wider than the map, tileCount == total is correct, not a cull failure.
    const tiles = getTileCounts();
    text += `\ntileCount: ${tiles.visible} / ${tiles.total}  view:${tiles.cols}x${tiles.rows}t`;

    const objects = getObjectCounts();
    text += `\nobjectCount: ${objects.visible} / ${objects.total}  (r=${OBJECT_CULL_RADIUS_TILES}t)`;
    for (const [source, entry] of objects.bySource) {
      text += `\n  ${source}: ${entry.visible} / ${entry.total}`;
    }

    // Tile colliders fed to the physics broadphase this frame (summed over player +
    // every enemy) vs. the active chunk's full solid-tile count.
    const colliders = getColliderCounts();
    text += `\ncolliders: ${colliders.tested} tested / ${colliders.total} in map`;
    div.textContent = text;
  }
}
