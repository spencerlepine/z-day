import {
  Action,
  getKeyForAction,
  getScrollDirectionForKey,
  onInputSourceChange,
} from '../../components/Input';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import { ButtonVariant, menuEntryHtml, uiPx, uiPxValue } from '../styles/SharedStyles';
import { artPx, BUNKER_TEXTURE, bunkerBevelCss, injectBunkerStyles, windowHtml } from '../styles/BunkerStyles';
import { UILayer } from '../Layers';
import { resolveAssetPath } from '../../utils/assetPath';

/**
 * GuideScreenUI — the controls diagram, then one illustrated slide per topic, scrolled through.
 *
 * Each slide is an in-game screenshot (captured and composed by
 * `tools/browser-play-tester/guide-slides.mjs`) with no words or key letters in it. Captions and
 * key prompts are DOM overlays placed by percentage, so they stay on their scene at every scale,
 * resolve their letters through getKeyForAction (following a rebind and the active input device),
 * and take their words from GUIDE_TEXT, the one table a localization pass replaces.
 *
 * Reached from the pause menu, which sets a one-shot back target via setOnBack so Back
 * returns to the paused game; with none set, Back falls through to the title screen.
 */

/** Every word the slides show, by slide. */
const GUIDE_TEXT = {
  movement: { title: 'Movement', move: 'Move Around', roll: 'Roll', taps: 'x2' },
  loot: { title: 'Loot', find: 'Find loot', pickUp: 'Pick up', eat: 'Heal / Eat' },
  combat: { title: 'Combat', avoid: 'Avoid enemies!', attack: 'Attack' },
  explore: {
    title: 'Explore',
    caption: 'Explore new areas, find better gear',
  },
  bosses: { title: 'Bosses', fight: 'Fight bosses', loot: 'Rare loot drops' },
  mountedWeapons: { title: 'Mounted Weapons', caption: 'Stand down to no one' },
};

enum OverlayKind {
  /** Outlined text over the scene; Prompts and tap counts use the small size. */
  CAPTION = 'caption',
  /** One button, held down; `double` adds the dimmed first tap and the tap count. */
  KEY = 'key',
  /** The four direction buttons, in a cross. */
  ARROWS = 'arrows',
  /** A world prompt, as the game draws one: a button, then what it does. */
  PROMPT = 'prompt',
}

/** `x`/`y` are the overlay's centre, as a percentage of its slide. */
type SlideOverlay = { x: number; y: number } & (
  | { kind: OverlayKind.CAPTION; text: string }
  | { kind: OverlayKind.KEY; action: Action; double?: boolean }
  | { kind: OverlayKind.ARROWS }
  | { kind: OverlayKind.PROMPT; action: Action; text: string }
);

interface SlideDef {
  title: string;
  image: string;
  overlays: SlideOverlay[];
}

