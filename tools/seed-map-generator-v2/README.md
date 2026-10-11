# seed-map-generator-v2

Entry-point: ./index.ts

```bash
npm run regen:maps     # generate map JSON files
npm run regen:minimap  # generate minimap
npm run release        # lint, typecheck, regen maps + minimap, verify
npm run typecheck      # tsc --noEmit
npm run preview        # open the preview page
npm run render:roads   # debug PNG of the road network: preview/renders/roads.png
npm run render:crop -- stair   # real tile art round a road at a stair / bridge / paved (or <x> <y> [w] [h])
npm run render:areas   # area placement debug PNG (--stats adds clear-square supply): preview/renders/areas.png
```
