/**
 * MobileTouchOverlay — on-screen gamepad for touch devices.
 *
 * The game only understands keyboard input, so every button synthesizes real
 * KeyboardEvents rather than calling into the game directly — the input layer can't
 * tell touch from a physical key.
 *
 * Two layouts: in landscape the controls float over the game canvas at the bottom
 * corners; in portrait they occupy a solid panel below a shortened canvas, so the
 * player's thumbs never cover the world. The overlay is rebuilt on orientation change.
 *
 * Button letters are resolved through `getKeyForAction` / `getKeyCodeForAction` rather than
 * hardcoded, so the overlay relabels itself when a game controller becomes the active input
 * source — the same way `InteractionPromptDriver` does. The overlay is rebuilt on that change.
 *
 * Only installed on mobile user agents; desktop gets nothing.
 */
import { Action, getKeyCodeForAction, getKeyForAction, onInputSourceChange } from '../components/Input';
import { gameStore, OnScreenControlsMode } from '../state/gameStore';
import { UI_BG_TILE, UI_BG_TILE_PROPS, UI_THEME } from './ui-styles';
import { UILayer } from './ui-layers';

const HOME_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;

/** One touch button: its label (or inline SVG), the key code it emits, and its size. */
export interface BtnDef {
  label: string;
  code: string;
  html?: string;
  w: number;
  h: number;
  round?: boolean;
}

// Tweak these to scale the overlay per orientation
const SCALE_LANDSCAPE = 14;  // unit: vh (scales with screen height)
const SCALE_PORTRAIT = 14;  // unit: vw (scales with screen width)

/**
 * Button metrics derived from the viewport, so controls stay thumb-sized on any screen.
 * Scaling follows the smaller-feeling axis per orientation: height in landscape, width
 * in portrait.
 */
function computeSizes() {
  const landscape = window.innerWidth > window.innerHeight;
  const scale = landscape ? SCALE_LANDSCAPE : SCALE_PORTRAIT;
  const base = landscape
    ? scale * window.innerHeight / 100
    : scale * window.innerWidth / 100;

  const BTN_SIZE = base;
  const SHOULDER_W = base * 1.45;
  const SHOULDER_H = base * 0.8;
  const PAD = base * 0.4;
  return { BTN_SIZE, SHOULDER_W, SHOULDER_H, PAD };
}

/**
 * Label and emitted key code for an action, both resolved from the live bindings.
 *
 * The label follows the active input source (controller letters when a pad was used last);
 * the code stays the keyboard code, because the game only understands keyboard input and
 * these buttons synthesize real `KeyboardEvent`s.
 */
function actionBtn(action: Action, rest: Omit<BtnDef, 'label' | 'code'>): BtnDef {
  return { label: getKeyForAction(action), code: getKeyCodeForAction(action) ?? '', ...rest };
}

function makeBtnDefs() {
  const { BTN_SIZE, SHOULDER_W, SHOULDER_H } = computeSizes();

  const DPAD_BUTTONS: BtnDef[] = [
    { label: '', code: 'ArrowUp', w: BTN_SIZE, h: BTN_SIZE, round: true, html: '<svg width="28" height="28" viewBox="0 0 16 16"><polygon points="8,2 14,14 2,14" fill="currentColor"/></svg>' },
    { label: '', code: 'ArrowDown', w: BTN_SIZE, h: BTN_SIZE, round: true, html: '<svg width="28" height="28" viewBox="0 0 16 16"><polygon points="8,14 2,2 14,2" fill="currentColor"/></svg>' },
    { label: '', code: 'ArrowLeft', w: BTN_SIZE, h: BTN_SIZE, round: true, html: '<svg width="28" height="28" viewBox="0 0 16 16"><polygon points="2,8 14,2 14,14" fill="currentColor"/></svg>' },
    { label: '', code: 'ArrowRight', w: BTN_SIZE, h: BTN_SIZE, round: true, html: '<svg width="28" height="28" viewBox="0 0 16 16"><polygon points="14,8 2,2 2,14" fill="currentColor"/></svg>' },
  ];

  const round = { w: BTN_SIZE, h: BTN_SIZE, round: true };
  const shoulder = { w: SHOULDER_W, h: SHOULDER_H };

  const ACTION_BUTTONS: BtnDef[] = [
    actionBtn(Action.CONSUME, round),
    actionBtn(Action.MISC, round),
    actionBtn(Action.ATTACK, round),
    actionBtn(Action.INVENTORY_OPEN, round),
  ];

  const LZ_BTN: BtnDef = actionBtn(Action.SLOT_LEFT, shoulder);
  const RZ_BTN: BtnDef = actionBtn(Action.SLOT_RIGHT, shoulder);
  // Pause shows the home icon rather than a letter, so only its code needs resolving.
  const PAUSE_BTN: BtnDef = { ...actionBtn(Action.PAUSE, round), label: '', html: HOME_ICON };

  return { DPAD_BUTTONS, ACTION_BUTTONS, LZ_BTN, RZ_BTN, PAUSE_BTN };
}

