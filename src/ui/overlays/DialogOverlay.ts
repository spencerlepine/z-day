import { ScreenId } from '../ScreenManager';
import { uiPx } from '../styles/SharedStyles';
import { artPx, BUNKER_TEXTURE, bunkerBevelCss, injectBunkerStyles, plateCss, UI_BUNKER_CLASS } from '../styles/BunkerStyles';
import { resolveAssetPath } from '../../utils/assetPath';
import { UILayer } from '../Layers';
import { StoryOverlay } from './StoryOverlay';
import { CHARACTERS, PortraitSide, type CharacterId, type DialogLine, type DialogSceneDef } from '../../entities/world/StoryScenes';
import { PLAYER_PORTRAIT } from '../components/PlayerPortrait';
import { SLOT_CELL_U } from '../components/SlotCell';
import { SCREEN_EDGE_INSET_U } from '../SafeArea';

/**
 * DialogOverlay — the dialog box overlay, shared by signs and authored conversations.
 *
 * Both are the same screen because they are the same picture with one part missing: a sign is a
 * conversation with nobody in it. So a sign renders the identical box with the portrait and
 * name plate hidden, rather than getting a second class that would have to re-derive the box's
 * styling, its paging, and its hint strip.
 *
 * The overlay is an *overlay* in the `ScreenManager` sense — a dim over live gameplay, which is
 * why the world stays visible around the edges. The gameplay HUD is stepped aside while it is
 * open (see `StoryDirector`'s open/close callbacks in index.ts), so only the box draws focus. A cutscene is the opposite (see `CutsceneOverlay`).
 *
 * Paging, hints and completion all come from {@link StoryOverlay}; this file owns only what a
 * frame looks like.
 */
export class DialogOverlay extends StoryOverlay<DialogFrame> {
  readonly id = ScreenId.DIALOG;

  private overlay: HTMLDivElement;
  private portrait: HTMLImageElement;
  private nameEl: HTMLDivElement;
  private textEl: HTMLDivElement;
  /** "2/3" on a multi-page sign. */
  private pagesEl: HTMLDivElement;
  /**
   * Who spoke the previous frame, so the slide-in only plays when the speaker actually changes.
   * Reset on every open, or the first line of a scene would skip its entrance whenever the last
   * scene happened to end on the same character.
   */
  private lastSpeaker: CharacterId | null = null;

  constructor() {
    super();
    injectBunkerStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'dialog-overlay';
    // Shared screen fade-in — see .ui-screen in ui-styles.ts.
    this.overlay.classList.add('ui-screen', UI_BUNKER_CLASS);
    this.overlay.style.display = 'none';
    injectDialogStyles();

    this.overlay.innerHTML = `
      <div class="dialog-stage">
        <img class="dialog-portrait" alt="" />
      </div>
      <div class="dialog-box">
        <div class="dialog-name"></div>
        <div class="dialog-text"></div>
        <div class="dialog-pages"></div>
      </div>
    `;

    this.portrait = this.overlay.querySelector('.dialog-portrait') as HTMLImageElement;
    this.nameEl = this.overlay.querySelector('.dialog-name') as HTMLDivElement;
    this.textEl = this.overlay.querySelector('.dialog-text') as HTMLDivElement;
    this.pagesEl = this.overlay.querySelector('.dialog-pages') as HTMLDivElement;

    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
    this.attach(this.overlay);
  }

  /**
   * Opens a sign or any other speakerless narration: one frame per page, no portrait.
   *
   * This is the path `InteractableSystem.setOnDialog` drives, and it is deliberately *not*
   * scene-tracked — a sign is re-readable, so it carries no `StorySceneId` and touches no store.
   */
  showSign(pages: string[]): boolean {
    this.lastSpeaker = null;
    return this.begin(pages.map((text) => ({ text })));
  }

  /** Opens an authored conversation. Completion is recorded by the caller's close handler. */
  showScene(scene: DialogSceneDef): boolean {
    this.lastSpeaker = null;
    return this.begin(scene.lines.map((line: DialogLine) => ({ text: line.text, speaker: line.speaker })));
  }

  /**
   * Draws the speaker and their line.
   *
   * The portrait's slide-in is re-triggered by toggling a class off and forcing a reflow before
   * adding it back — a CSS animation does not restart on an element that merely changed `src`,
   * so without this only the first speaker would animate.
   *
   * It fires **only when the speaker changes.** The entrance means "someone new is talking"; a
   * character delivering two lines in a row is already on screen, and re-animating them would
   * make them twitch on every page turn of a monologue.
   */
  protected renderFrame(frame: DialogFrame) {
    this.textEl.textContent = frame.text;
    // Only a sign counts its pages — a conversation's beats aren't pages.
    const counted = frame.speaker === undefined && this.frames.length > 1;
    this.pagesEl.textContent = counted ? `${this.frameIndex + 1}/${this.frames.length}` : '';

    if (frame.speaker === undefined) {
      this.portrait.removeAttribute('src');
      this.overlay.classList.add('dialog-overlay--no-speaker');
      this.nameEl.textContent = '';
      this.lastSpeaker = null;
      return;
    }

    const character = CHARACTERS[frame.speaker];
    this.overlay.classList.remove('dialog-overlay--no-speaker');
    this.nameEl.textContent = character.name;
    // A null portrait means "it's the player" — one portrait, whatever they are wearing, and
    // the same constant the inventory and stat card read.
    this.portrait.src = resolveAssetPath(character.portrait ?? PLAYER_PORTRAIT);

    const fromRight = character.side === PortraitSide.RIGHT;
    this.overlay.classList.toggle('dialog-overlay--right', fromRight);

    if (frame.speaker !== this.lastSpeaker) {
      this.portrait.classList.remove('dialog-portrait--enter');
      void this.portrait.offsetWidth;
      this.portrait.classList.add('dialog-portrait--enter');
      this.lastSpeaker = frame.speaker;
    }
  }
}

