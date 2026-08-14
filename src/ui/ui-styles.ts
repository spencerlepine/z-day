/** Guard so the shared stylesheet is added once no matter how many screens ask for it. */
let injected = false;

/**
 * Theme tokens — the single source of truth for the gothic pixel-art palette.
 * Import these when you need a color in TypeScript (inline styles, canvas draws).
 */
export const UI_THEME = {
  // Button layers (outer → inner → fill)
  btnBorderOuter: '#554b2c',
  btnBorderInner: '#38301c',
  btnFill: '#11100a',
  btnFillHover: '#1a1808',
  btnFillPress: '#0a0900',
  btnText: '#9b7627',
  btnTextHover: '#c9982f',
  btnHighlight: '#aaa',

  // Secondary button (back/cancel — cool gray-blue)
  btnSecBorderOuter: '#3a4a5c',
  btnSecBorderInner: '#2a3644',
  btnSecFill: '#0e1218',
  btnSecFillHover: '#161c24',
  btnSecText: '#7a9bb8',
  btnSecTextHover: '#a8cce8',

  // Disabled button (unavailable — gray)
  btnDisBorderOuter: '#2a2a2a',
  btnDisBorderInner: '#1a1a1a',
  btnDisFill: '#0d0d0d',
  btnDisText: '#444',

  // Mini button (settings toggles — dark blue)
  miniBtnBg: '#1e2340',
  miniBtnBorder: '#12172c',
  miniBtnShadowLight: '#2e3560',
  miniBtnShadowDark: '#0a0d1a',
  miniBtnBgHover: '#3e476f',
  miniBtnShadowLightHover: '#6b77a8',
  miniBtnText: '#aaa',

  // Panels
  panelBg: '#0a0a0a',
  panelBorder: '#0f0e06',
  panelBorderLight: '#464030',
  panelInner: '#1d1806',
  panelInnerBorder: '#1b1406',

  // Text
  textPrimary: '#ddd',
  textMuted: '#888',
  textDim: '#444',
  textGold: '#c9982f',
  textHeading: '#fff',
};

/**
 * Injects the shared stylesheet used by every menu screen and HUD element.
 * Screens call this from their constructor; extra calls are no-ops.
 *
 * Components defined here:
 * - `.ui-btn` — primary MenuButton (gold text, layered brown borders)
 * - `.ui-btn--secondary` — BackButton variant (cool gray-blue)
 * - `.ui-btn--disabled` — unavailable action (gray, no hover effects)
 * - `.ui-btn--mini` — MiniButton for settings (compact, dark blue)
 * - `.ui-btn--active` — keyboard cursor highlight (matches :hover)
 * - `.ui-panel` — tiled background container
 * - `.ui-panel--solid` — solid dark background container with border
 * - `.ui-heading` — screen title
 * - `.ui-hint-bar` — key hint text (`[W] Use  [A] Equip`)
 * - `.ui-menu` — vertical button stack; fills its container up to a max width
 *
 * Button, heading, and settings-row metrics (padding, font-size, letter-spacing, gap) are
 * fluid `clamp()` values rather than fixed px, so every screen scales down on small
 * viewports without per-screen media queries. Override sizes locally only if a screen
 * genuinely needs different proportions.
 */
