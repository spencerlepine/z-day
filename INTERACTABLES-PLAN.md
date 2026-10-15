# Task: Migrate world interactables (and their loot tables) from `InteractableRegistry.ts` into YAML content

## Goal

Move every interactable definition out of `src/entities/world/InteractableRegistry.ts` and into YAML under `content/data/`. Move the container loot tables out too. Then make the game load these definitions from YAML, the same way items, passive mobs, status effects and deer loot tables already do (see "Pattern to copy").

When you finish, the YAML is the single source of truth for every interactable's data. The game must behave exactly as it does now. All existing game logic must still work: doors, keyed doors, hatches, ladders, stairs, chests, breakables, fences, signs and area exits. When a later task places these objects on a map, they must work with no extra code.

This is **definitions only**. Map placement is a separate task (see Out of scope).

## Background

- The game is migrating hard-coded TypeScript content into `content/data/**/*.yaml`. Recent commits do this one area at a time: `4ae9da9d` (items + loot), `836bc57f` (status effects, crow/dog/bat), `53716e6a` (rodents). Read their diffs to see the pattern.
- **The target structure is already designed.** `.dev/features/yaml-content/GAME-CONTENT.yaml` is the spec for the whole `content/` tree. Every planned `content/data/<folder>/` already exists with a one-line `TODO.txt` listing its intended fields. Follow the spec. If you must differ from it, say so at the review stop.
- The art for interactables is already migrated. Sprite frame names and served asset paths are correct today. **Do not rename or move them.** Copy them into YAML as they are.
- `InteractableRegistry.ts` is about 2,300 lines. It holds:
  - `enum InteractableType`: about 80 types.
  - `INTERACTABLE_DEFS: Record<InteractableType, InteractableDef>` (line ~493). About 62 entries are written out. The others come from helpers:
    - `keyedDoorDefs()`: `vault_door`, `warehouse_door`, `lab_door`.
    - `stairDefs()`: 16 `stairs_{down,up}_{n,s,e,w}{1,2}` types.
    - `makeFenceDef()`: 9 `metal_fence_*` segments.
  - `interface InteractableDef`: the fields to migrate (line ~239). Collision ("hitbox") data lives in `tileWidth`, `tileHeight`, `flat`, `triggerInset`, `narrowInteract`, `removesColliderOnDamage`, `bulletCanPenetrate`. Where a frame blocks is `solid` on the frame in the art sheet JSON. Leave that in the sheet; do not copy it.
  - Enums `DestroyedBehavior` and `InteractAction`. Fields reference `ItemId`, `MapObjectState`, `VfxEffect`.
  - `interface LootEntry` (`itemId`, `chance`, `minQuantity`, `maxQuantity`, optional `minDifficulty`), `lootEntryRollsOn()`, and `CHEST_SLOTS = 18`. 13 defs have an inline `lootTable`.
  - `interface MapInteractable`: the per-instance placement shape (`x`, `y`, `destination`, `arrival`, ...). **Out of scope. Leave it in TS.**

## Where the YAML goes (from the spec)

The spec says a map's interactable `type` names either a **props id** or a **containers id**. So every `InteractableType` becomes exactly one entry in one of these two folders:

| Folder | Spec fields (`TODO.txt`) | Gets these types |
| --- | --- | --- |
| `content/data/containers/` | id, sprite set, slots, loot-table id (rolled once on first open, never refills), locked/key itemId, durability (same rules as props) | Everything that opens a chest grid (has `chestSlots`): `wooden_chest`, `metal_box`, `toolbox`, `first_aid_kit`, `*_tall_cabinet`, `ammo_crate_stack`, `supply_crate_stack`, ... |
| `content/data/world/props/` | id, sprite, hitbox, interactable, durability, minState, destroyedBehavior, removesColliderOnDamage, requiredTool, drops -> loot-tables id, isCraftingStation; "also signs, doors, levers, readable notes" | Everything else: doors, keyed doors, hatches/portals, ladders, stairs, breakables (barrels, crates), fences/gates, `wooden_sign`, `generator`, `area_exit` |
| `content/data/loot-tables/` | one shared schema (below) | All 13 inline `lootTable`s, one file per table |

Notes:

- `content/data/transitions/` holds **per-instance links** (from map + tile, to map + tile). That is placement. **Do not create transitions entries.** Door, hatch and stair *types* go in `world/props/`.
- **Coordinate with `AREA-PLAN.md`.** That task also creates `world/props/_common.yaml`, for outdoor decor. Before you start, check whether `world/props/_common.yaml` exists.
  - If it exists, extend it. Do not replace its fields.
  - If it does not exist, create it from the spec fields. Keep decor-only fields optional, so the area task can extend it.
  - Put interactable props in their own family files (e.g. `doors.yaml`, `hatches.yaml`, `breakables.yaml`). Do not put them in decor files.
