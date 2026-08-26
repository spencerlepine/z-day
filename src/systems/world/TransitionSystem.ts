/**
 * TransitionSystem — fade-to-black overlay and async map swap orchestration.
 *
 * Generic: knows nothing about doors, interactables, or enemies.
 * Receives a destination mapId and cleanup/load callbacks from the game loop.
 * Blocks all gameplay input while transitioning.
 * Displays location name and danger level during transition.
 */
import { Difficulty } from '../../entities/actors/EnemyTypes';
import { DIFFICULTY_COLORS } from '../../ui/components/MapData';
import { UILayer } from '../../ui/Layers';
import type { StorySceneId } from '../../entities/world/StoryScenes';

/** Details of the newly loaded map, shown on the transition card. */
interface TransitionInfo {
  name?: string;
  difficulty?: Difficulty;
  cutscene?: StorySceneId;
}

/** Milliseconds for the fade-out and fade-in halves of a transition. */
const FADE_MS = 400;

/** Milliseconds the location card lingers over gameplay after the fade-in completes. */
const LABEL_LINGER_MS = 500;

/** Milliseconds the location card takes to fade in/out. */
const LABEL_FADE_MS = 300;

/**
 * Rendered frames to let pass, still fully black, after the new map is built. Two is the
 * minimum that guarantees a complete frame was presented: the first flushes the new
 * display list and texture uploads, the second confirms it reached the screen.
 */
const SETTLE_FRAMES = 2;

/** Color used when a map declares no difficulty. */
const UNKNOWN_DANGER_COLOR = '#888';

/** Player-facing name for each difficulty tier on the transition card. */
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
      opacity: 0; pointer-events: none; z-index: ${UILayer.SCENE_FADE};
      transition: opacity ${FADE_MS}ms ease;
    `;
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);

    this.locationLabel = document.createElement('div');
    this.locationLabel.id = 'transition-location';
    this.locationLabel.style.cssText = `
      position: fixed; inset: 0; pointer-events: none; z-index: ${UILayer.SCENE_FADE_LABEL};
      display: flex; flex-direction: column;
      align-items: center; justify-content: flex-start;
      padding-top: 25%;
      color: #fff; font-family: var(--font-game); text-align: center;
      text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000;
      opacity: 0; transition: opacity ${LABEL_FADE_MS}ms ease;
    `;
    (document.getElementById('game-container') || document.body).appendChild(this.locationLabel);
  }

  /**
   * Fades to black, swaps the map via the supplied callbacks, then fades back in and
   * shows the destination's name and danger level.
   *
   * `cleanup` tears down the old map's entities; `load` brings up the new one and
   * returns its display info. Input stays blocked (via `transitioning`) only until the
   * fade-in finishes — the location card then lingers un-awaited so it never holds up
   * player control.
   */
  async transition(
    destination: string,
    cleanup: () => void,
    load: (mapId: string) => Promise<TransitionInfo | undefined>,
    beforeLabel?: (info: TransitionInfo | undefined) => Promise<void>,
  ): Promise<void> {
    if (this._transitioning) return;
    this._transitioning = true;

    this.overlay.style.opacity = '1';
    await this.wait(FADE_MS);

    // Swap the map while the screen is fully black, so no pop is visible.
    cleanup();
    const info = await load(destination);

    // `load` only builds the display list — the renderer hasn't drawn it yet, and a
    // newly loaded tileset's texture isn't uploaded to the GPU until the first frame
    // that samples it. Yielding for a couple of frames while the overlay is still fully
    // opaque means the first frame the player can see is already complete, instead of
    // the new map's walls popping in a frame or two into the fade.
    await this.waitFrames(SETTLE_FRAMES);

    // The fade is above story UI, so lower it before opening the cutscene. Keep the transition
    // gate released while the story is paging so the game loop can drive its input.
    this.overlay.style.opacity = '0';
    this._transitioning = false;
    if (beforeLabel) await this.wait(FADE_MS);
    if (beforeLabel) await beforeLabel(info);

    // Build label from loaded chunk data
    const name = info?.name ?? destination;
    const dangerLabel = info?.difficulty ? DANGER_LABELS[info.difficulty] : 'unknown';
    const dangerColor = this.getDangerColor(info?.difficulty);

    this.locationLabel.innerHTML =
      `<div style="font-size:20px;font-weight:bold;margin-bottom:6px">${name}</div>` +
      `<div style="font-size:13px;color:${dangerColor}">Danger level: ${dangerLabel}</div>`;
    this.locationLabel.style.opacity = '1';

    this.overlay.style.opacity = '0';
    await this.wait(FADE_MS);

    // The card lingers over live gameplay, then fades out. Deliberately un-awaited so
    // it does not hold up player control.
    void this.wait(LABEL_LINGER_MS).then(() => {
      this.locationLabel.style.opacity = '0';
    });
  }

  private getDangerColor(difficulty?: Difficulty): string {
    if (!difficulty) return UNKNOWN_DANGER_COLOR;
    return DIFFICULTY_COLORS[difficulty] ?? UNKNOWN_DANGER_COLOR;
  }

  /** Resolves after `count` animation frames have been presented. */
  private waitFrames(count: number): Promise<void> {
    return new Promise((resolve) => {
      let remaining = count;
      const step = () => (--remaining > 0 ? requestAnimationFrame(step) : resolve());
      requestAnimationFrame(step);
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
