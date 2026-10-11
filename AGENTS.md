# Z-Day — Game Developer Guide

2D top-down zombie survival RPG running entirely in the browser. Single-player, no backend.

**Stack:** Vite · PixiJS (rendering) · Howler.js (audio) · Zustand vanilla (state)
**Commands:** `npm run dev` · `npm run build` (= `tsc && npm test && vite build`) · `npm test`

This file holds only design rules and non-obvious constraints. For *how* something works, read
the code — most systems carry a docblock explaining their design. See "Maintaining this file" at
the bottom before editing it.

---

## What fails the build

- **Dead code.** `noUnusedLocals` + `noUnusedParameters`. Prefix a deliberately unused parameter
  with `_`; an unread private field must be deleted.
- **Unused or missing assets.** `src/__tests__/assetUsage.test.ts` fails on any file under
  `src/assets/` nothing references, and on any `/sprites/...`-style path to a missing file.
  Mockups, reference art and unwired sounds go in `.dev/assets/`, never `src/assets/`.
- **Rarity tiers out of order.** `rarity.test.ts` requires the `Rarity` enum order, descending
  `RARITY_WEIGHTS`, and non-overlapping weapon `attackStat` bands to agree. One `ItemId` per
  weapon — never per-tier variants (`shotgunRare` etc.).
- **Raw `Math.random`.** `rng.test.ts` allows it only in `src/Rng.ts`: gameplay rolls use `simRandom()`
  (seeded per world), presentation-only rolls use `cosmeticRandom()`. If gameplay ever reads it back, it's sim.
- **UI scale steps.** `uiScale.test.ts` pins the scale and the `--ui-art` pixel per screen size;
  update it if you change `UI_SCALE_MULTIPLIER` or `uiArtFor`.

---

## Architecture

```
src/
  entities/    data & tuning: registries, stat blocks, plain runtime classes (no Pixi systems)
  systems/     per-frame behaviour that owns Pixi display objects
  components/  engine primitives (Camera, Input, Physics, CollisionWorld, Pathfinding)
  ui/          DOM/CSS menus and HUD (not Pixi)
  state/       the persisted Zustand store
  index.ts     wiring — every system is constructed and the game loop lives here
tools/         offline generators: maps, minimap, ground tiles, sprites
```

**Tuning numbers live beside what they tune** (`entities/`), not in `constants.ts`, which is only
for values genuinely shared across domains.

### Dependency rules (check before adding a module)

- **`systems/` is a ladder grouped by role, not by entity**: `world/`, `render/`, `audio/` are
  leaves that import no sibling; `feedback/` may import only `render/`; `actors/` and `gameplay/`
  sit on top. `gameplay/` → `actors/` is normal; `actors/` → `gameplay/` is limited to the three
  existing imports — don't add a fourth.
  ```bash
  cd src/systems && grep -rn "from '\.\./" world render audio   # must print nothing
  cd src/systems && grep -rn "from '\.\./gameplay/" actors      # must stay at 3
  ```
- **`entities/`**: `traits/` hangs off `Entity` (import `Entity` back as `import type` only).
  `items/` → `actors/` has exactly one upward edge (`ItemRegistry` → `ENEMY_TYPES`); don't add a
  second. When two domains need the same enum, give it its own leaf module that imports nothing
  (like `ItemId.ts`, `Rarity.ts`, `Direction.ts`) rather than picking a host.
- **`ui/`**: surfaces (`screens/`, `huds/`, `overlays/`, `debug/`) may import leaves
  (`styles/`, `components/`) and root services, **never each other**. A shared thing inside a
  surface gets promoted to `components/`.
  ```bash
  cd src/ui && grep -rn "from '\.\./\(screens\|huds\|overlays\|debug\)/" screens huds overlays debug  # must print nothing
  ```
  File suffix states the kind: `<Name>ScreenUI` (registered base screen, `switchTo`),
  `<Name>Overlay` (stacked, `pushOverlay`), `<Name>HUD`. Class name matches filename.
- Where a cycle would close, inject the dependency after construction (`setDogSystem(...)`) or
  use `import type`.

---

## Core design invariants

**State (`src/state/gameStore.ts`)**
- The store is the single source of truth: read it every frame, don't cache copies; mutate only
  through its actions.
