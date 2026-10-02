/**
 * SafeArea — the one inset between the screen edge and anything pinned to it.
 *
 * Every edge-anchored element (stat cards, radar, slot bar, key-hint strip) mounts inside this
 * box and sits **flush** against its edges — `top: 0`, `bottom: 0`, never a margin of its own.
 * The breathing room comes from here alone, so the HUD keeps one consistent border and moving
 * it is a one-number edit rather than a hunt through every surface for its private inset.
 *
 * Deliberately **not** a stacking context (no `z-index`, no `transform`): children keep their
 * `UILayer` order against every other overlay in `#game-container`, exactly as if they were
 * mounted there directly.
 *
 * Built lazily on first use, like `menuKeyHint`, because `#game-container` does not exist
 * yet at import time.
 */
import { injectSharedUIStyles, uiPx } from './styles/SharedStyles';

/**
 * Gap between the screen edge and every edge-anchored element, in UI units — 28px at 1080p (scale
 * 1.75; see the table in SharedStyles.ts). It scales with everything else, so the border stays in
 * proportion to what it frames.
 */
export const SCREEN_EDGE_INSET_U = 16;

const SAFE_AREA_ID = 'ui-safe-area';

/**
 * The box to append an edge-anchored element to. Children should be `position: absolute` —
 * the box is their containing block, so `bottom: 0` means "on the padded edge". The box sets
 * `pointer-events: none`, which inherits, so a child that should take clicks re-enables them.
 */
export function safeAreaRoot(): HTMLElement {
  const existing = document.getElementById(SAFE_AREA_ID);
  if (existing) return existing;

  // The inset is a UI-scale length, which needs the shared `:root` variables.
  injectSharedUIStyles();
  const el = document.createElement('div');
  el.id = SAFE_AREA_ID;
  Object.assign(el.style, {
    position: 'absolute',
    inset: uiPx(SCREEN_EDGE_INSET_U),
    pointerEvents: 'none',
  });
  (document.getElementById('game-container') || document.body).appendChild(el);
  return el;
}
