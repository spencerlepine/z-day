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
'shored' (timber lagging and posts over packed earth: `post`, `earth`, `grain`),
'corrugated' (ribbed sheet metal: `seam`, `screw`, `rust`, `rust_amount`), 'patchwork' (scrap sheets,
and plywood over the corrugated ribs: + `rust_sheet`, `ply`, `grain`, `nail`), 'greenhouse' (glazing:
`bar` (lit, shaded), `glint`, `algae`, `kick` (kickboard, its bar seam, its top rail)).
'duct' (galvanised ductwork: `seam`, `lip`, `rivet`, `dust` banked at the foot).
'rock' (raw cave rock: fractured blocks, fissures, strata, scree at the foot: `fissure`, `strata`, `speck`,
`scree`); optional cap `rough` (`crevice`, `rim`): lumpy knobs and a ragged crumbling rim.
'sewer_arch' (a brick barrel vault: a rowlock ring, an `impost` stone course, bowed courses, `slime`, a `tide` line).
'shelled' (raw concrete under chipped plaster, bullet pocks: `plaster`, `tie`, `pock`; optional `soot` +
`soot_amount` blackening it toward the top). Optional cap `broken` (`rubble`, `rebar`): a crumbled, rebar-studded top.
Optional `dado` on 'blocks' (two-tone paint): from face depth `at` down the blocks take its `ramp` /
`joint`, a `stripe` line along the top of it.
Optional `weather_tint`: the weathered twins' face blotches stain toward it (rust) instead of darkening.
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
    # The diner's dining room: pastel mint enamel panels under a chrome cap trim and a pink pinstripe,
    # a chrome strip band over a black-and-cream checker frieze, a chrome kick plate at a tall wall's foot.
    dict(
        name='diner-panel',
        label='Diner panel',
        summary='50s diner enamel: faded mint panels, chrome trim and strip band, pink pinstripe, black-and-cream checker frieze',
        outline=[(40, 40, 48)],
        cap=dict(ramp=[(212, 210, 204), (220, 218, 212)], joints=[], joint=(186, 184, 178)),
        face=dict(kind='diner', ramp=[(150, 186, 168), (132, 166, 150), (141, 176, 159)],
                  seam=(130, 164, 148), seam_every=8, chrome=[(204, 208, 212), (140, 146, 156)],
                  stripe=(200, 146, 152), check=[(46, 44, 50), (212, 206, 190)], mottle=0.3),
        floor=[(150, 146, 136), (164, 160, 150)],
    ),
    # Corrugated sheet metal (warehouses, factories, auto shops, motor pools, shanties): galvanized ribs
    # every 4px, a riveted lap seam every 16px of depth, rust bleeding from the screws; a steel top
    # channel for the cap, a concrete curb at the foot, a slab floor. Weathered twins rust (`weather_tint`).
    dict(
        name='corrugated',
        label='Corrugated metal',
        summary='galvanized corrugated sheet metal, vertical ribs, screwed lap seams with rust streaks, a concrete curb, on a grey slab',
        outline=[(34, 36, 40)],
        cap=dict(ramp=[(146, 150, 150), (154, 158, 158)], joints=[7, 15], joint=(116, 120, 122)),
        face=dict(kind='corrugated', ramp=[(136, 140, 140), (120, 124, 126), (128, 132, 134)],
                  seam=(78, 80, 84), screw=(176, 178, 176), rust=(134, 82, 50), rust_amount=0.3,
                  baseboard=(98, 98, 94), mottle=0.35),
        floor=[(120, 122, 120), (132, 134, 132)],
        weather_tint=(134, 82, 50),
    ),
    # Scrap patchwork (survivor shanties, squats, scavenger camps): the `corrugated` ribs in mismatched
    # sheets — galvanized, a plywood board, a rusted-out sheet — dirt banked against the foot, a rough
    # board for the cap; packed-dirt floor. The blue tarps are decor (`tarp_patch`, `wall_gap_tarp`).
    dict(
        name='scrap-patchwork',
        label='Scrap patchwork',
        summary='mismatched corrugated sheets — galvanized, rusted-out — and plywood boards patched together, dirt banked at the foot, on packed dirt',
        outline=[(34, 30, 28)],
        cap=dict(ramp=[(132, 118, 96), (140, 126, 104)], joints=[5, 11], joint=(100, 88, 70)),
        face=dict(kind='patchwork', ramp=[(136, 140, 140), (120, 124, 126), (128, 132, 134)],
                  seam=(70, 70, 74), screw=(170, 170, 166), rust=(134, 82, 50), rust_amount=0.35,
                  rust_sheet=(112, 68, 46), ply=(164, 144, 110), grain=(138, 120, 90), nail=(62, 58, 54),
                  baseboard=(84, 68, 52), mottle=0.3),
        floor=[(104, 86, 66), (110, 91, 70)],
        weather_tint=(134, 82, 50),
    ),
    # Greenhouse glazing: clear green-tinged panes in white-painted wooden glazing bars (a bar every
    # 8px, a pane lap across), a low painted kickboard at the foot with algae creeping up the glass
    # over it, a white ridge cap; gravel-and-earth floor. Weathered twins grow algae (`weather_tint`).
    dict(
        name='glass-greenhouse',
        label='Greenhouse glass',
        summary='clear green-tinged greenhouse panes in white-painted glazing bars, a low painted kickboard, algae at the sill, on gravelled earth',
        outline=[(40, 46, 42)],
        cap=dict(ramp=[(204, 206, 196), (212, 214, 204)], joints=[7, 15], joint=(168, 172, 162)),
        face=dict(kind='greenhouse', ramp=[(118, 142, 124), (106, 128, 112), (112, 135, 118)],
                  bar=[(206, 208, 198), (156, 160, 150)], glint=(170, 194, 178), algae=(92, 118, 74),
                  kick=[(176, 174, 160), (146, 144, 132), (196, 196, 184)]),
        floor=[(124, 112, 92), (136, 124, 102)],
        weather_tint=(92, 118, 74),
    ),
    # Waterside plank (boathouses, stilt / fishing shacks, docks, swamp camps): sun-silvered grey-brown
    # vertical boards, nail pairs and butt joints, damp wicking up from the foot, moss at the base; a
    # grey dock-plank floor. Weathered twins stain toward the moss (`weather_tint`).
    dict(
        name='weathered-plank',
        label='Weathered plank',
        summary='sun-silvered grey-brown vertical boards, dark gaps, rusted nail pairs, damp streaks and moss at the foot, on grey dock planks',
        outline=[(34, 32, 30)],
        cap=dict(ramp=[(140, 132, 116), (148, 140, 124)], joints=[5, 11], joint=(100, 94, 84)),
        face=dict(kind='planks', ramp=[(128, 120, 106), (110, 103, 91), (119, 111, 98)],
                  seam=(62, 58, 52), grain=(104, 98, 88), nail=(92, 66, 48), damp=(78, 80, 70),
                  moss=[(82, 102, 56), (66, 86, 46), (100, 120, 66)], mottle=0.45),
        floor=[(118, 110, 96), (128, 120, 106)],
        weather_tint=(80, 96, 62),
    ),
    # Barn boards (barns, stables, farm outbuildings): faded barn-red vertical boards, the paint flaking
    # to grey wood, daylight leaking through some of the gaps between them, a raw timber girt nailed
    # across; dirt and loose straw at the foot, a packed-earth floor. Weathered twins strip toward the
    # bare wood (`weather_tint`).
    dict(
        name='barn-board',
        label='Barn board',
        summary='faded barn-red vertical boards flaking to grey wood, daylight through the gaps, a raw timber girt, straw at the foot, on packed earth',
        outline=[(36, 28, 26)],
        cap=dict(ramp=[(132, 118, 100), (140, 126, 108)], joints=[5, 11], joint=(96, 84, 70)),
        face=dict(kind='barnboard', ramp=[(128, 52, 42), (110, 44, 36), (119, 48, 39)],
                  seam=(40, 28, 24), light=(236, 214, 156), wood=(130, 122, 108), girt=(124, 104, 80),
                  nail=(70, 62, 56), straw=[(198, 170, 96), (170, 142, 78), (214, 190, 120)], dirt=(96, 78, 58),
                  mottle=0.4),
        floor=[(112, 92, 68), (120, 99, 74)],
        weather_tint=(130, 122, 108),
    ),
    # Shelled concrete (war-torn concrete ruins): raw board-formed concrete under plaster knocked off in
    # patches, bullet pocks, a broken-down cap of crumbled aggregate with rusted rebar ends poking up (a
    # remnant's top, not a finished wall); dusty slab floor. Face kind `shelled`; `concrete-scorched` is the
    # burnt-out twin, soot blackening it toward the top. Weathered twins grime toward the soot.
    dict(
        name='concrete-shelled',
        label='Shelled concrete',
        summary='raw board-formed concrete under chipped plaster, bullet pocks, a crumbled cap with rusted rebar poking up, on a dusty slab',
        outline=[(34, 34, 38)],
        cap=dict(ramp=[(138, 136, 130), (146, 144, 138)], joints=[], joint=(108, 106, 102),
                 broken=dict(rubble=[(100, 98, 94), (168, 164, 156)], rebar=(124, 76, 48))),
        face=dict(kind='shelled', ramp=[(126, 124, 118), (110, 108, 104), (118, 116, 111)],
                  plaster=(172, 166, 154), tie=(72, 72, 74), pock=(56, 54, 54), mottle=0.35),
        floor=[(118, 116, 110), (130, 128, 122)],
        weather_tint=(70, 66, 62),
    ),
    dict(
        name='concrete-scorched',
        label='Scorched concrete',
        summary='fire-gutted concrete, soot-blackened plaster blistered and flaking off the raw pour, darkest toward the top, bullet pocks, a crumbled cap, on an ashy slab',
        outline=[(26, 24, 24)],
        cap=dict(ramp=[(98, 94, 90), (106, 102, 98)], joints=[], joint=(76, 72, 70),
                 broken=dict(rubble=[(66, 62, 60), (136, 130, 122)], rebar=(112, 68, 44))),
        face=dict(kind='shelled', ramp=[(108, 104, 100), (92, 88, 84), (100, 96, 92)],
                  plaster=(138, 130, 120), tie=(52, 50, 50), pock=(40, 38, 38),
                  soot=(30, 27, 27), soot_amount=1.0, mottle=0.35),
        floor=[(94, 90, 86), (104, 100, 96)],
        weather_tint=(36, 32, 30),
    ),
    # THE shared military wall (barracks, mess hall, armory, radio shack, command building, bunker
    # level 1): painted cinder block, light grey upper over an olive-drab lower band (`dado`, from face
    # depth `at` down, a dark painted line on top), black rubber base; sealed grey concrete floor.
    dict(
        name='military-block',
        label='Military block',
        summary='painted cinder block in two tones, light grey over an olive-drab lower band with a dark dividing line, black rubber base, on sealed grey concrete',
        outline=[(34, 36, 34)],
        cap=dict(ramp=[(156, 158, 152), (164, 166, 160)], joints=[7, 15], joint=(130, 132, 126)),
        face=dict(kind='blocks', ramp=[(170, 172, 166), (152, 154, 148), (161, 163, 157)],
                  joint=(146, 148, 142), baseboard=(42, 42, 42), mottle=0.3,
                  dado=dict(at=5, ramp=[(104, 110, 76), (90, 96, 66), (97, 103, 71)], joint=(86, 92, 62),
                            stripe=(54, 58, 44))),
        floor=[(126, 128, 124), (138, 140, 136)],
    ),
    # Quonset hut shell (quonsets, field hospitals, motor pool sheds, any arched steel hut): galvanized
    # corrugated ribs that flatten and darken toward the wall top as the half-cylinder arcs overhead,
    # an arched steel rib seam every 16px, a bolted purlin line, a timber curb at the foot; sealed grey
    # slab. Face kind `quonset`; weathered twins rust (`weather_tint`). `quonset-olive`: the olive-drab shell.
    dict(
        name='quonset',
        label='Quonset shell',
        summary='galvanized corrugated half-cylinder shell, ribs darkening as it arcs overhead, arched steel rib seams, a bolted purlin, a timber curb, on a grey slab',
        outline=[(32, 34, 38)],
        cap=dict(ramp=[(132, 136, 138), (140, 144, 146)], joints=[7, 15], joint=(104, 108, 112)),
        face=dict(kind='quonset', ramp=[(142, 146, 146), (126, 130, 132), (134, 138, 140)],
                  rib=(104, 108, 112), seam=(82, 84, 88), screw=(178, 180, 178), rust=(134, 82, 50),
                  rust_amount=0.25, baseboard=(104, 82, 58), mottle=0.3),
        floor=[(124, 126, 122), (136, 138, 134)],
        weather_tint=(134, 82, 50),
    ),
    dict(
        name='quonset-olive',
        label='Quonset shell (olive)',
        summary='olive-drab painted corrugated half-cylinder shell, ribs darkening as it arcs overhead, arched steel rib seams, a bolted purlin, a timber curb, on a grey slab',
        outline=[(32, 34, 28)],
        cap=dict(ramp=[(112, 118, 86), (120, 126, 92)], joints=[7, 15], joint=(86, 92, 64)),
        face=dict(kind='quonset', ramp=[(112, 118, 82), (98, 104, 72), (105, 111, 77)],
                  rib=(80, 86, 58), seam=(62, 66, 46), screw=(150, 152, 140), rust=(128, 80, 48),
                  rust_amount=0.2, baseboard=(96, 76, 54), mottle=0.35),
        floor=[(124, 126, 122), (136, 138, 134)],
        weather_tint=(128, 80, 48),
    ),
    # THE shared bunker wall set (lab surface entrance, every bunker level): `bunker-steel`, heavy riveted plate
    # butt-welded edge to edge under olive-grey military paint, chipped to bare steel, a riveted kick plate at a
    # tall wall's foot; and `bunker-concrete`, smooth reinforced concrete in formwork panels with tie holes, a
    # yellow-and-black hazard stripe over a painted grey-green wainscot on a tall wall's lower face; its weathered
    # twins spall to bare rebar (`weather_spall`). Face kinds `bunker_steel` / `bunker_concrete`.
    dict(
        name='bunker-steel',
        label='Bunker steel',
        summary='heavy riveted steel plate, weld-beaded seams, olive-grey military paint chipped to bare steel, a riveted kick plate, on a steel deck',
        outline=[(28, 30, 26)],
        cap=dict(ramp=[(120, 124, 110), (128, 132, 118)], joints=[7], joint=(92, 96, 84)),
        face=dict(kind='bunker_steel', ramp=[(104, 108, 92), (90, 94, 80), (97, 101, 86)],
                  seam=(54, 58, 50), weld=(128, 130, 118), rivet=(140, 144, 126), bare=(132, 136, 140),
                  plinth=(76, 80, 68), baseboard=(50, 52, 46), mottle=0.35),
        floor=[(102, 104, 98), (114, 116, 110)],
        weather_tint=(118, 78, 50),
    ),
    dict(
        name='bunker-concrete',
        label='Bunker concrete',
        summary='smooth reinforced concrete in formwork panels with tie holes, a yellow-and-black hazard stripe over a grey-green painted wainscot, on sealed concrete',
        outline=[(34, 34, 36)],
        cap=dict(ramp=[(150, 148, 142), (158, 156, 150)], joints=[7, 15], joint=(124, 122, 116)),
        face=dict(kind='bunker_concrete', ramp=[(140, 138, 130), (124, 122, 116), (132, 130, 123)],
                  joint=(118, 116, 110), tie=(70, 70, 70), hazard=[(206, 172, 50), (34, 32, 30)],
                  band=dict(at=15, ramp=[(100, 112, 102), (88, 98, 90), (94, 105, 96)]),
                  baseboard=(46, 48, 46), mottle=0.4),
        floor=[(124, 124, 118), (136, 136, 130)],
        weather_spall=(126, 76, 48),
    ),
    # Mine / cave rock (mine galleries, caves, collapsed tunnels): raw grey-brown rock hacked out of the hill,
    # big fractured blocks split by dark fissures, each a lumpy boss lit from above, faint banded strata,
    # mineral speck, scree banked at the foot; a cap of lumpy knobs and crevices with a ragged, crumbling rim;
    # a packed dirt-and-gravel floor. Face kind `rock`, cap `rough`. Timber shoring, ore and seeps are decor.
    dict(
        name='mine-rock',
        label='Mine rock',
        summary='raw grey-brown cave rock in fractured, lumpy blocks split by dark fissures, faint strata, scree at the foot, a crumbling ragged cap, on packed dirt and gravel',
        outline=[(28, 25, 24)],
        cap=dict(ramp=[(118, 110, 100), (126, 118, 108)], joints=[], joint=(88, 82, 74),
                 rough=dict(crevice=(62, 56, 50), rim=(78, 72, 64))),
        face=dict(kind='rock', ramp=[(110, 102, 92), (94, 87, 79), (102, 95, 85)],
                  fissure=(46, 41, 38), strata=(126, 112, 92), speck=(150, 144, 132),
                  scree=[(84, 76, 66), (112, 104, 92), (70, 62, 54), (98, 88, 74)], mottle=0.45),
        floor=[(92, 80, 66), (100, 88, 72)],
        weather_tint=(76, 70, 56),
    ),
    # Rock-and-concrete tunnel (sludge pipeline galleries, service tunnels, the lab's deep approaches): the
    # `rock` face, darker and greyer, patched with sprayed shotcrete and rock-bolt plates, drill-hole traces
    # down the bare rock; a `rough` cap; a gritty grey slab. Face kind `tunnel_rock`.
    dict(
        name='tunnel-rock',
        label='Tunnel rock',
        summary='blasted dark grey-brown tunnel rock patched with sprayed shotcrete, rock-bolt plates, drill-hole half-barrels, a rough rubbly cap, on a gritty slab',
        outline=[(26, 25, 24)],
        cap=dict(ramp=[(108, 104, 98), (116, 112, 106)], joints=[], joint=(82, 78, 74),
                 rough=dict(crevice=(56, 53, 50), rim=(72, 68, 64))),
        face=dict(kind='tunnel_rock', ramp=[(96, 90, 82), (82, 77, 70), (89, 83, 76)],
                  fissure=(42, 39, 37), strata=(110, 102, 90), speck=(140, 136, 128),
                  shotcrete=(118, 117, 112), bolt=(146, 142, 132), mottle=0.4),
        floor=[(96, 94, 88), (106, 104, 98)],
        weather_tint=(70, 66, 58),
    ),
    # Ventilation ductwork (the bunker's vent crawl network, 1-tile crawl tunnels): galvanised sheet metal, a
    # standing flanged seam down each cell's edge with rivets along it, a riveted lap seam across every 16px of
    # depth, the panel's cross-break crease, banded like a round duct catching the light — dim at the top, a lit
    # sheen, darkening to the foot — spangle mottle, grey dust banked at the foot. Face kind `duct`. Weathered
    # twins stain toward oily dust (`weather_tint`).
    dict(
        name='duct-steel',
        label='Duct steel',
        summary='galvanised sheet-metal ductwork, riveted standing seams and lap joints, a cross-break crease, a cylindrical sheen, dust at the foot, on a sheet-metal duct floor',
        outline=[(30, 33, 38)],
        cap=dict(ramp=[(146, 152, 156), (154, 160, 164)], joints=[7, 15], joint=(110, 116, 122)),
        face=dict(kind='duct', ramp=[(128, 134, 140), (112, 118, 124), (120, 126, 132)],
                  seam=(62, 66, 74), lip=(166, 172, 178), rivet=(182, 186, 190), dust=(106, 100, 90),
                  mottle=0.3),
        floor=[(112, 116, 120), (124, 128, 132)],
        weather_tint=(104, 92, 74),
    ),
    # The sewers' barrel-vaulted brick tunnels (storm drains, the old main line; any culvert, cistern, vaulted
    # cellar): older red-brown brick under the sewer's grime, the vault springing overhead along the face top —
    # a rowlock ring of headers on end, darkening as the curve turns away — a dressed stone impost course, then
    # stretcher courses that bow a pixel mid-cell; slime in the joints, a tide line and a slimed wet foot on a
    # tall wall. Face kind `sewer_arch`; weathered twins slime over (`weather_tint`). Pairs with `sewer-brick`.
    dict(
        name='sewer-brick-arch',
        label='Sewer brick vault',
        summary='old red-brown sewer brick springing into a barrel vault, a rowlock arch ring, a stone impost course, bowed courses, slime in the joints, a tide line and slimed foot, on wet stone',
        outline=[(28, 24, 22)],
        cap=dict(ramp=[(86, 66, 56), (92, 72, 61)], joints=[3, 7, 11, 15], joint=(58, 46, 40)),
        face=dict(kind='sewer_arch', ramp=[(106, 74, 60), (90, 62, 50), (98, 68, 55)],
                  joint=(48, 44, 38), impost=[(126, 120, 106), (104, 98, 86)],
                  slime=[(74, 92, 48), (104, 126, 64), (52, 64, 36)], tide=(58, 62, 42), mottle=0.45),
        floor=[(80, 82, 76), (90, 92, 86)],
        weather_tint=(72, 92, 54),
    ),
    # Infested bunker plate (tentacle infection level 3, `CONFIG.infection.walls`; the boss lair's cavern wall): the
    # `bunker-steel` riveted plate, its welds and seams, overgrown by wet purple-red flesh — membrane sheets grown
    # down from the ceiling and up from the foot, veins following the plate seams, glistening pustules — the cap
    # crusted with it; a stained steel deck. Face kind `bunker_infested`, cap `flesh`. Weathered twins bruise.
    dict(
        name='bunker-infested',
        label='Infested bunker plate',
        summary='riveted olive-grey bunker plate overgrown with wet purple-red flesh, veins along the welded seams, pustules, a flesh-crusted cap, on a stained steel deck',
        outline=[(30, 20, 26)],
        cap=dict(ramp=[(104, 100, 94), (112, 106, 100)], joints=[7], joint=(80, 74, 72),
                 flesh=dict(ramp=[(112, 50, 70), (146, 80, 96)], vein=(62, 24, 40), amount=0.5)),
        face=dict(kind='bunker_infested', ramp=[(96, 98, 86), (82, 84, 74), (89, 91, 80)],
                  seam=(50, 50, 46), weld=(118, 116, 108), rivet=(132, 132, 120), bare=(124, 126, 128),
                  plinth=(72, 72, 64), baseboard=(48, 44, 44), mottle=0.35,
                  flesh=[(104, 44, 62), (142, 74, 88), (58, 22, 36), (204, 168, 140)]),
        floor=[(96, 92, 90), (106, 100, 98)],
        weather_tint=(92, 40, 58),
    ),
    # Haunted church interior (gothic_stone / gothic_grey outdoors): `stone`'s dressed-block twin in cold
    # charcoal and black slate, near-black joints, a slate-flag floor. Takes every `stone` decor.
    dict(
        name='gothic-stone',
        label='Gothic stone',
        summary='cold charcoal / black-slate dressed stone for the haunted church, near-black joints, a worn slate flag floor',
        outline=[(14, 15, 19)],
        cap=dict(ramp=[(66, 70, 78), (74, 78, 86)], joints=[7, 15], joint=(38, 41, 48)),
        face=dict(kind='blocks', ramp=[(48, 52, 58), (38, 41, 47), (43, 46, 53)],
                  joint=(22, 24, 29), baseboard=(28, 30, 36), mottle=0.4),
        floor=[(44, 47, 53), (54, 57, 64)],
    ),
    # The haunted house's rooms (gallery, library, parlour, dining hall; St. Vesper's side rooms): peeling violet-
    # and-black damask wallpaper under a gilt picture rail, over a high dark ebony wainscot of raised panels — a
    # chair rail at face depth 7, panels below, so a 2-high wall is mostly wainscot. Face kind `damask`.
    dict(
        name='haunted-wallpaper',
        label='Haunted wallpaper',
        summary='peeling violet-and-black damask wallpaper under a gilt picture rail, over a dark ebony raised-panel wainscot, on dark worn floorboards',
        outline=[(20, 14, 22)],
        cap=dict(ramp=[(64, 50, 58), (72, 57, 65)], joints=[7, 15], joint=(42, 32, 38)),
        face=dict(kind='damask', ramp=[(92, 58, 112), (78, 48, 96), (85, 53, 104)],
                  pattern=(34, 22, 42), sheen=(118, 82, 138), plaster=(150, 140, 126), backing=(184, 172, 150),
                  rail=[(204, 168, 84), (138, 106, 50)], wainscot=[(44, 32, 32), (28, 20, 20), (66, 50, 46)],
                  baseboard=(22, 16, 16), mottle=0.35),
        floor=[(72, 54, 46), (82, 62, 52)],
        weather_tint=(52, 40, 44),
    ),
    # The crypt under St. Vesper's (level 1): older, greener-grey rough-dressed ashlar in uneven blocks, pitted, its
    # arrises chipped, moss in the joints and banked at the foot, white saltpetre blooming out of the stone; a damp
    # flag floor. Face kind `crypt`. Weathered twins green over (`weather_tint`). Takes every `stone` decor.
    dict(
        name='crypt-stone',
        label='Crypt stone',
        summary='old greener-grey rough-dressed ashlar in uneven blocks, pitted, chipped arrises, moss in the joints, white saltpetre bloom, on damp flags',
        outline=[(20, 24, 22)],
        cap=dict(ramp=[(100, 108, 98), (108, 116, 106)], joints=[7, 15], joint=(72, 80, 72)),
        face=dict(kind='crypt', ramp=[(96, 104, 92), (82, 90, 80), (89, 97, 86)],
                  joint=(44, 50, 44), moss=[(66, 92, 48), (52, 74, 40), (88, 114, 60)],
                  salt=[(204, 208, 196), (172, 178, 166)], mottle=0.45),
        floor=[(86, 92, 84), (96, 102, 94)],
        weather_tint=(62, 84, 50),
    ),
    # The catacombs / ossuary (level 2): a wall built of the dead — courses of skulls staring out between rows of
    # femur ends laid end-on, set in dark mortar, packed edge to edge; bone chips and dust at the foot; a mortar
    # cap; a dirt-and-flag floor. Face kind `ossuary`.
    dict(
        name='ossuary-bone',
        label='Ossuary bone',
        summary='a catacomb wall of packed skulls in rows between courses of femur ends, set in dark mortar, bone chips at the foot, on packed dirt and flags',
        outline=[(24, 20, 18)],
        cap=dict(ramp=[(104, 96, 84), (112, 104, 92)], joints=[5, 11], joint=(76, 70, 60)),
        face=dict(kind='ossuary', ramp=[(196, 184, 156), (178, 166, 140), (187, 175, 148)],
                  joint=(54, 46, 40), socket=(30, 24, 22), bone_dark=(146, 132, 108), bone_lit=(224, 214, 188),
                  bone_old=(170, 150, 104), scree=[(150, 138, 114), (96, 86, 72), (190, 178, 150), (74, 66, 56)],
                  mottle=0.3),
        floor=[(88, 80, 68), (98, 90, 76)],
        weather_tint=(92, 80, 60),
    ),
    # --- mines ---
    # The Mines' flooded L3 (drowned galleries, sumps): `mine-rock` darker and running wet — a glossy sheen on the
    # lumps, dark water streaks, a pale mineral tide line low on a tall wall, slime and algae at the foot; a wet mud
    # floor. Face kind `wet_rock`, cap `rough`. Takes every `mine-rock` decor.
    dict(
        name='mine-wet-rock',
        label='Wet mine rock',
        summary='dark wet cave rock in fractured lumps, a glossy sheen on each crown, dark water streaks, a pale mineral tide line, slime and algae at the foot, a dripping ragged cap, on wet mud',
        outline=[(20, 20, 20)],
        cap=dict(ramp=[(92, 90, 84), (100, 98, 92)], joints=[], joint=(66, 64, 60),
                 rough=dict(crevice=(44, 44, 42), rim=(58, 58, 54))),
        face=dict(kind='wet_rock', ramp=[(82, 80, 74), (68, 67, 62), (75, 73, 68)],
                  fissure=(30, 30, 30), strata=(96, 92, 80), speck=(128, 132, 128),
                  sheen=(150, 160, 162), wet=(36, 38, 42), tide=(166, 162, 140),
                  slime=[(60, 78, 44), (90, 112, 58), (44, 56, 36)], mottle=0.4),
        floor=[(70, 66, 58), (77, 73, 64)],
        weather_tint=(50, 62, 46),
    ),
    # The Mines' L4 boss cavern / deep geode: near-black violet-grey rock with muted pale cyan-violet crystal prisms
    # breaking out of the face in flat cel tones (a static cold glow on the rock round them), a rough cap; a dark
    # gritty floor. Face kind `crystal_rock`, cap `rough`.
    dict(
        name='mine-crystal',
        label='Crystal geode rock',
        summary='near-black violet-grey cave rock with muted pale cyan-violet crystal prisms breaking out of the face, a faint cold glow round them, a rough cap, on dark grit',
        outline=[(16, 14, 20)],
        cap=dict(ramp=[(76, 72, 82), (84, 80, 90)], joints=[], joint=(54, 50, 60),
                 rough=dict(crevice=(36, 33, 42), rim=(48, 45, 54))),
        face=dict(kind='crystal_rock', ramp=[(66, 62, 70), (54, 51, 59), (60, 57, 65)],
                  fissure=(26, 24, 32), strata=(80, 76, 90), speck=(110, 112, 130),
                  crystal=[(160, 174, 190), (120, 128, 164), (80, 82, 118), (98, 104, 138)], glow=(98, 106, 136),
                  scree=[(52, 48, 58), (74, 70, 80), (40, 37, 46), (120, 130, 162)], mottle=0.4),
        floor=[(58, 55, 62), (65, 62, 70)],
        weather_tint=(44, 40, 52),
    ),
    # --- end mines ---
]


# The wall SHAPES each material ships besides its flat sheet (`flat-90`, always present). A material left out
# ships `flat-90` only. Shapes are not materials: `shapes/` reshapes any material's painted pieces, and each
# (material, shape) is its own sheet `indoor-rooms-<material>--<shape>`. See README.md.
_BRICK = ['flat-90', 'rounded-top', 'bevel-chamfer', 'rough-damaged']
_CONCRETE = ['flat-90', 'rounded-top', 'rough-damaged']
_ROCK = ['flat-90', 'rounded-top', 'rough-damaged', 'bumpy-varying', 'rocky-low-poly']
SHAPE_LISTS = {**{m: _BRICK for m in ('sewer-brick', 'sewer-brick-arch', 'stone', 'gothic-stone', 'crypt-stone')},
               **{m: _CONCRETE for m in ('concrete', 'concrete-shelled', 'concrete-scorched', 'bunker-concrete')},
               **{m: _ROCK for m in ('mine-rock', 'mine-wet-rock', 'mine-crystal', 'tunnel-rock', 'shored-earth',
                                     'ossuary-bone')}}


def shapes_of(name):
    return SHAPE_LISTS.get(name, ['flat-90'])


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
