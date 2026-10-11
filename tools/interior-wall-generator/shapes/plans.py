"""
The floorplans every shaped piece is cut from and checked against. Base piece names only (no decor): decor and
weathered variants share their base piece's silhouette, so they take its tile.
"""
from mockup import PLANS, room, south_opening_plan

from template import T


def tall_door_plan():
    """A room whose north wall is 2-high (cap + face end) with a doorway through both rows."""
    plan = room(7, 6, doors=[3])
    w, h, floor, struct = plan
    for x in range(1, w - 1):
        if x != 3:
            struct[(x, 1)] = 'face_end'
    struct[(2, 1)], struct[(4, 1)] = 'face_end_east', 'face_end_west'
    floor[(3, 1)] = 'floor_plain_b'
    return plan


def mass_plans():
    return [('mass-wide', room(14, 9, doors=[2], mass=(3, 2, 8))), ('mass-narrow', room(10, 8, doors=[4], mass=(2, 3, 3)))]


def pier_plans():
    return [('piers', room(16, 11, doors=[4], piers=[(5, 4, 3), (11, 3, 4)], side_room=(5, 5), columns=[(8, 6)]))]


def all_plans():
    plans = {name: plan for name, plan in PLANS}
    plans['tall-door'] = tall_door_plan()
    plans['south-open'] = south_opening_plan(None, False)
    plans['south-open-tall'] = south_opening_plan(None, True)
    for name, plan in mass_plans() + pier_plans():
        plans[name] = plan
    return plans


def fallback_plan(piece):
    """A piece standing alone in a run of itself, floor all round: for the few pieces no floorplan places."""
    w, h = 7, 5
    floor = {(x, y): 'floor_plain_b' for x in range(w) for y in range(h)}
    struct = {(x, 2): piece for x in range(1, 6)}
    for pos in struct:
        floor.pop(pos, None)
    return w, h, floor, struct


FALLBACK_KEEP = lambda x, y: x == 3 + 1  # the middle placement of a fallback run (PAD cell offset 1)
