/**
 * VfxEffect — the weapon VFX sheets under `src/assets/sprites/vfx/`, by name.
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
	[VfxEffect.FLARE_TRAIL]: '/sprites/vfx/flare-trail/flare-trail.json',
	[VfxEffect.FLARE_BURN]: '/sprites/vfx/flare-burn/flare-burn.json',
	[VfxEffect.ROCKET_SMOKE]: '/sprites/vfx/rocket-smoke/rocket-smoke.json',
	[VfxEffect.FLAME_PARTICLE]: '/sprites/vfx/flame-particle/flame-particle.json',
	[VfxEffect.EXTINGUISHER_PUFF]:
		'/sprites/vfx/extinguisher-puff/extinguisher-puff.json',
	[VfxEffect.ROCKET_EXPLOSION]:
		'/sprites/vfx/rocket-explosion/rocket-explosion.json',
	[VfxEffect.GRENADE_EXPLOSION]:
		'/sprites/vfx/grenade-explosion/grenade-explosion.json',
	[VfxEffect.MOLOTOV_FIRE]: '/sprites/vfx/molotov-fire/molotov-fire.json',
	[VfxEffect.SMASH_WOOD]: '/sprites/vfx/smash-wood/smash-wood.json',
	[VfxEffect.SMASH_METAL]: '/sprites/vfx/smash-metal/smash-metal.json',
	[VfxEffect.SMASH_CARDBOARD]:
		'/sprites/vfx/smash-cardboard/smash-cardboard.json',
	[VfxEffect.MOVE_DUST]: '/sprites/vfx/move-dust/move-dust.json',
	[VfxEffect.MOVE_DASH_TRAIL]:
		'/sprites/vfx/move-dash-trail/move-dash-trail.json',
	[VfxEffect.MOVE_ROLL_BURST]:
		'/sprites/vfx/move-roll-burst/move-roll-burst.json',
	[VfxEffect.COMBAT_MELEE_HIT]:
		'/sprites/vfx/combat-melee-hit/combat-melee-hit.json',
	[VfxEffect.COMBAT_BULLET_IMPACT]:
		'/sprites/vfx/combat-bullet-impact/combat-bullet-impact.json',
	[VfxEffect.COMBAT_MUZZLE_FLASH]:
		'/sprites/vfx/combat-muzzle-flash/combat-muzzle-flash.json',
	[VfxEffect.POISON_BALL_DRIP]:
		'/sprites/vfx/poison-ball-drip/poison-ball-drip.json',
	[VfxEffect.POISON_BALL_SPLASH]:
		'/sprites/vfx/poison-ball-splash/poison-ball-splash.json',
	[VfxEffect.FIREBALL_TRAIL]: '/sprites/vfx/fireball-trail/fireball-trail.json',
	[VfxEffect.FIREBALL_BURST]: '/sprites/vfx/fireball-burst/fireball-burst.json',
};
