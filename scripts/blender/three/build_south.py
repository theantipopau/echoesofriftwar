"""Build the south country: the shipwrights of Carrow Strand, the charcoal-burners of Hollin Weald, the stepped tarns,
and the things that stand beside any road.

    npm run assets:south

Same helpers and output as build_world.py. Every design here is our own. The ship is put together the way real clinker
ships were: planks first, then ribs. Fronts face -Y, which becomes +Z in the game.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_world import (COLLIDERS, OUT, animal, ball, bark, boulder, box, branch, broadleaf, cards, collide, crenels, drum, export, finish, limb,  # noqa: E402
                         gable, hull, leaf_material, mass, material, planks, ring_crenels, rod, solid, stone, thatch, tumble)
from build_country import dark, moved, pale, plank_house, window  # noqa: E402
from build_east import speckled  # noqa: E402


def fresh():
    return speckled('FreshWood', (0.42, 0.27, 0.13), 51, 10)


def rope():
    return material('Rope', (0.32, 0.25, 0.14), rough=1)


def iron():
    return material('Iron', (0.30, 0.31, 0.33), 0.9, 0.42)


def canvas():
    return speckled('TarredSail', (0.36, 0.17, 0.10), 52, 5)


def strand(points, r, mat, sides=5):
    return [rod(a, b, r, r, mat, sides) for a, b in zip(points, points[1:])]


# --- the strand -------------------------------------------------------------------------------------

def ship_frame():
    """A ship half planked on its slip, with ribs going in, shores along both sides and a stage to work from."""
    wood, new, old = planks(), fresh(), dark()
    length, beam, depth = 18.0, 5.8, 3.0
    parts = moved([hull(length, beam, depth * 0.62, 1.1, new, 17)], (0, 0, 1.0))

    def rib(y, top):
        t = y / (length / 2)
        full = max(0.05, 1 - abs(t) ** 2.6)
        rise = 1.7 * abs(t) ** 2.4
        out = []
        for k in range(13):
            a = k / 12 * 2 - 1
            w = (beam / 2 - 0.12) * full * math.sin(min(1, abs(a) * 1.15) * math.pi / 2)
            out.append((math.copysign(w, a), y, 1.1 + rise * (0.35 + 0.65 * abs(a)) + depth * top * abs(a) ** 1.9))
        return out
    for i in range(15):
        y = -7.4 + i * 1.06
        parts += strand(rib(y, 1.0 if i % 3 else 1.14), 0.085, new, 6)
    # Keel, stem and stern in one long sweep.
    sweep = [(0, -10.4, 5.6), (0, -10.0, 4.2), (0, -9.3, 2.6), (0, -8.0, 1.5), (0, -5, 1.02), (0, 0, 0.92), (0, 5, 1.02), (0, 8.0, 1.5), (0, 9.3, 2.7), (0, 9.9, 4.4)]
    parts += strand(sweep, 0.17, new, 7) + [ball(p, (0.17, 0.17, 0.17), new, 8) for p in sweep]
    for y in range(-7, 8, 2):
        parts.append(mass((0, y, 0), (1.5, 0.42, 0.86), old, scale=0.5))
    for s in (-1, 1):
        for i, y in enumerate((-6, -3, 0, 3, 6)):
            parts.append(rod((s * 4.1, y + 0.3 * (i % 2), -0.1), (s * 2.35, y, 2.5), 0.10, 0.085, pale(), 7))
        for y in (-5.4, 0, 5.4):
            parts += [rod((s * 3.7, y, -0.2), (s * 3.7, y, 3.0), 0.09, 0.08, old, 6), rod((s * 4.9, y, -0.2), (s * 4.9, y, 3.0), 0.09, 0.08, old, 6), rod((s * 3.6, y, 2.0), (s * 5.0, y, 2.0), 0.07, 0.07, old, 6)]
        parts.append(mass((s * 4.3, 0, 2.06), (1.15, 12.2, 0.09), wood, scale=0.5))
        parts += [rod((s * 4.95, -5.4, 2.95), (s * 4.95, 5.4, 2.95), 0.035, 0.035, rope(), 5)]
        collide('ship_frame', s * 4.3, 0, 0, 1.3, 12.2, 3)
    parts += [mass((0.5 * k - 1, -11.6 - 0.32 * abs(k - 2), 0.12 * (k % 2)), (0.34, 3.4, 0.14), new, 6 * (k - 2), scale=0.5) for k in range(5)]
    rng = random.Random(5)
    for _ in range(60):  # shavings
        x, y = rng.uniform(-6, 6), rng.uniform(-12, 11)
        parts.append(box((x, y, 0.03), (0.16, 0.05, 0.02), new, turn=Matrix.Rotation(rng.random() * 6, 4, 'Z')))
    collide('ship_frame', 0, 0, 0, 5.4, 19, 5)
    finish('ship_frame', parts)


def boat_cottage():
    """A fisher's house with an old hull for its roof, keel to the sky."""
    wall, wood, glow = stone(), planks(), window
    length, width, high = 8.4, 4.4, 2.1
    parts = [mass((0, 0, -0.6), (width, length, high + 0.6), wall)]
    roof = hull(11.4, 5.9, 2.5, 0.9, planks(), 13)
    roof.data.transform(Matrix.Translation((0, 0, high + 2.75)) @ Matrix.Rotation(math.pi, 4, 'Y'))
    parts.append(roof)
    parts += strand([(0, -5.9, high + 1.9), (0, -4.8, high + 2.55), (0, -2.5, high + 2.84), (0, 2.5, high + 2.84), (0, 4.8, high + 2.55), (0, 5.9, high + 1.9)], 0.11, dark(), 6)
    parts += [gable_wall(s * (length / 2 - 0.05), width, high, wood) for s in (-1, 1)]
    parts += [box((0, -length / 2 - 0.06, 1.02), (1.05, 0.14, 2.05), dark()), box((0, -length / 2 - 0.12, 1.0), (0.86, 0.10, 1.9), wood), box((0.30, -length / 2 - 0.19, 1.0), (0.05, 0.05, 0.18), iron())]
    parts += glow(-1.45, -length / 2 - 0.05, 1.35, 'x', (0.55, 0.6)) + glow(1.45, -length / 2 - 0.05, 1.35, 'x', (0.55, 0.6))
    parts += [p for s in (-1, 1) for y in (-1.8, 1.6) for p in glow(s * (width / 2 + 0.02), y, 1.25, 'y', (0.6, 0.65))]
    parts += [mass((0.9, 2.5, high + 1.2), (0.75, 0.75, 2.3), wall), mass((0.9, 2.5, high + 3.5), (0.95, 0.95, 0.16), wall)]
    parts += [rod((s * (2.62 if abs(y) < 2 else 2.25), y, -0.3), (s * (2.62 if abs(y) < 2 else 2.2), y, high + 0.62), 0.09, 0.08, dark(), 6) for s in (-1, 1) for y in (-3.4, 0, 3.4)]
    parts += moved(net(1.7, 1.5), (2.32, 3.0, 1.75), 90)
    collide('boat_cottage', 0, 0, 0, width + 0.5, length + 0.3, 5)
    finish('boat_cottage', parts)


def gable_wall(y, width, z, mat):
    def build(bm):
        points = [(math.cos(math.pi * k / 10) * width * 0.5, math.sin(math.pi * k / 10) ** 0.8 * 2.2) for k in range(11)]
        for off in (-0.06, 0.06):
            bm.faces.new([bm.verts.new((x, y + off, z + h)) for x, h in points])
        layer = bm.loops.layers.uv.verify()
        for face in bm.faces:
            for loop in face.loops:
                loop[layer].uv = (loop.vert.co.x * 0.5, loop.vert.co.z * 0.5)
    return solid('end', build, mat, smooth=False)


