/**
 * TouchButton — one on-screen button that synthesizes real keyboard events.
 *
 * The game only understands keyboard input, so a touch button never calls into a system
 * directly: it dispatches genuine `KeyboardEvent`s and the input layer cannot tell it from a
 * physical key. That indirection is what lets `Input.ts` stay the single owner of bindings.
 *
 * Shared by `overlays/TouchControlsOverlay` (the live gamepad) and `screens/GuideScreenUI`
 * (the how-to-play diagram, which shows the same buttons inert). Both need identical chrome,
 * and the two `BTN_*` looks below are exported for the same reason — the overlay's press
 * highlighting has to agree with what `makeButton` painted, and those colors drifted apart
 * back when each spelled them out for itself.
 */
import { UI_THEME } from '../styles/SharedStyles';

/** One touch button: its label (or inline SVG), the key code it emits, and its size. */
export interface BtnDef {
  label: string;
  code: string;
  html?: string;
  w: number;
  h: number;
  round?: boolean;
}

/** The resting appearance. */
export const BTN_IDLE = {
  background: UI_THEME.buttonBg,
  boxShadow: `inset 0 0 0 1px ${UI_THEME.border}, inset 0 1px 0 ${UI_THEME.borderHighlight}`,
};

/** The held-down appearance. */
export const BTN_PRESSED = {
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
