## UX

1. Launch title screen
2. Buttons now:
  Play
  LAN [render if origin is localhost]
  Save Data
  ...
3. Click LAN -> Opens LANMenuUIPage
4. See buttons:
  HOST
  JOIN
5. Host-client model, one master host rules the world, exposes their local save slot!

## Background

 I built this 2d rpg game with JavaScript and HTML. It's working great and I can play a single player on my device anywhere. I use vite to bundle it. This generates a single HTML page and all of the static assets needed to run the game. Everything runs client side and everything is just hosted in an S3 bucket behind cloud front.

  I'm trying to brainstorm and see if I can implement multiplayer in my game feasibly. I know that I'll need to re-architect this slightly and host it in a different way, so I'm trying to understand the simplest solution.

A shared central server might be needed to store the global game state (enemy mobs, loot items, interactables state, some player data), but the rest of the data can be stored client side still. I think that I will store things like the player inventory on the client side index DB. Then the server can have its own schema and saving things. The clients will need to sync and share the global state, and send actions whenever things happen.
Now that game stay in the interactions is pretty complex and we'll get that sorted.

But the good thing here is that I also can handle the base map on the client for the most part. We have a set of .json files that are used to render the map: /home/spenlep/workplace/z-day/src/assets/maps - this map gets generated at build time and it doesn't change. We can still serve this to the client publicly and they have their own full copy of the map. Every client (host and joiners) uses those exact same files. That way there's only one source of truth and they're all synchronized. So basically there is already a contract defined of where items can be placed, and what tiles are built in the world. That saves us some complexity.


I'm not gonna be deploying this whole stack yet. My idea so far is to host the front end on the  existing local host URL: "http://localhost:5173/" - which will continue serving static assets, and this will be the per player client that manages its own inventory and game store.

 Then I can host a second server endpoint: http://localhost:6060/, which is a dumb relay server that we connect to when we're playing multiplayer mode (browsers can't accept inbound connections, so the host tab can't be the server itself). Now whether we're playing single player on multiplayer, the map is the same, which is the clever part here. The only thing that changes is the global game state like the interactables (chest that are open, doors that are open, objects that are placed). The host client owns and stores the state of this shared world (in its save slot), but all clients continue loading the world map .json from the existing static assets.

  the idea with this is that I can keep my project modular enough where I don't have to build the service aside functionality into my game source code currently. It's going to have a lightweight contract of the games state game store, but that schema is easy enough to enforce with unit tests - unacceptable complexity.

  Ideally, I could build a simple relay server in this stand-alone folder: /home/spenlep/workplace/z-day/tools/multiplayer-backend (Node.js), and the unit tests in there could try importing the real message schema from the games source code: /home/spenlep/workplace/z-day/src. The relay does NOT simulate anything; it forwards messages between host and joiners.
  this is basically a light wrapper on top of my game, and I can continue building out my game without needing to rewrite the code base or have the multiplayer stuff tangled inside of it.

  Since I can keep deploying the client as a standalone static app, that'll make it really easy to keep deploying this on cloud front. Then if I wanna do the local LAN party, I can turn on both of the servers and enable multiplayer mode. It'll be able to work locally and communicate, and I don't have to worry about breaking the cloud front deployment because it's only in the local use case

  Frontend: http://localhost:5173

  Backend: http://localhost:6060 (new)

  With this set up, I need to add one more button to my title menu UI: "LAN". This means that we'll have to touch some of my game source code, but it's pretty small. See "UX Flow" below for the gating rule and menu layout.

  now, here's a critical part where I actually have to update my game source code state management. This is a critical part. When the game is syncing the game store, it's going to be using the clients player indexDB, AND the servers global game store too. We're basically using the exact same game state that we already implemented in the game, but half of the traffic goes to the local in DB, and then half of the traffic now goes to the server. We're gonna be reading and writing to the global game today obviously. 

  To achieve this solution, I think we could break it up into two phases. First, I could re-factor my game code in place without doing anything new, and I could split up the existing game store. I could categorize things into players specific and global things. That would give us a schema for the player specific and global stores. If we're in single player mode, it's always gonna use its own copy of the global store, just sitting alongside the player store in the same index DB. Single-player global store is per-save, can be wiped when they clear slot in saveData menu..
  Then phase 2, I can extend the class that manages global state category,  and integrate the server "http://localhost:6060". It needs to be publishing and receiving event events. Whether we're streaming, polling, request/response, websocket, RPC - that will be the complex thing where we sync the game for each client. There might be some complexity here with buffering and syncing on the client side. The good thing is this class will be conditionally applied, and all the code can be modular. We can just extend the class and conditionally apply it when we are in multiplayer mode. With the front and source code, we're trying to fit within the current constraints of the code base and we're trying to make it long-term maintainable thing where we don't have to update it much and it'll just work with the contract. The relay server stays dumb; all game logic stays in the existing client code (host runs it, joiners mirror it).

