import {
  Action,
  getKeyForAction,
  getScrollDirectionForKey,
  onInputSourceChange,
} from '../../components/Input';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { ButtonVariant, keycapHtml, KeycapPlacement, menuEntryHtml, uiPx, uiPxValue } from '../styles/SharedStyles';
import { artPx, BUNKER_TEXTURE, bunkerBevelCss, injectBunkerStyles, UI_BUNKER_CLASS, windowHtml } from '../styles/BunkerStyles';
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

/** One inert key in the controls diagram: a letter or an inline SVG glyph. */
interface LegendKeyDef {
  label: string;
  html?: string;
}

/**
 * `sizeU` is the key's side in UI units. The look is `.guide-key` (a stepped bunker cap); the face
 * buttons add `.guide-key--action`. Only placement is inline, since it is per key.
 */
function makeLegendKey(def: LegendKeyDef, sizeU: number, action = false): HTMLDivElement {
  const el = document.createElement('div');
  el.className = action ? 'guide-key guide-key--action' : 'guide-key';
  if (def.html) el.innerHTML = def.html;
  else el.textContent = def.label;
  el.style.cssText = `position: absolute; width: ${uiPx(sizeU)}; height: ${uiPx(sizeU)};`;
  return el;
}

/** A static key badge for a control row. */
const rowKey = (action: Action) => keycapHtml(action, { placement: KeycapPlacement.STATIC, small: true });

/** A pixel arrow glyph; `crispEdges` keeps its diagonals stepped rather than anti-aliased. */
const arrowSvg = (points: string) =>
  `<svg style="width: ${uiPx(18)}; height: ${uiPx(18)};" viewBox="0 0 16 16" shape-rendering="crispEdges"><polygon points="${points}" fill="currentColor"/></svg>`;

export class GuideScreenUI implements Screen {
  readonly id = ScreenId.GUIDE;
  private overlay: HTMLDivElement;
  private nav = new MenuNavigation();
  private scrollHandler: ((e: KeyboardEvent) => void) | null = null;
  private unsubSource: (() => void) | null = null;
  private onBack: (() => void) | null = null;

