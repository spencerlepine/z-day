import { Action } from '../components/Input';
import { keycapHtml, KeycapPlacement, uiPx } from './styles/SharedStyles';
import { artPx, injectBunkerStyles, UI_BUNKER_CLASS } from './styles/BunkerStyles';
import { UILayer } from './Layers';
import { safeAreaRoot } from './SafeArea';

/**
 * MenuKeyHintHUD — the one labelled key-hint strip, pinned to the bottom-right of the screen.
 *
 * Lives at the `ui/` root rather than in `huds/` because it is a cross-cutting service, not a
 * gameplay readout: `ScreenManager` itself writes to it, as do screens, overlays and in-world
 * modes. Anything that can be on top of the frame needs a way to say what its keys do.
 *
 * It replaced the per-button keycap that used to hang off the menu cursor. That badge had
 * to overlap the button it labelled to read as "this key drives this control", and the
 * overlap is exactly what cluttered every menu. Hoisting the hint to a fixed corner means
 * one hint for the whole screen instead of one per control, and it can then say what the
 * *screen* does — including keys that belong to no button at all, like Close.
 *
 * ### Sources and priority
 *
 * Several owners can want the strip at once — a menu is open over live gameplay, say — so
 * each writes its own {@link HintSource} slot and never touches another's. The rendered
 * hint is the first non-empty slot in {@link SOURCE_PRIORITY} order, which is what makes
 * an open menu's hint automatically suppress the gameplay one without either side knowing
 * about the other.
 *
 * Pass `null` to release a slot; that is how a screen stops advertising itself on close.
 *
 * The DOM is built lazily on first use, because this is a module singleton and
 * `#game-container` does not exist yet at import time.
 */

/** One `[key] Label` pair. The letter is resolved at render time, never hardcoded. */
export interface KeyHint {
  action: Action;
  label: string;
  /**
   * A second key for the same label, drawn after a slash — `[-]/[+] Zoom`. For a pair of keys
   * that are two directions of one control, where two separate hints would read as two features.
   */
  pairedAction?: Action;
}

/**
 * Who is asking for the strip. Listed here in no particular order — the precedence is
 * {@link SOURCE_PRIORITY}, so that one array is the only place to look.
 */
export enum HintSource {
  /** A menu screen, driven by `ScreenManager` from its `SCREEN_KEY_HINTS` table. */
  SCREEN = 'screen',
  /**
   * A story overlay — sign, dialog scene, cutscene. Its own slot rather than SCREEN's because
   * the hint changes *per slide* (`Next` becomes `Close` on the last one), so it is written by
   * the screen itself as it pages rather than looked up once from `SCREEN_KEY_HINTS`.
   */
  STORY = 'story',
  /** The inventory menu, which is not a `ScreenManager` screen and so drives its own. */
  INVENTORY = 'inventory',
  /** The full-screen world map — also not a `ScreenManager` screen. */
  MAP = 'map',
  /** In-world modes with no menu attached (build mode). */
  GAMEPLAY = 'gameplay',
}

/**
 * Highest priority first: a story overlay outranks a menu, which overrides the inventory,
 * which overrides gameplay. Story sits on top because it blocks everything beneath it — a
 * cutscene covers the whole frame, so no other slot's hint could still be true.
 */
const SOURCE_PRIORITY: HintSource[] = [
  HintSource.STORY,
  HintSource.SCREEN,
  HintSource.MAP,
  HintSource.INVENTORY,
  HintSource.GAMEPLAY,
];

const CONTAINER_ID = 'global-key-hint';

/**
 * The sources whose surfaces wear the bunker chrome, so the strip matches them. The rest keep the
 * legacy caps until their surface migrates (the chest writes INVENTORY, so it waits with the
 * inventory — a human decision, see the UI overhaul design doc §11 Q1).
 */
const BUNKER_SOURCES = new Set<HintSource>([HintSource.SCREEN, HintSource.STORY, HintSource.MAP]);

class MenuKeyHintHUD {
  private el: HTMLDivElement | null = null;
  private slots = new Map<HintSource, KeyHint[]>();
  /** Rendered markup, kept so an unchanged hint doesn't touch the DOM every frame. */
  private currentHtml: string | null = null;
  private visibilityListeners: Array<(showing: boolean) => void> = [];

  /** Whether the strip is on screen — some source is claiming it. */
  isShowing(): boolean {
    return !!this.currentHtml;
  }

  /**
   * Called whenever the strip appears or disappears. `GameKeyHintHUD` shares this corner and
   * steps aside while the strip is up; it has to be told, because menus freeze the game loop
   * that would otherwise let it notice.
   */
  onVisibilityChange(listener: (showing: boolean) => void) {
    this.visibilityListeners.push(listener);
  }

  /**
   * Claims or releases `source`'s slot. Safe to call every frame — the DOM is only
   * touched when the resulting hint actually changes.
   */
  set(source: HintSource, hints: KeyHint[] | null) {
    if (hints && hints.length > 0) this.slots.set(source, hints);
    else this.slots.delete(source);
    this.render();
  }

