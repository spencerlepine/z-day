# Item Sprites: Art Style and Pipeline

**Status:** decided. These are the rules for the task "Build item-sprite-generator with one pilot item".
Mockups, the scratch renderer and the approved palette are in `.dev/mockups/item-sprites/`. Approved
look: `out/01-sprites-4x.png` (row "24 outline"), checked in `out/02-in-world-zoom7-1080p.png` and
`out/03-inventory-1080p.png`.

## Why items get their own style

World art (trees, ground, props) is muted on purpose so the world blends together. Loot has to do
the opposite and stand out from it. The current item art is mixed (1024², 128², 64², 16² frames,
all AI-painted). Some of it is good but low in contrast, and a lot of it shares the same
green/grunge colours, so it disappears on grass and forest floor.

## Decisions

| | |
|---|---|
| Size | **24×24 px**, one square frame per item |
| Outline | **Dark 1 px outline**, `#12100e` (worn black, darker than the world's `#1f1c18`), plus selout inner lines |
| Palette | `palettes/items.yaml` (copy of the approved mockup palette) |
| Camera / light | object-tile-generator's shared 35° camera and light, so items are lit like the world |

**Why 24.** The engine draws every ground drop into a 12×12 world-px box (`GROUND_ITEM_SIZE`,
`ItemSystem.ts`). The slot icon box is 12 slot-art px (`SlotCell.ts`). So 24 is exactly 2 texels per
pixel in both places. 32 comes out at an uneven 2.67 and adds no detail you can see in the world.
No game constant changes.

**Why an outline.** The game already traces a grey idle rim around ground loot, and a white one
when the player is in pickup range (`SpriteOutline.ts`). Without a dark line inside that rim, pale
items (keys, med-kit, blades) run into it. The dark line also separates the item from the slot's
dark face.

## Palette and contrast rules

- Ramps run darkest to lightest, 4-5 tones. **Each ramp must span at least ~100 luma** from darkest
  to lightest. The approved ramps span 100-190; the world's ramps span about 60. The darkest tone
  should be ≤ ~60 luma. The exception is the `polymer` ramp (span 78): it is only for the black
  parts of a gun or battery, and the item's other material carries the highlight.
- **One saturated accent per item** (signal red, label orange, brass, copper). Everything else is
  neutral steel, polymer, wood or plastic. Do not make a whole item olive or green. Olive drab is
  allowed only for military items, and those need a steel accent.
- Dark items (guns, batteries) need a bright top edge (the gunmetal ramp's top tone is 175 luma) so they
  don't disappear on dirt or at night.
- Add new ramps to `palettes/items.yaml`, never inline. Use `enforce_palette: true` to lock colours.
- Check every item on grass, forest-floor, dirt, concrete-floor and wood-plank, and in a slot.

## Drawing rules

- **Fill the frame:** fit the long side to 22 px, which leaves 1 px clear on every side for the
  outline. The renderer fits the scale automatically. Each item gets the same footprint whatever
  its real-world size.
- **Exaggerate what identifies the item:** an axe head, a key's bow and bits, a can's label band.
  Thin parts need a radius of at least ~1.5 px or they flicker away.
- Long items (melee weapons, tools, keys) are modelled in profile and **tilted ~35-40° up-right**.
  Guns lie in profile pointing right. Containers, cans and boxes stand up at 3/4.
- No ground shadow, gradients or dithering. Flat cel bands as in the world art.

## Pipeline: `tools/item-sprite-generator`

Copy the layout of `tools/object-tile-generator`: its own `CLAUDE.md` and `README.md`,
`palettes/items.yaml`, `models/<category>/<item>.item.yaml`, and `output/` (git-ignored). Reuse
objgen's engine: SDF parts, groups, regions, cel bands, AO, selout and outline. Import or fork it,
but do not edit objgen for item needs. On top of objgen, add the things the mockup script `mock.py`
already shows working:

1. **Free frame size** (24, not a multiple of 16) and **auto-fit**: pick `px_per_m` so the outlined
   bounding box is 22 px, then centre it.
2. **`tilt` on a single-instance model**, for the diagonal lay.
3. `render` writes `output/<item>/preview.png` with the sprite at 1x and 4x. It also shows the
   item on the 5 test grounds with the runtime rim, and in a slot at 1080p.
4. `import <item>` writes `src/assets/sprites/items/<category>/<item>.png` plus its single-frame
   `.json` (same format as today, frame name = file name), which `SpriteAtlas` already discovers
   automatically. This replaces one item at a time, chosen by the user. Nothing else is migrated.
5. **Overwrite-safe:** it never deletes, and it only overwrites the item named on the command line.
   The model yaml is the record that gets committed.

The AI loop is: idea → model yaml → render → look at the preview at 1x and 4x → iterate → import.
A build must give zero warnings (art touching the edge, unknown colours).

**Pilot:** one item that is currently a 1024² frame (e.g. `med-kit` or `axe`; the user picks).
Done when it is in the game at 24 px with the outline, and passes the 5-ground and slot checks.

## Out of scope

Projectile, thrown-flight and placed-in-world sprites (e.g. `rocket-tiny`, `flare-small`): they
have their own sizes and keep them. Changes to `GROUND_ITEM_SIZE`, slot layout or the runtime rim.
Migrating the whole item pack.
