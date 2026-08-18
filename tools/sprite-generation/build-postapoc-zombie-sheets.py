#!/usr/bin/env python3
"""
Builds the shambler / bloater / sprinter / revenant sprite sheets + atlas JSONs
from the raw asset pack.

Same shape mismatch build-zombie-big-sheets.py exists to fix: the pack ships one
strip PNG per (direction, animation) with a different frame size in every file,
and the engine needs ONE sheet per animation with a uniform cell, rows ordered
down / right / up (left is the right row mirrored at runtime), and frame keys
"{anim}_{dir}_{i}" — see src/systems/AnimationSystem.ts.

Every frame is re-registered into a uniform cell: bottom-most opaque pixel on the
cell's bottom row, and the horizontal centre of the FEET (the bottom FOOT_ROWS
opaque rows) on the cell's centre column. Registering on the feet rather than the
frame centre is what keeps the body from sliding sideways when an attack frame's
canvas grows to hold the swing.

Cell sizes are chosen so the feet land on the bottom of the hitbox the type already
declares (hitboxOffsetY 9 + hitboxH 14), so no stat in EnemyTypes.ts has to move.

Two animations the engine requires have no source art:
  - 'run'   — the pack has only Walk, so the walk strip is used.
  - 'spawn' — synthesized from idle frame 0, slid up from below the cell's bottom
              edge over SPAWN_FRAMES so the head clears the ground first. Same
              treatment as zombie-big; SPAWN_FRAMES matches SPAWN_ANIM_FRAMES in
              EnemySystem.ts so the emergence ends exactly as the hold does.

Run:  python3 tools/sprite-generation/build-postapoc-zombie-sheets.py
"""
import json
import os
from PIL import Image

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
PACK = os.path.join(ROOT, '.dev/assets/PostApocalypse_AssetPack_v1.1.2/Enemies')
OUT_ROOT = os.path.join(ROOT, 'src/assets/sprites/entities/enemy')

FOOT_ROWS = 3      # rows above the lowest opaque pixel counted as "the feet"
SPAWN_FRAMES = 10  # = SPAWN_ANIM_FRAMES in EnemySystem.ts

# atlas row order; 'Side' faces right in the source art, so left is mirrored at runtime
DIRECTIONS = [('down', 'Down'), ('right', 'Side'), ('up', 'Up')]

# One entry per source zombie. `anims` maps the engine animation name to the source
# file suffix per direction (the pack is inconsistent about Walk/walk casing) and the
# frame count, which is the number the filename is suffixed with.
SOURCES = {
    'Zombie_Small': {
        # widest frame 14px, tallest 16px
        'cell': (24, 24),
        'anims': {
            'idle':   ({'Down': 'Idle-Sheet6', 'Side': 'Idle-Sheet6', 'Up': 'Idle-Sheet6'}, 6),
            'run':    ({'Down': 'walk-Sheet6', 'Side': 'Walk-Sheet6', 'Up': 'Walk-Sheet6'}, 6),
            'attack': ({'Down': 'First-Attack-Sheet4', 'Side': 'First-Attack-Sheet4',
                        'Up': 'First-Attack-Sheet4'}, 4),
        },
        'targets': ['shambler', 'bloater', 'sprinter'],
    },
    'Zombie_Axe': {
        # widest frame 25px, tallest 25px — so the cell is taller than the hitbox and
        # the feet sit 1px below it, the closest fit that clips no head
        'cell': (26, 25),
        'anims': {
            'idle':   ({'Down': 'Idle-Sheet6', 'Side': 'Idle-Sheet6', 'Up': 'Idle-Sheet6'}, 6),
            'run':    ({'Down': 'Walk-Sheet8', 'Side': 'Walk-Sheet8', 'Up': 'Walk-Sheet8'}, 8),
            'attack': ({'Down': 'First-Attack-Sheet7', 'Side': 'First-Attack-Sheet7',
                        'Up': 'First-Attack-Sheet7'}, 7),
        },
        'targets': ['revenant'],
    },
}

SHEET_NAMES = {
    'idle': '16x16 Idle-Sheet.png',
    'run': '16x16 Run-Sheet.png',
    'attack': '16x16 Attack-Sheet.png',
    'spawn': '16x16 Spawn-Sheet.png',
}


def load_frames(path, count):
    sheet = Image.open(path).convert('RGBA')
    if sheet.width % count:
        raise SystemExit(
            f'{os.path.basename(path)}: width {sheet.width} is not divisible by its '
            f'filename frame count {count} — the sheet or the suffix is wrong'
        )
    fw = sheet.width // count
    return [sheet.crop((i * fw, 0, (i + 1) * fw, sheet.height)) for i in range(count)]


