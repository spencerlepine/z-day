# Task: give the Rocket Launcher, Flamethrower and Fire Extinguisher their particle trails, add the extinguisher's slow, and switch the grenade and molotov to their new VFX

## Goal

Z-Day is a browser 2D top-down zombie survival RPG (Vite, PixiJS, Zustand, 16×16 tiles).

**The weapon gameplay is already done** (Phase 1, `.dev/IMPLEMENT-WEAPONS.md`). Don't
re-implement any of it:

| weapon | `ItemId` | what already works | what this task adds |
|---|---|---|---|
| Rocket Launcher | `ROCKET_LAUNCHER` | Fires `AMMO_ROCKET` through `WeaponType.LAUNCHER` with its own `ThrowType`. Flies flat, drawn with the `rocket-small` sprite rotated to its heading. Detonates on contact or at its target through the grenade blast path. | a **smoke trail**; the `rocket-explosion` sheet for its blast |
| Flamethrower | `FLAMETHROWER` | Hold-to-spray: each tick casts a single ray of about 3 tiles that pierces enemies, stops at walls and deals damage. No ammo; it is limited by an `OverheatGauge` with the shared heat bar. | the **cone jitter** (below); a **flame stream** |
| Fire Extinguisher | `FIRE_EXTINGUISHER` | The same spray branch, about 1.5 tiles, light damage, no ammo, no overheat. | the **cone jitter**; a **slow debuff** on what it hits (it keeps its light damage); a **white spray** |
| Flare Gun | `FLARE_GUN` | Arcs a flare, which lands and burns on the ground for a while. | nothing: no art exists for it. Leave its `TODO-VFX` as it is |

Also switch the two existing throwables to their new art:

| throwable | today | make it |
|---|---|---|
| Grenade (and every blast through the same path) | the old `effects/explosion` sheet, stretched to 32 px and cut off after 0.6 s | the new `grenade-explosion` sheet at native size, played once to its empty last frame |
| Molotov | one old `effects/fire` sprite scaled ×2.4 over the burn radius | the burn area covered with `molotov-fire` sprites at native size |

**The core new mechanism is a particle trail.** Each weapon already spawns its real entity:
a rocket projectile, or a spray tick along a ray. While that entity is alive, a trail system
drops a tiny one-shot sprite at its current position every few pixels or milliseconds. Each
particle plays its sprite sheet once (it shrinks, breaks up, and its last frame is empty) and is
then removed. A line of them makes up the trail or stream. The particles are purely visual:
**no hitbox and no gameplay**. Damage and the slow come from the weapon's own hit logic.

## Start by finding what Phase 1 built

Phase 1 suggested names but may have chosen others, so search the code before you rely on any
name in this prompt:

- `grep -rn "TODO-VFX" src`. Phase 1 left one at each place a visual belongs: the spray stream,
  the rocket smoke trail, the rocket explosion, and the flare's sparks. Use these as your
  insertion points. Replace each one you implement, and leave the flare's.
- In `ItemRegistry.ts`: the spray `WeaponType`, the rocket and flare `ThrowType`s, and the new
  `ItemMetadata` fields (spray distance, hit radius, damage per tick, `_overheat`, the
  projectile-sprite override).
- In `CombatSystem.ts`: the spray branch of `performPlayerAttack`, and how it calls the
  generalised `castRay`.
- In `ThrowableSystem.ts`: the rocket's flat-flight and contact-detonation path.
- The shared heat bar that Phase 1 moved out of `MountedWeaponSystem`. Don't touch it.

If any of these is missing, so that Phase 1 isn't actually in the tree, **stop and report**.
Don't build the weapons yourself.

## Spray: a ray that wanders inside a small cone

The spray's hit test stays **one ray per tick**. The cone comes from **jittering that ray's
direction** each tick, by a random angle within ± a small half-angle around the aim direction. A
held spray then wavers and sweeps a little rather than drawing a laser-straight line, which
reads as more physical. On top of the angle, optionally add small random blips: a slight
per-tick change in length, or a brief wobble.

- Put the cone half-angle (and any blip amounts) in the weapons' metadata, each declared in
  `ItemMetadata` first. Both spray weapons read the same fields. The extinguisher's cloud
  probably fans wider than the flame.
- Damage, walls and piercing stay exactly as Phase 1 built them, just along the jittered ray.
  Don't turn the hit test into a full cone sweep.
- Gameplay randomness uses `Math.random()` per tick and no wall-clock timing. Keep the jitter
  in a small pure function so it can be unit-tested.
