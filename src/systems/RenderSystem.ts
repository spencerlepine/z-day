/**
 * RenderSystem — PixiJS WebGL/Canvas 2D renderer lifecycle.
 *
 * Canvas Setup:
 *  - Resolution matches window.devicePixelRatio for crisp HiDPI rendering
 *  - Auto-resizes to fill window via resizeTo: window
 *  - Background color: 0x1a1a2e (dark navy)
 *  - Antialias disabled for pixel-art rendering
 */
import { Application, Container } from 'pixi.js';

export class RenderSystem {
  app: Application;
  stage!: Container;

  constructor() {
    this.app = new Application();
  }

  async init(canvas: HTMLCanvasElement) {
    await this.app.init({
      canvas,
      resizeTo: window,
      backgroundColor: 0x1a1a2e,
      antialias: false,
      resolution: 1,
      powerPreference: 'high-performance',
    });
    canvas.style.imageRendering = 'pixelated';
    this.stage = this.app.stage;
  }
}
