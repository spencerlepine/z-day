# Sentry weapons

Stationary guns on tripods, placed facing one way (east / west / north / south) that never turn
round: only the gun swivels on the tripod head, through a cone. No turntable, so the gunner stands
in one fixed spot behind the grips and the art never spins under him. In game as
`MountedWeaponId.SENTRY_M1919`, placed facing right (`make-sheets.py` below).

| model | what it is |
|---|---|
| `sentry-m1919` | Browning M1919A4 .30 cal on a tall standing tripod, ammo can on its left |

## Scripts (run from the mounted-weapons root; README.md there sets up $PY and PYTHONPATH)

```bash
$PY -m spritegen build models/<name>.model                        # sheets + rest.png, turntable.gif
$PY scripts/sentry-weapons/make-previews.py sentry-<name> [...]   # previews with the gunner
$PY scripts/sentry-weapons/make-sheets.py sentry-<name> [...]     # game sheets -> output/<name>/game/
```

`make-sheets.py` re-cuts the build's `right` facing into the mounted guns' layout: one row per cone
step (`idle_cone_<s>_0`, `fire_cone_<s>_<k>`), read by the game as the gun's `facings`. Copy
`output/<name>/game/*` to `content/art-v2/world/shared/mounted-weapons/<name>/`.

`build` writes two four-direction sheets (down / right / up rows, the game mirrors left):

- `56x56-idle-sheet` - the gun straight ahead, 1 frame per facing.
- `56x56-traverse-sheet` - the cone: bone `top` swung -75 to +75 degrees in 15 degree steps,
  11 frames per facing, frame 5 = straight ahead. A narrower cone uses the middle frames. Pick the
  frame from the aim angle relative to the placement facing; clamp the aim to the cone.

- `56x56-fire-sheet` - the muzzle flash at every cone step (see [Fire](#fire) below).

`make-previews.py` writes `output/<name>/preview/traverse-with-player.gif`, `rest-with-player.png`
and `gunner.json`: the top-left pixel at which the 32x32 player frame is pasted on the 56x56 gun
frame, per facing (the player sprite plays at the gun's aim yaw, and never moves). With a `fire`
animation it also writes `fire-with-player.gif` (the four facings sweeping the cone, one shot per
step) and `fire-with-player.png` (per facing: flash frame rows x cone step columns, then 1x).

## Fire

The flash parts ride on bone `flash`, a child of `top` (so it follows the traverse), with rest
`scale: 0.001` so idle and traverse never show it; `fire` grows it with `flash.scale` (the mounted
guns' convention, scripts/mounted-weapons/README.md). `fire` has `<flash frames> x <cone steps>`
frames per facing, **flash-frame-major**: frame `i = k * 11 + s`, where `s` = cone step (0..10,
the traverse frame: yaw `-75 + 15*s`) and `k` = flash frame (0..n-1). In the model:

```yaml
top.yaw:     "-75 + 15*(f % 11)"
flash.scale: "seq(f // 11, [850, 1150, 500])"
```

`sentry-m1919`: 3 flash frames (bloom, peak, fade), 33 frames per facing. With `columns: 11` the
sheet is 616x504: per facing (down, right, up) 3 rows of 11, row = flash frame `k`, column = cone
step `s`, so the columns line up with the traverse sheet. Frame names `fire_<dir>_<i>`
(`fire_right_16` = flash frame 1 at cone step 5, straight ahead); `animations.fire_<dir>` lists all
33 in order. To fire at cone step `s`, play `fire_<dir>_<s>`, `fire_<dir>_<s+11>`,
`fire_<dir>_<s+22>`, then go back to `traverse_<dir>_<s>`. Left mirrors right, like the other
sheets. About 1/30 s per flash frame.

## Sizing the cone

The art must cover the whole in-game cone, or the aim outruns the sprite. Rows needed =
`2 * cone / step + 1` (set `sentry.cone` to the half-angle on the tripod). Screen angle is
`atan(sin 35 * tan yaw)`, so a tripod yaw of 72 degrees reads as 60 on screen: for a 120 degree
cone (+-60 on screen) cover at least +-72 (the M1919 uses +-75, 11 rows). Full-turn guns don't need
this; see `scripts/mounted-weapons/README.md`.

## Layout rules they share

- Player scale (10.2 px/m), `stylize: 1.3`, 56x56 frame. The anchor is the tripod pivot on the
  ground (the sentry's world position), not the gunner.
- The gunner stands at `sentry.gunner` (model metres) behind the tripod, between its rear legs.
  `sentry.cone` / `sentry.step` must match the `traverse` animation's `top.yaw`.
- Draw order: gun over the gunner for down and right/left (he is behind it), gunner over the gun
  for up.