- Group files by family. Use these names as a starting point: doors, locked doors, hatches/portals, ladders/stairs, breakables, fences, misc (sign, generator, area exit), and the containers.

Build the exact type list from the enum in step 1. Use it as your checklist. Every type must land in exactly one YAML entry.

## Loot tables: one schema for mobs, bosses and containers

The spec plans **one** loot-tables folder and schema: "id, weighted entries of itemId + min/max qty, roll count, guaranteed drops; used by mobs, bosses, containers". Do not create a second container loot schema or folder. **Extend the existing schema.**

Today there are three loot shapes in code. Only the first is in YAML:

| Shape | Where | Fields | How it rolls |
| --- | --- | --- | --- |
| Mob drop (in YAML) | `loot-tables/*-drops.yaml` (deer), loaded by `src/content/lootTables.ts` | `dropChance`, `maxDrops`, `rarities`, `itemIds` | One `dropChance` roll per kill. On a hit, 1..`maxDrops` weighted picks (`resolveLootTable` in `ItemRegistry.ts`). |
| Enemy drop (still TS) | `src/entities/actors/EnemyTypes.ts` (~line 333) | the same, plus `rareDrops: {itemId, chance}[]` | As mob drop, plus each rare drop rolled on its own. |
| Container (still TS) | `InteractableRegistry.ts` `lootTable: LootEntry[]` | per entry: `itemId`, `chance`, `minQuantity`, `maxQuantity`, `minDifficulty?` | Every entry rolled on its own (all, some or none). Chest: once on first open (`InteractableSystem.ts` ~792). Breakable: on break (~932). |

Enemy `rareDrops` and container entries are the same idea: independent per-item rolls. Suggested design (confirm it at the review stop):

- Keep `dropChance`, `maxDrops`, `rarities`, `itemIds` for the weighted picks.
- Add one list for independent rolls, e.g. `entries: [{ itemId, chance, minQuantity, maxQuantity, minDifficulty }]`.
- A container table uses `entries` and leaves the weighted-pick fields empty (`[]`, `0`).
- A later enemy migration can put `rareDrops` in `entries` with no new schema change.
- Existing deer tables gain the new field as `[]` and behave exactly as before.

Do not migrate enemy or boss loot in this task. Only make sure the schema can hold it. Update `loot-tables/_common.yaml`, `TODO.txt`, the `LootTable` type and the loader, and `content.test.ts` cross-reference checks (every `itemId` exists in items; `minDifficulty` is a valid difficulty).

## Sleep spots (last step)

`src/entities/world/SleepRegistry.ts` (54 lines) holds:

- `SLEEP_SPOT_OBJECTS`: a set of 16 object-sheet object names (beds, cots, sleeping bags, e.g. `single-bed-vertical`, `bunk-bed-stripped-vertical`). A bed is map furniture found on the chunk's tiles. It is **not** an `InteractableType`, and it has no interactable def.
- Tuning: `SLEEP_RANGE_PX`, `SLEEP_FROM_TIME_OF_DAY`, `SLEEP_UNTIL_TIME_OF_DAY`, `WAKE_TIME_OF_DAY`, `SLEEP_HOLD_MS`, `SLEEP_SOUND`.
- Logic: `isSleepTime()`.

Consumers: `src/systems/gameplay/SleepSystem.ts`, `src/systems/actors/EnemySystem.ts`, `src/systems/gameplay/ObservationSource.ts`, `src/__tests__/contract/coreMechanics.test.ts`. The sleeping bag item is already in YAML (`_sleepSpot: true` in `content/data/items/tools.yaml`). Leave it alone.

Where it goes:

- Put the tuning and the spot list in a `sleep:` block in `content/config/game.yaml`. Type it in `src/content/gameConfig.ts`, which already loads that file. Example keys: `rangePx`, `fromTimeOfDay`, `untilTimeOfDay`, `wakeTimeOfDay`, `holdMs`, `sound`, `spotObjects`.
- Keep `isSleepTime()` in TS. `SleepRegistry.ts` keeps only logic and reads its values from `GAME_CONFIG`. If nothing is left but re-exports, delete the file and point the consumers at `GAME_CONFIG`.
- Indoor furniture is not migrated yet, so there is no furniture prop to put a `sleepSpot` flag on. Do not create furniture props. Add a `TODO_PENDING` comment saying `spotObjects` moves to a `sleepSpot` flag on indoor furniture props when those are migrated.
- Validate in `content/content.test.ts`: every `spotObjects` name exists in a shipped object sheet, and `sound` is a served audio path.

