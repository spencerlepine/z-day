import {
  Action,
  getKeyForAction,
  getScrollDirectionForKey,
  onInputSourceChange,
} from '../../components/Input';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { ButtonVariant, injectSharedUIStyles, menuEntryHtml, UI_THEME, uiPx, uiPxValue } from '../styles/SharedStyles';
import { UILayer } from '../Layers';

/**
 * GuideScreenUI — controls reference and survival tips.
 *
 * Key labels are resolved through getKeyForAction rather than hardcoded, so the guide
 * stays accurate if a binding changes in Input.ts.
 *
 * Reached from the pause menu, which sets a one-shot back target via setOnBack so Back
 * returns to the paused game; with none set, Back falls through to the title screen.
 */

/** One arrow press scrolls the content pane this far, in UI units. */
const SCROLL_STEP_U = 60;

/** One inert, round key in the controls diagram: a letter or an inline SVG glyph. */
interface LegendKeyDef {
  label: string;
  html?: string;
}

/** `sizeU` is the key's diameter in UI units. */
function makeLegendKey(def: LegendKeyDef, sizeU: number): HTMLDivElement {
  const el = document.createElement('div');
  if (def.html) el.innerHTML = def.html;
  else el.textContent = def.label;
  el.style.cssText = `
    position: absolute;
    width: ${uiPx(sizeU)};
    height: ${uiPx(sizeU)};
    background: ${UI_THEME.buttonBg};
    color: ${UI_THEME.text};
    border: var(--ui-line-2) solid ${UI_THEME.borderDark};
    border-radius: 50%;
    box-shadow: inset 0 0 0 var(--ui-line) ${UI_THEME.border}, inset 0 var(--ui-line) 0 ${UI_THEME.borderHighlight};
    font-family: var(--font-game, 'GameFont', monospace);
    font-size: var(--ui-font-heading);
    font-weight: bold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    pointer-events: none;
    user-select: none;
    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
  `;
  return el;
}

export class GuideScreenUI implements Screen {
  readonly id = ScreenId.GUIDE;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  private scrollHandler: ((e: KeyboardEvent) => void) | null = null;
  private unsubSource: (() => void) | null = null;
  private onBack: (() => void) | null = null;

  constructor() {
    injectSharedUIStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'guide-screen';
    // Deliberately NO .ui-screen fade-in: this screen can replace live gameplay (quit from
    // the pause menu), and fading in over it flashes the lit world for the fade's duration —
    // the pause dim is already gone by then. See .ui-screen in ui-styles.ts.
    this.overlay.className = 'ui-panel';
    this.overlay.style.display = 'none';
    this.injectStyles();
    (document.getElementById('game-container') || document.body).appendChild(this.overlay);
    this.render();
  }

  /** Overrides where Back goes, for the next visit only. */
  setOnBack(cb: () => void) {
    this.onBack = cb;
  }

  /** Consumes the override so a later visit from the title screen isn't sent to the caller. */
  private goBack() {
    const back = this.onBack;
    this.onBack = null;
    if (back) back();
    else screenManager.switchTo(ScreenId.TITLE);
  }

  show() {
    this.overlay.style.display = 'flex';
    this.attachNav();
    // The guide is rendered once in the constructor, so a keyboard↔controller switch has
    // to rebuild it for the legend and hint letters to follow.
    this.unsubSource = onInputSourceChange(() => {
      const cursor = this.nav.getCursor();
      this.render();
      this.attachNav(cursor);
    });
    const scrollContainer = this.overlay.querySelector('.guide-content') as HTMLElement | null;
    if (scrollContainer) {
      scrollContainer.scrollTop = 0;
      this.scrollHandler = (e: KeyboardEvent) => {
        const direction = getScrollDirectionForKey(e.code);
        if (!direction) return;
        e.preventDefault();
        const step = uiPxValue(SCROLL_STEP_U);
        scrollContainer.scrollTop += direction === Action.DOWN ? step : -step;
      };
      window.addEventListener('keydown', this.scrollHandler);
    }
  }

