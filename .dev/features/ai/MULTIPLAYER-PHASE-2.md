# Task: LAN Multiplayer — Phase 2 (the network layer)

## Goal

Make Z-Day playable by 2–4 people on a LAN, host-client, by adding a dumb relay server and a sync
layer — **without rewriting the game's systems**. When this is finished, the host opens a tab, loads
a save slot, starts hosting; others open the same page from another device, pick a `playerId`, join,
and play in the host's world: they see each other move, fight the same mobs, open the same chests,
pick up the same loot, and take turns on the same mounted guns.

Read the design first: **`.dev/features/MULTIPLAYER-DESIGN-DOC.md`**. It is the decision record — host-client
model, dumb relay, per-map interest management, per-map mob ownership, favor-the-shooter, owner rolls
randomness, seat locks, no offline world. **Do not re-litigate those decisions**; if you believe one
is wrong, say so at Checkpoint 0 and wait.

Phase 1 (splitting the save into `gameStore` + `globalStore`) is **already done**. Do not redo it.

## The containment rule (the point of this task)

Most of this feature *could* bleed into `src/`, and that is the main risk. So:

1. **All new network code lives in two places only:** `tools/multiplayer-backend/` (the relay,
   standalone Node.js) and **one new directory `src/net/`** (message schema, socket client, host
   authority, joiner mirror, remote player proxies, outbound batching, inbound queue).
2. **Edits to existing files must be narrow seams**, not new subsystems. Every seam is one of:
   a conditional at an existing choke point, a field added to an entity, a call into `src/net/`.
   Target **≤ 15 changed lines per existing file**, and keep the list of touched existing files
   as short as you can. Report any file where you exceed that and why.
3. **No `if (isMultiplayer)` scattered through systems.** Multiplayer behaviour is injected — an
   authority interface, a target field, a proxy registry — decided once at construction, the way
   `DogSystem` is injected via `setDogSystem(...)`. The two documented exceptions are the LAN gate on
   the title screen and the sleep disable.
4. **Single player must behave exactly as it does today**, byte-identical saves, with the network
   layer absent from the bundle's hot path. Verify by playing nothing — verify by tests passing and
   by reading the seams.

## Read first

- **`AGENTS.md`** (repo root) — build gates, the `systems/` dependency ladder, choke points, the
  sound rule, the UI theme rules, the frozen AI contract. Every rule there applies here.
- `src/state/globalStore.ts` — the shared-world schema you are putting on the wire. Its docblock
  states what is deliberately *not* persisted (in-flight projectiles, per-frame facing) and must
  therefore be streamed. Also `gameStore.ts`, `saveSlotStorage.ts`, `saveSlots.ts`.
- `src/index.ts` — the wiring and the game loop. `runTick()` (~line 1553) is the only place logic
  advances. Note the three chunk-load sites (boot, resume, door transition).
- `src/FixedStep.ts`, `src/constants.ts` (`SIM_DT`) — the fixed-step contract.
- `src/Rng.ts` — **seeded randomness already exists**: `simRandom()` for every gameplay roll,
  `cosmeticRandom()` for presentation, seeded from `globalStore.worldSeed`. Owner-rolled outcomes
  (mob decisions, loot, landings) are `simRandom()` rolls on the owner, then broadcast. Don't add a
  second RNG or re-derive outcomes on the receiver. `rng.test.ts` bans raw `Math.random` in `src/`.
- `src/entities/actors/Player.ts` — the `player` module singleton, a façade over the store,
  imported by 29 files (~270 `player.` refs). This is the hardest constraint in the task.
- `src/systems/actors/EnemySystem.ts` — `currentChunkRef`, `update()`'s `playerCX`/`playerCY`,
  `damageEnemy`, `damagePlayer`. Also `AiShared.ts`, `DeerSystem.ts`, `CrowSystem.ts`,
  `RodentSystem.ts`, `DogSystem.ts`, `PlayerCamouflage.ts`.
- `src/systems/world/RoomMobSnapshots.ts` + `ROOM_MOB_SNAPSHOT_TTL` — the existing snapshot/restore
  path you reuse for owner promotion.
- `src/systems/gameplay/` — `InteractableSystem.ts`, `ItemSystem.ts`, `PlacingSystem.ts`,
  `CombatSystem.ts`, `ThrowableSystem.ts`, `MountedWeaponSystem.ts` (mount/dismount, gunner seat,
  hatch state), `SleepSystem.ts`.
- `src/ui/ScreenManager.ts` — `ScreenId`, `SCREEN_AUDIO`, the hint strip, `register()`.
  `src/ui/screens/TitleScreenUI.ts`, `SaveDataScreenUI.ts`. UI chrome rules: `styles/BunkerStyles.ts`,
  `SharedStyles.ts`.
