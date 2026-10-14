"""
The painter: one template cell -> one material cell.

STRICT RULE: the output is opaque exactly where the template is opaque. Shapes, corner joins and
seams are the template's — a material only recolours classes and draws texture inside them. The
build fails if a painted piece's silhouette differs from the template's by one pixel.

Everything is a pure function of (material, class, tone, local x/y, face depth), so the same wall
column painted in two different pieces matches pixel for pixel where the pieces are meant to join.
"""
import math

import numpy as np

from materials import ihash, periodic_noise, shade
from template import CAP, EMPTY, FACE, FACE_CONTINUATION_PREFIXES, FLOOR, OUTLINE, T, face_depth


def mix(a, b, t):
    return tuple(int(round(p * (1 - t) + q * t)) for p, q in zip(a, b))


RIB = (1.14, 1.0, 0.86, 0.68)  # corrugation across 4px: lit crest, body, shaded flank, groove


def corrugated(face, base, x, d, tone, rust, key):
    """Corrugated sheet metal: a vertical rib every 4px, a lap seam every 16px of depth (the upper
    sheet's edge, its shadow, a screw on every other crest above it), rust bleeding down from the
    screws, and from 0.5 up blotching the sheet — `rust` 0..1 sets how far it has gone. 16-periodic."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92
    if dd == 12:
        return shade(face['seam'], dim)
    if dd == 11 and x % 8 == 0:
        return face['screw']
    k = RIB[x % 4] * dim * (1.08 if dd == 13 else 1.0)
    a = 0.0
    if x % 8 == 0:
        n = 3 + ihash(key, 'streak', x // 8) % (2 + int(rust * 12))
        s = (dd - 13) % T
        if s < n:
            a = min(0.85, rust * 2) * (1 - s / (n + 1))
    blot = periodic_noise((key, 'rust'), x, dd, 4)
    if rust >= 0.5 and blot > 1 - rust * 0.6:
        a = max(a, (blot - (1 - rust * 0.6)) / (rust * 0.6) * 0.8)
    return shade(mix(base, face['rust'], min(1.0, a)), k)


def patchwork(face, base, x, d, tone):
    """Scrap patchwork, three sheets to a cell: galvanized corrugated, a plywood board nailed over the
    middle, a rusted-out corrugated sheet. A tall wall's second cell turns the order around, so a stack
    doesn't read as one tile. Tarps over the gaps are decor (`tarp_patch`, `wall_gap_tarp`)."""
    dim = 1.0 if tone == 0 else 0.92
    px = T - 1 - x if d >= 10 else x
    if px <= 5:
        return corrugated(face, base, px, d, tone, face['rust_amount'], 'patch-galv')
    if px >= 11:
        return corrugated(face, shade(face['rust_sheet'], 1 if tone == 0 else 0.92), px, d + 5, tone, 0.8, 'patch-rust')
    dd = d % T
    if px == 6:
        return shade(face['ply'], 0.62 * dim)  # the board's edge shadow on the sheet under it
    if px in (7, 9) and dd in (1, 8):
        return face['nail']
    if ihash('ply', px, dd // 2) % 4 == 0:
        return shade(face['grain'], dim)
    return shade(face['ply'], (1.06 if px == 7 else 1.0) * dim)


def quonset(face, base, x, d, tone):
    """A Quonset hut's half-cylinder shell: the corrugated ribs every 4px, flattening and darkening toward
    the wall top as the shell arcs away overhead, a lit band where the curve catches the light; an
    arched steel rib seam every 16px (a lap with a bolt every 4 rows), a bolted purlin line every 16px
    of depth, rust bleeding from the bolts. 16-periodic."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92
    t = max(0.0, min(1.0, d / 18))
    arc = (0.68 + 0.32 * t ** 0.7) * (1.07 if 5 <= d <= 8 else 1.0) * dim
    if x == 15:
        return shade(face['rib'], arc * (1.25 if dd % 4 == 1 else 1.0))
    if x == 0:
        return shade(face['rib'], arc * 1.18)
    if dd == 4:
        return shade(face['seam'], arc)
    if dd == 3 and x % 8 == 4:
        return shade(face['screw'], arc)
    k = (1 + (RIB[x % 4] - 1) * (0.5 + 0.5 * t)) * arc * (1.06 if dd == 5 else 1.0)
    a = 0.0
    if x % 8 == 4:
        n = 2 + ihash('qstreak', x // 8) % 7
        s = dd - 5
        if 0 <= s < n:
            a = min(0.85, face['rust_amount'] * 2) * (1 - s / (n + 1))
    return shade(mix(base, face['rust'], a), k)


def shelled(face, base, x, d, tone):
    """Shelled concrete: a raw board-formed pour (a faint form line every 4 rows, a tie hole every 8px,
    aggregate speckle) under a plaster coat knocked off in patches, a lit chipped lip round each, and the
    odd bullet pock (a dark pit, its lit upper rim). `soot` blackens it toward the wall top, blotchy (a
    burnt-out room), the plaster blistered under it. 16-periodic in x; the soot follows true depth."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92
    n = periodic_noise('shelled-plaster', x, dd, 4)
    if n < 0.46:
        c = shade(face['plaster'], dim * (0.95 if ihash('blister', x, dd) % 5 == 0 else 1.0))
    elif n < 0.52:
        c = shade(face['plaster'], 1.1 * dim)  # the chipped lip
    else:
        c = base
        if dd % 4 == 0:
            c = shade(c, 0.93)
        h = ihash('agg', x, dd) % 12
        c = shade(c, 0.86) if h == 0 else shade(c, 1.08) if h == 1 else c
        if x % 8 == 3 and dd % 8 == 6:
            c = face['tie']
    if ihash('pock', x // 4, dd // 4) % 11 == 0 and (x % 4, dd % 4) == (1, 2):
        c = face['pock']
    elif ihash('pock', x // 4, dd // 4) % 11 == 0 and (x % 4, dd % 4) == (1, 1):
        c = shade(c, 1.2)
    soot = face.get('soot')
    if soot:
        t = face['soot_amount'] * max(0.0, 1 - d / 16) * (0.55 + 0.9 * periodic_noise('soot', x, dd, 2))
        c = mix(c, soot, min(0.9, t))
    return c


def bunker_steel(face, base, x, d, tone):
    """Heavy bunker plate: 16px plates butt-welded edge to edge — a dark seam down the cell's east edge, a
    beaded weld beside it, a plate seam and its bead every 16px of depth (dd 12/13) — a rivet line down
    each side of the vertical seam and along under the horizontal one, the paint chipped to bare steel; a
    riveted kick plate, its lit lip, along a tall wall's foot (d >= 20). 16-periodic."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92
    if d >= 20:
        if d == 20:
            return shade(face['plinth'], 1.22 * dim)
        if d == 22 and x % 8 == 4:
            return face['rivet']
        return shade(face['plinth'], (0.9 if x == 15 else 1.0) * dim)
    if x == 15 or dd == 12:
        return shade(face['seam'], dim)
    if x == 0 or dd == 13:
        return shade(face['weld'], (1.06 if (dd if x == 0 else x) % 2 else 0.9) * dim)
    if x in (2, 13) and dd % 4 == 1 and dd < 12 or dd == 15 and x % 4 == 2:
        return face['rivet']
    if x in (2, 13) and dd % 4 == 2 and dd < 12:
        return shade(base, 0.8)
    if ihash('chip', x, dd) % 31 == 0 or ihash('chip', x - 1, dd) % 31 == 0 and ihash('chip2', x, dd) % 2:
        return shade(face['bare'], dim)
    return base


def duct(face, base, x, d, tone, cell, y):
    """Galvanised ductwork: 16px sheets, a standing flanged seam down each cell's east edge (the dark joint, a
    lit lip either side, a rivet every 4 rows on the west lip), a lap seam across every 16px of depth (dd 12,
    its lit lip under, rivets over), each sheet banded like a round duct catching the light — dim at its top, a
    lit sheen band through its middle, darkening to its foot — the sheet's faint cross-break crease, spangle
    mottle, and grey dust banked unevenly along the foot. 16-periodic."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92
    s = (dd - 13) % T
    k = (0.82 + 0.26 * math.sin(math.pi * (s + 0.5) / T)) * (1.07 if s in (8, 9) else 1.0) * dim
    if x == 15 or dd == 12:
        c = shade(face['seam'], dim)
    elif x == 14 or x == 0:
        c = face['rivet'] if x == 0 and dd % 4 == 1 and dd != 13 else shade(face['lip'], k * (1.0 if x == 0 else 0.9))
    elif dd == 13:
        c = shade(face['lip'], dim)
    elif dd == 11 and x % 4 == 2:
        c = face['rivet']
    else:
        if x == s or x == T - 1 - s:
            k *= 1.05 if x == s else 0.95
        n = periodic_noise('spangle', x, dd, 8)
        k *= 1.04 if n > 0.72 else 0.97 if n < 0.28 else 1.0
        c = shade(base, k)
    foot = next((j for j in range(3) if y + j < T and cell.is_face_base(x, y + j)), None)
    if foot is not None and foot <= ihash('ductdust', x) % 3:
        c = mix(c, face['dust'], 0.7 - 0.15 * foot)
    return c


def bunker_concrete(face, base, x, d, tone):
    """Bunker concrete: smooth reinforced pour in 16px formwork panels (a faint joint down the east edge
    and across at dd 7), a tie hole in each panel quarter with its lit lower lip, aggregate speckle; from
    the band's depth down (a tall wall's lower face) a 2px yellow-and-black hazard stripe over a painted
    grey-green wainscot. 16-periodic."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92
    band = face['band']
    if band['at'] <= d < band['at'] + 2:
        return shade(face['hazard'][(x + d) // 2 % 2], dim)
    if d >= band['at'] + 2:
        return band['ramp'][tone] if x != 15 else shade(band['ramp'][tone], 0.9)
    if x == 15 or dd == 7:
        return face['joint']
    if (x % 8, dd % 8) == (3, 3):
        return face['tie']
    if (x % 8, dd % 8) == (3, 4):
        return shade(base, 1.1)
    h = ihash('agg', x, dd) % 13
    return shade(base, 0.9) if h == 0 else shade(base, 1.06) if h == 1 else base


def tunnel_rock(face, base, x, d, tone, key):
    """Rock-and-concrete tunnel wall: the `rock` face (blasted blocks, fissures) under a crown of sprayed shotcrete
    along the wall top — smooth grey, fine speckle, its ragged lower edge feathering out onto the rock in a dark
    rim — pinned by square rock-bolt plates, and a drill hole's half-barrel trace down the bare rock. 16-periodic."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92
    edge = 3 + int(5 * periodic_noise((key, 'crown'), x, 0, 4))
    if d < edge:
        if d == edge - 1:
            return shade(face['shotcrete'], 0.76 * dim)
        if x % 8 in (4, 5) and d in (1, 2) and d < edge - 1:
            return shade(face['bolt'], (1.0 if (x % 8, d) == (4, 1) else 0.78) * dim)
        h = ihash('spray', x, d) % 9
        return shade(face['shotcrete'], dim * (0.9 if h == 0 else 1.05 if h == 1 else 1.0))
    if d == edge:
        return shade(base, 0.7 * dim)  # the crown's shadow on the rock
    if x in (10, 11) and 4 <= dd <= 13 and d > edge + 1:
        return shade(base, (0.66 if x == 10 else 1.1) * dim)
    return rock(face, base, x, d, tone, key)


def rock_facets(key, x, y, step, warp=0.0):
    """A 16-periodic cellular pattern: a jittered seed per `step`-px lattice cell, nearest wins, the lookup point
    pushed about by periodic noise (`warp` px) so the borders wobble. Returns (facet id, distance to its seed, gap
    to the second nearest, the seed's offset (dx, dy) from the pixel, the second nearest facet's id)."""
    if warp:
        x = x + (periodic_noise((key, 'wx'), x, y, 4) - 0.5) * 2 * warp
        y = y + (periodic_noise((key, 'wy'), x, y, 4) - 0.5) * 2 * warp
    n = T // step
    best = []
    for jj in range(n):
        for ii in range(n):
            sx = ii * step + ihash(key, 'sx', ii, jj) % step
            sy = jj * step + ihash(key, 'sy', ii, jj) % step
            for ox in (-T, 0, T):
                for oy in (-T, 0, T):
                    dx, dy = sx + ox - x, sy + oy - y
                    best.append((dx * dx + dy * dy, (ii, jj), dx, dy))
    best.sort()
    (d0, fid, dx, dy), (d1, fid2, *_) = best[0], best[1]
    return fid, d0 ** 0.5, d1 ** 0.5 - d0 ** 0.5, (dx, dy), fid2


def rock(face, base, x, d, tone, key):
    """Raw mine rock: big irregular fractured masses (wobbly 8px cells, only some borders split open into dark
    fissures, the rest a faint crease, so blocks merge into larger lumps), each a boss lit from above and
    shadowed under, broken into smaller knobs; faint banded strata, mineral speck. 16-periodic in x and depth."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.9
    fid, dist, gap, (sx, sy), fid2 = rock_facets((key, 'block'), x, dd, 8, 2.5)
    split = ihash(key, 'split', *sorted((fid, fid2))) % 3
    if gap < 0.8 and split:
        return shade(face['fissure'], dim * (1.0 if ihash('fis', x, dd) % 3 else 1.2))
    k = 0.92 + (ihash(key, 'tone', *fid) % 4) * 0.05
    k *= 1 + max(-4.0, min(4.0, sy + 0.5 * sx)) * 0.035  # the boss's lit top, shadowed underside
    if gap < 0.8:
        k *= 0.88
    elif gap < 1.8 and split and sy < 0:
        k *= 1.12  # the lit lip over the fissure under a block
    elif gap < 1.8 and split:
        k *= 0.84
    kfid, kdist, kgap, (ksx, ksy), _ = rock_facets((key, 'knob'), x, dd, 4, 1.5)
    if kgap < 0.6 and ihash(key, 'crease', *kfid) % 3 == 0:
        k *= 0.88
    elif ksy > 1.2:
        k *= 1.05
    c = shade(base, k * dim)
    if (dd + ihash(key, 'strata', x // 4) % 2) % 7 == 0 and ihash(key, 'band', *fid) % 3 == 0:
        c = mix(c, face['strata'], 0.4)
    h = ihash(key, 'speck', x, dd) % 29
    if h == 0:
        c = shade(face['speck'], dim)
    elif h == 1:
        c = shade(c, 0.8)
    return c


def bunker_infested(face, base, x, d, tone):
    """Bunker plate (`bunker_steel`) overgrown with flesh: membrane sheets of it grown down from the ceiling and up
    from the foot, a dark vein rim round each, a wet lit lip along its top edge, veins following the plate seams out
    of it, the odd glistening pustule. 16-periodic in x; the growth follows true depth."""
    flesh, wet, vein, glint = face['flesh']
    c = bunker_steel(face, base, x, d, tone)
    dd = d % T
    dim = 1.0 if tone == 0 else 0.92

    def cover(y):
        return (0.65 * periodic_noise('infest', x, y % T, 2) + 0.35 * periodic_noise('infest-fine', x, y % T, 4)
                + 0.12 * max(0.0, 1 - y / 4) + 0.14 * max(0.0, (y - 20) / 8))

    t = cover(d)
    if t > 0.44:
        if ihash('pustule', x // 4, dd // 4) % 7 == 0 and (x % 4, dd % 4) == (2, 1):
            return glint
        if ihash('pustule', x // 4, dd // 4) % 7 == 0 and (x % 4, dd % 4) in ((1, 1), (2, 2), (3, 1)):
            return shade(wet, dim)
        return shade(wet if cover(d - 1) <= 0.44 else vein if ihash('fold', x, dd) % 9 == 0 else flesh, dim)
    if t > 0.42:
        return shade(vein, dim)
    if (x == 15 or dd == 12) and periodic_noise('seamvein', x, dd, 2) > 0.5:
        return shade(vein, dim * 1.1)
    if t > 0.395:
        return mix(c, vein, 0.35)
    return c


def sewer_arch(face, base, x, d, tone, cell, y):
    """A barrel-vaulted sewer's brick: along the face top the vault springing overhead, a rowlock ring of header
    bricks on end (3px and a joint) darkening as the curve turns away from the light; a dressed stone impost
    course under it and its shadow line; then running-bond stretcher courses from depth 8 that bow a pixel down
    mid-cell, like the courses of a curved wall, slime furring the odd joint. Below the tide line (depth 19 and
    on, a tall wall's lower face) the brick is wet and greened, and the foot is slimed over. 16-periodic."""
    dim = 1.0 if tone == 0 else 0.92
    slime = face['slime']
    if d <= 4:
        arc = (0.5 + 0.5 * d / 4) * dim
        if d == 4 or x % 4 == 3:
            return shade(face['joint'], arc)
        return shade(base, arc * (0.92, 1.0, 1.07)[ihash('header', x // 4) % 3])
    if d in (5, 6):
        if x % 8 == 7:
            return shade(face['joint'], dim)
        return shade(face['impost'][d - 5], dim * (1.05 if ihash('impost', x // 8) % 2 else 1.0))
    if d == 7:
        return shade(face['joint'], 0.8 * dim)
    r = d - 8 - (1 if 3 <= x <= 12 else 0)
    row = r // 4
    if r % 4 == 3 or (x + (row % 2) * 4) % 8 == 7:
        c = shade(slime[2], dim) if ihash('joint-slime', x, r) % 9 == 0 else shade(face['joint'], dim)
    else:
        c = shade(base, (0.9, 1.0, 1.0, 1.07)[ihash('brick', row, (x + (row % 2) * 4) // 8) % 4])
    tide = 19 + (1 if ihash('tide', x // 3) % 3 == 0 else 0)
    if d == tide:
        return shade(face['tide'], dim)
    if d > tide:
        c = shade(mix(c, slime[0], 0.18), 0.86)
    foot = next((k for k in range(5) if y + k < T and cell.is_face_base(x, y + k)), None)
    if foot is not None:
        if foot <= 1 or foot == 2 and ihash('ooze', x) % 2 or foot == 3 and ihash('ooze', x) % 4 == 0:
            c = shade(slime[1] if (foot, ihash('sheen', x) % 5) == (1, 0) else slime[0], dim * (0.9 if foot == 0 else 1.0))
        else:
            c = mix(c, slime[2], 0.35)
    return c


DAMASK = ('...#....', '..#.#...', '.#.#.#.#', '..#.#...', '...#....')  # face depth 2-6, 8px repeat


def damask(face, base, x, d, tone):
    """Haunted-house damask over a high ebony wainscot, keyed to depth: a gilt picture rail (d 0-1), violet
    paper printed with a black lozenge damask (d 2-6, a half-drop every 8px) peeling off in patches — pale
    plaster under a curled paper lip, a lifting seam at the cell's east edge — then the chair rail (d 7-8)
    and the raised ebony panels below it, a stile every 8px, a mid rail every 8 rows on a tall wall."""
    dim = 1.0 if tone == 0 else 0.92
    rail, wains = face['rail'], face['wainscot']
    if d <= 1:
        return shade(rail[d ^ 1] if d == 0 else rail[0], dim * (1.0 if d else 0.9))
    if d <= 6:
        n = periodic_noise('peel', x, d, 2) * 0.6 + periodic_noise('peel2', x, d, 8) * 0.4
        if n > 0.84:
            return shade(face['plaster'], dim * (0.82 if d == 2 else 0.94 if ihash('lath', x, d) % 4 == 0 else 1.0))
        if n > 0.8 and d < 6:
            return shade(face['backing'], dim)  # the curled-back paper's pale underside
        if d == 2:
            return shade(base, 0.78)  # the rail's shadow on the paper
        if x == 15:
            return shade(base, 0.86 * dim)
        m = DAMASK[d - 2][(x + 4 * ((x // 8) % 2 if d != 4 else 0)) % 8]
        if m == '#':
            return shade(face['pattern'], dim)
        if m == '.' and DAMASK[d - 2][(x + 1) % 8] == '#' and DAMASK[d - 2][(x - 1) % 8] == '#':
            return shade(face['sheen'], dim)  # the satin ground caught between the black figure
        return base
    if d == 7:
        return shade(wains[2], dim)
    if d == 8:
        return shade(wains[1], dim)
    px, r = x % 8, (d - 9) % 8
    if r == 7:
        return shade(wains[2] if px else wains[1], 0.9 * dim)  # the mid rail
    if px == 7:
        return shade(wains[1], dim)
    if px == 0:
        return shade(wains[0], 1.08 * dim)
    if r == 0 or px == 1:
        return shade(wains[2], 0.94 * dim)  # the raised panel's lit bevel
    if r == 6 or px == 6:
        return shade(wains[1], 1.1 * dim)
    return shade(wains[0], dim * (1.06 if ihash('ebony', x, d // 2) % 5 == 0 else 1.0))


CRYPT_HEADS = ((5, 12), (2, 9), (7, 14), (3, 10))  # each course's head joints, 16-periodic


def crypt(face, base, x, d, tone, cell, y):
    """Old crypt ashlar: rough-dressed blocks in 4px courses with uneven head joints, each block its own tone,
    a lit upper arris, a shaded foot, tool pits, the odd arris chipped back into the joint; moss furring the
    joints and the block feet (thicker low on the wall), white saltpetre blooming out of the stone in soft
    patches, moss banked at a tall wall's foot. 16-periodic in x and depth."""
    dim = 1.0 if tone == 0 else 0.92
    dd = d % T
    course, r = (dd // 4), dd % 4
    heads = CRYPT_HEADS[course]
    seg = sum(x > h for h in heads) % len(heads)
    joint = r == 3 or x in heads
    low = min(1.0, d / 22)
    moss_n = periodic_noise('crypt-moss', x, dd, 4) + 0.22 * low
    if joint:
        if moss_n > 0.72 and ihash('mj', x, dd) % 3:
            return shade(face['moss'][ihash('mt', x, dd) % 3], dim)
        return shade(face['joint'], dim * (0.8 if ihash('rake', x, dd) % 5 == 0 else 1.0))
    if (r == 0 and ihash('chip', course, seg, x) % 9 == 0) or (r == 2 and ihash('chipb', course, x) % 13 == 0):
        return shade(face['joint'], 1.2 * dim)  # a chipped arris
    k = 0.9 + (ihash('ashlar', course, seg) % 4) * 0.045
    k *= 1.09 if r == 0 else 0.9 if r == 2 else 1.0
    if ihash('pit', x, dd) % 8 == 0:
        k *= 0.84
    c = shade(base, k * dim)
    if r == 2 and moss_n > 0.62:
        c = mix(c, face['moss'][1], 0.55)
    if ihash('salt', course, seg) % 4 == 0:
        # Saltpetre wicking out along the block's lower bed: a white fringe, feathered up into the stone.
        t = (0.12, 0.3, 0.55)[r] * (0.6 + 0.4 * periodic_noise('crypt-salt', x, dd, 4))
        if r == 2 or ihash('bloom', x, dd) % 2:
            c = mix(c, face['salt'][ihash('fl', x, dd) % 2], t)
    foot = next((j for j in range(4) if y + j < T and cell.is_face_base(x, y + j)), None)
    if foot is not None and foot <= 1 + ihash('mossfoot', x) % 3:
        c = shade(face['moss'][ihash('tuft', x, foot) % 3], dim * (0.85 if foot == 0 else 1.0))
    return c


SKULL = ('.###.', '#####', '#o#o#', '##v##', '.t.t.')  # a skull 5 wide, in its course of 5 rows


def ossuary(face, base, x, d, tone, cell, y):
    """A wall of the dead: every 8 rows of depth a mortar line, a course of femur ends laid end-on (knuckled
    knobs, 4px apart), then a course of skulls staring out (5px wide, three to a cell, alternate courses
    shifted half a cell) — each skull its own age of bone, the odd one gone to a dark hole — all set in dark
    mortar; bone chips and dust banked at a tall wall's foot. 16-periodic in x, 8 in depth."""
    dim = 1.0 if tone == 0 else 0.92
    r, course = d % 8, d // 8
    lit, dark, sock, old = face['bone_lit'], face['bone_dark'], face['socket'], face['bone_old']
    mortar = shade(face['joint'], dim)
    c = mortar
    if r == 0:
        c = shade(dark, 0.6 * dim) if ihash('chipm', x, course) % 7 == 0 else mortar
    elif r in (1, 2):
        px = (x + 2 * (course % 2)) % 4
        if px == 3:
            c = shade(sock, dim)
        else:
            b = shade(base, dim * (0.94 + 0.04 * (ihash('femur', (x + 2 * (course % 2)) // 4, course) % 3)))
            c = shade(lit, dim) if (r == 1 and px == 1) else shade(dark, dim) if (r == 2 and px != 1) else b
    else:
        sx = (x + 8 * (course % 2)) % T
        k = min(sx // 5, 2)
        lx = sx - 5 * k
        if sx == 15:
            c = shade(sock, dim)
        elif ihash('gone', k, course % 2, x // 16) % 13 == 0:
            c = shade(sock, dim * (1.3 if r == 3 else 1.0))
        else:
            m = SKULL[r - 3][lx]
            age = (ihash('age', k, course % 2) % 4) * 0.12
            b = mix(base, old, age)
            if m == '.':
                c = shade(sock, dim * 1.4)
            elif m in 'ov':
                c = shade(sock, dim)
            elif m == 't':
                c = shade(dark, dim)
            elif r == 3 or (lx == 0 and r < 6):
                c = shade(mix(lit, old, age), dim)
            elif lx == 4 or r == 6:
                c = shade(mix(dark, old, age * 0.5), dim)
            else:
                c = shade(b, dim)
    foot = next((j for j in range(4) if y + j < T and cell.is_face_base(x, y + j)), None)
    if foot is not None and foot <= 1 + ihash('bonefoot', x) % 3:
        scree = face['scree']
        c = shade(scree[ihash('chip', x, foot) % len(scree)], dim)
    return c


def face_colour(mat, cell, x, y, shadows):
    face = mat['face']
    ramp = face['ramp']
    tone = cell.t[y, x]
    d = face_depth(cell.name, y)
    base = ramp[tone]

    kind = face['kind']
    if kind == 'blocks':
        # 4px running-bond courses, continuous across stacked cells (see template.face_depth).
        row = d // 4
        if d % 4 == 3:
            base = face['joint']
        elif (x + (row % 2) * 4) % 8 == 7:
            base = face['joint']
        dado = face.get('dado')
        if dado and d >= dado['at']:
            base = dado['stripe'] if d == dado['at'] else dado['joint'] if base == face['joint'] else dado['ramp'][tone]
    elif kind == 'tile':
        # A square 4px grid: wall tile, no bond offset.
        if d % 4 == 3 or x % 4 == 3:
            base = face['joint']
    elif kind == 'stripes':
        # Vertical wallpaper stripes: 2px of print every 4px.
        if x % 4 in (1, 2):
            base = face['stripe'] if tone == 0 else shade(face['stripe'], 0.9)
    elif kind == 'floral':
        # A half-drop sprig print: a bud with a leaf off it every 8px, alternate rows shifted 4px.
        for cx, cy in ((3, 3), (7, 7)):
            dx, dy = (x - cx) % 8, (d - cy) % 8
            if (dx, dy) == (0, 0):
                base = face['flower']
            elif (dx, dy) in ((1, 0), (0, 7)):
                base = shade(face['flower'], 0.88)
            elif (dx, dy) == (7, 1):
                base = face['leaf']
        if tone != 0 and base in (face['flower'], face['leaf']):
            base = shade(base, 0.9)
    elif kind == 'trellis':
        # A diamond lattice every 8px, a dot in each diamond's heart.
        if (x + d) % 8 == 0 or (x - d) % 8 == 0:
            base = face['lattice'] if tone == 0 else shade(face['lattice'], 0.9)
        elif x % 8 == 4 and d % 8 == 0:
            base = face['dot']
    elif kind == 'shored':
        # Shored earth: long rough-cut lagging planks in 4px courses, packed earth in the gaps and
        # where a plank has rotted out, held by a squared post every 16px. 16-periodic in depth.
        row = (d // 4) % 4
        dim = 1.0 if tone == 0 else 0.9
        px = x % T
        if px in (11, 12, 13):
            base = shade(face['post'], (1.18 if px == 11 else 0.78 if px == 13 else 1.0) * dim)
            if d % 8 == 5 and px == 12:
                base = shade(face['earth'], dim)  # a spike head
        elif d % 4 == 3 or px == 14 or (px + row * 5) % 11 == 3 and row % 2 or (row == 2 and 2 <= px <= 6):
            base = shade(face['earth'], dim)
            if ihash('pebble', px, d % T) % 6 == 0:
                base = shade(face['earth'], 1.3 * dim)
        elif d % 4 == 1 and ihash('grain', px // 3, row) % 3 == 0:
            base = shade(face['grain'], dim)
        elif d % 4 == 0:
            base = shade(base, 1.08)  # the plank's sunlit upper edge
    elif kind == 'logs':
        # Stacked round logs, 5/5/6px courses per 16px of depth (uneven, like real logs): a sunlit
        # crown, the body with grain dashes and the odd knot, a shadowed underside, then a light line
        # of chinking between courses.
        dd = d % T
        top, h = (0, 5) if dd < 5 else (5, 5) if dd < 10 else (10, 6)
        r = dd - top
        course = top // 5
        dim = 1.0 if tone == 0 else 0.9
        if r == h - 1:
            base = shade(face['joint'], dim)
        elif r == 0:
            base = shade(base, 1.14)
        elif r == h - 2:
            base = shade(base, 0.74)
        elif ihash('knot', course, x // 4) % 7 == 0 and x % 4 == 1 and r == 2:
            base = shade(face['grain'], 0.8 * dim)
        elif ihash('grain', course, r, x // 3) % 3 == 0:
            base = shade(face['grain'], dim)
    elif kind == 'studs':
        # An unfinished wall: 2x4 studs every 8px (lit west edge, shadow cast east onto the sheathing)
        # over plywood sheathing with streaky grain, a sheet seam every 16px behind a stud, and a
        # fire block nailed between the studs, alternate bays staggered. 16-periodic in depth.
        px = x % 8
        dd = d % T
        dim = 1.0 if tone == 0 else 0.9
        bay = x // 8 % 2
        if px in (3, 4):
            base = shade(face['stud'], (1.12 if px == 3 else 1.0) * dim)
            if ihash('knot', x // 8, dd // 3) % 9 == 0 and px == 4 and dd % 3 == 1:
                base = shade(face['grain'], 0.85 * dim)
        elif dd in ((5, 6) if bay == 0 else (6, 7)):
            base = shade(face['stud'], (1.06 if dd == (5 if bay == 0 else 6) else 0.84) * dim)
        elif px == 5:
            base = shade(base, 0.78)
        elif ihash('ply', dd, x // 5 + (dd % 3)) % 4 == 0:
            base = shade(face['grain'], dim)
        if dd == (7 if bay == 0 else 8) and px not in (3, 4):
            base = shade(base, 0.82)  # the block's shadow on the sheathing under it
    elif kind == 'planks':
        # Weathered vertical boards, 5/5/6px wide per 16px: a dark gap between boards, a lit west edge,
        # grain dashes, a nail pair near the top and a staggered butt joint per board; damp wicking up
        # from the foot in streaks, moss in the bottom rows. 16-periodic in depth.
        px = x % T
        dd = d % T
        dim = 1.0 if tone == 0 else 0.9
        left, w = (0, 5) if px < 5 else (5, 5) if px < 10 else (10, 6)
        r = px - left
        board = left // 5
        # The foot: the base outline, or (a 1-high run, its face running off the cell) the cell's bottom.
        foot = next((k for k in range(8) if y + k < T and cell.is_face_base(x, y + k)), None)
        if foot is None and not cell.name.startswith(FACE_CONTINUATION_PREFIXES) and T - 1 - y < 8 \
                and all(cell.c[yy, x] == FACE for yy in range(y, T)):
            foot = T - 1 - y
        if r == w - 1:
            base = shade(face['seam'], dim)
        elif dd == (3, 11, 7)[board] and board != 1:
            base = shade(face['seam'], 1.1 * dim)
        elif r == 0:
            base = shade(base, 1.1)
        elif dd == (3, 11, 7)[board] - 2 and r == w // 2 - 1 and board != 1:
            base = face['nail']
        elif ihash('grain', board, r, dd // 3) % 4 == 0:
            base = shade(face['grain'], dim)
        if foot is not None and r != w - 1:
            damp = 2 + ihash('damp', px) % 6 if ihash('wet', px) % 3 == 0 else 1
            if foot < damp:
                base = mix(base, face['damp'], 0.55 - 0.06 * foot)
            moss = face['moss']
            if foot == 0 or foot == 1 and ihash('moss', px) % 3 or foot == 2 and ihash('moss', px, 2) % 4 == 0:
                base = shade(moss[ihash('tuft', px, foot) % len(moss)], dim)
    elif kind == 'barnboard':
        # Barn boards: 4px vertical boards in faded barn-red, the paint flaking to grey wood; the gap
        # between boards dark, or bright where daylight leaks through it (a soft glow either side); a
        # raw timber girt nailed across every 16px of depth; dirt and loose straw at the foot.
        px = x % T
        dd = d % T
        dim = 1.0 if tone == 0 else 0.9
        board, r = px // 4, px % 4
        lit = ihash('daylight', board, dd // 5) % 3 == 0
        lit_west = r == 0 and ihash('daylight', (board - 1) % 4, dd // 5) % 3 == 0
        if dd in (3, 4, 5):
            base = shade(face['girt'], (1.12 if dd == 3 else 0.8 if dd == 5 else 1.0) * dim)
            if dd == 4 and r == 1:
                base = face['nail']
        elif r == 3:
            base = face['light'] if lit else shade(face['seam'], dim)
        else:
            if ihash('flake', board, r, dd // 2) % 9 == 0 or periodic_noise(('bare', mat['name']), x, dd, 4) > 0.8:
                base = shade(face['wood'], dim)
            elif r == 0:
                base = shade(base, 1.08)
            elif ihash('grain', board, r, dd // 3) % 4 == 0:
                base = shade(base, 0.9)
            if (r == 2 and lit) or lit_west:
                base = mix(base, face['light'], 0.18)
            if dd == 6:
                base = shade(base, 0.82)  # the girt's shadow on the boards under it
        foot = next((k for k in range(3) if y + k < T and cell.is_face_base(x, y + k)), None)
        if foot is not None:
            straw = face['straw']
            if foot == 0 or ihash('straw', px, foot) % 3 == 0:
                base = shade(straw[ihash('stalk', px, foot) % len(straw)] if ihash('tuft', px) % 2 else face['dirt'], dim)
    elif kind == 'bars':
        # A cage: 1px bars every 3px with a crossbar every 8 rows, over the shadowed space beyond.
        # The 'beyond' is a fixed dim tone rather than any floor, so a cage reads right whatever room
        # it stands in.
        if x % 3 == 1 or d % 8 == 4:
            base = face['bar'] if x % 3 == 1 else face['rail']
        else:
            base = face['beyond']
        return base if not shadows or not cell.is_under_cap(x, y) else shade(base, 0.85)
    elif kind == 'glass':
        # Glass panes: mullion every 8px, a diagonal glint streak, no mottle.
        if x % 8 == 7:
            base = face['mullion']
        elif (x + d) % 11 in (0, 1):
            base = face['glint']
        bb = face.get('baseboard')
        if bb and (cell.is_face_base(x, y) or cell.is_face_base(x, min(T - 1, y + 1))):
            base = bb
        return base
    elif kind == 'greenhouse':
        # Greenhouse glazing: a white glazing bar every 8px (lit west edge, shaded east), a pane lap
        # every 8px of depth, a diagonal glint; a 3px painted kickboard at the foot (lit top rail),
        # the row of glass over it greened with algae. No mottle: glass stays clear.
        foot = next((k for k in range(3) if y + k < T and cell.is_face_base(x, y + k)), None)
        bar, kick = face['bar'], face['kick']
        if foot is not None:
            base = kick[2] if foot == 2 else kick[1] if x % 8 == 7 and foot == 1 else kick[0]
        elif x % 8 == 7:
            base = bar[0]
        elif x % 8 == 0:
            base = bar[1]
        elif d % 8 == 3:
            base = shade(bar[0], 0.9)
        elif y + 3 < T and cell.is_face_base(x, y + 3):
            base = face['algae'] if ihash('algae', x) % 3 else mix(base, face['algae'], 0.5)
        elif (x + d) % 11 in (0, 1):
            base = face['glint']
        if shadows and cell.is_under_cap(x, y):
            base = shade(base, 0.84)
        return base
    elif kind == 'diner':
        # Diner enamel, keyed to depth: a chrome cap trim and a pink pinstripe, mint panels with a seam
        # every 8px, a chrome strip band, two rows of 2px checker; below that (a tall wall) plain panel
        # down to a chrome kick plate at the foot.
        dim = 1.0 if tone == 0 else 0.92
        chrome = face['chrome']
        if d == 0 or d == 5:
            base = shade(chrome[0], dim)
        elif d == 1:
            base = shade(face['stripe'], dim)
        elif 6 <= d <= 9:
            base = shade(face['check'][(x // 2 + (d - 6) // 2) % 2], dim)
        elif d >= 10 and (cell.is_face_base(x, y) or cell.is_face_base(x, min(T - 1, y + 1))):
            base = shade(chrome[0] if cell.is_face_base(x, y) else chrome[1], dim)
        else:
            if x % face['seam_every'] == face['seam_every'] - 1:
                base = shade(face['seam'], dim)
            n = periodic_noise(('face', mat['name']), x, d % T, 4)
            base = shade(base, 1 + (n - 0.5) * 0.18 * face['mottle'] * 2)
        if shadows and cell.is_under_cap(x, y):
            base = shade(base, 0.86)
        return base
    elif kind == 'corrugated':
        base = corrugated(face, base, x, d, tone, face['rust_amount'], 'corr')
    elif kind == 'patchwork':
        base = patchwork(face, base, x, d, tone)
    elif kind == 'quonset':
        base = quonset(face, base, x, d, tone)
    elif kind == 'bunker_steel':
        base = bunker_steel(face, base, x, d, tone)
    elif kind == 'bunker_concrete':
        base = bunker_concrete(face, base, x, d, tone)
    elif kind == 'bunker_infested':
        base = bunker_infested(face, base, x, d, tone)
    elif kind == 'duct':
        base = duct(face, base, x, d, tone, cell, y)
    elif kind == 'tunnel_rock':
        base = tunnel_rock(face, base, x, d, tone, mat['name'])
    elif kind == 'shelled':
        base = shelled(face, base, x, d, tone)
    elif kind == 'rock':
        base = rock(face, base, x, d, tone, mat['name'])
        # Scree banked at the foot instead of a skirting: loose chips and dirt, ragged on top.
        foot = next((k for k in range(4) if y + k < T and cell.is_face_base(x, y + k)), None)
        if foot is not None and foot <= 1 + ihash('scree', x) % 3:
            scree = face['scree']
            base = shade(scree[ihash('chip', x, foot) % len(scree)], 1.0 if tone == 0 else 0.9)
    elif kind == 'sewer_arch':
        base = sewer_arch(face, base, x, d, tone, cell, y)
    elif kind == 'damask':
        base = damask(face, base, x, d, tone)
    elif kind == 'crypt':
        base = crypt(face, base, x, d, tone, cell, y)
    elif kind == 'ossuary':
        base = ossuary(face, base, x, d, tone, cell, y)
    # --- mines ---
    elif kind == 'wet_rock':
        base = wet_rock(face, base, x, d, tone, mat['name'], cell, y)
    elif kind == 'crystal_rock':
        return crystal_rock(face, base, x, d, tone, mat['name'], cell, y, shadows)
    # --- end mines ---
    elif kind in ('panel', 'steel'):
        if x % face['seam_every'] == face['seam_every'] - 1:
            base = face['seam'] if tone == 0 else shade(face['seam'], 0.92)
        elif kind == 'steel' and x % face['seam_every'] == 0 and d % 4 == 1:
            base = face['rivet']

    # Mottle: subtle 16-periodic grime, keyed to the main tone only so the alt tones keep reading
    # as the template's own shading.
    m = face.get('mottle', 0)
    if m and base not in (face.get('joint'), face.get('seam'), *(face['dado'][k] for k in ('joint', 'stripe') if 'dado' in face)):
        n = periodic_noise(('face', mat['name']), x, d % T, 4)
        base = shade(base, 1 + (n - 0.5) * 0.18 * m * 2)

    # Drop-ceiling edge trim: the angle strip along the top of a wall's face, its shadow line under it.
    trim = face.get('ceiling_trim')
    if trim and d in (0, 1):
        base = trim[d] if tone == 0 else shade(trim[d], 0.92)

    # Baseboard: 2px skirting where the wall stands on its base outline.
    bb = face.get('baseboard')
    if bb and (cell.is_face_base(x, y) or cell.is_face_base(x, min(T - 1, y + 1))):
        base = bb

    if shadows:
        if cell.is_under_cap(x, y):
            base = shade(base, 0.82)  # the cap's overhang shading the top of the face
        if cell.is_face_base(x, y) and not bb:
            base = shade(base, 0.88)  # contact shadow where the wall meets the floor
    return base


def log_ends(cell):
    """The cap pixels where a horizontal and a vertical cap stroke cross (both runs longer than a
    band is wide), plus their centre under the key None. Cached on the cell."""
    if not hasattr(cell, '_log_ends'):
        def run(x, y, dx, dy):
            n = 1
            for sgn in (1, -1):
                k = 1
                while 0 <= x + sgn * dx * k < T and 0 <= y + sgn * dy * k < T \
                        and cell.c[y + sgn * dy * k, x + sgn * dx * k] == CAP:
                    n += 1
                    k += 1
            return n
        runs = {(x, y): (run(x, y, 1, 0) > 6, run(x, y, 0, 1) > 6)
                for y in range(T) for x in range(T) if cell.c[y, x] == CAP}
        pts = [p for p, (h, v) in runs.items() if h and v]
        # A crossing only where both arms leave it — not a solid cap block (a mass, a pier head).
        if not ((True, False) in runs.values() and (False, True) in runs.values()):
            pts = []
        ends = {p: True for p in pts}
        if pts:
            ends[None] = (sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts))
        cell._log_ends = ends
    return cell._log_ends


def cap_colour(mat, cell, x, y, shadows):
    cap = mat['cap']
    base = cap['ramp'][cell.t[y, x]]
    if cap['joints']:
        along = x if cell.cap_orient(x, y) == 0 else y
        if along in cap['joints']:
            base = cap['joint']
    if cap.get('grain') and base != cap.get('joint'):
        # Grain dashes along the cap's stroke: the top of the uppermost log seen from above. Where the
        # cap turns a corner, the crossing logs' sawn ends: end-grain rings round the crossing's middle.
        ends = log_ends(cell)
        if (x, y) in ends:
            cx, cy = ends[None]
            ring = int(max(abs(x - cx), abs(y - cy)) + 0.5)
            base = cap['end'] if ring % 2 == 0 else shade(cap['end'], 0.8)
        else:
            o = cell.cap_orient(x, y)
            along, across = (x, y) if o == 0 else (y, x)
            if across % 2 == 1 and ihash('capgrain', across, along // 3) % 3 == 0:
                base = cap['grain']
    flesh = cap.get('flesh')
    if flesh:
        # An infested wall's top, crusted with flesh: membrane patches over the plate, a dark vein rim round each.
        n = 0.5 * periodic_noise(('capflesh', mat['name']), x, y, 2) + 0.5 * periodic_noise(('capflesh2', mat['name']), x, y, 4)
        if n > 1 - flesh['amount'] * 0.9:
            base = flesh['ramp'][cell.t[y, x]] if n > 1 - flesh['amount'] * 0.87 else flesh['vein']
    broken = cap.get('broken')
    if broken:
        # A shelled wall's broken-down top: exposed aggregate, fractured pockets where it crumbled away,
        # rusted rebar ends poking up through it.
        h = ihash('capagg', x, y) % 8
        base = broken['rubble'][0] if h == 0 else broken['rubble'][1] if h == 1 else base
        if periodic_noise(('capbreak', mat['name']), x, y, 4) > 0.7:
            base = shade(base, 0.7)
        if ihash('rebar', x // 4, y // 4) % 4 == 0 and (x % 4, y % 4) in ((1, 1), (2, 1)):
            base = broken['rebar'] if x % 4 == 1 else shade(broken['rebar'], 1.25)
    rough = cap.get('rough')
    if rough:
        # Raw rock seen from above: lumpy knobs (lit north-west, shaded south-east) split by dark crevices,
        # and a ragged, organic edge — the rim crumbles darker in uneven bites wherever it meets the outline.
        fid, dist, gap, (sx, sy), fid2 = rock_facets(('cap', mat['name']), x, y, 8, 2.5)
        kfid, kdist, kgap, (ksx, ksy), _ = rock_facets(('capknob', mat['name']), x, y, 4, 1.5)
        if gap < 0.8 and ihash('crevice', *sorted((fid, fid2))) % 3 == 0:
            base = rough['crevice']
        else:
            k = (0.92 + (ihash('lump', *fid) % 4) * 0.04) * (1 + max(-4.0, min(4.0, sx + sy)) * 0.025)
            base = shade(base, k * (0.9 if kgap < 0.6 and ihash('knobc', *kfid) % 2 else 1.04 if ksx + ksy > 1.5 else 1.0))
        rim = min((abs(dx) + abs(dy) for dx in range(-3, 4) for dy in range(-3, 4)
                   if abs(dx) + abs(dy) <= 3 and cell.at(x + dx, y + dy) == OUTLINE), default=9)
        bite = 1 + ihash('bite', x // 2, y // 2) % 3
        if rim <= bite:
            base = rough['rim'] if rim == 1 else mix(base, rough['rim'], 0.5)
    n = periodic_noise(('cap', mat['name']), x, y, 4)
    base = shade(base, 1 + (n - 0.5) * 0.08)
    if shadows and cell.at(x, y + 1) == OUTLINE and cell.at(x, y + 2) == FACE:
        base = shade(base, 0.94)  # the cap's south lip, just before it drops to the face
    return base


def floor_colour(mat, cell, x, y):
    # No texture of our own: the template floor carries its own baked noise (the per-pixel scale),
    # dampened in paint() so it stays as subtle on a saturated floor as it is on the grey template.
    return mat['floor'][cell.t[y, x]]


# How far the template's OUTLINE pixels step down from the material colour beside them. The template draws
# a 1px outline round every piece only so its seams show while it is authored: shipped, it is read for
# position (see Cell.is_face_base / is_under_cap) and recoloured from the material's own cap and face.
OUTLINE_STEP = dict(lip=0.84, cap_edge=0.85, face_edge=0.80, base=0.70, base_flat=0.80)


def outline_colour(mat, cell, x, y, shadows):
    """What an OUTLINE pixel of the template becomes: no hard line, only a step of the material's own colour."""
    up, down = cell.at(x, y - 1), cell.at(x, y + 1)
    if up == CAP and down == CAP:  # the band line across a corner post: the cap runs straight through
        return cap_colour(mat, cell, x, y, shadows)
    if up == CAP and down == FACE:  # cap/face boundary: the cap's lip over the face
        return shade(cap_colour(mat, cell, x, y - 1, shadows), OUTLINE_STEP['lip'])
    if up == FACE and down not in (CAP, FACE):  # the face's foot against the floor: contact shadow
        return shade(face_colour(mat, cell, x, y - 1, shadows), OUTLINE_STEP['base' if shadows else 'base_flat'])
    for r in (1, 2):  # silhouette against floor or void: the nearest wall pixel, a step darker
        near = [(abs(dx) + abs(dy), dx, dy) for dx in range(-r, r + 1) for dy in range(-r, r + 1)
                if (dx or dy) and cell.at(x + dx, y + dy) in (CAP, FACE)]
        if near:
            _, dx, dy = min(near, key=lambda n: (n[0], cell.at(x + n[1], y + n[2]) != CAP, n[1:]))
            if cell.at(x + dx, y + dy) == CAP:
                return shade(cap_colour(mat, cell, x + dx, y + dy, shadows), OUTLINE_STEP['cap_edge'])
            return shade(face_colour(mat, cell, x + dx, y + dy, shadows), OUTLINE_STEP['face_edge'])
    return mat['outline'][0]  # void


def paint(cell, mat, shadows=True):
    """The cell re-skinned in `mat`, as an RGBA array."""
    out = np.zeros((T, T, 4), np.uint8)
    for y in range(T):
        for x in range(T):
            cls = cell.c[y, x]
            if cls == EMPTY:
                continue
            if cls == OUTLINE:
                col = outline_colour(mat, cell, x, y, shadows)
            elif cls == CAP:
                col = cap_colour(mat, cell, x, y, shadows)
            elif cls == FACE:
                col = face_colour(mat, cell, x, y, shadows)
            else:
                col = floor_colour(mat, cell, x, y)
            # The template's own off-anchor shading (floor noise, outline highlights), re-applied —
            # at half strength on the floor, where the grey master's noise reads louder on colour.
            s = float(cell.s[y, x])
            if cls == FLOOR:
                s = 1 + (s - 1) * 0.5
            out[y, x] = (*shade(col, s), 255)
    return out


def check(cell, im, mname, mat=None):
    """The painted piece is opaque exactly where the template is, and keeps no hard outline colour."""
    if ((cell.c == EMPTY) != (im[..., 3] == 0)).any():
        raise SystemExit(f'{mname} {cell.name}: painted silhouette differs from the template')
    if mat is not None and (cell.c == CAP).any() | (cell.c == FACE).any():
        hard = (cell.c == OUTLINE) & (im[..., :3] == np.array(mat['outline'][0], np.uint8)).all(-1)
        near = np.array([[any(cell.at(x + dx, y + dy) in (CAP, FACE) for dx in (-1, 0, 1) for dy in (-1, 0, 1))
                          for x in range(T)] for y in range(T)])
        if (hard & near).any():
            raise SystemExit(f'{mname} {cell.name}: hard outline colour left beside the wall')


# --- mines ---
def wet_rock(face, base, x, d, tone, key, cell, y):
    """Flooded mine rock (the Mines' drowned levels): the `rock` face, darker and running wet — a glossy sheen on
    each lump's lit crown, dark water streaks trickling down from the fissures, a pale mineral tide line low on a
    tall wall (the rock under it soaked darker), slime and algae furring the foot. 16-periodic in x; the streaks
    and the tide follow true depth."""
    dd = d % T
    dim = 1.0 if tone == 0 else 0.9
    key = 'mine-rock'  # mine-rock's own lumps and fissures, so the two join and read as one rock, wet
    c = rock(face, base, x, d, tone, key)
    fid, dist, gap, (sx, sy), fid2 = rock_facets((key, 'block'), x, dd, 8, 2.5)
    fissure = gap < 0.8 and ihash(key, 'split', *sorted((fid, fid2))) % 3
    if not fissure and gap > 1.0 and ihash(key, 'gloss', *fid) % 3 == 0:
        if 2.2 <= sy <= 3.0 and abs(sx) <= 0.8:
            c = shade(face['sheen'], dim)  # the wet glint on the lump's crown
        elif 1.4 <= sy <= 3.8 and abs(sx) <= 2.2:
            c = mix(c, face['sheen'], 0.2)
    for i, sx0 in enumerate((1 + ihash(key, 'drip', 0) % 3, 6 + ihash(key, 'drip', 1) % 3, 11 + ihash(key, 'drip', 2) % 3)):
        if x != sx0:
            continue
        # A thin trickle: one or two straight runs down from a fissure, of varying length, the odd gap.
        for seg in range(2):
            start = (ihash(key, 'dripstart', i, seg) % 8) + seg * 12
            length = 4 + ihash(key, 'driplen', i, seg) % 9
            if start <= d < start + length and ihash(key, 'dripgap', i, d) % 6:
                c = mix(c, face['wet'], 0.66 if d > start else 0.36)
    tide = 19 + (1 if ihash(key, 'tide', x // 3) % 3 == 0 else 0)
    if d == tide:
        c = shade(face['tide'], dim * (0.9 if ihash(key, 'salt', x) % 4 == 0 else 1.0))
    elif d == tide + 1:
        c = mix(c, face['tide'], 0.35)
    elif d > tide + 1:
        c = shade(mix(c, face['slime'][2], 0.22), 0.84)
    slime = face['slime']
    foot = next((j for j in range(5) if y + j < T and cell.is_face_base(x, y + j)), None)
    if foot is not None:
        if foot <= 1 or foot == 2 and ihash(key, 'ooze', x) % 2 or foot == 3 and ihash(key, 'ooze', x) % 4 == 0:
            c = shade(slime[1] if (foot, ihash(key, 'sheen', x) % 4) == (1, 0) else slime[0], dim * (0.85 if foot == 0 else 1.0))
        else:
            c = mix(c, slime[2], 0.4)
    return c


_CRYSTAL_MASKS = {}


def crystal_mask(key):
    """The geode wall's crystal clusters, by (x, true face depth): hexagonal prisms (a lit ridge, a lit facet, a
    shaded facet, the lit tip) grown up and out of the rock in fans, a dark rim cut round each, a faint glow on
    the rock about them. Wraps in x (16-periodic); clusters sit at a 1-high face's depth and down a tall wall."""
    if key in _CRYSTAL_MASKS:
        return _CRYSTAL_MASKS[key]
    prisms = []
    # Uneven within the 16px period (a piece knows nothing of its place along a run): one big fan, a mid pair and
    # lone shards of different sizes, so a run reads as scattered growth rather than one stamp per cell.
    clusters = [(14 + ihash(key, 'cx0') % 2, 9, 2, 1.55), (5 + ihash(key, 'cx1') % 2, 6, 1, 0.75),
                (7 + ihash(key, 'cx2') % 3, 23, 3, 1.4), (1, 17, 1, 0.9), (13, 26, 1, 0.7)]
    for i, (cx, cy, n, w) in enumerate(clusters):
        for j in range(n):
            a = math.radians((j - (n - 1) / 2) * 34 + (ihash(key, 'ang', i, j) % 15 - 7))
            length = (4 + ihash(key, 'len', i, j) % 3) * (1.25 if j == n // 2 else 1.0) * (w / 1.4) ** 0.5
            prisms.append((cx, cy, math.sin(a), -math.cos(a), length, w * (1.0 if j == n // 2 else 0.85)))
    mask = {}
    for d in range(32):
        for x in range(T):
            for ox in (-T, 0, T):
                px, py = x + ox, d
                for (bx, by, ux, uy, length, w) in prisms:
                    vx, vy = px - bx, py - by
                    t = vx * ux + vy * uy
                    s = vx * uy - vy * ux  # signed distance across the axis: < 0 the lit west facet
                    if t < -0.6 or t > length:
                        continue
                    hw = w * min(1.0, (length - t) / 1.6)
                    if abs(s) <= hw:
                        code = 'tip' if length - t < 1.2 else 'ridge' if abs(s) < 0.45 else 'lit' if s < 0 else 'shade'
                        if t < 0.6:
                            code = 'base'
                        mask[(x, d)] = code
    solid = set(mask)
    for d in range(32):
        for x in range(T):
            if (x, d) in solid:
                continue
            near = min((abs(dx) + abs(dy) for dx in range(-2, 3) for dy in range(-2, 3)
                        if ((x + dx) % T, d + dy) in solid), default=9)
            if near == 1:
                mask[(x, d)] = 'rim'
            elif near == 2:
                mask[(x, d)] = 'glow'
    _CRYSTAL_MASKS[key] = mask
    return mask


def crystal_rock(face, base, x, d, tone, key, cell, y, shadows):
    """A deep geode cavern's wall: the `rock` face in near-black violet-grey, muted pale cyan-violet crystal
    facets breaking out of it in flat cel tones (no gradient, a static cold glow on the rock round them), a
    rubble-and-shard foot. Mottle on the rock only, so the crystals stay flat. Shadows applied here."""
    dim = 1.0 if tone == 0 else 0.9
    lit, mid, dark, core = face['crystal']
    code = crystal_mask(key).get((x, d))
    if code in ('ridge', 'tip'):
        c = shade(lit, dim)
    elif code == 'lit':
        c = shade(mid, dim)
    elif code == 'shade':
        c = shade(dark, dim)
    elif code == 'base':
        c = shade(core, dim)
    else:
        c = rock(face, base, x, d, tone, key)
        n = periodic_noise(('face', key), x, d % T, 4)
        c = shade(c, 1 + (n - 0.5) * 0.18 * face['mottle'] * 2)
        if code == 'rim':
            c = shade(face['fissure'], dim)
        elif code == 'glow':
            c = mix(c, face['glow'], 0.3)
        elif ihash(key, 'shard', x, d % T) % 61 == 0:
            c = shade(mid, dim)  # a lone shard glinting in the rock
        foot = next((j for j in range(4) if y + j < T and cell.is_face_base(x, y + j)), None)
        if foot is not None and foot <= 1 + ihash(key, 'scree', x) % 3:
            scree = face['scree']
            c = shade(scree[ihash(key, 'chip', x, foot) % len(scree)], dim)
    if shadows:
        if cell.is_under_cap(x, y):
            c = shade(c, 0.82)
        if cell.is_face_base(x, y):
            c = shade(c, 0.88)
    return c
# --- end mines ---