def place(frame, cell_w, cell_h, path):
    """Returns `frame` re-registered into a cell_w x cell_h cell, standing on its feet."""
    cell = Image.new('RGBA', (cell_w, cell_h), (0, 0, 0, 0))
    bbox = frame.getbbox()
    if bbox is None:
        return cell
    left, top, right, bottom = bbox
    if right - left > cell_w or bottom - top > cell_h:
        raise SystemExit(
            f'{os.path.basename(path)}: frame content {right - left}x{bottom - top} '
            f'does not fit the {cell_w}x{cell_h} cell'
        )
    alpha = frame.split()[3]
    foot_xs = [
        x
        for y in range(max(bottom - FOOT_ROWS, 0), bottom)
        for x in range(left, right)
        if alpha.getpixel((x, y)) > 0
    ]
    center = (min(foot_xs) + max(foot_xs) + 1) / 2 if foot_xs else (left + right) / 2
    cell.alpha_composite(frame, (round(cell_w / 2 - center), cell_h - bottom))
    return cell


def write_sheet(out_dir, image, frames_meta, anim):
    image_name = SHEET_NAMES[anim]
    image.save(os.path.join(out_dir, image_name))
    atlas = {
        'frames': {k: {'frame': v} for k, v in frames_meta.items()},
        'meta': {'image': image_name, 'size': {'w': image.width, 'h': image.height}, 'scale': 1},
    }
    with open(os.path.join(out_dir, f'{anim}.json'), 'w') as f:
        json.dump(atlas, f, indent=2)
        f.write('\n')
    print(f'  {anim + ".json":12} {image.width}x{image.height}  {len(frames_meta)} frames')


def build_directional(src, anim, suffixes, count, cell):
    cell_w, cell_h = cell
    sheet = Image.new('RGBA', (cell_w * count, cell_h * len(DIRECTIONS)), (0, 0, 0, 0))
    meta = {}
    for row, (dir_key, dir_src) in enumerate(DIRECTIONS):
        path = os.path.join(PACK, src, f'{src}_{dir_src}_{suffixes[dir_src]}.png')
        for i, frame in enumerate(load_frames(path, count)):
            x, y = i * cell_w, row * cell_h
            sheet.alpha_composite(place(frame, cell_w, cell_h, path), (x, y))
            meta[f'{anim}_{dir_key}_{i}'] = {'x': x, 'y': y, 'w': cell_w, 'h': cell_h}
    return sheet, meta


def build_spawn(src, anims, cell):
    """The emergence: idle frame 0 rising out of the ground, per direction."""
    cell_w, cell_h = cell
    suffixes, count = anims['idle']
    sheet = Image.new('RGBA', (cell_w * SPAWN_FRAMES, cell_h * len(DIRECTIONS)), (0, 0, 0, 0))
    meta = {}
    for row, (dir_key, dir_src) in enumerate(DIRECTIONS):
        path = os.path.join(PACK, src, f'{src}_{dir_src}_{suffixes[dir_src]}.png')
        pose = place(load_frames(path, count)[0], cell_w, cell_h, path)
        # Step by the pose's own height, not the cell's, or the frames where the sprite is
        # still below its own top edge come out blank — and frame 0 is what the enemy is
        # first drawn with. Frame 0 shows one step's worth of head; the last is fully risen.
        pose_bbox = pose.getbbox()
        pose_height = pose_bbox[3] - pose_bbox[1]
        for i in range(SPAWN_FRAMES):
            offset = round((1 - (i + 1) / SPAWN_FRAMES) * pose_height)
            risen = Image.new('RGBA', (cell_w, cell_h), (0, 0, 0, 0))
            risen.alpha_composite(pose.crop((0, 0, cell_w, cell_h - offset)), (0, offset))
            x, y = i * cell_w, row * cell_h
            sheet.alpha_composite(risen, (x, y))
            meta[f'spawn_{dir_key}_{i}'] = {'x': x, 'y': y, 'w': cell_w, 'h': cell_h}
    return sheet, meta


for src, spec in SOURCES.items():
    built = {
        anim: build_directional(src, anim, suffixes, count, spec['cell'])
        for anim, (suffixes, count) in spec['anims'].items()
    }
    built['spawn'] = build_spawn(src, spec['anims'], spec['cell'])
    for target in spec['targets']:
        out_dir = os.path.join(OUT_ROOT, target)
        os.makedirs(out_dir, exist_ok=True)
        print(f'{target}/  <- {src}')
        for anim, (sheet, meta) in built.items():
            write_sheet(out_dir, sheet, meta, anim)
