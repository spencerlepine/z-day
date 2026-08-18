/**
 * SoundDebugOverlay — DEBUG_MODE-only readout of currently playing audio.
 *
 * Lists each sound's filename in a fixed stack of rows for roughly the duration it
 * plays, making it possible to see what fired (and what's spamming) without a mixer.
 * Rows occupy fixed slots so entries don't jump around as others expire; once every
 * slot is taken, further sounds are simply not shown.
 */
import { debugRuntime } from '../constants';
import { UILayer } from './ui-layers';

export class SoundDebugOverlay {
  private static container: HTMLDivElement | null = null;
  private static occupiedSlots = new Set<number>();
  /** Row height (px), max simultaneous rows, and panel width (px). */
  private static readonly ROW_H = 20;
  private static readonly MAX_SLOTS = 10;
  private static readonly WIDTH = 270;

  private static init(): HTMLDivElement {
    if (!this.container) {
      const div = document.createElement('div');
      div.style.cssText = [
        'position:fixed',
        'top:8px',
        'right:8px',
        `width:${this.WIDTH}px`,
        `height:${this.MAX_SLOTS * this.ROW_H}px`,
        'pointer-events:none',
        `z-index:${UILayer.DEBUG}`,
        'overflow:visible',
      ].join(';');
      (document.getElementById('game-container') || document.body).appendChild(div);
      this.container = div;
    }
    return this.container;
  }

  private static nextFreeSlot(): number {
    for (let i = 0; i < this.MAX_SLOTS; i++) {
      if (!this.occupiedSlots.has(i)) return i;
    }
    return -1;
  }

  /** Displays a sound's filename for `durationMs`. No-ops if every row is occupied or overlay is off. */
  static show(path: string, durationMs: number): void {
    if (!debugRuntime.overlayEnabled) return;
    const slot = this.nextFreeSlot();
    if (slot === -1) return;

    const container = this.init();
    this.occupiedSlots.add(slot);

    const filename = path.split('/').pop() ?? path;
    const el = document.createElement('div');
    el.textContent = filename;
    el.style.cssText = [
      'position:absolute',
      `top:${slot * this.ROW_H}px`,
      'right:0',
      `width:${this.WIDTH}px`,
      `height:${this.ROW_H - 2}px`,
      `line-height:${this.ROW_H - 2}px`,
      'background:rgba(0,0,0,0.78)',
      'color:#bbb',
      'font-family:monospace',
      'font-size:10px',
      'padding:0 6px',
      'box-sizing:border-box',
      'border:1px solid #333',
      'white-space:nowrap',
      'overflow:hidden',
      'text-overflow:ellipsis',
    ].join(';');
    container.appendChild(el);

    setTimeout(() => {
      el.remove();
      this.occupiedSlots.delete(slot);
    }, durationMs);
  }
}