export function isMobile(): boolean {
  const userAgent = window.navigator.userAgent;
  const isMobileDevice = /iPad|iPhone|iPod|android|webOS/i.test(userAgent);
  return isMobileDevice;
}

function isLandscape(): boolean {
  return window.innerWidth > window.innerHeight;
}

/**
 * The two appearances a touch button has. Named rather than inlined because `makeButton`,
 * `releaseAll`, and `highlightBtn` all have to agree on them — they drifted apart when each
 * spelled the colors out for itself.
 */
const BTN_IDLE = {
  background: UI_THEME.buttonBg,
  boxShadow: `inset 0 0 0 1px ${UI_THEME.border}, inset 0 1px 0 ${UI_THEME.borderHighlight}`,
};

const BTN_PRESSED = {
  background: UI_THEME.buttonHover,
  boxShadow: `inset 0 0 0 1px ${UI_THEME.buttonHoverInner}, inset 0 1px 0 ${UI_THEME.borderDark}`,
};

/**
 * Builds a touch button that dispatches synthetic keydown/keyup events.
 * `pointerleave` also releases the key, so sliding a thumb off a button can't leave
 * the input stuck down.
 */
export function makeButton(def: BtnDef): HTMLButtonElement {
  const el = document.createElement('button');
  if (def.html) {
    el.innerHTML = def.html;
  } else {
    el.textContent = def.label;
  }
  el.style.cssText = `
    position: absolute;
    width: ${def.w}px;
    height: ${def.h}px;
    background: ${BTN_IDLE.background};
    color: ${UI_THEME.text};
    border: 2px solid ${UI_THEME.borderDark};
    border-radius: ${def.round ? '50%' : '0'};
    box-shadow: ${BTN_IDLE.boxShadow};
    font-family: var(--font-game, 'GameFont', monospace);
    font-size: 24px;
    font-weight: bold;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    image-rendering: pixelated;
    pointer-events: auto;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    margin: 0;
  `;

  const dispatch = (type: 'keydown' | 'keyup') => {
    window.dispatchEvent(new KeyboardEvent(type, { code: def.code, bubbles: true }));
  };

  el.addEventListener('pointerdown', (e) => { e.preventDefault(); dispatch('keydown'); });
  el.addEventListener('pointerup', (e) => { e.preventDefault(); dispatch('keyup'); });
  el.addEventListener('pointerleave', (e) => { e.preventDefault(); dispatch('keyup'); });

  return el;
}