- The particles follow the same idea: emit each one along the current tick's ray, spread a
  little within the cone. The stream then shows where the damage is going.

## Extinguisher slow

The extinguisher **keeps its light damage and also applies a slow** to every enemy its ray hits.
Add it without breaking the rule that nothing switches on `DebuffType`:

- Add an optional `multipliers` (keyed by `StatMultiplier`) to `DebuffDef` in
  `src/entities/traits/Debuffs.ts`, mirroring `BuffDef`'s, and resolve it on read.
- Enemy speed today reads **only** `enemy.buffs.multiplier(StatMultiplier.SPEED)` (in
  `EnemySystem.ts`; search for it). Fold the debuff multiplier in there.
- Check the player's speed (`gameStore.ts`, `playerBuffs.multiplier(StatMultiplier.SPEED)`).
  If a debuff multiplier should mean the same thing on any target, resolve it there too.
- Then a new `DebuffType` (for example `SLOWED` or `CHILLED`) is one `DEBUFF_DEFS` entry, and
  the extinguisher declares it as `_debuff`, the way the molotov declares `BURN`. Applying it
  goes through the same path that applies `_debuff` on hit, so check how the molotov does it.
- Re-applying the debuff while the spray is held should refresh it, not stack it into a freeze.
- It needs a HUD icon frame in `src/assets/sprites/hud/debuff-icons.json`. If none fits, reuse
  the closest existing frame and leave a `// TODO-HUMAN-ADD-ART`.
- The debuff is transient, like every debuff on enemies. Don't persist anything new.

## The art (already in the game's asset folder)

All sheets are in **`src/assets/sprites/vfx/<effect>/`**, as `<W>x<H>-<effect>-sheet.png` plus
a Pixi atlas `<effect>.json`. They were generated by `tools/vfx-animation-generator/`, whose
README has the full spec. Load them by root-relative path, for example
`animationSystem.load('rocket-smoke', '/sprites/vfx/rocket-smoke/rocket-smoke.json')`. The
leading slash is required by `resolveAssetPath`, and the json names its own png. This task uses:

| sheet | used for | cell | frames | fps | loop | `meta.anchor` | frame names → anim names |
|---|---|---|---|---|---|---|---|
| `rocket-smoke` | rocket trail | 8×8 | 6 × 3 variants | 12 | no | 4, 4 (centre) | `rocket-smoke_<v>_<i>` → `rocket-smoke_0/1/2` |
| `flame-particle` | flamethrower stream | 12×12 | 7 × 3 variants | 14 | no | 6, 6 (centre) | `flame-particle_<v>_<i>` → `flame-particle_0/1/2` |
| `extinguisher-puff` | extinguisher spray | 12×12 | 7 × 3 variants | 12 | no | 6, 6 (centre) | `extinguisher-puff_<v>_<i>` → `extinguisher-puff_0/1/2` |
| `rocket-explosion` | rocket impact | 24×24 | 12 | 12 | no | 12, 18 (ground zero) | `rocket-explosion_<i>` → `rocket-explosion` |
| `grenade-explosion` | grenade / generic blast | 20×20 | 10 | 12 | no | 10, 16 (ground zero) | `grenade-explosion_<i>` → `grenade-explosion` |
| `molotov-fire` | molotov burn zone | 18×18 | 8 | 10 | yes | 9, 12 (centre of the puddle, on the ground) | `molotov-fire_<i>` → `molotov-fire` |

Facts about the art:

- **One-shot sheets end on an empty frame**, and trail particles fade by breaking up, so no alpha
  tween is needed. Remove a one-shot sprite once its last frame has played.
- **Trail particles are radially symmetric**, so never rotate them. The variants are three rows;
  pick one at random per particle.
- They are translucent pixel art with a few fixed alpha levels. Draw at **integer scale only**
  (the camera does the zoom), and don't tint them.
- **The rocket projectile already has art:** the `rocket-small` atlas frame
  (`src/assets/sprites/items/projectile-weapons/rocket-small.png`, 32×16, nose to +x,
  anchor 0.5, rotated to its heading), and Phase 1 already draws it. Emit the smoke from the
  rocket's **tail**, about half the sprite's length behind its centre along the heading, not
  from its centre. Don't touch `rocket.png` (64×32); it belongs to the human.
- **First, check that the six folders above exist.** If any is missing, stop and report. Don't
  draw substitutes, regenerate art, or touch `tools/vfx-animation-generator/`.
