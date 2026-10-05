# Feature: Mountable Tank Turret

## Goal

Add a new kind of mounted weapon: a **stationary, broken battle tank whose turret the player
climbs into**. The player walks up to the tank, presses the mount key (W, `Action` via
`getKeyForAction`; don't hardcode the key), and is then **hidden completely**, as if inside the
tank. They turn the turret and fire it exactly like the existing .50 cal. The round is a heavy
tank shell: a fast, rocket-style projectile with its own art, an impact explosion and screen
shake.

**Tanks never drive.** This is a post-apocalypse: every tank is stationary and broken. Don't add
any movement, tracks animation or driving code.

## What makes it different from existing mounted guns

| Aspect | Existing guns (50cal, cupola…) | Tank turret |
|---|---|---|
| Gunner visibility | drawn; cupola crops the legs (`gunnerCropBottom: 4`) | **fully hidden** while mounted |
| Art size | 56x56 frame, tall post-mounted gun | larger frame; a **flat, pancake-shaped** turret with a long barrel |
| Base | small `baseBox` stump + optional `floor.png` | a full **tank hull** (4x3 cells horizontal / 3x4 vertical) |
| Hitbox | `baseBox` at the axis | **hull only**. The turret and barrel have no hitbox. |
| Dismount | `stepOff` moves `dismountStepPx` behind / beside / in front | step must clear the **whole hull** footprint |
| Round | tracer, or `round` (grenade/potato/rocket) | new **tank shell** round: fast, rocket-like, explodes, shakes the screen |

Everything else (aim cursor, 12 facings, heat/overheat, mount outline, mount prompt) must reuse
the existing mounted-weapon code as data on a `MountedWeaponDef`. `MountedWeaponSystem` has no
per-gun code; keep it that way. Where a new behaviour is needed (fully hidden gunner, hull
sprite and collider), add an **optional, generic field** to `MountedWeaponDef`. Don't add an
`if (id === TANK)` branch.

## Read first

- `AGENTS.md` (repo root): build gates, dependency rules, choke points, sound rule, map rules.
- `tools/character-sprite-generator/CLAUDE.md` and `README.md`: the model format and how to
  preview. Read the README in full.
- `tools/character-sprite-generator/scripts/mounted-weapons/README.md`: mounted-gun layout rules,
  scripts (`make-sheets.py`, `make-previews.py`, `make-fire-previews.py`, `make-projectiles.py`)
  and how fire animations (muzzle flash, smoke puff) are authored.
- `tools/character-sprite-generator/models/mounted-50cal.model`: the art and perspective quality
  bar. `mounted-cupola.model` is the closest "gunner inside it" reference.
- `src/entities/world/MountedWeaponRegistry.ts`: `MountedWeaponDef` docs (`gunnerCropBottom`,
  `frameAnchor`, `baseBox`, `dismountStepPx`, `round`, `tracerSprite`, `floor`), `TWELVE_FACINGS`,
  `GENERATED_GUN`, and the `CUPOLA` / `RECOILLESS` / `ROCKET_PODS` defs.
- `src/systems/gameplay/MountedWeaponSystem.ts`: mount/dismount (`setCropBottom`, `stepOff`), the
  mount outline (`updateMountOutline`, `outlineFor`), and `DEV_TEST_PLACEMENTS`.
- Existing tank art (the "base" to derive from): `tools/object-tile-generator/models/military/tank-wreck-{horizontal,vertical}.object.yaml`
  (olive; the `-burnt-` variants override only materials). These are **object-tile-generator**
  models (see that tool's `CLAUDE.md`/`README.md`), shipped in the `military` object sheet and
  placed by `tools/seed-map-generator/lib/config/props/military.mjs` (`tank-wreck`). That sheet
  is **append-only**: never reorder it, because maps store gids.
- Rounds: `ItemId.AMMO_ROCKET` in `src/entities/items/ItemRegistry.ts` (`ThrowType.ROCKET`,
  `_blastRadius`) and `src/systems/gameplay/ThrowableSystem.ts`. Screen shake:
  `Camera.shake` / `Camera.shakeAt` in `src/components/Camera.ts` and the `CAMERA_SHAKE_*` constants.
- Map placement: `tools/seed-map-generator/lib/config/districts.mjs` (`mountedWeapons`) and the
  regenerate commands in `AGENTS.md`. Never hand-edit `src/assets/maps/*.json`.

## Design decisions (confirm at Checkpoint 1)

1. **Hull ownership.** Recommended: the hull is part of the tank's `MountedWeaponDef`. Add an
   optional field for a hull sprite, drawn y-sorted with entities, plus a hull collider registered
   in `CollisionWorld`. `MountedWeaponSystem` then places the hull and turret together. This
   keeps them atomic, so a dev placement or generator placement can never orphan a turret, and
   it gives the hull its hitbox. The alternative is a new object-tile prop paired with a separate
   mounted-weapon placement. It's more fragile, but say so if you find a strong reason for it.
2. **Hiding the gunner.** Reuse the cupola mechanism (`gunnerCropBottom` → `setCropBottom`) with a
   value of at least the full gunner sprite height, so nothing is drawn. If the crop can't hide
   the whole sprite cleanly, add a small generic flag (e.g. `hideGunner`) instead.
3. **Hitbox.** The turret has no collider. `baseBox` is replaced by the hull collider, or set to
   zero if the field is still required. The mounted player sits inside the hull, which is fine
   because anchored players skip collision.
4. **Dismount.** `dismountStepPx` must put the player's hitbox fully outside the hull in every
   candidate direction that `stepOff` tries. Verify against both hull orientations.
5. **Mount range.** `mountRangeTiles` must let the player mount from beside the hull on any side.
6. **Outline.** The white interactable outline must show on the tank while mount is on offer. By
   default this traces the turret sprite. State whether the hull is also outlined.
7. **Tank shell round.** A new ammo `ItemId` (e.g. `AMMO_TANK_SHELL`) on `ThrowType.ROCKET` or
   a new `ThrowType`. It needs new in-flight art (not `rocket-tiny`), a speed faster than the
   rocket pods' `throwSpeed`, and an impact explosion and impact circle that always render, even
   for a single frame at high speed. It shakes the screen on impact via `Camera.shakeAt`; check
   first whether explosions already do this. A new item must map to a contract category
   (`entities/ContractContent.ts`), and `src/contract/` is frozen and append-only.

## Phases

Stop at each **CHECKPOINT** and wait for the human. Don't continue past one without approval.

### Phase 1: Plan
Read the files above and write a short plan: the decisions above with your choices, new
`MountedWeaponDef` fields, file list, and asset list. **CHECKPOINT 1**: the human approves the plan.

### Phase 2: Tank hull models (no turret)
- Create turret-less hull models: horizontal + vertical, **olive green** + **desert tan**. Derive
  them from the `tank-wreck-*` geometry so the assembled tank reads as the existing wreck. Add a
  tan ramp to the palette if none fits.
- Build them with whichever generator matches the hull-ownership decision. The hull must share
  the turret's scale and camera (`elevation: 35`, 3/4 axonometric) so the two line up.

### Phase 3: Turret model
- New `tools/character-sprite-generator/models/mounted-tank-turret.model` (one model; the tan
  variant overrides materials only, like the burnt wrecks do).
- Low, flat, wide turret (pancake shape), commander's hatch, long barrel. The barrel is the hard
  part: it must read correctly and keep its length in every one of the 12 facings, at the same
  quality as the 50cal.
- Frame: larger than 56x56 as needed. Keep the 50cal conventions (player scale 10.2 px/m,
  `stylize: 1.3`, turret axis = `frameAnchor`), with the turret ring sitting on the hull's ring.
- Generate `rest.png`, `model.png`, `turntable.gif`, **plus a turntable gif and rest png of the
  turret composited on each hull**. Adapt `make-previews.py` or add a script beside it.
- **CHECKPOINT 2**: send the human the preview paths. Iterate on their feedback until they
  approve. Art approval is required here, unlike other building art.

### Phase 4: Fire animation
- A `fire` animation on the model: muzzle flash + smoke puff at the barrel tip. Follow the README's
  *Fire animations* section (effect bone at the muzzle, rest `scale: 0.001`, `seq` scale channel).
- `make-fire-previews.py` → `fire-with-player.gif` / `fire_strip.png`. **CHECKPOINT 3**: human approves.

### Phase 5: Final build and game wiring
1. Build the final sheets (idle + fire, both colour variants) with `make-sheets.py` (extend it for
   the larger frame if needed). Copy them to `src/assets/sprites/mounted-weapons/<name>/`, with the
   hull art beside them or in its sheet. Zero frame-edge warnings.
2. Shell projectile art: add it to `make-projectiles.py`, which outputs to
   `src/assets/sprites/items/projectile-weapons/`.
3. Add the `MountedWeaponId`(s) and defs in `MountedWeaponRegistry.ts`, plus any generic
   `MountedWeaponDef` fields and their `MountedWeaponSystem` support (hull sprite and collider,
   hidden gunner).
4. Add the shell ammo item and its flight, explosion and screen shake.
5. Sounds: per `AGENTS.md`, launch the Sound Design Agent (`.dev/agents/SOUND-DESIGN-AGENT.md`) as
   background sub-agents for the **tank cannon fire**, **shell impact/explosion** and **mount
   (hatch clank)** sounds. Don't reuse `launcher.ogg` as the final sound.
6. Map placement:
   - Add the tank to `CONFIG.mountedWeapons.types` in `districts.mjs` (rare weight). If tanks
     should only appear in military rooms like `tank-wreck` (`The Dead Zone`, `Fort Ridgeway`…),
     add that restriction generically.
   - Regenerate: `node generate-maps.mjs && node verify-maps.mjs && node gen-minimap.mjs`.
   - Add one dev placement per **colour × hull orientation** (green/tan × horizontal/vertical, and
     a varied initial `facing`) to `DEV_TEST_PLACEMENTS` in `MountedWeaponSystem.ts`, on clear
     ground near the existing dev row that's big enough for a hull.
7. `npm run build` must pass (tsc, tests including `assetUsage.test.ts`, vite). Remove any unused
   assets.

## Constraints

- Don't launch a browser or play-test; the human does all play-testing.
- Don't re-create rejected mounted weapons (flamethrower, tesla-arc, water-cannon, gatling, buzzsaw).
- No per-gun `switch`/`if` in systems; new behaviour is optional data on the def.
- Follow `AGENTS.md` dependency rules and choke points: enemy damage only through
  `EnemySystem.damageEnemy` (deer through `DeerSystem.damageDeer`), and colliders through
  `CollisionWorld`.
- Asset filenames are lowercase-kebab; grid sheets lead with cell size (`NNxNN-idle-sheet.png`).
- Keep the diff scoped. Don't refactor unrelated mounted-weapon code.

## Deliverable / report

When done, report:
- Files added and changed, grouped as models, scripts, assets, game code and map config.
- Preview paths (turntables and fire gifs, turret on hull).
- New `MountedWeaponDef` fields and what each does.
- The dev placement coordinates and which variant each one is.
- Build result (`npm run build`), plus Sound Design Agent results and "listen to" notes.
- Anything for the human to check in play-testing: dismount position, mount range, outline,
  shell speed and impact visibility, shake strength.
