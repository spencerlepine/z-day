// `CONFIG.regionAmbience`, `CONFIG.interiorAmbience` — ambient sound.

import { Region } from '../vocabulary.mjs';

// Ambient
// `ambientBed` is a quiet looping bed under the map's music (`music`, below); `ambientSounds` are
// far-off one-shots played over both at random. The `rain*` pair replaces the bed and joins the
// one-shot pool only while the weather is rain — every bed recorded so far has rain in it, so for
// now clear weather has no bed. Overworlds look theirs up by `region`; every interior shares
// `interiorAmbience`. A region missing here falls back to the forest.
export const regionAmbience = {
  [Region.FOREST]: {
    ambientSounds: ['/sfx/ambient/oneshots/distant-groan.ogg', '/sfx/ambient/oneshots/tree-creak.ogg', '/sfx/ambient/oneshots/crow-far.ogg'],
    rainBed: '/sfx/ambient/loops/forest.ogg',
    rainSounds: ['/sfx/ambient/oneshots/thunder-far.ogg'],
  },
  [Region.DOWNTOWN]: {
    ambientSounds: ['/sfx/ambient/oneshots/distant-groan.ogg', '/sfx/ambient/oneshots/metal-creak.ogg', '/sfx/ambient/oneshots/crow-far.ogg'],
    rainBed: '/sfx/ambient/loops/town.ogg',
    rainSounds: ['/sfx/ambient/oneshots/thunder-far.ogg'],
  },
  [Region.SWAMP]: {
    ambientSounds: ['/sfx/ambient/oneshots/distant-groan.ogg', '/sfx/ambient/oneshots/tree-creak.ogg'],
    rainBed: '/sfx/ambient/loops/swamp.ogg',
    rainSounds: ['/sfx/ambient/oneshots/thunder-far.ogg'],
  },
};

export const interiorAmbience = {
  ambientSounds: ['/sfx/ambient/oneshots/metal-creak.ogg', '/sfx/ambient/oneshots/drip.ogg', '/sfx/ambient/oneshots/pipe-knock.ogg'],
  rainBed: '/sfx/ambient/loops/interior.ogg',
};

// Music — one `/sfx/music/<name>.ogg` per map, in clear weather and rain alike (`ambientMusic`).
// `overworld` is each chunk's track by chunk index (0-based, like `bosses`); `interior` the track of a
// chunk's interiors where it differs from its overworld's (sparse). An interior takes, in order:
// its network's (`byNetwork`), its bunker template's (`byTemplate`), its house kind's (`byKind`), its
// parent interior's, else its chunk's `interior` / `overworld` track.
const t = (name) => `/sfx/music/${name}.ogg`;

export const music = {
  overworld: [
    t('day-20'), t('day-20'), t('industrial-rust-line'), t('woods-hollow-pines'),
    t('downtown-gray-overpass'), t('industrial-rust-line'), t('swamp-bog-light'), t('suburbs-cul-de-sac'),
    t('railroad-last-freight'), t('military-perimeter'), t('military-perimeter'), t('graveyard-ashen-chapel'),
    t('woods-hollow-pines'), t('river-gray-current'), t('woods-hollow-pines'), t('abandoned-city-concrete-hollow'),
    t('radio-tower-dead-air'),
  ],
  interior: {
    9: t('military-2-lockdown'),
    10: t('military-2-lockdown'),
  },
  byNetwork: {
    sewers: t('sewers-runoff'),
    'sewers-main': t('sewers-runoff'),
    mine: t('mineshaft-lantern-depth'),
    'mines-adit': t('mineshaft-lantern-depth'),
    'mines-galleries': t('mineshaft-lantern-depth'),
    'mines-raise': t('mineshaft-2-black-vein'),
    'mines-workings': t('mineshaft-2-black-vein'),
    'mines-flooded': t('mineshaft-3-the-bottom'),
    'mines-motherlode': t('mineshaft-3-the-bottom'),
    'lab-l2': t('lab-specimen'),
    'lab-l3': t('lab-specimen'),
    'boss-lair': t('lab-specimen'),
    'boss-lair-catwalk': t('lab-specimen'),
  },
  byTemplate: {
    'veteran-pristine': t('safe-room-embers'),
    'veteran-dead': t('safe-room-embers'),
    'veteran-raided': t('safe-room-embers'),
    'storm-cellar': t('safe-room-embers'),
    'root-cellar': t('safe-room-embers'),
    'survivor-cache': t('safe-room-embers'),
  },
  byKind: {
    morgue: t('hospital-ward-9'),
  },
};
