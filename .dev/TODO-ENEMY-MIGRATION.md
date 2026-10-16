# Migrate enemies, their loot and their spawning from TypeScript to YAML

## Goal

Move the hostile-mob and boss registry out of TypeScript into `content/data/`. Then wire YAML spawn rules so each
overworld area spawns the right enemies for its difficulty tier and biome, and each boss spawns in its area. When
this is done:

1. Every enemy type and boss is a YAML entry. `src/entities/actors/EnemyTypes.ts` no longer holds per-type data.
2. Every enemy's drops come from `content/data/loot-tables/`.
3. Which enemies spawn where is data in `content/data/spawn-tables/`. It is picked by tier, and optionally narrowed by
   biome, area or surface. No hard-coded spawn arrays stay in TS.
4. On the v2 streamed overworld, waves use the difficulty of the area the player is in. Today every overworld area
   rolls `moderate`.
5. Bosses are assigned to areas (zero or one per area) and spawn inside a zone in that area.
6. Per-type enemy stats (health, attack) are checked against the balance targets and tuned where they miss.

## Background: what exists today

Read these before you design anything.

**Enemy registry (source):**

- `src/entities/actors/EnemyTypes.ts` (~1660 lines):
  - `HostileMobType` (17 mobs, incl. bears and `SWAMP_LURKER_ZOMBIE`) and `BossMobType` (11 bosses; only
    `SAND_GOLEM_BOSS` has mechanics, the rest are `placeholderBoss(...)`).
  - `EnemyTypeDef`, `EnemyStats`, `BossDef`, `SubmergedConfig`, `EnemyInventoryEntry`.
  - `ENEMY_TYPES` (~line 715): one record per type, with `lootTable` and `rareDrops`.
  - Spawning: `MAX_ENEMY_COUNT`, `NEARBY_ENEMY_CAP`, `SPAWN_WAVE_CONFIG` (per-tier pacing),
    `SPAWN_WEIGHTS_BY_DIFFICULTY` (~line 1518, the hard-coded per-tier mix), and `BEAR_SPAWN_WEIGHTS` /
    `BEAR_SPAWN_CHANCE` (a separate per-chunk roll for forest floor).
  - `ENEMY_AI_CONFIG`: shared state-machine tuning.
- `src/entities/actors/EnemyAbilities.ts`: ability shapes and their numbers.
- `src/systems/actors/EnemySystem.ts`: the consumer.
  - Wave tier: `chunk.spawn?.tier ?? chunk.difficulty` (~line 571).
  - Bear roll: ~line 659.
  - Dev boss spawning: `spawnDevBosses`, ~line 800.
  - Authored placements: `chunk.placedEnemies`, ~line 820.
- `src/systems/world/MapSystem.ts`:
  - `MapBoss`: one authored boss per map; its id keys `globalStore.defeatedBosses` and `bossHealth`.
  - `MapPlacedEnemy`: e.g. swamp lurkers on water.
  - `MapSpawnOverride`.
  - Today these were all emitted by the V1 generator. The v2 generator (`.claude/tools/data/maps/`) emits none of them.
- `src/systems/world/OverworldStream.ts`:
  - The streamed overworld is one chunk with `difficulty: 'moderate'` hard-coded (~line 145).
  - Each `OverworldArea` in the manifest already carries its own `difficulty`. Only the location card reads it.

**Content already in YAML (destination and the pattern to copy):**

- `content/data/hostile-mobs/TODO.txt` and `content/data/bosses/TODO.txt`: the planned field lists. Both folders
  are otherwise empty.
- `content/data/passive-mobs/`, `ai-types/`, `spawn-tables/`, `loot-tables/`: the finished passive-mob migration.
  Copy its conventions exactly:
  - A `_common.yaml` schema per folder, where every entry lists every field.
  - A loader in `src/content/` built on `yamlRegistry.ts` (see `passiveMobs.ts`, `spawnTables.ts`, `lootTables.ts`).
  - Cross-reference checks in `content/content.test.ts`.
  - The `TODO.txt` "done / TODO_PENDING" lines, kept up to date.
- `content/data/spawn-tables/_common.yaml`: schema is `id, chance, count, mapPrefixes, entries {mobId, weight},
  followers`. `mobId` points at passive-mobs only today. Its TODO_PENDING already lists "hostile mob entries".
