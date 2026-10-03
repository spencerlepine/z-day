# Task: make the Flamethrower, Fire Extinguisher, Rocket Launcher and Flare Gun work (gameplay only, no VFX)

## Goal

Z-Day is a 2D top-down zombie survival RPG that runs in the browser (Vite, PixiJS, Zustand,
16×16 tiles). Four weapons are registered as items, with their sprites, but they do nothing when
used. Each one has no `_weaponType`, and each has a `TODO-HUMAN` comment in `ItemRegistry.ts`.
Make all four shootable: they fire, use up their ammo where they have ammo, hit targets, and
land where that applies.

**This is the gameplay pass only.** The particle effects (flame stream, extinguisher spray,
rocket smoke trail, explosion and fizzle animations) are a separate Phase 2 task, done later by
another run (see the end of this file). Wherever a visual is still missing, leave a
`// TODO-VFX` comment that says what should be drawn there, and draw nothing yet. Don't load
anything from `src/assets/sprites/vfx/`.

| weapon | `ItemId` | behaviour |
|---|---|---|
| Flamethrower | `FLAMETHROWER` | hold-to-spray short ray (about 3 tiles), damages everything along it, walls stop it, **no ammo**, limited by **overheat** |
| Fire Extinguisher | `FIRE_EXTINGUISHER` | the same spray mechanic, shorter (about 1.5 tiles), **light** damage, **no ammo, no overheat** |
| Rocket Launcher | `ROCKET_LAUNCHER` | fires a rocket (ammo `AMMO_ROCKET`) that flies flat and **explodes with a blast radius** when it reaches its target or hits something |
| Flare Gun | `FLARE_GUN` | fires a flare (ammo `FLARE`) in an arc. It does no damage and has no blast. It lands and **sits on the ground burning for N seconds**, then disappears |

## Read first

1. `CLAUDE.md` (repo root), in full. These parts matter most here:
   - the `systems/` dependency ladder and its grep checks. The shared heat bar will probably
     live in `feedback/`, which may import only `render/`;
   - the choke points: enemy damage goes only through `EnemySystem.damageEnemy`, and what is
     solid is decided by `CollisionWorld`;
   - "gameplay timers are `dt`-driven";
   - `ItemMetadata` has no index signature;
   - the build gates (`assetUsage.test.ts`, `rarity.test.ts`).
2. `src/entities/items/ItemRegistry.ts`:
   - `WeaponType` and its `LAUNCHER` docblock, `ThrowType`, and `ItemMetadata`;
   - `GRENADE_LAUNCHER` (M320) and `POTATO_LAUNCHER`. These are the launcher pattern: the ammo
     item's own `_throwType` decides what the round does;
   - the four target items, `AMMO_ROCKET` and `FLARE`, and their `TODO-HUMAN` / `TODO-FEATURE`
     comments.
3. `src/systems/gameplay/CombatSystem.ts`:
   - `update()`: the hold-to-attack gate is `input.isActive(Action.ATTACK)` plus
     `attackCooldownTimer`. This already gives auto-fire, so a spray "tick" can be one attack
     per `attackCooldown`;
   - `performPlayerAttack` (the `WeaponType` dispatch);
   - `performRangedAttack` and `performLauncherAttack` (ammo use, the dry click,
     `getFireDirection` / `getThrowTarget`);
   - `castRay`, which marches the ray, stops at walls and dynamic colliders, collects the
     enemies it hits (and pierces when asked), then draws a tracer and dust and calls
     `damageEnemy`;
   - `spawnTracer` / `updateTracers`, the M4's tracer round.
4. `src/systems/gameplay/ThrowableSystem.ts`:
   - `createEntity` and `loadItemSprite`. The in-flight sprite is the ammo's inventory icon,
     forced to `PROJECTILE_SIZE` (8 px) square;
   - `updateFlying` (arc flight, wall stop) and `land`;
   - the `GRENADE` path: `explode` (the blast damage sweep, chain blasts, camera shake);
   - the `IMPACT` path (potato);
   - the `MOLOTOV` path, a zone that lingers on the ground for a set time. That is the closest
     existing shape to a burning flare, minus the damage;
   - `clearAll` / `removeEntity` (chunk transition).
