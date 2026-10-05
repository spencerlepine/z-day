// `CONFIG.regionAmbience`, `CONFIG.interiorAmbience` — ambient sound.

import { Region } from '../vocabulary.mjs';

// Ambient
// `ambientMusic` is a quiet looping bed, not music; `ambientSounds` are far-off one-shots played
// over it at random. The `rain*` pair replaces the bed and joins the one-shot pool only while
// the weather is rain — every bed recorded so far has rain in it, so for now clear weather has
// no bed. Overworlds look theirs up by `region`; every interior shares `interiorAmbience`. A
// region missing here falls back to the forest.
export const regionAmbience = {
  [Region.FOREST]: {
    ambientSounds: ['/sfx/ambient/oneshots/distant-groan.ogg', '/sfx/ambient/oneshots/tree-creak.ogg', '/sfx/ambient/oneshots/crow-far.ogg'],
    rainMusic: '/sfx/ambient/loops/forest.ogg',
    rainSounds: ['/sfx/ambient/oneshots/thunder-far.ogg'],
  },
  [Region.DOWNTOWN]: {
    ambientSounds: ['/sfx/ambient/oneshots/distant-groan.ogg', '/sfx/ambient/oneshots/metal-creak.ogg', '/sfx/ambient/oneshots/crow-far.ogg'],
    rainMusic: '/sfx/ambient/loops/town.ogg',
    rainSounds: ['/sfx/ambient/oneshots/thunder-far.ogg'],
  },
  [Region.SWAMP]: {
    ambientSounds: ['/sfx/ambient/oneshots/distant-groan.ogg', '/sfx/ambient/oneshots/tree-creak.ogg'],
    rainMusic: '/sfx/ambient/loops/swamp.ogg',
    rainSounds: ['/sfx/ambient/oneshots/thunder-far.ogg'],
  },
};

export const interiorAmbience = {
  ambientSounds: ['/sfx/ambient/oneshots/metal-creak.ogg', '/sfx/ambient/oneshots/drip.ogg', '/sfx/ambient/oneshots/pipe-knock.ogg'],
  rainMusic: '/sfx/ambient/loops/interior.ogg',
};
