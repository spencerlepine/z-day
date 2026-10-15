// `CONFIG.regionAmbience`, `CONFIG.interiorAmbience` — ambient sound.

import { Region } from '../vocabulary.mjs';

// Ambient
// `ambientBed` is a quiet looping bed under the map's music (`music`, below); `ambientSounds` are
// far-off one-shots played over both at random. Rain audio is global (`RAIN_AUDIO` in `MusicSystem`),
// not per map. Overworlds look theirs up by `region`; every interior shares
// `interiorAmbience`. A region missing here falls back to the forest.
export const regionAmbience = {
  [Region.FOREST]: {
    ambientSounds: ['/audio/ambient/oneshots/distant-groan.ogg', '/audio/ambient/oneshots/tree-creak.ogg', '/audio/ambient/oneshots/crow-far.ogg'],
  },
  [Region.DOWNTOWN]: {
    ambientSounds: ['/audio/ambient/oneshots/distant-groan.ogg', '/audio/ambient/oneshots/metal-creak.ogg', '/audio/ambient/oneshots/crow-far.ogg'],
  },
  [Region.SWAMP]: {
    ambientSounds: ['/audio/ambient/oneshots/distant-groan.ogg', '/audio/ambient/oneshots/tree-creak.ogg'],
  },
};

export const interiorAmbience = {
  ambientSounds: ['/audio/ambient/oneshots/metal-creak.ogg', '/audio/ambient/oneshots/drip.ogg', '/audio/ambient/oneshots/pipe-knock.ogg'],
};

// Music — one `/audio/music/<name>.ogg` per map, in clear weather and rain alike (`ambientMusic`).
// `overworld` is each chunk's track by chunk index (0-based, like `bosses`); `interior` the track of a
// chunk's interiors where it differs from its overworld's (sparse). An interior takes, in order:
// its network's (`byNetwork`), its bunker template's (`byTemplate`), its house kind's (`byKind`), its
// parent interior's, else its chunk's `interior` / `overworld` track.
const t = (name) => `/audio/music/${name}.ogg`;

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
