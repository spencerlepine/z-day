/**
 * TransitionSystem — fade-to-black overlay and async map swap orchestration.
 *
 * Generic: knows nothing about doors, interactables, or enemies.
 * Receives a destination mapId and cleanup/load callbacks from the game loop.
 * Blocks all gameplay input while transitioning.
 */
export class TransitionSystem {
  private overlay: HTMLDivElement;
  private _transitioning = false;

  get transitioning(): boolean {
    return this._transitioning;
  }

  constructor() {
    this.overlay = document.createElement('div');
    this.overlay.id = 'transition-overlay';
    this.overlay.style.cssText = `
      position: fixed; inset: 0; background: #000;
      opacity: 0; pointer-events: none; z-index: 150;
      transition: opacity 400ms ease;
    `;
    document.body.appendChild(this.overlay);
  }

  async transition(
    destination: string,
    cleanup: () => void,
    load: (mapId: string) => Promise<void>,
  ): Promise<void> {
    if (this._transitioning) return;
    this._transitioning = true;

    this.overlay.style.opacity = '1';
    await this.wait(400);

    cleanup();
    await load(destination);

    this.overlay.style.opacity = '0';
    await this.wait(400);

    this._transitioning = false;
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