def net(wide, high, drop=0.18):
    """Knotted net hung from its top edge, sagging in the middle."""
    out, cols, rows = [], 9, 7
    at = lambda c, r: ((c / cols - 0.5) * wide, 0.05 * math.sin(c * 1.3 + r), -r / rows * high - drop * math.sin(math.pi * c / cols) * (0.4 + r / rows))
    for c in range(cols + 1):
        out += strand([at(c, r) for r in range(rows + 1)], 0.008, rope(), 3)
    for r in range(rows + 1):
        out += strand([at(c, r) for c in range(cols + 1)], 0.008, rope(), 3)
    return out


def treadwheel_crane():
    """A man-powered crane: two people walk inside the wheel and the load goes up."""
    wood, old = planks(), dark()
    parts = [rod((s * 1.5, y, -0.3), (s * 0.5, y * 0.35, 6.4), 0.17, 0.13, old, 8) for s in (-1, 1) for y in (-1.6, 1.6)]
    parts += [mass((0, 0, 6.3), (1.6, 1.6, 0.24), wood, scale=0.5), mass((0, 0, -0.1), (4.2, 4.4, 0.32), wood, scale=0.5)]
    parts += [rod((0, 2.6, 5.4), (0, -4.6, 8.8), 0.17, 0.11, old, 8), rod((0, 0, 6.3), (0, 0, 8.0), 0.14, 0.14, old, 8), rod((0, 0.4, 6.5), (0, -2.6, 7.6), 0.08, 0.08, old, 6)]
    r, centre = 1.75, Vector((0, 0, 2.6))
    for s in (-0.62, 0.62):
        ring = [centre + Vector((s, math.cos(a) * r, math.sin(a) * r)) for a in (math.tau * k / 20 for k in range(21))]
        parts += strand(ring, 0.075, old, 6) + [rod(centre + Vector((s, 0, 0)), ring[k], 0.05, 0.05, old, 5) for k in range(0, 20, 4)]
    parts += [box(centre + Vector((0, math.cos(a) * r, math.sin(a) * r)), (1.24, 0.42, 0.05), wood, turn=Matrix.Rotation(a + math.pi / 2, 4, 'X')) for a in (math.tau * (k + .5) / 20 for k in range(20))]
    parts += [rod((-1.4, 0, 2.6), (1.4, 0, 2.6), 0.10, 0.10, old, 8), rod((0.95, 0, 2.6), (0.1, -0.3, 6.4), 0.025, 0.025, rope(), 5), rod((0, -4.5, 8.7), (0, -4.5, 3.1), 0.025, 0.025, rope(), 5)]
    parts += [ball((0, -4.55, 8.6), (0.10, 0.22, 0.22), iron(), 10), ball((0, -4.5, 3.0), (0.07, 0.07, 0.12), iron(), 8)]
    parts += [mass((0, -4.5, 1.9), (0.42, 2.6, 0.42), fresh(), 18, scale=0.5)] + [rod((0, -4.5, 3.0), (x, -4.5 + y, 2.3), 0.02, 0.02, rope(), 4) for x, y in ((-0.22, 0.75), (0.22, -0.75))]
    collide('treadwheel_crane', 0, 0, 0, 3.4, 3.8, 6)
    finish('treadwheel_crane', parts)


def sail_loft():
    """A long open shed where sails are cut and rope is laid."""
    wood, old = planks(), dark()
    parts = [gable(6.2, 15, 2.9, 3.2, thatch(), 0.6), mass((2.95, 0, 0), (0.12, 14.8, 3.2), wood, scale=0.5), mass((0, 7.35, 0), (6, 0.12, 3.2), wood, scale=0.5)]
    parts += [rod((x, y, -0.3), (x, y, 3.3), 0.13, 0.12, old, 7) for x in (-2.95, 2.95) for y in (-7.3, -3.65, 0, 3.65, 7.3)]
    parts += [rod((-3, y, 3.15), (3, y, 3.15), 0.10, 0.10, old, 6) for y in (-7.3, -3.65, 0, 3.65, 7.3)]
    sail = canvas()
    for i, y in enumerate((-5.4, -1.8, 1.9)):
        def sheet(bm, y=y, i=i):
            rows = [[bm.verts.new((-2.2 + 4.2 * u / 8, y + 0.16 * math.sin(u * 1.1 + i) * v / 6 + 0.1 * math.sin(v), 3.05 - v / 6 * (2.2 - 0.25 * i) - 0.12 * math.sin(math.pi * u / 8))) for u in range(9)] for v in range(7)]
            for a, b in zip(rows, rows[1:]):
                for k in range(8):
                    bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
        sail.use_backface_culling = False
        parts.append(solid('sail', sheet, sail))
    parts += [strand_coil((-2.0, y, 0), 0.46) for y in (4.2, 5.6)]
    parts += [mass((0.6, 4.9, 0.8), (1.2, 3.6, 0.1), wood, scale=0.5)] + [rod((0.6 + x, 4.9 + y, 0), (0.6 + x, 4.9 + y, 0.82), 0.06, 0.06, old, 6) for x in (-.5, .5) for y in (-1.6, 1.6)]
    collide('sail_loft', 2.95, 0, 0, 0.3, 14.8, 3.2)
    collide('sail_loft', 0, 7.35, 0, 6, 0.3, 3.2)
    for y in (-7.3, -3.65, 0, 3.65):
        collide('sail_loft', -2.95, y, 0, 0.35, 0.35, 3.2)
    finish('sail_loft', parts)


