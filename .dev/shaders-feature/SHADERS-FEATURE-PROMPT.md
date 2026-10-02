# Task: Lightweight Lighting & Weather — Feasibility, Mockups, Design Doc

## Role

You are a graphics-minded game engineer doing a **feasibility study and design spike** on a
browser game. This run you **research, prototype and write a design**. You do not ship the
feature. A *different* agent with no memory of this run will implement it from the design doc
you write in Phase 3.

## Background (in the owner's words, tidied up)

> I'd like to add lighting to the game, starting with the bare minimum. The first idea is a
> day/night cycle or a rain mood: an overlay across the whole game screen that barely changes
> the sprites. The second is ambient lighting across the map: some areas a bit brighter or
> darker than others, like the inside of a building versus an open path or field. It should
> be subtle and make the game look more polished. It is **not** dynamic lights from lamps or
> fires, and it is **not** shadows cast by enemies, the player or walls. Those are too
> advanced for now.
>
> Memory use is already fairly high, so I don't know how much budget I have. I need to know
> whether this is technically possible without blowing memory. Ideally it's scoped,
> decoupled code I can turn on and off. The screen-wide overlay (time of day, rain) probably
> decouples easily. Shading the map itself is probably harder.

The game has **no** day/night, time-of-day, or weather logic today. Brainstorm how to add it.

## Read first

1. `CLAUDE.md` at the repo root. This is the architecture map. The parts that matter most
   here are: the **`systems/` dependency ladder** (`render/`, `world/` and `audio/` are leaves
   that import no siblings), the **layering convention** (tuning in `entities/`, per-frame
   PixiJS code in `systems/`), the **five map layers** contract, and the build rules: dead
   code fails `tsc`, and unreferenced files in `src/assets/` fail `assetUsage.test.ts`.
2. The render pipeline:
   - `src/systems/render/RenderSystem.ts`: PixiJS **v8** `Application`, WebGL,
     `resolution: 1`, `antialias: false`, pixelated canvas.
   - `src/index.ts`, around lines 239–292: the scene graph. `worldContainer` (scaled by
     `viewport.scale`) holds `groundLayer`, `decorationsLayer`, `effectsLayer` and
     `wallLayer`. `entityLayer` and `tooltipLayer` are siblings on the **stage**, and they
     copy the camera transform by hand. Any overlay or filter has to account for this split.
   - `src/systems/world/TileCullingSystem.ts`: only tiles inside the view are drawn, pulled
     from a sprite pool. Which layer goes to which container.
   - `src/systems/render/ViewportSystem.ts`, `src/components/Camera.ts`: zoom and camera.
   - `src/systems/world/MapSystem.ts`: `MapChunk`, including the `indoor` flag (rooms are
     `*_room` maps) and the layer data you could derive a light map from.
3. `tools/play-tester/README.md` covers the Puppeteer harness. **Keyboard input only, never
   click.** `tools/play-tester/perfmeasure.mjs` is the existing heap and frame-time harness.
   Use it for your memory and FPS baseline.
4. `.dev/TASK-PREFORMANCE-AUDIT-TASK.md` defines the frame-budget thresholds (60 FPS locked,
   logic under 4 ms, p95 under 20 ms). Judge "won't blow the budget" against those numbers.
5. The reference images in this folder (described below).

### Reference images (`.dev/shaders-feature/`)

All six are from *Core Keeper*, a top-down pixel-art game. What to take from them:

| File | What it shows |
|---|---|
| `shader-ref-1.jpeg` | Dark ambient level with a heavy **vignette**. The playable area is lit and everything else falls off to near-black. |
| `shader-ref-2.jpeg` | Wide base shot. Soft diagonal **god-ray light shafts** over the whole scene, darker edges, warm interiors against cool water. |
| `shader-ref-3.webp` | Night-time base. Cool blue **ambient tint** outdoors, warm amber pools indoors. |
| `shader-ref-4.webp` | Forest and water. Faint light shafts, a **deep blue tint on water**, warmer ground. |
| `shader-ref-5.webp` | Interior room. Warm, saturated **bloom-ish glow** inside, darker corridors around it. |
| `shader-ref-6.webp` | Rooms tinted by **per-area color** (pink, blue, green), with a dark border around buildings. |

What's in scope is the **global mood**: tint, vignette, light shafts, rain, and per-area
brightness or color. The individual torch glows in the references are explicitly out of
scope (see Non-goals).

## Constraints

- **Toggleable and decoupled.** There should be one switch, a runtime setting in the same
  style as the debug overlay toggle in `src/constants.ts`. With it off, the game must render
  and perform exactly as it does today. Nothing outside the new module should need to know
  lighting exists, apart from one wiring point in `index.ts`.
- **Respect the ladder.** Put new per-frame rendering code where `CLAUDE.md` says it belongs,
  and say in the design which folder each piece goes in and why. Tuning values (colors, cycle
  length, intensities) go in a data/config module, not inline.
- **Memory and frame cost are first-class.** Measure them; don't estimate. Prefer approaches
  with constant cost: a full-screen filter, one small light-map texture per map, pooled rain
  particles. Avoid approaches that scale with the number of tiles or entities. A full-res
  render texture per layer is very likely too expensive. If you propose one anyway, justify
  it with numbers.
