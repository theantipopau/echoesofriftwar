"""An original mantle and cap for Wilmot Reave the lamp-keeper.

    node scripts/blender.mjs --background --factory-startup --python scripts/blender/three/build_lampkeeper.py

Writes `lampkeeper.glb` and nothing else: the man's body, on the shared skeleton, with this outfit.
The cloth is short over the right arm, which lifts the lamps down, and long over the left. Its folds are cut
into the shape, each at its own place, and are not painted on. A spark once went through it, so it has a patch.
"""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_people as people  # noqa: E402
from build_characters import WOOD, bind, material, rod  # noqa: E402

TOP = 1.565
# How far cloth stands off the body going down: height, ease, flare.
FALL = [(1.600, -0.058, 0.86), (1.565, -0.048, 0.90), (1.535, -0.020, 1.00), (1.500, 0.006, 1.12), (1.440, 0.028, 1.23), (1.340, 0.044, 1.31), (1.200, 0.056, 1.35), (1.000, 0.066, 1.37), (0.700, 0.076, 1.42)]
# Bearing, width in degrees, depth in metres at the hem.
FOLDS = [(352, 11, .020), (28, 9, .027), (58, 7, .013), (80, 12, .023), (118, 8, .014), (318, 8, .015), (292, 6, .008)]


def turn(a, b):
    """Degrees between two bearings. 0 is his left, 90 his back, 180 his right, 270 his front."""
    return abs((a - b + 180) % 360 - 180)


def hem(bearing):
    return 1.330 - 0.500 * (0.5 + 0.5 * math.cos(math.radians(turn(bearing, 28)))) ** 1.7


def along(z):
    """A smooth curve through FALL. Straight lines between its points show as ridges round the shoulder."""
    for i in range(len(FALL) - 1):
        if z >= FALL[i + 1][0] or i == len(FALL) - 2:
            break
    before, a, b, after = FALL[max(0, i - 1)], FALL[i], FALL[i + 1], FALL[min(len(FALL) - 1, i + 2)]
    span = b[0] - a[0]
    t = min(1, max(0, (z - a[0]) / span))
    def value(k):
        m0, m1 = (b[k] - before[k]) / (b[0] - before[0]) * span, (after[k] - a[k]) / (after[0] - a[0]) * span
        return (2 * t**3 - 3 * t**2 + 1) * a[k] + (t**3 - 2 * t**2 + t) * m0 + (3 * t**2 - 2 * t**3) * b[k] + (t**3 - t**2) * m1
    return value(1), value(2)


