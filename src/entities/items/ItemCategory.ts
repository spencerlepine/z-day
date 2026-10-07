/**
 * ItemCategory — what kind of thing an item is, for grouping it in the inventory.
 *
 * A **leaf**, like `Rarity` and `ItemId`: it imports nothing, so anything that wants to name a
 * category can do so without pulling in `ItemRegistry`.
 *
 * **Its only job is inventory sorting**, which is why the categories are broad and why the
 * declaration order below IS the sort order — the inventory sort compares
 * `CATEGORY_SORT_ORDER[category]`, so reordering this enum reorders the sorted inventory and
 * nothing else. Deliberately not derived from the metadata that already exists (`_weaponType`,
 * `_placeable`, `consumable`): a thing can be several of those at once (a bone is food and a
 * blunt weapon, a molotov is a weapon and a stack), and sorting needs exactly one bucket per
 * item rather than a precedence chain restated at every call site.
 *
 * Ordered the way a player thinks about a loadout: what you shoot with, what you swing, what you
 * throw, what you set down, what you eat, what you wear, what you use on the world, and the rest.
 *
 * **Ammo has no category of its own — a round sorts into the category of the weapon it feeds**, so
 * a magazine lands next to the gun that takes it rather than in a pile of unrelated calibers at the
 * far end of the grid.
 */
export enum ItemCategory {
  /** Firearms and launchers, and the rounds and projectiles they fire. */
  GUNS = 'guns',
  /** Melee weapons — what you swing rather than what you shoot. */
  HANDHELD_WEAPONS = 'handheldWeapons',
  /** Hand-thrown explosives and incendiaries. */
  THROWABLE = 'throwable',
  /** Set down in the world via build mode — traps and explosive containers. */
  PLACEABLE = 'placeable',
  /** Eaten, drunk, or injected: heals and power-up buffs. */
  CONSUMABLE = 'consumable',
  /** Worn gear — body armor, boots, and backpacks. */
  ARMOR = 'armor',
  /** Used on the world rather than on an enemy (wire cutters, and future utilities). */
  TOOL = 'tool',
  /** Crafting and repair parts — scrap metal, nails, circuit boards. */
  MATERIAL = 'material',
  /** Quest and key items, and anything with no better home. */
  MISC = 'misc',
}

/**
 * Rank of each category in the inventory sort, derived from the declaration order above so the
 * enum stays the single place the order is stated.
 */
export const CATEGORY_SORT_ORDER: Record<ItemCategory, number> = Object.fromEntries(
  Object.values(ItemCategory).map((category, index) => [category, index])
) as Record<ItemCategory, number>;