  private render() {
    const hints = this.resolve();
    // Labels are written in Title Case at the call site and rendered as-is — no
    // text-transform, so `Place/Pickup` keeps its capital P and reads as prose.
    const keycap = (action: Action) => keycapHtml(action, { placement: KeycapPlacement.STATIC, small: true });
    const html = hints
      .map((h) => {
        const keys = h.pairedAction
          ? `${keycap(h.action)}<span class="global-key-hint__slash">/</span>${keycap(h.pairedAction)}`
          : keycap(h.action);
        return `<span class="global-key-hint__pair">${keys}<span class="global-key-hint__label">${h.label}</span></span>`;
      })
      .join('');

    // The chrome follows the source even when the hint text doesn't change across a handover.
    const source = this.resolveSource();
    this.el?.classList.toggle(UI_BUNKER_CLASS, source !== null && BUNKER_SOURCES.has(source));
    if (html === this.currentHtml) return;
    const wasShowing = this.isShowing();
    this.currentHtml = html;

    const el = this.ensureElement();
    el.innerHTML = html;
    el.style.display = html ? 'flex' : 'none';
    el.classList.toggle(UI_BUNKER_CLASS, source !== null && BUNKER_SOURCES.has(source));
    if (this.isShowing() !== wasShowing) {
      for (const listener of this.visibilityListeners) listener(this.isShowing());
    }
  }

  /** The winning slot's hints, or an empty list when nothing is claiming the strip. */
  private resolve(): KeyHint[] {
    for (const source of SOURCE_PRIORITY) {
      const hints = this.slots.get(source);
      if (hints) return hints;
    }
    return [];
  }

  /** The source whose hints are showing — the first claimant in priority order, or null. */
  private resolveSource(): HintSource | null {
    return SOURCE_PRIORITY.find((source) => this.slots.has(source)) ?? null;
  }

  private ensureElement(): HTMLDivElement {
    if (this.el) return this.el;
    injectBunkerStyles();
    injectStyles();

    const div = document.createElement('div');
    div.id = CONTAINER_ID;
    /*
     * No panel behind the strip — a filled container reads as a button and invites a click
     * on something that is only a caption. The key badges keep their own chrome (they are
     * standing in for a physical key, so they should look like one) and the labels get a
     * black outline instead, which is what keeps them legible over both a lit menu panel
     * and a dark world tile.
     */
    div.style.display = 'none';
    safeAreaRoot().appendChild(div);
    this.el = div;
    return div;
  }
}

let stylesInjected = false;

function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    /*
     * Pinned above everything: it labels whichever screen is on top, so it has to outrank
     * them all rather than sit inside any one of them. That means clearing the whole screen
     * range — the menu panels are 300–500 and the load-game confirmation modal is 600 — so
     * anything below ~600 renders the strip invisible behind the very screen it describes.
     */
    #${CONTAINER_ID} {
      position: absolute;
      right: 0;
      bottom: 0;
      z-index: ${UILayer.KEY_HINT};
      align-items: center;
      /* Wide enough that two hints read as separate pairs, not one run-on line. */
      gap: ${uiPx(16)};
      pointer-events: none;
    }
    /* Horizontal, left to right: badge then label, in reading order. */
    .global-key-hint__pair {
      display: flex;
      align-items: center;
      gap: ${uiPx(6)};
      white-space: nowrap;
    }
    /*
     * Deliberately smaller than the 16px screen-space pop-ups: this is an ambient caption
     * that should sit under the interface, not compete with it. Title Case as authored —
     * no text-transform.
     *
     * The outline is the contrast, standing in for the removed background, and it is 1px
     * rather than the 2px of .game-text: at this size a 2px stroke is a third of the
     * glyph height and closes up the counters of letters like "e" and "a".
     */
    .global-key-hint__slash {
      margin: 0 ${uiPx(-3)};
      font-family: var(--font-game);
      font-size: var(--ui-font-body);
      color: var(--ui-text-dim);
    }
    .global-key-hint__label {
      font-family: var(--font-game);
      font-size: var(--ui-font-body);
      line-height: 1;
      letter-spacing: 0.03em;
      color: var(--ui-text);
      -webkit-text-stroke: var(--ui-line) #000;
      paint-order: stroke fill;
    }
    /* Bunker: a hard one-line outline in the theme's black instead of a web stroke, and the strip
       steps in so it clears a menu screen's corroded bezel. */
    #${CONTAINER_ID}.${UI_BUNKER_CLASS} {
      right: ${artPx(6)};
      bottom: ${artPx(6)};
    }
    #${CONTAINER_ID}.${UI_BUNKER_CLASS} .global-key-hint__label {
      -webkit-text-stroke: 0;
      text-shadow:
        var(--ui-line) 0 0 var(--ui-bg-black), calc(var(--ui-line) * -1) 0 0 var(--ui-bg-black),
        0 var(--ui-line) 0 var(--ui-bg-black), 0 calc(var(--ui-line) * -1) 0 var(--ui-bg-black);
    }
  `;
  document.head.appendChild(style);
}

export const menuKeyHint = new MenuKeyHintHUD();
