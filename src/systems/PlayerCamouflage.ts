/**
 * PlayerCamouflage — whether an enemy type is currently able to notice the player.
 *
 * Some armor (the ghillie suit) hides the player from specific enemy types: they never
 * enter CHASE from their awareness radius while it's worn. Which types an item hides
 * from is declared in its `_camouflageFrom` metadata as a list of `EnemyType` values,
 * so adding another camouflage item is a registry edit and nothing more.
 *
 * Attacking blows your cover. `breakCamouflage()` starts a countdown during which no
 * camouflage applies at all, so the enemy you just shot can shoot back.
 *
 * Cost: `isHiddenFrom` is a Set lookup plus a number compare, called from the per-enemy
 * awareness checks. The Set is rebuilt only when the equipped armor id changes, not per
 * frame and not per enemy — so a map full of camouflage-aware mobs stays O(1) each.
 */
import { ITEM_REGISTRY } from '../entities/ItemRegistry';
import { EnemyType } from '../entities/EnemyTypes';
import { gameStore } from '../state/gameStore';

/** Seconds after the player attacks during which camouflage is fully suppressed. */
export const CAMOUFLAGE_BREAK_DURATION = 10;

/** Empty set shared by every non-camouflage armor, so the common case allocates nothing. */
const NO_CAMOUFLAGE: ReadonlySet<EnemyType> = new Set();

/** Armor id the cached set was built from — `undefined` means "not yet resolved". */
let cachedArmorId: string | null | undefined;
let cachedHiddenFrom: ReadonlySet<EnemyType> = NO_CAMOUFLAGE;

let breakTimer = 0;

/** The set of types the currently worn armor hides from, rebuilt only when armor changes. */
function getHiddenFromSet(): ReadonlySet<EnemyType> {
  const armorId = gameStore.getState().equippedArmor;
  if (armorId === cachedArmorId) return cachedHiddenFrom;

  cachedArmorId = armorId;
  const types = armorId ? ITEM_REGISTRY[armorId]?.metadata?._camouflageFrom : null;
  cachedHiddenFrom = Array.isArray(types) && types.length > 0 ? new Set<EnemyType>(types) : NO_CAMOUFLAGE;
  return cachedHiddenFrom;
}

/**
 * True when the worn armor hides the player from this enemy type and cover isn't blown.
 * Callers should treat this as "the player is not there" for perception purposes only —
 * an enemy already engaged for other reasons is handled by its own state machine.
 */
export function isHiddenFrom(enemyType: EnemyType): boolean {
  if (breakTimer > 0) return false;
  const hidden = getHiddenFromSet();
  return hidden !== NO_CAMOUFLAGE && hidden.has(enemyType);
}

/** True if any camouflage is worn at all — cheap enough for a per-frame HUD check. */
export function hasCamouflage(): boolean {
  return getHiddenFromSet() !== NO_CAMOUFLAGE;
}

/** Seconds of blown cover remaining; 0 when camouflage is intact. */
export function getCamouflageBreakRemaining(): number {
  return breakTimer;
}

/** Called when the player attacks: suppresses camouflage for `CAMOUFLAGE_BREAK_DURATION`. */
export function breakCamouflage() {
  breakTimer = CAMOUFLAGE_BREAK_DURATION;
}

/** Ticks the break countdown. Called once per frame, not once per enemy. */
export function updateCamouflage(dt: number) {
  if (breakTimer > 0) breakTimer = Math.max(0, breakTimer - dt);
}

/** Clears transient camouflage state — used on new game / save load. */
export function resetCamouflage() {
  breakTimer = 0;
  cachedArmorId = undefined;
  cachedHiddenFrom = NO_CAMOUFLAGE;
}
