# Unit Test Plan: Content Integrity

`data/schemas/` only checks the shape of each `data/` and `config/` file. These tests check the links between them, and that the game can be finished.

## 1. Every referenced id resolves

Walk every `*Id`/`-> folder id` field in `data/` and assert the target exists. Dangling ids are the most likely bug with this many cross-references.

Examples:

- `loot-tables -> items`, `mobs/bosses/containers -> loot-tables`
- `areas -> buildings -> rooms`, `rooms -> props/containers/spawn-tables`
- `shops/recipes/quests -> items`, `npcs -> dialogues/shops/quests`
- `items -> rarities/tags/equip-slots`, `consumables -> needs`, `biomes -> spawn-tables/weather`
- `triggers -> maps/flags/transitions/mobs/dialogues`, `config/game.yaml startMap -> maps`
- `transitions`, `maps`, `biomes`, `surfaces -> audio-manifest`
- `weapons/hostile-mobs/bosses -> projectiles`, `projectiles -> audio-manifest`, `props requiredTool -> tools toolType`
- `config/game.yaml endQuest -> quests`, and its final objective is a `bosses` defeat flag
- every `time-of-day` phase and `weather` id used in `spawn-tables` conditions exists
- every map interactable `type` -> `props`/`containers`, and every `placeable` item has a placed sprite
- status effects: `consumables applies/cures`, `weapons/projectiles/hostile-mobs/bosses onHit`, `biomes/areas/rooms effects`, `needs` empty-meter effect -> `status-effects`; every `damageType`/`resistances` -> `damage-types`
- locale keys (`nameKey`, `descKey`, `lineKeys`) exist in `locales/en.yaml`

Value checks on the same walk: every loot-table and spawn-table weight is > 0, and every `min <= max`.

## 2. Registry completeness

- Every item in `data/items/` has a matching sprite in `art/items/<category>/<id>` (one sprite used for inventory and world drop, plus equipped sprite where declared).
- Same check for mobs, NPCs, bosses, buildings and props: the `sprite` field points to a real file.
- Every `audio-manifest` path exists on disk.
- Every file under `art/` and `audio/` has a `credits.yaml` entry.
- Sprite sheets: dimensions are a multiple of the tile size, and every frame listed in the art tool's generated `.json` fits inside its `.png`.
- Animations: every character's `animations` states exist in its sprite sheet's `.json`.
- Status-effect icons are 1:1: every `status-effects` id has exactly one `art/ui/icons/status-effects/<kind>/<id>` and every file there matches an id of that kind. An orphan icon is a failure here, not a warning.
- Every `equippedSprite`, `portrait` (player, npcs, bosses) and projectile `sprite` points to a real file.

## 3. Hygiene

- Ids are unique within their folder, and interactable ids are unique within their map.
- Status effects:
  - `cures` only lists debuffs, and `applies` from a consumable (beyond spoiled-food `chance`) only lists buffs.
  - Every effect has at least one source; a `damageType` other than physical has at least one counter (armor `resistances` or a resist buff).
  - `npcs` and `passive-mobs` carry no status-effect fields.
- Locale files have identical key sets, and placeholders (`{count}`) match per key across languages.
- Locale keys nothing references are reported as warnings.
- `config/input.yaml`: no two actions share a binding, and every input action id used in code exists in it.
- `config/time-of-day.yaml`: phases cover all 24 hours with no gaps or overlaps.
- `config/settings.yaml`: every default is a valid value for its setting.
- `config/layers.yaml`: every map has the six required tile layers in contract order, uses no layer outside the contract, and has no `ground-decor` tile with a collider.
- Lint: no hardcoded player-facing strings in code; UI text goes through locale keys.
- Report orphans (art or data nothing references) as warnings, not failures.

Failures print `<file>: <field> -> <missing id>`.

## 4. Completability

Graph checks over maps, transitions, keys, quests and flags. Starting point is `config/game.yaml startMap`.