def strand_coil(at, r):
    turns = [(at[0] + math.cos(a) * (r - 0.03 * (k // 16)), at[1] + math.sin(a) * (r - 0.03 * (k // 16)), at[2] + 0.05 + 0.075 * (k // 16)) for k, a in enumerate(math.tau * i / 16 for i in range(16 * 5 + 1))]
    from build_world import join
    return join(strand(turns, 0.042, rope(), 5), 'coil')


def tide_fort():
    """The Stannard: eight close-set drum towers on a rock, the taller four with a watch-turret, and a long stair up from the bridge."""
    name, wall, void, wood = 'tide_fort', stone(), material('Void', (0.01, 0.01, 0.012), rough=1), planks()
    parts, wide, deep = [], 23.0, 13.0
    spots = [(-wide, -deep), (-wide / 3, -deep - 1.5), (wide / 3, -deep - 1.5), (wide, -deep), (wide, deep), (wide / 3, deep + 1.5), (-wide / 3, deep + 1.5), (-wide, deep)]
    for i, (a, b) in enumerate(zip(spots, spots[1:] + spots[:1])):
        a, b = Vector(a), Vector(b)
        mid, span, turn = (a + b) / 2, (b - a).length, math.degrees(math.atan2(b.y - a.y, b.x - a.x))
        if i == 7:  # the west side holds the gate
            for s in (-1, 1):
                parts.append(mass((-wide, s * (deep / 2 + 1.1), -5), (2.4, deep - 2.2, 14.5), wall))
                collide(name, -wide, s * (deep / 2 + 1.1), -5, 2.4, deep - 2.2, 15)
            parts.append(mass((-wide, 0, 4.4), (2.4, 4.6, 5.1), wall))
            collide(name, -wide, 0, 4.4, 2.4, 4.6, 5)
            parts += crenels((-wide - 0.9, -deep), (-wide - 0.9, deep), 9.5, wall)
            parts += [mass((-wide + 1.0, s * 1.9, 0), (2.1, 0.16, 4.2), wood, scale=0.5) for s in (-1, 1)]
            continue
        parts += [mass((*mid, -5), (span, 2.4, 14.5), wall, turn), mass((*mid, 9.0), (span, 2.7, 0.25), wall, turn)]
        out = Vector((mid.x * 0.4, mid.y)).normalized() * 0.95
        parts += crenels((a.x + out.x, a.y + out.y), (b.x + out.x, b.y + out.y), 9.5, wall)
        collide(name, mid.x, mid.y, -5, span, 2.4, 16, turn)
    for i, (x, y) in enumerate(spots):
        high = 16.5 if i in (0, 3, 4, 7) else 14
        parts += [drum((x, y, -6), 4.3, 3.7, high + 6, wall, 22), drum((x, y, high - 0.5), 3.75, 4.15, 0.55, wall, 22)] + ring_crenels((x, y), 3.9, high, wall, 11)
        if high > 15:
            tx, ty = x + 1.7 * (1 if x < 0 else -1), y + 1.2 * (1 if y < 0 else -1)
            parts += [drum((tx, ty, high - 1), 1.35, 1.25, 5.2, wall, 14), drum((tx, ty, high + 3.9), 1.3, 1.6, 0.4, wall, 14)] + ring_crenels((tx, ty), 1.4, high + 4.2, wall, 6)
        for k in range(3):
            a = math.atan2(y, x) + (k - 1) * 0.7
            parts.append(mass((x + math.cos(a) * 3.8, y + math.sin(a) * 3.8, 4.5 + 3 * k), (0.4, 0.18, 1.5), void, math.degrees(a)))
        for t in (0, 45):
            collide(name, x, y, -6, 6.6, 6.6, high + 7, t)
    # A hall against the seaward wall, and a well.
    parts += moved(plank_house(7, 17, 4.2, 3.6), (9, 5.2, 0), 90)
    collide(name, 9, 5.2, 0, 17, 7, 6)
    parts += [drum((-9, -3, 0), 1.0, 1.0, 0.9, wall, 14), drum((-9, -3, 0.9), 0.75, 0.75, 0.02, void, 14)]
    collide(name, -9, -3, 0, 2, 2, 1)
    pole = dark()
    for x, y, z in ((-wide, -deep, 16.5), (wide, deep, 16.5)):
        parts.append(rod((x, y, z), (x, y, z + 5.5), 0.07, 0.05, pole, 6))
        parts.append(flag((x, y, z + 5.3)))
    finish(name, parts)


def flag(at):
    cloth = material('TideFlag', (0.05, 0.16, 0.19), rough=1)
    cloth.use_backface_culling = False

    def build(bm):
        rows = [[bm.verts.new((at[0] + 0.12 * math.sin(k * 1.1) * k / 6, at[1] - 0.45 * k, at[2] - 1.5 * v / 3 * (1 - 0.05 * k))) for k in range(7)] for v in range(4)]
        for a, b in zip(rows, rows[1:]):
            for k in range(6):
                bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    return solid('flag', build, cloth)


def stone_arch():
    """Ten metres of road carried on one arch. Set end to end they make a long bridge. The road runs along Y."""
    wall, parts = stone(), []

    def side(bm):
        span, crown, deck = 3.7, 1.3, 0.0
        arch = [(math.cos(math.pi * k / 12) * span, -4.6 + math.sin(math.pi * k / 12) * (crown + 2.6)) for k in range(13)]
        layer = bm.loops.layers.uv.verify()
        for x in (-2.9, 2.9):
            for (y0, z0), (y1, z1) in zip(arch, arch[1:]):
                bm.faces.new([bm.verts.new(p) for p in ((x, y0, z0), (x, y1, z1), (x, y1, deck), (x, y0, deck))])
            for s in (-1, 1):
                bm.faces.new([bm.verts.new(p) for p in ((x, s * span, -9), (x, s * 5, -9), (x, s * 5, deck), (x, s * span, deck))])
        for (y0, z0), (y1, z1) in zip(arch, arch[1:]):
            bm.faces.new([bm.verts.new(p) for p in ((-2.9, y0, z0), (2.9, y0, z0), (2.9, y1, z1), (-2.9, y1, z1))])
        for s in (-1, 1):
            bm.faces.new([bm.verts.new(p) for p in ((-2.9, s * span, -9), (2.9, s * span, -9), (2.9, s * span, -4.6), (-2.9, s * span, -4.6))])
        bm.normal_update()
        for face in bm.faces:
            along = abs(face.normal.x) > 0.5
            for loop in face.loops:
                c = loop.vert.co
                loop[layer].uv = ((c.y if along else c.x) * 0.34, c.z * 0.34)
    wall.use_backface_culling = False
    parts += [solid('side', side, wall, smooth=False), mass((0, 0, -0.25), (5.8, 10, 0.3), wall)]
    for s in (-1, 1):
        parts += [mass((s * 2.75, 0, 0), (0.42, 10, 0.95), wall), mass((s * 2.75, 0, 0.95), (0.56, 10, 0.14), wall)]
        parts.append(drum((s * 2.9, 5, -9), 1.25, 1.0, 9.6, wall, 10, smooth=False))
        collide('stone_arch', s * 2.75, 0, -1, 0.5, 10, 2.2)
    collide('stone_arch', 0, 0, -0.6, 5.8, 10, 0.65)
    finish('stone_arch', parts)


def net_rack():
    parts = [rod((s * 1.9, 0, -0.3), (s * 1.75, 0, 2.25), 0.07, 0.05, pale(), 6) for s in (-1, 1)] + [rod((-2.1, 0, 2.15), (2.1, 0, 2.15), 0.05, 0.05, pale(), 6)]
    parts += moved(net(3.4, 1.7), (0, 0, 2.15))
    parts += [ball((x, 0.03, 0.42 + 0.05 * math.sin(x * 3)), (0.07, 0.07, 0.09), material('CorkWood', (0.42, 0.24, 0.12), rough=1), 7) for x in (-1.6, -1, -.4, .3, .9, 1.5)]
    collide('net_rack', 0, 0, 0, 4, 0.3, 2)
    finish('net_rack', parts)


def crab_pots():
    wicker, parts = material('Wicker', (0.36, 0.24, 0.11), rough=1), []
    for x, y, z, tilt in ((0, 0, 0, 0), (0.75, 0.1, 0, 0), (0.36, 0.05, 0.52, 0), (-0.75, 0.35, 0.28, 80)):
        pot = []
        for k in range(12):
            a = math.tau * k / 12
            pot += strand([(math.cos(a) * r, math.sin(a) * r, h) for r, h in ((0.34, 0), (0.37, 0.22), (0.27, 0.42), (0.10, 0.50))], 0.012, wicker, 4)
        for r, h in ((0.35, 0.02), (0.37, 0.15), (0.355, 0.28), (0.27, 0.42), (0.11, 0.50)):
            pot += strand([(math.cos(math.tau * k / 12) * r, math.sin(math.tau * k / 12) * r, h) for k in range(13)], 0.012, wicker, 4)
        parts += moved(pot, (x, y, z), 0, tilt)
    collide('crab_pots', 0.1, 0.1, 0, 1.8, 0.8, 0.9)
    finish('crab_pots', parts)


# --- the weald ----------------------------------------------------------------------------------------

def charcoal_clamp():
    """Wood stacked, turfed over and set to burn for a week without a flame."""
    turf, char, parts = speckled('ClampTurf', (0.10, 0.075, 0.045), 55), material('Char', (0.018, 0.016, 0.015), rough=1), []
    parts.append(boulder((0, 0, 0.2), (2.7, 2.7, 2.15), 8, 4, 0.10, turf))
    parts += [drum((0, 0, 2.05), 0.36, 0.28, 0.35, char, 10), ball((0, 0, 2.42), (0.24, 0.24, 0.04), material('ClampEmber', (0.9, 0.22, 0.03), glow=1.4), 8)]
    rng = random.Random(4)
    for k in range(46):
        a = math.tau * k / 46
        if 4.2 < a < 5.3:
            continue
        r, lean = 2.75 + rng.random() * 0.12, rng.uniform(0.7, 1.15)
        parts.append(rod((math.cos(a) * r, math.sin(a) * r, 0), (math.cos(a) * (r - lean * 0.45), math.sin(a) * (r - lean * 0.45), lean), 0.055, 0.045, pale(), 5))
    parts += [rod((s * 0.35, -3.6, -0.05), (s * 0.2, -1.7, 2.1), 0.045, 0.04, pale(), 5) for s in (-1, 1)] + [rod((-0.32 + k * 0.012, -3.4 + k * 0.32, 0.18 + k * 0.36), (0.32 - k * 0.012, -3.4 + k * 0.32, 0.18 + k * 0.36), 0.03, 0.03, pale(), 5) for k in range(5)]
    parts += [ball((3.2 + 0.3 * math.cos(k * 2.4), 1.0 + 0.4 * math.sin(k * 2.4), 0.12), (0.16, 0.11, 0.10), char, 6) for k in range(9)]
    collide('charcoal_clamp', 0, 0, 0, 5.2, 5.2, 2.2)
    collide('charcoal_clamp', 0, 0, 0, 5.2, 5.2, 2.2, 45)
    finish('charcoal_clamp', parts)


def burners_hut():
    """A cone of poles under bark and turf, with a door of hide."""
    skin, turf, parts = bark((0.17, 0.12, 0.08), 'HutBark'), speckled('ClampTurf', (0.10, 0.075, 0.045), 55), []
    top = Vector((0, 0.15, 3.7))
    for k in range(26):
        a = math.tau * k / 26
        foot = Vector((math.cos(a) * 2.1, math.sin(a) * 2.1, -0.1))
        door = abs((a - 1.5 * math.pi + math.pi) % math.tau - math.pi) < 0.32
        if not door:
            parts.append(rod(foot, top + Vector((math.cos(a) * 0.12, math.sin(a) * 0.12, 0)), 0.30, 0.10, skin, 6))
        parts.append(rod(foot.lerp(top, 0.86), foot.lerp(top, 1.16), 0.045, 0.035, pale(), 5))
    parts += [boulder((math.cos(a) * 2.0, math.sin(a) * 2.0, 0.15), (0.62, 0.62, 0.42), k, 3, 0.2, turf) for k, a in enumerate(math.tau * (i + 0.5) / 11 - math.pi / 2 for i in range(11)) if k not in (0, 10)]
    parts += [box((0, -1.55, 0.95), (1.0, 0.06, 1.8), material('WaterHide', (0.17, 0.105, 0.065), rough=1), turn=Matrix.Rotation(-0.42, 4, 'X')), rod((-0.62, -1.95, 0), (-0.12, -0.8, 2.3), 0.07, 0.06, dark(), 6), rod((0.62, -1.95, 0), (0.12, -0.8, 2.3), 0.07, 0.06, dark(), 6)]
    collide('burners_hut', 0, 0, 0, 3.6, 3.6, 3)
    finish('burners_hut', parts)


def moot_oak():
    """The oldest tree in the Weald: hollow, propped on crutches, with a ring of benches where its people settle their quarrels."""
    rng, wood = random.Random(77), bark((0.15, 0.115, 0.08), 'MootBark')
    leaf = leaf_material('MootLeaf', (0.15, 0.21, 0.06))
    parts, items = [], []
    for k in range(13):  # fused stems with a gap at the front for the door
        a = -math.pi / 2 + math.tau * (k + 0.5) / 13
        if k in (0, 12):
            continue
        out = Vector((math.cos(a), math.sin(a), 0))
        parts.append(branch([out * 3.7 + Vector((0, 0, -0.5)), out * 2.7 + Vector((0, 0, 0.7)), out * 2.15 + Vector((0, 0, 3.0)), out * 1.6 + Vector((0, 0, 6.2))], [0.85, 0.80, 0.78, 0.72], wood, 8))
    parts += [branch([(s * 1.9, -3.3, -0.4), (s * 1.45, -2.4, 1.2), (s * 0.7, -2.1, 3.4), (s * 0.5, -1.6, 6.2)], [0.7, 0.62, 0.72, 0.7], wood, 8) for s in (-1, 1)]
    parts += [ball((0, 0, 6.2), (2.2, 2.2, 1.0), wood, 16)]
    for k in range(9):
        a = math.tau * k / 9 + rng.uniform(-.2, .2)
        out, long = Vector((math.cos(a), math.sin(a), 0)), rng.uniform(7.0, 9.6)
        rise = rng.uniform(1.5, 6.5)
        pts = [Vector((0, 0, 6.0)) + out, out * long * 0.45 + Vector((0, 0, 7.2 + rise * 0.3)), out * long * 0.78 + Vector((0, 0, 7.0 + rise * 0.7)), out * long + Vector((0, 0, 7.4 + rise))]
        parts.append(branch(pts, [0.75, 0.5, 0.32, 0.07], wood, 8))
        if k % 3 == 0:
            foot = pts[1].lerp(pts[2], 0.5)
            parts.append(rod((foot.x * 1.03, foot.y * 1.03, -0.3), foot, 0.15, 0.11, pale(), 7))
        for f in range(4):
            b = pts[1].lerp(pts[3], 0.2 + f * 0.24)
            d = Vector((math.cos(a + (f - 1.5) * 1.2), math.sin(a + (f - 1.5) * 1.2), rng.uniform(0.2, 0.8))) * rng.uniform(1.8, 3)
            parts.append(branch([b, b + d * 0.5 + Vector((0, 0, 0.25)), b + d], [0.17, 0.10, 0.02], wood, 4))
            for _ in range(15):
                n = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.6))).normalized()
                items.append((b + d * rng.uniform(0.4, 1.1) + n * rng.uniform(0.4, 1.9), rng.uniform(1.5, 2.5), tumble(rng)))
    for _ in range(120):
        n = Vector((rng.gauss(0, 1), rng.gauss(0, 1), abs(rng.gauss(0, 0.6)))).normalized()
        items.append((Vector((0, 0, 9.6)) + Vector((n.x * 4.6, n.y * 4.6, n.z * 3.4)) * rng.uniform(0.4, 1), rng.uniform(1.6, 2.6), tumble(rng)))
    parts.append(cards(items, leaf, (0, 0, 7.0)))
    for k in range(8):
        a = -math.pi / 2 + math.tau * (k + 0.5) / 8
        parts += moved([mass((0, 0, 0.36), (2.6, 0.42, 0.12), fresh(), scale=0.5), mass((-0.95, 0, -0.1), (0.24, 0.36, 0.5), dark()), mass((0.95, 0, -0.1), (0.24, 0.36, 0.5), dark())], (math.cos(a) * 6.6, math.sin(a) * 6.6, 0), math.degrees(a) + 90)
    ribbons = [material(f'MootRibbon{i}', c, rough=1) for i, c in enumerate(((0.45, 0.06, 0.05), (0.50, 0.40, 0.12), (0.10, 0.22, 0.34)))]
    for k in range(18):
        a, r, z = rng.random() * 6.3, rng.uniform(3, 6), rng.uniform(5.4, 6.6)
        parts.append(box((math.cos(a) * r, math.sin(a) * r, z), (0.07, 0.015, rng.uniform(0.6, 1.2)), ribbons[k % 3], turn=Matrix.Rotation(a, 4, 'Z')))
    for a0 in range(30, 331, 50):
        a = math.radians(a0 - 90)
        collide('moot_oak', math.cos(a) * 2.6, math.sin(a) * 2.6, 0, 1.7, 1.9, 6, a0 - 90)
    finish('moot_oak', parts)


def hawthorn():
    may = leaf_material('MayBlossom', (0.46, 0.46, 0.34))
    broadleaf('hawthorn', 61, 4.0, 2.2, may, bark(), 0.20, 48, 1.15, 0.55)


# --- the tarns ------------------------------------------------------------------------------------------

def wind_harp():
    """Two leaning stones strung with gut. The wind plays them, and shepherds find their way home by the note."""
    grey, gold, parts = speckled('HarpStone', (0.25, 0.26, 0.25), 58, 2), material('Brass', (0.55, 0.36, 0.10), 0.8, 0.35), []

    def slabs(s):
        def build(bm):
            rows = []
            for k in range(8):
                t = k / 7
                x, w, d = s * (1.75 - 0.55 * t ** 2.2), 0.62 - 0.22 * t, 0.42 - 0.16 * t
                rows.append([bm.verts.new((x + cx * w * (1 + 0.10 * math.sin(k * 2 + cx)), cy * d * (1 + 0.12 * math.cos(k * 3 + cy)), -0.5 + t * 5.6)) for cx, cy in ((-.5, -.5), (0, -.62), (.5, -.5), (.6, 0), (.5, .5), (0, .62), (-.5, .5), (-.6, 0))])
            for a, b in zip(rows, rows[1:]):
                for i in range(8):
                    bm.faces.new((a[i], a[(i + 1) % 8], b[(i + 1) % 8], b[i]))
            bm.faces.new(rows[-1])
            layer = bm.loops.layers.uv.verify()
            for face in bm.faces:
                for loop in face.loops:
                    loop[layer].uv = ((loop.vert.co.x + loop.vert.co.y) * 0.4, loop.vert.co.z * 0.4)
        return solid('slab', build, grey, smooth=False)
    parts += [slabs(s) for s in (-1, 1)]
    for k in range(9):
        z = 0.9 + k * 0.44
        reach = 1.75 - 0.55 * ((z + 0.5) / 5.6) ** 2.2 - 0.2
        parts += [rod((-reach, 0, z - 0.22), (reach, 0, z + 0.22), 0.012, 0.012, gold, 4)]
        parts += [ball((s * reach, 0, z + s * 0.22), (0.05, 0.05, 0.05), gold, 6) for s in (-1, 1)]
    parts += [boulder((x, y, 0), (0.4, 0.35, 0.28), i, 3, 0.3, grey) for i, (x, y) in enumerate(((-2.6, 0.5), (-1.2, -0.9), (2.5, -0.6), (1.3, 0.9), (0.2, 1.1)))]
    for s in (-1, 1):
        collide('wind_harp', s * 1.65, 0, 0, 0.9, 0.7, 5)
    finish('wind_harp', parts)


def sod_house():
    """A tarn-keeper's house, dug into the slope, with grass on its roof and a front of dry stone."""
    dry, sod, wood = speckled('DryStone', (0.24, 0.24, 0.23), 59), speckled('SodTurf', (0.13, 0.17, 0.05), 60, 3), planks()
    parts = [mass((0, 0.3, -0.5), (6.2, 7.4, 2.7), dry), mass((0, -3.55, -0.5), (6.6, 0.6, 3.0), dry)]
    parts.append(gable(6.4, 7.8, 1.9, 2.2, sod, 0.55, 0.50))
    parts.append(gable_low(-3.7, 6.2, 1.8, 2.2, dry))
    parts.append(gable_low(4.0, 6.2, 1.8, 2.2, dry))
    parts += [box((0, -3.92, 0.98), (1.15, 0.12, 2.0), dark()), box((0, -3.98, 0.95), (0.92, 0.10, 1.8), wood)] + window(-1.9, -3.9, 1.25, 'x', (0.6, 0.55)) + window(1.9, -3.9, 1.25, 'x', (0.6, 0.55))
    rng, blades = random.Random(9), material('SodBlade', (0.24, 0.27, 0.08), rough=1)
    for _ in range(170):
        x, y = rng.uniform(-3.4, 3.4), rng.uniform(-4.1, 4.4)
        z = 2.25 + 1.9 * (1 - abs(x) / 3.2) + 0.14
        parts.append(rod((x, y, z - 0.1), (x + rng.uniform(-.1, .1), y + rng.uniform(-.1, .1), z + rng.uniform(0.15, 0.36)), 0.016, 0.002, blades, 3))
    parts += [drum((1.6, 2.2, 3.0), 0.42, 0.36, 1.5, dry, 9, smooth=False)]
    collide('sod_house', 0, 0.2, 0, 6.6, 8.0, 3.6)
    finish('sod_house', parts)


def gable_low(y, width, rise, z, mat):
    def build(bm):
        layer = bm.loops.layers.uv.verify()
        for off in (-0.1, 0.1):
            face = bm.faces.new([bm.verts.new(p) for p in ((-width / 2, y + off, z), (width / 2, y + off, z), (0, y + off, z + rise))])
            for loop in face.loops:
                loop[layer].uv = (loop.vert.co.x * 0.4, loop.vert.co.z * 0.4)
    return solid('gable', build, mat, smooth=False)


def sluice_gate():
    """A timber gate between one tarn and the next, wound up by a wheel."""
    old, wood, dry, parts = dark(), planks(), speckled('DryStone', (0.24, 0.24, 0.23), 59), []
    parts += [mass((s * 2.3, 0, -1.6), (1.7, 2.4, 2.7), dry) for s in (-1, 1)] + [rod((s * 1.45, 0, -1.5), (s * 1.45, 0, 2.9), 0.15, 0.13, old, 8) for s in (-1, 1)]
    parts += [mass((0, 0, -1.4), (2.8, 0.16, 2.5), wood, scale=0.5), mass((0, 0, 2.7), (3.6, 0.34, 0.34), old), mass((0, -0.75, 1.02), (6.2, 0.9, 0.10), wood, scale=0.5)]
    wheel = [(math.cos(math.tau * k / 14) * 0.55, -0.28, 2.0 + math.sin(math.tau * k / 14) * 0.55) for k in range(15)]
    parts += strand(wheel, 0.04, old, 6) + [rod((0, -0.28, 2.0), wheel[k], 0.03, 0.03, old, 5) for k in range(0, 14, 2)] + [rod((0, -0.4, 2.0), (0, 0.2, 2.0), 0.07, 0.07, iron(), 8), rod((-0.4, 0, 1.0), (-0.4, 0, 2.7), 0.02, 0.02, iron(), 4), rod((0.4, 0, 1.0), (0.4, 0, 2.7), 0.02, 0.02, iron(), 4)]
    collide('sluice_gate', 0, 0, -1.5, 6.2, 0.6, 3.4)
    finish('sluice_gate', parts)


# --- beside the road --------------------------------------------------------------------------------------

def fingerpost():
    parts = [rod((0, 0, -0.4), (0.04, 0, 2.9), 0.09, 0.07, dark(), 8), ball((0.04, 0, 2.95), (0.10, 0.10, 0.08), dark(), 8)]
    for z, turn, long in ((2.55, 14, 1.15), (2.18, 192, 1.0), (1.84, 96, 0.9)):
        def arm(bm, long=long):
            shape = [(0.05, -0.13), (long - 0.18, -0.13), (long, 0), (long - 0.18, 0.13), (0.05, 0.13)]
            rows = [[bm.verts.new((x, y, h)) for x, h in shape] for y in (-0.025, 0.025)]
            bm.faces.new(rows[0]); bm.faces.new(rows[1])
            for i in range(5):
                bm.faces.new((rows[0][i], rows[0][(i + 1) % 5], rows[1][(i + 1) % 5], rows[1][i]))
        parts += moved([solid('arm', arm, pale(), smooth=False)], (0.03, 0, z), turn)
        parts += moved([box((0.25 + 0.13 * k, s * 0.028, 0), (0.07, 0.01, 0.09 + 0.05 * (k % 2)), dark()) for k in range(int((long - 0.4) / 0.13)) for s in (-1, 1)], (0.03, 0, z), turn)
    parts += [boulder((0.05, 0, 0), (0.34, 0.30, 0.22), 2, 3, 0.3)]
    collide('fingerpost', 0, 0, 0, 0.3, 0.3, 2.9)
    finish('fingerpost', parts)


def way_shrine():
    """A roofed niche with a shelf for whatever a traveller can spare. It is not for any one god."""
    wall, old, parts = stone(), dark(), []
    parts += [mass((0, 0, -0.3), (1.3, 1.1, 0.6), wall), mass((0, 0.16, 0.3), (0.95, 0.5, 1.6), wall), mass((0, -0.12, 0.95), (0.95, 0.42, 0.12), wall)]
    parts += [mass((s * 0.42, -0.14, 1.07), (0.13, 0.34, 0.85), wall) for s in (-1, 1)] + [gable(1.35, 1.0, 0.55, 1.95, planks(), 0.12, 0.08)]
    wax, glow = material('Wax', (0.72, 0.64, 0.46), rough=0.6), material('CandleFlame', (1.0, 0.62, 0.18), glow=3)
    for x, h in ((-0.2, 0.16), (-0.05, 0.10), (0.16, 0.20)):
        parts += [rod((x, -0.2, 1.07), (x, -0.2, 1.07 + h), 0.025, 0.022, wax, 7), ball((x, -0.2, 1.10 + h), (0.012, 0.012, 0.030), glow, 6)]
    parts += [ball((0.05 + 0.05 * k, -0.27, 1.09), (0.022, 0.022, 0.022), material('Berry', (0.4, 0.03, 0.03), rough=0.4), 6) for k in range(3)]
    parts += [ball((0, 0.02, 1.35), (0.11, 0.05, 0.16), speckled('HarpStone', (0.25, 0.26, 0.25), 58, 2), 9)]
    collide('way_shrine', 0, 0, 0, 1.2, 1, 2.3)
    finish('way_shrine', parts)


def broken_cart():
    wood, old = planks(), dark()
    wheel = lambda: strand([(0, math.cos(math.tau * k / 16) * 0.58, math.sin(math.tau * k / 16) * 0.58) for k in range(17)], 0.045, old, 6) + [rod((0, 0, 0), (0, math.cos(math.tau * k / 8) * 0.58, math.sin(math.tau * k / 8) * 0.58), 0.03, 0.03, old, 5) for k in range(8)] + [rod((-0.09, 0, 0), (0.09, 0, 0), 0.08, 0.08, old, 8)]
    bed = [mass((0, 0, 0), (1.5, 2.6, 0.10), wood, scale=0.5)] + [mass((s * 0.75, 0, 0.1), (0.06, 2.6, 0.42), wood, scale=0.5) for s in (-1, 1)] + [rod((s * 0.35, -1.2, 0), (s * 0.3, -3.1, -0.15), 0.045, 0.035, old, 6) for s in (-1, 1)]
    parts = moved(bed, (0, 0, 0.62), 0, 19, 'Y') + moved(wheel(), (-0.92, 0.3, 0.58)) + moved(wheel(), (1.65, 1.0, 0.07), 20, 86, 'Y')
    parts += [mass((1.25, -0.6, 0.0), (0.5, 0.45, 0.42), wood, 25, scale=0.7), mass((2.0, -0.2, 0.0), (0.45, 0.45, 0.4), wood, -14, scale=0.7), boulder((1.0, 0.8, 0.12), (0.32, 0.24, 0.2), 4, 3, 0.1, canvas())]
    collide('broken_cart', 0, 0, 0, 2.0, 2.8, 1.1)
    finish('broken_cart', parts)


def stile():
    parts = [rod((s * 0.65, 0, -0.4), (s * 0.65, 0, 1.45), 0.07, 0.06, dark(), 6) for s in (-1, 1)] + [rod((-0.75, 0, z), (0.75, 0, z), 0.05, 0.045, pale(), 6) for z in (0.45, 0.80, 1.12)]
    parts += [mass((0, 0, 0.30), (0.34, 1.5, 0.08), planks(), 20, scale=0.5), mass((0, 0.4, -0.1), (0.2, 0.2, 0.4), dark()), mass((0, -0.4, -0.1), (0.2, 0.2, 0.4), dark())]
    collide('stile', 0, 0, 0, 1.6, 0.3, 1.2)
    finish('stile', parts)


def toll_bar():
    """A counterweighted pole across half the road, standing open, and the keeper's box beside it."""
    wall, old, wood = stone(), dark(), planks()
    parts = [mass((0, 0, -0.3), (0.7, 0.7, 1.5), wall), rod((-0.9, 0, 0.75), (2.6, 0, 4.9), 0.09, 0.06, pale(), 7), boulder((-0.95, 0, 0.62), (0.34, 0.34, 0.38), 3, 3, 0.2)]
    parts += [ring for k in range(4) for ring in [rod(Vector((-0.9, 0, 0.75)).lerp(Vector((2.6, 0, 4.9)), 0.35 + k * 0.16), Vector((-0.9, 0, 0.75)).lerp(Vector((2.6, 0, 4.9)), 0.42 + k * 0.16), 0.085, 0.080, material('MadderWood', (0.34, 0.05, 0.04), rough=1), 7)]]
    parts += moved([mass((0, 0, 0), (1.5, 1.5, 2.2), wood, scale=0.5), gable(1.7, 1.7, 0.8, 2.2, planks(), 0.2, 0.08), box((0, -0.76, 1.35), (0.8, 0.05, 0.7), material('Void', (0.01, 0.01, 0.012), rough=1)), mass((0, -0.9, 0.93), (1.0, 0.35, 0.06), wood)], (-2.4, 0.4, 0))
    collide('toll_bar', -0.2, 0, 0, 1.2, 0.8, 1.4)
    collide('toll_bar', -2.4, 0.4, 0, 1.6, 1.6, 2.6)
    finish('toll_bar', parts)


def travellers_camp():
    """A lean-to of patched sailcloth, a bedroll and a pot over a cold ring of stones."""
    cloth, pole = canvas(), pale()
    cloth.use_backface_culling = False

    def sheet(bm):
        rows = [[bm.verts.new((-1.7 + 3.4 * u / 8, -0.7 + 2.5 * v / 6, 1.75 - 1.7 * v / 6 - 0.10 * math.sin(math.pi * v / 6) - 0.05 * math.sin(u * 1.9))) for u in range(9)] for v in range(7)]
        for a, b in zip(rows, rows[1:]):
            for k in range(8):
                bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]))
    parts = [solid('sheet', sheet, cloth)] + [rod((s * 1.6, -0.75, -0.3), (s * 1.6, -0.7, 1.9), 0.045, 0.04, pole, 6) for s in (-1, 1)] + [rod((-1.75, -0.7, 1.76), (1.75, -0.7, 1.76), 0.04, 0.04, pole, 6)]
    wool = material('BlanketWool', (0.20, 0.22, 0.27), rough=1)
    parts += [box((0, 0.5, 0.07), (1.9, 0.75, 0.11), wool), rod((-0.95, 0.15, 0.17), (-0.95, 0.85, 0.17), 0.14, 0.14, wool, 9)]
    parts += [boulder((math.cos(k * 0.785) * 0.45, -2.3 + math.sin(k * 0.785) * 0.45, 0.04), (0.14, 0.12, 0.11), k, 2, 0.3) for k in range(8)] + [ball((0, -2.3, 0.0), (0.36, 0.36, 0.05), material('Char', (0.018, 0.016, 0.015), rough=1), 9)]
    parts += [rod((math.cos(a) * 0.75, -2.3 + math.sin(a) * 0.75, 0), (0, -2.3, 1.35), 0.025, 0.022, pole, 5) for a in (0.4, 2.5, 4.6)] + [rod((0, -2.3, 1.3), (0, -2.3, 0.75), 0.008, 0.008, iron(), 4), drum((0, -2.3, 0.42), 0.15, 0.20, 0.26, iron(), 12)]
    collide('travellers_camp', 0, 0.9, 0, 3.4, 1.2, 1)
    finish('travellers_camp', parts)


