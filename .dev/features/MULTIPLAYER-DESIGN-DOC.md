# LAN Multiplayer — Design

Reference design for LAN co-op. This file is the *what and why*; it holds no task instructions.
The executable task lives in `MULTIPLAYER-PHASE-2.md`, which links back here.

`src/state/globalStore.ts` cites this document as the schema contract for the shared world — keep
the two in agreement.

## Status

- **Phase 1 — store split: DONE.** `src/state/globalStore.ts` is the shared half of the save
  (world clock, ground items, chest contents, map object states/durabilities, placed objects, room
  mob snapshots, defeated bosses, player presence). `gameStore.ts` keeps everything player-private
  (inventory, equipment, progression, settings). Both persist per save slot in IndexedDB. Single
  player uses its own copy of the global store, cleared with the slot in the Save Data menu.
- **Phase 2 — the network layer: NOT STARTED.** `tools/multiplayer-backend/` is an empty directory.
  Phase 2 extends the layer that owns the global store so reads and writes cross the wire, and
  streams the transient state the global store deliberately does not persist (in-flight
  projectiles, per-frame facing and attack animation).
- **Seeded randomness: DONE.** `src/Rng.ts` splits every roll into `simRandom()` (seeded; anything
  gameplay reads back or the save stores) and `cosmeticRandom()` (particles, blood, shake, audio,
  weather). The seed is `globalStore.worldSeed`, minted per new world; every load reseeds from it
  mixed with the saved `worldClock`. `rng.test.ts` fails the build on any raw `Math.random` outside
  `Rng.ts`. A world is reproducible from its save plus its `ControllerFrame`s; new games still differ.

## Shape of the thing

```
Static client            http://localhost:5173   (vite dev server; today's build, unchanged)
Relay server             ws://<host-lan-ip>:6060 (new, tools/multiplayer-backend)
```

The client stays a standalone static app, so the CloudFront deployment keeps working untouched —
multiplayer is a LAN-only mode behind a dev/private-IP gate.

**Host-client model.** One client (the host) runs the existing game sim and owns the shared world.
Joiners simulate their own player, render host state, and send their inputs and actions. There is
no authoritative server.

**The relay is dumb.** A WebSocket fan-out between host and joiners: no sim, no game state, no
persistence. It exists only because a browser tab cannot accept inbound connections, so the host
tab cannot be the server itself.

**The map is not networked.** `src/assets/maps/*.json` is generated at build time and never
changes at runtime. Every client — host and joiners — loads the identical files from static
assets. That is the single source of truth for tiles, interactable placement and spawn points, and
it removes a whole class of sync work.

## Decisions

- **No offline world.** The world exists only while the host is playing. Host quits = session ends
  for everyone. The time/day clock is the host's clock.
- **The world is the host's normal save slot**, so it persists like any single-player save.
  Resetting it = the host clears the slot in the Save Data menu. No extra reset tooling.
- **No logins.** A player picks a `playerId` string. That is the whole identity model.
- **2–4 players.** No scaling work, no bandwidth optimisation beyond "send on change".
- **No pure-sim extraction, no large refactors.** Systems stay coupled to Pixi. Multiplayer is
  layered on via the store split plus a sync layer, not by rewriting systems.
- **Per-map interest management (required).** The world is the overworld plus ~80 room maps and
  players will be in different maps at once. A client only receives state for the map it is in.
- **The owner rolls randomness.** The sim stream is seeded (`src/Rng.ts`, see Status), but a seed
  only reproduces a stream against identical sim state, and clients never share it: each simulates
  its own player and only the maps it owns, so their streams diverge after the first roll. Whoever
  owns a thing rolls it with `simRandom()` and broadcasts the result: the map owner rolls mob
  decisions and loot drops; the shooter rolls its projectile landings. A client must never re-roll
  an outcome it received.
- **Favor the shooter.** A joiner computes its own hits and sends a damage event
  (`shooterId, targetId, damage, weapon`). The host applies it and broadcasts health.
- **Host is authority for shared items.** Chest takes and ground-loot pickups go through the host,
  so two players cannot grab the same item. A joiner crash mid-transfer may lose or dupe an item —
  accepted, this is LAN.
