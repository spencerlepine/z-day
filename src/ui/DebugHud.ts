import { DEBUG_MODE, debugRuntime } from '../constants';

export class DebugHud {
  private static el: HTMLDivElement | null = null;
  private static frames: number[] = [];
  private static lastUpdate = 0;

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
        'z-index:9999',
        'white-space:pre',
      ].join(';');
      (document.getElementById('game-container') || document.body).appendChild(div);
      this.el = div;
    }
    return this.el;
  }

  static update(now: number): void {
    if (!DEBUG_MODE || !debugRuntime.overlayEnabled) {
      if (this.el) {
        this.el.style.display = 'none';
      }
      return;
    }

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
    div.textContent = text;
  }
}