5. `src/entities/traits/Overheat.ts`. `OverheatGauge` and `OverheatConfig` are already generic.
   Reuse them as they are.
6. `src/systems/gameplay/MountedWeaponSystem.ts`: how the 50-cal owns its gauge
   (`heat.update(dt)` each frame, `canFire`, `addShot()`). Then look at the **heat bar** above
   the gunner's head: the `HEAT_BAR_*` constants near the top, `heatBar` / `heatBarTimer` /
   `peakBlinkTimer`, and `updateHeatBar()`. It draws with `drawBar` from
   `systems/feedback/BarRenderer.ts`. The heat config is in
   `src/entities/world/MountedWeaponRegistry.ts`.
7. `src/__tests__/rarity.test.ts`. The band test only scans `WeaponType.RANGED` and `MELEE`.

## What to build

### 1. Shared overheat and heat bar (flamethrower + 50-cal)

- Move the heat bar out of `MountedWeaponSystem` into **one shared piece of code**: the
  show/linger timer, the colour stops, the peak blink, and the drawing above the player's head.
  Both the mounted gun and the flamethrower must use it. The 50-cal's bar must look and behave
  exactly as it does today.
- The orange `HitFlash` overheat pulse on the gun sprite stays in `MountedWeaponSystem` and is
  **not** shared. Don't add one to the flamethrower.
- Make the heat config item metadata. Declare it in `ItemMetadata` first (for example
  `_overheat?: OverheatConfig`), so each weapon can set its own cap, heat per tick, cooling and
  lockout. The extinguisher simply doesn't declare one.
- Overheat must be **generic to any weapon that declares the config**. Don't check for
  `FLAMETHROWER` in code.
- While locked out, the weapon can't fire. A trigger press plays the existing dry click
  (`/sfx/firearms/dry-fire.ogg`), as the 50-cal does.

### 2. Spray weapons (flamethrower + extinguisher): one implementation, two data blocks

- Add a new attack shape: a new `WeaponType` (for example `SPRAY`) with its own branch in
  `performPlayerAttack`. Both weapons are pure data on top of that one branch.
- **Each tick** (one per `attackCooldown` while attack is held), cast a ray from the player
  along the fire direction, up to the spray distance. Every enemy within the hit radius of the
  ray takes the tick's damage (it **pierces**). Walls and solid colliders stop it. Damage goes
  through `EnemySystem.damageEnemy`.
- **Reuse `castRay`'s march.** Generalise it (for example with an options object) so the spray
  skips the tracer, the impact dust and the bullet-impact sound. Don't copy the loop.
- Metadata (names are a suggestion; declare each one in `ItemMetadata`): spray distance in
  tiles, damage per tick, hit radius, tick interval (`attackCooldown`), fire sound, and
  `_overheat` for the flamethrower only. `_maxRange` and `_impactRadius` already exist in tiles
  and may fit as they are.
- **No ammo.** Neither weapon declares `_ammoType`, and nothing is taken from the inventory.
- Starting tuning (adjust if it plays badly, and report what you chose):
  - **Flamethrower:** about 3 tiles, real damage, overheats after about 3 s of continuous
    spray, locked out for at least 2 s.
  - **Extinguisher:** about 1.5 tiles. Damage per second is a small fraction of the
    flamethrower's: a nuisance, not a weapon.
- Leave a `// TODO-VFX` where the stream should be drawn. Use the closest existing `/sfx/...`
  for the spray sound and mark it `// TODO-HUMAN-ADD-SFX`. Don't add sound files.

### 3. Rocket Launcher

- Fire it through `WeaponType.LAUNCHER` like the M320, with `_ammoType: ItemId.AMMO_ROCKET`.
  The ammo item gets a **new `ThrowType`** (for example `ROCKET`), and `performLauncherAttack`
  and `ThrowableSystem` handle it.
- **Flight:** flat, with no arc, no shadow scaling and no fuse. It flies toward the launcher's
  target point.
