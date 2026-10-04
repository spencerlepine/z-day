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
}

export const VFX_SHEET_PATHS: Record<VfxEffect, string> = {
  [VfxEffect.FLARE_TRAIL]: '/sprites/vfx/flare-trail/flare-trail.json',
  [VfxEffect.FLARE_BURN]: '/sprites/vfx/flare-burn/flare-burn.json',
  [VfxEffect.ROCKET_SMOKE]: '/sprites/vfx/rocket-smoke/rocket-smoke.json',
  [VfxEffect.FLAME_PARTICLE]: '/sprites/vfx/flame-particle/flame-particle.json',
  [VfxEffect.EXTINGUISHER_PUFF]: '/sprites/vfx/extinguisher-puff/extinguisher-puff.json',
  [VfxEffect.ROCKET_EXPLOSION]: '/sprites/vfx/rocket-explosion/rocket-explosion.json',
  [VfxEffect.GRENADE_EXPLOSION]: '/sprites/vfx/grenade-explosion/grenade-explosion.json',
  [VfxEffect.MOLOTOV_FIRE]: '/sprites/vfx/molotov-fire/molotov-fire.json',
};