- The same folder holds sheets for another task (`steam`, `fog`, `smolder-small`,
  `smolder-tall`; see `.dev/TASK-WORLD-OBJECTS-VFX.md`) and two that stay unused for now
  (`smoke`, `tear-gas`). Don't load, move or delete them.
- `src/__tests__/assetUsage.test.ts` fails on any asset that nothing references. **It is
  expected to keep failing on the sheets this task doesn't load, and on `rocket.png`.** That is
  accepted for now. Every other test must pass, and the six sheets above must end up referenced.

### Playback needs the atlas `meta`

`src/systems/render/AnimationSystem.ts` **ignores the atlas `meta` today**: `update()` always
loops at the global `FRAME_DURATION = 0.10`, and `EffectSystem` anchors every sprite at 0.5 and
removes it on a fixed timer. Both VFX tasks need the meta, and an agent on the world-objects task
(`.dev/TASK-WORLD-OBJECTS-VFX.md`) may be doing the same thing **in parallel**, so both prompts
specify the same small, additive API. Re-read `AnimationSystem.ts` right before you edit it. If
the other agent has already added this, use theirs as it is. If not, add exactly this and
nothing else in that file:

- `AnimationSet` gains optional `fps?: number`, `loop?: boolean` and
  `anchor?: { x: number; y: number }`. The anchor is normalised to 0..1
  (`meta.anchor.x / frameWidth`, `meta.anchor.y / frameHeight`), so a sprite's position is its
  ground point (or its centre, for trail particles). `load()` fills them from `data.meta` when
  present.
- `update(entityId, dt, frameDuration?)` keeps its signature. With no `frameDuration` it uses
  `1 / set.fps` when the set has `fps`, and today's `FRAME_DURATION` otherwise. When
  `set.loop === false` it holds the last frame instead of wrapping.
- A new `isFinished(entityId): boolean` is true once a non-looping animation has shown its last
  frame for a full frame duration. It is always false for looping sets.
- Sheets with no `meta.fps` / `loop` / `anchor` behave exactly as today: 0.1 s per frame,
  looping, and callers set their own anchor.

### Switching the grenade and molotov

Everything is in `src/systems/gameplay/ThrowableSystem.ts`. Phase 1 edited this file, so find
each function by name.

**Grenade:**

- `init()` loads `explosion` and `fire`.
- `explode(e)` sizes the sprite to `EXPLOSION_SIZE` (32) at anchor 0.5 and plays
  `'explosion_0'`.
- `updateExploding` ends it after `EXPLOSION_DURATION` (0.6 s).
- The new sheet runs 10 frames at 12 fps (about 0.83 s). Play it **once at native 20×20**,
  anchored at its ground point, and end when the animation does, not on the 0.6 s timer.
- These all go through the same `explode` and get the new art:
  - `detonateAt`;
  - chain blasts (fuel cans and C4, from `PlacingSystem.ts`);
  - enemy grenades (`spawnGrenade`, from `EnemySystem.ts`).
- The rocket's blast already goes through `explode`. Choose its sheet from data (for example an
  optional explosion-anim field on the ammo's metadata, defaulting to `grenade-explosion`)
  rather than by checking for the rocket's `ThrowType`.

**Molotov:**

- Today `land()` and `startFireVisual(e)` draw one `fire` sprite scaled to
  `burnRadius × FIRE_VISUAL_SCALE` (2.4). For the molotov, `_burnRadius: 1.5` tiles comes to a
  sprite of about 58 px.
- `updateBurning` ticks `applyBurnDamage` every 0.3 s for `burnDuration` (2.0 s).
- Instead, **cover the burn circle with `molotov-fire` sprites** at native 18×18, about one
  tile each. Space them so the circle reads as one burning puddle that matches the damage
  radius.
- Give each sprite a random start frame so they don't flicker in sync.
- Don't let the zone pop off at full size at the end. Stagger the sprites' removal over the
  last fraction of a second, or shrink the set inward.
- Draw the flames where they sort sensibly against actors. Either keep them on the ground
  effects layer, or put them in the y-sorted `entityLayer` with `zIndex` set to their ground y.
  Choose one and justify it.
- Damage logic, radius and timing don't change. Only the visual does.
- Phase 1 may have reused the molotov's lingering zone for the flare. The flare stays as it is,
  so check your change doesn't give it fire sprites.

**Also:**

