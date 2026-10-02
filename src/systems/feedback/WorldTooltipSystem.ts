/**
 * WorldTooltipSystem — the one world-space tooltip the game speaks through.
 *
 * Everything the game says *about a thing in the world* comes through here: the loot name
 * over an item, `(D) to smash` over a crate, `(X) to equip Crowbar` over a locked one, and
 * the refusal warnings (`I need a key`, `Inventory full`) over the player. It replaces
 * `SpeechBubbleSystem` (player-anchored warnings only), the bottom-centre DOM key-hint line,
 * and the floating loot name label — three renderers, three position conventions, and three
 * key-badge styles collapsed into one.
 *
 * Tooltips live in a dedicated stage layer that mirrors the world container's transform
 * (see `tooltipLayer` in index.ts) so they draw above every other world visual — enemies,
 * walk-behind tiles, effects — while still tracking world coordinates.
 *
 * **Positioned by the world, sized by the UI.** The bubble counter-scales the layer's zoom so
 * one of its pixels is `uiSizedWorldText().pixel` screen px, and its label is set at the UI heading
 * size: the prompt is HUD text, and the world
 * zoom is chosen to frame a tile band, not to make text readable. Its geometry constants below
 * are therefore in *bubble* pixels; only the anchor offsets (`HEAD_GAP`, `APPEAR_RISE`) are world
 * pixels, since they measure distance from a thing in the world.
 *
 * **Two tiers, one visible bubble.** A `WARNING` outranks a `PROMPT` for its lifetime and
 * then the prompt reappears if it is still valid: pressing the attack key on a locked door
 * must read `I need a key`, not keep advertising `(D) to smash`. They never stack.
 *
 * **Their lifetimes differ deliberately.** A prompt is *asserted* every frame by whoever
 * owns the proximity chain (`InteractionPromptHUD`), so `setPrompt` only records intent —
 * the Pixi objects are rebuilt in `update()` and only when the rendered text actually
 * changes. A warning is a one-shot with a duration.
 *
 * **A prompt is also delayed and a warning is not** — see `PROMPT_DELAY_MS`. Both fade and
 * rise into place on appearing (`APPEAR_DURATION`); nothing animates on the way out.
 */
import { Container, Graphics } from 'pixi.js';
import { Action, getKeyForAction } from '../../components/Input';
import { PLAYER_STATS } from '../../entities/actors/PlayerConfig';
import { gameStore } from '../../state/gameStore';
import { TILE_SIZE } from '../../constants';
import { createWorldText, uiSizedWorldText, WorldTextSize, worldTextStyle } from '../../ui/styles/GameText';
import { viewport } from '../render/ViewportSystem';

/**
 * Where a tooltip anchors: the top-centre of the thing it is talking about, re-read every
 * frame. A callback rather than a snapshot because the targets move — a ground item bobs
 * and the player walks, and the bubble has to track them.
 */
export type AnchorProvider = () => { x: number; y: number };

/** A prompt: a key press that would succeed right now, and what it does. */
export interface TooltipPrompt {
  /** `null` renders the label alone, with no `(K)` prefix. */
  action: Action | null;
  label: string;
  anchor: AnchorProvider;
}

/** Milliseconds a warning stays up before the underlying prompt returns. */
export const WARNING_POPUP_DURATION_MS = 1200;

/** Gap in world pixels between the anchor point and the bubble's tail tip. */
const HEAD_GAP = 1;

/** Space between the inner outline and the label, in bubble pixels (see the file docblock). */
const PADDING_X = 6;
const PADDING_Y = 3;

/**
 * The tail is a stepped pixel triangle, not a polygon: a polygon's diagonals are anti-aliased
 * and read as a smudge at this size. `TAIL_ROWS` white rows below the box, 2px narrower each row
 * (6, 4, 2), each with a 1px black outline either side and a black tip row under the last — so
 * the tail is `TAIL_ROWS + 1` bubble pixels tall.
 */
const TAIL_ROWS = 3;
const TAIL_HEIGHT = TAIL_ROWS + 1;

/**
 * The doubled outline: 1px black outer, 1px white inner, over a black fill. Both rings have their
 * corner pixel cut — the same chamfer the DOM UI uses, and drawn from rectangles rather than a
 * `roundRect`, whose anti-aliased 1px radius is what made the corners look smudged.
 */
const BORDER_WIDTH = 1;

