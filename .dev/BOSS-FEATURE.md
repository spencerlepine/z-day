# Feature: Boss fights

## Design intent

### Placement

- A map (`room_*` or `overworld_*`) can have **at most ONE boss**.
- The boss spawns at a **specific X/Y in that map, hard-coded by the game developer** — not
  randomly placed, not part of the normal spawn roll.
- It spawns when the player enters the map.

### The boss itself

- **Derived from the existing enemy class.** A boss is a more powerful enemy, not a parallel
  entity type.
- Much higher health; fights are meant to take time.
- **Multiple attacks** (e.g. ground smash, fireball projectile) and **unique AI** shaped by
  which attacks it has.
- A **whole new set of sprite sheets and animations**, including a distinct animation per
  attack.
- Builds on the existing combat and throwable systems — projectile attacks should reuse the
  throwable machinery rather than introduce a new one.
- **Loot tables that are reusable** — bosses drop loot through the same loot-table mechanism
  as regular enemies.

### Persistence (the main new functionality)

1. **Defeated-forever flag.** When a boss is defeated, store a value in the game store keyed
   to that boss. On entering a map: if the boss is recorded as defeated, do not spawn it. If
   there is no record, spawn it.
2. **Persisted boss health.** Because the fight is long, the boss's current health lives in
   the game store. If the player leaves the room and comes back, the boss is at the same
   health as when they left — **the player cannot reset the health bar by walking out**.
3. **Slow auto-heal.** While the player is on the boss's map and the boss entity is spawned,
   the boss slowly regenerates health. When the player leaves the map, health **pauses at its
   last value** and regeneration stops.

### Presentation

- **Boss battle music.** When the player enters the boss's alert radius, the boss battle track
  starts. This is deliberate player feedback that a hard fight is beginning.

### Activation gating

- The boss **spawns in** on map entry, but **cannot start walking** until it is within the
  existing tile-culling distance.
- The boss may only walk / wander / chase / move **once the walls around it are rendered in**.
  No movement against unrendered geometry.

---

## Implementation pointers

*High-level on purpose — exact call sites may shift if the codebase is refactored first.*

### 1. The boss is a data problem more than a code problem

The enemy ability system is already the right shape: abilities are a data list on the enemy
type, each with its own range, cooldown, windup, animation, and priority, with runtime
cooldowns keyed by ability id. **A boss with four attacks needs no more entity state than a
shambler with one.** Ability selection already picks the highest-priority usable ability in
range, which is precisely "signature attack when ready, filler melee otherwise" — the boss's
"unique AI" is largely expressible as ability data plus priorities.

So most of a boss is: a new enemy type entry, an `abilities` list, and sprite sheets. The
documented extension point for a genuinely new attack kind is the ability-kind enum + its
options interface + a `case` in the enemy system's ability executor. Add the fireball there;
do not add a boss-specific branch anywhere else.

**Reuse the throwable system for the fireball.** It already handles flight over liquid, blocked
throws, and landing. The existing grenade-throwing ability also already provides the generic
options a boss wants: cooldown jitter, finite charges, hold-at-range, and post-attack
reposition. Check those before inventing new ones.

### 2. What "derived from the enemy class" should mean

Prefer **data + a small amount of shared behavior** over a deep `Boss extends Enemy` subclass.
The enemy hierarchy is already `Entity → CombatEntity → Enemy` with an `AiActor` mixin; adding
a fourth level risks the "subclass overrides nearly everything" problem.

What genuinely differs and may justify a subclass or a flag on the type definition:
- persisted health instead of transient health
- an id used as the persistence key
- an auto-heal rate
- a music track
- a movement-activation gate

Every one of those is a *field*, and the behavior differences are all conditionals in existing
update paths. Consider a `boss?: BossDef` block on the enemy type definition (or a small
`BossSystem` that owns only the persistence/music/gating concerns and delegates the fight to
the existing enemy system) before reaching for inheritance.

### 3. Spawning at a fixed location

Map JSON already has a place for authored per-map content: the `interactables` array, and the
chunk interface in `systems/MapSystem.ts` already carries optional per-map fields
(`difficulty`, `indoor`, `ambientMusic`, `ambientSounds`). Adding an optional `boss` field —
type, tile x/y, and the boss's unique id — follows that precedent exactly and needs no runtime
plumbing beyond reading it.

