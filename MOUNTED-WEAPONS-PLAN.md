# Task: Migrate mounted weapons from `MountedWeaponRegistry.ts` into YAML content

## Goal

Move every mounted-weapon definition out of `src/entities/world/MountedWeaponRegistry.ts` and into YAML under `content/data/mounted-weapons/`. Then make the game load these definitions from YAML, the same way items, passive mobs and status effects already do.

When you finish, the YAML is the single source of truth for every mounted gun's data. The game must behave exactly as it does now: every gun mounts, aims, fires, overheats, collides and draws as before. The registry's own header promises "a new mounted gun is one entry here plus its sprite sheet — no code". After this task, that entry is a YAML entry.

This is **definitions only**. Where guns are placed on maps is out of scope.

## Background

- The game is migrating hard-coded TypeScript content into `content/data/**/*.yaml`, one area at a time. Recent commits: `4ae9da9d` (items + loot), `836bc57f` (status effects, crow/dog/bat), `53716e6a` (rodents). Read their diffs to see the pattern.
- `.dev/features/yaml-content/GAME-CONTENT.yaml` is the spec for the whole `content/` tree. It has **no entry for mounted weapons yet**. Add one (a one-line field summary, like its neighbours), and create `content/data/mounted-weapons/TODO.txt` in the same style as the other folders.
- The art is already migrated: `content/art/world/shared/mounted-weapons/<gun>/` (`idle.json`, `fire.json`, optional `manned.json`, `floor.png`, `hull-*.png`). Paths are correct today. **Do not rename or move them.**
- `MountedWeaponRegistry.ts` is 749 lines. It holds:
  - `enum MountedWeaponId`: 21 ids. 12 are guns (`mounted_50cal`, `mounted_minigun`, `mounted_mk19`, `mounted_twin_aa`, `mounted_potato_cannon`, `mounted_scrap_ballista`, `mounted_recoilless`, `mounted_cupola`, `mounted_rocket_pods`, `mounted_sonic_dish`, `sentry_m1919`, `sentry_mortar`). 9 are hull variants: tank/humvee × olive/tan × horizontal/vertical.
  - `interface MountedWeaponDef` (lines ~40–195). Fields include `name`, `sprite`, `floor`, `hull { sprite, box }`, `mannedSheet`, `gunnerCropBottom`, `gunnerLift`, `gunnerSilhouette`, `gunnerOffset`, `frameAnchor`, `facings[] { row, screenAngle }`, `flashFrameDuration`, `damage`, `fireInterval`, `maxRangeTiles`, `impactRadiusTiles`, `spreadRadians`, `fireSound`, `mountSound`, `tracerSkipPx`, `round { ammo -> ItemId, throwSpeed, fuseSeconds }`, `mountRangeTiles`, `dismountStepPx`, `baseBox`, `cursor`, `heat: OverheatConfig`, and the `_`-prefixed `_alwaysOverrideTooltip`, `_projectileSpacer`, `_directionFacing`, `_coneDegreeSize`, `_shakeExplosion`. Read the doc comment on every field.
  - Shared presets that defs spread in: `TWELVE_FACINGS`, `SENTRY_RIGHT_FACINGS`, `MORTAR_RIGHT_FACINGS`, `GENERATED_GUN`, `COOLING`, `TANK`, `HUMVEE`, and the four `*_HULL_*` boxes. The 8 tank/humvee ids differ only in `id`, `sprite` and `hull`.
  - Logic: `AimCone`, `aimCone()`, `clampToCone()`, `isInCone()`. **Keep these in TS.**
  - `interface MapMountedWeapon` (line ~738): one placed gun on a map. The map generator emits it. **Out of scope. Leave it in TS.**

## Sources

