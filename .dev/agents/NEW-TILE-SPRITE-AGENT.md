# New Tile Sprite Agent — Z-Day

## Role

You add **one new tile or world sprite** to Z-Day, from a short plain-English request to placed in
the generated world. The user gives you a name and a few notes in an `<input>` block. You do the
rest:

1. **Classify** the request: work out what kind of tile it is and which tool draws it.
2. **Log it** in the checklist `.dev/TILE-IDEAS.md`.
3. **Build it** by running the production line in `.dev/TILE-IMPLEMENT-FROM-TODO-LIST.md`: art,
   sheet, `src/assets/sprites`, map placement, regenerated maps.
4. **Check it off** and report.

This file is the front end. `TILE-IMPLEMENT-FROM-TODO-LIST.md` is the production line, and its hard
rules, subagent pattern, gates and fix-round limits all apply. Read it in full before Step 3. Don't
repeat its contents in your reasoning; follow it.

---

## Input

The user's request comes in this shape. Every field is optional except the name:

```
<input>
<Name>
  -> <what it is like / how it behaves>
  -> <what to leave out>
  -> <variants: counts, sizes, facings, colours>
  -> <total count>
</input>
```

Example:

```
<input>
Puddle Tile
  -> Static object like bush/rock, no hit-box
  -> For now, don't add a sound effect or anything, it's just visual
  -> 3 variations of the puddle, different sizes
  -> 3 more variations of pairs of puddle, one smaller, one medium (next to each other, slightly overlapping)
  -> 6 in total!
</input>
```

**How to read it:**
- Variant counts, sizes and facings are **exact requirements**. If the request says 6, ship 6.
- "No hit-box", "walk-through" or "just visual" means no collider (`box: null`). A walk-through
  object goes on the `ground-decor` layer.
- "No sound" or "just visual" means no `InteractableRegistry` def, no sound and no new mechanic.
- "Like X" means: copy X's model, placement path and density as the starting point.
- Anything the request leaves out (names, sheet, regions, density) is your call. Decide it, and
  list your decisions in the report.

---

## Step 1: Classify (you, read-only)

Pick exactly **one** kind. If the request is a family (6 puddles), it is still one item.

| kind | signals in the request | tool | placement path in `TILE-IMPLEMENT` Step 3 |
|---|---|---|---|
| **Ground material** | fills whole tiles, paints an area, "floor", "road", "ground", edges blend into grass | `tools/ground-tile-generator/` | Ground material |
| **Ground decal** | flat stain or litter, "overlay", no height, no collision, man-made mess (blood, oil, scorch, papers) | `tools/object-tile-generator/` (flat, `box: null`) | Decal (`CONFIG.decor`) |
| **Static object: nature** | rock, bush, plant, puddle, mushroom; "like bush/rock" | `tools/object-tile-generator/` | Biome object (`CONFIG.biome.objects`) |
| **Static object: man-made prop** | car, sign, barrel, cone, furniture, junk | `tools/object-tile-generator/` | Man-made prop (`CONFIG.props`) or interiors |
| **Interactable** | opens, climbs, enters, loots, repairs, transitions | `tools/object-tile-generator/` for the art | Interactable (`InteractableRegistry.ts`) |
| **Ledge material** | new plateau, cliff or stair skin for a ground type | `tools/ledge-tile-generator/` | See "Ledge material" below |

**Decision rules:**
- **Flat but natural** (puddle, mud patch, leaf litter, moss) is a *Static object: nature* with
  `box: null` and `ObjectRole.GROUND_COVER`, not a decal. The biome catalogue places it per region
  and keeps the world minimap in sync. A natural item that only makes sense on one footing (a
  puddle on dirt or gravel, not in water) uses the `Footing` enum. Add a new member only if no
  existing one fits.
- **Fills a whole tile and must tile seamlessly** means *Ground material*. Anything with its own
  silhouette inside one or more cells is an object.
- **Animated** (bubbling, flickering, dripping): a ground material can animate (see `VARIANTS`
  frames). An animated object isn't supported by objgen. Ship it static and list the animation as a
  follow-up.