- No `migrate`, no persist `version`. A new field just gets a default in `freshDefaultState`
  (which also resets it on new game). Runtime mirrors of a field must be reset by hand.
- It's IndexedDB: write on structural change or coarse buckets, **never per frame**.
- Store world mutations sparsely — absent means default; don't write defaults into the save.
- The inventory is a positional grid with `null` holes; anything iterating it must tolerate `null`.
- Never persist derived/transient values: buffed stats, stamina, wild dogs, positions of dogs.

**Entities**
- `Entity.x`/`.y` are accessors (the `Player` proxies them to the store) — don't make them fields.
- `player` is a module singleton façade over the store; use `player.centerX`/`bounds`.
- Capabilities hang off `Entity` and are opt-in by data, never by code: `stamina` / `deathAnimations`
  are `null` unless the type declares a config; `buffs` / `debuffs` are always present.
- `AiShared.ts` / `AlertIcon.ts` are shared by enemies and the dog — changing them changes both.
  They hold mechanics only; state machines stay in the owning system. Add a parameter rather than
  special-casing a caller.

**Data-driven gameplay** — adding content should be a data edit, not a new `switch`:
- Enemy attacks are `EnemyTypeDef.abilities`; a new attack kind = `AbilityKind` + options type +
  one `case` in `EnemySystem.executeAbility`. Bosses are an enemy type with a `boss` block.
- Buffs/debuffs are `BuffDef`/`DebuffDef` + an item's `_buff`/`_debuff`. Nothing switches on
  `BuffType`. Effects are resolved on read — never mutate `PLAYER_STATS`.
- Damage types: `PHYSICAL` is the default; resistance lives on buffs.
- Gameplay timers are `dt`-driven, never wall-clock, so pausing freezes them for free.
- Logic advances only in `runTick` (`index.ts`), one `SIM_DT` tick at a time; `timing.test.ts`
  fails on any wall-clock call (`Date.now`, `setTimeout`, rAF…) not allowlisted with a reason.

**Choke points — don't bypass them or add a second path**
- Enemy damage: `EnemySystem.damageEnemy` (feedback, resistance, kill, loot, boss defeat record).
  Player damage: `EnemySystem.damagePlayer`. Dog damage: `DogSystem.damageDog` (area hazards only).
  Deer damage: `DeerSystem.damageDeer` — a new player damage source calls it beside `damageEnemy`.
- Consuming an item: `consumeInventoryItem` in `ItemConsumption.ts`.
- What is solid: `CollisionWorld`. Dynamic colliders/bodies register once in `index.ts`; who
  blocks whom is the single `ACTOR_BLOCKS` table. Use `isBoxClear` (not tile tests) for spawns.
- Populating a chunk: `DogSystem.spawnForChunk` etc. are called from the three chunk-load sites in
  `index.ts` (boot, resume, door transition) — new transition paths go through them.
- Tamed-dog cap: `DogSystem.canTameAnotherDog()` only.
- Where actors may spawn, wander or flee: `MapSystem.getPlayableMask` (a forest opening joins the
  walking region to the woods past its trigger). A new spawner or target picker must respect it.

**Input (`src/components/Input.ts`)**
- Never compare raw key codes outside `Input.ts`; ask for an `Action`. Input is modal (`InputMode`).
- Key hints resolve letters via `getKeyForAction(action)` — never hardcode `"(X)"`.
- The W-press priority chain lives in `SlotBarHUD.ts` (loot → tame → build → consume). New
  W behaviours slot into that chain and return whether they claimed the press; only show a hint
  when the action would succeed.
- In game, the only input is one `ControllerFrame` per loop (`Input.setFrame`). Never add a
  `window` key listener to an in-game surface; read `Input` (DOM menus: `pumpMenuNavigation`).

**AI contract (`src/contract/`) is frozen** — trained agents depend on it.
- Its enums and payload fields are append-only: never rename, reorder, remove or re-mean one.
- `src/__tests__/contract/` must never be edited to make a game change pass; an edit there is a
  `schema_version` bump. If one fails, the game change is wrong.
- New content must map to a contract category (`entities/ContractContent.ts`, `contract/Categories.ts`);
  `categories.test.ts` fails the build on an item without one.
- Contract events are emitted only at the choke points above; emitting never affects gameplay.

---

## Maps & generated content