- `content/data/biomes/*.yaml`: each biome lists its allowed `spawnTables`. `src/content/biomes.ts` has the check
  (`spawnTables.includes(tableId)`). It is enforced only for deer today.
- `content/data/world/areas/*.yaml`: one entry per area (`id`, `fits` -> biomes, buildings, props, containers, ...).
  No enemy, spawn or boss fields yet.
- `content/data/maps/overworld.yaml`: each overworld map has `area`, `biome` and `difficulty` (tier). The header
  comment explains how tiers are assigned.
- `content/data/balance/targets.yaml`: `tiers` (tier -> expected weapon rarity), `dps-bands`, `time-to-kill` per
  role (`fodder`/`tank`/`elite`/`boss`), `hits-to-kill-player`. Loaded by `src/content/balance.ts`.
- `.dev/GAME-BALANCE-DESIGN.md`: §4 (enemy tuning), §5 (spawning), §9 (floors as tests), and the tuning checklist.
- `.dev/features/yaml-content/GAME-CONTENT.yaml`: the overall content plan (the `hostile-mobs`, `bosses` and
  `spawn-tables` entries).

## Requirements and decisions already made

**Spawn rules: extendable and data-driven.**

- Most generic zombies spawn by difficulty tier only. Keep that the default.
- Some enemies are restricted. For example:
  - The swamp lurker spawns only in swamp water.
  - Bears spawn only in certain forests.
  - Future mobs will add more rules like these.
- Build one spawn-table system that handles both cases through conditions on the table. Conditions can include:
  - tier
  - biome
  - area
  - surface such as water
  - forest floor
- Extend the existing `spawn-tables/` + biome `spawnTables` seam. Do not create a parallel system.
- Do not replace `SPAWN_WEIGHTS_BY_DIFFICULTY` with another hard-coded TS array.
- Fold the bear roll into this system. If it truly needs its own path, say why in your report.
- Which mob is a static enemy (the swamp lurker) and where it may stand is also data in this system. Its placement
  and persistence follow "Static enemies" below, not the wave rules.
- Pick the smallest set of conditions that covers today's mobs. Do not add conditions nothing uses.

**Balance:**

- Do not rebalance loot tables. Moving drops as-is is enough.
- Enemy strength and max health may need tuning.
- `.dev/GAME-BALANCE-DESIGN.md` §4 rules that enemy health is per type and is never scaled per area. A tier gets
  harder by changing which types spawn. Follow that rule:
  - Tune each type's own stats against `time-to-kill` and `hits-to-kill-player` for its role at the tier where it
    spawns.
  - Tune the tier mixes.
  - Do not add per-area health or damage multipliers.
- `content/config/difficulty.yaml` (player difficulty presets) is out of scope.

**Bosses:**

- An area has zero or one boss, never two.
- Bosses are not assigned to areas yet. Propose a boss -> area mapping from each boss's theme and the area/biome
  list, then confirm it with the human before you commit it.
- A boss spawns at a random point inside a zone in its area: a circle or box defined in data. A boss is never part
  of the random wave roll.
- Keep the existing boss runtime behaviour:
  - dormant until approached
  - auto-heal
  - boss music
  - defeated-forever flag and persisted health keyed by a unique id
- `MapBoss` assumes one boss per map. The streamed overworld is one map holding many areas, so you must decide how a
  per-area boss is keyed and found. Explain the choice in your report.
- Boss mechanics that are still `TODO` (all but the Sand Golem) stay out of scope. Migrate their data as-is.

**Spawn pacing to preserve:**

The player should feel that zombies wander into an area over time. They should never see the game re-roll an area
around them. Today these mechanisms protect that feeling, all in `EnemySystem.ts` and `EnemyTypes.ts`. Keep every
one working. You may move their numbers to YAML, but keep their behaviour.

- **Top-up waves, never a re-roll.**
  - A batch of `batchMin..batchMax` spawns every `intervalMin..intervalMax` seconds (`SPAWN_WAVE_CONFIG`).
  - It spawns only while live wave enemies are under both `MAX_ENEMY_COUNT` (room-wide) and `NEARBY_ENEMY_CAP`
    (near the player). See `update()`, ~line 1070.