/** Overlay positions are matched to each image's scene by eye; a regenerated slide may move them. */
const SLIDES: SlideDef[] = [
  {
    title: GUIDE_TEXT.movement.title,
    image: '/sprites/ui/guide/movement.png',
    overlays: [
      { kind: OverlayKind.CAPTION, x: 25, y: 12, text: GUIDE_TEXT.movement.move },
      { kind: OverlayKind.ARROWS, x: 26, y: 72 },
      { kind: OverlayKind.CAPTION, x: 75, y: 12, text: GUIDE_TEXT.movement.roll },
      { kind: OverlayKind.KEY, x: 77, y: 72, action: Action.MISC, double: true },
    ],
  },
  {
    title: GUIDE_TEXT.loot.title,
    image: '/sprites/ui/guide/loot.png',
    overlays: [
      { kind: OverlayKind.CAPTION, x: 25, y: 12, text: GUIDE_TEXT.loot.find },
      { kind: OverlayKind.PROMPT, x: 24, y: 80, action: Action.CONSUME, text: GUIDE_TEXT.loot.pickUp },
      { kind: OverlayKind.CAPTION, x: 75, y: 30, text: GUIDE_TEXT.loot.eat },
      { kind: OverlayKind.KEY, x: 86, y: 50, action: Action.CONSUME },
    ],
  },
  {
    title: GUIDE_TEXT.combat.title,
    image: '/sprites/ui/guide/combat.png',
    overlays: [
      { kind: OverlayKind.CAPTION, x: 25, y: 12, text: GUIDE_TEXT.combat.avoid },
      { kind: OverlayKind.CAPTION, x: 76, y: 12, text: GUIDE_TEXT.combat.attack },
      { kind: OverlayKind.KEY, x: 70, y: 70, action: Action.ATTACK },
    ],
  },
  {
    title: GUIDE_TEXT.explore.title,
    image: '/sprites/ui/guide/explore.png',
    overlays: [
      { kind: OverlayKind.CAPTION, x: 30, y: 86, text: GUIDE_TEXT.explore.caption },
    ],
  },
  {
    title: GUIDE_TEXT.bosses.title,
    image: '/sprites/ui/guide/bosses.png',
    overlays: [
      { kind: OverlayKind.CAPTION, x: 24, y: 9, text: GUIDE_TEXT.bosses.fight },
      { kind: OverlayKind.CAPTION, x: 75, y: 9, text: GUIDE_TEXT.bosses.loot },
    ],
  },
  {
    title: GUIDE_TEXT.mountedWeapons.title,
    image: '/sprites/ui/guide/mounted-weapons.png',
    overlays: [{ kind: OverlayKind.CAPTION, x: 50, y: 12, text: GUIDE_TEXT.mountedWeapons.caption }],
  },
];

/** The slides' native width in px; they render at a whole multiple of it (half, on the smallest screens). */
const SLIDE_WIDTH_PX = 384;

/**
 * A disc on an 8×8 grid as clip-path points, half-widths per row: the slide buttons are round, but
 * in whole steps like the rest of the chrome rather than anti-aliased.
 */
const DISC_ROWS = [2, 3, 4, 4, 4, 4, 3, 2];
const DISC_CLIP = (() => {
  const pct = (n: number) => `${(n / DISC_ROWS.length) * 100}%`;
  const mid = DISC_ROWS.length / 2;
  const right = DISC_ROWS.flatMap((w, y) => [`${pct(mid + w)} ${pct(y)}`, `${pct(mid + w)} ${pct(y + 1)}`]);
  const left = DISC_ROWS.flatMap((w, y) => [`${pct(mid - w)} ${pct(y)}`, `${pct(mid - w)} ${pct(y + 1)}`]).reverse();
  return `polygon(${[...right, ...left].join(', ')})`;
})();

/** A slide button's arrow glyph, in UI units. */
const SLIDE_ARROW_U = 10;

/** A round slide button showing a letter or an arrow glyph. */
const slideButtonHtml = (content: string, pressed: boolean, extraClass = '') =>
  `<span class="guide-btn${pressed ? ' guide-btn--pressed' : ''}${extraClass}">${content}</span>`;

const captionHtml = (text: string, small = false) =>
  `<span class="guide-caption${small ? ' guide-caption--small' : ''}">${text}</span>`;

