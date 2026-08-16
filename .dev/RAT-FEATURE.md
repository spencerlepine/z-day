# Feature: Rat (harmless ambient mob)

## Design intent

A small sprite that runs around the map as ambient life. Purely decorative — it adds
movement and sound to an otherwise static room.

**Behavior:**
- Wanders the map: simple jitter walking plus path-finding around walls so it can navigate
  and not get stuck on geometry.
- Makes occasional "peep" sounds.
- **Harmless.** It deals no damage.
- **Nothing can interact with it.** The player cannot attack it, tame it, or be blocked by
  it; enemies and dogs ignore it entirely. It has no health and cannot be damaged or killed.
- Conceptually like the companion dog, but with *even simpler* logic: no combat, no target
  acquisition, no taming, no persistence.

**Explicit non-goals:** no loot, no aggro, no player interaction prompt, no save state.

---

## Implementation pointers

*High-level on purpose — exact call sites may shift if the codebase is refactored first.*

### Where it fits

The dog is the closest existing precedent and the right template to copy structurally, not
to subclass. The dog is already "an AI wanderer with no health"; the rat is that minus the
hunting state machine and minus taming.

Follow the same four-part split the dog uses:

1. **A tuning/type file** in `entities/` holding every number (speed, wander range, peep
   interval, jitter timings, per-map spawn count, hitbox). No tuning numbers anywhere else.
2. **A runtime entity class** in `entities/`, derived from the plain `Entity` base with the
   `AiActor` mixin applied — *not* `CombatEntity`. The dog's comment about deliberately
   having no health applies doubly here; write the same note so a future agent doesn't
   "helpfully" add a health bar.
3. **A system** in `systems/` owning spawn, the small state machine (idle → wander, maybe a
   scurry/flee-ish burst), and the peep sound scheduling.
4. **Wiring** in `index.ts`: construct it, call its per-chunk spawn on map load and on room
   transition, and tick it in the game loop.

### What you get for free

`systems/AiShared.ts` already exports essentially everything the rat needs — route
following, `moveWithCollision`, `pickWanderTarget`, `jitterHeading`, stall detection,
`getOpenTiles`, directional animation, walk-sound ticking, camera culling, and debug
overlays. **The rat should require no new movement code at all.** If you find yourself
writing pathing math, look in `AiShared` first.

Caveat from that file's contract: it's shared with both the enemy and dog systems, so if the
rat needs a variation, add a parameter rather than special-casing — and remember a change
there affects enemies too.

### Things that will bite

- **Spawn placement must be AABB-tested**, via `CollisionWorld.isBoxClear`, not by whole-tile
  solidity. Tile-level tests let a small body land a pixel inside a neighbour's sub-tile
  collider and wedge permanently. A rat-sized hitbox makes this *more* likely, not less.
- **Do not register the rat as a collider provider** on `CollisionWorld`. It should not block
  the player, and it must not appear in any dynamic collider list, or melee/projectiles may
  start catching on it.
- **Do not add it to any target-acquisition list.** Check whatever the enemy and dog systems
  scan when picking a target and confirm the rat is structurally absent from those
  collections rather than filtered out — absence is harder to accidentally undo.
- **Ephemeral only.** Re-roll rats per chunk like wild dogs; nothing goes in `gameStore`, and
  nothing needs resetting in `clearSave()`.
- **Camera culling matters more here** than for other mobs, since there may be several per
  map and none of them affect gameplay. Use the shared `isNearCamera` gate to skip work.

### Assets

New sprite folder under the entities sprite tree with the usual per-animation strips + JSON,
following the existing enemy/dog sheet layout (including the "no left row — mirror the right
row" convention). A peep sound goes under the sfx tree, referenced by a **root-relative**
`/sfx/...` path string.

### Extensibility question worth answering first

The rat, the dog, and the enemy will now be three systems that all do "spawn N wanderers per
chunk, tick a state machine, cull off-camera." If a fourth ambient mob is likely (bird,
insect swarm), consider whether the *spawn-per-chunk + tick + cull* skeleton wants to be
shared too, rather than copied a third time. If not, don't over-abstract for one case.