- **Joiner inventory is local** (the joiner's own IndexedDB, partitioned per host world — see
  [Joiner save partition](#joiner-save-partition)). Players share items by dropping them on the
  ground or putting them in a chest. Mob loot drops are rolled by the map owner, then registered
  with the host.
- **Authoritative local movement.** A player always moves their own character immediately; the move
  propagates through the relay and other clients see it with slight delay.
- **Send on change, not per frame.** Walk destinations rather than every footstep (the walk
  animation takes care of itself); a mob's current position plus destination rather than full
  per-frame coordinates; attacks as discrete events. Projectiles need only matching landing
  coordinates, not matching trajectories.
- **Sleep disabled in LAN mode.** Beds and sleeping bags do not skip the day. One conditional in
  `SleepSystem`, ahead of the sleep transition; possibly re-enabled later.

### Per-map owner simulates mobs; host stores snapshots for every active map

- **Why not host-simulates-all:** the host cannot simulate a map it is not in. `EnemySystem` runs
  one map at a time (`currentChunkRef`), and Enemy/Deer/Rodent/Throwable/Combat/Player share one
  `collisionWorld` for that map. Running a second map headless means pure-sim extraction, which is
  ruled out.
- **Owner calculates:** whoever is in a map runs its mobs with the existing sim — the host if
  present, otherwise the first guest there. The owner broadcasts mob state to the other players in
  that map.
- **Host stores:** the owner uploads a `MobSave[]` snapshot to the host at ~1 Hz. The host keeps one
  snapshot per active map in the global store (`recordRoomMobs` / `getRoomMobs`, `globalStore.ts`).
- **Presence:** each client tells the host which map it is in, on enter and on leave. The host
  tracks occupants per map and picks the owner.
- **Owner leaves, others remain** (host leaves room A, three guests stay): the host promotes the
  next occupant, and that client loads mobs from the host's latest snapshot through the existing
  `getRoomMobs` restore path. Mobs are at most ~1 s stale; no reset.
- **Map empties:** the host starts the existing `ROOM_MOB_SNAPSHOT_TTL` (30 s). Re-entry inside 30 s
  restores from the snapshot; after that it is cleared. The snapshot never expires while anyone is
  still in the map.
- **Host returning to a map** is just a normal occupant restoring from its own stored snapshot.
- **Fallback if this gets messy:** party lock — everyone stays in the host's map.

### Mob targeting: sticky first-trigger, no AI refactor

Today every mob system reads the global `player` singleton (`entities/actors/Player.ts`), imported
by 29 files with ~270 `player.` references.

- Remote players become lightweight proxy entities (`centerX`/`centerY`, hitbox) updated from the
  network.
- Each enemy gets a `target`: the first player that triggers it, locked until that player leaves the
  map, dies or disconnects, then falling back to the nearest player.
- `EnemySystem.update()` uses `enemy.target` instead of the per-frame `playerCX`/`playerCY`
  (~12 `player.` refs).
- `damagePlayer()`: if the target is remote, send a damage event to that player's client instead of
  applying it locally.
- Deer, crows and rodents only flee, so they swap `player` for the nearest player (3–7 refs each).
  The dog follows its owner and stays local.
- `AiShared.ts` already takes target positions as parameters; pathfinding is untouched.
  Estimated ~100–200 lines.
- Proxies must carry stealth and noise (`PlayerCamouflage`) or mobs will see camouflaged joiners.

### Mounted weapons and the tank are coordinated

Every mounted gun, tank included, is a stationary turret with one gunner seat
(`MountedWeaponSystem`; the tank hull never drives). Anyone can mount.

- **Seat lock:** mounting is a request to the host. The host grants it if the seat is empty and
  denies it otherwise, then broadcasts `{ weaponId, gunnerId | null }`. Dismount, death or
  disconnect frees the seat. Two players racing: the host's first-received request wins and the
  loser's client simply stays dismounted.
- The gunner's client owns aim and fire for that gun and broadcasts turret angle and shots, like its
  own player movement (favor the shooter for hits).
- Others render the turret angle, muzzle flash and hatch state — shut while manned, open while
  empty.
- A tank gunner is shut inside and unreachable, so the remote proxy must flag "mounted/sealed" so
  mobs neither target nor hit them.

## Shared vs. local state

Shared through the host:

- ground loot items, chest inventories
- placeable world objects and object damage values
- interactable state (opened/closed/broken)
- world clock and time of day
- mob state (position, direction, health, attacking) for the map you are in
- throwables and projectiles — matching landing coordinates
- other players' state (position, direction, health, attacking, dashing/rolling)
- player-vs-player and player-vs-mob damage events
- mounted weapon seat ownership and turret angle

Local to each client:

- that player's inventory, equipment, progression and settings (`gameStore`, own IndexedDB,
  partitioned per host world)
- that player's own movement, applied immediately
- hitbox maths for the shots it fires
- the dog, which follows its owner

### Joiner save partition

A joiner's `gameStore` is stored under the host's world, not under the joiner's own save slots.
Rejoining the same world reopens the same inventory; joining a different host's world (or a host's
other slot) starts a fresh one.