function overlayHtml(o: SlideOverlay): string {
  let inner: string;
  switch (o.kind) {
    case OverlayKind.CAPTION:
      inner = captionHtml(o.text);
      break;
    case OverlayKind.KEY: {
      const key = getKeyForAction(o.action);
      inner = o.double
        ? `<span class="guide-double">${slideButtonHtml(key, false, ' guide-btn--first-tap')}${slideButtonHtml(key, true)}${captionHtml(GUIDE_TEXT.movement.taps, true)}</span>`
        : slideButtonHtml(key, true);
      break;
    }
    case OverlayKind.ARROWS:
      inner = `<span class="guide-arrows">
        ${slideButtonHtml(arrowSvg('8,2 14,14 2,14', SLIDE_ARROW_U), false, ' guide-arrows__up')}
        ${slideButtonHtml(arrowSvg('2,8 14,2 14,14', SLIDE_ARROW_U), false, ' guide-arrows__left')}
        ${slideButtonHtml(arrowSvg('14,8 2,2 2,14', SLIDE_ARROW_U), false, ' guide-arrows__right')}
        ${slideButtonHtml(arrowSvg('8,14 2,2 14,2', SLIDE_ARROW_U), false, ' guide-arrows__down')}
      </span>`;
      break;
    case OverlayKind.PROMPT:
      inner = `<span class="guide-prompt">${slideButtonHtml(getKeyForAction(o.action), false)}${captionHtml(o.text, true)}</span>`;
      break;
  }
  return `<div class="guide-slide__overlay" style="left: ${o.x}%; top: ${o.y}%;">${inner}</div>`;
}

const slideHtml = (slide: SlideDef) => `
  <div class="guide-slide">
    <img class="guide-slide__image" src="${resolveAssetPath(slide.image)}" alt="">
    ${slide.overlays.map(overlayHtml).join('')}
  </div>`;

/** One arrow press scrolls the content pane this far, in UI units. */
const SCROLL_STEP_U = 60;

/** One inert key in the controls diagram: a letter or an inline SVG glyph. */
interface LegendKeyDef {
  label: string;
  html?: string;
}

/**
 * `widthU`/`heightU` are the key's dimensions in UI units (square unless `heightU` is given,
 * e.g. the Q/E shoulder keys). The look is `.guide-key` (a stepped bunker cap); the face buttons
 * add `.guide-key--action`. Placement (grid position, or absolute offsets) is the caller's job.
 */
function makeLegendKey(def: LegendKeyDef, widthU: number, heightU = widthU, action = false): HTMLDivElement {
  const el = document.createElement('div');
  el.className = action ? 'guide-key guide-key--action' : 'guide-key';
  if (def.html) el.innerHTML = def.html;
  else el.textContent = def.label;
  // `.guide-key`'s bevel is drawn by absolutely-positioned ::before/::after, so the key itself
  // needs its own positioning context; shoulder keys override this to `absolute` afterward.
  el.style.position = 'relative';
  el.style.width = uiPx(widthU);
  el.style.height = uiPx(heightU);
  return el;
}

/**
 * A 3x3 CSS grid sized from fixed `size`/`gap` tracks — real content, so flexbox can't crush it
 * to zero width the way it could an all-`position:absolute` box (those have no intrinsic size).
 * `addCrossKey` below places the four cross keys by spanning the opposite axis and centering,
 * which reproduces the old plus-shape math exactly without hand-rolled coordinates.
 */
function buildCrossGrid(size: number, gap: number): HTMLDivElement {
  const grid = document.createElement('div');
  grid.className = 'legend-cross';
  grid.style.gridTemplateColumns = `${uiPx(size)} ${uiPx(gap)} ${uiPx(size)}`;
  grid.style.gridTemplateRows = `${uiPx(size)} ${uiPx(gap)} ${uiPx(size)}`;
  return grid;
}

type CrossPosition = 'top' | 'bottom' | 'left' | 'right';

/** Places one key at a side of a `buildCrossGrid` grid, centered across the opposite axis. */
function addCrossKey(grid: HTMLDivElement, def: LegendKeyDef, size: number, position: CrossPosition, action: boolean) {
  const btn = makeLegendKey(def, size, size, action);
  if (position === 'top' || position === 'bottom') {
    btn.style.gridColumn = '1 / 4';
    btn.style.gridRow = position === 'top' ? '1' : '3';
    btn.style.justifySelf = 'center';
  } else {
    btn.style.gridRow = '1 / 4';
    btn.style.gridColumn = position === 'left' ? '1' : '3';
    btn.style.alignSelf = 'center';
  }
  grid.appendChild(btn);
}