def cut(tailor, name, mat, start, sweep, sides, heights, shade, lift=0.0, thick=0.010):
    """Cloth over the shoulders between bearings. `heights(bearing)` gives (height, extra lift) from top to bottom."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new()
    whole = sweep >= 360
    count = sides if whole else sides + 1
    girths = {}
    columns = []
    for i in range(count):
        bearing = (start + sweep * i / sides) % 360
        c, s = math.cos(math.radians(bearing)), math.sin(math.radians(bearing))
        k = (abs(c) ** 2.5 + abs(s) ** 2.5) ** (-1 / 2.5)
        column = []
        for z, more in heights(bearing):
            ease, flare = along(z)
            # The body is measured in steps, so take it from a few heights and smooth them out.
            near = [girths.setdefault(round(z / 0.02) + n, tailor.girth((round(z / 0.02) + n) * 0.02, 0)) for n in (-2, -1, 0, 1, 2)]
            w, front, back = (sum(g[n] for g in near) / 5 + ease + lift + more for n in range(3))
            if z > 1.52 and s > 0:
                back += 0.022 * s * people.ease(1.52, 1.56, z)
            t = max(0, (TOP - z) / (TOP - hem(bearing)))
            out = sum(depth * math.exp(-(turn(bearing, at) / wide) ** 2) for at, wide, depth in FOLDS) * t ** 1.3
            out += 0.052 * math.exp(-(turn(bearing, 12) / 34) ** 2) * people.ease(0.12, 0.45, t)  # room for the arm under it
            column.append(bm.verts.new((c * k * w * flare + c * out, 0.03 + s * k * (back if s > 0 else front) * flare + s * out, z)))
        columns.append(column)
    for i in range(sides):
        a, b = columns[i], columns[(i + 1) % count]
        for r in range(len(a) - 1):
            face = bm.faces.new((a[r], b[r], b[r + 1], a[r + 1]))
            face.smooth = True
            for loop, (col, vert) in zip(face.loops, ((i, a[r]), (i + 1, b[r]), (i + 1, b[r + 1]), (i, a[r + 1]))):
                loop[uv].uv = (col / sides * 3, vert.co.z * 3)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=thick)
    return people.paint(tailor.finish(name, bm, mat), shade)


def bearing_of(co):
    return math.degrees(math.atan2(co.y - 0.03, co.x)) % 360


def worn(co):
    """A dark binding along the hem, road dirt above it, and cloth faded unevenly on top."""
    up = co.z - hem(bearing_of(co))
    if up < 0.030:
        return 0.50, 0.44, 0.40
    dirt = 1 - 0.22 * people.ease(0.20, 0.0, up)
    k = dirt * (0.95 + 0.16 * noise.noise(Vector((co.x * 5, co.y * 5, co.z * 4))))
    return k, k * 0.985, k * 0.96


def body_rows(bearing, rows=20):
    low = hem(bearing)
    # A collar that stands up, the fall of the cloth, then a binding that is a little proud of it.
    return [(TOP + 0.030, 0.004), (TOP + 0.014, 0.001)] + [(TOP + (low + 0.034 - TOP) * r / rows, 0) for r in range(rows + 1)] + [(low + 0.029, 0.0045), (low + 0.014, 0.0055), (low, 0.003)]


def mantle(tailor):
    wool = material('Cloak', (0.86, 0.86, 0.86), rough=1)  # plain: the shared weave has stripes painted in it
    whole = cut(tailor, 'b', wool, 0, 360, 96, body_rows, worn)
    patch = cut(tailor, 'patch', wool, 305, 17, 6, lambda b: [(1.335 - 0.075 * r / 4, 0) for r in range(5)], lambda co: (1.30, 1.12, 0.86), lift=0.009, thick=0.004)
    pegs = [rod((x - 0.020, y, z), (x + 0.020, y - 0.004, z + 0.007), 0.0065, 0.0065, material('Wood', (0.42, 0.30, 0.17), rough=0.85), 8) for x, y, z in ((-0.085, -0.146, 1.478), (-0.105, -0.166, 1.436))]
    for peg in pegs:
        bind(peg, tailor.armature, 'spine_03')
    return [whole, patch, *pegs]


def cap(face):
    """Thick felt with its edge rolled up, slumped back and to one side."""
    line = 0.30
    def thickness(d):
        roll = 0.013 * math.exp(-((d.z - line - 0.085) / 0.070) ** 2)
        crease = -0.004 * math.exp(-((d.z - line - 0.215) / 0.040) ** 2)
        slump = 0.026 * max(0, d.z) ** 2 * max(0, d.y * 0.8 + d.x * 0.5 + 0.25)
        lumps = 0.004 * noise.noise(d * 3.1)
        return -0.004 + (0.013 + roll + crease + slump + lumps) * people.ease(-0.04, 0.04, d.z - line)
    def shade(co):
        d = (co - people.CENTRE).normalized()
        k = (0.78 if d.z < line + 0.17 else 1.0) * (0.96 + 0.18 * noise.noise(d * 4))
        return k, k, k
    made = people.paint(people.skull('hat_lamp', face, material('Hat', people.WHITE, rough=1), thickness, 72, 56), shade)
    made.name = made.data.name = 'hat_lamp'
    return [made]


cut_everything = people.clothes


def clothes(tailor, woman):
    made = cut_everything(tailor, woman)
    kept = {part: made.pop(part) for part in ('kit_tunic', 'kit_belt')}
    for pieces in made.values():
        for piece in pieces:
            bpy.data.objects.remove(piece)
    # The left sleeve is under the mantle to the elbow. Leave that part out, or it shows through as the arm swings.
    sleeve = bmesh.new()
    sleeve.from_mesh(kept['kit_tunic'][1].data)
    bmesh.ops.delete(sleeve, geom=[f for f in sleeve.faces if f.calc_center_median().x < 0.50], context='FACES')
    sleeve.to_mesh(kept['kit_tunic'][1].data)
    sleeve.free()
    return {**kept, 'kit_mantle_b': mantle(tailor)}


if __name__ == '__main__':
    people.clothes, people.hats = clothes, cap
    people.hair_styles = lambda face: []
    people.in_hand = lambda: ()
    people.build('lampkeeper', 'Male_Peasant', False)