- **Maps are generated — never hand-edit `src/assets/maps/*.json`.** The generator deletes and
  rewrites them. Edit `tools/seed-map-generator/lib/config.mjs` (`CONFIG`: rooms and their area
  types, biomes, interiors, scatter, man-made `props`, boss and mounted-gun placement; phases are the other `lib/`
  modules) and regenerate.
  ```bash
  cd tools/seed-map-generator
  node generate-maps.mjs && node verify-maps.mjs && node gen-minimap.mjs
  ```
  The minimap manifest is committed and **not** rebuilt by `npm run build`.
  **Nibble walls** (mass-wall rooms with 8px corner steps): the art is baked offline, not by the generator. If a room's
  layout changes, run `NIBBLE_OFF=1 node generate-maps.mjs`, then `tools/interior-wall-smoothing/bake-nibble.py`
  (`tools/character-sprite-generator/.venv/bin/python`), then the usual steps; a stale patch is skipped with a warning
  and the room stays on the 16px grid.
- Map ids encode the world tree (`001_overworld`, `001-002_room`, `001-002-001_room`).
- Destructibles, doors and transition triggers are `interactables`, never tiles. The only door art
  faces south, so every door needs walkable floor directly below it (artless thresholds — `doorway`,
  a forest opening's `area_exit` — are exempt). Every building has exactly one overworld door.
- Tree/shrub/boulder/log object sheets (`*-trees`, `shrubs`, `boulders`, `logs` in `tiles/objects/static/`)
  are generated by `tools/object-tile-generator/` (own CLAUDE.md) — edit its models, never the PNGs.
  Its sheets are append-only: reordering changes gids that maps store.
- Plateau ledges/stairs (`ledges` sheet) are generated by `tools/ledge-tile-generator/` from a 3D model;
  maps find edge pieces by a 5×5 mask key (a taller cliff key near a vertical cliff), and `pieces.lock.json`
  / `cliff-pieces.lock.json` pin their gids — never delete them.
- Sunken water (a pond's bank, `water-ledges` sheet) comes from the same tool's `sunken.py`, keyed the same way
  (`water-pieces.lock.json` pins its gids). Its pieces leave the water open, so the map's water tiles and their
  animation show through: a sunken pond's cells must be the full water tile, never an edge.
- Wall materials (`walls-<material>` sheets) are generated by `tools/outdoor-wall-generator/` from the grayscale `walls`
  template, which stays shipped: the map generator pieces walls from it, then `skinWalls` remaps them. Append-only gids.
- UI chrome textures (`src/assets/sprites/ui/`) are generated by `tools/ui-texture-generator/` —
  edit its palette/grids, never the PNGs; its palette mirrors `UI_THEME`.
- Ground tile art/colours: `tools/ground-tile-generator/`. Path/road sheets (dirt-road, dirt-path, gravel-path, paved-road, rail-road; their layouts are `pieces` in tilesets.json): `tools/path-tile-generator/` — edit its definitions, never the PNGs. Sprite models: `tools/character-sprite-generator/`
  (has its own CLAUDE.md).
- Item sprites (ground drops and slot icons, `src/assets/sprites/items/`) are generated by
  `tools/item-sprite-generator/` (own CLAUDE.md): 24×24, outlined, `palettes/items.yaml`. A new or
  redrawn item is a model there named by its `sprite` frame name; never hand-paint item PNGs.
  `import <item>` only when the user names it. Native-size projectile art (`_projectileSprite`) is excluded.
- Before drawing any new object, decor, tile or sprite, search the existing art (object models, static sheets, the
  interior-wall `DECOR` list, ground `tilesets.json`) and reuse an equivalent that fits the theme; draw only what is
  missing. The view is 3/4 axonometric: round things on the floor (rugs, medallions, chalk circles) are foreshortened
  ellipses, never top-down circles.

---

## Conventions

- **Always use enums** for fixed value sets; convert string-union types to enums. Take facings
  and their helpers from `src/entities/Direction.ts`.
- `ItemMetadata` has no index signature on purpose — declare a new property there first.
- **Asset filenames** are lowercase-kebab. Grid sheets lead with the *cell* size:
  `16x16-attack-sheet.png`; the sibling atlas is named for the animation (`attack.json`).
  Items are one `.png` + `.json` per item in `items/<category>/`, auto-discovered by `SpriteAtlas`
  (an item's `sprite` is the atlas frame name, not a path).
- Asset paths in code are root-relative (`/sfx/...`, `/sprites/...`); the leading slash is
  required by `resolveAssetPath`.
- The player has one sprite set; armor changes stats, never pixels.
- Lighting textures are generated at runtime, never shipped as PNGs.

### Sound

- **Every feature ships with its sounds. Never leave one for later.** If a change adds anything
  the player should hear, launch the Sound Design Agent in the same task, as a background
  sub-agent for each sound. That covers a weapon, item, enemy, ability, interactable, UI action or
  new area. Give it `.dev/agents/SOUND-DESIGN-AGENT.md` plus a plain-English description of the
  sound and the event that plays it. It sources, installs, credits and wires the sound itself.
  Don't wait on it: runs can go in parallel, one sound or one family per run. Pass its
  "listen to" notes on to the developer. A gap you have to audit for later is what this rule
  prevents.
- `// TODO-HUMAN-ADD-SFX` marks a stand-in only when the agent came back NOT-FOUND or
  HUMAN-DOWNLOAD. It is never a substitute for launching the agent.
- Every sound ships as `.ogg` with a `<name>-license.txt` beside it (source, author, license).
  Only CC0 / CC-BY / OGA-BY; anything not CC0 must also be listed in `CreditsScreenUI.ts`.

### UI

- One theme, "Bunker" (`styles/BunkerStyles.ts`): stepped, riveted plate metal in whole art pixels.
  Rules: no pure black/white in DOM chrome; red/green are semantic only; depth from borders, never
  blur/glow/soft shadows or blending gradients (hard stops only); stepped corners
  (`steppedCorners`), never rounded; hover = brighter.
- Every surface calls `injectBunkerStyles()`. `SharedStyles.ts` holds tokens and each component's
  structure; its chrome (frames, states) lives only in `BunkerStyles.ts`.
- Build with the primitives, never hand-roll a bevel: `menuEntryHtml()` + `ButtonVariant` (Back is
  `BACK`, `DANGER` is for destructive/exit), `windowHtml()` (title on the pointed plate),
  `bunkerBevelCss()` for any other framed box, `plateCss()` for a label plate.
- Colours come from `var(--ui-*)` / `UI_THEME` — no raw hex in components. Promote a style needed
  twice to `BunkerStyles.ts`.
- **Sizes:** layout is UI units (`uiPx(n)`, `--ui-size-*`/`--ui-font-*`/`--ui-space-*`, `uiPxValue`
  in JS); pixel-art chrome is `artPx(n)` (`--ui-art`, whole px at every scale). Textures repeat at
  N × `--ui-art` with `pixelated` rendering; nothing stretches. `UI_SCALE_MULTIPLIER` is the one
  global size knob. No media queries, no `vw`/`vh` sizing. A fixed-px frame (map bezels, laid out
  by `MAP_FRAME_INSET_PX`) pins `--ui-art` locally instead.
- Every surface must fit from 844×390 (scale 0.75) to 4K, and narrower than 4:3 sizes as 4:3; long
  content scrolls inside its window. Check with `.dev/ui-mockups/_tools/shoot-matrix.mjs`.
- World-space Pixi UI (tooltips, floating bars) follows the same chrome via `BAR_STYLES` /
  nine-slice textures; the boss name is the deliberate exception (white, no plate).
- A screen owns its DOM and implements only `show()`/`hide()`; `ScreenManager` decides visibility.
  New screen: `ScreenId` + `SCREEN_AUDIO` entry + `register()` in `index.ts`.

---

## Maintaining this file

CLAUDE.md is loaded into every session, so every line costs context. Before adding to it, ask:
**could a future agent learn this by reading the code?** If yes, put it in a docblock next to the
code instead (or nowhere).

Add or update an entry only when it is:
- a **rule or invariant** that the code can't enforce and that a reasonable change would break
  (a dependency direction, a choke point, "never persist X");
- a **non-obvious location** — something that lives somewhere you wouldn't grep for (e.g. a
  generator config rather than `src/`);
- a **build/test gate** or workflow step a change would otherwise trip over.

Don't add: feature walkthroughs, tuning values, file-by-file tables, per-feature "where things
live" lists, history of past refactors, or anything a test already pins. Keep entries to one or
two lines; if a rule changes or a referenced file/symbol is renamed, update or delete the entry
in the same change. Prefer removing a stale line over adding a new one.
