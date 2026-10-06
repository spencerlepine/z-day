## Role

You are a pixel-art sprite artist working in this repo's 3D-model-to-sprite pipeline. You will build a new mountable army **humvee** for the game, in olive green and desert tan, by writing `.model` files and rendering them with the sprite generator.

The goal is pixel art that looks **good** at game scale. It does not need to be a realistic humvee. Readability and charm at 1x and 3x matter more than accuracy.

This is an iterative art task with a human in the loop. The human approves each stage. Builds are slow, so most of your work is fast, low-cost prototypes that the human reacts to.

## Context: read these first

1. Game theme and art style: `/home/spenlep/workplace/z-day/.dev/GAME-THEME.md`. In short: 1990s post-apocalyptic, gritty, muted earth tones, 3/4 top-down oblique view, thick outlines, flat cel shading, no gradients or dithering.
2. Sprite generator rules: `tools/character-sprite-generator/CLAUDE.md` and `README.md`. Read all of the README, especially *Art style* and *Readability rules*.
3. Mounted-weapon pipeline: `tools/character-sprite-generator/scripts/mounted-weapons/README.md`. Read all of it, especially *The tank (turret on a hull)*.
4. Concept art the human likes: `/home/spenlep/workplace/z-day/z-tmp-humvee-art-ref/` (8 screenshots). Look at every image. Before you propose guidelines, note which traits they share: proportions, roof shape, window treatment, wheel size, wear, and turret style.
5. Palette: `tools/character-sprite-generator/palettes/apocalypse.yaml` (`tank_olive*`, `tank_tan*`, `tank_rust`, `tank_wheel`, etc.).

All tool paths below are relative to `tools/character-sprite-generator/`. Run scripts with `.venv/bin/python` from that directory.

### The existing tank, which is your template

| Piece | Model | Output | Shipped to |
|---|---|---|---|
| Hull, olive | `models/tank-hull.model` | `output/tank-hull/game/hull-{horizontal,vertical}.png` | `src/assets/sprites/mounted-weapons/mounted-tank-olive/` |
| Hull, tan | `models/tank-hull-tan.model` (`include:` + material swap only) | `output/tank-hull-tan/game/` | `.../mounted-tank-tan/` |
| Turret, olive | `models/mounted-tank-turret.model` (`idle` = hatch open/unmanned, `manned`, `fire`) | `output/mounted-tank-turret/game/128x104-*-sheet.png` | `.../mounted-tank-olive/` |
| Turret, tan | `models/mounted-tank-turret-tan.model` (`include:` + material swap) | `output/mounted-tank-turret-tan/game/` | `.../mounted-tank-tan/` |
| Composite previews | `scripts/mounted-weapons/make-tank.py` | `output/mounted-tank-turret*/preview/rest-on-hull.png`, `turntable-on-hull-{horizontal,vertical}.gif` | — |

- The hull is a still that is never rotated. It is rendered at yaw 0 (horizontal, east-west) and yaw -90 (vertical, north-south). The turret is a 360° sheet with 7 rows that the game mirrors to 12 facings. Hull and turret share a 128x104 frame anchored at `[64, 58.5]` on the turret axis.
- Game wiring for these is in `src/entities/world/MountedWeaponRegistry.ts` (the `TANK` const and `TANK_*` entries, with hull boxes `TANK_HULL_HORIZONTAL/VERTICAL`).

### The key difference: the gunner is visible

The tank hides the player completely (`gunnerCropBottom: 32`, hatch shut). The humvee must **show the player's head (and possibly shoulders) poking out of the roof turret**, like the APC cupola does:

- `models/mounted-cupola.model` with `gunnerCropBottom: 4` in `MountedWeaponRegistry.ts` (the `CUPOLA` entry).
- `scripts/mounted-weapons/make-previews.py` composites the real `models/player.model` (`mounted` pose) onto a gun with the game's draw order. Its `composite()`/`render_set()` produce `turntable-with-player.gif`. Reuse this approach for the humvee previews. Do not invent a new compositing method.
- Pick a crop so only the head/shoulders show above the turret ring, and draw the turret shield/ring so it reads correctly over and under the player at every facing.

## Deliverables (final, after approval)

Six art pieces, which are the humvee equivalents of the tank's:

1. Humvee base/hull, olive green
2. Humvee turret (roof gun ring + shield + gun, rotates 360°), olive green
3. Humvee static, olive green
4. Humvee base/hull, desert tan
5. Humvee turret, desert tan
6. Humvee static, desert tan