function placeDpad(container: HTMLElement, cx: number, cy: number) {
  const { BTN_SIZE, PAD } = computeSizes();
  const { DPAD_BUTTONS } = makeBtnDefs();
  const [up, down, left, right] = DPAD_BUTTONS;

  const btnEls: HTMLButtonElement[] = [];
  const positions = [
    { def: up, x: cx - BTN_SIZE / 2, y: cy - BTN_SIZE - PAD / 2 },
    { def: down, x: cx - BTN_SIZE / 2, y: cy + PAD / 2 },
    { def: left, x: cx - BTN_SIZE - PAD / 2, y: cy - BTN_SIZE / 2 },
    { def: right, x: cx + PAD / 2, y: cy - BTN_SIZE / 2 },
  ];
  for (const { def, x, y } of positions) {
    const el = makeButton(def);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.pointerEvents = 'none';
    container.appendChild(el);
    btnEls.push(el);
  }

  // Joystick touch zone — covers the full D-pad area and captures pointer for diagonal movement
  const zoneSize = BTN_SIZE * 2 + PAD * 2;
  const zone = document.createElement('div');
  zone.style.cssText = `
    position: absolute;
    left: ${cx - zoneSize / 2}px;
    top: ${cy - zoneSize / 2}px;
    width: ${zoneSize}px;
    height: ${zoneSize}px;
    pointer-events: auto;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    border-radius: 50%;
  `;

  const DEADZONE = BTN_SIZE * 0.2;
  const activeKeys = new Set<string>();

  const fireKey = (code: string) => {
    if (!activeKeys.has(code)) {
      activeKeys.add(code);
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    }
  };
  const releaseKey = (code: string) => {
    if (activeKeys.has(code)) {
      activeKeys.delete(code);
      window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
    }
  };
  const releaseAll = () => {
    for (const code of [...activeKeys]) releaseKey(code);
    for (const el of btnEls) {
      el.style.background = BTN_IDLE.background;
      el.style.boxShadow = BTN_IDLE.boxShadow;
    }
  };

  const highlightBtn = (index: number, active: boolean) => {
    const look = active ? BTN_PRESSED : BTN_IDLE;
    btnEls[index].style.background = look.background;
    btnEls[index].style.boxShadow = look.boxShadow;
  };

  let originX = 0;
  let originY = 0;
  let dragged = false;

  const updateDirection = (clientX: number, clientY: number) => {
    const dx = clientX - originX;
    const dy = clientY - originY;

    if (!dragged && (Math.abs(dx) > DEADZONE || Math.abs(dy) > DEADZONE)) {
      dragged = true;
    }

    if (!dragged) return;

    const wantUp = dy < -DEADZONE;
    const wantDown = dy > DEADZONE;
    const wantLeft = dx < -DEADZONE;
    const wantRight = dx > DEADZONE;

    wantUp ? fireKey('ArrowUp') : releaseKey('ArrowUp');
    wantDown ? fireKey('ArrowDown') : releaseKey('ArrowDown');
    wantLeft ? fireKey('ArrowLeft') : releaseKey('ArrowLeft');
    wantRight ? fireKey('ArrowRight') : releaseKey('ArrowRight');

    highlightBtn(0, wantUp);
    highlightBtn(1, wantDown);
    highlightBtn(2, wantLeft);
    highlightBtn(3, wantRight);
  };

  // Determine tap direction from where within the zone the user touched
  const getTapDirection = (clientX: number, clientY: number): string => {
    const rect = zone.getBoundingClientRect();
    const relX = clientX - (rect.left + rect.width / 2);
    const relY = clientY - (rect.top + rect.height / 2);
    if (Math.abs(relX) > Math.abs(relY)) {
      return relX > 0 ? 'ArrowRight' : 'ArrowLeft';
    }
    return relY > 0 ? 'ArrowDown' : 'ArrowUp';
  };

  const TAP_HIGHLIGHT: Record<string, number> = {
    ArrowUp: 0, ArrowDown: 1, ArrowLeft: 2, ArrowRight: 3,
  };

  zone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    zone.setPointerCapture(e.pointerId);
    originX = e.clientX;
    originY = e.clientY;
    dragged = false;
  });

  zone.addEventListener('pointermove', (e) => {
    if (!zone.hasPointerCapture(e.pointerId)) return;
    e.preventDefault();
    updateDirection(e.clientX, e.clientY);
  });

  zone.addEventListener('pointerup', (e) => {
    e.preventDefault();
    zone.releasePointerCapture(e.pointerId);
    if (!dragged) {
      // Tap — fire a single press based on which quadrant was touched
      const code = getTapDirection(e.clientX, e.clientY);
      highlightBtn(TAP_HIGHLIGHT[code], true);
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      setTimeout(() => {
        window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true }));
        highlightBtn(TAP_HIGHLIGHT[code], false);
      }, 80);
    } else {
      releaseAll();
    }
  });

  zone.addEventListener('pointercancel', (e) => {
    zone.releasePointerCapture(e.pointerId);
    releaseAll();
  });

  container.appendChild(zone);
}

