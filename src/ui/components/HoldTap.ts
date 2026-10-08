/**
 * HoldTap — one key, two intents: a tap does the single-unit thing, a hold does the whole stack.
 *
 * Shared by the chest's transfer key and the inventory's drop key so the timing, the ring and the
 * "resolved on release" rule can't drift apart. The surface owns what a tap and a hold *do*; this
 * owns only when each fires, and the ring that shows a hold coming (its CSS is `ItemGrid`'s).
 */

/**
 * Seconds the key must be held for the whole stack to move. Long enough that an ordinary
 * tap can't reach it, short enough that emptying a chest doesn't feel like a chore.
 */
export const HOLD_SECONDS = 0.45;

/**
 * How long the key must be down before the ring appears.
 *
 * **A press is resolved on release, not on the way down** — the whole-stack hold is the expected
 * gesture and the single unit is the fallback, so a tap must not send one item and *then* have the
 * hold send the rest. That means a tap has no visible effect until it ends, and without this delay
 * every tap would flash a sliver of ring on its way past. Short enough that a genuine hold still
 * gets feedback almost immediately.
 */
const RING_DELAY_SECONDS = 0.12;

/** The class a cell takes while its ring is showing, which knocks the item back. */
export const HOLDING_CELL_CLASS = 'inv-cell--holding';

export class HoldTap {
  /** Seconds the key has been held on the current target, or 0 when it isn't. */
  private elapsed = 0;
  /**
   * Set once a hold has fired, and cleared only when the key comes back up — without it the timer
   * would re-arm on the very next frame and drain a stack one whole-stack action at a time.
   */
  private spent = false;
  /**
   * Whether a press is in flight on the current target. Distinct from the key simply being down: a
   * press that started elsewhere (or before the surface opened) must not resolve as a tap here.
   */
  private active = false;

  /**
   * Call once per frame. `armed` is whether the target can be acted on at all.
   *
   * **Resolved on release.** Holding past {@link HOLD_SECONDS} fires `onHold` the moment the timer
   * matures; letting go before that fires `onTap`. Nothing happens on the way down, which is the
   * point — the alternative sends one item and then the rest, so asking for a stack of five lands
   * as "one… and four more".
   */
  update(held: boolean, pressed: boolean, armed: boolean, dt: number, onTap: () => void, onHold: () => void) {
    if (!held) {
      // The release: a press that never matured into a hold is the single-unit tap.
      const tap = this.active && !this.spent;
      this.reset();
      if (tap) onTap();
      return;
    }

    if (pressed) this.active = true;
    if (!this.active || this.spent || !armed) return;

    this.elapsed += dt;
    if (this.elapsed < HOLD_SECONDS) return;
    // Spent, not reset: the ring stays full until the key comes up, so the action reads as
    // finished rather than as a timer that could run again under the same press.
    this.spent = true;
    onHold();
  }

  /** Abandons a press in flight — the ring belongs to the target it started on. */
  reset() {
    this.elapsed = 0;
    this.spent = false;
    this.active = false;
  }

  /** Whether the ring is visible this frame. */
  get showing(): boolean {
    return this.elapsed >= RING_DELAY_SECONDS;
  }

  /**
   * The hold indicator: a ring winding up over the cell being drained, drawn *inside* it as a
   * passenger on the cell renderer. Empty until {@link RING_DELAY_SECONDS}, so a tap doesn't flash
   * one on its way past. A conic gradient, like the buff countdown rings, so it costs one angle
   * per frame and no canvas.
   */
  ringHtml(): string {
    if (!this.showing) return '';
    const sweep = Math.min(1, this.elapsed / HOLD_SECONDS) * 360;
    return `<div class="inv-hold-ring" style="--sweep:${sweep.toFixed(0)}deg"></div>`;
  }
}
