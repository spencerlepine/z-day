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
 * Two boxes can share one anchor: `show()` returns the side it took, and the second box passes it
 * as `avoid` (with the opposite side as `prefer`) so the pair flank the anchor instead of stacking.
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
import { uiPx, uiPxValue } from '../styles/SharedStyles';
import { artPx, BUNKER_TEXTURE, bunkerBevelCss, injectBunkerStyles } from '../styles/BunkerStyles';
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
    injectBunkerStyles();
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
  show(
    anchor: DOMRect,
    html: string,
    { prefer = TooltipPlacement.RIGHT, avoid }: { prefer?: TooltipPlacement; avoid?: TooltipPlacement } = {},
  ): TooltipPlacement {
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

    const rightLeft = anchor.right + tailDepth;
    const leftLeft = anchor.left - tailDepth - width;
    const fits = (side: TooltipPlacement) => side !== avoid
      && (side === TooltipPlacement.RIGHT ? rightLeft + width <= viewW - margin : leftLeft >= margin);
    const other = prefer === TooltipPlacement.LEFT ? TooltipPlacement.RIGHT : TooltipPlacement.LEFT;

    let placement: TooltipPlacement;
    let left: number;
    if (fits(prefer) || fits(other)) {
      placement = fits(prefer) ? prefer : other;
      left = placement === TooltipPlacement.RIGHT ? rightLeft : leftLeft;
    } else {
      // Neither flank fits (or one is taken) — go vertical, preferring below so the box doesn't
      // cover the rows the player is about to walk onto.
      placement = anchor.bottom + tailDepth + height <= viewH - margin
        ? TooltipPlacement.BELOW
        : TooltipPlacement.ABOVE;
      left = 0;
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
    return placement;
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

/** Which way a tail points (towards its anchor). */
enum TailSide {
  LEFT,
  RIGHT,
  UP,
  DOWN,
}

/** Art pixels from a tail's base to its tip — it fits `TAIL_DEPTH_U` × `TAIL_SPAN_U` at every scale step. */
const TAIL_STEPS = 5;

/**
 * The tail as a 45° staircase of whole art pixels, base flush on the box's edge and centred on the
 * span: each step in is one art pixel narrower on both sides, ending in a two-pixel tip.
 */
function steppedTail(side: TailSide): string {
  const pts: Array<[depth: number, offset: number]> = [];
  for (let k = 0; k < TAIL_STEPS; k++) pts.push([k, -(TAIL_STEPS - k)], [k + 1, -(TAIL_STEPS - k)]);
  for (let k = TAIL_STEPS - 1; k >= 0; k--) pts.push([k + 1, TAIL_STEPS - k], [k, TAIL_STEPS - k]);
  const along = (offset: number) => `calc(50% + ${artPx(offset)})`;
  const fromEnd = (depth: number) => (depth === 0 ? '100%' : `calc(100% - ${artPx(depth)})`);
  const point = ([depth, offset]: [number, number]) => {
    switch (side) {
      case TailSide.LEFT: return `${fromEnd(depth)} ${along(offset)}`;
      case TailSide.RIGHT: return `${artPx(depth)} ${along(offset)}`;
      case TailSide.UP: return `${along(offset)} ${fromEnd(depth)}`;
      case TailSide.DOWN: return `${along(offset)} ${artPx(depth)}`;
    }
  };
  return `polygon(${pts.map(point).join(', ')})`;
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
      --bv-outline: var(--ui-border-dark);
      --bv-frame-top: var(--ui-metal-light);
      --bv-frame: var(--ui-metal);
      --bv-frame-shade: var(--ui-metal-shade);
      --bv-recess: var(--ui-button-recess);
      --bv-face: var(--ui-panel-dark);
      --bv-face-shade: var(--ui-panel-dark-shade);
      position: fixed;
      z-index: ${UILayer.MENU_TOOLTIP};
      max-width: min(${uiPx(MAX_WIDTH_U)}, calc(100vw - ${uiPx(VIEWPORT_MARGIN_U * 2)}));
      font-family: var(--font-game);
      color: var(--ui-text);
      pointer-events: none;
      opacity: 1;
      transition: opacity ${FADE_MS}ms linear;
    }
${bunkerBevelCss('.ui-atip', { chamfer: 2, frame: 2, positioned: false, frameLayers: [BUNKER_TEXTURE.grimeFrame, BUNKER_TEXTURE.rust], faceLayers: [BUNKER_TEXTURE.grimeFace] })}
    /* Timed out: gone to the eye, still positioned so the next show() needs no re-measure. */
    .ui-atip--faded {
      opacity: 0;
    }
    /* Inside the bevel's outline + band + recess (4 art px). */
    .ui-atip__body {
      padding: calc(${artPx(4)} + ${uiPx(8)}) calc(${artPx(4)} + ${uiPx(12)});
    }
    /*
     * A solid stair-stepped triangle in the frame's metal, flush against the box's edge. One flat
     * colour rather than a bevel: at this depth an outline would be a single pixel and read as a
     * rendering artefact.
     */
    .ui-atip__tail {
      position: absolute;
      background: var(--ui-metal);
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
      clip-path: ${steppedTail(TailSide.LEFT)};
    }
    .ui-atip--left > .ui-atip__tail {
      right: ${uiPx(-TAIL_DEPTH_U)};
      clip-path: ${steppedTail(TailSide.RIGHT)};
    }
    .ui-atip--below > .ui-atip__tail {
      top: ${uiPx(-TAIL_DEPTH_U)};
      clip-path: ${steppedTail(TailSide.UP)};
    }
    .ui-atip--above > .ui-atip__tail {
      bottom: ${uiPx(-TAIL_DEPTH_U)};
      clip-path: ${steppedTail(TailSide.DOWN)};
    }
  `;
  document.head.appendChild(style);
}