- **Partition key:** `<hostSlotId>:<playerId>`, used as the joiner's active slot id, so its key is
  `rpg-game-state:<hostSlotId>:<playerId>`. `hostSlotId` is the host's save slot UUID, sent in the
  handshake. `playerId` is part of the key because host and joiner tabs on one machine share one
  IndexedDB: keyed by `hostSlotId` alone, both would write `rpg-game-state:<hostSlotId>` and the
  joiner would overwrite the host's inventory. It also matches the host's `PlayerPresence`, which
  is per `playerId` — a new `playerId` in the same world is a new character.
- **Only `gameStore` switches.** On a joiner, `globalStore` must not persist or rehydrate from local
  storage — it is an in-memory mirror fed by the host. Rehydrating it would show a stale local copy
  of the world before the host's state arrives.
- **Switch timing:** the joiner switches partition after the handshake and before the map loads,
  never mid-gameplay (`saveSlots.ts` — a write during the async rehydrate lands in the new slot). On
  leave or disconnect it switches back to `DEFAULT_SAVE_SLOT_ID`, so later single-player play
  cannot write into the joined world.
- **Host side is unchanged:** the host's own inventory is its normal slot's `gameStore`.
- **Not in the slot registry.** Joined partitions are not menu positions, so the Save Data screen
  does not list or delete them. When a host deletes a slot, a new slot gets a new UUID, so joiners
  correctly start fresh, and their old partitions are left orphaned. Accepted for now; a "joined
  worlds" list in Save Data is the cleanup path if it matters.

## Spawning and death

- First join: the existing default spawn point.
- Rejoin: the player's previous position, from the host's `PlayerPresence` record for that
  `playerId`.
- Death: respawn at the world's initial spawn point. Joiner death loot goes through the host like
  any other ground loot.
- Enemy combat needs no hit attribution: health is simply decremented and the enemy dies at zero.
  Kills are not counted today, so nothing is lost.
- Human map markers must be rendered for `Player`-type actors, as the dog already does.

## UX flow

1. Launch title screen.
2. Title buttons: Play, **LAN** *(gated, see below)*, Save Data, …
3. Click LAN → opens `LANMenuUIPage`.
4. `LANMenuUIPage` buttons:
   - **HOST** — pick a save slot, load it normally, start broadcasting to the relay. The host's
     save slot *is* the shared world.
   - **JOIN** — enter a `playerId` and the host address, connect to the relay, receive the world.
5. Two runtime modes:
   - **Hosting (broadcasting):** runs the full sim as today, publishes world/mob/projectile state
     per map, consumes joiner inputs and damage events.
   - **Joining (receiving):** does not own shared world state (loot, chests, interactables) and
     renders what the host sends. Simulates its own player, plus a map's mobs only while it is that
     map's owner.

**LAN button gating.** A `localhost` origin check only works on the host's own machine — a joiner on
another device loads `http://192.168.x.x:5173`. Gate on a build/dev flag (`import.meta.env.DEV`) or
a private-IP check (`localhost`, `127.0.0.1`, `192.168.*`, `10.*`) instead.

## Open questions

- **Snapshot fidelity:** confirm `MobSave` carries enough (state, target, health, buffs/debuffs,
  boss health) for a mid-fight restore to look seamless, or extend it.
- **Owner promotion order:** first-entered vs. host-picked; and what the new owner does with mobs
  that were targeting the player who just left (retarget to nearest).
- **Transport within the relay:** WebSocket frames are assumed. Message batching and client-side
  buffering/interpolation depth are open.
- **AI-player and record modes** share the fixed-step contract; LAN mode must not affect them.
  They rely on every fresh game differing, which the per-world minted `worldSeed` preserves.
