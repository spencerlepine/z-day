import { ScreenId } from '../ScreenManager';
import { injectSharedUIStyles } from '../styles/SharedStyles';
import { resolveAssetPath } from '../../utils/assetPath';
import { UILayer } from '../Layers';
import { StoryOverlay } from './StoryOverlay';
import type { CutsceneDef, CutsceneSlide } from '../../entities/world/StoryScenes';

/**
 * CutsceneOverlay — full-screen story slideshow.
 *
 * The deliberate opposite of `DialogOverlay`: a cutscene **covers the frame completely**, with no dim
 * showing gameplay through, because it is not a pause in the scene — it is a different scene.
 * That is the only structural difference between the two; paging, hints and completion come from
 * the shared {@link StoryOverlay}.
 *
 * Three details are worth knowing before editing:
 *
 * - **It fades up from black on entry, once.** The overlay's black is opaque immediately and the
 *   art fades in over it, so the fade reads as coming *from* black rather than from the gameplay
 *   it replaced. Page turns after that are hard cuts.
 * - **The caption does not reuse the dialog box.** It is white with a hard black outline, centred
 *   low on the screen, and sits directly on the art — a bordered panel here would read as a menu
 *   over a photograph rather than as narration.
 * - **The parallax is one CSS animation per layer, restarted per slide.** Background and
 *   foreground drift a small distance in *opposite* directions and stop, which is what makes a
 *   still image feel alive without turning into a pan. Both are scaled slightly past full-bleed so
 *   the drift can never expose an edge.
 */
export class CutsceneOverlay extends StoryOverlay<CutsceneSlide> {
  readonly id = ScreenId.CUTSCENE;

  private overlay: HTMLDivElement;
  private contentEl: HTMLDivElement;
  private bgEl: HTMLImageElement;
  private fgEl: HTMLImageElement;
  private textEl: HTMLDivElement;

  constructor() {
    super();
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'cutscene-overlay';
    this.overlay.style.display = 'none';
    injectCutsceneStyles();

    // The art and caption sit in their own wrapper so the opening fade can be one animation on
    // one element. Putting it on the images instead would collide with their drift animations,
    // which already own the `animation` property on those elements.
    this.overlay.innerHTML = `
      <div class="cutscene-content">
        <img class="cutscene-bg" alt="" />
        <img class="cutscene-fg" alt="" />
        <div class="cutscene-text"></div>
      </div>
    `;

    this.contentEl = this.overlay.querySelector('.cutscene-content') as HTMLDivElement;
    this.bgEl = this.overlay.querySelector('.cutscene-bg') as HTMLImageElement;
    this.fgEl = this.overlay.querySelector('.cutscene-fg') as HTMLImageElement;
    this.textEl = this.overlay.querySelector('.cutscene-text') as HTMLDivElement;

    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
    this.attach(this.overlay);
  }

  /**
   * Opens a cutscene. The caller is responsible for the played-already check.
   *
   * The opening fade is armed here rather than in `renderFrame`, so it runs once on entry and not
   * again on every page turn — a cutscene fades up from black once, then the slides cut.
   */
  play(scene: CutsceneDef): boolean {
    restartAnimation(this.contentEl, 'cutscene-content--in');
    return this.begin(scene.slides);
  }

  /**
   * Draws one slide.
   *
   * The background `src` is only reassigned when it actually changes, so consecutive slides
   * sharing a background do not re-decode the image or restart its drift — the camera keeps
   * gliding across the same shot while the caption changes, which is the whole point of letting
   * text and art be many-to-one.
   */
  protected renderFrame(slide: CutsceneSlide) {
    const bgSrc = resolveAssetPath(slide.bgImage);
    if (this.bgEl.getAttribute('src') !== bgSrc) {
      this.bgEl.src = bgSrc;
      restartAnimation(this.bgEl, 'cutscene-bg--drift');
    }

    if (slide.fgImage) {
      const fgSrc = resolveAssetPath(slide.fgImage);
      this.fgEl.style.display = 'block';
      this.fgEl.classList.toggle('cutscene-fg--item', slide.fgIsItemSprite === true);
      if (this.fgEl.getAttribute('src') !== fgSrc) {
        this.fgEl.src = fgSrc;
        restartAnimation(this.fgEl, 'cutscene-fg--drift');
      }
    } else {
      this.fgEl.style.display = 'none';
      this.fgEl.removeAttribute('src');
      this.fgEl.classList.remove('cutscene-fg--drift');
    }

    this.textEl.textContent = slide.text;
  }
}

/**
 * Re-arms a CSS animation. One does not replay on an element that merely changed its `src` or was
 * re-shown, so the class comes off, a reflow is forced, and it goes back on.
 */
