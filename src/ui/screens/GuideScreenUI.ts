import {
  Action,
  getKeyCodeForAction,
  getKeyCodeForDirection,
  getKeyForAction,
  getScrollDirectionForKey,
  onInputSourceChange,
} from '../../components/Input';
import { MenuNavigation } from '../components/MenuNavigation';
import { isMobile } from '../components/Device';
import { makeButton } from '../components/TouchButton';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { ButtonVariant, injectSharedUIStyles, menuEntryHtml } from '../styles/SharedStyles';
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

const SCROLL_STEP = 60;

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
        scrollContainer.scrollTop += direction === Action.DOWN ? SCROLL_STEP : -SCROLL_STEP;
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

    if (isMobile()) {
      legend.style.display = 'none';
      return;
    }

    const SIZE = 48;
    const GAP = Math.round(SIZE * 0.5);

    // Codes are resolved from the bindings rather than written out, so a rebind moves
    // these buttons with it instead of leaving them emitting a stale key.
    const dpadDefs = [
      { label: '', code: getKeyCodeForDirection(Action.UP)!, html: '<svg width="22" height="22" viewBox="0 0 16 16"><polygon points="8,2 14,14 2,14" fill="currentColor"/></svg>' },
      { label: '', code: getKeyCodeForDirection(Action.DOWN)!, html: '<svg width="22" height="22" viewBox="0 0 16 16"><polygon points="8,14 2,2 14,2" fill="currentColor"/></svg>' },
      { label: '', code: getKeyCodeForDirection(Action.LEFT)!, html: '<svg width="22" height="22" viewBox="0 0 16 16"><polygon points="2,8 14,2 14,14" fill="currentColor"/></svg>' },
      { label: '', code: getKeyCodeForDirection(Action.RIGHT)!, html: '<svg width="22" height="22" viewBox="0 0 16 16"><polygon points="14,8 2,2 2,14" fill="currentColor"/></svg>' },
    ];

    const actionDefs: { label: string; code: string; sublabel: string }[] = [
      { label: useKey, code: getKeyCodeForAction(Action.CONSUME)!, sublabel: 'Use' },
      { label: backKey, code: getKeyCodeForAction(Action.BACK)!, sublabel: 'Back' },
      { label: invKey, code: getKeyCodeForAction(Action.INVENTORY_OPEN)!, sublabel: 'Inv' },
      { label: attackKey, code: getKeyCodeForAction(Action.ATTACK)!, sublabel: 'Atk' },
    ];

    // D-pad group
    const dpadGroup = document.createElement('div');
    dpadGroup.style.cssText = `position: relative; width: ${SIZE * 2 + GAP}px; height: ${SIZE * 2 + GAP}px;`;

    const dpadPositions = [
      { x: (SIZE + GAP) / 2, y: 0 },
      { x: (SIZE + GAP) / 2, y: SIZE + GAP },
      { x: 0, y: (SIZE + GAP) / 2 },
      { x: SIZE + GAP, y: (SIZE + GAP) / 2 },
    ];

    for (let i = 0; i < dpadDefs.length; i++) {
      const btn = makeButton({ ...dpadDefs[i], w: SIZE, h: SIZE, round: true });
      btn.style.left = `${dpadPositions[i].x}px`;
      btn.style.top = `${dpadPositions[i].y}px`;
      btn.style.pointerEvents = 'none';
      btn.tabIndex = -1;
      dpadGroup.appendChild(btn);
    }

    // Divider
    const divider = document.createElement('div');
    divider.style.cssText = `width: 1px; height: ${SIZE * 2 + GAP}px; background: var(--ui-inner-line);`;

    // Action group
    const actGroup = document.createElement('div');
    actGroup.style.cssText = `position: relative; width: ${SIZE * 2 + GAP}px; height: ${SIZE * 2 + GAP + 16}px;`;

    const actPositions = [
      { x: (SIZE + GAP) / 2, y: 0 },
      { x: (SIZE + GAP) / 2, y: SIZE + GAP },
      { x: 0, y: (SIZE + GAP) / 2 },
      { x: SIZE + GAP, y: (SIZE + GAP) / 2 },
    ];

    for (let i = 0; i < actionDefs.length; i++) {
      const wrapper = document.createElement('div');
      wrapper.style.cssText = `position: absolute; left: ${actPositions[i].x}px; top: ${actPositions[i].y}px; display: flex; flex-direction: column; align-items: center;`;

      const btn = makeButton({ label: actionDefs[i].label, code: actionDefs[i].code, w: SIZE, h: SIZE, round: true });
      btn.style.position = 'relative';
      btn.style.pointerEvents = 'none';
      btn.tabIndex = -1;

      const sub = document.createElement('span');
      sub.textContent = actionDefs[i].sublabel;
      sub.style.cssText = 'font-size: 10px; color: var(--ui-text-muted); margin-top: 3px; font-family: var(--font-game, monospace);';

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
        gap: 20px;
        width: 100%;
        max-width: 400px;
        height: 100%;
        padding: 24px 16px;
        box-sizing: border-box;
        overflow-y: auto;
        scrollbar-width: none;
      }
      .guide-content::-webkit-scrollbar {
        display: none;
      }
      .guide-body {
        flex-shrink: 0;
        padding: 10px 12px;
        background: var(--ui-panel);
        border: 2px solid var(--ui-border-dark);
        box-shadow:
          inset 0 0 0 1px var(--ui-border),
          inset 0 1px 0 var(--ui-border-light);
      }
      .guide-section {
        margin-bottom: 16px;
      }
      .guide-section h3 {
        font-size: 14px;
        color: var(--ui-text-accent);
        margin: 0 0 8px;
        text-transform: uppercase;
        letter-spacing: 1px;
      }
      .guide-section p {
        font-size: 12px;
        color: var(--ui-text-primary);
        margin: 3px 0;
        line-height: 1.3;
      }
      .controls-legend {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 24px;
        flex-shrink: 0;
        border: 2px solid var(--ui-border-dark);
        box-shadow: inset 0 0 0 1px var(--ui-border);
        background: var(--ui-panel-dark);
        padding: 16px 24px;
      }
    `;
    document.head.appendChild(style);
  }
}