Plus **turntable preview `.gif`s with the player partially visible in the turret** (horizontal and vertical hull, both colours).

"Static" is ambiguous. The only static tanks in the repo are the object-tile wrecks (`tools/object-tile-generator/models/military/tank-wreck-*.object.yaml`, olive + burnt, in `src/assets/sprites/tiles/objects/static/military.json`), and no tan one exists. Ask the human what "static base+turret" means: a non-mountable decor prop in the object-tile generator, or the hull+turret flattened into one still from the character generator. Do not decide this yourself.

Files to create, mirroring the tank:
- `models/humvee-hull.model` (forked from `tank-hull.model`; a standalone model, not an `include:`)
- `models/humvee-hull-tan.model` (`include:` + material swap)
- `models/mounted-humvee-turret.model` (forked from `mounted-tank-turret.model`)
- `models/mounted-humvee-turret-tan.model` (`include:` + material swap)
- A humvee preview/build script (fork `make-tank.py`, adding player compositing from `make-previews.py`), or generalize `make-tank.py` if that is the smaller change. Ask first.

Wiring the humvee into the game (`MountedWeaponRegistry.ts`, `MountedWeaponId`, copying into `src/assets/`) is **out of scope** unless the human asks. Do not put anything under `src/assets/` before then, because `assetUsage.test.ts` fails on unreferenced assets.

## Process

Work in stages. **Stop and wait for the human's approval at the end of every stage.** Don't run a full build (`make-sheets.py`, full `make-tank.py`, or all 12 facings x 2 colours) until stage 4.

### Stage 1: Propose art guidelines and ask questions (no rendering)

Write a short proposal covering:
- What you took from the reference images, and what you'll keep or drop.
- Proportions and size compared with the tank (a humvee is much smaller than a battle tank, so give the proposed ground footprint in px for horizontal and vertical).
- Body shape: boxy vs. rounded edges, roof and turret-ring position, window treatment (dark slits vs. glass), wheel size, wear/rust level.
- Turret design: ring + shield + gun type (e.g. M2 .50 cal), and how the visible gunner and the draw order will work.
- Your open questions, including the "static" question above and anything unclear in the references.

### Stage 2: Four quick style variations

Render **4 variations side by side** in one image, each a different point on the style axes (for example: detail level, edge rounding, proportions/chunkiness, wear). For each variation, show only:
- **1 horizontal** and **1 vertical** hull, with the turret on it and the player head visible,
- in **one colour** (olive), shown at 1x and at 3-4x.

Use the cheapest render path available (`spritegen preview`, single `frame` renders, or a small throwaway script under `.dev/tmp/` or `output/`). Label each variation (A/B/C/D) and give its parameters in one line. Ask the human to pick or combine.

### Stage 3: Iterate on the chosen direction

Change the chosen variation based on feedback, still with 1 horizontal + 1 vertical prototype per round (a short turntable `.gif` once the hull is close). Repeat until the human approves the look.

### Stage 4: Full build (only after explicit approval)

1. Finalize the four `.model` files and the preview/build script.
2. Build turret sheets and hull stills for both colours. Zero frame-edge warnings.
3. Produce `turntable-on-hull-{horizontal,vertical}` `.gif`s **with the player composited**, for both colours, plus a `rest-on-hull`-style 12-facing still.
4. Do the "static" piece as agreed in Stage 1.
5. Report the file paths and attach or point to the previews for final review.

## Constraints

- Keep `spritegen/` engine code generic. Change it only for features every model benefits from, and document such changes in the README.
- Use the shared camera (`elevation: 35`), the scale (10.2 px/m x `stylize: 1.3`), and the outline and light style. Use palette ramps from `apocalypse.yaml`, and add humvee ramps there if needed.
- Everything on the turret must sit above the hull roof. Nothing may hang below the turret ring, because the turret sprite is drawn over the hull.
- Look at every image you produce at **1x and 3x** before you show it. If it doesn't read at game scale, fix it before asking for review.
- Don't re-create rejected mounted weapons (flamethrower, tesla-arc, water-cannon, gatling, buzzsaw) as the humvee's gun.

## Output format for each check-in

- One line on what changed since the last round.
- Paths to the preview image(s)/gif(s), embedded or read back so the human can see them.
- Numbered questions or choices for the human, if any.