function restartAnimation(el: HTMLElement, className: string) {
  el.classList.remove(className);
  void el.offsetWidth;
  el.classList.add(className);
}

let stylesInjected = false;

function injectCutsceneStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    /*
     * Opaque black, not a dim: nothing of the game is meant to show through. It stays below
     * UILayer.KEY_HINT so the bottom-right strip still reads over the art.
     */
    #cutscene-overlay {
      position: fixed;
      inset: 0;
      z-index: ${UILayer.MODAL};
      display: flex;
      overflow: hidden;
      background: #000;
      font-family: var(--font-game);
    }

    /*
     * The fade-in, and the reason it is on a wrapper rather than on the overlay: the overlay's own
     * black IS the "from" colour, so it has to be opaque from frame one. Fading the overlay would
     * fade up from the lit game world instead of from black.
     */
    .cutscene-content { position: absolute; inset: 0; }
    .cutscene-content--in { animation: cutscene-fade-in 500ms ease-out both; }

    @keyframes cutscene-fade-in {
      from { opacity: 0; }
      to   { opacity: 1; }
    }

    .cutscene-bg, .cutscene-fg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
      /*
       * Overscanned so the drift below can never slide a real edge into view. Kept in the
       * transform so the animations can compose their translate with it.
       */
      transform: scale(1.06);
    }
    .cutscene-fg { object-fit: contain; }

    /*
     * An item sprite held up big in the middle of the burst, rather than a full-bleed plate.
     *
     * Sized in vmin and centred with a translate rather than by four insets: an absolutely
     * positioned *replaced* element resolves width:auto to its INTRINSIC width, so an inset
     * box leaves a 16px sprite at 16px however wide the box is. An explicit size is the only
     * thing that scales it up.
     *
     * image-rendering:pixelated is what makes the blow-up legal at all — a 16x16 sprite at 55vmin
     * is a ~40x upscale, and with smoothing it is mush. This is the one place in the UI that opts
     * out of antialiasing, which is why the flag is on this modifier and not on .cutscene-fg.
     */
    .cutscene-fg--item {
      inset: auto;
      left: 50%;
      top: 44%;
      width: 55vmin;
      height: 55vmin;
      image-rendering: pixelated;
      transform: translate(-50%, -50%);
    }

    /*
     * The item's own drift: it rises a little and settles, instead of sliding sideways like a
     * story plate. Its own keyframes because the centring translate has to be carried through
     * every frame — the shared --drift ones would overwrite it and throw the sprite
     * off-centre. Two classes, so this wins over .cutscene-fg--drift on specificity.
     */
    .cutscene-fg--item.cutscene-fg--drift {
      animation: cutscene-item-rise 2200ms ease-out both;
    }

    @keyframes cutscene-item-rise {
      from { transform: translate(-50%, -44%) scale(0.92); }
      to   { transform: translate(-50%, -50%) scale(1); }
    }

    /* Slow, short, and it stops — a drift, not a pan. Opposite directions give the parallax. */
    .cutscene-bg--drift { animation: cutscene-drift-left 2200ms ease-out both; }
    .cutscene-fg--drift { animation: cutscene-drift-right 2200ms ease-out both; }

    @keyframes cutscene-drift-left {
      from { transform: scale(1.06) translateX(1.2%); }
      to   { transform: scale(1.06) translateX(-1.2%); }
    }
    @keyframes cutscene-drift-right {
      from { transform: scale(1.06) translateX(-1.6%); }
      to   { transform: scale(1.06) translateX(1.6%); }
    }

    /*
     * Narration, not a panel. The outline is four hard text-shadows rather than a blur, for the
     * same reason the UI uses borders instead of glows — it has to stay legible over a bright
     * sky and a dark interior without softening the type.
     */
    .cutscene-text {
      position: absolute;
      left: 8%;
      right: 8%;
      bottom: 12%;
      text-align: center;
      font-size: var(--ui-font-heading);
      line-height: 1.5;
      color: #fff;
      text-shadow:
        calc(var(--ui-line-2) * -1) 0 0 #000, var(--ui-line-2) 0 0 #000,
        0 calc(var(--ui-line-2) * -1) 0 #000, 0 var(--ui-line-2) 0 #000,
        calc(var(--ui-line-2) * -1) calc(var(--ui-line-2) * -1) 0 #000,
        var(--ui-line-2) calc(var(--ui-line-2) * -1) 0 #000,
        calc(var(--ui-line-2) * -1) var(--ui-line-2) 0 #000,
        var(--ui-line-2) var(--ui-line-2) 0 #000;
    }
  `;
  document.head.appendChild(style);
}