  constructor() {
    injectBunkerStyles();
    this.overlay = document.createElement('div');
    this.overlay.id = 'guide-screen';
    // Deliberately NO .ui-screen fade-in: this screen can replace live gameplay (quit from
    // the pause menu), and fading in over it flashes the lit world for the fade's duration —
    // the pause dim is already gone by then. See .ui-screen in ui-styles.ts.
    this.overlay.className = `ui-panel ${UI_BUNKER_CLASS}`;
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

    const control = (keys: string, label: string) =>
      `<div class="guide-control"><span class="guide-control__keys">${keys}</span><span>${label}</span></div>`;

    this.overlay.innerHTML = `
      <div class="guide-content">
        ${windowHtml({
          title: 'How to Play',
          extraClass: 'guide-window',
          body: `
          <div class="guide-body">
            <div class="guide-section">
              <h3>Controls</h3>
              ${control('<span class="ui-keycap ui-keycap--static ui-keycap--small guide-keycap--wide"><span class="ui-keycap__glyph">Arrows</span></span>', 'Move / Navigate menus')}
              ${control(rowKey(Action.ATTACK), 'Attack / Select')}
              ${control(rowKey(Action.CONSUME), 'Use / Interact / Pickup')}
              ${control(rowKey(Action.INVENTORY_OPEN), 'Inventory')}
              ${control(rowKey(Action.BACK), 'Back / Close')}
              ${control(`${rowKey(Action.SLOT_LEFT)}<span class="guide-control__slash">/</span>${rowKey(Action.SLOT_RIGHT)}`, 'Cycle slots / Navigate menus')}
              ${control(rowKey(Action.PAUSE), 'Pause')}
            </div>
            <div class="guide-section">
              <h3>Survival Tips</h3>
              <p class="guide-tip">Scavenge containers for supplies.</p>
              <p class="guide-tip">Equip weapons from inventory to fight.</p>
              <p class="guide-tip">Use consumables to heal.</p>
              <p class="guide-tip">Watch your ammo count.</p>
            </div>
          </div>`,
        })}
        <div class="controls-legend" id="guide-controls-legend"></div>
        <div class="ui-menu">
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>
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
      { label: '', html: arrowSvg('8,2 14,14 2,14') },
      { label: '', html: arrowSvg('8,14 2,2 14,2') },
      { label: '', html: arrowSvg('2,8 14,2 14,14') },
      { label: '', html: arrowSvg('14,8 2,2 2,14') },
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
    divider.className = 'controls-legend__divider';
    divider.style.height = uiPx(SIZE * 2 + GAP);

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

      const btn = makeLegendKey(actionDefs[i], SIZE, true);
      btn.style.position = 'relative';

      const sub = document.createElement('span');
      sub.className = 'controls-legend__sublabel';
      sub.textContent = actionDefs[i].sublabel;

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
      .guide-window {
        width: 100%;
        flex-shrink: 0;
      }
      .guide-body {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: var(--ui-space-xl);
      }
      .guide-section h3 {
        font-size: var(--ui-font-body);
        font-weight: normal;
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
      /* A fixed key column, so every label starts on the same line. */
      .guide-control {
        display: flex;
        align-items: center;
        gap: var(--ui-space-sm);
        margin: var(--ui-space-xs) 0;
        font-size: var(--ui-font-body);
        color: var(--ui-text-primary);
      }
      .guide-control__keys {
        display: flex;
        align-items: center;
        gap: var(--ui-space-xs);
        flex: none;
        width: ${uiPx(64)};
      }
      .guide-control__slash {
        color: var(--ui-text-dim);
      }
      .guide-keycap--wide {
        width: auto;
        padding: 0 var(--ui-space-xs);
      }
      /* A brass bullet per tip. */
      .guide-tip {
        position: relative;
        padding-left: var(--ui-space-md);
      }
      .guide-tip::before {
        content: '';
        position: absolute;
        left: 0;
        top: 0.5em;
        width: ${artPx(3)};
        height: ${artPx(3)};
        background: var(--ui-brass);
      }
      .controls-legend {
        --bv-outline: var(--ui-border-dark);
        --bv-frame-top: var(--ui-border);
        --bv-frame: var(--ui-inner-line);
        --bv-frame-shade: var(--ui-inset-shade);
        --bv-recess: var(--ui-button-recess);
        --bv-face: var(--ui-panel-dark);
        --bv-face-shade: var(--ui-panel-dark-shade);
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--ui-space-xl);
        flex-shrink: 0;
        padding: var(--ui-space-lg) var(--ui-space-xl);
      }
${bunkerBevelCss('.controls-legend', { chamfer: 2, frame: 1, faceLayers: [BUNKER_TEXTURE.grid] })}
      .controls-legend__divider {
        width: ${artPx(1)};
        background: var(--ui-inner-line);
      }
      .controls-legend__sublabel {
        margin-top: ${uiPx(2)};
        font-size: var(--ui-font-caption);
        color: var(--ui-text-muted);
      }
      .guide-key {
        --bv-outline: var(--ui-border-dark);
        --bv-frame-top: var(--ui-button-frame-light);
        --bv-frame: var(--ui-button-frame);
        --bv-frame-shade: var(--ui-metal-shade);
        --bv-recess: var(--ui-button-recess);
        --bv-face: var(--ui-button-bg);
        --bv-face-shade: var(--ui-button-face-shade);
        display: flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        color: var(--ui-text);
        font-size: var(--ui-font-heading);
        text-transform: uppercase;
        pointer-events: none;
      }
${bunkerBevelCss('.guide-key', { chamfer: 3, frame: 2, positioned: false })}
      .guide-key--action {
        --bv-frame-top: var(--ui-confirm-frame-light);
        --bv-frame: var(--ui-confirm-frame);
        --bv-frame-shade: var(--ui-confirm-frame-shade);
        --bv-face: var(--ui-confirm-bg);
        --bv-face-shade: var(--ui-confirm-face-shade);
        color: var(--ui-confirm-text);
      }
    `;
    document.head.appendChild(style);
  }
}