- **Indoor rooms can be cleared.**
  - An indoor room gets one spawn budget per visit: `INDOOR_TILES_PER_ENEMY`, held in `spawnBudget`.
  - An emptied room waits `ROOM_CLEARED_RESPAWN_DELAY` (900 s) before its next wave.
  - Re-entering a room the player left cleared keeps that wait (`spawnForChunk`, ~line 611).
- **Re-entry restores, not re-rolls.**
  - `src/systems/world/RoomMobSnapshots.ts` puts the same mobs back where they stood until `ROOM_MOB_SNAPSHOT_TTL`
    expires.
  - A room adjacent to the last one is `prewarmed`: its enemies are already risen when the player arrives.
- **Placement away from the player.**
  - Enemies spawn `SPAWN_RING_TILES` (6–14 tiles) from the player, on tiles in the player's walking region
    (`pickSpawnPositions` in `src/systems/actors/AiShared.ts`).
  - A new wave enemy plays the 10-frame emergence, climbing out of the ground.
  - No camera-visibility check exists today. Indoors, keep it that way.
- **Night scaling.** At night every cap is multiplied by `NIGHT_SPAWN_CAP_MULTIPLIER` (×1.25).

**Overworld spawning model (first iteration):**

The rules above were built for V1, where the player was in one room at a time and each room had its own mob count.
The v2 overworld is one streamed map the player roams freely. That breaks the room model:

- `spawnForChunk` runs once for the whole overworld, with `difficulty: 'moderate'` hard-coded.
- Enemies are never despawned by distance. Enemies the player leaves behind keep counting toward `MAX_ENEMY_COUNT`
  (6 at moderate). Once that many are alive anywhere on the map, waves stop for good.

Replace this, on the overworld only, with a population that follows the player. Keep indoor rooms on the current
room model.

- **Spawn around the player, off camera.**
  - Wave enemies spawn in a ring around the player.
  - The ring's inner edge sits just outside the camera view. Check against the camera (`Camera.isVisible`), not a
    fixed tile count, so the player never sees the game place an enemy.
  - The ring's outer edge is a data-set radius.
  - An off-camera spawn may arrive already risen, and idle or wandering. The emergence would play unseen anyway.
- **Local density, not a map-wide count.**
  - Count only the live enemies inside an active radius around the player.
  - Waves top that count up to the cap and pacing of the tier where the player is.
  - The map-wide count becomes a safety ceiling only.
- **Each spawn uses its own spot's rules.** The area, biome and surface under each spawn tile pick its spawn tables
  and tier. A ring that straddles a boundary can then spawn both areas' mobs.
- **Linger, then despawn.**
  - An enemy beyond a despawn radius (larger than the spawn ring, for hysteresis) stays alive for a linger time.
    If the player walks back toward it in that time, they still run into it.
  - After the linger time it is removed silently, off camera, and frees its slot.
  - Do not despawn an enemy that is chasing the player, a boss or an authored placement.
- **Area crossings never re-roll.**
  - Do not call `spawnForChunk` or `clearAll` when the player crosses into another area.
  - Enemies already alive keep living.
  - The wave timer carries on. An area change never triggers an instant spawn.
- **Streaming safety.** Spawn only on tiles whose chunk is loaded and that are in the player's walking region.
- **Snapshots.** Decide whether `RoomMobSnapshots` still applies to the overworld or only to indoor rooms, and
  explain the choice in your report.

Put the radii, linger time and density numbers in YAML next to the other spawn tuning, marked `TODO-HUMAN` as
first-pass values.

**Static enemies (first iteration):**

Some enemies hold a fixed spot instead of wandering in with waves. The swamp lurker waiting in swamp water is one.

How they work today:

- They are `MapPlacedEnemy` entries (`chunk.placedEnemies`).
- They were emitted by the V1 generator (`CONFIG.waterEnemies`) and spawned by `spawnPlaced` in `EnemySystem.ts`
  (~line 824).
- The v2 generator emits none of them.
- A kill is not remembered: they respawn every time their map loads.

Requirements:

- **Same spot every time.** Derive placements deterministically from the world seed, like the generator's other
  seeded placements (`hashAt` in `.claude/tools/data/maps/lib/random.ts`).
  - Data says which mob goes on which surface, in which biome or area, and at what density.
  - Prefer the map generator writing them into the overworld manifest, as it does for interactables. Rolling them in
    the game at runtime is the alternative.
  - Either way, give each placement a stable id.