  hide() {
    this.nav.detach();
    this.unsubSource?.();
    this.unsubSource = null;
    if (this.scrollHandler) {
      window.removeEventListener('keydown', this.scrollHandler);
      this.scrollHandler = null;
    }
    this.overlay.style.display = 'none';
  }

  private attachNav(startIndex = 0) {
    // Arrows scroll the guide's content pane, so they must not also step the cursor.
    this.nav.attach(this.overlay, {
      onBack: () => this.goBack(),
      arrowKeysStepCursor: false,
      startIndex,
    });
  }

  private render() {
    const attackKey = getKeyForAction(Action.ATTACK);
    const useKey = getKeyForAction(Action.CONSUME);
    const invKey = getKeyForAction(Action.INVENTORY_OPEN);
    const backKey = getKeyForAction(Action.BACK);
    const pauseKey = getKeyForAction(Action.PAUSE);
    const slotLeftKey = getKeyForAction(Action.SLOT_LEFT);
    const slotRightKey = getKeyForAction(Action.SLOT_RIGHT);

    this.overlay.innerHTML = `
      <div class="guide-content">
        <h2 class="ui-heading">Guide</h2>
        <div class="guide-body">
          <div class="guide-section">
            <h3>Controls</h3>
            <p>Arrow Keys — Move / Navigate menus</p>
            <p>${attackKey} — Attack / Select</p>
            <p>${useKey} — Use / Interact / Pickup</p>
            <p>${invKey} — Inventory</p>
            <p>${backKey} — Back / Close</p>
            <p>${slotLeftKey} / ${slotRightKey} — Cycle slots / Navigate menus</p>
            <p>${pauseKey} — Pause</p>
          </div>
          <div class="guide-section">
            <h3>Survival Tips</h3>
            <p>Scavenge containers for supplies.</p>
            <p>Equip weapons from inventory to fight.</p>
            <p>Use consumables to heal.</p>
            <p>Watch your ammo count.</p>
          </div>
        </div>
        <div class="controls-legend" id="guide-controls-legend"></div>
        ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.DANGER })}
      </div>
    `;

    this.buildControllerLegend(useKey, invKey, attackKey, backKey);

    this.overlay.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      this.goBack();
    });
  }

  private buildControllerLegend(useKey: string, invKey: string, attackKey: string, backKey: string) {
    const legend = this.overlay.querySelector('#guide-controls-legend') as HTMLElement | null;
    if (!legend) return;

    // UI units, emitted through uiPx() so the diagram follows the live scale.
    const SIZE = 40;
    const GAP = SIZE * 0.5;
    const SUBLABEL_U = 16;

    const dpadDefs: LegendKeyDef[] = [
      { label: '', html: `<svg style="width: ${uiPx(18)}; height: ${uiPx(18)};" viewBox="0 0 16 16"><polygon points="8,2 14,14 2,14" fill="currentColor"/></svg>` },
      { label: '', html: `<svg style="width: ${uiPx(18)}; height: ${uiPx(18)};" viewBox="0 0 16 16"><polygon points="8,14 2,2 14,2" fill="currentColor"/></svg>` },
      { label: '', html: `<svg style="width: ${uiPx(18)}; height: ${uiPx(18)};" viewBox="0 0 16 16"><polygon points="2,8 14,2 14,14" fill="currentColor"/></svg>` },
      { label: '', html: `<svg style="width: ${uiPx(18)}; height: ${uiPx(18)};" viewBox="0 0 16 16"><polygon points="14,8 2,2 2,14" fill="currentColor"/></svg>` },
    ];

    const actionDefs: (LegendKeyDef & { sublabel: string })[] = [
      { label: useKey, sublabel: 'Use' },
      { label: backKey, sublabel: 'Back' },
      { label: invKey, sublabel: 'Inv' },
      { label: attackKey, sublabel: 'Atk' },
    ];

    // D-pad group
    const dpadGroup = document.createElement('div');
    dpadGroup.style.cssText = `position: relative; width: ${uiPx(SIZE * 2 + GAP)}; height: ${uiPx(SIZE * 2 + GAP)};`;

    const dpadPositions = [
      { x: (SIZE + GAP) / 2, y: 0 },
      { x: (SIZE + GAP) / 2, y: SIZE + GAP },
      { x: 0, y: (SIZE + GAP) / 2 },
      { x: SIZE + GAP, y: (SIZE + GAP) / 2 },
    ];

    for (let i = 0; i < dpadDefs.length; i++) {
      const btn = makeLegendKey(dpadDefs[i], SIZE);
      btn.style.left = uiPx(dpadPositions[i].x);
      btn.style.top = uiPx(dpadPositions[i].y);
      dpadGroup.appendChild(btn);
    }

    // Divider
    const divider = document.createElement('div');
    divider.style.cssText = `width: var(--ui-line); height: ${uiPx(SIZE * 2 + GAP)}; background: var(--ui-inner-line);`;

    // Action group
    const actGroup = document.createElement('div');
    actGroup.style.cssText = `position: relative; width: ${uiPx(SIZE * 2 + GAP)}; height: ${uiPx(SIZE * 2 + GAP + SUBLABEL_U)};`;

    const actPositions = [
      { x: (SIZE + GAP) / 2, y: 0 },
      { x: (SIZE + GAP) / 2, y: SIZE + GAP },
      { x: 0, y: (SIZE + GAP) / 2 },
      { x: SIZE + GAP, y: (SIZE + GAP) / 2 },
    ];

    for (let i = 0; i < actionDefs.length; i++) {
      const wrapper = document.createElement('div');
      wrapper.style.cssText = `position: absolute; left: ${uiPx(actPositions[i].x)}; top: ${uiPx(actPositions[i].y)}; display: flex; flex-direction: column; align-items: center;`;

      const btn = makeLegendKey(actionDefs[i], SIZE);
      btn.style.position = 'relative';

      const sub = document.createElement('span');
      sub.textContent = actionDefs[i].sublabel;
      sub.style.cssText = `font-size: var(--ui-font-caption); color: var(--ui-text-muted); margin-top: ${uiPx(2)}; font-family: var(--font-game, monospace);`;

      wrapper.appendChild(btn);
      wrapper.appendChild(sub);
      actGroup.appendChild(wrapper);
    }

    legend.appendChild(dpadGroup);
    legend.appendChild(divider);
    legend.appendChild(actGroup);
  }

  private injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #guide-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        align-items: stretch;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      .guide-content {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--ui-space-lg);
        width: 100%;
        max-width: ${uiPx(640)};
        height: 100%;
        padding: var(--ui-space-xl) var(--ui-space-lg);
        box-sizing: border-box;
        overflow-y: auto;
        scrollbar-width: none;
      }
      .guide-content::-webkit-scrollbar {
        display: none;
      }
      .guide-body {
        flex-shrink: 0;
        padding: var(--ui-space-md) var(--ui-space-lg);
        background: var(--ui-panel);
        border: var(--ui-line-2) solid var(--ui-border-dark);
        box-shadow:
          inset 0 0 0 var(--ui-line) var(--ui-border),
          inset 0 var(--ui-line) 0 var(--ui-border-light);
      }
      .guide-section {
        margin-bottom: var(--ui-space-lg);
      }
      .guide-section h3 {
        font-size: var(--ui-font-heading);
        color: var(--ui-text-accent);
        margin: 0 0 var(--ui-space-sm);
        text-transform: uppercase;
        letter-spacing: 0.06em;
      }
      .guide-section p {
        font-size: var(--ui-font-body);
        color: var(--ui-text-primary);
        margin: var(--ui-space-xs) 0;
        line-height: 1.3;
      }
      .controls-legend {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--ui-space-xl);
        flex-shrink: 0;
        border: var(--ui-line-2) solid var(--ui-border-dark);
        box-shadow: inset 0 0 0 var(--ui-line) var(--ui-border);
        background: var(--ui-panel-dark);
        padding: var(--ui-space-lg) var(--ui-space-xl);
      }
    `;
    document.head.appendChild(style);
  }
}