- **Detonation:** it explodes on the first enemy, wall or solid collider it touches, or when it
  reaches the target point. The explosion uses the **existing grenade blast path** (`explode`:
  damage sweep, chain blasts, camera shake, sound). Don't write a second explosion. The blast
  radius and damage come from the ammo's metadata, as the grenade's do.
- **Sprite:** use the existing `rocket-small` atlas frame
  (`src/assets/sprites/items/projectile-weapons/rocket-small.png`, auto-discovered by
  `SpriteAtlas`). It is 32×16, with the nose pointing right (+x is rotation 0) and centred.
  Draw it at native size with `anchor.set(0.5)` and `rotation = Math.atan2(dirY, dirX)`.
  - Today the in-flight sprite is the **ammo's inventory icon squashed to 8×8**, so you need a
    projectile-sprite override in metadata (for example `_projectileSprite`) and a
    native-size, aspect-preserving path in `createEntity` / `loadItemSprite`. Don't break the
    8×8 path the grenade, molotov and potato use.
  - Don't use or delete `rocket.png` (64×32). It belongs to the human.
- The tracer round in `CombatSystem` is a per-frame `Graphics` line, so there's little to reuse
  for the rocket, which is a real `ThrowableSystem` entity. Leave `// TODO-VFX` for the smoke
  trail and the rocket-specific explosion art. The existing grenade explosion art is fine for now.

### 4. Flare Gun (and the flare as a throwable)

- Give `ItemId.FLARE` a **new `ThrowType`** (for example `FLARE`), and make `FLARE_GUN` a
  `WeaponType.LAUNCHER` with `_ammoType: ItemId.FLARE`, as the Flare Gun's TODO describes.
  There is one flare item, not a separate cartridge.
- **Flight:** the normal arc (as the potato or grenade flies). It stops at walls.
- **On landing:** no damage and no blast. It stays on the ground for `_burnDuration`-style
  seconds (metadata, about 8 to 10 s), then is removed. Model it on the molotov's lingering
  zone without the damage tick. Don't build a second lingering-zone mechanism.
- Hand-throwing the flare: if it comes free by adding `_weaponType: WeaponType.THROWABLE`
  to `FLARE`, enable it and report that you did. If it needs more than that, leave it off and
  list it as a follow-up.
- **New sprite:** create a tiny red flare projectile in pixel art. A lit flare stick of roughly
  6 to 8 px, with a bright tip, using the muted 1990s palette in `.dev/GAME-THEME.md` (no pure
  red, white or black).
  - Save it as `src/assets/sprites/items/throwables/flare-small.png` with a matching
    `flare-small.json`, a single-frame atlas shaped exactly like `rocket-small.json`, so
    `SpriteAtlas` discovers it automatically.
  - Use it in flight and while it lies on the ground, at integer scale.
  - Write it with a one-off script (Python PIL is installed). Don't add a generator to
    `tools/`, and don't commit the script.
- While it lies on the ground, a simple `dt`-driven alpha flicker is enough. Leave
  `// TODO-VFX` for sparks and glow.

## Design decisions (make these, then report what you chose)

- Where the shared heat bar lives and how it is owned: one instance or one per user. It must
  respect the `systems/` ladder.
- How flamethrower heat behaves while the weapon is holstered or swapped out. The recommended
  approach is one gauge per `ItemId` that keeps cooling on `dt`, so swapping weapons can't skip
  the lockout. Reset the gauges on chunk transition and new game, and never persist them.
- Whether spray ticks alert enemies (`damageEnemy(..., { alert: true })`). Also check that the
  tick rate doesn't flood `DamageNumberSystem` with numbers.
- Whether spray weapons get an `attackStat`. `rarity.test.ts` doesn't scan a new `WeaponType`,
  and per-tick damage isn't comparable to per-shot damage. Don't widen that test; explain your
  choice in a comment.
- The `ThrowType` names and the new metadata field names.

## Out of scope

