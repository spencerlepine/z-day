/**
 * TransitionSystem — fade-to-black overlay and async map swap orchestration.
 *
 * Generic: knows nothing about doors, interactables, or enemies.
 * Receives a destination mapId and cleanup/load callbacks from the game loop.
 * Blocks all gameplay input while transitioning.
 * Displays location name and danger level during transition.
 */
import { Difficulty } from '../../entities/actors/EnemyTypes';
import { LocationCard } from '../../ui/components/LocationCard';
import { UILayer } from '../../ui/Layers';
import type { StorySceneId } from '../../entities/world/StoryScenes';

/** Details of the newly loaded map, shown on the transition card. */
interface TransitionInfo {
  name?: string;
  difficulty?: Difficulty;
  cutscene?: StorySceneId;
  indoor?: boolean;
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


export class TransitionSystem {
  private overlay: HTMLDivElement;
  private locationCard = new LocationCard(LABEL_FADE_MS);
  private _transitioning = false;

  get transitioning(): boolean {
    return this._transitioning;
  }

  constructor() {
    this.overlay = document.createElement('div');
    this.overlay.id = 'transition-overlay';
    this.overlay.style.cssText = `
      position: fixed; inset: 0; background: var(--ui-bg-deep);
      opacity: 0; pointer-events: none; z-index: ${UILayer.SCENE_FADE};
      transition: opacity ${FADE_MS}ms ease;
    `;
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);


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

    // Rooms entered through a door carry no card — only overworld maps announce themselves.
    if (!info?.indoor) this.locationCard.show(info?.name ?? destination, info?.difficulty);

    this.overlay.style.opacity = '0';
    await this.wait(FADE_MS);

    // The card lingers over live gameplay, then fades out. Deliberately un-awaited so
    // it does not hold up player control.
    void this.wait(LABEL_LINGER_MS).then(() => {
      this.locationCard.hide();
    });
  }

  /**
   * Fades to black, runs `atBlack` while the screen is covered, holds `holdMs`, and fades back
   * in — a transition with no map swap and no card. Input is released as the fade-in starts, the
   * same as `transition`.
   */
  async fadeThrough(atBlack: () => void, holdMs: number): Promise<void> {
    if (this._transitioning) return;
    this._transitioning = true;

    this.overlay.style.opacity = '1';
    await this.wait(FADE_MS);
    atBlack();
    await this.wait(holdMs);

    this.overlay.style.opacity = '0';
    this._transitioning = false;
    await this.wait(FADE_MS);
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