- `clearAll()` and `removeEntity` **never call `animationSystem.reset(e.id)`**, so every
  explosion and fire leaks an animation state. Fix that while you're here.
- When nothing references `src/assets/sprites/effects/explosion*` and `fire*` any more, delete
  those four files (throwaway demo art), after checking that nothing else loads them. `dust`
  and `blood` in the same folder are still used, so leave them.

The art direction is in `.dev/GAME-THEME.md` (1990s post-apocalyptic, gritty, muted palette).
Use it when choosing tuning that changes how the effects look: emission density, drift, spread
and cone width.

## Read first

1. `CLAUDE.md` (repo root), in full. These parts matter most here:
   - the `systems/` dependency ladder (`feedback/` may import only `render/`);
   - the choke points (`EnemySystem.damageEnemy`, `CollisionWorld`);
   - the data-driven rules: buffs and debuffs are defs, nothing switches on their type,
     effects are resolved on read, and gameplay timers run on `dt`;
   - the build gates, especially `rarity.test.ts` and `assetUsage.test.ts`;
   - the three chunk-load sites in `src/index.ts` (boot, resume, door transition), where
     transient systems are cleared.
2. What Phase 1 built (see "Start by finding what Phase 1 built" above).
3. `src/systems/feedback/EffectSystem.ts` and `DustSystem.ts`, the existing base for one-shot
   sprite effects. `spawnEffect` allocates a **new `Sprite` every time** (no pool, no cap),
   anchors it at 0.5 and removes it on a fixed `duration` timer. `DustSystem` draws into the
   `effectsLayer`.
4. `src/systems/render/AnimationSystem.ts`: how sheets are loaded. The anim name is the frame
   key with its trailing `_N` removed.
5. `src/entities/traits/Debuffs.ts`, `Buffs.ts` and `StatMultiplier.ts`, and the enemy speed
   read in `EnemySystem.ts`.
6. `src/index.ts`:
   - where systems are constructed, wired, updated each frame and cleared on chunk transition;
   - the layers: `worldContainer` holds `groundLayer`, `decorationsLayer`, `effectsLayer` (the
     ground effects layer: above the floor, below walls and all actors) and `wallLayer`. Then
     come the stage-level y-sorted `entityLayer` and the lighting;
   - effect sheet loads, which are collected in `effectAssetsReady` and awaited at
     `BootPhase.EFFECTS`;
   - the `window.__*` debug hooks. Add a `__throwableSystem` one beside them if it helps you
     test.

## Design decisions (decide these, then report what you chose)

- **Trail system:** add one `systems/feedback/` system that extends or generalises
  `EffectSystem`, so a single system serves all three trail sheets. Gameplay systems call into
  it, and it never imports them. It must:
  - **Pool its sprites** rather than allocate one per particle. The flamethrower can have a few
    hundred alive at once.
  - Keep a **hard cap** on live particles. When the cap is hit, drop the oldest or skip new
    ones, and never stall a frame.
  - Pick a random variant row for each particle and apply a small random offset. Optionally
    drift each particle: flame keeps moving forward and slows, smoke stays put, spray fans out.
  - Emit by **distance travelled** for the rocket, so the trail stays continuous at any frame
    rate, and by **rate** for the held sprays. All timing is `dt`-driven.
  - Render on the ground effects layer, the way `DustSystem` and the molotov fire do.
  - Clear on chunk transition along with the other transient effects.
- **Spray cone:** the half-angle for each weapon, any blip amounts, and how particles spread
  within the cone.
- **Slow:** strength, duration, refresh-versus-stack behaviour, and whether you also resolved
  the multiplier on player speed.
- **Rocket explosion sheet selection:** the data field you used.
- **Sound:** reuse the closest existing `/sfx/...` files and mark each one
  `// TODO-HUMAN-ADD-SFX`. Don't add sound files.

## Out of scope

- Any gameplay change beyond the spray cone jitter and the extinguisher slow. Specifically:
  - ammo or fuel for the flamethrower;
  - BURN from the flamethrower;
  - flamethrower fire zones;
  - changes to overheat or the heat bar;
  - rocket flight or detonation;
  - flare behaviour.
- The flare's sparks and glow: there is no art for them, so leave its `TODO-VFX`.
- Dousing molotov fires with the extinguisher. Add it only if the shared spray shape makes it
  trivial; otherwise list it as a follow-up.