## Sources

| What | Path | Use |
| --- | --- | --- |
| Content spec | `.dev/features/yaml-content/GAME-CONTENT.yaml` | Target structure for all of `content/`. Read the `loot-tables`, `containers`, `world.props`, `transitions` and `maps` lines. |
| Unit test plan | `.dev/features/yaml-content/GAME-CONTENT-UNIT-TEST-PLAN.md` | What the content tests are meant to check. |
| File to migrate | `src/entities/world/InteractableRegistry.ts` | All defs, helpers and loot tables. |
| Folder TODOs | `content/data/{containers,world/props,loot-tables,transitions}/TODO.txt` | Intended fields per folder. |
| Loot YAML + loader | `content/data/loot-tables/` (`_common.yaml`, `buck-drops.yaml`, ...), `src/content/lootTables.ts` | Extend as described above. |
| Loot consumers | `src/systems/gameplay/InteractableSystem.ts` (~792 chest roll, ~932 breakable roll), `src/entities/items/ItemRegistry.ts` (`resolveLootTable`), `src/__tests__/lootTables.test.ts` (every container roll must fit in one stack) | Must keep working with identical results. |
| Loader helper | `src/content/yamlRegistry.ts` (`loadEntries`) | Loads a folder of YAML lists by `id` and rejects duplicate ids. |
| Pattern to copy | `content/data/items/_common.yaml` + `src/content/items.ts` + `src/entities/items/ItemRegistry.ts` | Items keep their enum (`ItemId`) and types in TS; the data comes from YAML. `items.test.ts` keeps the enum and YAML in sync. Also see `src/content/passiveMobs.ts`, `src/content/statusEffects.ts`. |
| Locales | `content/locales/en.yaml` | Player-facing strings (`hintLabel`, `unableToInteractText`, `chestOpenHintLabel`, sign text) may move to locale keys like items do with `nameKey`. Your call; explain it at the review stop. |
| Schema enforcement | `content/content.test.ts` | Checks ids, cross-references, `_common.yaml` schemas and served asset paths. |
| Importers (must still compile and pass) | `src/systems/gameplay/InteractableSystem.ts`, `src/systems/world/{MapSystem,OverworldStream,TilesetSystem}.ts`, `src/entities/world/{MapTransition,MapObjectState}.ts`, `src/systems/render/SpriteAtlas.ts`, `src/ui/overlays/ChestOverlay.ts`, `src/entities/ContractContent.ts`, `src/constants.ts`, `src/__tests__/*` (`lootTables`, `mapTransition`, `powerSource`, `contract/*`, `helpers/overworldAreas`) | |
| Map generator (read-only) | `.claude/tools/data/maps/lib/types.ts` | Mirrors `MapInteractable` and type ids. Do not change it. Do not rename any type id. |

## Scope

### In scope

1. Design `containers/_common.yaml`, the interactable fields of `world/props/_common.yaml`, and the loot-tables schema extension. Document them the same way the existing `_common.yaml` files do: a commented field list plus a type template.
2. Write every interactable type into YAML. This includes the helper-built ones (keyed doors, 16 stairs, 9 fence segments). Write each one out as its own entry. If repetition is heavy, you may add a small, documented YAML mechanism. Explain it at the review stop.
3. Write all 13 loot tables to `loot-tables/*.yaml`. Each interactable references its table by id (`drops` on props, `lootTable` on containers). Do not inline loot. Keep `minDifficulty`.
4. Add a loader (`src/content/interactables.ts`, or one per folder). Make `INTERACTABLE_DEFS` come from it. Keep in TS: `InteractableType`, `DestroyedBehavior`, `InteractAction`, `InteractableDef`, `MapInteractable`, `LootEntry`, `lootEntryRollsOn`. Remove the hard-coded data and the helpers that only built data.
5. Add validation: every enum value has exactly one YAML entry across `containers/` and `world/props/`, and every interactable YAML entry is a known enum value. Enum-typed fields hold valid enum strings. Fail loudly at load time or in tests. Do not fail silently at runtime.
6. Update the `TODO.txt` files for `containers/`, `world/props/` and `loot-tables/` so they show what is done and what is still pending.
7. Migrate `SleepRegistry.ts` data into `content/config/game.yaml` (see "Sleep spots").

### Out of scope (do not do)