# --- growing ------------------------------------------------------------------------------------------------

def plants():
    rng = random.Random(12)
    stem = material('FlowerStem', (0.10, 0.19, 0.05), rough=1)
    leafy = leaf_material('FoxgloveLeaf', (0.14, 0.24, 0.08))

    def spikes(name, count, tall, spread, color, size, bells):
        bloom, parts = material(name + 'Petal', color, rough=0.9), []
        for _ in range(count):
            a, r, h = rng.random() * 6.3, math.sqrt(rng.random()) * spread, tall * rng.uniform(0.75, 1.15)
            x, y = math.cos(a) * r, math.sin(a) * r
            lean = (rng.uniform(-.08, .08) * h, rng.uniform(-.08, .08) * h)
            parts.append(rod((x, y, 0), (x + lean[0], y + lean[1], h), 0.010, 0.004, stem, 4))
            for k in range(bells):
                t = 0.42 + 0.55 * k / bells
                b, s = k * 2.4, size * (1.15 - 0.75 * k / bells)
                px, py, pz = x + lean[0] * t, y + lean[1] * t, h * t
                parts.append(rod((px, py, pz), (px + math.cos(b) * s * 1.4, py + math.sin(b) * s * 1.4, pz - s * 1.1), s * 0.25, s * 0.62, bloom, 5))
        parts.append(cards([((math.cos(k * 1.3) * spread * 0.6, math.sin(k * 1.3) * spread * 0.6, 0.12), 0.34, Matrix.Rotation(k * 1.3, 3, 'Z') @ Matrix.Rotation(0.9, 3, 'X')) for k in range(5)], leafy, (0, 0, -0.5)))
        finish(name, parts)
    spikes('foxglove', 5, 1.15, 0.32, (0.46, 0.10, 0.32), 0.055, 13)
    spikes('bluebells', 13, 0.34, 0.50, (0.13, 0.12, 0.52), 0.030, 6)

    def heads(name, count, tall, spread, color, size, leaf, mound, petals=9, spiky=False, flat=0.7):
        bloom, tuft, parts = material(name + 'Petal', color, rough=0.9), material(name + 'Leaf', leaf, rough=1), []
        for _ in range(count):
            a, r = rng.random() * 6.3, math.sqrt(rng.random()) * spread
            x, y, h = math.cos(a) * r, math.sin(a) * r, tall * rng.uniform(0.7, 1.2)
            parts.append(rod((x * 0.8, y * 0.8, 0), (x, y, h), 0.006, 0.005, stem, 3))
            for k in range(petals):  # a head is many small florets, never a ball
                b, up = k * 2.4, 1 - 1.5 * (k + 0.5) / petals
                out = Vector((math.cos(b) * math.sqrt(1 - up * up), math.sin(b) * math.sqrt(1 - up * up), up * flat))
                parts.append(rod(Vector((x, y, h)) + out * size * 0.25, Vector((x, y, h)) + out * size * 1.25, size * 0.10 if spiky else size * 0.16, 0.001 if spiky else size * 0.42, bloom, 3 if spiky else 5))
        for k in range(mound):
            a, r = k * 2.4, spread * 0.9 * math.sqrt((k + 0.5) / mound)
            parts.append(rod((math.cos(a) * r * 0.6, math.sin(a) * r * 0.6, 0), (math.cos(a) * r * 1.1, math.sin(a) * r * 1.1, 0.13), 0.014, 0.002, tuft, 3))
        finish(name, parts)
    heads('thrift', 14, 0.20, 0.36, (0.62, 0.22, 0.36), 0.032, (0.13, 0.21, 0.09), 46)
    heads('sea_holly', 9, 0.42, 0.34, (0.22, 0.34, 0.50), 0.040, (0.30, 0.38, 0.38), 40, 15, True, 0.8)
    heads('cotton_grass', 12, 0.48, 0.42, (0.76, 0.74, 0.68), 0.036, (0.27, 0.29, 0.11), 34, 16, True, 1.0)
    cap, spot, gill, parts = material('RingCap', (0.52, 0.045, 0.02), rough=0.45), material('RingSpot', (0.80, 0.76, 0.66), rough=1), material('MushroomStem', (0.60, 0.53, 0.42), rough=0.9), []
    for k in range(13):
        a, s = math.tau * k / 13 + rng.uniform(-.1, .1), rng.uniform(0.6, 1.25)
        x, y, h = math.cos(a) * 1.05, math.sin(a) * 1.05, 0.15 * s
        parts += [rod((x, y, 0), (x, y, h), 0.022 * s, 0.017 * s, gill, 7), ball((x, y, h), (0.085 * s, 0.085 * s, 0.055 * s), cap, 12)]
        parts += [ball((x + math.cos(b) * 0.05 * s, y + math.sin(b) * 0.05 * s, h + 0.043 * s), (0.010 * s, 0.010 * s, 0.006 * s), spot, 5) for b in (0.3, 1.7, 3.0, 4.2, 5.4)]
    finish('toadstool_ring', parts)