- `src/__tests__/timing.test.ts` — bans wall-clock/async calls outside an allowlist whose entry
  **counts must match exactly**, and has a "no stale entries" check. WebSocket callbacks fire
  off-tick, so this test governs your whole I/O design.
- `src/RunMode.ts` and `src/contract/` — record/AI-player modes and the frozen agent contract.
- `tools/ai-player/DESIGN-DOC.md` — skim only, to confirm LAN mode cannot disturb it.

## Design decisions to settle at Checkpoint 0

State your choice and reasoning for each. Where a recommendation is given, follow it unless you find
a concrete reason not to.

1. **Off-tick I/O.** Recommended: WebSocket handlers do nothing but push a decoded message onto a
   queue; the queue is drained at the top of `runTick()`, and all outbound messages are flushed at
   the bottom. That keeps every gameplay effect dt-driven and keeps `timing.test.ts` satisfied with
   one or two allowlist entries confined to `src/net/`. Name the entries you will add.
2. **Message schema shape and where it lives.** It must be importable by both the game and the
   relay's unit tests (the design calls for the relay's tests to import the real schema from `src/`).
   Decide: a leaf module under `src/net/` that imports nothing, versioned with an explicit
   `protocolVersion` checked at handshake. Say how the relay imports it without pulling Pixi in.
   **This is not `src/contract/`** — that is the frozen AI contract and must not be touched.
3. **Authority interface.** How a system asks "am I authority for this?" and sends an event instead
   of mutating. Recommended: one injected interface with a no-op single-player implementation, so
   today's call sites keep working unchanged.
4. **Remote players.** Proxy entities vs. real `Player` instances. Recommended: lightweight proxies
   that satisfy only what mobs and rendering need (`centerX`/`centerY`, hitbox, health, facing,
   mounted/sealed flag, camouflage/noise), registered in `CollisionWorld` per `ACTOR_BLOCKS`. Say
   how `PlayerSystem` (43 `player.` refs, written for one player) draws and animates them without
   being restructured.
5. **Enemy `target`.** Sticky first-trigger per the design. State the fallback order when a target
   leaves, dies or disconnects, and confirm `AiShared`/pathfinding stays untouched.
6. **LAN screen naming.** The design says `LANMenuUIPage`, which **violates the `AGENTS.md` UI
   convention** (`<Name>ScreenUI` for a registered base screen reached via `switchTo`). Use
   `LanScreenUI` (or justify an overlay instead) and add the `ScreenId` + `SCREEN_AUDIO` + hint-strip
   + `register()` entries.
7. **Relay transport details.** Room/session identification, how a joiner addresses the host, how
   the host is distinguished from joiners on connect, what happens on host disconnect (session ends
   — make sure joiners are told, not left hanging).
8. **Joiner save partition.** Per the design's *Joiner save partition* section: the joiner's
   `gameStore` lives under `<hostSlotId>:<playerId>`, and its `globalStore` is memory-only. Say how a
   joiner switches only `gameStore` (today `switchSaveSlot` rehydrates every store in `SLOT_STORES`)
   and how `globalStore` is kept off IndexedDB on a joiner, without changing single-player saves.
9. **What is explicitly out of scope** for this task, and why.

## Phases

Stop at every **CHECKPOINT** and wait for the human. Do not continue past one without approval.
Each phase after 1 must end with `npm run build` green and the game still playable in single player.

### Phase 0 — Plan
Read everything above. Write a short plan: the nine decisions with your choices, the full message
list (name, direction, payload, trigger), the file list split into **new files** vs. **existing files
touched with a line estimate each**, and your phase-by-phase stopping points.
**CHECKPOINT 0.**

### Phase 1 — Relay server, standalone
`tools/multiplayer-backend/` (currently empty): a Node.js WebSocket relay on `:6060`. Sessions,
host/joiner roles, per-map subscription so a client only receives its own map's traffic, fan-out,
disconnect handling, protocol-version handshake. **No game logic, no state, no persistence.** Its own
`package.json` and unit tests, including tests that import the real message schema from `src/`.
Document how to start it in a `README.md`. Nothing in `src/` changes in this phase.
**CHECKPOINT 1.**

### Phase 2 — Connect and see each other
`src/net/` client, the LAN gate and `LanScreenUI` (HOST → pick slot → load → broadcast; JOIN →
`playerId` + host address → connect), handshake, presence, per-map subscription, remote player
proxies, movement/facing sync, human map markers for `Player` actors. The handshake carries the
host's `saveSlotId`; the joiner switches its `gameStore` to `<hostSlotId>:<playerId>` before the map
loads and back to `DEFAULT_SAVE_SLOT_ID` on leave/disconnect. Unit-test it: rejoining the same
world restores the inventory, a different `hostSlotId` starts fresh, and a joiner partition never
writes the host's `rpg-game-state:<hostSlotId>` key. Mobs are untouched and still local-only in
this phase; say so in the report.
**End state: two tabs on different devices walk around the host's world and see each other.**
**CHECKPOINT 2.**