| What | Path | Use |
| --- | --- | --- |
| File to migrate | `src/entities/world/MountedWeaponRegistry.ts` | Defs, presets, the enum. |
| Heat type | `src/entities/traits/Overheat.ts` (`OverheatConfig`) | The `heat` field's shape. Keep the type in TS. |
| Consumers (must still compile and pass) | `src/systems/gameplay/MountedWeaponSystem.ts`, `src/systems/gameplay/CombatSystem.ts`, `src/systems/world/MapSystem.ts` (`mountedWeapons?: MapMountedWeapon[]`), `src/__tests__/mountedWeaponCone.test.ts` | |
| Ammo items | `content/data/items/ammo.yaml` (see the comment at line ~90 on the tank's round) | `round.ammo` becomes an items id. Update that comment's file reference. |
| Loader helper | `src/content/yamlRegistry.ts` (`loadEntries`) | Loads a folder of YAML lists by `id`, rejects duplicates. It calls `yaml`'s `parse()` with default options. |
| Pattern to copy | `content/data/items/_common.yaml` + `src/content/items.ts` + `src/entities/items/ItemRegistry.ts` | Enum and types stay in TS; data comes from YAML. `items.test.ts` keeps enum and YAML in sync. |
| Locales | `content/locales/en.yaml` | `name` is player-facing. Items use `nameKey` -> locales. Your call; explain it at the review stop. |
| Schema enforcement | `content/content.test.ts` | Checks ids, cross-references, `_common.yaml` schemas and served asset paths. |
| Art tooling that cites the registry (comments only) | `.claude/tools/art/characters/mounted-weapons/scripts/{mounted-weapons,sentry-weapons}/make-sheets.py`, `.claude/tools/art/characters/mounted-weapons/scripts/mounted-weapons/README.md`, `.claude/tools/art/characters/body-sheets/models/player.model`, `.claude/tools/art/world/props/models/military/{tank,humvee}-*-static-*.object.yaml` | Their comments say "`facings` in MountedWeaponRegistry.ts", "hull box in MountedWeaponRegistry", etc. Point them at the new YAML. Change comments only. |

## Design points to settle at the review stop

1. **Presets.** Five shared blocks are spread into many defs. Pick one approach and justify it:
   - (a) Write every entry out in full. This matches the other folders ("every entry lists every field"). Parity and the schema test keep the copies honest.
   - (b) YAML anchors and aliases within one file. Note that merge keys (`<<: *tank`) only work if `parse()` is called with `{ merge: true }`. That changes the shared loader for every folder, so prove it changes nothing else.
   - (c) A small documented `extends: <id>` field resolved by the loader.

   Default to (a) unless the repetition is clearly worse.
2. **`Infinity`.** Some guns have `maxRangeTiles: Infinity`. YAML's `.inf` parses to `Infinity`. Use it, or use `null` meaning "no limit", and document the choice.
3. **File grouping.** Suggested: one file per family, e.g. `heavy-guns.yaml`, `launchers.yaml`, `sentries.yaml`, `vehicles.yaml` (tank + humvee). Keep a top-of-file comment in each.
4. **`name` vs `nameKey`.**

## Scope

### In scope

1. Write `content/data/mounted-weapons/_common.yaml`. Document it the same way the existing `_common.yaml` files do: a commented field list plus a type template. Carry over each field's doc comment from `MountedWeaponDef` in short form.
2. Write all 21 ids into YAML.
3. Add `src/content/mountedWeapons.ts`. Make `MOUNTED_WEAPON_DEFS` come from it. Keep in TS: `MountedWeaponId`, `MountedWeaponDef`, `MapMountedWeapon`, `AimCone` and the cone functions. Remove the hard-coded defs and the preset constants.
4. Add validation: every enum value has exactly one YAML entry, and every entry is a known enum value. `round.ammo` is an items id. `sprite`, `hull.sprite`, `fireSound` and `mountSound` are served paths. `_directionFacing` is a valid `Direction`. Fail loudly at load time or in tests.
5. Add the spec line to `GAME-CONTENT.yaml` and write `content/data/mounted-weapons/TODO.txt`.
6. Update the comment references in the art tooling listed above.

### Out of scope (do not do)

- Do not change map placement: `MapMountedWeapon`, `MapSystem.ts` placement code, the map generator (`.claude/tools/data/maps/`), or map YAML.
- Do not rename, add or remove any `MountedWeaponId` or its string id. Saves and generated maps reference them.
- Do not change art, sheets, sounds or asset paths. Do not re-run the art scripts.
- Do not change gameplay. Damage, fire rate, heat, cones, cursor ranges, collision boxes and draw order must come out identical.
- Do not touch `InteractableRegistry.ts`, `SleepRegistry.ts` or loot tables. They belong to `INTERACTABLES-PLAN.md`.

## Steps

1. **Inventory.** List every `MountedWeaponId`, which presets it uses, and every field it sets. Record the baseline: full `npx vitest run` and `content/content.test.ts` results on the current tree. Save this as `.dev/tmp/mounted-weapons-migration-map.md`. It is a working file and is not shipped.
2. **Schema + worked examples. Then stop for review.** Write `_common.yaml` and fully migrate three guns that cover the field range:
   - `mounted_50cal` (plain gun, `floor`, full `heat`),
   - `sentry_mortar` (cone, `_directionFacing`, `round` with ammo),
   - `mounted_tank_olive_horizontal` (`hull`, `mannedSheet`, gunner silhouette).

   Wire the loader for these. Run the tests. Report the schema, the examples and your answers to the four design points. **Wait for approval** before step 3.
3. **Migrate the rest.** Check each id off against the step-1 inventory.
4. **Remove the TS data.** Remove it only after every id loads from YAML.
5. **Update references**: the spec line, `TODO.txt`, the art tooling comments, the `ammo.yaml` comment.
6. **Verify** (below) and report.

## Rules

- **Parity is the bar.** For every id, the def loaded from YAML must deep-equal the def the old TS produced, including `Infinity` and float values like `1 / 30`. One way to prove this: before deleting the TS data, add a temporary test that compares the two for all 21 ids. Report its result. Then delete the test with the TS data.
- Write fractions such as `1 / 30` as decimals that equal the TS value exactly. If a decimal cannot match exactly, say so and propose an alternative (e.g. a `flashFps` field). Do not silently round.
- Every entry lists every field in `_common.yaml`. Use the empty value (`null`, `[]`, `false`) where a field does not apply.
- Enum values are written as their string values, as items YAML does.
- Match the existing id style, comment density and YAML formatting. Carry over the useful comments (e.g. why the 50cal's steep rows were rendered at ~71.7 degrees) as YAML comments.
- If a field cannot be expressed cleanly in YAML, keep that piece in TS. Add a short comment saying why, and list it in the report.

## Verification

```bash
npx vitest run content/content.test.ts   # baseline before this task: 13 failures in data/biomes/* and data/maps/overworld.yaml; add no new ones
npx vitest run                           # full suite; compare against the step-1 baseline
npx tsc --noEmit
npx eslint src content --ext .ts
```

Done when:

- every `MountedWeaponId` loads from YAML, and the parity check passed for all 21;
- `mountedWeaponCone.test.ts` passes unchanged;
- no new test failures compared with the step-1 baseline;
- `MountedWeaponRegistry.ts` holds only the enum, types and cone logic. It holds no per-gun data;
- `git diff --stat` shows no changes under `.claude/tools/data/maps/`, `content/art/` or `content/audio/`. Under `.claude/tools/art/`, only comments changed.

## Deliverables / final report

1. Changed files: `content/data/mounted-weapons/*.yaml` (+ `_common.yaml`, `TODO.txt`), `src/content/mountedWeapons.ts`, `src/entities/world/MountedWeaponRegistry.ts`, `.dev/features/yaml-content/GAME-CONTENT.yaml`, `content/content.test.ts` if changed, the comment-only art tooling edits, and any locale changes.
2. A short report containing:
   - the schema and your answers to the four design points;
   - a per-file table: ids, and anything kept in TS (with the reason);
   - the parity check result;
   - the test, tsc and eslint results compared with the baseline.
3. Do not commit unless asked.