## Feature Idea

LAN Multi-player support

No logins or production-level enforcemenet, just a unique playerId string to map to players.

Default local gameplay -> indexDb store, local save file

Multiplayer gameplay -> game store local or centralized?? 

 poor prototype. The world is the host's save slot. Joiners hop into it while the host is online. whether they die or join and leave, they always come back to this world (as long as the host loads the same slot). That means there has to be an initial spawn point, and we could reuse the existing default spawn point. If the player disconnect and leaves the game but comes back, they should spawn in their previous position (host stores last position per playerId). If they die, they will respawn at the initial spawn point.


Local host
  - 2 browser tabs (or even different devices), each with unique playerId
  - PlayerId string (no login), they just pick an Id
  -> Shared state:
    -> Loot items on ground
    -> Chest inventories (once opened)
    -> Placeable world objects / object damage values
    -> Interactable state (opened/closed)
    -> Enemy state (X/Y, direction, health, is it attacking?)
    -> Throwables/Projectiles, all need same landing coords
    -> Player characters state (X/Y, direction, health, is it attacking?, are they dashing/rolling)
    -> Player-to-Player combat, favor the shooter
      -> Shooting players
    -> Enemy combat
      -> Shooting enemies. I don't need to do anything complex for the enemy combat - because I can just calculate the enemy health. I don't need any fancy hit box or markers of who killed it. It'll just calculate when the health dies. It'll kill the enemy. Currently I don't count enemy kills anyway so it's fine. The clients themselves can calculate those hitboxes.

## Important

-> I just need to add one override to the game source code for beds and sleeping bag. For the logic that resets the day timer, we need to disable that feature. Later down the road I might reenable it, but we just need to add a conditional. Check to see if we're in multiplayer mode, before triggering the sleep transition.

## Notes

 the multiplayer world is the host's normal save slot, so it persists like any single-player save. Resetting it = host clears the slot in the Save Data menu. No extra reset tooling needed.

Need to render human map markers now (like dog), for "Player" type actors

Use "favor the shooter" method

Game state - label/compartmentalize things that are player-specific, and then second category for things that are global/shared

RPC?? -> only send something when something has changed
  -> Player moves/acts
  -> Mob moves/act

how should a project work? Do they always have the same trajectory on both clients? They just need the same landing coordinates..

Dont render every single footstep, render them walking to/from destination! walking animation takes care of itself, and we only send periodic updates of the location and direction/walk/sprint..

Don't need to send the entire X/Y coords of ALL enemies, just need to send current coords + desitation, and client renders it moving to their. And sending when they attack..


Buffer??

Player always authoratively moves their own player and move right away, but its get propogated on backend and fanned out to client, and other clients get up to sync and slight delay.

## Decisions

