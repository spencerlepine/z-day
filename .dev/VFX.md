# Task: build a VFX sprite-sheet generator and generate the first twelve effects

## Goal

Z-Day (2D top-down zombie survival RPG, PixiJS, 16×16 tiles) needs small visual effects:
smoke, fire, explosions and so on. Real-time particle systems cost too much CPU, so every effect
will be a **pre-rendered, frame-by-frame sprite sheet**. At runtime that costs the same as any
other animated sprite.

Nobody is going to draw these by hand. Build a tool, **`tools/vfx-animation-generator/`**, by
forking `tools/sprite-generator/`. It models each effect as simple 3D shapes (puffs, flames,
debris) whose positions, sizes and colours change over time. Then it renders those shapes
through the same pixel-art pipeline into a sprite sheet.

**How the game will use them (later).** There are two kinds of effect, and none of them has a
hitbox. Gameplay (damage, slowing, burning) always belongs to some other entity.

- **A. World effects (#1–#9):** a **static world object**. It is placed at a fixed spot on the
  map, plays its animation there, and does not block, collide with or damage anything. The
  sprite never moves, so all motion has to happen inside the frame. Anchor every effect on the
  ground: its base, or where the smoke comes from, sits at the same pixel in every frame.
- **B. Trail particles (#10–#12):** a tiny **one-shot** sprite. A weapon will fire a real
  projectile entity (a rocket, a flame jet, an extinguisher spray), and while that entity flies,
  the game drops one particle at its current position every few pixels or milliseconds. Each
  particle plays its sheet once and is then removed, so a line of them makes up the trail. The
  game moves or drifts the particle sprite, so the sheet only animates the particle's
  **lifetime**: it appears, shrinks, breaks up and is gone. Anchor it at the frame **centre**,
  because it floats in the air. The fade is baked into the frames: the puff shrinks and loses
  pixels until the last frame is empty. Do not rely on an alpha ramp; the game can tween alpha
  on top later if it needs to. Hundreds of these may be on screen at once, so keep them small.

**Scope:** this task covers only the art and the tool. **Do not wire anything into the game.**
Do not edit `src/` and do not copy sheets into `src/assets/` (see *Constraints*).
The three weapons (Rocket Launcher, Flamethrower, Fire Extinguisher) are inert items in
`ItemRegistry.ts`. Building their projectiles, the particle emitter and the slow effect is a
separate later task, so don't start it here.

## Read first

1. **`.dev/GAME-THEME.md`: the art direction. Every effect must fit it.** In short: 1990s
   post-apocalyptic survival horror, gritty urban decay, gothic tone, rain, a dark and grey
   world set on a military base, in a forest and underground. The art is 3/4 top-down
   (oblique) 16-bit pixel art in the style of *A Link to the Past* and *Stardew Valley*, with a
   limited, muted palette, thick outlines, flat cel shading and no gradients. Smoke should look
   sooty and heavy, fire dirty orange and not cartoon-bright, and gas sickly.
2. `CLAUDE.md` (repo root): the asset naming conventions and the build gates.
3. `tools/sprite-generator/README.md` **in full** and `tools/sprite-generator/CLAUDE.md`. These
   cover the SDF/ray-march renderer, the `.model` YAML format, expressions, render settings,
   the output format, the art style and the readability rules.
4. `tools/sprite-generator/spritegen/*.py` (about 1,200 lines) and
   `tools/sprite-generator/palettes/apocalypse.yaml`.
5. `tools/sprite-generator/models/mounted-50cal.model`. It is a prop with a `fire` muzzle-flash
   animation, and its `flash_white` / `flash_orange` palette entries are the closest existing
   thing to a VFX.
6. `src/systems/render/AnimationSystem.ts`: only for how the game parses atlas frame names.

**Ignore the existing effects in `src/assets/sprites/effects/`** (`explosion`, `fire`, `dust`,
`blood`). They are throwaway demo art drawn flat, without the 3/4 perspective. Don't use them
as a reference for style, size or timing. The new sheets replace them from scratch.

## The effects to generate

The game's tiles are 16×16. Each effect should fit in **one tile, or slightly more**, so it
can be drawn in a single tile without being layered against walls and objects. Tall effects
(smoke columns, steam) stay one tile wide and extend upward. The sizes below are targets. You
may change a size by a few px if the art needs it, but give the reason in your report.

| # | effect id | frame (w×h) | loop | notes |
|---|---|---|---|---|
| 1 | `steam` | 16×32 | yes | thin white-grey wisps rising off water or a vent and fading out at the top |
| 2 | `fog` | 16×16 | yes | **must tile seamlessly** in x and y (wrap the puffs across the frame edges), and the last frame must loop back to the first. Low contrast, slow drift |
| 3 | `smoke` | 16×16 (up to 24×24) | yes | a smoke-grenade cloud: a cluster of grey puffs that roll and billow in place |
| 4 | `tear-gas` | 16×16 (up to 24×24) | yes | the same kind of cloud as `smoke`, in a sickly pale yellow-green so the two are told apart by colour |
| 5 | `smolder-small` | 16×16 | yes | a low smouldering fire (embers, small flames) with a short smoke wisp |
| 6 | `smolder-tall` | 16×32 | yes | the same fire with a taller smoke column (variation 2 of #5) |
| 7 | `grenade-explosion` | 20×20 | no | flash, fireball, smoke, dissipate. The last frame is empty |
| 8 | `molotov-fire` | 18×18 | yes | burning liquid spread on the ground, about one tile, licking flames |
| 9 | `rocket-explosion` | 24×24 | no | a rocket-launcher impact, bigger and more violent than #7, with debris/dirt kick-up. The last frame is empty |

**B. Trail particles:** all of them are one-shot, play 4–8 frames and end on an empty frame.
They are radially symmetric so the game never has to rotate them. Each sheet holds **3
variants**, one row each, named `<effect>_<variant>_<i>` (for example `rocket-smoke_0_3`; the
game picks one at random). This uses the same `<name>_<row>_<i>` scheme as the existing
`explosion_0_0`.

| # | effect id | frame (w×h) | for weapon | notes |
|---|---|---|---|---|
| 10 | `rocket-smoke` | 8×8 | Rocket Launcher | grey exhaust puff, a bright hot core for 1 frame at most, then it grows slightly, greys out and breaks up into nothing. It must read as a continuous smoke line when dropped every ~4 px |
| 11 | `flame-particle` | 12×12 | Flamethrower | a fire blob: a hot yellow-white core turns orange, then dark red, then a wisp of dark smoke, then nothing. Hundreds of these in a stream are the flame jet, so a single one must not look like a finished fireball |
| 12 | `extinguisher-puff` | 12×12 | Fire Extinguisher | a dense off-white CO₂/powder puff (palette whites, not pure white) that billows out wider and thinner, then disperses. Many of them overlapping make a cone of spray |

You choose the frame counts and fps. Guideline for A: 6–12 frames per sheet, fps between 8 and 12,
and seamless loops for looping effects. Record each sheet's fps and loop in its JSON `meta`.

## How to build the tool

1. **Fork:** copy `tools/sprite-generator/` to `tools/vfx-animation-generator/`. Leave out its
   `models/` and `output/` contents. Rename the package if that makes things clearer. Keep
   `palettes/` in sync with the original by copying it; add new ramps in the fork's palette.
2. **Engine changes the effects need.** These are likely; decide yourself and document each
   one in the fork's README:
   - **Non-directional output.** Effects have no facing, so drop the down/right/up and
     mirroring logic. A world effect is one row named `<effect>_<i>`. A trail particle is one
     row per seeded variant, named `<effect>_<variant>_<i>`. `AnimationSystem` gets the anim
     name by removing the trailing `_N` from the frame key.
   - **Particles as data.** Smoke and fire are many small puffs. Add a way to declare N
     particles from a seed, each with its own spawn time, lifetime, velocity, growth and
     colour-over-life, so that a model does not list 40 ellipsoids by hand. The result must
     stay deterministic: the same file gives the same pixels.
   - **Emissive / unlit materials.** Fire, flash and embers should not be shaded by N·L.
   - **Per-effect outline choice.** Gas and fog usually look better with no outline. Choose
     per effect and justify it.
   - **Tileable rendering** for `fog`: wrap the domain so that the edges match.
   - **No frame-edge warnings except where intended.** `fog` touches the edges on purpose,
     so let a model opt out of that check.
3. **Style rules.** These are the house rules from the sprite-generator README:
   - Keep the shared camera (`elevation: 35`), so effects sit in the same 3/4 view as the
     characters.
   - Colours come only from the palette. Flat cel bands, no gradients or dithering.
   - The pixel art should be hard-edged. If gas or fog really needs translucency, limit it to
     **at most 2 fixed alpha levels**, explain why in the README, and keep everything else
     opaque.
   - Muted, gritty, 1990s post-apocalyptic palette. Fire and explosions may be the brightest
     things on screen, but never pure white (use `flash_white` and similar colours).
4. **One `.model` file per effect** in `tools/vfx-animation-generator/models/`, named after
   the effect id.
5. **Rewrite the README** for the new tool: what it is, a quick start, how to make a new
   effect, the model-file reference for every key you added, the output format, and a table of
   the effects (size, frames, fps, loop). Add a short `CLAUDE.md` pointer like the
   sprite-generator's.

## Output

The sheets go in `tools/vfx-animation-generator/output/<effect>/` and nowhere else:

```
output/<effect>/<W>x<H>-<effect>-sheet.png   RGBA, transparent background, real cell size in the name
output/<effect>/<effect>.json                Pixi atlas: frames, animations, meta {image, size, scale, fps, loop}
output/<effect>/preview/                     animated GIF + enlarged strip PNG for human review
```

(File naming follows the repo's CLAUDE.md: the sheet's name starts with the cell size, and the
atlas is named for the animation. The cell size in the name must be the actual cell size; do
not copy sprite-generator's fixed `16x16` label.)

## Constraints

- **Do not write to `src/assets/`.** `src/__tests__/assetUsage.test.ts` fails
  `npm run build` on any file under `src/assets/` that nothing references. These sheets are
  not wired in yet, so they stay under `tools/`. Moving them into `src/assets/sprites/vfx/` is
  part of a later wiring task.
- Do not modify `tools/sprite-generator/` (it is the source of the fork, and its outputs ship).
- Do not touch `src/`, the maps, or the other tools.
- Python dependencies stay at numpy, pillow and pyyaml.
- **Git: you may stage (`git add`) your new files, but never commit, amend, stash or push.**
  The working tree already holds the human's unrelated uncommitted changes (maps, tools,
  `.dev/`). Stage only paths under `tools/vfx-animation-generator/`, by explicit path, never
  `git add -A` or `git add .`.

## Process

Look at every image you produce. Work on one effect at a time:

1. Draft the model and render a strip. Open it at 1× and at an enlarged zoom. Judge it at 1×,
   because that is what players see.
2. Check that it reads as the intended effect at 16 px, that looping effects loop with no
   visible pop, and that `fog` tiles with no seam. To check the seam, compose a 3×3 tiling of a
   frame and look at it.
3. Iterate until it reads, then do the next effect.

Start with `smoke`, because its particle system is the base most other effects build on. Then
do the fire effects (#5, #6, #8), the explosions (#7, #9), then `steam`, `tear-gas` and `fog`,
and finally the three trail particles (#10–#12), which reuse the smoke and fire particle work
at a smaller size.

## Done when

- [ ] `tools/vfx-animation-generator/` exists with the engine, palette, README, CLAUDE.md and
      twelve `.model` files.
- [ ] One command builds all twelve effects. It is deterministic and gives no unexpected
      warnings.
- [ ] Each `output/<effect>/` has its sheet PNG, atlas JSON and previews. Frame sizes match the
      table, or the deviation is explained.
- [ ] `fog` tiles seamlessly; looping sheets loop cleanly; one-shot explosions and every
      trail-particle variant end on an empty frame.
- [ ] A preview for each trail particle shows ~10 instances dropped along a line, staggered in
      time, so a human can judge it as a trail and not as a single puff.
- [ ] `git status` shows no changes under `src/` or `tools/sprite-generator/`.
- [ ] Your work is staged (only `tools/vfx-animation-generator/`) and not committed.

## Report back

When you finish, reply with:

1. The command to rebuild everything.
2. A table: effect, frame size, frame count, fps, loop, outline yes/no, and any deviation
   from the targets with the reason.
3. The engine changes you made to the fork, one line each.
4. The paths to the preview GIFs, so the human can review them.
5. Any effect you think still doesn't read well at 1×, and what you would try next.