- **Phase 2 (all VFX):** the particle and trail system, the flame and spray streams, the rocket
  smoke, the new explosion and molotov art, anything in `src/assets/sprites/vfx/`, and the
  `AnimationSystem` meta changes.
- Gameplay that the Phase 2 prompt or the item TODOs mention but this task doesn't ask for:
  flamethrower fuel or ammo, flamethrower fire zones, BURN or slow debuffs, the extinguisher
  dousing molotov fires, a flare lighting the area or attracting enemies (`LightingSystem` has
  no dynamic lights). List these as follow-ups.
- Loot-table entries, enemies or the dog using these weapons, and any edit under `tools/`.

## Constraints

- Follow every dependency rule in `CLAUDE.md`, and run its three `grep` checks.
- Don't check for item ids in code. New behaviour hangs off `WeaponType`, `ThrowType` and
  metadata.
- Only ammo changes touch the store, through its existing inventory actions. Heat, sprays and
  flares are transient and never persisted.
- **Git:** don't stage, commit, stash, reset, checkout or push. Edit the working tree only.
- **Other agents are working in this repo at the same time.** The tree already holds other
  people's uncommitted changes (maps, sounds, tiles, `CLAUDE.md`):
  - Never revert or reformat code you didn't write.
  - Re-read a file right before you edit it, and keep edits narrow, especially in
    `ItemRegistry.ts`, `CombatSystem.ts`, `ThrowableSystem.ts` and `src/index.ts`.
  - Line references in this prompt may drift, so search by name.
  - If something fails in code you didn't touch, don't fix it. Note it in your report.

## Verify

1. `npm run build` (`tsc && npm test && vite build`).
   - `assetUsage.test.ts` **already fails** on the unreferenced `src/assets/sprites/vfx/**`
     sheets and on `rocket.png`. That is expected. Confirm those are its only failures, and that
     `rocket-small` and `flare-small` aren't among them.
   - Everything else must pass, including `rarity.test.ts`.
2. Add unit tests for the logic that doesn't need Pixi:
   - the spray ray: it pierces, stops at a wall, and respects the range;
   - overheat driven from item metadata: locks out, rearms, and cools while holstered;
   - rocket contact versus max-range detonation;
   - the flare expiring after its duration.
3. Check it in the game (`npm run dev`). There's a Puppeteer harness in `tools/play-tester/`.
   It needs Xvfb plus `--swiftshader` on this host. It's keyboard only: KeyD enters the game,
   and KeyX dismisses cutscenes. Ignore its FPS numbers.
   - Give items with `window.__gameStore.getState().addToInventory(itemId, qty)`.
   - Teleport with `updatePosition({x, y})`.
   - Confirm:
     - **Flamethrower:** holding it damages zombies within about 3 tiles, but not through a
       wall. The heat bar appears, it locks out, it recovers, and it dry-clicks while locked.
     - **Extinguisher:** it barely hurts and never locks out.
     - **50-cal:** its heat bar is unchanged.
     - **Rocket:** it flies flat, faces its heading, explodes on a wall, on a zombie and at
       max range, and uses one `AMMO_ROCKET`. With none left, it dry-clicks.
     - **Flare gun:** it arcs, lands, sits flickering for its duration, then disappears. It
       does no damage and uses one `FLARE`.
     - All of these clear on a door or chunk transition.

## Report back

1. Each design decision above, with one or two lines of reasoning.
2. The files you added or changed, grouped by system.
3. The tuning numbers you picked (spray distances, damage, tick rates, overheat config, rocket
   blast radius and damage, flare duration), and where each one lives.
4. The build and test output, plus notes or screenshots from the in-game check.
5. Every `TODO-VFX` / `TODO-HUMAN-*` you left, with its location. Phase 2 will use these.
6. Follow-ups, including anything in the Phase 2 prompt that now contradicts what you built.

---

## Phase 2 (not part of this task; for the human)

After Phase 1 is reviewed, run `.dev/TASK-WEAPON-VFX-TRAILS.md`. It assumes this phase is done:
it finds the `TODO-VFX` markers and adds the particle trails, the spray's cone jitter, and the
extinguisher's slow debuff.