- **Host-client model.** One client (the host) runs the existing game sim and owns the shared world. Joiners render host state and send their own inputs/actions. No authoritative server.
- **Relay server** (`tools/multiplayer-backend`, `localhost:6060`): dumb WebSocket fan-out between host and joiners. No sim, no game state, no persistence. Needed only because a browser tab can't accept inbound connections.
- **No offline world.** World exists only while the host is playing. Host quits = session ends for everyone. Time/day clock is just the host's clock.
- **2–4 players.** No scaling work, no bandwidth optimization beyond "send on change".
- **No pure-sim extraction / no huge refactors.** Systems stay coupled to Pixi. Multiplayer is layered on via the store split + a sync layer, not by rewriting systems.
- **Per-map interest management (required).** World is overworld + ~80 room maps; players will be in different maps at once. Each client only receives state for the map it's in.
- **The owner rolls randomness.** `Math.random` is used ~89 times with no seeded RNG, so clients never re-compute outcomes. Whoever owns the thing rolls it and broadcasts the result: the map owner rolls mob decisions and loot drops, and the shooter rolls its projectile landings.
- **Favor the shooter.** Joiner computes its own hits and sends a damage event (`shooterId, targetId, damage, weapon`). Host applies it and broadcasts health.
- **Host is authority for shared items.** Chest takes, ground-loot pickups go through the host so two players can't grab the same item. Accept that a joiner crash mid-transfer may lose/dupe an item (LAN, not worth solving).
- **Per-map owner simulates mobs; host stores snapshots for every active map.**
  - Why: the host can't simulate a map it isn't in. `EnemySystem` runs one map at a time (`currentChunkRef`), and Enemy/Deer/Rodent/Throwable/Combat/Player share one `collisionWorld` for that map. Running a second map headless = pure-sim extraction (ruled out).
  - Owner calculates: whoever is in a map runs its mobs with the existing sim (host if present, else the first guest there). Owner broadcasts mob state to the other players in that map.
  - Host stores: owner uploads a `MobSave[]` snapshot to the host ~1 Hz. Host keeps one snapshot per active map in the global store (`recordRoomMobs` / `getRoomMobs`, `globalStore.ts`).
  - Presence: each client tells the host which map it's in (on enter/leave). Host tracks occupants per map and picks the owner.
  - Owner leaves, others remain (e.g. host leaves room A, 3 guests stay): host promotes the next occupant to owner; that client loads mobs from the host's latest snapshot via the existing `getRoomMobs` restore path. Mobs are at most ~1s stale, no reset.
  - Map empties: host starts the existing `ROOM_MOB_SNAPSHOT_TTL` (30s). Re-entry within 30s restores from the snapshot; after that it's cleared. Snapshot never expires while anyone is still in the map.
  - Host returning to a map is just a normal occupant restoring from its own stored snapshot.
  - Fallback if this gets messy: party lock (everyone in the host's map).
- **Joiner inventory is local** (joiner's own IndexedDB, keyed by playerId). Only ground loot items are shared. Players share items by dropping them on the ground or putting them in a chest. Mob loot drops are rolled by the map owner, then registered with the host.
- **Mob targeting: sticky first-trigger, no AI refactor.** Today every mob system reads the global `player` singleton (`entities/actors/Player.ts`). Change:
  - Remote players become lightweight proxy entities (`centerX/centerY`, hitbox) updated from the network.
  - Each enemy gets a `target`: the first player that triggers it, locked until that player leaves the map, dies, or disconnects, then it falls back to the nearest player.
  - `EnemySystem.update()` uses `enemy.target` instead of the per-frame `playerCX/playerCY` (~12 `player.` refs).
  - `damagePlayer()`: if the target is remote, send a damage event to that player's client instead of applying it locally.
  - Deer/Crow/Rodent only flee, so they swap `player` for the nearest player (3–7 refs each). Dog follows its owner and stays local.
  - `AiShared` already takes target positions as params; pathfinding is untouched. Est. ~100–200 lines.
  - Proxies must carry stealth/noise (`PlayerCamouflage`) or mobs will see camouflaged joiners.
- **Mounted weapons / tank are coordinated (key feature).** Every mounted gun, tank included, is a stationary turret with one gunner seat (`MountedWeaponSystem`; the tank hull never drives). Anyone can mount.
  - Seat lock: mount = request to host; host grants if the seat is empty, denies otherwise. Host broadcasts `{ weaponId, gunnerId | null }`. Dismount, death, or disconnect frees the seat.
  - The gunner's client owns aim + fire for that gun and broadcasts turret angle and shots, like its own player movement (favor the shooter for hits).
  - Others render the turret angle, muzzle flash, and hatch state (shut while manned, open while empty).
  - A tank gunner is shut inside and unreachable, so the remote proxy must flag "mounted/sealed" so mobs don't target or hit them.
  - Two players racing for the same seat: host's first-received request wins; the loser's client just stays dismounted.
- **Sleep disabled in LAN mode** (beds/sleeping bags don't skip the day).

## UX Flow

1. Launch title screen.
2. Title buttons:
   - Play
   - LAN *(gated, see below)*
   - Save Data
   - ...
3. Click LAN → opens `LANMenuUIPage`.
4. `LANMenuUIPage` buttons:
   - **HOST**: pick a save slot → load it normally → start broadcasting to the relay. Host's save slot *is* the shared world.
   - **JOIN**: enter playerId + host address → connect to relay → receive the host's world.
5. Two runtime modes:
   - **Hosting (broadcasting):** runs full sim as today, publishes world/mob/projectile state per map, consumes joiner inputs and damage events.
   - **Joining (receiving):** does not own shared world state (loot, chests, interactables); renders what the host sends. Simulates its own player, plus a map's mobs only while it is that map's owner.

**LAN button gating:** "localhost" origin check only works on the host's machine; a joiner on another device loads `http://192.168.x.x:5173`. Gate on a build/dev flag (e.g. `import.meta.env.DEV`) or private-IP check (`localhost`, `127.0.0.1`, `192.168.*`, `10.*`) instead.

## Open Questions

- **Snapshot fidelity:** confirm `MobSave` carries enough (state, target, health, buffs/debuffs, boss health) for a mid-fight restore to look seamless, or extend it.
- **Owner promotion order:** first-entered vs. host-picked; and what the new owner does with mobs targeting the player who just left (retarget to nearest).
- **Death drops:** joiner death loot goes through the host like any other ground loot.
- **AI-player / record modes** share the fixed-step contract; make sure LAN mode doesn't affect them.