- Reachability: every map is reachable from `startMap` through `transitions`.
- Win condition: `endQuest` is completable from `startMap`, including reaching the final boss's arena.
- Transitions: every transition without `oneWay` has a matching return transition. Every transition target tile and map spawn point (`spawnX/spawnY`) is walkable and outside any hitbox.
- Softlocks: every key, and every item a quest needs, is obtainable from the region reachable without passing the lock it opens. A `oneWay` transition must not strand the player: the region it drops into either leads back or contains the rest of the path.
- Tools: every prop with `requiredTool` that gates progress or a needed material can be cleared with a tool obtainable before it.
- Crafting: every recipe's crafting station is reachable before the recipe's output is needed (for a quest, key or lock).
- Quests: prerequisites form no cycle, and every quest's objectives are obtainable once its prerequisites are met.
- Flags: every flag read (dialogue/trigger/quest conditions) is set somewhere, and every flag set is read somewhere.

Failures name the path, e.g. `key.bunker unreachable: only drops inside 014_overworld behind transition bunker-door`.

## 5. Economy

- Every shop item: sell price (value × sell multiplier) < buy price (price × buy multiplier), so buy-sell loops lose money.
- Every recipe: output value <= sum of input values, so crafting can't print money.
- Quest items never appear in shops or random loot-table entries.

## 6. Balance floors

Tuning is for humans; playability floors are for tests. Tests hold relationships and minimums from `data/balance/targets.yaml`, never exact values, so rebalancing means editing a stat or a band, never a test. New content is covered automatically by its `rarity`/`role` tag.

A pure calc module (`dps(weapon)`, `ttk(mob, weapon)`, `hitsToKillPlayer(mob)`, `dotDamageFromFull(effect, maxStacks)`, `expectedYield(region)`) is shared by the tests and `npm run balance-report`.

Floors:

- Every weapon's DPS sits inside its rarity band; fists sit below every weapon.
- Every mob: `ttk(mob, strongestWeapon) <= cap` (never unbeatable), and `ttk` vs its earliest spawn tier's expected weapon sits inside its role band.
- Every boss: `ttk` vs its arena tier's expected weapon sits inside the boss band.
- Every non-boss mob: `hitsToKillPlayer >= min` for its role (no one-shots).
- No untreated damage-over-time effect from a hit kills from full health over its duration, except ones with a cure (bleed -> bandage).
- Ambient effects (biome/area/room) are exempt from that, since they never run out; instead, the gear or buff that resists them must be obtainable before the region is needed for progression (checked with §4's reachability).
- Every tier's region yield (expected values) clears that tier's `region-floors`.
- Ranged weapons: a tier's expected ammo yield covers the shots needed to clear that tier's expected mobs.
- A tier's expected currency yield covers the shop price of that tier's expected gear.
- Every loot roll fits one stack.
- Run once per `config/difficulty.yaml` preset; the hardest preset must stay winnable.

Failures name the relationship, e.g. `shambler ttk 4.2s > fodder max 3s @ common`.

## 7. Saves

- `tests/fixtures/saves/` keeps one save per past `config/save.yaml` version; each must migrate to the current version and load.
- Every content id in every fixture (items, quests, flags, maps) still exists, or is listed in `save.yaml idAliases`. Deleting or renaming an id without an alias fails.
- World state:
  - A chest rolls loot on first open only. Take part of it, leave the map, come back and reload: the leftovers are still there and nothing re-rolls.
  - A destroyed object stays destroyed across re-entry and reload. An opened door stays open and passable from both sides.
  - A placed object persists until it's picked up, then its entry is gone.
  - A fresh world has empty world state; untouched objects never get an entry.
  - World-state keys are not versioned or migrated, so there's no fixture check for them (see `save.yaml`).
- `idAliases` targets exist, contain no chains or cycles, and no removed id is reused.
- Round-trip: a save from the current version saves, loads and saves again with identical output.
- Death: under `respawn` presets, dying restores the starting inventory and keeps level, xp, skills and flags. Under `permadeath` presets, dying deletes the save slot.

## 8. Map generator

`.claude/tools/data/maps` output gets the §4 walkability and spawn-point checks in CI, run on fresh output from a fixed set of seeds and not only on committed maps. A generator change can't ship broken seeds. The same seed run twice gives identical interactable ids, types and positions, since world state is keyed by those ids.

## 9. Balance report

`npm run balance-report` prints DPS per weapon, TTK per mob × tier, and yield per region. It never fails; it's the playtest tuning view. Tests guard the floors, the report guides the vibe.