/** A pixel arrow glyph; `crispEdges` keeps its diagonals stepped rather than anti-aliased. */
const arrowSvg = (points: string, sizeU = 18) =>
  `<svg style="width: ${uiPx(sizeU)}; height: ${uiPx(sizeU)};" viewBox="0 0 16 16" shape-rendering="crispEdges"><polygon points="${points}" fill="currentColor"/></svg>`;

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
    const slotLeftKey = getKeyForAction(Action.SLOT_LEFT);
    const slotRightKey = getKeyForAction(Action.SLOT_RIGHT);

    this.overlay.innerHTML = `
      <div class="guide-content">
        <div class="controls-legend" id="guide-controls-legend"></div>
        ${SLIDES.map((slide) => windowHtml({ title: slide.title, extraClass: 'guide-window', body: slideHtml(slide) })).join('')}
        <div class="ui-menu">
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>
      </div>
    `;

    this.buildControllerLegend(useKey, invKey, attackKey, backKey, slotLeftKey, slotRightKey);

    this.overlay.querySelector('[data-action="back"]')?.addEventListener('click', () => {
      this.goBack();
    });
  }

  private buildControllerLegend(
    useKey: string,
    invKey: string,
    attackKey: string,
    backKey: string,
    slotLeftKey: string,
    slotRightKey: string
  ) {
    const legend = this.overlay.querySelector('#guide-controls-legend') as HTMLElement | null;
    if (!legend) return;

    // UI units, emitted through uiPx() so the diagram follows the live scale.
    const SIZE = 40;
    const GAP = SIZE * 0.5;
    const SHOULDER_HEIGHT = SIZE * 0.75;

    // D-pad group: a real grid, so it can't be squeezed to zero width by a flex ancestor the
    // way an all-absolutely-positioned box could (see buildCrossGrid).
    const dpadGroup = buildCrossGrid(SIZE, GAP);
    addCrossKey(dpadGroup, { label: '', html: arrowSvg('8,2 14,14 2,14') }, SIZE, 'top', false);
    addCrossKey(dpadGroup, { label: '', html: arrowSvg('8,14 2,2 14,2') }, SIZE, 'bottom', false);
    addCrossKey(dpadGroup, { label: '', html: arrowSvg('2,8 14,2 14,14') }, SIZE, 'left', false);
    addCrossKey(dpadGroup, { label: '', html: arrowSvg('14,8 2,2 2,14') }, SIZE, 'right', false);

    // Action group: W/A/D/X in the same cross layout as the d-pad.
    const actGroup = buildCrossGrid(SIZE, GAP);
    addCrossKey(actGroup, { label: useKey }, SIZE, 'top', true);
    addCrossKey(actGroup, { label: backKey }, SIZE, 'bottom', true);
    addCrossKey(actGroup, { label: invKey }, SIZE, 'left', true);
    addCrossKey(actGroup, { label: attackKey }, SIZE, 'right', true);

    // Divider
    const divider = document.createElement('div');
    divider.className = 'controls-legend__divider';
    divider.style.height = uiPx(SIZE * 2 + GAP);

    legend.appendChild(dpadGroup);
    legend.appendChild(divider);
    legend.appendChild(actGroup);

    // Q/E shoulder keys — perched at the top-left/top-right corners of the whole panel, above
    // both groups. Inset off the literal edge so they clear the panel's own chamfered corner
    // (sitting flush at 0/0 lets the two corner clips overlap and cut into each other).
    const CORNER_INSET = 8;
    const shoulderLeft = makeLegendKey({ label: slotLeftKey }, SIZE, SHOULDER_HEIGHT, true);
    shoulderLeft.style.position = 'absolute';
    shoulderLeft.style.left = uiPx(CORNER_INSET);
    shoulderLeft.style.top = uiPx(CORNER_INSET);
    legend.appendChild(shoulderLeft);

    const shoulderRight = makeLegendKey({ label: slotRightKey }, SIZE, SHOULDER_HEIGHT, true);
    shoulderRight.style.position = 'absolute';
    shoulderRight.style.right = uiPx(CORNER_INSET);
    shoulderRight.style.top = uiPx(CORNER_INSET);
    legend.appendChild(shoulderRight);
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
        max-width: ${uiPx(720)};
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
      /* Native width, or the largest whole multiple that fits; half on the smallest screens. */
      .guide-slide {
        position: relative;
        width: max(${SLIDE_WIDTH_PX / 2}px, round(down, 100%, ${SLIDE_WIDTH_PX}px));
        margin: 0 auto;
      }
      .guide-slide__image {
        display: block;
        width: 100%;
        image-rendering: pixelated;
      }
      .guide-slide__overlay {
        position: absolute;
        translate: -50% -50%;
        pointer-events: none;
      }
      /* Outlined in whole UI lines, eight ways, so it reads over any scene without a soft shadow. */
      .guide-caption {
        display: block;
        font-size: var(--ui-font-heading);
        color: var(--ui-text);
        white-space: nowrap;
        text-shadow:
          var(--ui-line) 0 0 var(--ui-bg-black), calc(-1 * var(--ui-line)) 0 0 var(--ui-bg-black),
          0 var(--ui-line) 0 var(--ui-bg-black), 0 calc(-1 * var(--ui-line)) 0 var(--ui-bg-black),
          var(--ui-line) var(--ui-line) 0 var(--ui-bg-black), calc(-1 * var(--ui-line)) var(--ui-line) 0 var(--ui-bg-black),
          var(--ui-line) calc(-1 * var(--ui-line)) 0 var(--ui-bg-black), calc(-1 * var(--ui-line)) calc(-1 * var(--ui-line)) 0 var(--ui-bg-black);
      }
      .guide-caption--small {
        font-size: var(--ui-font-body);
      }
      /* A dark rim, then the face clipped one art pixel inside it, its lower edge in shade. */
      .guide-btn {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        width: ${artPx(16)};
        height: ${artPx(16)};
        flex: none;
        font-size: var(--ui-font-body);
        color: var(--ui-text);
        text-transform: uppercase;
        background: var(--ui-border-dark);
        clip-path: ${DISC_CLIP};
        isolation: isolate;
      }
      .guide-btn::before {
        content: '';
        position: absolute;
        inset: ${artPx(1)};
        z-index: -1;
        background: linear-gradient(var(--ui-button-frame) 70%, var(--ui-metal-shade) 70%);
        clip-path: ${DISC_CLIP};
      }
      /* Held down: sunk an art pixel, the shade gone, the face and rim lit. */
      .guide-btn--pressed {
        background: var(--ui-button-text-hover);
        translate: 0 ${artPx(1)};
      }
      .guide-btn--pressed::before {
        background: var(--ui-button-frame-hover);
      }
      .guide-double {
        display: flex;
        align-items: center;
      }
      /* The first tap, behind the second and mostly hidden by it. */
      .guide-btn--first-tap {
        opacity: 0.45;
        margin-right: ${artPx(-11)};
        translate: 0 ${artPx(-3)};
      }
      .guide-double .guide-caption {
        margin-left: var(--ui-space-xs);
      }
      .guide-arrows {
        display: grid;
        grid-template-columns: repeat(3, ${artPx(16)});
        grid-template-rows: repeat(3, ${artPx(16)});
      }
      .guide-arrows__up { grid-area: 1 / 2; }
      .guide-arrows__left { grid-area: 2 / 1; }
      .guide-arrows__right { grid-area: 2 / 3; }
      .guide-arrows__down { grid-area: 3 / 2; }
      .guide-prompt {
        display: flex;
        align-items: center;
        gap: var(--ui-space-xs);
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
        flex-shrink: 0;
        background: var(--ui-inner-line);
      }
      /* Fixed-size grid tracks give this real intrinsic size, so a tight flex ancestor can't
         crush it to zero width and send its keys spilling into the next group. */
      .legend-cross {
        display: grid;
        flex-shrink: 0;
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