**Important:** the overworld chunks and room interiors are **generated, not hand-authored** —
the generator deletes and rewrites them. A hard-coded boss placement must therefore be
expressed in the map generator, not typed into a JSON file, or it is lost on the next
regeneration. This is the single most likely way to lose this work.

Spawn goes through whatever the single per-chunk population choke point is (the enemy system's
per-chunk spawn entry, alongside the random spawn batch). Keeping it there means room
transitions get boss spawning for free, the same way the dog's single spawn choke point works.

Placement is authored, but still **AABB-test it** with `CollisionWorld.isBoxClear` at build or
spawn time — a boss hitbox is large, and landing a pixel inside a sub-tile collider wedges it
permanently. A verification pass in the map-generation tooling (which already asserts door
invariants) is the right place to catch a bad authored position.

### 4. Persistence shape

Follow the existing sparse-per-map convention used for world object state: store only what
differs from the default, keyed by a map-unique id.

Suggested store additions (both self-defaulting, no migration needed):
- a record of defeated boss ids → `true` (absence means "not defeated")
- a record of boss id → current health (absence means "full health, never engaged")

Rules the store contract already imposes, all of which apply:
- **Mutate only through actions on the store**, never by setting from outside.
- **Add a default in the default-state block**; there is deliberately no migrate function.
- **Reset both new fields in `clearSave()`**, or a defeated boss stays dead in a new game.
- Don't write default values into the save — absence is the default.

Write health back on a cadence, not every frame — persisted storage is IndexedDB. Writing on
damage events, on auto-heal ticks at a coarse interval, and on map exit is enough.

**Read the health on spawn, and treat the store as the source of truth**, matching the existing
convention that systems read the store each frame rather than caching. The enemy's health field
is where the fight math happens, so decide explicitly which direction is authoritative and
comment it — this is exactly the kind of load-bearing decision that needs a note in the code.

### 5. Death must route through the existing damage choke point

All damage to an enemy already goes through the enemy system's single `damageEnemy` entry,
which owns hit flash, health bar, damage numbers, hurt vocalization, blood, aggro wake-up, and
— on kill — despawn plus loot drop. Kill is private specifically so this can't be bypassed.

**Recording the boss as defeated belongs inside that kill path**, not at a new call site. If it
goes anywhere else, some future attack that kills the boss won't record it. Loot then works
with no new code: give the boss type a loot table like any other enemy.

### 6. Boss music

The music system already has exactly this feature: a priority-layered override that takes over
the music channel and hands back to the map's ambient track (`playOverride` /
the priority enum, whose comments already name "boss" as an intended case).

So this is: on the boss becoming aware of the player (the existing awareness-radius check is
where alert already happens), call the override with boss priority; on boss death or on leaving
the map, end the override so the ambient track resumes. Guard against re-triggering every frame
while in range.

Note the system already tracks an in-combat predicate used elsewhere; check whether generic
combat music should defer to boss priority, so the two don't fight over the channel.

### 7. Movement activation gate

The tile-culling system already computes a culled rectangle around the camera with a margin,
and `AiShared` already exports a near-camera check used to skip off-screen AI work. The boss
gate should reuse one of those rather than introduce a third notion of "nearby."

Structurally, the cleanest form is a **new enemy state** (an inactive/dormant state before
idle) rather than an `if` scattered through the movement paths — the enemy state machine
already has a spawning state that holds an enemy still until its spawn animation finishes,
which is the same idea. Auto-heal should probably continue in that dormant state; decide and
comment it.

### 8. Health bar / UI

There is a stat HUD and a shared bar renderer already. A boss health bar is a presentation
choice — if the boss needs a larger, screen-anchored bar rather than the standard floating one,
build it in `ui/` from the shared tokens and components, and have it read the boss's health
rather than hold a copy.

---

## Preparatory work worth doing first

1. **Per-door arrival points.** A known limitation: a map has one spawn point, so every door
   into it lands the player at the same tile. For a boss room this is more painful than usual —
   re-entering mid-fight should not drop the player somewhere arbitrary.
2. **Confirm the map generator can emit authored per-map content** that survives regeneration
   (see §3). If it can't yet, that is the first thing to build.
3. **Decide the store-vs-entity health authority** before writing either side.