- **Outside the wave population.** Static enemies never count toward the overworld density, never come from the wave
  ring, and never take part in linger/despawn.
- **Spawn and unload with streaming.**
  - Spawn a static enemy when its tile's chunk streams in, or when it comes near the player.
  - Remove it when its chunk streams out.
  - It returns to the same spot, at full health, the next time that chunk streams in.
- **Kill persistence.** A killed static enemy stays dead for a respawn delay set in data, keyed by its stable id, so
  the player cannot farm it by walking away and back. Permanent death is a choice you may propose. Ask before you
  make it permanent.

Out of scope: patrol routes, and static enemies on dry land beyond what today's mobs need.

This is a first iteration. Out of scope:

- herds or hordes
- off-screen simulation of lingering enemies
- saving overworld mobs across a reload
- per-area spawn budgets

## Plan

Work in stages. Keep `npm run build` passing at the end of each one.

1. **Registry.**
   - Add `hostile-mobs/` and `bosses/`: `_common.yaml` schema plus one file per mob or boss, following the
     passive-mobs conventions.
   - Add a loader in `src/content/`.
   - Move each type's `lootTable` / `rareDrops` into `loot-tables/` entries, pointed at by a `lootTableId`. See
     `loot-tables/TODO.txt` for the intended shape.
   - Point `EnemySystem` and the other readers at the registry. Find them with
     `grep -rlE "ENEMY_TYPES|HostileMobType|BossMobType|EnemyType\." src`.
   - Remove the data from `EnemyTypes.ts`. Types, enums the code still needs, and `ENEMY_AI_CONFIG` may stay.
   - Abilities: do the "Enemy throws and projectiles" items below in this stage.
2. **Spawning.**
   - Extend the spawn-table schema and loader for hostile mobs and the conditions above.
   - Move the per-tier mixes and the bears into YAML tables.
   - List the tables on the biomes (and areas, if you add an area condition).
   - Implement the overworld spawning model above.
   - Implement the static enemies below.
   - Keep the indoor room model unchanged: `MAX_ENEMY_COUNT`, `NEARBY_ENEMY_CAP`, `SPAWN_WAVE_CONFIG`, budgets and
     the cleared delay. Moving those numbers to YAML is optional.
3. **Bosses.** Add the boss -> area assignment and spawn zone after the human confirms the mapping. Wire spawning
   and persistence for the streamed overworld.
4. **Balance pass.**
   - For each mob, compute time-to-kill against its tier's expected weapon, and hits-to-kill-player.
   - Tune the stats that fall outside the band.
   - Add or extend a test that holds those bands as floors (see §9).

## Constraints

- Follow the YAML conventions of the finished migrations:
  - Comment headers explain every field.
  - `-> folder id` cross-references are checked in `content/content.test.ts`.
  - Update each folder's `TODO.txt`.
- Keep saves compatible. Mob type ids are stored in room snapshots and boss ids in `globalStore`, so keep the
  existing string ids, such as `walker-zombie` and `sand-golem-boss`.
- Generated maps are written by `.claude/tools/data/maps`. Never hand-edit files under `src/assets/maps/`. If you
  change the generator, regenerate and run `.claude/tools/data/maps/scripts/verify-maps.ts`.
- Do not change art, sounds or loot-table contents.

## Stop and ask the human when

- You are ready to commit the boss -> area mapping.
- A balance change would move a type into a different role (fodder, tank or elite), or would change a tier's mix
  by more than a tweak.
- A type's current data cannot be expressed in the schema without a behaviour change.

## Verification

- `npm run build` passes (`tsc`, the full test suite and `vite build`).
- `content/content.test.ts` covers the new folders and cross-references.
- The projectiles test reads ability projectile ids from YAML (see below).
- In the dev server, check all of these:
  - A moderate overworld area and a harder area spawn different mixes.
  - The swamp lurker appears only in swamp water.
  - Bears appear only in their forests.
  - A boss appears inside its zone, stays dead after a kill, and keeps its health after the player leaves.
  - Walking across an area boundary leaves the live enemies in place and spawns nothing at once. The next wave
    follows the new area's pacing.
  - On the overworld, no enemy appears on screen. Waves keep coming after a long walk; they do not stall at the cap.
  - Walk away from an enemy and come straight back: it is still there. Walk away for longer than the linger time:
    it is gone.
  - A swamp lurker stands on the same water tile on every visit, and after a reload with the same seed. Once killed,
    it stays gone for its respawn delay.
  - A cleared indoor room stays empty when the player leaves and comes straight back.

