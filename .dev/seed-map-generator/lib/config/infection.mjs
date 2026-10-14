// `CONFIG.infection` — the tentacle-infection reskin (lib/infection.mjs) laid over lab / bunker interiors on top of
// their own floor / wall / furniture sets. A network's or interior kind's `infection` knob — a level (0-3), weights
// of levels ({ 0: w, 1: w, 2: w, 3: w }), or either per skin ({ <skin>: ..., default? }) — is rolled once per map
// from its own stream (`seedSalt`): 0 clean, 1 specks, 2 patches, 3 full flesh (the boss lair). `floor`, `walls`
// and `objects` are each keyed by level 1-3; a level absent from one leaves that layer alone.
export const infection = {
  seedSalt: 0x7E4C1,
  // `paintInfectionFloor`, over the base floor set, per level: `flesh` the walkable `biomass-flesh` floor grown in
  // `coverage` of the open floor from `seeds` (per open cell) blobs, ragged-edged (ground-overlay), centre `variants`
  // [plain, 1-4] (3 pulses, 4 throbs), `over` overlay sheets it may cover, `swallow` the chance a full flesh cell eats
  // the floor's decal; `stamps` one 2x2 of `kinds` per `per` open cells, off passages; `veins` one vein run
  // (`<kind>_ns` / `_ew` middles, `_tip_<n|s|w|e>` ends) per `per` open cells, `length` cells, on bare floor; `decals`
  // passes like a floor set's (`chance`, `kinds`), `where` 'flesh' / 'floor' keeps one on / off the flesh (ground-decor).
  floor: {
    1: {
      decals: [{
        sheet: 'infection-floor-decals', chance: 0.06,
        kinds: { spore_specks: 3, vein_tendril: 2.5, creep_flecks: 2, slime_smear: 1.2, pustule_cluster: 0.3 },
      }, {
        sheet: 'lab-floor-decals', chance: 0.012, kinds: { biomass_specks: 1 },
      }],
    },
    2: {
      flesh: { sheet: 'biomass-flesh', coverage: 0.14, seeds: 0.01, variants: [0.5, 0.14, 0.12, 0.12, 0.12], over: ['bunker-wayfinding'], swallow: 0.3 },
      stamps: { sheet: 'infection-floor-decals', per: 220, kinds: { pustule_mound: 1 } },
      veins: { sheet: 'infection-floor-decals', kind: 'vein', per: 80, length: { min: 3, max: 6 } },
      decals: [{
        sheet: 'infection-floor-decals', chance: 0.09, where: 'floor',
        kinds: {
          creep_patch: 2.5, pustule_cluster: 2, creep_flecks: 2, spore_specks: 1.5, vein_tendril: 1.5, ooze_puddle: 1.2,
          pustule_burst: 1, slime_smear: 1,
        },
      }, {
        sheet: 'infection-floor-decals', chance: 0.06, where: 'flesh', kinds: { pustule_cluster: 2, pustule_burst: 1, pore_vent: 0.6 },
      }, {
        sheet: 'lab-floor-decals', chance: 0.025, where: 'floor', kinds: { biomass_patch: 1.5, biomass_specks: 1 },
      }],
    },
    3: {
      flesh: { sheet: 'biomass-flesh', coverage: 0.85, seeds: 0.02, variants: [0.42, 0.16, 0.14, 0.14, 0.14], over: ['bunker-wayfinding'], swallow: 0.7 },
      stamps: { sheet: 'infection-floor-decals', per: 110, kinds: { pustule_mound: 1 } },
      veins: { sheet: 'infection-floor-decals', kind: 'vein', per: 90, length: { min: 3, max: 5 } },
      decals: [{
        sheet: 'infection-floor-decals', chance: 0.1, where: 'flesh',
        kinds: { pustule_cluster: 2.5, pustule_burst: 2, digested_remains: 1.5, pore_vent: 1.5, ooze_puddle: 1, spore_specks: 1 },
      }, {
        sheet: 'infection-floor-decals', chance: 0.3, where: 'floor',
        kinds: { creep_patch: 3, pustule_cluster: 2, creep_flecks: 1.5, ooze_puddle: 1.5, pustule_burst: 1.5, slime_smear: 1 },
      }],
    },
  },
  // `infectDecor` / `infectCorners` / `infectedMaterial`, per level: `decor` ({ chance, kinds }) merged into the room's
  // wall decor (a network's face START decor, a house kind's north run), `chance` its own share of the cells on top of
  // the room's; `corners` the chance each wall corner (a network's face START ends, a house's north-run ends) grows
  // `biomass_corner`; `material` ({ chance, to: { <material>: weight } }) the walls swapped wholesale (per house zone)
  // — `bunker-infested`, reused as the boss lair's cavern wall. Decor from .claude/tools/art/world/structures/interior-walls (slots 644+).
  walls: {
    1: {
      decor: { chance: 0.06, kinds: { biomass_creep: 3, ooze_drip: 1.2, pustule_wall: 0.8, tentacle_burst_small: 0.5 } },
      corners: 0.1,
    },
    2: {
      decor: {
        chance: 0.16,
        kinds: {
          biomass_creep: 2, biomass_creep_heavy: 1.5, tentacle_burst_small: 2, tentacle_burst_medium: 1.5, ooze_drip: 1.5,
          pustule_wall: 1.5, vein_spread: 1, biomass_corner: 0.8,
        },
      },
      corners: 0.35,
    },
    3: {
      decor: {
        chance: 0.3,
        kinds: {
          biomass_creep_heavy: 2, tentacle_burst_small: 1.5, tentacle_burst_medium: 2, tentacle_burst_large: 2, ooze_drip: 1.5,
          pustule_wall: 1.5, vein_spread: 2.5, biomass_corner: 1.2,
        },
      },
      corners: 0.75,
      material: { chance: 0.85, to: { 'bunker-infested': 1 } },
    },
  },
  // `placeInfectionObjects`, after a room's furniture and before its containers, from the `infection-props` sheet
  // (`sheet`): per level, `swallow` the chance each placed furniture piece with a `swallowed` twin (same cells) swaps
  // to it in place; then `growths`: one piece of `pieces` (weights) per `per` open floor cells, at most `max`, `wall`
  // of them against a wall, on open floor off passages / links / the start and never cutting the floor in two.
  objects: {
    sheet: 'infection-props',
    swallowed: {
      'lab-table-horizontal': 'lab-table-swallowed-horizontal',
      'lab-table-ransacked-horizontal': 'lab-table-swallowed-horizontal',
      'specimen-tank': 'specimen-tank-swallowed',
      'specimen-tank-cracked': 'specimen-tank-swallowed',
      'chemical-shelf-horizontal': 'chemical-shelf-swallowed-horizontal',
      'chemical-shelf-looted-horizontal': 'chemical-shelf-swallowed-horizontal',
      'chemical-shelf-vertical': 'chemical-shelf-swallowed-vertical',
      'chemical-shelf-looted-vertical': 'chemical-shelf-swallowed-vertical',
      centrifuge: 'centrifuge-swallowed',
      'centrifuge-broken': 'centrifuge-swallowed',
      'research-desk-horizontal': 'research-desk-swallowed-horizontal',
      'research-desk-ransacked-horizontal': 'research-desk-swallowed-horizontal',
      'server-rack': 'server-rack-swallowed',
      'server-rack-dead': 'server-rack-swallowed',
      'server-rack-gutted': 'server-rack-swallowed',
      'gurney-vertical': 'gurney-swallowed-vertical',
      'gurney-overturned-vertical': 'gurney-swallowed-vertical',
      'hospital-bed-vertical': 'hospital-bed-swallowed-vertical',
      'hospital-bed-stripped-vertical': 'hospital-bed-swallowed-vertical',
      'hospital-bed-bloodied-vertical': 'hospital-bed-swallowed-vertical',
      'guard-desk-horizontal': 'guard-desk-swallowed-horizontal',
      'guard-desk-ransacked-horizontal': 'guard-desk-swallowed-horizontal',
      'wall-locker': 'wall-locker-swallowed',
      'wall-locker-open': 'wall-locker-swallowed',
    },
    1: {
      swallow: 0.08,
      growths: { per: 120, max: 2, wall: 0.85, pieces: { 'tentacle-growth-small': 3, 'pustule-sac': 2, 'pustule-sac-burst': 0.6, 'flesh-mound': 1 } },
    },
    2: {
      swallow: 0.35,
      growths: {
        per: 55, max: 6, wall: 0.7,
        pieces: {
          'tentacle-growth-small': 3, 'tentacle-growth-small-severed': 0.6, 'tentacle-growth-medium': 2, 'pustule-sac': 2, 'pustule-sac-burst': 1,
          'pustule-cluster-horizontal': 1.2, 'flesh-mound': 1.2, 'flesh-mound-horizontal': 0.8,
        },
      },
    },
    3: {
      swallow: 0.8,
      growths: {
        per: 30, max: 14, wall: 0.55,
        pieces: {
          'tentacle-growth-small': 2, 'tentacle-growth-medium': 2.5, 'tentacle-growth-medium-withered': 0.4, 'tentacle-growth-large': 1.5,
          'tentacle-growth-large-withered': 0.3, 'pustule-sac': 1.5, 'pustule-sac-burst': 1, 'pustule-cluster-horizontal': 1.5,
          'pustule-cluster-burst-horizontal': 0.8, 'flesh-mound': 1, 'flesh-mound-horizontal': 1.2,
        },
      },
    },
  },
};
