import { GAME_VERSION } from '../../constants';
import { gameStore } from '../../state/gameStore';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { UILayer } from '../Layers';
import { SCREEN_EDGE_INSET_U } from '../SafeArea';
import { menuEntryHtml, UI_THEME, uiPx } from '../styles/SharedStyles';
import { injectBunkerStyles, UI_BUNKER_CLASS } from '../styles/BunkerStyles';

/**
 * TitleScreenUI — the game's entry screen.
 *
 * The first button reads "Play" when a save exists and "New Mission" when it doesn't,
 * which is why the screen re-renders on every show() rather than once at construction.
 */

export class TitleScreenUI implements Screen {
  readonly id = ScreenId.TITLE;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();

  constructor() {
    injectBunkerStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'title-screen';
    this.overlay.className = UI_BUNKER_CLASS;
    // Deliberately NO .ui-screen fade-in: this screen can replace live gameplay (quit from
    // the pause menu), and fading in over it flashes the lit world for the fade's duration —
    // the pause dim is already gone by then. See .ui-screen in ui-styles.ts.
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
  }

  show() {
    this.render();
    this.overlay.style.display = 'flex';
    this.nav.attach(this.overlay);
  }

  /**
   * Instant, like every other screen's hide.
   *
   * This screen briefly had a fade-out, to crossfade into the pre-game loading overlay that
   * appears beneath it. It was removed: the title also exits to Save Data, How to Play, and
   * Settings, and against a screen that fades *in*, two elements are mid-fade at once and the
   * near-black backdrop shows through the pair of them — a visible dip. One animation per
   * screen change is the rule that keeps every path clean, so the incoming screen owns it.
   *
   * The loading overlay needs nothing from here anyway: its own background is the same
   * #0a0f09 as the page behind this screen, so it has nothing to fade in *from* except its
   * sprite and progress bar, and the handover is already seamless.
   */
  hide() {
    this.nav.detach();
    this.overlay.style.display = 'none';
  }

  private render() {
    const hasExistingSave = gameStore.getState().visitedLocations && Object.keys(gameStore.getState().visitedLocations).length > 0;
    const playLabel = hasExistingSave ? 'Play' : 'New Mission';

    const entry = (action: string, label: string) => menuEntryHtml({ label, data: { action } });

    this.overlay.innerHTML = `
      <div class="title-panel">
        <img class="title-logo" src="/sprites/branding/logo-medium-outline.png" alt="Z-Day New Dawn" />
        <div class="ui-menu">
          ${entry('play', playLabel)}
          ${entry('load', 'Save Data')}
          ${entry('guide', 'How to Play')}
          ${entry('credits', 'Credits')}
          ${entry('settings', 'Settings')}
        </div>
      </div>
      <span class="title-version">${GAME_VERSION}</span>
    `;

    this.overlay.querySelectorAll('.ui-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        switch (action) {
          case 'play':
            screenManager.switchTo(ScreenId.GAME);
            break;
          case 'load':
            screenManager.switchTo(ScreenId.LOAD_GAME);
            break;
          case 'guide':
            // GuideScreenUI's Back defaults to the title screen, so no setOnBack is needed here.
            screenManager.switchTo(ScreenId.GUIDE);
            break;
          case 'credits':
            screenManager.switchTo(ScreenId.CREDITS);
            break;
          case 'settings':
            screenManager.switchTo(ScreenId.SETTINGS);
            break;
        }
      });
    });
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #title-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
        background: var(--ui-bg) url('/sprites/branding/title-screen-bg.jpg') left center / auto 100% no-repeat;
        background-position: center;
      }
      /* One centered column — logo, buttons — sitting in the right half, over the
         part of the background that has scrolled off-screen. (auto 100% above keeps the
         source aspect ratio and anchors the survivor to the left edge.) */
      .title-panel {
        margin: 0 auto;
        width: max(50vw, ${uiPx(320)});
        box-sizing: border-box;
        padding: ${uiPx(24)} ${uiPx(32)};
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--ui-space-xl);
      }
      .title-logo {
        /* Wider than tall (~3.2:1), so width is the binding constraint. Deliberately wider
           than the .ui-menu button stack so the logo leads the column; at 340u wide it is
           ~105u tall, which with the five buttons keeps the column inside the 500u-tall
           phone budget. */
        width: min(100%, ${uiPx(340)});
        image-rendering: pixelated;
      }
      /* Pinned to the screen's bottom-left corner, outside the column. Same gap as every
         HUD element (SCREEN_EDGE_INSET_U), positioned against #title-screen itself since
         the screen owns its DOM rather than mounting in the shared safe area. */
      .title-version {
        position: absolute;
        left: ${uiPx(SCREEN_EDGE_INSET_U)};
        bottom: ${uiPx(SCREEN_EDGE_INSET_U)};
        font-size: var(--ui-font-caption);
        color: ${UI_THEME.textDim};
      }
      /* Small windows (narrow or short) — a half-width panel is too cramped to read, so
         center the panel over a cover-cropped background instead of pinning it right. */
      @media (max-width: 820px), (max-height: 520px) {
        #title-screen {
          background-size: cover;
          background-position: center;
        }
        .title-panel {
          margin: 0 auto;
          width: min(100%, ${uiPx(460)});
        }
      }
    `;
    document.head.appendChild(style);
  }
}
