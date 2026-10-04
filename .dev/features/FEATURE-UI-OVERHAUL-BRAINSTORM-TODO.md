# Feature: UI Theme Overhaul (menus, screens, overlays)

## Status tracker (this file is the task's memory)

This task runs over multiple sessions, and this file is the only state that carries between
them. Keep it current.

| Phase | Status |
|---|---|
| Phase 1: Theme mockups | [IN-PROGRESS] |
| Phase 2a: Technical design doc | [TODO] |
| Phase 2b: Implementation | [TODO] |
| Phase 3: AGENTS.md guardrails | [TODO] |

Statuses are `[TODO]`, `[IN-PROGRESS]` and `[DONE]`. Mark a phase `[DONE]` only when the human
has signed off at its STOP checkpoint.

**Session protocol:**

1. **Start:** read this whole file, including the session log. Resume the first phase that isn't
   `[DONE]`. Don't redo finished work. Check the artifacts the log points to.
2. **Begin a phase:** set it to `[IN-PROGRESS]` in the tracker *and* in that phase's heading.
3. **While working:** after each meaningful step, append a dated entry to the session log. Say
   what was done, which artifacts were produced (with paths) and what comes next.
4. **Human decisions:** record every decision the human makes at a checkpoint (chosen variant,
   design approval, change requests) under "Decisions", word for word where possible.
5. **End:** a session should end with its phase either `[DONE]` or untouched. If it has to stop
   mid-phase, leave the phase `[IN-PROGRESS]` and write a log entry that a fresh agent can resume
   from without any other context. List completed sub-steps, the exact next step, and any
   open questions.

### Decisions

- 2026-10-03: "Don't worry about cut-scenes, that's out of scope." — CutsceneOverlay chrome dropped from scope.

### Session log

Append entries as `- YYYY-MM-DD: <what was done> · artifacts: <paths> · next: <step>`.

- 2026-10-03: Phase 1 started. Read required material + 7 concept images. Captured 16 "before" shots at 1280×720 from the dev server (cutscene excluded — human: "Don't worry about cut-scenes, that's out of scope"). Built shared mockup scaffold: identical markup for all variants, only `<slug>/theme.css` (+ optional `theme.js`/`assets/`) differ. Tooling needs `npm install` in `tools/browser-play-tester` and runs headless-shell Chrome (full Chrome fails on this host: libcups symbol). · artifacts: `.dev/ui-mockups/before/*.png`, `.dev/ui-mockups/_shared/{base.css,scale.js}`, `.dev/ui-mockups/_tools/{shoot-before,build-pages,shoot-mockups,contact}.mjs` · next: build 5 variants (field-terminal, salvage-plate, ordnance-brass, bunker-grime, iron-gothic), shoot them, build gallery `index.html`.
- 2026-10-03: Built and shot all 5 variants (each has `README.md` with technique/risks): A field-terminal (CSS-only, S), B salvage-plate (9-slice PNG border-image, M), C ordnance-brass (JS per-element SVG, L), D bunker-grime (stepped clip-path + tiled texture PNGs, M), E iron-gothic (text pixel grids → SVG data-URI 9-slice, S–M). Proposed new live var `--ui-px` = max(1, floor(scale×2)) px as the art-pixel unit. Gallery verified (61 images, none broken). Reported comparison table + recommendation to human. · artifacts: `.dev/ui-mockups/<slug>/{theme.css,*.html,shots/*.png,README.md}`, `.dev/ui-mockups/index.html` · next: WAIT for human to choose a variant/hybrid or request another round; record the choice under Decisions, then mark Phase 1 [DONE] and start Phase 2a.

## Role

You are the UI art director and front-end engineer for **Z-Day**, a 2D top-down zombie survival
RPG that runs in the browser (Vite · PixiJS · DOM/CSS UI). Your job is to design one consistent,
pixel-art UI theme for every out-of-game menu and overlay, then build it as a shared foundation
that later UI work reuses.

## Background

The game is built by AI agents, and most of that work already has a reliable pipeline:

- **Pipeline A (solved):** gameplay code, ground tiles, object tiles, indoor rooms, loot,
  weapons, mobs. The `tools/` generators produce real pixel art with consistent perspective, and
  agents wire it into the game.
- **Pipeline B (unsolved, this task):** the UI. That covers buttons, menus, text sizes, window
  frames, overlays and full-screen backgrounds.