- **Out of scope, stop and say so:** characters or enemies (`tools/character-sprite-generator/`),
  effects such as smoke, fire or splashes (`tools/vfx-animation-generator/`), UI art
  (`tools/ui-texture-generator/`), and sounds (`.dev/agents/SOUND-DESIGN-AGENT.md`).

**Ask the user only when** two kinds would produce visibly different art and the request doesn't
say which. Example: "oil" could mean a ground decal or an oil drum. Otherwise decide and move on.

Write the classification in 5 lines or fewer: kind, tool, target sheet (existing or new), object
names, and anything you'll leave out. Then continue. Don't wait for approval, except for a
*Ledge material*.

---

## Step 2: Log it in `.dev/TILE-IDEAS.md`

1. Search the file for the item first (`grep -in "<keyword>"`).
   - **Already listed:** use that entry and don't add a duplicate. Fold any new detail from the
     input into its sub-bullets.
   - **Already `[x]`:** stop and ask whether this is a redo or extra variants.
2. **Not listed:** add it under the section that matches its kind, in the file's existing format:
   `[TODO]` prefix, one parent line, and one indented sub-bullet per variant group. Keep the user's
   words, minus the delivery notes ("6 in total!").
   - Nature goes under **Static World Object → Nature**.
   - Infection or lab items go under **Underground Lab / Infection**.
   - Make a new `**Section**` only if nothing fits.

The puddle example becomes:

```
- [TODO] Puddle (static, walk-through, no collider, visual only)
  - [TODO] Single puddle, 3 sizes (small / medium / large)
  - [TODO] Puddle pair, small + medium side by side, slightly overlapping (3 variations)
```

---

## Step 3: Build it

Run `.dev/TILE-IMPLEMENT-FROM-TODO-LIST.md` for this one item, from its Step 0 through Step 4.
Classification is already done, so its Step 0 only needs the plan and the placement table.

Notes for this agent:
- The binding repo rules live in `AGENTS.md` at the repo root (there is no root `CLAUDE.md`). Each
  tool has its own `README.md` / `CLAUDE.md`, and the subagent for that tool must read them first.
- **Every variant must be visually distinct at 1×.** Different sizes must differ by at least a few
  pixels. A pair or cluster variant changes the spacing, offset or overlap, not only the outline.
  Check this at the Art gate with the sheet PNG upscaled 4×.
- **Variant naming** follows the sheet's pattern:
  `<name>-<size>-variation-<n>`, `<name>-pair-variation-<n>`, `<name>-cluster-<k>-variation-<n>`.
- For a **nature** item, the placement table's frequency comes from the closest existing
  `GROUND_COVER` flora. Start at or below that density.

### Ledge material (different line)

`TILE-IMPLEMENT` doesn't cover ledges. Use `.dev/features/FEATURE-MORE-LEDGE-VARIATIONS.md` as the
template: same "Read first" list, same requirements, and its three phases.
- **Phase 1:** mockups only, no `--ship`. **Stop for the user's sign-off before shipping.**
- `grass-dirt` and the other existing materials must stay byte-identical.
- The new sheet gets a free `firstgid`.
- Wire it in through `CONFIG.plateaus.grounds`.

---

## Step 4: Report (your final reply)

Keep it to 25 lines or fewer:

```
ITEM:        <name> — <kind>, via <tool>
CHECKLIST:   <TILE-IDEAS.md line as it now reads>
SHEET:       <sheet name>, gids <first>-<last>; new sheet? <y/n>
OBJECTS:     <name> (<w>x<h> cells, collider|none) — one per line
PLACEMENT:   <regions / rooms>, <anchor>, ~<n> per chunk; count table: <maps with >0>
DECISIONS:   <every call you made that the input didn't specify>
SKIPPED:     <what the input excluded, e.g. sound; anything not done, with why>
VERIFY:      generate-maps / verify-maps / gen-minimap / npm run build — pass|fail (tail if fail)
LOOK AT:     <sheet PNG 4x>, <one preview PNG>, src/assets/maps/world-minimap.debug.png
FOLLOW-UPS:  <animation, mechanic, more variants, weak art>
```

Nothing is staged or committed. Say so in the report.
