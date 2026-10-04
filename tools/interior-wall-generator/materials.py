"""
Interior wall materials: palette and texture treatment per material.

Indoor walls are FLUSH, FULL-TILE art — no gaps, no crumbling silhouettes like the outdoor walls.
A material only recolours the template's classes and layers decals/texture INSIDE them, so every
corner and seam joins exactly the way the grayscale template joins.

Every texture is a function of a pixel's CELL coordinates (and, on the face, of its depth below the
wall top — see template.face_depth), so it repeats every 16px and runs on unbroken from one piece
into the next, including up a 2-high wall's stacked cells.

Palettes are 1990s gothic-apocalypse interior: muted, grimy, no pure colour, against the game's
dark/gray theme.

Per class a material gives one colour per template tone (see template.TONES):
  outline: 1 tone.  cap: 2 (main, alt).  face: 3 (main, alt-dark, alt-mid).  floor: 2 (tile, grout).
Face `kind`: 'flat' (paint + mottle), 'panel' (vertical seams), 'blocks' (4px running-bond courses),
'stripes' (vertical wallpaper stripes), 'tile' (4px square grid), 'steel' (riveted panels),
'shored' (timber lagging and posts over packed earth: `post`, `earth`, `grain`).
Optional: `seam` colour + `seam_every` for panels/steel, `joint` for blocks/tile, `stripe` for
stripes, `rivet` for steel, `baseboard` (2px skirting where a wall meets the floor), `mottle`
strength (0..1).
Cap `joints`: slab joint positions along the cap's stroke, or [] for a seamless cap.
"""

from template import T