/*
 * Pure #000 / #fff, and deliberately not `UI_THEME` tokens. CLAUDE.md's "nothing is pure
 * black or pure white" rule governs the DOM menu chrome; this is world-space art that has
 * to stay legible over arbitrary terrain at 16px tile scale, where an olive-tinted bubble
 * disappears into grass. Don't "fix" these into theme colors.
 */
const OUTER_OUTLINE = 0x000000;
const INNER_OUTLINE = 0xffffff;
const BUBBLE_FILL = 0x000000;

/**
 * Text style. **No outline**: the label sits on the bubble's opaque black fill, where a black stroke
 * is invisible — and Pixi insets stroked glyphs by half the stroke width, which put every glyph
 * edge on a half pixel and anti-aliased the pixel font into a grey smear. **Not bold** either:
 * DotGothic16 has no bold face, so the canvas synthesises one by smearing each glyph sideways.
 * Its size is a placeholder: each bubble clones it at `uiSizedWorldText().fontSize`.
 */
const TOOLTIP_TEXT_STYLE = worldTextStyle({
  size: WorldTextSize.SMALL,
  fill: '#ffffff',
  outline: false,
});

/** Seconds of a warning's lifetime spent fading out at the end. */
const FADE_DURATION = 0.25;

/**
 * How long a *prompt* must hold before it is drawn.
 *
 * Walking past a pile of loot used to strobe a bubble per item crossed. The delay is on the
 * prompt only, and it is one-way: the bubble appears only if the same prompt is still valid
 * when the timer fires, and it vanishes the instant it stops being valid. A warning is never
 * delayed — it is the response to a press the player just made.
 *
 * The timer restarts whenever the composed text changes, so stepping from one item to the
 * next re-arms rather than swapping the label instantly.
 */
const PROMPT_DELAY_MS = 250;

/**
 * The appear animation: a fade plus a short rise into place, in seconds and world pixels.
 *
 * Deliberately one stage — the bubble is already the right size on frame one and only its
 * opacity and offset move. A box-grows-then-text-appears sequence would need the label held
 * back from the container it is already parented to, which is more machinery than 100ms of
 * polish is worth.
 */
const APPEAR_DURATION = 0.1;
const APPEAR_RISE = 3;

/**
 * Honours the OS "reduce motion" setting by collapsing the appear animation to instant. Read
 * once — this is a game loop, and the query is a layout read. The *delay* is not motion and
 * is not gated by it.
 */
const REDUCED_MOTION =
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/** Top-centre of the player's sprite — the anchor for warnings and player-side prompts. */
export function playerHeadAnchor(): { x: number; y: number } {
  const { x, y } = gameStore.getState().playerPosition;
  return { x: x + PLAYER_STATS.hitboxW / 2, y: y - PLAYER_STATS.hitboxOffsetY };
}

/**
 * Top-centre of a tile-placed world object. `tileY` is its *base* row and a `tileHeight`
 * taller than one extends upwards from there, so the top edge is above the base row.
 */
export function tileObjectAnchor(tileX: number, tileY: number, tileHeight = 1): { x: number; y: number } {
  return {
    x: tileX * TILE_SIZE + TILE_SIZE / 2,
    y: (tileY - (tileHeight - 1)) * TILE_SIZE,
  };
}

interface ActiveTooltip {
  text: string;
  anchor: AnchorProvider;
}

export class WorldTooltipSystem {
  private layer: Container | null = null;
  private combatStateProvider: (() => boolean) | null = null;
  private bubble: Container | null = null;
  /** Text currently rasterized into `bubble`, for the rebuild diff. */
  private renderedText: string | null = null;
  /** The `uiSizedWorldText()` the bubble was rasterized for — a UI-scale step rebuilds it. */
  private renderedPixel = 0;
  private renderedFontSize = 0;
  private prompt: TooltipPrompt | null = null;
  private warning: ActiveTooltip | null = null;
  private warningLifetime = 0;
  /** The prompt text the delay timer is counting for, so a changed prompt re-arms it. */
  private pendingPromptText: string | null = null;
  private promptDelay = 0;
  /** Seconds since the visible bubble was built — drives the appear fade and rise. */
  private appearElapsed = 0;

  /** Called once at boot with the camera-transformed tooltip layer. */
  init(layer: Container) {
    this.layer = layer;
  }

  /** Wires the gameplay combat state without importing the enemy system. */
  setCombatStateProvider(provider: () => boolean) {
    this.combatStateProvider = provider;
  }

  /**
   * Records the prompt to show while nothing more urgent is up. Idempotent: passing an
   * equal hint changes nothing, because the Pixi objects are only rebuilt in `update()`
   * and only when the composed text differs from what is already drawn.
   */
  setPrompt(prompt: TooltipPrompt | null) {
    this.prompt = prompt;
  }