export function injectSharedUIStyles() {
  if (injected) return;
  injected = true;

  const style = document.createElement('style');
  style.id = 'shared-ui-styles';
  style.textContent = `
    /* ═══ MenuButton (primary) ═══ */
    .ui-btn {
      /* Fluid metrics: every value scales with the viewport between a legible floor and
         the original desktop size, so one rule covers phone → desktop on every screen. */
      padding: clamp(6px, 1.4vh, 10px) clamp(10px, 2.4vw, 24px);
      background: ${UI_THEME.btnFill};
      border: 3px solid ${UI_THEME.btnBorderOuter};
      box-shadow: inset 0 0 0 3px ${UI_THEME.btnBorderInner};
      color: ${UI_THEME.btnText};
      font-family: var(--font-game);
      font-size: clamp(10px, 1.4vw, 14px);
      text-transform: uppercase;
      letter-spacing: clamp(0.5px, 0.2vw, 2px);
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      /* Backstop for buttons stretched by a parent outside .ui-menu. */
      max-width: min(90vw, 280px);
      cursor: pointer;
      transition: background 0.1s;
    }
    .ui-btn:hover,
    .ui-btn--active {
      background: ${UI_THEME.btnFillHover};
      color: ${UI_THEME.btnTextHover};
      outline: 2px solid ${UI_THEME.btnHighlight};
      outline-offset: 2px;
    }
    .ui-btn:active {
      background: ${UI_THEME.btnFillPress};
    }

    /* ═══ BackButton (secondary — gray-blue) ═══ */
    .ui-btn--secondary {
      background: ${UI_THEME.btnSecFill};
      border-color: ${UI_THEME.btnSecBorderOuter};
      box-shadow: inset 0 0 0 3px ${UI_THEME.btnSecBorderInner};
      color: ${UI_THEME.btnSecText};
    }
    .ui-btn--secondary:hover,
    .ui-btn--secondary.ui-btn--active {
      background: ${UI_THEME.btnSecFillHover};
      color: ${UI_THEME.btnSecTextHover};
      outline-color: ${UI_THEME.btnSecText};
    }

    /* ═══ Disabled button (unavailable — gray) ═══ */
    .ui-btn--disabled,
    .ui-btn--disabled:hover,
    .ui-btn--disabled.ui-btn--active {
      background: ${UI_THEME.btnDisFill};
      border-color: ${UI_THEME.btnDisBorderOuter};
      box-shadow: inset 0 0 0 3px ${UI_THEME.btnDisBorderInner};
      color: ${UI_THEME.btnDisText};
      cursor: not-allowed;
      outline: none;
    }

    /* ═══ MiniButton (settings +/- and toggles) ═══ */
    .ui-btn--mini {
      width: 28px;
      height: 28px;
      min-width: unset;
      padding: 0;
      font-size: 16px;
      line-height: 1;
      letter-spacing: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: ${UI_THEME.miniBtnText};
      background: ${UI_THEME.miniBtnBg};
      border: 2px solid ${UI_THEME.miniBtnBorder};
      box-shadow: inset 2px 2px 0 ${UI_THEME.miniBtnShadowLight}, inset -2px -2px 0 ${UI_THEME.miniBtnShadowDark};
    }
    .ui-btn--mini:hover,
    .ui-btn--mini.ui-btn--active {
      color: ${UI_THEME.btnTextHover};
      background: ${UI_THEME.miniBtnBgHover};
      border-color: ${UI_THEME.miniBtnBorder};
      box-shadow: inset -2px -2px 0 ${UI_THEME.miniBtnShadowLightHover}, inset 2px 2px 0 ${UI_THEME.miniBtnBg};
      outline: 2px solid ${UI_THEME.btnHighlight};
      outline-offset: 1px;
    }
    .ui-btn--mini.on {
      color: ${UI_THEME.btnTextHover};
      background: ${UI_THEME.miniBtnBgHover};
      border-color: ${UI_THEME.miniBtnBorder};
      box-shadow: inset -2px -2px 0 ${UI_THEME.miniBtnShadowLightHover}, inset 2px 2px 0 ${UI_THEME.miniBtnBg};
    }

    /* ═══ Panels ═══ */
    .ui-panel {
      background: ${UI_THEME.panelBg} url(/sprites/ui/tactical-background-tile.png) repeat;
      background-size: 100px 100px;
      image-rendering: pixelated;
    }
    .ui-panel--solid {
      background: ${UI_THEME.panelBg};
      border: 3px solid ${UI_THEME.panelBorder};
      box-shadow: inset 0 0 0 3px ${UI_THEME.panelBorderLight};
    }
    .ui-panel--inner {
      background: ${UI_THEME.panelInner};
      border: 3px solid ${UI_THEME.panelInnerBorder};
      outline: 3px solid ${UI_THEME.panelBorderLight};
      outline-offset: -2px;
    }

    /* ═══ Heading ═══ */
    .ui-heading {
      font-size: clamp(16px, 3vw, 28px);
      letter-spacing: clamp(1px, 0.4vw, 4px);
      margin: 0;
      color: ${UI_THEME.textHeading};
      text-transform: uppercase;
    }

    /* ═══ Key Hint Bar ═══ */
    .ui-hint-bar {
      font-size: 12px;
      color: ${UI_THEME.textMuted};
      letter-spacing: 1px;
      pointer-events: none;
    }

    /* ═══ Menu (vertical button stack) ═══ */
    .ui-menu {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: clamp(5px, 1vh, 8px);
      /* Fill the container it's dropped into, but cap the width against the viewport:
         ~20% of the screen, floored at 160px so labels stay readable on phones, ceilinged
         at 280px so buttons never stretch into ugly banners on a wide monitor. The outer
         min() keeps it inside a very narrow viewport. */
      width: 100%;
      max-width: min(90vw, clamp(160px, 20vw, 280px));
      min-width: 0;
    }

    /* ═══ Settings row (label + controls in a bordered row) ═══ */
    .ui-settings-row {
      display: flex;
      align-items: center;
      gap: clamp(4px, 1vw, 8px);
      padding: clamp(6px, 1.4vh, 10px) clamp(10px, 2.4vw, 24px);
      background: ${UI_THEME.btnFill};
      border: 3px solid ${UI_THEME.btnBorderOuter};
      box-shadow: inset 0 0 0 3px ${UI_THEME.btnBorderInner};
      font-family: var(--font-game);
      font-size: clamp(10px, 1.4vw, 14px);
      text-transform: uppercase;
      letter-spacing: clamp(0.5px, 0.2vw, 2px);
    }
    .ui-settings-row__label {
      font-size: clamp(9px, 1.2vw, 12px);
      color: ${UI_THEME.btnText};
      flex: 1;
    }
    .ui-settings-row__value {
      font-size: clamp(9px, 1.2vw, 12px);
      color: ${UI_THEME.btnTextHover};
      font-weight: bold;
      min-width: clamp(30px, 4vw, 42px);
      text-align: center;
      letter-spacing: 1px;
    }
  `;
  document.head.appendChild(style);
}
