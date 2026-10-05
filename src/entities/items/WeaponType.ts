/**
 * WeaponType — how an item attacks. A leaf, like `ItemId`: the AI contract's item categories read
 * it (`contract/Categories.ts`), and the contract may import only leaves. Re-exported from
 * `ItemRegistry`, so existing imports keep working.
 */
export enum WeaponType {
  MELEE = 'melee',
  RANGED = 'ranged',
  THROWABLE = 'throwable',
  /**
   * Fires a throwable item as ammo (M320 grenade launcher, and any future mounted
   * weapon that lobs projectiles). The launched round's behavior — blast, fuse, fire —
   * comes entirely from the ammo item's own metadata; the launcher only overrides the
   * flight (`_throwRange` / `_throwSpeed`), so a launched grenade is the same entity a
   * thrown one is and inherits water sinking, wall collision, and chain blasts for free.
   */
  LAUNCHER = 'launcher',
  /**
   * A held-trigger stream (flamethrower, fire extinguisher): one short piercing ray per
   * `attackCooldown` tick while attack is held, `_maxRange` tiles long, hitting every enemy within
   * `_impactRadius` of it for `attackStat`. Walls and solid colliders stop it. No ammo — a spray
   * that needs a limit declares `_overheat`. See `CombatSystem.performSprayAttack`.
   */
  SPRAY = 'spray',
}