- Loot-table entries for these weapons or their ammo.
- Any new art beyond the sheets in `src/assets/sprites/vfx/`, and any edit to `tools/`.
- The world effects (`steam`, `fog`, `smolder-*`) and the unused `smoke` / `tear-gas` sheets,
  including the `SMOKE_GRENADE` and `TEAR_GAS` items.
- Enemies or the dog using these weapons.

## Constraints

- Follow every dependency rule in `CLAUDE.md`. Run the three `grep` checks it lists; they must
  still print the expected results.
- Don't check for item ids, `DebuffType` or `ThrowType` in new code. New behaviour hangs off
  data fields.
- No raw hex in UI code, no hardcoded key hints, no wall-clock timers.
- Particles are never persisted and never touch the store.
- **Git: don't stage, commit, amend, stash, reset, checkout or push.** Edit files in the working
  tree only; the human reviews and commits.
- **Other agents are working in this codebase at the same time.** Their tasks don't overlap
  yours, so you can work in parallel, but:
  - The working tree already holds other people's uncommitted changes, including Phase 1.
    Never revert, reformat or "clean up" a change you didn't make, and never run a formatter or
    fixer over whole files or folders.
  - Files can change under you. Re-read a file right before you edit it. Keep edits narrow
    (targeted inserts and replacements, not whole-file rewrites), especially in shared hubs
    like `src/index.ts`, `src/systems/render/AnimationSystem.ts`, `CombatSystem.ts`,
    `ThrowableSystem.ts` and `src/entities/items/ItemRegistry.ts`. Search by name; don't
    trust line numbers.
  - If `tsc`, a test or the build fails in code you didn't touch, it's probably someone else's
    work in progress. Don't fix it. Note it in your report and check your own changes in
    isolation (for example, by running only the relevant test files).

## Verify

1. Run `npm run build` (`tsc && npm test && vite build`). Everything must pass **except**
   `assetUsage.test.ts`, which is expected to fail on the VFX sheets this task doesn't load and
   on `rocket.png`. Confirm that those files are its only failures. `rarity.test.ts` and
   Phase 1's tests must still pass.
2. Add unit tests for the logic that doesn't need Pixi:
   - the spray jitter, which always stays within its half-angle;
   - the emission spacing;
   - the pool cap;
   - the slow multiplier, which resolves on read, refreshes rather than stacks, and expires;
   - AnimationSystem's meta handling: fps, the one-shot end, and old sheets unchanged;
   - the molotov sprite layout over a radius.
3. Run the game (`npm run dev`) and check each weapon by eye. There is a Puppeteer harness in
   `tools/play-tester/`. It runs on software rendering, so judge visuals there but ignore its
   FPS numbers. It is keyboard only (KeyD enters the game, KeyX dismisses cutscenes) and needs
   `--swiftshader` under Xvfb on this host. There is no in-game console. Give the player items
   with `window.__gameStore.getState().addToInventory(itemId, qty)` and teleport with
   `updatePosition({x, y})`. Then confirm:
   - **Rocket:** the smoke trail is continuous and comes from the tail. The explosion uses
     `rocket-explosion`, both on a wall and on a zombie.
   - **Flamethrower:** holding it streams flame that wavers within its cone. Zombies inside
     the wavering ray take damage. Overheat and the heat bar behave as they did before.
   - **Extinguisher:** holding it sprays white in a slightly wider waver. Zombies take light
     damage, visibly slow down, and recover when the debuff ends. The debuff icon shows.
   - **Grenade:** the new explosion plays to its end at native size, centred where the grenade
     landed. A fuel-can or C4 chain blast looks the same.
   - **Molotov:** the burn circle is covered by flames that match the damage radius, with no
     sync flicker, and it doesn't vanish all at once. The flare is unchanged.
   - Particles disappear on a door or chunk transition, and the particle count stays at or
     under the cap with the flamethrower held for 10+ seconds.
   - `window.__animationSystem.debugStateCount()` returns to its baseline after the effects
     finish, with no leaked animation states.

## Report back

1. The decisions above: what you chose for each, and why, in one or two lines each.
2. The files you added or changed, grouped by system.
3. The tuning numbers you picked and where each one lives:
   - emission spacing and rate;
   - the particle cap;
   - the cone half-angles and blips;
   - the slow's strength and duration;
   - the molotov sprite spacing.
4. Build and test output, plus the screenshots or notes from the in-game check.
5. Your follow-ups: anything stubbed with `TODO-HUMAN-*` or still `TODO-VFX`, the extinguisher
   fire-douse, and anything that felt off in play.