- Do not place interactables on any map. Do not change `MapInteractable`, the map generator (`.claude/tools/data/maps/`), map YAML, or regenerate maps. Do not create `transitions/` entries.
- Do not rename, add or remove interactable types or their string ids. Saves and generated maps reference them.
- Do not change art, sprite frame names, or sound/asset paths.
- Do not change gameplay. Durability, loot odds, quantities, sounds, hints, collision and transitions must come out identical.
- Do not migrate hostile-mob or boss loot (`EnemyTypes.ts`). Only make the schema ready for it.
- Do not change outdoor decor props. They belong to `AREA-PLAN.md`.
- Do not migrate indoor furniture or place beds. Sleep moves only its spot-name list and tuning.
- Do not migrate mounted weapons. They have their own plan (`MOUNTED-WEAPONS-PLAN.md`).

## Steps

1. **Inventory.** List every `InteractableType`, its target folder (`containers` or `world/props`), its family file, and the source of its def (written out, `keyedDoorDefs`, `stairDefs`, `makeFenceDef`). List every `lootTable` and the types that use it. Record the baseline: full `npx vitest run` and `content/content.test.ts` results on the current tree. Save this as `.dev/tmp/interactables-migration-map.md`. It is a working file and is not shipped.
2. **Schema + worked examples. Then stop for review.** Write the schemas. Fully migrate:
   - one chest with a loot table (`wooden_chest`),
   - one breakable with drops (`wooden_crate`),
   - one keyed door (`vault_door`),
   - one hatch/ladder pair (`bunker_hatch` + `bunker_ladder`).

   Wire the loader for these. Run the tests. Report the schemas, the examples and the open design choices (loot schema shape, locale keys, repetition, any spec deviation) to the user. **Wait for approval** before step 3.
3. **Migrate the rest**, family by family. Check each one off against the step-1 inventory.
4. **Remove the TS data.** Remove it only after every type loads from YAML.
5. **Sleep.** Migrate `SleepRegistry.ts` as described in "Sleep spots". Run the sleep tests (`coreMechanics.test.ts` and any `sleep` tests) before and after.
6. **Verify** (below) and report.

## Rules

- **Parity is the bar.** For every type, the def loaded from YAML must deep-equal the def the old TS produced. One way to prove this: before deleting the TS data, add a temporary test that compares the two for all types. Report its result. Then delete the test with the TS data.
- Every entry lists every field in its folder's `_common.yaml`. Use the empty value (`null`, `[]`, `false`) where a field does not apply. This matches the other content folders.
- Enum values are written as their string values (`damaged`, `persist`, `consume`, ...), as items YAML does.
- Colors (`fallbackColor`) must stay exact. Hex strings or numbers are fine; document which one.
- Match the existing id style, comment density and YAML formatting. Keep a top-of-file comment in each family file. Carry over the useful doc comments from the TS (e.g. why a hatch uses `removesColliderOnDamage`) as YAML comments.
- If a field cannot be expressed cleanly in YAML, keep that piece in TS. Add a short comment saying why, and list it in the report. Do not force it.

## Verification

```bash
npx vitest run content/content.test.ts   # baseline before this task: 13 failures in data/biomes/* and data/maps/overworld.yaml; add no new ones
npx vitest run                           # full suite; compare against the step-1 baseline
npx tsc --noEmit
npx eslint src content --ext .ts
```

Done when:

- every `InteractableType` loads from YAML, and the parity check passed for all of them;
- the deer loot tables still load and roll as before;
- sleep reads every value from `GAME_CONFIG`, and the values are unchanged;
- no new test failures compared with the step-1 baseline;
- `InteractableRegistry.ts` holds only types, enums and logic. It holds no per-type data;
- `git diff --stat` shows no changes under `.claude/tools/data/maps/`, `content/art/`, `content/audio/` or `content/data/transitions/`.

## Deliverables / final report

1. Changed files: `content/data/containers/*.yaml`, `content/data/world/props/*.yaml` (interactable families + `_common.yaml`), `content/data/loot-tables/*.yaml` (+ `_common.yaml`, `TODO.txt`), the new loader(s) in `src/content/`, `src/content/lootTables.ts`, `src/entities/world/InteractableRegistry.ts`, `content/config/game.yaml`, `src/content/gameConfig.ts`, `src/entities/world/SleepRegistry.ts` (slimmed or deleted) and its consumers, and any updated tests or locales.
2. A short report containing:
   - the schemas for containers, interactable props and loot tables, and why you chose them;
   - how an enemy's `lootTable` + `rareDrops` will map onto the new loot schema later;
   - a per-family table: number of types, target folder, number with loot, and anything kept in TS (with the reason);
   - the parity check result;
   - the test, tsc and eslint results compared with the baseline;
   - open follow-ups for the placement task (e.g. fields the generator or `transitions/` will need).
3. Do not commit unless asked.