The UI's HTML and behaviour work. The visual layer doesn't hold together. It was thrown together
quickly, each surface was styled more or less on its own, and the result looks scrappy:

- It is **too clean and smooth**. Buttons and panels read as modern web UI, not 16-bit pixel art.
- It has **no rustic character**: no corroded metal, rivets, screws, cables or worn edges (the
  details the reference art is full of).
- It is **inconsistent** from screen to screen: different button looks, widget outlines and
  backgrounds.
- **Known hard problem:** pixel-art button PNGs were tried and failed because button widths
  vary. Any solution has to handle variable width/height *and* the global UI scale
  (`UI_SCALE_MULTIPLIER`, quantized in 0.25 steps) without blurring or unevenly stretching pixels.

This is a **one-time foundational effort**. Once the theme ships, future UI components build on
it, and UI elements change rarely after that. No permanent prototyping tool is needed. Throwaway
mockup scaffolding is fine.

## Required reading (before any work)

| What | Where | Why |
|---|---|---|
| Project rules | `AGENTS.md` (especially `### UI`, "What fails the build", "Maintaining this file") | UI rules, build gates, and how to edit this file |
| Game theme & art style | `.dev/GAME-THEME.md` | 1990s gritty military / gothic post-apocalypse, muted palette, thick outlines, no gradients |
| Concept art (7 images) | `.dev/tmp/*.jpeg` | The target look. **View every image** |
| Current theme system | `src/ui/styles/SharedStyles.ts` (`UI_THEME`, `pixelCorners`, `bevelCss`, grain textures, `ButtonVariant`, `menuEntryHtml`, `keycapHtml`, UI-unit sizing) | Already named "Protocol RED". Extend or replace it, don't work around it |
| Text | `src/ui/styles/GameText.ts`, font `src/assets/fonts/DotGothic16-Regular.ttf` | The pixel font everything uses |
| Surfaces | `src/ui/screens/*`, `src/ui/overlays/*`, `src/ui/components/*` | What gets re-themed |
| Existing UI art | `src/assets/sprites/hud/`, `src/assets/sprites/branding/` | e.g. `military-grid-tile.png` background tile |
| Screenshot tooling | `tools/browser-play-tester/` (Puppeteer, README) | Capturing mockups and before/after shots |
| Pixel-art generation | `tools/gemini-image-creation/` (README) | Optional: generating frame/texture art |

### What to take from the concept art

The images are AI-generated concepts. Treat them as **style direction, not specs**. Take:

- A heavy, corroded-metal outer frame with rivets, exposed wiring and circuit-board detail.
- Dark olive/charcoal panels with chamfered corners and a faint grid background.
- Window header strips and label plates.
- Button states that are clearly told apart: normal, hovered/selected, pressed, disabled, plus
  semantic confirm (green), danger/critical (red) and back variants.
- Toggles, confirm dialogs, warning alerts, legend/objective panels, tooltips, item-detail cards.

Ignore the literal text, the gibberish rune strips, the fake game title, and HUD layouts that
don't match this game's actual features.

## Scope

**In scope (re-theme):** every screen in `src/ui/screens/` (Title, SaveData, Guide, Credits,
Settings, Pause, Death) and overlays/components outside the inventory (ChestOverlay,
DialogOverlay, StoryOverlay, CutsceneOverlay chrome, MapOverlay frame, ConfirmModal, Popups,
ItemTooltip, ScrollBar, MenuKeyHintHUD). That means button themes, window/panel frames, headers,
toggles/sliders, full-screen background treatment, and the typography scale.

**Do NOT modify (hard constraints):**

- Title screen **logo** (`logo-medium-outline.png`) and title screen **background**
  (`title-screen-bg.jpg`). The title screen's buttons and other chrome may be re-themed.
- **Loading screen** (`BootOverlay.ts`): no changes at all.
- **Inventory** (`InventoryOverlay.ts`): you may include it in *mockups* as a proof of concept,
  but you must **never plan, implement or refactor** changes to it. It imports many shared
  classes and tokens from `SharedStyles.ts`, so a shared-style change can alter it indirectly.
  The design must say how the inventory stays visually unchanged (for example, new
  classes/tokens instead of mutating the ones it depends on). Verify that with before/after
  screenshots.
- In-game HUDs (`src/ui/huds/`) are out of scope for implementation. Note any follow-up ideas
  for them in the design doc.