/** One rendered beat. `speaker` absent is a sign — the box with nobody in it. */
interface DialogFrame {
  text: string;
  speaker?: CharacterId;
}

/** The box's width, in UI units — capped to the window by `max-width` below. */
const DIALOG_WIDTH_U = 720;

/** The portrait lane's height, in UI units. */
const PORTRAIT_LANE_U = 240;

/**
 * Space kept clear under the box, in UI units: where the HUD slot bar (one cell, sat on the
 * safe-area inset) would be, plus a little air. The HUD is hidden while a story is open, so this
 * is purely placement — the box sits low but not on the screen edge.
 */
const SLOT_BAR_CLEARANCE_U = SLOT_CELL_U + SCREEN_EDGE_INSET_U + 16;

let stylesInjected = false;

function injectDialogStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    /*
     * The dim belongs to the overlay itself rather than to a separate backdrop element: this is
     * a full-viewport flex column whose own background is the tint, so the gameplay it pauses
     * still reads through at the edges. Same treatment as the pause menu.
     */
    #dialog-overlay {
      position: fixed;
      inset: 0;
      z-index: ${UILayer.MODAL};
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      gap: 0;
      padding: 0 ${uiPx(16)} ${uiPx(SLOT_BAR_CLEARANCE_U)};
      box-sizing: border-box;
      background: var(--ui-dim-modal);
      font-family: var(--font-game);
      color: var(--ui-text);
    }

    /*
     * The portrait's lane. It reserves its height whether or not anyone is speaking, so the text
     * box never jumps between a sign and a conversation on the same screen.
     */
    .dialog-stage {
      width: ${uiPx(DIALOG_WIDTH_U)};
      max-width: 100%;
      height: ${uiPx(PORTRAIT_LANE_U)};
      display: flex;
      justify-content: flex-start;
      align-items: flex-end;
    }
    #dialog-overlay.dialog-overlay--right .dialog-stage { justify-content: flex-end; }
    #dialog-overlay.dialog-overlay--no-speaker .dialog-stage { display: none; }

    .dialog-portrait {
      max-height: ${uiPx(PORTRAIT_LANE_U)};
      max-width: 45%;
      object-fit: contain;
      image-rendering: pixelated;
    }

    /*
     * Deliberately small: a few pixels of travel plus a fade is enough to say "this character is
     * speaking now" without the portrait sliding across the frame every line.
     */
    .dialog-portrait--enter { animation: dialog-portrait-in 220ms ease-out both; }
    #dialog-overlay.dialog-overlay--right .dialog-portrait--enter {
      animation-name: dialog-portrait-in-right;
    }

    @keyframes dialog-portrait-in {
      from { opacity: 0; transform: translateX(${uiPx(-12)}); }
      to   { opacity: 1; transform: translateX(0); }
    }
    @keyframes dialog-portrait-in-right {
      from { opacity: 0; transform: translateX(${uiPx(12)}); }
      to   { opacity: 1; transform: translateX(0); }
    }

    /*
     * The box itself — the one text panel signs and conversations share: a riveted bunker frame.
     * The speaker's name rides a pointed plate across the top run (the frame host is unclipped);
     * a sign has no speaker, so it wears a hazard stripe there instead — a posted notice, not a voice.
     */
    .dialog-box {
      --bv-outline: var(--ui-border-dark);
      --bv-frame-top: var(--ui-metal-light);
      --bv-frame: var(--ui-metal);
      --bv-frame-shade: var(--ui-metal-shade);
      --bv-recess: var(--ui-button-recess);
      --bv-face: var(--ui-panel-dark);
      --bv-face-shade: var(--ui-panel-dark-shade);
      width: ${uiPx(DIALOG_WIDTH_U)};
      max-width: 100%;
      box-sizing: border-box;
      padding: calc(${artPx(5)} + ${uiPx(16)}) calc(${artPx(5)} + ${uiPx(24)});
    }
${bunkerBevelCss('.dialog-box', {
  chamfer: 3,
  frame: 3,
  frameLayers: [...BUNKER_TEXTURE.smallRivets, BUNKER_TEXTURE.grimeFrame, BUNKER_TEXTURE.rust],
  faceLayers: [BUNKER_TEXTURE.grimeFace, BUNKER_TEXTURE.grid],
})}
    #dialog-overlay.dialog-overlay--no-speaker .dialog-box {
      --bv-band: ${BUNKER_TEXTURE.hazardBand};
    }
${plateCss('.dialog-name')}
    .dialog-name {
      position: absolute;
      top: ${artPx(-7)};
      left: ${uiPx(24)};
      font-size: var(--ui-font-body);
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--ui-button-text-hover);
      text-shadow: var(--ui-line) var(--ui-line) 0 var(--ui-bg-black);
    }
    #dialog-overlay.dialog-overlay--no-speaker .dialog-name { display: none; }
    .dialog-text {
      font-size: var(--ui-font-body);
      line-height: 1.5;
      color: var(--ui-text-primary);
      /* Two lines of dialog and one of sign text must not resize the box. */
      min-height: 2.8em;
    }
    .dialog-pages {
      position: absolute;
      right: calc(${artPx(5)} + ${uiPx(12)});
      bottom: calc(${artPx(5)} + ${uiPx(4)});
      font-size: var(--ui-font-caption);
      color: var(--ui-text-dim);
    }
  `;
  document.head.appendChild(style);
}