  /** Shows a self-expiring warning, pre-empting the prompt for its lifetime. */
  showWarning(message: string, anchor: AnchorProvider = playerHeadAnchor) {
    this.warning = { text: message, anchor };
    this.warningLifetime = 0;
  }

  /** Advances the warning's lifetime, then redraws and re-anchors the visible tooltip. */
  update(dt: number) {
    if (this.warning) {
      this.warningLifetime += dt;
      if (this.warningLifetime >= WARNING_POPUP_DURATION_MS / 1000) this.warning = null;
    }

    this.tickPromptDelay(dt);

    // Proximity prompts and ordinary warnings are noise during a fight. Combat-caused
    // refusal warnings are already filtered at their call site and remain visible.
    if (this.combatStateProvider?.() && !this.warning) {
      this.destroyBubble();
      return;
    }

    const active = this.resolveActive();
    if (!active) {
      this.destroyBubble();
      return;
    }

    const sizing = uiSizedWorldText();
    if (
      active.text !== this.renderedText
      || sizing.pixel !== this.renderedPixel
      || sizing.fontSize !== this.renderedFontSize
    ) {
      this.rebuild(active.text, sizing.pixel, sizing.fontSize);
    }
    if (!this.bubble) return;
    this.appearElapsed += dt;

    // Warnings fade out at the end of their life; a prompt is either up or it isn't. Both
    // fade *in*, and the lower of the two alphas wins so a warning that starts mid-fade-in
    // and immediately begins expiring can't jump to opaque.
    let alpha = 1;
    if (this.warning) {
      const remaining = WARNING_POPUP_DURATION_MS / 1000 - this.warningLifetime;
      if (remaining < FADE_DURATION) alpha = remaining / FADE_DURATION;
    }
    this.bubble.alpha = Math.min(alpha, this.appearProgress());

    this.syncPosition(active.anchor);
  }

  /**
   * Runs the prompt's appearance delay. The timer restarts whenever the composed text
   * changes — including on the frame the prompt first appears and on the frame it goes away
   * — so nothing is ever inherited by the next prompt.
   */
  private tickPromptDelay(dt: number) {
    const text = this.composePromptText();
    if (text !== this.pendingPromptText) {
      this.pendingPromptText = text;
      this.promptDelay = 0;
      return;
    }
    if (text !== null) this.promptDelay += dt;
  }

  /** 0→1 over `APPEAR_DURATION`, or a flat 1 when the OS asks for reduced motion. */
  private appearProgress(): number {
    if (REDUCED_MOTION) return 1;
    return Math.min(1, this.appearElapsed / APPEAR_DURATION);
  }

  /** Drops the prompt and any live warning (map change, death, respawn). */
  clear() {
    this.prompt = null;
    this.warning = null;
    this.pendingPromptText = null;
    this.promptDelay = 0;
    this.destroyBubble();
  }

  /**
   * The tooltip to draw this frame. The prompt's text is *recomposed* every frame rather
   * than cached by its caller, which is what keeps the key letter honest: a
   * keyboard→gamepad switch changes `getKeyForAction`, the composed text changes with it,
   * and the diff in `update()` picks up the relabel.
   */
  private resolveActive(): ActiveTooltip | null {
    if (this.warning) return this.warning;
    if (!this.prompt) return null;
    // Held back until the delay has elapsed. `tickPromptDelay` must already have run this
    // frame, which is why it sits at the top of `update()` rather than in here.
    if (this.promptDelay < PROMPT_DELAY_MS / 1000) return null;
    const text = this.composePromptText();
    return text === null ? null : { text, anchor: this.prompt.anchor };
  }

  /** The prompt's `(K) label`, recomposed from the live binding. `null` if there is none. */
  private composePromptText(): string | null {
    if (!this.prompt) return null;
    const { action, label } = this.prompt;
    return action === null ? label : `(${getKeyForAction(action)}) ${label}`;
  }

