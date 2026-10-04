/**
 * Popups — the two transient player-facing notifications: a heal number and a warning bubble.
 *
 * Neither belongs to any one surface. `showWarningPopup` is called from five systems
 * (`ItemSystem`, `InteractableSystem`, `DogSystem`, `PlacingSystem`) and from the inventory;
 * `showHealPopup` is called from `ItemConsumption`. They lived in `SlotBarHUD` only because
 * that is where the consume action happened to be written, and every caller therefore
 * imported the slot bar — which imports those same systems, closing a set of runtime import
 * cycles that three files carried comments apologising for. Extracting them here removes the
 * cycles rather than documenting them: this module imports no system except
 * `WorldTooltipSystem`, which imports nothing back.
 *
 * The two render very differently, and deliberately:
 *
 * - **The heal number is screen-space.** A DOM element pinned near the player's on-screen
 *   position and animated upward. It is a receipt for something that already happened, so it
 *   does not need to track anything.
 * - **The warning is world-space**, drawn by `WorldTooltipSystem` above the player's head, so
 *   the bubble follows the player while it is up and pre-empts whatever proximity prompt was
 *   showing. A fixed screen position would drift off the character mid-read.
 */
import { worldTooltipSystem } from '../../systems/feedback/WorldTooltipSystem';
import { GAME_TEXT_CLASS } from '../styles/GameText';
import { artPx } from '../styles/BunkerStyles';
import { uiPx } from '../styles/SharedStyles';
import { UILayer } from '../Layers';

/** Milliseconds the floating heal popup stays on screen; must match its CSS animation. */
const HEAL_POPUP_DURATION_MS = 800;

/** Shows a floating "+N" over the player to confirm a heal landed. */
export function showHealPopup(amount: number) {
  const el = document.createElement('div');
  el.textContent = `+${amount}`;
  // The font comes from GAME_TEXT_CLASS; `.ui-heal-popup` puts it on the UI scale and swaps its
  // white-and-black stroke for the palette — see the rule below.
  el.className = `${GAME_TEXT_CLASS} ui-heal-popup`;
  (document.getElementById('game-container') || document.body).appendChild(el);
  setTimeout(() => el.remove(), HEAL_POPUP_DURATION_MS);
}

/** Options for {@link showWarningPopup}. */
export interface WarningPopupOptions {
  /**
   * Suppress the bubble while enemies are actively fighting the player. Defaults to
   * `true`: warnings are informational chatter ("Requires crowbar") and reading them
   * mid-fight is noise, since the same key doubles as the attack. Pass `false` for a
   * warning that explains why a deliberate action was refused *because* of combat.
   */
  hideWhileInCombat?: boolean;
}

/**
 * Reads whether the player is currently in combat. Registered by `index.ts` rather than
 * imported, so this module doesn't depend on EnemySystem (which would close a cycle).
 */
let combatStateProvider: (() => boolean) | null = null;

/** Wires the combat check used to suppress warnings mid-fight. Called once from `index.ts`. */
export function setWarningPopupCombatProvider(provider: () => boolean) {
  combatStateProvider = provider;
  worldTooltipSystem.setCombatStateProvider(provider);
}

/**
 * Shows a transient warning tooltip anchored above the player's head.
 *
 * Rendered in world space by WorldTooltipSystem (not as a DOM overlay) so the bubble tracks
 * the player every frame instead of being pinned to fixed screen coordinates, and so a
 * warning pre-empts whatever proximity prompt was showing.
 *
 * Suppressed during combat unless `hideWhileInCombat: false` — see the option's docs.
 */
export function showWarningPopup(message: string, options: WarningPopupOptions = {}) {
  const { hideWhileInCombat = true } = options;
  if (hideWhileInCombat && combatStateProvider?.()) return;
  worldTooltipSystem.showWarning(message);
}

if (!document.getElementById('heal-float-style')) {
  const style = document.createElement('style');
  style.id = 'heal-float-style';
  style.textContent = `
    /*
     * Body type on the UI scale, so the receipt reads at the HUD's size on a large screen. The
     * outline is a hard one-art-pixel ring of four zero-blur shadows plus a drop line, in bgBlack —
     * not a stroke, whose centred half-pixel edge smears the pixel font, and not bold, which
     * DotGothic16 has no face for.
     */
    .ui-heal-popup {
      position: fixed;
      top: 45%;
      left: 50%;
      transform: translate(-50%, 0);
      font-size: var(--ui-font-body);
      color: var(--ui-confirm-text);
      -webkit-text-stroke: 0;
      text-shadow:
        ${artPx(1)} 0 0 var(--ui-bg-black), ${artPx(-1)} 0 0 var(--ui-bg-black),
        0 ${artPx(1)} 0 var(--ui-bg-black), 0 ${artPx(-1)} 0 var(--ui-bg-black),
        ${artPx(1)} ${artPx(2)} 0 var(--ui-bg-black);
      pointer-events: none;
      z-index: ${UILayer.HUD_POPUP};
      animation: heal-float 0.8s ease-out forwards;
    }
    @keyframes heal-float {
      0% { opacity: 1; transform: translate(-50%, 0); }
      100% { opacity: 0; transform: translate(-50%, ${uiPx(-40)}); }
    }
  `;
  document.head.appendChild(style);
}
