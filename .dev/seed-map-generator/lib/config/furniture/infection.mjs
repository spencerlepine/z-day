// `CONFIG.furnitureSets` — the tentacle infection, from the `infection-props` sheet.

const GROWTHS = [
  ...[0.9, 0.6].map((chance) => ({ object: { 'tentacle-growth-large': 0.75, 'tentacle-growth-large-withered': 0.25 }, at: ['wall', 'open'], scatter: true, chance })),
  ...[0.9, 0.75, 0.5].map((chance) => ({ object: { 'tentacle-growth-medium': 0.85, 'tentacle-growth-medium-withered': 0.15 }, at: ['wall', 'side', 'open'], scatter: true, chance })),
  ...[0.85, 0.6].map((chance) => ({ object: { 'pustule-cluster-horizontal': 0.65, 'pustule-cluster-burst-horizontal': 0.35 }, at: ['wall', 'south', 'open'], scatter: true, chance })),
  { object: 'flesh-mound-horizontal', at: ['south', 'wall', 'open'], scatter: true, chance: 0.6 },
];
const SWALLOWED = [
  { object: 'specimen-tank-swallowed', at: ['wall', 'side'], scatter: true, chance: 0.6 },
  { object: 'lab-table-swallowed-horizontal', at: ['open', 'wall'], scatter: true, chance: 0.55 },
  { object: { 'chemical-shelf-swallowed-horizontal': 0.6, 'research-desk-swallowed-horizontal': 0.4 }, at: ['wall', 'south'], scatter: true, chance: 0.45 },
  { object: { 'chemical-shelf-swallowed-vertical': 0.4, 'server-rack-swallowed': 0.3, 'wall-locker-swallowed': 0.3 }, at: 'side', scatter: true, chance: 0.45 },
  { object: { 'hospital-bed-swallowed-vertical': 0.5, 'gurney-swallowed-vertical': 0.5 }, at: ['side', 'open'], scatter: true, chance: 0.4 },
  { object: 'centrifuge-swallowed', at: ['wall', 'side'], scatter: true, chance: 0.35 },
];
const SMALL = [
  ...[0.8, 0.6, 0.4].map((chance) => ({ object: { 'tentacle-growth-small': 0.8, 'tentacle-growth-small-severed': 0.2 }, at: ['side', 'wall', 'south'], scatter: true, chance })),
  ...[0.7, 0.45].map((chance) => ({ object: { 'pustule-sac': 0.65, 'pustule-sac-burst': 0.35 }, at: ['side', 'wall', 'south'], scatter: true, chance })),
  { object: 'flesh-mound', at: ['side', 'south'], scatter: true, chance: 0.5 },
];

export const INFECTION_FURNITURE = {
  // THE infected set (level 3, full flesh): the boss lair (Level 4) furnishes from it by name. Its open chambers
  // (`junction`, `chamber`, `hub`, `floor`) take the big growths, pustule clusters, flesh mounds and the half-swallowed lab /
  // bunker furniture; tunnels and alcoves (`tunnel`, `alcove`, `entry`) only 1-deep wall-hugging growths and sacs.
  // Rooms laid at infection 1-3 get the lighter `CONFIG.infection.objects` pass over their own set instead.
  infected: {
    seedSalt: 0x7E4C2,
    sheet: 'infection-props',
    clearDoorways: true,
    zones: {
      junction: [...GROWTHS, ...SWALLOWED, ...SMALL],
      chamber: [...GROWTHS, ...SWALLOWED, ...SMALL],
      hub: [...GROWTHS, ...SWALLOWED, ...SMALL],
      floor: [...GROWTHS, ...SWALLOWED, ...SMALL],
      tunnel: SMALL,
      alcove: [...SMALL, { object: 'pustule-cluster-horizontal', at: ['south', 'wall'], chance: 0.5 }],
      entry: SMALL,
    },
  },
};
