/**
 * DamageType — what *kind* of harm an attack does, so a defence can be specific to it.
 *
 * Its own module, and deliberately a **leaf**: it imports nothing. `ItemRegistry` tags an item's
 * attacks with one, `EnemyAbilities` tags an ability, and `Buffs` declares resistance *against*
 * one — all three would otherwise have to import each other.
 *
 * **`PHYSICAL` is the default, and nothing has to declare it.** Every existing attack — every
 * gun, melee weapon, grenade, blast and burn — is physical without an edit, because the type is
 * optional everywhere and absent means this. That is what let elemental damage land as a purely
 * additive feature: a new type is an entry here plus a resistance on some buff, and no existing
 * item, ability or damage call site changes.
 *
 * Resistance is looked up per type (`BuffSet.damageTaken`), so an entity resistant to poison
 * takes full damage from everything else. See Buffs.ts.
 */
export enum DamageType {
	/** Bullets, blades, blunt force, explosions. The default for anything that declares none. */
	PHYSICAL = 'physical',
	/**
	 * Toxins and sludge. The first non-physical type, and the one the resistance system was built
	 * around: a sewer boss standing in its own poison should be immune to it, and the player who
	 * drinks a poison tube should shrug most of it off.
	 */
	POISON = 'poison',
	/** Fallout. Nothing resists it yet; gear that does (a chem suit) is one resistance entry away. */
	RADIATION = 'radiation',
}

/** The type an attack that declares none deals — see the note above. */
export const DEFAULT_DAMAGE_TYPE = DamageType.PHYSICAL;
