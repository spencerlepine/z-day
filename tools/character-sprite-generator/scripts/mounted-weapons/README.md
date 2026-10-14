# Mounted weapons

Eight generator-built mounted guns beside the M2 .50 cal (`models/mounted-50cal.model`, whose
sheets came from its own one-off). Stationary art: one still pose per facing, no muzzle flash
yet. In game as `MountedWeaponId`s (`src/entities/world/MountedWeaponRegistry.ts`) and rolled
onto maps by `tools/v2-map-generator` (`CONFIG.mountedWeapons.types`).

| model | what it is |
|---|---|
| `mounted-minigun` | M134 six-barrel on a pedestal with stub legs, ammo box + feed chute, battery box |
| `mounted-mk19` | Mk19 40 mm grenade launcher on a footed tripod-post, desert-tan shield |
| `mounted-twin-aa` | Soviet-style twin heavy AA gun on outrigger legs, ring sight |
| `mounted-potato-cannon` | giant PVC spud gun on a 4x4 in a cinder block, hairspray fuel, crate of potatoes |
| `mounted-scrap-ballista` | leaf-spring crossbow, rebar bolt, post in an old tyre, cable-spool deck |
| `mounted-recoilless` | M40 106 mm recoilless rifle on a short tripod, spotting rifle, rounds crate |
| `mounted-tank-turret` | a broken-down battle tank's pancake turret, long gun, commander's hatch; on `tank-hull` (see below) |
| `mounted-humvee-turret` | an M2 .50 cal behind a low three-panel shield on a humvee's roof ring; on `humvee-hull` (see below) |

## Full-turn guns vs stationary (coned) guns

Pick one per weapon; it decides how many rows the art needs.

- **Full-turn (the default, everything here):** the gun turns 360 on a turntable. Seven right-hand
  rows (0, +-30, +-60, +-90 on screen) cover it; the game mirrors them for the left half, which
  gives the twelve facings. Add nothing else.
- **Stationary (coned):** the gun is fixed to a tripod or mount, placed facing one way, and only
  swivels inside a cone (`_coneDegreeSize` + `_directionFacing` in `MountedWeaponRegistry.ts`). It
  needs one row per traverse step across the **whole cone**, so a wider cone means more rows (the
  M1919: 120 degree cone = 11 rows, -75..+75 on the tripod). Build it from `scripts/sentry-weapons/`,
  not here. The map generator (`tools/v2-map-generator`) must also list it under `CONFIG.mountedWeapons.coned` so
  placements get a `facing`.

Which one a new weapon is is a design call (does the gunner pivot the whole mount, or only the
barrel on a fixed post?). If it isn't clear from the request, ask the human.

## Scripts (run from the generator root)

```bash
.venv/bin/python scripts/mounted-weapons/make-sheets.py   [mounted-<name> ...]  # game sheets -> output/<name>/game/
.venv/bin/python scripts/mounted-weapons/make-previews.py [mounted-<name> ...]  # previews with the player
.venv/bin/python -m spritegen preview models/<name>.model                         # rest.png, model.png, turntable.gif
```

`make-sheets.py` writes the 50cal's layout: `56x56-idle-sheet.png` + `idle.json` (seven rows in one
strip, `idle_<row>_0`), `56x56-fire-sheet.png` + `fire.json` (the same frames as `fire_<row>_0`,
no flash yet) and `floor.png`. Copy `output/<name>/game/*` to
`src/assets/sprites/mounted-weapons/<name>/`.

`make-projectiles.py` draws the in-flight sprites (`ballista-bolt`, `sonic-wave`, `twin-tracer`)
straight into `src/assets/sprites/items/projectile-weapons/` (`MountedWeaponDef.tracerSprite`).
The mk19, potato cannon, recoilless and rocket pods fire the player's grenade, potato and
`rocket-tiny` rounds instead (`MountedWeaponDef.round`).

`make-previews.py` writes `output/<name>/preview/turntable-with-player.gif` and
`rest-with-player.png`, and `output/mounted-weapons/lineup.png` + `lineup-with-player.gif`.

## Layout rules they share

- Player scale (10.2 px/m), `stylize: 1.3`, 56x56 frame anchored at [28, 38.5], exactly like
  the 50cal, so a player frame pasted at (12, 12) stands on the turret axis.
- The gunner stands on a round `deck` (group `floor`); nothing else is within ~0.25 m of the
  axis below head height. Mass and base legs sit forward of the axis or to the sides, because
  the game draws the gun over the player when it points toward the camera. The recoilless is
  the one exception: its tube runs behind the axis, offset to the gunner's right.
