#!/usr/bin/env python3
"""
Builds the zombie-big enemy sprite sheets + atlas JSONs from the raw asset pack.

The pack ships one strip PNG per (direction, animation) with a different frame
size in every file (16px idle, 20-23px attack, 22-25px tall). The engine needs the
opposite shape: ONE sheet per animation, uniform cell size, rows ordered
down / right / up (left is the right row mirrored at runtime), and frame keys
"{anim}_{dir}_{i}" — see src/systems/AnimationSystem.ts and the revenant sheets.

So every frame is re-registered into a uniform CELL x CELL cell: bottom-most
opaque pixel on the cell's bottom row, and the horizontal centre of the FEET
(the bottom FOOT_ROWS opaque rows) on the cell's centre column. Registering on
the feet rather than the frame centre is what keeps the body from sliding
sideways when an attack frame's canvas grows to hold the swing.

Run:  python3 tools/sprite-generation/build-zombie-big-sheets.py
"""
import json
import os
from PIL import Image

SRC = os.path.join(
    os.path.dirname(__file__), '..', '..',
    '.dev/assets/PostApocalypse_AssetPack_v1.1.2/Enemies/Zombie_Big',
)
OUT = os.path.join(
    os.path.dirname(__file__), '..', '..',
    'src/assets/sprites/entities/enemy/zombie-big',
)

CELL = 32          # uniform cell, sized to hold the widest (30px) / tallest (30px) frame
FOOT_ROWS = 3      # rows above the lowest opaque pixel counted as "the feet"
SPAWN_FRAMES = 8   # synthesized emergence length

# anim -> (output sheet basename, source file suffix, frame count per direction)
#
# 'smash' is the pack's Second-Attack — a longer, heavier wind-up than First-Attack, which
# is why it is the ground-smash ability's animation while First-Attack stays the filler
# swing. Each ability names its own set here (see EnemyAbility.animation), so a boss's
# attacks are visually distinct without any code knowing which is which.
ANIMS = {
    'idle':   ('32x32 Idle-Sheet.png',   'Idle-Sheet6.png',          6),
    'run':    ('32x32 Run-Sheet.png',    'Walk-Sheet8.png',          8),
    'attack': ('32x32 Attack-Sheet.png', 'First-Attack-Sheet8.png',  8),
    'smash':  ('32x32 Smash-Sheet.png',  'Second-Attack-Sheet15.png', 15),
}
# atlas row order; 'Side' faces right in the source art, so left is mirrored at runtime
DIRECTIONS = [('down', 'Down'), ('right', 'Side'), ('up', 'Up')]


def load_frames(path, count):
    sheet = Image.open(path).convert('RGBA')
    fw = sheet.width // count
    assert sheet.width % count == 0, f'{path}: width {sheet.width} not divisible by {count}'
    return [sheet.crop((i * fw, 0, (i + 1) * fw, sheet.height)) for i in range(count)]


def place(frame):
    """Returns frame re-registered into a CELL x CELL cell on its feet."""
    cell = Image.new('RGBA', (CELL, CELL), (0, 0, 0, 0))
    bbox = frame.getbbox()
    if bbox is None:
        return cell
    left, _, right, bottom = bbox
    alpha = frame.split()[3]
    foot_xs = [
        x
        for y in range(max(bottom - FOOT_ROWS, 0), bottom)
        for x in range(left, right)
        if alpha.getpixel((x, y)) > 0
    ]
    center = (min(foot_xs) + max(foot_xs) + 1) / 2 if foot_xs else (left + right) / 2
    cell.alpha_composite(frame, (round(CELL / 2 - center), CELL - bottom))
    return cell


def write_sheet(image, frames_meta, image_name, json_name):
    image.save(os.path.join(OUT, image_name))
    atlas = {
        'frames': {k: {'frame': v} for k, v in frames_meta.items()},
        'meta': {'image': image_name, 'size': {'w': image.width, 'h': image.height}, 'scale': 1},
    }
    with open(os.path.join(OUT, json_name), 'w') as f:
        json.dump(atlas, f, indent=2)
        f.write('\n')
    print(f'{json_name:14} {image.width}x{image.height}  {len(frames_meta)} frames')


def build_directional(anim, image_name, suffix, count):
    sheet = Image.new('RGBA', (CELL * count, CELL * len(DIRECTIONS)), (0, 0, 0, 0))
    meta = {}
    for row, (dir_key, dir_src) in enumerate(DIRECTIONS):
        frames = load_frames(os.path.join(SRC, f'Zombie_Big_{dir_src}_{suffix}'), count)
        for i, frame in enumerate(frames):
            x, y = i * CELL, row * CELL
            sheet.alpha_composite(place(frame), (x, y))
            meta[f'{anim}_{dir_key}_{i}'] = {'x': x, 'y': y, 'w': CELL, 'h': CELL}
    write_sheet(sheet, meta, image_name, f'{anim}.json')


def build_spawn():
    """No spawn art in the pack: the zombie rises out of the ground instead.

    The down-facing idle pose is slid up from below the cell's bottom edge, so the
    head clears the ground first — the same read as the other enemies' emergence.
    """
    pose = place(load_frames(os.path.join(SRC, f'Zombie_Big_Down_{ANIMS["idle"][1]}'), 6)[0])
    # Step by the pose's own height, not the cell's, or the frames where the sprite is
    # still below its own top edge come out blank — and frame 0 is what the enemy is
    # first drawn with. Frame 0 shows one step's worth of head; the last is fully risen.
    pose_height = pose.getbbox()[3] - pose.getbbox()[1]
    sheet = Image.new('RGBA', (CELL * SPAWN_FRAMES, CELL), (0, 0, 0, 0))
    meta = {}
    for i in range(SPAWN_FRAMES):
        offset = round((1 - (i + 1) / SPAWN_FRAMES) * pose_height)
        risen = Image.new('RGBA', (CELL, CELL), (0, 0, 0, 0))
        risen.alpha_composite(pose.crop((0, 0, CELL, CELL - offset)), (0, offset))
        sheet.alpha_composite(risen, (i * CELL, 0))
        meta[f'spawn_down_{i}'] = {'x': i * CELL, 'y': 0, 'w': CELL, 'h': CELL}
    write_sheet(sheet, meta, '32x32 Spawn-Sheet.png', 'spawn.json')


os.makedirs(OUT, exist_ok=True)
for anim, (image_name, suffix, count) in ANIMS.items():
    build_directional(anim, image_name, suffix, count)
build_spawn()
