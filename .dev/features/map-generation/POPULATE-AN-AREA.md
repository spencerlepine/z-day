# FILL-AREA: build out ONE map area

You are a coding agent finishing ONE named area of the Z-Day overworld. The user names the area
(e.g. "Please finish implementing the graveyard") and all of its art already exists — buildings,
outdoor walls, props/structures, indoor room materials. Your job is to import that art into the map
generation tool so the area generates, seeded, inside its claimed ground. Do not draw art.

## Inputs you get

- The area name (one entry in `.dev/TODO-AREAS.md` — read its checklist section for the full content
  list: buildings, props, walls, indoor rooms, bosses/loot notes).
- The art, already shipped: buildings `content/art-v2/world/outdoor/structures/buildings/buildings-*.json`,
  props `*-props.json`, outdoor walls `16x16-outdoor-walls-*`, interactables (doors, hatches) in
  `objects/interactable/`, indoor materials `indoor-rooms-*` / `indoor-ledges-*`. Every sheet JSON
  carries absolute gids, per-object footprints (`size` in tiles) and colliders — read sizes from
  there, never hardcode them.

## The tool

`/home/spenlep/workplace/z-day/tools/v2-map-generator` — read its README.md and
`/home/spenlep/workplace/z-day/MAP-V2-AREAS-DESIGN.md` first. Key files:

- `lib/config/areas.ts` — the area's id, name, rect size (its id is in TODO-AREAS/areas config already).
- `lib/config/area-content.ts` — THE ENTRY POINT: the area's `chunks` (clear squares it claims),
  `fits` biomes, and its `buildings` list, which you fill in.
- `lib/areas/place.ts` / `openings.ts` — how the area got its **foundations** (open same-level squares,
  world tiles, on `GameMap.foundations`). Buildings go inside foundations, nowhere else.
- `lib/area.ts` — `buildArea`, where the `TODO(buildings)` stamper lives. Build the stamper generically
  (e.g. `lib/areas/stamp.ts`) if it doesn't exist yet; later areas reuse it.
- `lib/props/catalog.ts` — the pattern for loading object sheets and stamping multi-cell objects
  (cells → gids). Blocking objects go on the `objects` layer (`structures` for buildings is fine too —
  both y-sort), walk-through decor on `ground-decor`. One gid per cell per layer; two objects never
  share a cell.
- `lib/config/indoors.ts` + `lib/indoor.ts` — register the area's indoor rooms (id scheme
  `<area>-001_room`, `door:`/`link:` nesting) and furnish them. Indoor collision is trivial; keep it simple.
- `lib/random.ts` — ALL randomness: `hashAt(salt, x, y)` positional rolls or `seeded(scope)` streams.
  `Math.random`/`Date` are lint errors. Same seed ⇒ byte-identical maps, twice.

## Rules

1. **Fit the space.** Sum your building footprints (+2 tiles spacing each side, + door clearance).
   If the area's `chunks` in `area-content.ts` are too small, grow them (or the rect in `areas.ts`) —
   placement re-runs automatically and will throw if the world can't supply the space.
2. **Seeded, not hardcoded.** Building positions come from seeded packing inside the foundations
   (big footprints first, deterministic candidate order + `hashAt` jitter). Never fix absolute
   coordinates. Hardcode only small relative attachments ("garbage can beside the house's wall",
   "sign at the gate") as offsets from a placed building.
3. **Respect the terrain.** Keep off road tiles (`roads.reserved` / painted road gids), stairs, and
   ledge art. Foundations are same-level and clear by construction — stay inside them and you're safe.
4. **Doors wire the graph.** Outdoor building door cells become interactables leading to the indoor
   rooms you registered; follow the world graph (`lib/graph.ts`, exits in `lib/exits.ts`).
5. **Area-internal paths** between the area's foundations/doors: see the TODO at the top of
   `MAP-V2-TODO.md` (reuse `lib/roads/walk.ts` routing + path materials).
6. **Match the codebase.** Existing comment style, data-driven configs, files under the 500-line lint
   cap, minimal comments.

## Verify (all must pass before you're done)

```bash
cd /home/spenlep/workplace/z-day/tools/v2-map-generator
npm run release          # lint + typecheck + regen + verify-maps (slow, ~5 min)
npm run render:areas     # debug: foundations/areas overview PNG
npm run render:crop -- <x> <y> 80 60   # real art at the area — LOOK at it, 1x and zoomed
```

Run `regen:maps` twice; output must be byte-identical. Then check off the finished items in
`.dev/TODO-AREAS.md` and note anything you couldn't place (and why) under the area's entry.
