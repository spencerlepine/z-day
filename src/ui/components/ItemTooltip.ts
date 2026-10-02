/**
 * ItemTooltip — a floating, screen-edge-aware bubble anchored to an element.
 *
 * It exists because the inventory's item detail used to live in a fixed side panel, far from
 * the cell it described. Anchoring the same text to the highlighted cell is what makes it
 * readable, and the only hard part of doing that is staying on screen — so that part is here,
 * generic, rather than hand-rolled inside a surface.
 *
 * **The content is the caller's, the geometry is ours.** `show()` takes a `DOMRect` and an
 * HTML string; the component decides which side of the rect to sit on, where the tail points,
 * and how to keep the whole box inside the viewport. That split is what lets the inventory use
 * the same component twice — once for the item tooltip and once for the item-action key popup —
 * without either knowing about the other.
 *
 * **Placement is a flip, not a clamp-only.** Default is to the right of the anchor, top-aligned.
 * Too close to the right edge and it flips left; with neither side fitting it goes below (or
 * above, if below doesn't fit either). Only after picking a side is the cross axis clamped, so a
 * box near a corner slides along the edge rather than being pushed off it.
 *
 * **It lives outside the surface that owns it**, appended to `#game-container` at its own
 * `UILayer`, for two reasons: the anchoring surface re-renders by rewriting `innerHTML` (which
 * would destroy a child tooltip every frame), and the box is *allowed* to overflow that
 * surface's frame while never leaving the viewport.
 *
 * The visual geometry — tight padding, a small solid tail touching the anchor's edge, a dark
 * outer border with a lit inner line — is taken from `WorldTooltipSystem`, which draws the
 * same bubble in world space with PixiJS. Nothing is shared in code: that one is `Graphics`,
 * this one is DOM.
 */
import { injectSharedUIStyles, uiPx, uiPxValue } from '../styles/SharedStyles';
import { UILayer } from '../Layers';

/** Which side of the anchor the box ended up on. The tail always points back at the anchor. */
export enum TooltipPlacement {
  RIGHT = 'ui-atip--right',
  LEFT = 'ui-atip--left',
  BELOW = 'ui-atip--below',
  ABOVE = 'ui-atip--above',
}

/*
 * Every geometry constant below is in UI units. The CSS takes them through `uiPx()`; `show()`
 * converts them with `uiPxValue()` on each call, so the numbers it adds to the measured (real px)
 * box always agree with the CSS at the live scale and no resize listener is needed.
 */

/** Closest the box may come to a viewport edge (UI units). */
const VIEWPORT_MARGIN_U = 8;

/** How far the tail sticks out of the box — and so the gap between box and anchor (UI units). */
const TAIL_DEPTH_U = 12;

/** The tail's length along the edge it sits on (UI units). */
const TAIL_SPAN_U = 20;

/** Widest the box grows before its lines wrap (UI units). */
const MAX_WIDTH_U = 320;

/** How long the fade-out takes when a caller marks the box as timed out (ms). */
const FADE_MS = 180;

/** Closest the tail may come to a corner of the box, so it never overruns the chamfer (UI units). */
const TAIL_EDGE_INSET_U = 5;

let stylesInjected = false;

function clamp(value: number, min: number, max: number): number {
  // max can fall below min for a box taller than the viewport; the low edge wins there.
  return Math.max(min, Math.min(Math.max(min, max), value));
}

export class AnchoredTooltip {
  private el: HTMLDivElement;
  private tail: HTMLDivElement;
  private body: HTMLDivElement;
  /** Kept so `show()` can rebuild `className` from scratch without losing the caller's class. */
  private extraClass: string;
  /** Rebuilt into `className` for the same reason — see `setFaded`. */
  private faded = false;

  /** `extraClass` lets a caller restyle one instance (see the inventory's action popup). */
  constructor(extraClass = '') {
    injectSharedUIStyles();
    injectStyles();
    this.extraClass = extraClass;
    this.el = document.createElement('div');
    this.el.className = `ui-atip${extraClass ? ` ${extraClass}` : ''}`;
    this.el.style.display = 'none';
    this.tail = document.createElement('div');
    this.tail.className = 'ui-atip__tail';
    this.body = document.createElement('div');
    this.body.className = 'ui-atip__body';
    this.el.append(this.tail, this.body);
    (document.getElementById('game-container') || document.body).appendChild(this.el);
  }