  /** Rasterizes `text` into a fresh bubble, replacing whatever was drawn before. */
  private rebuild(text: string, pixel: number, fontSize: number) {
    this.destroyBubble();
    if (!this.layer) return;

    const style = TOOLTIP_TEXT_STYLE.clone();
    style.fontSize = fontSize;
    // Nearest sampling: the texture is rasterized at exactly the on-screen size, so each texel is
    // one screen pixel, and linear sampling could only soften it.
    const label = createWorldText(text, style, pixel, { nearest: true });
    const inset = BORDER_WIDTH * 2;
    label.x = inset + PADDING_X;
    label.y = inset + PADDING_Y;

    // Ceil so the box always fully contains the glyphs while its borders and tail still land on
    // whole bubble pixels; even, so the tail (whose rows are all even widths) centres exactly.
    let boxW = Math.ceil(label.width) + (inset + PADDING_X) * 2;
    if (boxW % 2) boxW += 1;
    const boxH = Math.ceil(label.height) + (inset + PADDING_Y) * 2;

    const b = BORDER_WIDTH;
    const mid = boxW / 2;
    const background = new Graphics();
    // Outermost-inward — black ring, white ring, fill — each a plus of two rects, which cuts the
    // corner pixel off the ring. Rects rather than strokes, so every edge lands on a whole pixel.
    background
      .rect(b, 0, boxW - b * 2, boxH).rect(0, b, boxW, boxH - b * 2)
      .fill({ color: OUTER_OUTLINE })
      .rect(b * 2, b, boxW - b * 4, boxH - b * 2).rect(b, b * 2, boxW - b * 2, boxH - b * 4)
      .fill({ color: INNER_OUTLINE })
      .rect(inset, inset, boxW - inset * 2, boxH - inset * 2)
      .fill({ color: BUBBLE_FILL });
    // The tail's black outline first: each row 2px wider than the white row it frames, plus the
    // tip row under the last.
    for (let row = 0; row <= TAIL_ROWS; row++) {
      const half = TAIL_ROWS - row + 1;
      background.rect(mid - half, boxH + row, half * 2, 1);
    }
    background.fill({ color: OUTER_OUTLINE });
    // Then the white body. Its first row sits *on* the box's black bottom ring, replacing it under
    // the tail, so the tail and the white ring are one continuous outline rather than a triangle
    // floating a pixel below the box.
    // One pixel wider each side than the row below, so the staircase steps in evenly from the ring.
    background.rect(mid - TAIL_ROWS - 1, boxH - b, (TAIL_ROWS + 1) * 2, 1);
    for (let row = 0; row < TAIL_ROWS; row++) {
      const half = TAIL_ROWS - row;
      background.rect(mid - half, boxH + row, half * 2, 1);
    }
    background.fill({ color: INNER_OUTLINE });

    const bubble = new Container();
    bubble.addChild(background);
    bubble.addChild(label);
    // Anchor at the tail tip so positioning only needs the target's top-centre point.
    bubble.pivot.set(mid, boxH + TAIL_HEIGHT);

    this.layer.addChild(bubble);
    this.bubble = bubble;
    this.renderedText = text;
    this.renderedPixel = pixel;
    this.renderedFontSize = fontSize;
    // A fresh bubble replays the appear animation — including when a warning pre-empts a
    // prompt, which is a new thing being said and should land the same way.
    this.appearElapsed = 0;
  }

  private destroyBubble() {
    if (!this.bubble) return;
    this.bubble.parent?.removeChild(this.bubble);
    this.bubble.destroy({ children: true });
    this.bubble = null;
    this.renderedText = null;
  }

  /**
   * Places the tail tip `HEAD_GAP` above the anchor point.
   *
   * Snapped to whole **screen** pixels, not world pixels. Anchors are fractional — the player's
   * position while walking, a ground item mid-bob — and so is the layer itself, which follows the
   * camera (`-camera.x × zoom`). A bubble on a half pixel shimmers its border and samples its
   * text between texels, which is what blurs it; rounding in world units alone can't fix that,
   * because the layer's own offset is still fractional.
   */
  private syncPosition(anchor: AnchorProvider) {
    if (!this.bubble || !this.layer) return;
    const { x, y } = anchor();
    // The appear rise: the bubble starts APPEAR_RISE px low and settles.
    const rise = APPEAR_RISE * (1 - this.appearProgress());
    const zoom = viewport.scale;
    const snap = (world: number, layerOffset: number) =>
      (Math.round(layerOffset + world * zoom) - layerOffset) / zoom;
    this.bubble.x = snap(x, this.layer.x);
    this.bubble.y = snap(y - HEAD_GAP + rise, this.layer.y);
    // Re-applied every frame rather than at build time, because the world zoom can change under a
    // bubble that stays up (a resize) without its text or the UI scale changing.
    this.bubble.scale.set(this.renderedPixel / zoom);
  }
}

/** Shared instance — UI helpers call this without threading the system through. */
export const worldTooltipSystem = new WorldTooltipSystem();