## Output

When finished, report:

- The files added and removed, grouped by stage.
- The final spawn-table schema and its conditions, with one example table each for a generic, a biome-restricted
  and a surface-restricted mob.
- The boss -> area mapping and how bosses are keyed on the streamed overworld.
- The overworld spawning model as built: radii, linger time, density per tier, the snapshot decision, and known
  gaps for the next iteration.
- Static enemies as built: where placements are generated, how ids are formed, and the respawn delay.
- A balance table with one row per mob: role, spawn tiers, health and attack before and after, and time-to-kill
  against the expected weapon.
- Anything left `TODO_PENDING`, and why.

## Enemy throws and projectiles (notes from the mounted-weapons / projectiles migration, 2026-10-15)

What is already in YAML, ready for enemies to point at:

- `content/data/projectiles/` is the registry of what flies (throw type, sprite, trail, explosion effect and sound, shake,
  rocket flight, ground effect). `hostile.yaml` already holds `fireball` and `poison-ball`; a plain enemy lob flies the
  thrown `grenade` (`thrown.yaml`). Schema in its `_common.yaml`.
- `content/config/throwables.yaml` holds the shared flight feel and sounds every throw uses, enemy throws included.
- `src/content/projectiles.ts` `projectileMetadata(id)` turns a projectile into the metadata keys `ThrowableSystem` reads;
  items use it through `_projectileId`. Enemies should use the same: an ability names a projectile id.

What is still in TS, blocked on the enemy migration:

- `src/systems/actors/EnemySystem.ts` `throwAbility` (~line 2360): the ability-kind -> projectile mapping is code
  (`AbilityKind.FIREBALL` -> `'fireball'`, poison -> `'poison-ball'`, otherwise a grenade). It also hard-codes
  `_sprite: 'grenade'`, the icon a plain lob flies as, and the default debuffs (`burn` for a fireball, `poison` for a
  poison ball). Once abilities are YAML, give each throw ability a `projectileId` and an `onHit` / debuff field, and
  drop the branching.
- `src/entities/actors/EnemyAbilities.ts`: the ability shapes (`THROW_GRENADE`, `FIREBALL`, `POISON_BALL`) with their
  numbers (`damage`, `rangeTiles`, `throwSpeed`, `fuseTimer`, `blastRadius`, `cooldown`, `windup`, ...) and
  `POISON_BALL_SOUNDS` (`/audio/sfx/enemies/poison-ball-throw.ogg`, `-impact.ogg`). The numbers stay on the ability
  (like an item keeps its numbers); the sounds are a choice: ability `sound` / `impactSound`, or move the impact sound
  onto the `poison-ball` projectile's `explosionSound`.
- `src/entities/actors/EnemyTypes.ts`: the per-mob ability lists, e.g. the bloater's `THROW_GRENADE` (~line 1057), the
  Sand Golem's `FIREBALL` with sound `/audio/sfx/explosives/fireball.ogg` (~line 1365), the poison thrower's
  `POISON_BALL` (~line 1446). Planned boss throws are only comments today (Junkyard Titan's junk, Mt. Rocky's rocks);
  each will want its own projectile entry (sprite + trail + blast) in `content/data/projectiles/hostile.yaml`.
- Enemy `_debuff`s on projectiles / hostile-mobs (see `content/data/status-effects/TODO.txt`).

When migrating:

- Validation: `src/__tests__/projectiles.test.ts` keeps `ABILITY_PROJECTILES = ['fireball', 'poison-ball']` as the
  list of projectiles named from code. Replace it with the ids the hostile-mob YAML names, so "every projectile is
  used" and "every named projectile exists" read from YAML.
- `projectileMetadata` adds `_throwType: grenade` to a hostile throw's metadata; `spawnGrenade` ignores it (hostile
  throws always fly as a grenade). Keep that, or route enemy throws through the projectile's own `throwType`.
- The projectiles spec still lists fields the engine doesn't read yet: `hitbox`, `pierce`, `lifetime`, `onHit`.
  `onHit` is the natural home for the enemy default debuffs above.
