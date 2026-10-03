import { Action, onInputSourceChange } from '../../components/Input';
import { menuKeyHint, HintSource, type KeyHint } from '../MenuKeyHintHUD';
import { screenManager, type Screen, type ScreenId } from '../ScreenManager';

/** A soft typewriter key on each page turn — the one place every story surface advances. */
const PAGE_TURN_SOUND = '/sfx/ui/dialog-advance.ogg';

/**
 * StoryOverlay — the paging machinery every full-screen story pause shares.
 *
 * `DialogOverlay` and `CutsceneOverlay` differ only in what a frame *looks like*: one draws a portrait
 * beside a text box, the other draws full-bleed art with a caption. Everything else — how a
 * frame advances, which hint the bottom-right strip shows, what "completed" means, when the
 * store is allowed to remember the scene — is identical, and lives here once.
 *
 * **It listens for no keyboard input.** The game loop in `index.ts` drives `next()` / `close()`,
 * the same division `InventoryOverlay` uses: a story overlay freezes the loop, so the loop has to
 * be the thing that notices the key or the pause would have nothing to resume from.
 *
 * Two rules are load-bearing:
 *
 * - **`completed` means the player chose to be done, not that they read every frame.** Paging to
 *   the end and skipping out early both report `true`; only an *involuntary* end reports `false` —
 *   a teardown from outside via {@link hide}, or a refresh, which never reaches here at all. That
 *   is the case the flag exists for: an interrupted scene must stay replayable, a skipped one must
 *   not. See `gameStore.completedScenes`.
 * - **The hint strip is written per frame, not per screen.** `Next` becomes `Close` on the last
 *   one, so the hint is a property of where you are in the scene. That is why story overlays own
 *   `HintSource.STORY` instead of appearing in `SCREEN_KEY_HINTS`.
 *
 * @typeParam TFrame - one slide's data: a dialog line, a cutscene slide, a page of sign text.
 */
export abstract class StoryOverlay<TFrame> implements Screen {
  abstract readonly id: ScreenId;

  protected frames: TFrame[] = [];
  protected frameIndex = 0;

  private rootEl: HTMLElement | null = null;
  private onCloseCb: ((completed: boolean) => void) | null = null;
  private unsubSource: (() => void) | null = null;

  /** Draws `frame`. Called on open, on every page turn, and on an input-source switch. */
  protected abstract renderFrame(frame: TFrame): void;

  /**
   * Registers the overlay root the base class shows and hides. Called by the subclass
   * constructor once its DOM exists — the base can't build it, since the two look nothing alike.
   */
  protected attach(root: HTMLElement) {
    this.rootEl = root;
  }

  /**
   * Notified when the overlay closes, with whether the player reached the end. The single
   * place `markSceneComplete` may be called from.
   */
  setOnClose(cb: (completed: boolean) => void) {
    this.onCloseCb = cb;
  }

  /**
   * Starts a scene at frame zero. The subclass's public entry point (`showSign`,
   * `playCutscene`) collects frames and calls this.
   *
   * A scene with no frames is dropped rather than opening an empty box — a boss with an
   * unwritten conversation shouldn't freeze the game.
   */
  protected begin(frames: TFrame[]): boolean {
    if (frames.length === 0) return false;
    this.frames = frames;
    this.frameIndex = 0;
    this.render();
    if (this.rootEl) this.rootEl.style.display = 'flex';
    // A scene only re-renders on a page turn, so a mid-scene switch to the controller needs an
    // explicit nudge for the hint letters and any on-screen prompt to follow.
    this.unsubSource ??= onInputSourceChange(() => this.render());
    return true;
  }

  /** `Screen.show()` — re-displays whatever is already loaded; a scene is started by `begin`. */
  show() {
    if (this.frames.length === 0) return;
    this.render();
    if (this.rootEl) this.rootEl.style.display = 'flex';
  }

  /**
   * `Screen.hide()` — a teardown from outside (a base-screen switch) is *not* the player's
   * choice, so it records nothing and the scene replays. The only path that reports incomplete.
   */
  hide() {
    this.close(false);
  }

  /** Advances one frame. A no-op on the last one, so the loop can call it unconditionally. */
  next() {
    if (this.isOnLastFrame()) return;
    this.frameIndex++;
    screenManager.playSfx(PAGE_TURN_SOUND);
    this.render();
  }

  isOnLastFrame(): boolean {
    return this.frameIndex >= this.frames.length - 1;
  }

  /**
   * Tears the overlay down and reports whether the scene finished. Idempotent: a second call
   * (the loop closing an overlay `ScreenManager` already popped) does nothing, so the close
   * callback can't fire twice and mark a scene complete off a stale frame.
   */
  close(completed: boolean) {
    if (this.frames.length === 0) return;
    this.unsubSource?.();
    this.unsubSource = null;
    menuKeyHint.set(HintSource.STORY, null);
    if (this.rootEl) this.rootEl.style.display = 'none';
    this.frames = [];
    this.frameIndex = 0;
    this.onCloseCb?.(completed);
  }

  /**
   * The bottom-right strip for the current frame. One rule covers all three surfaces: the last
   * frame offers only Close, and every earlier one offers Next plus Skip. A one-page sign falls
   * out of it as `(X) Close` with no special case.
   */
  protected hintsForFrame(): KeyHint[] {
    if (this.isOnLastFrame()) return [{ action: Action.BACK, label: 'Close' }];
    return [
      { action: Action.ATTACK, label: 'Next' },
      { action: Action.BACK, label: 'Skip' },
    ];
  }

  private render() {
    const frame = this.frames[this.frameIndex];
    if (frame === undefined) return;
    this.renderFrame(frame);
    menuKeyHint.set(HintSource.STORY, this.hintsForFrame());
  }
}
