/**
 * GameKeyHintHUD — the in-game key legend: four fixed cells, each lit when its press would do
 * something right now and greyed out when it wouldn't.
 *
 * ```
 *   backpack        lock   hand   hand:  a world prompt is up (door, chest, loot, dog), badged
 *                   item   map           with whichever key that prompt is asking for
 *                                  map, backpack: always lit
 *                                  item:  what the held item does — use, or build for a placeable
 *                                  lock:  hold to face the crosshair target (`CombatSystem.canLockOn`)
 * ```
 *
 * Backpack sits alone in the bottom-left corner; hand, item, and map cluster in the bottom-right.
 * Always the same four cells, never a list that grows and shrinks: each corner keeps its shape,
 * so the player learns where to look and reads state by brightness alone. Icons only — no labels.
 * The one exception is lock: it fills the cluster's spare corner, and only mid-fight with a target.
 *
 * Its counterpart for menus and modes is `MenuKeyHintHUD`, the labelled strip in the same corner.
 * Whenever that strip is up — a dialog, a sign, build mode's legend — this grid steps aside
 * rather than stack two hints in one corner.
 *
 * **Every lit cell must be a press that would succeed** — the rule every hint in the game keeps.
 * Two things decide it beyond the held item:
 *  - a world prompt *claims* its key — with loot underfoot the use press picks it up — so any
 *    cell on that same key goes dark while the prompt is up;
 *  - a placeable lights only when `PlacingSystem.canEnterBuildMode` says the press would open
 *    build mode — the same conditions the press acts on.
 *
 * The item cell is told *what kind* of use it is advertising (`ItemUseKind`), so per-kind icons —
 * a gun for a weapon, a fork for food — are an edit to `ITEM_ICONS` and nothing else.
 */
import { Action, getKeyForAction } from '../../components/Input';
import { getItemUseKind, ITEM_USE_ACTIONS, ItemUseKind } from '../../entities/items/ItemRegistry';
import { gameStore } from '../../state/gameStore';
import type { TooltipPrompt } from '../../systems/feedback/WorldTooltipSystem';
import type { CombatSystem } from '../../systems/gameplay/CombatSystem';
import type { PlacingSystem } from '../../systems/gameplay/PlacingSystem';
import { spriteIconHtml } from '../../systems/render/SpriteAtlas';
import { SLOT_ART_U } from '../components/SlotCell';
import { UILayer } from '../Layers';
import { menuKeyHint } from '../MenuKeyHintHUD';
import { safeAreaRoot } from '../SafeArea';
import { bunkerBevelCss } from '../styles/BunkerStyles';
import { uiPx } from '../styles/SharedStyles';

/** What a cell draws. */
export enum KeyHintIcon {
  HAND = 'hand',
  MAP = 'map',
  USE = 'use',
  EAT = 'eat',
  BUILD = 'build',
  BACKPACK = 'backpack',
  LOCK_ON = 'lock_on',
}

/** One cell's state. `action` null means greyed out. */
interface HintCell {
  icon: KeyHintIcon;
  action: Action | null;
}

/** The item cell's icon per kind of use. */
const ITEM_ICONS: Record<ItemUseKind, KeyHintIcon> = {
  [ItemUseKind.WEAPON]: KeyHintIcon.USE,
  [ItemUseKind.CONSUMABLE]: KeyHintIcon.EAT,
  [ItemUseKind.PLACEABLE]: KeyHintIcon.BUILD,
};

/** SpriteAtlas frames of `hud/key-hint-icons.json`. */
const ICON_FRAMES: Record<KeyHintIcon, string> = {
  [KeyHintIcon.HAND]: 'key-hint-hand',
  [KeyHintIcon.MAP]: 'key-hint-map-compass',
  [KeyHintIcon.USE]: 'key-hint-glove',
  [KeyHintIcon.EAT]: 'key-hint-eat',
  [KeyHintIcon.BUILD]: 'key-hint-build',
  [KeyHintIcon.BACKPACK]: 'key-hint-backpack',
  [KeyHintIcon.LOCK_ON]: 'key-hint-lock-on',
};

/** The icon box, in art px — the same 12px a slot gives its item, so the corner matches the bar. */
const ICON_ART_PX = 12;
/** Exported so other bottom-left HUDs (the pickup log) can clear the backpack cell's height. */
export const ICON_U = ICON_ART_PX * SLOT_ART_U;