MATERIALS = [
    dict(
        name='drywall',
        label='Drywall',
        summary='painted drywall in a faded 90s off-white, dark baseboard, grimy wood-tone floor',
        outline=[(43, 40, 48)],
        cap=dict(ramp=[(214, 208, 196), (222, 216, 204)], joints=[], joint=(190, 184, 172)),
        face=dict(kind='flat', ramp=[(196, 188, 172), (176, 168, 152), (184, 176, 160)],
                  baseboard=(96, 82, 68), mottle=0.35),
        floor=[(158, 138, 112), (172, 152, 126)],
    ),
    dict(
        name='wood-panel',
        label='Wood panel',
        summary='vertical 70s/90s wood panelling, warm brown, on a darker plank floor',
        outline=[(40, 32, 28)],
        cap=dict(ramp=[(148, 118, 86), (156, 126, 94)], joints=[7, 15], joint=(118, 92, 66)),
        face=dict(kind='panel', ramp=[(134, 102, 72), (114, 86, 60), (124, 94, 66)],
                  seam=(94, 70, 50), seam_every=4, baseboard=(84, 62, 44), mottle=0.3),
        floor=[(130, 106, 80), (144, 120, 92)],
    ),
    dict(
        name='cinderblock',
        label='Cinder block',
        summary='institutional painted cinder block, olive-grey two-tone, bare concrete floor',
        outline=[(38, 40, 42)],
        cap=dict(ramp=[(150, 152, 146), (158, 160, 154)], joints=[7, 15], joint=(126, 128, 122)),
        face=dict(kind='blocks', ramp=[(136, 140, 128), (118, 122, 112), (126, 130, 120)],
                  joint=(102, 106, 98), baseboard=(88, 92, 84), mottle=0.25),
        floor=[(138, 136, 130), (152, 150, 144)],
    ),
    dict(
        name='concrete',
        label='Concrete',
        summary='poured bunker concrete, cold grey, stained; sealed concrete floor',
        outline=[(36, 38, 44)],
        cap=dict(ramp=[(142, 143, 140), (150, 151, 148)], joints=[7], joint=(120, 121, 118)),
        face=dict(kind='panel', ramp=[(124, 126, 124), (108, 110, 108), (116, 118, 116)],
                  seam=(96, 98, 96), seam_every=8, baseboard=(82, 84, 82), mottle=0.45),
        floor=[(128, 128, 122), (142, 142, 136)],
    ),
    dict(
        name='wallpaper',
        label='Wallpaper',
        summary='faded 90s striped wallpaper, dusty mauve on cream, over a worn wood floor',
        outline=[(44, 38, 46)],
        cap=dict(ramp=[(206, 198, 188), (214, 206, 196)], joints=[], joint=(182, 174, 164)),
        face=dict(kind='stripes', ramp=[(190, 178, 162), (168, 156, 142), (178, 166, 150)],
                  stripe=(158, 134, 134), baseboard=(102, 86, 74), mottle=0.3),
        floor=[(152, 132, 106), (166, 146, 120)],
    ),
    dict(
        name='clinical',
        label='Clinical tile',
        summary='grimy white hospital/lab wall tile in a 4px grid, pale sealed floor',
        outline=[(42, 44, 48)],
        cap=dict(ramp=[(196, 198, 196), (204, 206, 204)], joints=[7, 15], joint=(172, 174, 172)),
        face=dict(kind='tile', ramp=[(188, 190, 186), (170, 172, 168), (178, 180, 176)],
                  joint=(150, 152, 148), baseboard=(110, 114, 110), mottle=0.35),
        floor=[(168, 168, 164), (182, 182, 178)],
    ),
    dict(
        name='sewer-brick',
        label='Sewer brick',
        summary='dark moss-slicked brick, near-black grout, wet stone floor',
        outline=[(26, 30, 30)],
        cap=dict(ramp=[(88, 94, 86), (94, 100, 92)], joints=[7, 15], joint=(70, 76, 68)),
        face=dict(kind='blocks', ramp=[(78, 86, 74), (64, 72, 62), (70, 78, 68)],
                  joint=(46, 52, 46), baseboard=(52, 58, 52), mottle=0.5),
        floor=[(84, 88, 82), (96, 100, 92)],
    ),
    dict(
        name='steel',
        label='Riveted steel',
        summary='cold blue-grey riveted steel panels, bunker/lab deep levels, steel plate floor',
        outline=[(30, 34, 42)],
        cap=dict(ramp=[(118, 124, 134), (126, 132, 142)], joints=[7], joint=(98, 104, 114)),
        face=dict(kind='steel', ramp=[(104, 110, 122), (90, 96, 108), (96, 102, 114)],
                  seam=(74, 80, 92), seam_every=8, rivet=(128, 134, 146),
                  baseboard=(68, 74, 84), mottle=0.3),
        floor=[(108, 112, 120), (120, 124, 132)],
    ),
    dict(
        name='stone',
        label='Stone',
        summary='cool grey cut stone for the church, crypt and catacombs; stone flag floor',
        outline=[(32, 32, 40)],
        cap=dict(ramp=[(132, 130, 138), (140, 138, 146)], joints=[7, 15], joint=(108, 106, 116)),
        face=dict(kind='blocks', ramp=[(118, 116, 124), (102, 100, 110), (110, 108, 118)],
                  joint=(78, 76, 88), baseboard=(80, 78, 88), mottle=0.4),
        floor=[(122, 120, 126), (134, 132, 138)],
    ),
    dict(
        name='cage',
        label='Cage bars',
        summary='see-through steel bars over shadowed space — cells, armories, the gun shop cage, animal pens',
        outline=[(28, 30, 36)],
        cap=dict(ramp=[(104, 108, 116), (112, 116, 124)], joints=[], joint=(84, 88, 96)),
        face=dict(kind='bars', ramp=[(48, 50, 58), (44, 46, 54), (46, 48, 56)],
                  bar=(116, 120, 128), rail=(92, 96, 104), beyond=(46, 48, 56)),
        floor=[(118, 118, 114), (130, 130, 126)],
    ),
    dict(
        name='glass',
        label='Glass panel',
        summary='grimy glass panes in steel mullions — greenhouse, observation windows, storefront partitions',
        outline=[(34, 38, 44)],
        cap=dict(ramp=[(120, 126, 132), (128, 134, 140)], joints=[], joint=(100, 106, 112)),
        face=dict(kind='glass', ramp=[(88, 104, 110), (80, 96, 102), (84, 100, 106)],
                  mullion=(70, 76, 82), glint=(132, 150, 154), baseboard=(70, 76, 82)),
        floor=[(126, 128, 124), (138, 140, 136)],
    ),
    # THE house wall set (with drywall, wallpaper, wood-panel, clinical): two more 90s wallpapers and
    # a painted drywall, for the suburban houses and everything that reuses them.
    dict(
        name='wallpaper-floral',
        label='Floral wallpaper',
        summary='faded 90s sprig-print wallpaper, dusty rose buds and sage leaves on yellowed cream',
        outline=[(44, 38, 44)],
        cap=dict(ramp=[(208, 200, 186), (216, 208, 194)], joints=[], joint=(184, 176, 162)),
        face=dict(kind='floral', ramp=[(188, 178, 154), (166, 156, 136), (176, 166, 144)],
                  flower=(152, 108, 106), leaf=(120, 130, 102), baseboard=(104, 86, 70), mottle=0.3),
        floor=[(150, 130, 104), (164, 144, 118)],
    ),
    dict(
        name='wallpaper-trellis',
        label='Trellis wallpaper',
        summary='90s country trellis wallpaper, a cream diamond lattice over faded hunter green, burgundy dots',
        outline=[(36, 40, 40)],
        cap=dict(ramp=[(200, 198, 186), (208, 206, 194)], joints=[], joint=(176, 174, 162)),
        face=dict(kind='trellis', ramp=[(128, 142, 128), (112, 124, 112), (120, 133, 120)],
                  lattice=(166, 164, 144), dot=(124, 78, 78), baseboard=(96, 80, 66), mottle=0.3),
        floor=[(148, 130, 106), (162, 144, 120)],
    ),
    dict(
        name='drywall-painted',
        label='Painted drywall',
        summary='drywall painted a dusty 90s colonial blue, scuffed white trim, beige floor',
        outline=[(38, 42, 50)],
        cap=dict(ramp=[(206, 206, 202), (214, 214, 210)], joints=[], joint=(182, 182, 178)),
        face=dict(kind='flat', ramp=[(146, 158, 168), (128, 140, 150), (136, 148, 158)],
                  baseboard=(186, 182, 170), mottle=0.4),
        floor=[(156, 146, 128), (170, 160, 142)],
    ),
    # Dug-out rooms: root and storm cellars, mine galleries — rough timber shoring packed earth.
    dict(
        name='shored-earth',
        label='Shored earth',
        summary='rough-cut timber lagging and squared posts holding back packed earth, a mudsill at the foot; packed dirt floor',
        outline=[(34, 28, 24)],
        cap=dict(ramp=[(112, 92, 70), (120, 99, 76)], joints=[], joint=(92, 74, 56)),
        face=dict(kind='shored', ramp=[(124, 100, 72), (106, 86, 62), (114, 92, 66)],
                  post=(98, 76, 54), earth=(62, 48, 38), grain=(102, 80, 56),
                  baseboard=(70, 54, 40), mottle=0.4),
        floor=[(104, 86, 66), (110, 91, 70)],
    ),
    # Mobile home / trailer: the darker 70s walnut-look paneling, wide sheets with a deep groove.
    dict(
        name='wood-panel-dark',
        label='Dark wood panel',
        summary='dark 70s walnut-look trailer paneling, wide sheets with deep grooves, on a worn plank floor',
        outline=[(32, 26, 24)],
        cap=dict(ramp=[(122, 96, 72), (130, 104, 78)], joints=[7, 15], joint=(96, 74, 54)),
        face=dict(kind='panel', ramp=[(98, 72, 52), (82, 60, 44), (90, 66, 48)],
                  seam=(58, 42, 32), seam_every=8, baseboard=(64, 48, 36), mottle=0.4),
        floor=[(124, 100, 76), (138, 114, 88)],
    ),
    # Log construction: cabins, sheds, ranger stations, barn lofts, farmhouses — stacked round logs
    # with pale chinking, sawn log ends where the cap turns a corner; wide worn plank floor.
    dict(
        name='log',
        label='Log',
        summary='stacked weathered round logs with pale chinking between the courses, sawn log ends at the corners, on wide worn planks',
        outline=[(36, 28, 22)],
        cap=dict(ramp=[(146, 112, 76), (154, 120, 82)], joints=[], joint=(112, 84, 56),
                 grain=(124, 94, 62), end=(176, 146, 104)),
        face=dict(kind='logs', ramp=[(136, 100, 64), (116, 84, 54), (126, 92, 58)],
                  joint=(170, 160, 136), grain=(106, 76, 48), baseboard=(78, 58, 38), mottle=0.35),
        floor=[(126, 98, 70), (138, 110, 80)],
    ),
    # Unfinished framing: detached garages, auto shops, sheds, barns — bare 2x4 studs over the back of
    # the plywood sheathing, a doubled top plate for the cap, the bottom plate at the foot; slab floor.
    dict(
        name='stud-plywood',
        label='Stud and plywood',
        summary='bare pine 2x4 studs and fire blocking over weathered plywood sheathing, a doubled top plate, on a grey concrete slab',
        outline=[(38, 32, 28)],
        cap=dict(ramp=[(170, 146, 108), (178, 154, 116)], joints=[7, 15], joint=(132, 110, 80)),
        face=dict(kind='studs', ramp=[(140, 116, 84), (122, 100, 72), (130, 108, 78)],
                  stud=(182, 156, 112), grain=(118, 96, 68), baseboard=(150, 126, 90), mottle=0.4),
        floor=[(128, 128, 124), (140, 140, 136)],
    ),
    # Storefronts (video rental, pharmacy, liquor; diner, gas station, offices): commercial painted
    # drywall under the drop ceiling's edge trim, a black vinyl cove base at the foot.
    dict(
        name='drywall-commercial',
        label='Commercial drywall',
        summary='storefront drywall in a 90s dusty mauve-taupe under a drop-ceiling edge trim, black vinyl cove base',
        outline=[(40, 36, 42)],
        cap=dict(ramp=[(204, 200, 194), (212, 208, 202)], joints=[], joint=(180, 176, 170)),
        face=dict(kind='flat', ramp=[(164, 150, 148), (146, 132, 130), (155, 141, 139)],
                  ceiling_trim=[(216, 214, 206), (124, 114, 114)], baseboard=(56, 54, 58), mottle=0.35),
        floor=[(150, 146, 136), (164, 160, 150)],
    ),
    # Roadside motel rooms and offices: cinder block under coats of cheap cream-peach paint, the
    # joints filled soft by it, a scuffed brown rubber base at the foot.
    dict(
        name='cinderblock-painted',
        label='Painted motel block',
        summary='motel cinder block under thick cheap cream-peach paint, soft painted-over joints, scuffed brown rubber base',
        outline=[(44, 38, 38)],
        cap=dict(ramp=[(214, 202, 184), (222, 210, 192)], joints=[7, 15], joint=(190, 178, 160)),
        face=dict(kind='blocks', ramp=[(200, 180, 156), (180, 160, 138), (190, 170, 147)],
                  joint=(176, 156, 134), baseboard=(92, 72, 58), mottle=0.45),
        floor=[(150, 138, 120), (164, 152, 134)],
    ),
]


def ihash(*args):
    """A small deterministic integer hash (Python's own `hash` is salted per run for strings)."""
    h = 2166136261
    for a in args:
        for ch in str(a):
            h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
        h = ((h ^ 0x9E) * 16777619) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 0x5BD1E995) & 0xFFFFFFFF
    h ^= h >> 15
    return h


def unit_fraction(*args):
    return ihash(*args) / 0xFFFFFFFF


def periodic_noise(seed, x, y, cells=4):
    """Value noise that repeats every 16px in both axes: `cells` lattice cells per period, bilinear."""
    step = T / cells
    gx, gy = x / step, y / step
    x0, y0 = int(gx) % cells, int(gy) % cells
    x1, y1 = (x0 + 1) % cells, (y0 + 1) % cells
    fx, fy = gx - int(gx), gy - int(gy)
    v = lambda a, b: unit_fraction(seed, a, b)
    top = v(x0, y0) * (1 - fx) + v(x1, y0) * fx
    bot = v(x0, y1) * (1 - fx) + v(x1, y1) * fx
    return top * (1 - fy) + bot * fy


def shade(colour, k):
    """`colour` scaled by `k`, clamped."""
    return tuple(max(0, min(255, int(round(c * k)))) for c in colour)
