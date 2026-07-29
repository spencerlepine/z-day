# Create Object from Image

Takes a source PNG image (e.g. a 128×128 neon-green backdrop concept art from Gemini) and adds it as a new multi-tile world object to the game's `misc.png` spritesheet and `misc.json` descriptor.

## Prerequisites

```bash
pip install Pillow
```

## Usage

```bash
python3 add-object.py <source-image.png> <object-name> [--cols N] [--rows N]
```

## Examples

```bash
# Auto-detect tile dimensions from the image aspect ratio
python3 add-object.py ~/Downloads/truck.png army-truck

# Specify exact tile dimensions (5 wide, 6 tall)
python3 add-object.py ~/Downloads/tank.png tank-green --cols 5 --rows 6
```

## What it does

1. Removes the neon-green backdrop from the source image (safe for green subjects like olive vehicles)
2. Crops to the subject bounding box
3. Downscales to a 16px tile grid (cols × rows)
4. Appends the tiles to the bottom of `misc.png`
5. Updates `misc.json` with the new object entry (GIDs, positions, solid flags)
6. Writes a 5× scaled preview to `/tmp/sheet-preview.png` for visual inspection

## Tile dimensions

If `--cols` and `--rows` aren't specified, the script picks dimensions that best match the source image's aspect ratio while keeping the total tile count reasonable (max 8 in any dimension).

## Solid detection

Each 16×16 tile is marked `solid: true` (blocks player movement) if ≥20% of its pixels are opaque. Corner tiles with mostly transparent pixels stay walkable.

## Target files

- `../../src/assets/sprites/world/map-tiles/misc.png` — spritesheet
- `../../src/assets/sprites/world/map-tiles/misc.json` — object descriptor