function placeActions(container: HTMLElement, cx: number, cy: number) {
  const { BTN_SIZE, PAD } = computeSizes();
  const { ACTION_BUTTONS } = makeBtnDefs();
  const [w, x, d, a] = ACTION_BUTTONS;
  const positions = [
    { def: w, x: cx - BTN_SIZE / 2, y: cy - BTN_SIZE - PAD / 2 },
    { def: x, x: cx - BTN_SIZE / 2, y: cy + PAD / 2 },
    { def: a, x: cx - BTN_SIZE - PAD / 2, y: cy - BTN_SIZE / 2 },
    { def: d, x: cx + PAD / 2, y: cy - BTN_SIZE / 2 },
  ];
  for (const { def, x, y } of positions) {
    const el = makeButton(def);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    container.appendChild(el);
  }
}

function buildLandscapeOverlay(): HTMLElement {
  const overlay = document.createElement('div');
  overlay.id = 'mobile-touch-overlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: ${UILayer.TOUCH_CONTROLS};
    pointer-events: none;
    user-select: none;
    -webkit-user-select: none;
  `;

  const { BTN_SIZE, SHOULDER_W, SHOULDER_H, PAD } = computeSizes();
  const { LZ_BTN, RZ_BTN, PAUSE_BTN } = makeBtnDefs();

  const EDGE_PAD = PAD;
  const BOTTOM_PAD = PAD;
  const CLUSTER_W = BTN_SIZE * 2 + PAD;
  const CLUSTER_H = BTN_SIZE * 2 + PAD + SHOULDER_H + PAD;

  // D-pad cluster — bottom left, pinned to left edge
  const dpadWrapper = document.createElement('div');
  dpadWrapper.style.cssText = `
    position: absolute;
    left: ${EDGE_PAD}px;
    bottom: ${BOTTOM_PAD}px;
    width: ${CLUSTER_W}px;
    height: ${CLUSTER_H}px;
    pointer-events: none;
    user-select: none;
    -webkit-user-select: none;
  `;
  const dpadCenterX = CLUSTER_W / 2;
  const dpadCenterY = SHOULDER_H + PAD + BTN_SIZE;
  placeDpad(dpadWrapper, dpadCenterX, dpadCenterY);
  const lzEl = makeButton(LZ_BTN);
  lzEl.style.left = `${(CLUSTER_W - SHOULDER_W) / 2}px`;
  lzEl.style.top = '0px';
  dpadWrapper.appendChild(lzEl);
  overlay.appendChild(dpadWrapper);

  // Action cluster — bottom right, pinned to right edge
  const actWrapper = document.createElement('div');
  actWrapper.style.cssText = `
    position: absolute;
    right: ${EDGE_PAD}px;
    bottom: ${BOTTOM_PAD}px;
    width: ${CLUSTER_W}px;
    height: ${CLUSTER_H}px;
    pointer-events: none;
    user-select: none;
    -webkit-user-select: none;
  `;
  const actCenterX = CLUSTER_W / 2;
  const actCenterY = SHOULDER_H + PAD + BTN_SIZE;
  placeActions(actWrapper, actCenterX, actCenterY);
  const rzEl = makeButton(RZ_BTN);
  rzEl.style.left = `${(CLUSTER_W - SHOULDER_W) / 2}px`;
  rzEl.style.top = '0px';
  actWrapper.appendChild(rzEl);
  overlay.appendChild(actWrapper);

  // Pause — top right
  const pauseEl = makeButton(PAUSE_BTN);
  pauseEl.style.right = `${PAD}px`;
  pauseEl.style.top = `${PAD}px`;
  overlay.appendChild(pauseEl);

  return overlay;
}

function buildPortraitOverlay(): HTMLElement {
  // Only covers the bottom 40% — does NOT overlap the game canvas
  const controlPanel = document.createElement('div');
  controlPanel.id = 'mobile-touch-overlay';
  controlPanel.style.cssText = `
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    height: 40%;
    z-index: ${UILayer.TOUCH_CONTROLS};
    pointer-events: none;
    background: ${UI_THEME.bg} ${UI_BG_TILE};${UI_BG_TILE_PROPS}
    user-select: none;
    -webkit-user-select: none;
  `;

  const { BTN_SIZE, SHOULDER_W, SHOULDER_H, PAD } = computeSizes();
  const { LZ_BTN, RZ_BTN, PAUSE_BTN } = makeBtnDefs();
  const panelWidth = window.innerWidth;

  // Pause — top center of control panel
  const pauseEl = makeButton(PAUSE_BTN);
  pauseEl.style.left = '50%';
  pauseEl.style.top = `${PAD}px`;
  pauseEl.style.transform = 'translateX(-50%)';
  controlPanel.appendChild(pauseEl);

  // D-pad — left side of panel
  const dpadCx = panelWidth * 0.22;
  const lzBottom = SHOULDER_H + PAD + SHOULDER_H;
  const dpadCy = lzBottom + PAD + BTN_SIZE + PAD / 2;
  placeDpad(controlPanel, dpadCx, dpadCy);

  // LZ — above d-pad
  const lzEl = makeButton(LZ_BTN);
  lzEl.style.left = `${dpadCx - SHOULDER_W / 2}px`;
  lzEl.style.top = `${SHOULDER_H + PAD}px`;
  controlPanel.appendChild(lzEl);

  // Action buttons — right side of panel
  const actCx = panelWidth * 0.78;
  const actCy = dpadCy;
  placeActions(controlPanel, actCx, actCy);

  // RZ — above actions
  const rzEl = makeButton(RZ_BTN);
  rzEl.style.left = `${actCx - SHOULDER_W / 2}px`;
  rzEl.style.top = `${SHOULDER_H + PAD}px`;
  controlPanel.appendChild(rzEl);

  return controlPanel;
}

/** Portrait shrinks the game container to make room for the control panel below it. */
function applyCanvasLayout(): void {
  const container = document.getElementById('game-container');
  if (!container) return;

  if (isLandscape()) {
    container.style.height = '100%';
  } else {
    container.style.height = '60%';
  }
}

/** Installs the touch overlay on mobile devices and rebuilds it on orientation change. */
export function initMobileTouchOverlay(): void {
  const shouldShow = () => {
    const mode = gameStore.getState().onScreenControls;
    return mode !== OnScreenControlsMode.OFF
      && (mode === OnScreenControlsMode.ON || isMobile());
  };

  let overlay: HTMLElement | null = null;
  if (shouldShow()) {
    applyCanvasLayout();
    overlay = isLandscape() ? buildLandscapeOverlay() : buildPortraitOverlay();
    document.body.appendChild(overlay);
  }

  const unsubSettings = gameStore.subscribe((state, previousState) => {
    if (state.onScreenControls === previousState.onScreenControls) return;
    if (shouldShow()) {
      if (!overlay || !document.body.contains(overlay)) {
        applyCanvasLayout();
        overlay = isLandscape() ? buildLandscapeOverlay() : buildPortraitOverlay();
        document.body.appendChild(overlay);
      }
    } else {
      overlay?.remove();
      overlay = null;
      document.getElementById('game-container')?.style.removeProperty('height');
    }
  });

  let lastLandscape = isLandscape();
  let resizing = false;

  window.addEventListener('resize', () => {
    if (resizing) return;
    const nowLandscape = isLandscape();
    if (nowLandscape === lastLandscape) return;
    if (!shouldShow()) return;
    lastLandscape = nowLandscape;
    resizing = true;

    overlay?.remove();
    applyCanvasLayout();
    overlay = nowLandscape ? buildLandscapeOverlay() : buildPortraitOverlay();
    document.body.appendChild(overlay);

    resizing = false;
  });

  // A controller connected alongside a touch device changes every button letter, so rebuild
  // in place rather than leaving keyboard letters on screen.
  onInputSourceChange(() => {
    if (!shouldShow()) return;
    overlay?.remove();
    overlay = isLandscape() ? buildLandscapeOverlay() : buildPortraitOverlay();
    document.body.appendChild(overlay);
  });

  window.addEventListener('pagehide', unsubSettings, { once: true });
}