- **Pixel art must stay crisp.** Don't introduce blur on sprites, sub-pixel shimmer, or
  filtering artifacts. The DOM HUD sits outside Pixi, so it stays unaffected automatically.
  Keep it that way.
- **Persistence:** time of day may persist or may be transient. Pick one and justify it. If
  it persists, it must follow the `gameStore` rules: a default in `DEFAULT_GAME_STATE`, reset
  in `clearSave()`, and no per-frame writes.

## Non-goals

- Dynamic point lights from lamps, torches, fires or muzzle flashes
- Shadows cast by the player, enemies, walls or objects
- Normal maps, or any change to existing sprite art
- Gameplay effects of night or rain (visibility, spawn rates). You may *note* them as
  future hooks, but don't design them.

## Phases

### Phase 1: Research and feasibility

Answer these, citing `file:line` evidence:

1. **Baseline cost.** Run `perfmeasure.mjs` (headed, as its comments require) and record JS
   heap, FPS and frame-time p95 for normal gameplay. If you can, also record GPU texture
   memory. This is the "memory is already high" number. Note what is actually using it, if
   that's visible.
2. **Options.** Evaluate at least these, each with an estimated memory cost (texture sizes ×
   4 bytes, filter render targets), an estimated per-frame cost, how cleanly it toggles, and
   where it would hook into the scene graph:
   - **A.** A screen-space tint/vignette overlay, i.e. a single multiply- or color-blended
     `Graphics`/`Sprite`. Time of day becomes a color curve.
   - **B.** A custom PixiJS v8 `Filter` (GLSL) on the world container or stage: color
     grading, vignette, animated light shafts.
   - **C.** A per-map **light map**: a low-res texture (one texel per tile, or smaller)
     generated from map data on map load, using indoor/outdoor, water, and building
     footprints. It is stretched over the world with nearest or linear sampling and blended.
     This is the "brighter in buildings and paths, darker in fields" feature.
   - **D.** Rain: pooled particle sprites, or a scrolling tiled texture, plus an optional
     darkening tint.
   Handle the `worldContainer` vs. stage-level `entityLayer` split explicitly. A filter on
   `worldContainer` alone would miss entities.
3. **Verdict.** Is each option feasible within the budget? Which do you recommend, and in
   what order should they be built?

**Write the findings to `.dev/shaders-feature/RESEARCH.md`.**

### Phase 2: Proof-of-concept screenshots

Produce mockups of the real game so the owner can choose the styles they like.

- **Render them from the running game, not with AI image generation.** Start `npm run dev`
  and use a throwaway Puppeteer script based on `tools/play-tester/` to enter gameplay. Then
  inject the effect at runtime through `page.evaluate`, or through a temporary, uncommitted
  hack in the source. Revert any source hack before you finish.
- Capture the **same scene** for each variant so they can be compared side by side. Use one
  outdoor overworld view that includes water and a building, plus one indoor room.
- Make **3–5 distinct variants**, for example: subtle daytime grade + vignette · dusk/warm ·
  night/cool blue with brighter building interiors (light map) · overcast rain · light shafts
  (ref 2). Include an **"off" baseline** shot.
- Save them as `.dev/shaders-feature/poc/<nn>-<variant>.png`. **Never** save them under
  `src/assets/`, because the asset-usage test would fail the build.
- Add `.dev/shaders-feature/poc/README.md`, with one line per image covering what the effect
  is, which option (A–D) it uses, and its measured or estimated cost.

**Then STOP.** Reply with the list of variants and their costs, and ask the owner which styles
to keep. Do not start Phase 3 until they answer.

### Phase 3: Design doc (only after the owner approves styles)

Write `.dev/shaders-feature/DESIGN.md`, a one-pager that an implementer with **no access to
this conversation, `RESEARCH.md`, or the mockups** can build from. It must include:

1. **Goal and non-goals**, one short paragraph each.
2. **Chosen approach**, limited to the approved styles, with the scene-graph insertion point
   (`file:line`) and a small diagram of the container order before and after.
3. **Files to create or modify**, with their ladder placement, and the public API of the new
   module (`init`, `setMap`, `update(dt)`, `setEnabled`, and so on).
4. **Data and tuning**: the config shape, the time-of-day curve, how the light map is derived
   from map data, and whether time of day persists.
5. **The toggle**: where it lives, what the default is, and what "off" guarantees.
6. **Budget**: the baseline numbers from Phase 1 and the measured or expected delta, with
   pass/fail thresholds the implementer must re-verify.
7. **Verification steps**: `npm run build` passes (it runs tsc and the full test suite),
   screenshots that match the approved mockups, and a `perfmeasure.mjs` run with the feature
   on and off.
8. **Risks and open questions.**

Keep it to roughly one page (≈ 400–700 words plus the diagram and tables).

## Deliverables checklist

- [ ] `.dev/shaders-feature/RESEARCH.md` (Phase 1)
- [ ] `.dev/shaders-feature/poc/*.png` + `poc/README.md` (Phase 2), then **stop and ask**
- [ ] `.dev/shaders-feature/DESIGN.md` (Phase 3, after approval)
- [ ] The working tree is clean apart from `.dev/shaders-feature/`: no leftover source hacks,
      and `DEBUG_MODE` is back to `false`