## Phases

Work through the phases in order. **Each phase ends with a hard STOP.** Report to the human,
update the status tracker and session log, and wait for their decision before starting the next
phase.

### Phase 1: Theme mockups [IN-PROGRESS]

1. Take "before" screenshots of every in-scope screen/overlay, plus the inventory and loading
   screen, at 1280×720. Save them to `.dev/ui-mockups/before/`.
2. Build **5 distinct theme variations** as standalone HTML/CSS mockups in
   `.dev/ui-mockups/<variant-slug>/`. Never put mockups in `src/assets/`; the asset-usage test
   fails on unreferenced files there. Requirements for each variant:
   - Use the real font and real assets (logo, title background, item icons) via relative paths.
   - Cover at least: Title (logo/background unchanged), Pause, Settings (with toggles/sliders),
     SaveData, Death, a ConfirmModal, a Chest/Dialog overlay, and a component sheet showing every
     button state and variant at **3 different widths** and **2 UI scales** (e.g. 1.0 and 1.25).
   - Use the rendering technique you would actually ship. Don't fake pixel art in a mockup that
     production CSS can't reproduce.
3. The variants must differ meaningfully, not as five recolours. Vary them along axes such as:
   - **Frame technique:** CSS-only bevels/`clip-path`; 9-slice `border-image` from a small
     pixel-art PNG with `image-rendering: pixelated`; generated SVG/canvas frames; or a hybrid.
   - **Weathering level:** clean military terminal ↔ heavily corroded, riveted salvage metal.
   - **Detail density:** minimal vs ornamental (rivets, screws, cables, warning stripes, status
     lights).
   - **Accent treatment** within the palette rules: olive/brass/rust.
4. Screenshot every mockup page to PNG with Puppeteer. Build `.dev/ui-mockups/index.html`, a
   gallery that shows all variants side by side per screen, with the "before" shots for
   comparison.
5. **STOP and report.** Give a table with one row per variant: name, one-line concept, frame
   technique, how it handles variable width and UI scale, implementation complexity (S/M/L),
   risks, and the screenshot paths. Recommend one variant or a hybrid. Wait for the human to
   choose, or to ask for another round.

### Phase 2: Technical design [TODO], then implementation [TODO]

1. Write `.dev/features/FEATURE-UI-OVERHAUL-DESIGN.md` for the chosen theme. Cover:
   - Token changes to `UI_THEME`/CSS variables, and the typography scale.
   - The shared component/class inventory: buttons and variants, panel/window frame, header
     strip, toggle, slider, modal, tooltip, background.
   - The pixel-art scaling strategy: crisp pixels at every UI-scale step and variable sizes.
   - New assets: what they are, how they're produced, where they live, and that they're
     referenced so `assetUsage.test.ts` passes.
   - A refactor plan moving per-surface styles onto the shared foundation, listed file by file.
   - The inventory/loading-screen isolation strategy.
   - Which `AGENTS.md` UI rules change.
2. **STOP** for human approval of the design.
3. Implement it. Follow `AGENTS.md`: UI units (`uiPx`/tokens) and never bare px; no raw hex in
   components; build buttons through `menuEntryHtml()`/`ButtonVariant`; obey the `ui/` import
   rules; no dead code. Keep each change scoped and reviewable.
4. Verify:
   - `npm run build` passes (tsc + tests + vite build).
   - "After" screenshots of every in-scope surface go to `.dev/ui-mockups/after/`.
   - Inventory and loading-screen screenshots match "before".
5. **STOP and report** with before/after paths and any deviations from the design.

### Phase 3: Guardrails in `AGENTS.md` [TODO]

Update the `### UI` section so future agents keep the theme: which shared primitives to use for
a new button/panel/screen, the scaling rule for pixel art, and any palette/rule changes. Follow
the file's "Maintaining this file" rules. Keep entries short, rules not walkthroughs, and replace
outdated rules instead of appending contradictions.

## Definition of done

- The human chose a theme from the Phase 1 mockups.
- All in-scope surfaces use one shared theme foundation in `src/ui/styles/` and look consistent
  and pixel-art-native, with no smooth, modern-web-looking controls.
- Buttons and frames render crisply at any width and at every UI-scale step.
- The title logo/background, loading screen and inventory are unchanged (screenshot-verified).
- `npm run build` passes.
- `AGENTS.md` documents how to extend the theme.
