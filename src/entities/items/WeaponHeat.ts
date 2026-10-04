/**
 * WeaponHeat — the overheat gauges of the player's hand weapons, one per item id that declares
 * `_overheat` (see Overheat.ts and the metadata field in ItemRegistry).
 *
 * **One gauge per item id, cooled every frame whether or not the weapon is in hand.** Keyed by
 * item rather than by slot or by "the equipped weapon", so swapping a hot flamethrower out and back
 * in can't skip its lockout, and a second heat weapon keeps its own heat. A holstered gauge keeps
 * cooling on the same `dt`, so a weapon put away hot comes back cooler, never colder than it would
 * have been in hand.
 *
 * Transient: never persisted. `reset()` runs on chunk transition and new game, alongside the
 * rest of the combat state.
 */
import { OverheatGauge } from '../traits/Overheat';
import { ITEM_REGISTRY } from './ItemRegistry';

export class WeaponHeat {
  private gauges = new Map<string, OverheatGauge>();

  /** The item's gauge, created cold on first ask; null for an item with no `_overheat`. */
  gaugeFor(itemId: string | null | undefined): OverheatGauge | null {
    if (!itemId) return null;
    const existing = this.gauges.get(itemId);
    if (existing) return existing;
    const config = ITEM_REGISTRY[itemId]?.metadata?._overheat;
    if (!config) return null;
    const gauge = new OverheatGauge(config);
    this.gauges.set(itemId, gauge);
    return gauge;
  }

  /** Cools every gauge, in hand or holstered. Call once per frame, before the frame's attacks. */
  update(dt: number): void {
    for (const gauge of this.gauges.values()) gauge.update(dt);
  }

  /** Every weapon back to cold. */
  reset(): void {
    this.gauges.clear();
  }
}
