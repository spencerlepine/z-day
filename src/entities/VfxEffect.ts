/**
 * VfxEffect — the weapon VFX sheets under `content/art-v2/world/shared/vfx/`, by name.
 *
 * A leaf (imports nothing) so item metadata can name the effect a weapon draws — its spray
 * particle, its trail, its blast, its burn on the ground — and the systems that draw them can
 * look the sheet up, with neither side switching on a weapon. The enum value is also the
 * AnimationSystem set name and the frame-key prefix the generator wrote
 * (`<effect>_<variant>_<frame>` for trail particles, `<effect>_<frame>` for the rest).
 *
 * Paths are spelled out one per entry, not built from the name, so the asset-usage test sees
 * exactly which sheets the game loads.
 */
export enum VfxEffect {
	FLARE_TRAIL = 'flare-trail',
	FLARE_BURN = 'flare-burn',
	ROCKET_SMOKE = 'rocket-smoke',
	FLAME_PARTICLE = 'flame-particle',
	EXTINGUISHER_PUFF = 'extinguisher-puff',
	ROCKET_EXPLOSION = 'rocket-explosion',
	GRENADE_EXPLOSION = 'grenade-explosion',
	MOLOTOV_FIRE = 'molotov-fire',
	SMASH_WOOD = 'smash-wood',
	SMASH_METAL = 'smash-metal',
	SMASH_CARDBOARD = 'smash-cardboard',
	MOVE_DUST = 'move-dust',
	MOVE_DASH_TRAIL = 'move-dash-trail',
	MOVE_ROLL_BURST = 'move-roll-burst',
	COMBAT_MELEE_HIT = 'combat-melee-hit',
	COMBAT_BULLET_IMPACT = 'combat-bullet-impact',
	COMBAT_MUZZLE_FLASH = 'combat-muzzle-flash',
	POISON_BALL_DRIP = 'poison-ball-drip',
	POISON_BALL_SPLASH = 'poison-ball-splash',
	FIREBALL_TRAIL = 'fireball-trail',
	FIREBALL_BURST = 'fireball-burst',
}

export const VFX_SHEET_PATHS: Record<VfxEffect, string> = {
	[VfxEffect.FLARE_TRAIL]: '/art/world/shared/vfx/flare-trail.json',
	[VfxEffect.FLARE_BURN]: '/art/world/shared/vfx/flare-burn.json',
	[VfxEffect.ROCKET_SMOKE]: '/art/world/shared/vfx/rocket-smoke.json',
	[VfxEffect.FLAME_PARTICLE]: '/art/world/shared/vfx/flame-particle.json',
	[VfxEffect.EXTINGUISHER_PUFF]:
		'/art/world/shared/vfx/extinguisher-puff.json',
	[VfxEffect.ROCKET_EXPLOSION]:
		'/art/world/shared/vfx/combat/rocket-explosion.json',
	[VfxEffect.GRENADE_EXPLOSION]:
		'/art/world/shared/vfx/combat/grenade-explosion.json',
	[VfxEffect.MOLOTOV_FIRE]: '/art/world/shared/vfx/combat/molotov-fire.json',
	[VfxEffect.SMASH_WOOD]: '/art/world/shared/vfx/combat/smash-wood.json',
	[VfxEffect.SMASH_METAL]: '/art/world/shared/vfx/combat/smash-metal.json',
	[VfxEffect.SMASH_CARDBOARD]:
		'/art/world/shared/vfx/combat/smash-cardboard.json',
	[VfxEffect.MOVE_DUST]: '/art/world/characters/player/vfx/move-dust.json',
	[VfxEffect.MOVE_DASH_TRAIL]:
		'/art/world/characters/player/vfx/move-dash-trail.json',
	[VfxEffect.MOVE_ROLL_BURST]:
		'/art/world/characters/player/vfx/move-roll-burst.json',
	[VfxEffect.COMBAT_MELEE_HIT]:
		'/art/world/shared/vfx/combat/combat-melee-hit.json',
	[VfxEffect.COMBAT_BULLET_IMPACT]:
		'/art/world/shared/vfx/combat/combat-bullet-impact.json',
	[VfxEffect.COMBAT_MUZZLE_FLASH]:
		'/art/world/shared/vfx/combat/combat-muzzle-flash.json',
	[VfxEffect.POISON_BALL_DRIP]:
		'/art/world/shared/vfx/poison-ball-drip.json',
	[VfxEffect.POISON_BALL_SPLASH]:
		'/art/world/shared/vfx/combat/poison-ball-splash.json',
	[VfxEffect.FIREBALL_TRAIL]: '/art/world/shared/vfx/fireball-trail.json',
	[VfxEffect.FIREBALL_BURST]: '/art/world/shared/vfx/combat/fireball-burst.json',
};
