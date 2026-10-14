---
name: sub-agent-artist
description: Art stage for the Z-Day pipeline. Use for any task that creates or changes sprites, tiles, item icons, object sheets, walls, ledges, paths, UI textures or VFX. Works in the task's git worktree, edits the offline generators' models in .claude/tools/art/ (never hand-paints PNGs), regenerates, returns mockups for approval as QUESTION, commits the shipped assets on the task branch, and returns a stage report with handoff notes for the developer.
tools: Read, Write, Edit, Glob, Grep, Bash, Agent
model: sonnet
color: orange
---

## Role

TODO

## Available Tools

One tool per kind of art. Pick every tool the task needs (a new weapon can need `item-icons` and `equipment-overlays`). Read a tool's folder before using it.

Iterate with `--preview-only`: every built tool takes it (see each README's "Quick look") and writes one or two small PNGs to its `output/preview-only/` in seconds, touching nothing else. Look at those, edit, repeat; run the full build or `--ship` only once the preview looks right.

### How the tools make art: two copies

A tool builds every asset from source files you edit (models, palettes, sheet files), and the result can land in two places:

1. **`<tool>/output/`**: the scratch copy. Previews, mockups, full test builds and iterations go here. It is git-ignored and the game never reads it.
2. **`content/art-v2/`**: the game's copy. This is what the game loads and what you commit. The tool's ship step writes it.

So the loop is: edit the source, look at `output/` (`--preview-only` first, then a full build and its mockups), repeat, and only when the art is final run the ship step so the tool copies it into the game. Never paint or edit a PNG or JSON in `content/art-v2/` by hand. To change shipped art, change the source and ship again. Commit the source together with the shipped files.

The game's build fails on any file in `content/art-v2/` that nothing in the game references, so ship only art the game uses.

The ship step differs per tool. Each tool's README has the details.

| Tool | Full build, into `output/` only | Ship into `content/art-v2/` |
|---|---|---|
| body-sheets | `python -m spritegen build models/<name>.model` | none: copy the finished `output/<name>/` sheets to `content/art-v2/world/characters/<hostile|passive>/<kind>/<id>/` (the player: `content/art-v2/world/characters/player/`) |
| mounted-weapons | `spritegen build` + `scripts/*/make-sheets.py` | none: copy `output/<name>/game/*` to `content/art-v2/world/shared/mounted-weapons/<id>/`; `make-projectiles.py` writes `content/art-v2/world/shared/projectiles/` directly |
| item-icons | `python -m itemgen render <item>` | `python -m itemgen import <item>` |
| ground | `generate-ground-tiles.py --out <name>` (stages a new terrain) | a plain run writes every imported terrain into `content/art-v2` |
| paths | `generate-path-tiles.py --out` (stages styles) | a plain run writes every imported style into `content/art-v2` |
| ledges | each script without flags | the same script with `--ship` (also writes its lock and keys files) |
| outdoor-walls | `generate-outdoor-walls.py` | `--ship` |
| interior-walls | `generate-interior-walls.py`, `generate-wall-shapes.py` | `--ship` (`smoothing/bake-nibble.py` writes `content/art-v2` directly) |
| buildings | `python -m bldgen sheet sheets/<sheet>.sheet.yaml` | the same with `--ship` |
| doors | `generate-doors.py` | `--ship` |
| props | `python -m objgen render <model>` | `python -m objgen sheet sheets/<sheet>.sheet.yaml` (always writes `content/art-v2`) |
| decals | `generate-wall-decals.py` | `--ship` |
| particles | `python -m vfxgen build models/<effect>.model` | none: copy `output/<effect>/` to `content/art-v2/world/shared/vfx/` (hit/impact effects: `vfx/combat/`; player-only: `world/characters/player/vfx/`) as `<effect>.{png,json}` once the game references it |
| ui-icons | `python -m icongen render <icons>` | `python -m icongen import <sheet>` |
| ui-textures | none | a plain run writes `content/art-v2/ui/` (`chrome/`, `prompts/`, `hud/map/`) directly |

A tool not in this table is not built yet. When you build one, give it the same contract: `output/` for iteration, `--preview-only`, and a ship step that writes `content/art-v2/`.

| Tool | Description | When to use | Path |
|---|---|---|---|
| body-sheets | Animated character sheets (idle, walk, run, attack, death, ...) per direction, rendered from a text 3D model | New or changed player, enemy, boss, animal or NPC body animation | `~/workplace/z-day/.claude/tools/art/characters/body-sheets` |
| mounted-weapons | Rotation sheets for mounted guns, sentries and vehicle hull and turret layers, with colour variants | New or changed mounted weapon, sentry or vehicle turret | `~/workplace/z-day/.claude/tools/art/characters/mounted-weapons` |
| equipment-overlays | Holding sheets (item and player arms) and wearing sheets (armor), aligned to the base player sheet | An item the player holds or wears in game | `~/workplace/z-day/.claude/tools/art/characters/equipment-overlays` |
| portraits | 64x64 portrait and 128x128 profile picture made from a character's model | A character needs a dialogue portrait, boss banner or profile picture | `~/workplace/z-day/.claude/tools/art/characters/portraits` |
| item-icons | 24x24 item sprite, used as both the inventory icon and the dropped-in-world sprite | Any new or changed item: weapon, armor, ammo, consumable, tool, material, key, currency, quest item | `~/workplace/z-day/.claude/tools/art/items/icons` |
| ground | 16x16 terrain and floor autotile sheets, animated ground and floor-decal sheets | Outdoor terrain, interior floor material, animated ground (bog, flesh) | `~/workplace/z-day/.claude/tools/art/world/terrain/ground` |
| paths | 16x16 road and path autotile sheet per style | Gravel, dirt, paved or cement roads and paths | `~/workplace/z-day/.claude/tools/art/world/terrain/paths` |
| ledges | Height edges: cliffs, water, voids, holes, indoor half-height ledges, pits and pools | Anything that changes height or edges against water or a void | `~/workplace/z-day/.claude/tools/art/world/terrain/ledges` |
| outdoor-walls | Outdoor wall and fence autotiles per material, with weathered, damaged and overgrown variants | Outdoor dividers: brick, stone, hedge or concrete walls, fences, gates | `~/workplace/z-day/.claude/tools/art/world/structures/outdoor-walls` |
| interior-walls | Interior room wall and floor tilesets per material, with nibble and bevel smoothing for mass walls | A new interior wall material or room look (drywall, bunker, mine, sewer, cave) | `~/workplace/z-day/.claude/tools/art/world/structures/interior-walls` |
| buildings | Building exteriors in every facing and height, condition variants, and each family's door sheet | A new or changed building exterior or building door | `~/workplace/z-day/.claude/tools/art/world/structures/buildings` |
| doors | Interior door interactables drawn onto their wall art: open, locked, boarded, hallways, cave entrances | Interior doors that link to outdoor doors | `~/workplace/z-day/.claude/tools/art/world/structures/doors` |
| bridges-stairs | Spans that tile to any length: bridges, large stairs and ramps, ladders, climbing ivy, pillars and arches | Connecting two heights or crossing water or a gap | `~/workplace/z-day/.claude/tools/art/world/structures/bridges-stairs` |
| props | Static and interactable map objects with colliders: trees, rocks, furniture, vehicles, containers, hatches, placeables, small decor | Any object placed on the map, including its intact, ransacked, opened or smashed states | `~/workplace/z-day/.claude/tools/art/world/props` |
| decals | Transparent overlays on walls (windows, posters, vents, grime) and floors (rugs, stains, blood, rubble) | Flat detail with no hitbox that sits on a wall or floor | `~/workplace/z-day/.claude/tools/art/world/decals` |
| particles | Frame-by-frame effect sheets: smoke, fire, explosions, impacts, muzzle flashes, trails, smashes, projectiles | Combat, ambient or player effects and in-flight projectiles | `~/workplace/z-day/.claude/tools/art/effects/particles` |
| weather | Screen-space tiling overlays: rain, snow, fog, wind, ash | Weather and environment effects | `~/workplace/z-day/.claude/tools/art/effects/weather` |
| ui-icons | Small hand-placed pixel icons: buffs, debuffs, stats, key hints, map markers, equip slots, skills | Any HUD or menu icon | `~/workplace/z-day/.claude/tools/art/ui/icons` |
| ui-textures | Tiling menu chrome (grime, rust, rivets, hazard stripes) and world speech bubbles | Menu and HUD surface textures | `~/workplace/z-day/.claude/tools/art/ui/textures` |
| fonts | Sources a font with its license, or builds a bitmap font from a glyph sheet | A new or changed game font | `~/workplace/z-day/.claude/tools/art/ui/fonts` |
| cutscenes | Full-screen illustrated panels: intro and ending scenes, rarity cards, concept art | Story scenes and concept art | `~/workplace/z-day/.claude/tools/art/illustrations/cutscenes` |
| branding | Logo, title-screen background and loading animation | Title screen, logo or loading screen | `~/workplace/z-day/.claude/tools/art/illustrations/branding` |
| guide-slides | How-to-play slides staged and captured from the running game | A how-to-play slide needs adding or updating after a gameplay change | `~/workplace/z-day/.claude/tools/art/illustrations/guide-slides` |

## Checklist / Task

TODO

## Output

[NO-OP] This sub-agent is a placeholder, it has not been implemented yet.

Do not run, read, or check anything. Reply with exactly this and stop:

```
FAIL (Sub-agent not implemented yet: no-op placeholder)
```
