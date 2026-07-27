/**
 * TransitionSystem — fade-to-black overlay and async map swap orchestration.
 *
 * Generic: knows nothing about doors, interactables, or enemies.
 * Receives a destination mapId and cleanup/load callbacks from the game loop.
 * Blocks all gameplay input while transitioning.
 * Displays location name and danger level during transition.
 */
import { DIFFICULTY_COLORS } from '../ui/MapData';

interface TransitionInfo {
  name?: string;
  difficulty?: Difficulty;
}

import { Difficulty } from '../entities/EnemyTypes';

const DANGER_LABELS: Record<Difficulty, string> = {
  [Difficulty.SAFE]: 'Safe Zone',
  [Difficulty.MODERATE]: 'Moderate',
  [Difficulty.DANGEROUS]: 'Dangerous',
  [Difficulty.HOSTILE]: 'Hostile',
  [Difficulty.NIGHTMARE]: 'Nightmare',
  [Difficulty.HELL]: 'Hell',
};

export class TransitionSystem {
  private overlay: HTMLDivElement;
  private locationLabel: HTMLDivElement;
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
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);

    this.locationLabel = document.createElement('div');
    this.locationLabel.id = 'transition-location';
    this.locationLabel.style.cssText = `
      position: fixed; inset: 0; pointer-events: none; z-index: 151;
      display: flex; flex-direction: column;
      align-items: center; justify-content: flex-start;
      padding-top: 25%;
      color: #fff; font-family: var(--font-game); text-align: center;
      text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000;
      opacity: 0; transition: opacity 300ms ease;
    `;
    (document.getElementById('game-container') || document.body).appendChild(this.locationLabel);
  }

  async transition(
    destination: string,
    cleanup: () => void,
    load: (mapId: string) => Promise<TransitionInfo | undefined>,
  ): Promise<void> {
    if (this._transitioning) return;
    this._transitioning = true;

    // Fade to black (original behavior)
    this.overlay.style.opacity = '1';
    await this.wait(400);

    // Swap map while black
    cleanup();
    const info = await load(destination);

    // Build label from loaded chunk data
    const name = info?.name ?? destination;
    const dangerLabel = info?.difficulty ? DANGER_LABELS[info.difficulty] : 'unknown';
    const dangerColor = this.getDangerColor(info?.difficulty);

    this.locationLabel.innerHTML =
      `<div style="font-size:20px;font-weight:bold;margin-bottom:6px">${name}</div>` +
      `<div style="font-size:13px;color:${dangerColor}">Danger level: ${dangerLabel}</div>`;
    this.locationLabel.style.opacity = '1';

    // Fade back in (original behavior)
    this.overlay.style.opacity = '0';
    await this.wait(400);

    // Gameplay is visible again — release input immediately.
    this._transitioning = false;

    // Text lingers over gameplay for an extra 500ms, then fades out.
    // This runs un-awaited so it does not freeze player controls.
    void this.wait(500).then(() => {
      this.locationLabel.style.opacity = '0';
    });
  }

  private getDangerColor(difficulty?: Difficulty): string {
    if (!difficulty) return '#888';
    return DIFFICULTY_COLORS[difficulty] ?? '#888';
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