/**
 * The backpack sprite's own left padding within its icon box — measured off
 * `72x72-key-hint-icons.png`'s `key-hint-backpack` frame (64px wide, art trimmed to 46px starting
 * at x=9). Exported so the pickup log's text can start where the glyph itself starts, not where
 * its box does.
 */
export const BACKPACK_ICON_LEFT_INSET_U = ICON_U * (9 / 64);

/**
 * Space between neighbouring icons (UI units). Each cell is exactly its icon — no slot ring or
 * margin around it — so this is the whole gap, and the bottom row sits flush on the safe area.
 */
export const ICON_GAP_U = 16;

/** Side of the key badge on each lit icon (UI units). */
const KEY_BADGE_U = 20;

/*
 * DotGothic16 is a CJK font whose line box carries a deep descent, so with `line-height: 1` a Latin
 * capital's ink sits 0.045em below the box's centre (measured on the rendered glyph, not taken from
 * the font's bounding boxes). Bottom padding twice that lifts the glyph back onto the badge's centre.
 */
const KEY_GLYPH_LIFT_PADDING_EM = 0.09;

/** Grid area name within `#hud-game-key-hint`, one per cluster cell. */
type ClusterArea = 'lock' | 'hand' | 'item' | 'map';

function cellHtml(cell: HintCell, area?: ClusterArea): string {
  const lit = cell.action !== null;
  const key = lit
    ? `<span class="game-key-hint__key">${getKeyForAction(cell.action!)}</span>` : '';
  const icon = `<div class="game-key-hint__icon">${spriteIconHtml(ICON_FRAMES[cell.icon])}</div>`;
  const areaClass = area ? ` game-key-hint__cell--${area}` : '';
  return `<div class="game-key-hint__cell${areaClass}${lit ? '' : ' game-key-hint__cell--off'}">${icon}${key}</div>`;
}

export class GameKeyHintHUD {
  private container: HTMLDivElement;
  private backpackContainer: HTMLDivElement;
  private placingSystem: PlacingSystem | null = null;
  private combatSystem: CombatSystem | null = null;
  private visible = false;
  /** Rendered markup, so an unchanged legend doesn't touch the DOM every frame. */
  private currentHtml = '';
  private currentBackpackHtml = '';

  constructor() {
    injectStyles();
    this.container = document.createElement('div');
    this.container.id = 'hud-game-key-hint';
    safeAreaRoot().appendChild(this.container);
    this.backpackContainer = document.createElement('div');
    this.backpackContainer.id = 'hud-game-key-hint-backpack';
    safeAreaRoot().appendChild(this.backpackContainer);
    menuKeyHint.onVisibilityChange(() => this.applyDisplay());
    // Hidden until boot finishes, like the slot bar — see `SlotBarHUD`'s constructor.
    this.setVisible(false);
  }

  setPlacingSystem(sys: PlacingSystem) { this.placingSystem = sys; }
  setCombatSystem(sys: CombatSystem) { this.combatSystem = sys; }

  /**
   * Re-derives all four cells. Call every gameplay frame, after the interaction prompt has
   * resolved — `prompt` is its winner for this frame.
   */
  update(prompt: TooltipPrompt | null) {
    if (!this.visible) return;

    // A prompt with no action is a caption ("Locked"), not something the player can do.
    const claimed = prompt?.action ?? null;
    // Only the use press is exclusive — SlotBarHUD's chain hands it to one winner. The attack
    // press reaches both the weapon and the prompt (a gun fires as the chest opens), so it stays lit.
    const unlessClaimed = (action: Action): Action | null =>
      (action === claimed && action === Action.CONSUME ? null : action);

    const state = gameStore.getState();
    const itemId = state.equippedSlots[state.activeSlotIndex];
    // A slot whose item has left the inventory is empty — the slot bar's rule.
    const held = itemId && state.inventory.some((s) => s?.itemId === itemId) ? itemId : null;
    const useKind = held ? getItemUseKind(held) : null;

    // Nothing usable held: the use icon, greyed. A placeable is lit only when build mode would open.
    let item: HintCell = { icon: KeyHintIcon.USE, action: null };
    if (useKind !== null) {
      const usable = useKind !== ItemUseKind.PLACEABLE || this.placingSystem?.canEnterBuildMode();
      item = { icon: ITEM_ICONS[useKind], action: usable ? unlessClaimed(ITEM_USE_ACTIONS[useKind]) : null };
    }

    // Right-hand cluster: top-left lock (only while it would take hold or is holding), top-right hand,
    // bottom-left item, bottom-right map.
    const html = [
      this.combatSystem && (this.combatSystem.canLockOn() || this.combatSystem.getLockOnPoint())
        ? cellHtml({ icon: KeyHintIcon.LOCK_ON, action: Action.LOCK_ON }, 'lock') : '',
      cellHtml({ icon: KeyHintIcon.HAND, action: claimed }, 'hand'),
      cellHtml(item, 'item'),
      cellHtml({ icon: KeyHintIcon.MAP, action: Action.MAP_OPEN }, 'map'),
    ].join('');

    if (html !== this.currentHtml) {
      this.currentHtml = html;
      this.container.innerHTML = html;
    }

    // Backpack stands alone in the bottom-left corner.
    const backpackHtml = cellHtml({ icon: KeyHintIcon.BACKPACK, action: Action.INVENTORY_OPEN });
    if (backpackHtml !== this.currentBackpackHtml) {
      this.currentBackpackHtml = backpackHtml;
      this.backpackContainer.innerHTML = backpackHtml;
    }
  }

