# v2-map-generator

Entry-point: ./index.ts

```bash
npm run regen:maps     # generate map JSON files
npm run regen:minimap  # generate minimap
npm run release        # lint, typecheck, regen maps + minimap, verify
npm run typecheck      # tsc --noEmit
npm run preview        # open the preview page
npm run render:roads   # debug PNG of the road network: preview/renders/roads.png
npm run render:crop -- stair   # real tile art round a road at a stair / bridge / paved (or <x> <y> [w] [h])
npm run render:crop -- area 034_overworld   # one area's foundations in real art, interactables as dots
npm run render:areas   # area placement debug PNG (--stats adds clear-square supply): preview/renders/areas.png
```

## Areas: what is built inside the foundations

`lib/areas/stamp.ts` runs one layer after another on a shared `Canvas`. Each layer reads the content
(`content/data/world/areas/*.yaml`, the building / prop / wall art JSON) and has its own seeded scope, so
re-tuning a later layer never moves an earlier one:

| # | Layer | Module |
|---|---|---|
| 0 | layout profile (urbanity, clusters, density, lots; YAML `layout`, derived when null) | `layout.ts` |
| 1 | legality grid (buildable + level, summed-area tables) | `legal.ts` |
| 2 | envelope: cores + warped distance field the town grows in | `envelope.ts` |
| 2 | skeleton: streets grown from the cores, Poisson anchors, arrival vista | `skeleton.ts` |
| 3 | buildings: scored placement, landmark + sightline, grow then degrade | `place-buildings.ts` |
| 3b | condition: decay toward the fringe, fire clusters | `condition.ts` |
| 4 | lots | `lots.ts` |
| 5 | compound walls (v1 autotile port) and yard fences, gates, navigability | `walls.ts`, `wall-autotile.ts` |
| 6 | roads, tiered by urbanity | `roads.ts`, `paths.ts` |
| 7 | ground patches owned by buildings, yards, compounds, fires | `patches.ts` |
| 8a | secret pocket (chain-link pen) + loot breadcrumbs | `story.ts` |
| 8 | interactables at sites, props and decals by the signal field | `props.ts` |
| 8b | supply: the tier's region floor (`content/data/balance/targets.yaml`) met by topping up containers | `supply.ts`, `config/balance.ts` |
| 9 | verify: violations fail `verify-maps`, warnings are content to tune | `verify.ts` |
| 9b | zone tags (`zones` on each area map) | `zones-tag.ts` |

Per-area results (placed / unplaced slots, envelope growth, walls, roads, loot, violations, warnings) are in
each area map's `stats` (`output/areas/<id>.json`).