- The `floor` group is left out of the gun sheets and shipped as `floor.png`, which the game
  draws on the ground layer (`MountedWeaponDef.floor`), so the deck never covers the gunner's
  boots. The previews composite it the same way.

## Fire animations (muzzle flash, smoke puff, sonic ring)

Each model draws its own `fire` effect as 3D parts, so it turns with the gun:

- The effect parts ride on their own bone (e.g. `flash`, pivot at the muzzle) with rest `scale: 0.001`,
  so idle, `rest.png`, the turntable and the idle sheet never show them.
- A `fire` animation (`loop: false`, a few frames) grows them with the bone's `scale` channel, e.g.
  `flash.scale: "seq(f, [1000, 1300, 700, 1])"` (1000 = authored size), plus `tx` for drift.
- Colours: `flash_white` / `flash_orange` flat colours with a high `priority` for flashes; light
  greys (`dummy_pale` / `dummy_grey` ramps) for smoke.
- Only the effect at the muzzle - no projectile, no smoke trail.

```bash
.venv/bin/python scripts/mounted-weapons/make-fire-previews.py mounted-<name>   # fire-with-player.gif/.png, fire_strip.png
.venv/bin/python scripts/mounted-weapons/make-sheets.py mounted-<name>          # fire sheet = 7 rows x n frames, fire_<row>_<n>
```

## The tank (turret on a hull)

`mounted-tank-turret.model` (+ `-tan`, materials only via `include:`) is a broken-down battle tank's
turret; `tank-hull.model` (+ `-tan`) is its hull. Both share a 128x104 frame anchored at [64, 58.5] on the turret axis, so the hull still and the
turret line up placed at the same point. The game draws the hull as a still (`MountedWeaponDef.hull`)
and hides the gunner; the hatch says whether it's manned: `idle` has it open, `manned` and `fire` shut.

```bash
.venv/bin/python scripts/mounted-weapons/make-sheets.py mounted-tank-turret mounted-tank-turret-tan  # + 128x104-manned-sheet / manned.json
.venv/bin/python scripts/mounted-weapons/make-tank.py tank          # hull-*.png + static-*.png -> output/tank-hull[-tan]/game/,
                                                                    # rest-on-hull.png, turntable-on-hull-*.gif
.venv/bin/python scripts/mounted-weapons/make-tank.py tank --fire   # fire-on-hull.gif, fire_strip.png
```

Copy `output/mounted-tank-turret/game/*` and `output/tank-hull/game/*` to
`src/assets/sprites/mounted-weapons/mounted-tank-olive/` (the `-tan` pair to `mounted-tank-tan/`).
The hull is rendered at yaw 0 (east-west) and -90 (north-south); the barrel reaches past the
renderer's default ray start, hence `render.reach: 6` in both models.

## The humvee (turret on a hull, gunner showing)

`mounted-humvee-turret.model` (+ `-tan`) is an M2 .50 cal behind a three-panel shield, open at the back;
`humvee-hull.model` (+ `-tan`) is a kitted, rusted hard-top humvee with a roof hatch. Same scheme as the
tank (`VEHICLES` in `make-tank.py`), but in a 96x80 frame anchored at [48, 48.5], and the gunner is
**not** hidden: the previews lift the player 10 px to the roof, crop the bottom 6 px (measured up from
the feet), and draw them over the hull and over or under the turret in `make-previews.py`'s order.
In game that is `gunnerLift: 10` plus `gunnerCropBottom: 6`, which sorts the gunner between hull and
turret. Copy `output/mounted-humvee-turret/game/*` and `output/humvee-hull/game/hull-*.png` to
`src/assets/sprites/mounted-weapons/mounted-humvee-olive/` (the `-tan` pair to `mounted-humvee-tan/`).

```bash
.venv/bin/python scripts/mounted-weapons/make-sheets.py mounted-humvee-turret mounted-humvee-turret-tan
.venv/bin/python scripts/mounted-weapons/make-tank.py humvee          # hull-*.png + static-*.png -> output/humvee-hull[-tan]/game/,
                                                                      # rest-on-hull.png, turntable-on-hull-*.gif (with the gunner)
.venv/bin/python scripts/mounted-weapons/make-tank.py humvee --fire   # fire-on-hull.gif, fire_strip.png
```

`static-{horizontal,vertical}.png` (the tank's too) is the vehicle as a non-mountable decor prop: hull and
turret flattened into one still, gun along the nose, nobody aboard. The map places them as object tiles:
copy them to `tools/object-tile-generator/models/military/sprites/` as
`<tank|humvee>-<olive|tan>-static-<horizontal|vertical>.png` and rebuild the `military` sheet (its
`sprite` objects, see that tool's README).