# --- living ---------------------------------------------------------------------------------------------------

def creatures():
    hoof = material('Hoof', (0.03, 0.025, 0.02), rough=0.7)

    leg = lambda x, y, top, mat, r, foot=hoof: limb(x, y, top, mat, r * 0.8, foot)
    coat, bib, horn = speckled('GoatFur', (0.40, 0.34, 0.27), 71, 6), material('GoatBibFur', (0.09, 0.075, 0.06), rough=1), material('Horn', (0.26, 0.21, 0.14), rough=0.7)
    horns = []
    for s in (-1, 1):
        horns += [rod(a, b, r0, r1, horn, 7) for a, b, r0, r1 in zip([(s * 0.035, -0.66, 0.98), (s * 0.07, -0.60, 1.12), (s * 0.11, -0.47, 1.20)], [(s * 0.07, -0.60, 1.12), (s * 0.11, -0.47, 1.20), (s * 0.16, -0.32, 1.17)], (0.028, 0.022, 0.015), (0.022, 0.015, 0.004))]
    animal('goat', {
        'body': ((0, 0, 0.66), [boulder((0, 0.02, 0.66), (0.20, 0.42, 0.22), 6, 3, 0.10, coat), ball((0, -0.32, 0.70), (0.15, 0.18, 0.20), bib, 10), rod((0, 0.42, 0.78), (0, 0.50, 0.90), 0.035, 0.012, coat, 6)]),
        'head': ((0, -0.38, 0.78), [rod((0, -0.36, 0.74), (0, -0.60, 0.94), 0.105, 0.07, bib, 8), ball((0, -0.68, 0.93), (0.062, 0.125, 0.07), coat, 10), rod((0, -0.72, 0.87), (0, -0.70, 0.74), 0.028, 0.006, coat, 6)] + [rod((s * 0.05, -0.62, 0.96), (s * 0.17, -0.60, 0.93), 0.026, 0.005, coat, 5) for s in (-1, 1)] + horns),
        **{f'leg{i}': leg(x, y, 0.54, bib, 0.045) for i, (x, y) in enumerate(((-0.10, -0.26), (0.10, -0.26), (-0.11, 0.28), (0.11, 0.28)))}}, eyes=(-0.665, 0.955, 0.013, (0.50, 0.32, 0.06)))
    grey, black, bill, shin = material('HeronGreyFur', (0.33, 0.37, 0.42), rough=0.95), material('HeronBlackFur', (0.03, 0.035, 0.045), rough=0.9), material('HeronBill', (0.62, 0.42, 0.10), rough=0.5), material('HeronShin', (0.28, 0.24, 0.10), rough=0.8)
    pale_ = material('HeronPaleFur', (0.68, 0.68, 0.66), rough=0.95)
    neck = [(0, -0.20, 0.80), (0, -0.33, 0.92), (0, -0.30, 1.06), (0, -0.24, 1.18), (0, -0.30, 1.30)]
    animal('heron', {
        'body': ((0, 0, 0.74), [ball((0, 0.02, 0.74), (0.12, 0.28, 0.13), grey, 14), rod((0, 0.20, 0.72), (0, 0.46, 0.62), 0.10, 0.03, grey, 8), ball((0, -0.16, 0.74), (0.09, 0.14, 0.11), pale_, 10)] + [ball((s * 0.10, 0.06, 0.75), (0.035, 0.27, 0.10), black, 9) for s in (-1, 1)]),
        'head': ((0, -0.18, 0.80), [rod(a, b, 0.050 - i * 0.006, 0.044 - i * 0.006, pale_, 8) for i, (a, b) in enumerate(zip(neck, neck[1:]))] + [ball((0, -0.35, 1.32), (0.036, 0.075, 0.036), pale_, 9), rod((0, -0.40, 1.32), (0, -0.62, 1.29), 0.017, 0.002, bill, 6), rod((0, -0.32, 1.35), (0, -0.12, 1.30), 0.014, 0.002, black, 5)]),
        **{f'leg{i}': ((x, 0.02, 0.66), [rod((x, 0.02, 0.66), (x, 0.05, 0.36), 0.018, 0.012, shin, 5), rod((x, 0.05, 0.36), (x, 0.0, 0.02), 0.012, 0.010, shin, 5)] + [rod((x, 0, 0.012), (x + math.sin(a) * 0.11, -math.cos(a) * 0.11, 0.006), 0.008, 0.004, shin, 4) for a in (-0.5, 0, 0.5, 3.1)]) for i, x in enumerate((-0.05, 0.05))}}, eyes=(-0.372, 1.328, 0.008, (0.62, 0.48, 0.06)))
    seal, belly = speckled('SealHide', (0.17, 0.175, 0.18), 72, 1, 0.45), material('SealPaleHide', (0.36, 0.35, 0.32), rough=0.5)
    animal('seal', {
        'body': ((0, 0, 0.2), [ball((0, 0.05, 0.24), (0.27, 0.72, 0.23), seal, 18), ball((0, 0.02, 0.17), (0.23, 0.60, 0.16), belly, 12), rod((0, 0.60, 0.20), (0, 0.98, 0.10), 0.15, 0.05, seal, 9)] + [rod((s * 0.03, 0.92, 0.10), (s * 0.17, 1.16, 0.06), 0.055, 0.035, seal, 8) for s in (-1, 1)] + [rod((s * 0.17, -0.24, 0.16), (s * 0.40, -0.16, 0.035), 0.075, 0.045, seal, 8) for s in (-1, 1)]),
        'head': ((0, -0.52, 0.32), [rod((0, -0.46, 0.28), (0, -0.72, 0.42), 0.20, 0.13, seal, 11), ball((0, -0.80, 0.45), (0.125, 0.155, 0.12), seal, 13), ball((0, -0.93, 0.42), (0.062, 0.05, 0.05), belly, 9), ball((0, -0.975, 0.435), (0.022, 0.015, 0.016), hoof, 7)] + [ball((s * 0.065, -0.905, 0.49), (0.020, 0.016, 0.020), material('SealEye', (0.004, 0.004, 0.005), rough=0.05), 8) for s in (-1, 1)])})
    red, white, sock = speckled('FoxFur', (0.46, 0.165, 0.045), 73, 5), material('FoxWhiteFur', (0.72, 0.68, 0.60), rough=1), material('FoxSockFur', (0.045, 0.030, 0.025), rough=1)
    animal('fox', {
        'body': ((0, 0, 0.36), [ball((0, 0.02, 0.37), (0.095, 0.27, 0.105), red, 13), ball((0, -0.17, 0.34), (0.075, 0.12, 0.09), white, 9)] + [rod(a, b, r0, r1, m, 9) for a, b, r0, r1, m in (((0, 0.24, 0.40), (0, 0.42, 0.33), 0.045, 0.085, red), ((0, 0.42, 0.33), (0, 0.62, 0.24), 0.085, 0.060, red), ((0, 0.62, 0.24), (0, 0.72, 0.21), 0.060, 0.008, white))]),
        'head': ((0, -0.20, 0.43), [rod((0, -0.18, 0.41), (0, -0.30, 0.50), 0.068, 0.05, red, 8), ball((0, -0.35, 0.52), (0.066, 0.085, 0.056), red, 11), rod((0, -0.40, 0.505), (0, -0.52, 0.485), 0.036, 0.012, white, 7), ball((0, -0.525, 0.488), (0.012, 0.010, 0.010), hoof, 6)] + [rod((s * 0.038, -0.32, 0.55), (s * 0.055, -0.31, 0.65), 0.030, 0.003, sock, 5) for s in (-1, 1)] + [ball((s * 0.032, -0.415, 0.535), (0.009, 0.007, 0.010), hoof, 6) for s in (-1, 1)]),
        **{f'leg{i}': leg(x, y, 0.30, sock, 0.024, sock) for i, (x, y) in enumerate(((-0.05, -0.17), (0.05, -0.17), (-0.05, 0.19), (0.05, 0.19)))}})


BUILD = [ship_frame, boat_cottage, treadwheel_crane, sail_loft, tide_fort, stone_arch, net_rack, crab_pots, charcoal_clamp, burners_hut, moot_oak, hawthorn, wind_harp, sod_house,
         sluice_gate, fingerpost, way_shrine, broken_cart, stile, toll_bar, travellers_camp, plants, creatures]

if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    COLLIDERS.clear()
    for make in BUILD:
        make()
    for image in bpy.data.images:
        if max(image.size) > 1024:
            image.scale(1024, 1024)
    if '--blend' in sys.argv:
        bpy.ops.wm.save_as_mainfile(filepath=sys.argv[sys.argv.index('--blend') + 1])
    export(os.path.join(OUT, 'south.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=80)
    with open(os.path.join(OUT, 'south.json'), 'w', encoding='utf8') as handle:
        json.dump(COLLIDERS, handle, separators=(',', ':'))
        handle.write('\n')