### Phase 3 — Shared world through the host
Interactables (opened/closed/broken), chest contents, ground loot drop and pickup, placed objects and
object damage, world clock and time of day. All through the host as authority, at the existing choke
points. Sleep disabled in LAN mode.
**End state: both players see the same doors, chests, loot and clock.**
**CHECKPOINT 3.**

### Phase 4 — Mobs
Per-map ownership and owner election by the host, owner broadcasts mob state, ~1 Hz `MobSave[]`
snapshot upload reusing `recordRoomMobs`/`getRoomMobs`, owner promotion on leave, TTL on empty map.
Sticky first-trigger `target` on enemies, `EnemySystem.update()` off the player singleton, remote
`damagePlayer()` as an event, flee-only mobs targeting the nearest player, camouflage/noise carried on
proxies. Resolve the `MobSave` fidelity open question — extend it if a mid-fight restore would show a
seam. If owner election proves unstable, fall back to party lock and say so.
**End state: both players fight the same mobs in the same room.**
**CHECKPOINT 4.**

### Phase 5 — Combat, mounts, death
Favor-the-shooter damage events for player-vs-player and player-vs-mob; projectiles and throwables
sharing landing coordinates; mounted weapon seat locks with host arbitration, broadcast turret angle,
muzzle flash and hatch state, and the sealed-tank-gunner proxy flag; death, respawn at the initial
spawn point, rejoin at the stored position, death loot through the host.
**CHECKPOINT 5.**

## Constraints

- **Do not touch `src/contract/` or `src/__tests__/contract/`.** The AI contract is frozen and
  append-only; an edit there is a `schema_version` bump. If a contract test fails, your change is
  wrong. LAN mode must not alter record or AI-player behaviour.
- **Never hand-edit `src/assets/maps/*.json`.** The map is not networked and needs no changes.
- **Respect the choke points** (`AGENTS.md`): enemy damage only via `EnemySystem.damageEnemy`, player
  via `damagePlayer`, deer via `DeerSystem.damageDeer`, consumption via `consumeInventoryItem`,
  solidity via `CollisionWorld`/`ACTOR_BLOCKS`. Add a branch inside one; never a second path around it.
- **Respect the `systems/` dependency ladder and the `ui/` import rules.** State where `src/net/` sits
  in the ladder and verify with the grep commands in `AGENTS.md`.
- **Randomness goes through `src/Rng.ts`.** A joiner's mirrored `globalStore` carries the host's
  `worldSeed` like any other world field; it gives the joiner reproducible local rolls, not rolls
  that match the host's — those still come over the wire.
- **Gameplay stays `dt`-driven from `runTick`.** No `Date.now`, `setTimeout` or rAF in gameplay
  paths; network timing lives in `src/net/` with an allowlist entry and a real reason.
- **Store writes stay coarse** — IndexedDB on structural change, never per frame. Network sync is not
  an excuse to write the store per tick.
- **Sounds:** per `AGENTS.md`, every feature ships with its sounds. Launch the Sound Design Agent
  (`.dev/agents/SOUND-DESIGN-AGENT.md`) as background sub-agents for the LAN menu actions and the
  player join/leave/disconnect cues. Don't leave them for later.
- **UI:** Bunker theme only — `menuEntryHtml()`, `windowHtml()`, `var(--ui-*)`, `uiPx`/`artPx`,
  stepped corners, no raw hex, no media queries. Must fit 844×390 at scale 0.75 up to 4K.
- `npm run build` (tsc + vitest + vite) must pass at every checkpoint.
- **Do not launch a browser or play-test** — the human does all play-testing. Do not deploy; do not
  touch `packaging/web/` or the CloudFront path.
- Keep the diff scoped. No opportunistic refactors of systems you are only adding a seam to.

## Deliverable / report

At each checkpoint, report:

- **New files** (`tools/multiplayer-backend/`, `src/net/`), one line each on what it owns.
- **Existing files touched**, with the changed-line count for each and a one-line justification —
  call out explicitly any that exceeded the 15-line target.
- **The message list**: name, direction (host→joiner, joiner→host, either), payload, send trigger,
  and send rate.
- **How single player is unaffected**, concretely — which branch keeps it on today's path.
- `timing.test.ts` allowlist entries added, with their reasons.
- **Build result** (`npm run build`) and test counts; Sound Design Agent results and "listen to" notes.
- **Two-tab test recipe** for the human: exact commands to start the relay and the client, the URL a
  second device uses, and what to click in what order.
- **What to watch for in play-testing**: joiner inventory surviving leave/rejoin and staying separate
  per host world, remote player lag and interpolation, mob target handoff on
  owner change, mounted seat contention, items dropped at the same instant, host quitting mid-session.
- **Open questions you hit** and which design decisions, if any, you think should change.
