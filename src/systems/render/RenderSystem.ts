/**
 * RenderSystem — PixiJS WebGL/Canvas 2D renderer lifecycle.
 *
 * Canvas Setup:
 *  - Resolution fixed at 1 (no devicePixelRatio scaling) for pixel-art rendering
 *  - Auto-resizes to fill the canvas's parent container via resizeTo
 *  - Background color: 0x0d0d0d (near-black)
 *  - Antialias disabled and canvas flagged `pixelated` so sprites stay crisp
 *  - No ticker: Pixi never renders on its own. The loop's `renderFrame` calls `render()` once
 *    per displayed frame, and record mode once per `tick(n)` (or not at all).
 */
import { Application, Container } from 'pixi.js';

/** Backdrop shown where no tile is drawn (near-black). */
const BACKGROUND_COLOR = 0x0d0d0d;

export class RenderSystem {
  app: Application;
  stage!: Container;

  constructor() {
    this.app = new Application();
  }

  /**
   * Boots the PixiJS application onto an existing canvas, sized to its parent.
   *
   * Antialiasing and non-integer resolution are both disabled, and the canvas is
   * flagged `pixelated`, so pixel-art sprites stay crisp instead of being smoothed.
   */
  async init(canvas: HTMLCanvasElement) {
    const container = canvas.parentElement!;
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    await this.app.init({
      canvas,
      width,
      height,
      backgroundColor: BACKGROUND_COLOR,
      antialias: false,
      resolution: 1,
      powerPreference: 'high-performance',
      resizeTo: container,
      autoStart: false,
    });
    this.app.ticker.stop();
    canvas.style.imageRendering = 'pixelated';
    this.stage = this.app.stage;
  }

  resize() {
    this.app.resize();
  }

  /** Draws the stage. The only place the game renders. */
  render() {
    this.app.render();
  }
}