  setVisible(visible: boolean) {
    this.visible = visible;
    this.applyDisplay();
  }

  /** Shown in plain gameplay only: not while the HUD is stepped aside, nor under the menu strip. */
  private applyDisplay() {
    const shown = this.visible && !menuKeyHint.isShowing();
    this.container.style.display = shown ? 'grid' : 'none';
    this.backpackContainer.style.display = shown ? 'block' : 'none';
  }
}

let stylesInjected = false;

function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    /* Flush with the safe area's bottom-right corner — the gap to the screen edge is SafeArea's. */
    #hud-game-key-hint {
      position: absolute;
      right: 0;
      bottom: 0;
      display: none;
      grid-template-columns: repeat(2, ${uiPx(ICON_U)});
      grid-template-rows: repeat(2, ${uiPx(ICON_U)});
      grid-template-areas:
        "lock hand"
        "item map";
      gap: ${uiPx(ICON_GAP_U)};
      z-index: ${UILayer.HUD};
      pointer-events: none;
    }
    /* Flush with the safe area's bottom-left corner, standing apart from the right-hand cluster. */
    #hud-game-key-hint-backpack {
      position: absolute;
      left: 0;
      bottom: 0;
      display: none;
      z-index: ${UILayer.HUD};
      pointer-events: none;
    }
    .game-key-hint__cell {
      position: relative;
    }
    .game-key-hint__cell--lock { grid-area: lock; }
    .game-key-hint__cell--hand { grid-area: hand; }
    .game-key-hint__cell--item { grid-area: item; }
    .game-key-hint__cell--map { grid-area: map; }
    .game-key-hint__icon {
      width: ${uiPx(ICON_U)};
      height: ${uiPx(ICON_U)};
    }
    /* Greyed out: present, so the corner keeps its shape, but plainly not available. */
    .game-key-hint__cell--off .game-key-hint__icon {
      opacity: 0.3;
      filter: grayscale(1);
    }
    /*
     * The key, as a stepped cap in confirm green tucked into the icon's bottom-left corner — the
     * Bunker keycap, in the colour that means "this press works". Green and cornered, so it can't be
     * mistaken for the menu keycap. The cell is the icon box, so its corner is the icon's.
     */
    .game-key-hint__key {
      --bv-outline: var(--ui-confirm-border-dark);
      --bv-frame-top: var(--ui-green-bright);
      --bv-frame: var(--ui-confirm-border);
      --bv-frame-shade: var(--ui-confirm-frame);
      --bv-recess: var(--ui-confirm-border-dark);
      --bv-face: var(--ui-green-dark);
      --bv-face-shade: var(--ui-confirm-frame);
      position: absolute;
      bottom: 0;
      left: 0;
      width: ${uiPx(KEY_BADGE_U)};
      height: ${uiPx(KEY_BADGE_U)};
      box-sizing: border-box;
      padding-bottom: ${KEY_GLYPH_LIFT_PADDING_EM}em;
      display: grid;
      place-items: center;
      font-family: var(--font-game);
      font-size: var(--ui-font-caption);
      line-height: 1;
      text-transform: uppercase;
      color: var(--ui-text);
      text-shadow: var(--ui-line) var(--ui-line) 0 var(--ui-bg-black);
    }
${bunkerBevelCss('.game-key-hint__key', { chamfer: 1, frame: 1, recess: 0, positioned: false })}
  `;
  document.head.appendChild(style);
}