  /**
   * Shows `html` anchored to `anchor`, picking whichever placement keeps the whole box on
   * screen. Safe to call every render — the box is measured after the content is written, so
   * a taller tooltip re-flips rather than growing off the bottom.
   */
  show(anchor: DOMRect, html: string) {
    this.body.innerHTML = html;
    this.el.style.display = 'block';
    // Measured from a known origin: a stale left/top could push the box past the viewport and
    // let a wrapping line change its height mid-measurement.
    this.el.style.left = '0px';
    this.el.style.top = '0px';

    const margin = uiPxValue(VIEWPORT_MARGIN_U);
    const tailDepth = uiPxValue(TAIL_DEPTH_U);
    const tailSpan = uiPxValue(TAIL_SPAN_U);
    const tailInset = uiPxValue(TAIL_EDGE_INSET_U);

    const width = this.el.offsetWidth;
    const height = this.el.offsetHeight;
    const viewW = window.innerWidth;
    const viewH = window.innerHeight;

    let placement = TooltipPlacement.RIGHT;
    let left = anchor.right + tailDepth;
    if (left + width > viewW - margin) {
      placement = TooltipPlacement.LEFT;
      left = anchor.left - tailDepth - width;
      if (left < margin) {
        // Neither flank fits — go vertical, preferring below so the box doesn't cover the
        // rows the player is about to walk onto.
        placement = anchor.bottom + tailDepth + height <= viewH - margin
          ? TooltipPlacement.BELOW
          : TooltipPlacement.ABOVE;
      }
    }

    let top: number;
    if (placement === TooltipPlacement.RIGHT || placement === TooltipPlacement.LEFT) {
      // Top-aligned with the anchor, flipping to bottom-aligned when that would overflow.
      top = anchor.top;
      if (top + height > viewH - margin) top = anchor.bottom - height;
      top = clamp(top, margin, viewH - margin - height);
    } else {
      left = anchor.left + anchor.width / 2 - width / 2;
      left = clamp(left, margin, viewW - margin - width);
      top = placement === TooltipPlacement.BELOW
        ? anchor.bottom + tailDepth
        : anchor.top - tailDepth - height;
      top = clamp(top, margin, viewH - margin - height);
    }

    this.el.className = `ui-atip ${placement}${this.extraClass ? ` ${this.extraClass}` : ''}${this.faded ? ' ui-atip--faded' : ''}`;
    this.el.style.left = `${Math.round(left)}px`;
    this.el.style.top = `${Math.round(top)}px`;

    /*
     * The tail stays centred on the anchor's edge rather than on the box's, which is what keeps
     * it touching the cell after the cross axis has been clamped along a screen edge.
     */
    this.tail.style.top = '';
    this.tail.style.left = '';
    if (placement === TooltipPlacement.RIGHT || placement === TooltipPlacement.LEFT) {
      const centre = anchor.top + anchor.height / 2 - top - tailSpan / 2;
      this.tail.style.top = `${Math.round(clamp(centre, tailInset, height - tailSpan - tailInset))}px`;
    } else {
      const centre = anchor.left + anchor.width / 2 - left - tailSpan / 2;
      this.tail.style.left = `${Math.round(clamp(centre, tailInset, width - tailSpan - tailInset))}px`;
    }
  }

  /**
   * Fades the box out (or back in) without unmounting it, for a caller that keeps calling `show()`
   * every frame — a timed-out tooltip. It stays laid out and measured; only its opacity changes,
   * so the transition isn't restarted by the re-`show()` that follows on the next frame.
   */
  setFaded(faded: boolean) {
    if (this.faded === faded) return;
    this.faded = faded;
    this.el.classList.toggle('ui-atip--faded', faded);
  }

  hide() {
    this.el.style.display = 'none';
  }
}

function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement('style');
  style.textContent = `
    /*
     * The bubble. Fixed-position and its own layer, because it is allowed to overflow the
     * frame of whatever anchored it — see the docblock. Never interactive: it is a caption.
     */
    .ui-atip {
      position: fixed;
      z-index: ${UILayer.MENU_TOOLTIP};
      max-width: min(${uiPx(MAX_WIDTH_U)}, calc(100vw - ${uiPx(VIEWPORT_MARGIN_U * 2)}));
      background: var(--ui-panel-dark);
      border: var(--ui-line-2) solid var(--ui-border-dark);
      box-shadow:
        inset 0 0 0 var(--ui-line) var(--ui-border),
        inset 0 var(--ui-line) 0 var(--ui-border-light);
      font-family: var(--font-game);
      color: var(--ui-text);
      pointer-events: none;
      image-rendering: pixelated;
      opacity: 1;
      transition: opacity ${FADE_MS}ms linear;
    }
    /* Timed out: gone to the eye, still positioned so the next show() needs no re-measure. */
    .ui-atip--faded {
      opacity: 0;
    }
    .ui-atip__body {
      padding: ${uiPx(8)} ${uiPx(12)};
    }
    /*
     * A solid triangle in the outer border's colour rather than a two-tone one: at this depth the
     * inner line would be a single pixel and read as a rendering artefact. It sits flush
     * against the box's own border, so the pair still reads as one outlined bubble.
     */
    .ui-atip__tail {
      position: absolute;
      background: var(--ui-border-dark);
    }
    .ui-atip--right > .ui-atip__tail,
    .ui-atip--left > .ui-atip__tail {
      width: ${uiPx(TAIL_DEPTH_U)};
      height: ${uiPx(TAIL_SPAN_U)};
    }
    .ui-atip--below > .ui-atip__tail,
    .ui-atip--above > .ui-atip__tail {
      width: ${uiPx(TAIL_SPAN_U)};
      height: ${uiPx(TAIL_DEPTH_U)};
    }
    /* Each tail hangs off the edge nearest the anchor and points back at it. */
    .ui-atip--right > .ui-atip__tail {
      left: ${uiPx(-TAIL_DEPTH_U)};
      clip-path: polygon(100% 0, 100% 100%, 0 50%);
    }
    .ui-atip--left > .ui-atip__tail {
      right: ${uiPx(-TAIL_DEPTH_U)};
      clip-path: polygon(0 0, 0 100%, 100% 50%);
    }
    .ui-atip--below > .ui-atip__tail {
      top: ${uiPx(-TAIL_DEPTH_U)};
      clip-path: polygon(0 100%, 100% 100%, 50% 0);
    }
    .ui-atip--above > .ui-atip__tail {
      bottom: ${uiPx(-TAIL_DEPTH_U)};
      clip-path: polygon(0 0, 100% 0, 50% 100%);
    }
  `;
  document.head.appendChild(style);
}
