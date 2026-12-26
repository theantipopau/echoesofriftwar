"""Build the two people everyone is made from: `man` and `woman`.

    npm run assets:people

Each file holds one body and a whole wardrobe: heads, hair, beards, hats,
clothes, armour, weapons and tools, each a separate mesh on the shared skeleton.
The game keeps the parts a person wears and tints them, so the hero's looks and
a village of different faces come from the same two files.
"""

import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_characters import (OUT, IRON, LEATHER, LINEN, STEEL, WOOD, Tailor, belt, bind, box, blade, export, hold,  # noqa: E402
                              image_material, join, kit_mail, load_body, mail_material, material, rod, slab, solid,
                              triangles, weapon_broadsword, weapon_bow, weapon_falchion, weapon_spear, weapon_sword)

CENTRE = Vector((0, 0.0, 1.725))
AROUND, UP = 46, 38
WHITE = (1, 1, 1)


def ease(a, b, x):
    t = max(0, min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def paint(obj, shade):
    """Vertex colours, multiplied into the material: blush, lips, irises."""
    layer = obj.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for v, c in zip(obj.data.vertices, layer.data):
        c.color = (*shade(v.co), 1)
    return obj


# --- the face -----------------------------------------------------------------------------
# A point is found from a direction, so hair, beards and hats can be cut from the
# same surface and will always fit it.

def features(woman):
    """(direction, spread x, spread z, push). Directions are on a unit head facing -Y."""
    w = 1 if woman else 0
    return [
        ((0.36, -0.90, 0.25), 0.26, 0.09, (0, -0.0055 + 0.003 * w, 0)),      # brow
        ((0.42, -0.90, 0.10), 0.17, 0.10, (0, 0.0135, 0)),                   # eye socket
        ((0.0, -1.0, 0.07), 0.080, 0.13, (0, -0.0105, 0)),                   # bridge
        ((0.0, -1.0, -0.10), 0.078, 0.10, (0, -0.0140 + 0.002 * w, 0)),      # length of the nose
        ((0.0, -1.0, -0.205), 0.088, 0.062, (0, -0.0170 + 0.004 * w, 0.001 + 0.001 * w)),  # tip
        ((0.130, -0.99, -0.240), 0.058, 0.048, (0.0030, -0.0125 + 0.002 * w, 0)),  # wings
        ((0.0, -0.97, -0.300), 0.120, 0.028, (0, 0.0050, 0)),                # under the nose
        ((0.66, -0.74, -0.02), 0.22, 0.14, (0.0040, -0.0050, 0)),            # cheekbone
        ((0.62, -0.72, -0.42), 0.24, 0.20, (-0.0035 - 0.003 * w, 0.003, 0)),  # hollow
        ((0.28, -0.94, -0.33), 0.050, 0.090, (0, 0.0018 - 0.0008 * w, 0)),   # fold beside the mouth
        ((0.0, -0.96, -0.430), 0.270, 0.150, (0, -0.0050, 0)),               # the mouth stands forward
        ((0.0, -0.97, -0.340), 0.030, 0.040, (0, 0.0016, 0)),                # groove above the lip
        ((0.0, -0.97, -0.402), 0.165, 0.026, (0, -0.0046 - 0.0012 * w, 0)),  # upper lip
        ((0.0, -0.96, -0.446), 0.210, 0.017, (0, 0.0056, 0)),                # between them
        ((0.0, -0.95, -0.492), 0.135, 0.034, (0, -0.0058 - 0.0015 * w, 0)),  # lower lip
        ((0.0, -0.94, -0.570), 0.160, 0.036, (0, 0.0042, 0)),                # below it
        ((0.0, -0.84, -0.780), 0.19 - 0.04 * w, 0.13, (0, -0.0085 + 0.002 * w, 0)),  # chin
        ((0.70, -0.20, -0.60), 0.22, 0.17, (0.0045 - 0.0035 * w, 0, 0)),     # corner of the jaw
        ((0.86, -0.45, 0.28), 0.20, 0.20, (-0.0035, 0, 0)),                  # temple
        ((0.20, -0.97, -0.440), 0.050, 0.035, (0, 0.0012, 0.0012 + 0.0010 * w)),  # corners of the mouth, turned up a little
        ((0.0, 0.92, 0.25), 0.60, 0.50, (0, 0.0100, 0)),                     # back of the skull
    ]


# How one face differs from the next. The game mixes these, more or less than none,
# before a person is first seen, so no two need look alike.
VARIANTS = {
    'wide': [((0.66, -0.25, -0.62), 0.30, 0.25, (0.0050, 0, 0)), ((0.60, -0.78, -0.06), 0.24, 0.17, (0.0032, -0.001, 0))],
    'chin': [((0.0, -0.84, -0.760), 0.18, 0.15, (0, -0.0060, -0.0050))],
    'nose': [((0.0, -1.0, -0.205), 0.090, 0.070, (0, -0.0050, -0.0015)), ((0.115, -0.99, -0.235), 0.060, 0.050, (0.0022, -0.0020, 0))],
    'hook': [((0.0, -1.0, 0.0), 0.070, 0.090, (0, -0.0046, 0)), ((0.0, -1.0, -0.22), 0.080, 0.050, (0, 0.0010, -0.0028))],
    'gaunt': [((0.62, -0.72, -0.42), 0.24, 0.20, (-0.0040, 0.0032, 0)), ((0.60, -0.78, -0.06), 0.20, 0.12, (0.0020, -0.0022, 0)), ((0.28, -0.94, -0.33), 0.045, 0.090, (0, 0.0016, 0))],
    'lips': [((0.0, -0.97, -0.402), 0.170, 0.028, (0, -0.0022, 0)), ((0.0, -0.95, -0.492), 0.140, 0.034, (0, -0.0028, 0))],
    'ridge': [((0.30, -0.90, 0.25), 0.30, 0.080, (0, -0.0042, -0.0010))],
    'apart': [((0.39, -0.90, 0.10), 0.17, 0.16, (0.0028, 0, 0))],
    # Years. The game gives this to people with grey hair, and a little of it to others.
    'old': [
        ((0.27, -0.94, -0.31), 0.042, 0.110, (0, 0.0034, 0)),                # the fold from nose to mouth
        ((0.36, -0.92, -0.020), 0.120, 0.034, (0, -0.0026, -0.0006)),        # bags under the eyes
        ((0.36, -0.92, -0.085), 0.130, 0.026, (0, 0.0018, 0)),
        ((0.62, -0.72, -0.40), 0.220, 0.180, (-0.0040, 0.0034, 0)),          # hollow cheeks
        ((0.42, -0.80, -0.68), 0.150, 0.090, (0.0030, -0.0032, -0.0036)),    # jowls
        ((0.0, -1.0, -0.215), 0.085, 0.060, (0, -0.0018, -0.0030)),          # a longer nose
        ((0.0, -0.97, -0.402), 0.180, 0.030, (0, 0.0020, 0)),                # thin lips
        ((0.0, -0.95, -0.492), 0.150, 0.034, (0, 0.0022, 0)),
        *[((0.0, -0.95, z), 0.300, 0.026, (0, 0.0017, 0)) for z in (0.36, 0.45, 0.54)],  # lines across the brow
        ((0.055, -0.98, 0.20), 0.022, 0.060, (0, 0.0022, 0)),                # and between them
    ],
}
LIPS_MEET = -0.0553
EYE_OUT = 0.425  # how far to the side an eye is, as a direction
LID = 0.40  # how wide an eye is open, in radians above its middle

# The skull without its features, measured at heights from the middle of the head, in metres:
# height, half the width, depth in front, depth behind, squareness of the outline seen from above.
SKULL = [
    (-0.124, 0.014, 0.046, 0.008, 2.2), (-0.116, 0.030, 0.074, 0.018, 2.2), (-0.105, 0.040, 0.083, 0.028, 2.15), (-0.090, 0.0495, 0.0865, 0.042, 2.05),
    (-0.070, 0.0580, 0.0880, 0.060, 1.95), (-0.050, 0.0632, 0.0900, 0.076, 1.95), (-0.025, 0.0676, 0.0940, 0.092, 2.0),
    (0.000, 0.0706, 0.0975, 0.101, 2.1), (0.030, 0.0745, 0.0990, 0.106, 2.2), (0.055, 0.0755, 0.0955, 0.102, 2.2),
    (0.080, 0.0695, 0.0835, 0.090, 2.15), (0.100, 0.0560, 0.0640, 0.071, 2.1), (0.116, 0.0340, 0.0380, 0.043, 2.0), (0.124, 0.0040, 0.0040, 0.004, 2.0),
]


def outline(z):
    """One level of `SKULL`, on a smooth curve through its rows."""
    k = max(1, next((i for i, row in enumerate(SKULL) if row[0] >= z), len(SKULL) - 1))
    a, b = SKULL[k - 1], SKULL[k]
    before, after = SKULL[max(0, k - 2)], SKULL[min(len(SKULL) - 1, k + 1)]
    h = b[0] - a[0]
    t = max(0, min(1, (z - a[0]) / h))
    out = []
    for n in range(1, 5):
        m0, m1 = (b[n] - before[n]) / (b[0] - before[0]) * h, (after[n] - a[n]) / (after[0] - a[0]) * h
        out.append((2 * t ** 3 - 3 * t * t + 1) * a[n] + (t ** 3 - 2 * t * t + t) * m0 + (3 * t * t - 2 * t ** 3) * b[n] + (t ** 3 - t * t) * m1)
    return out


# Two peoples of our own, made from the same head and body. `features` are added to a man's;
# `swell` says how a point of the body or its clothes moves outwards.
KINDS = {
    # Marsh goblins: all eyes, ears and hands, with quills for hair.
    'goblin': dict(eye=0.0225, iris=(0.62, 0.36, 0.04), features=[
        ((0.0, -1.0, -0.15), 0.085, 0.16, (0, -0.0170, -0.0060)),            # a long nose, drooping
        ((0.0, -0.84, -0.760), 0.22, 0.17, (0, 0.0120, 0.0060)),             # hardly a chin
        ((0.0, -0.96, -0.430), 0.34, 0.12, (0, -0.0060, 0)),                 # a wide mouth, well forward
        ((0.62, -0.72, -0.42), 0.26, 0.24, (-0.0090, 0.0050, 0)),            # hollow cheeks
        ((0.39, -0.90, 0.10), 0.20, 0.14, (0.0040, 0.0040, 0)),              # sockets apart and deep
        ((0.0, 0.92, 0.25), 0.70, 0.60, (0, 0.0220, 0.0080)),                # a long skull
    ]),
    # Hill trolls: slow, heavy, and half gone back to stone.
    'troll': dict(eye=0.0095, iris=(0.10, 0.30, 0.26), features=[
        ((0.0, -0.92, 0.30), 0.80, 0.13, (0, -0.0190, -0.0040)),             # one long shelf of brow
        ((0.0, -1.0, -0.15), 0.150, 0.14, (0, -0.0110, 0)),                  # a broad nose
        ((0.0, -0.90, -0.62), 0.46, 0.24, (0, -0.0230, 0.0020)),             # an underjaw like a doorstep
        ((0.66, -0.25, -0.62), 0.40, 0.34, (0.0230, 0, 0)),
        ((0.60, -0.78, -0.06), 0.30, 0.18, (0.0110, -0.0060, 0)),
        ((0.0, 0.10, 0.95), 0.60, 0.30, (0, 0, -0.0200)),                    # a flat crown
    ]),
}


class Face:
    def __init__(self, woman, extra=(), kind=None):
        self.woman, self.kind = woman, kind
        self.features = [*features(woman), *(KINDS[kind]['features'] if kind else ()), *extra]
        self.eye, self.iris = (KINDS[kind]['eye'], KINDS[kind]['iris']) if kind else (0.0152 if woman else 0.0146, (0.085, 0.060, 0.038))

    def person(self, d, lift):
        """The same for a man or a woman, whose skull is measured and not a stretched ball."""
        wide, fore, back, square = outline(d.z * 0.124)
        level = math.hypot(d.x, d.y) or 1
        s, c = abs(d.x) / level, abs(d.y) / level
        reach = 1 / (s ** square + c ** square) ** (1 / square)
        p = Vector((math.copysign(s * reach * wide, d.x), math.copysign(c * reach * (fore if d.y < 0 else back), d.y), d.z * 0.124))
        if self.woman:  # smaller all round, and finer in the jaw
            p.x *= 0.955 - 0.085 * ease(-0.030, -0.105, p.z)
            p.y *= 0.965
        for (fx, fy, fz), sx, sz, push in self.features:
            if d.y * fy <= 0 and abs(fy) > 0.3:
                continue
            gx = math.exp(-((abs(d.x) - fx) / sx) ** 2 - ((d.z - fz) / sz) ** 2)
            p += Vector((push[0] * (1 if d.x >= 0 else -1), push[1], push[2])) * gx
        # The edge of the jaw climbs from the chin to a corner below the ear, and the chin is not far below the lips.
        p.z += 0.036 * ease(-0.074, 0.004, p.y) * ease(-0.050, -0.108, p.z)
        if p.z < -0.064:
            p.z = -0.064 + (p.z + 0.064) * (0.76 if self.woman else 0.82)
        return CENTRE + p + d * lift

    def at(self, d, lift=0.0):
        """Surface point in direction `d` (unit), raised by `lift`."""
        if not self.kind:
            return self.person(d, lift)
        size = Vector((0.077, 0.098, 0.120)) if self.woman else Vector((0.081, 0.102, 0.124))
        p = Vector((d.x * size.x, d.y * size.y, d.z * size.z))
        low = max(0, -d.z)
        p.x *= 1 - (0.34 if self.woman else 0.25) * low ** 1.7
        p.y = p.y * (1 - 0.10 * low) - 0.018 * low * max(0, -d.y)
        if d.y > 0:  # the nape comes in under the skull
            p.y *= 1 - 0.30 * low
        for (fx, fy, fz), sx, sz, push in self.features:
            if d.y * fy <= 0 and abs(fy) > 0.3:
                continue
            gx = math.exp(-((abs(d.x) - fx) / sx) ** 2 - ((d.z - fz) / sz) ** 2)
            p += Vector((push[0] * (1 if d.x >= 0 else -1), push[1], push[2])) * gx
        return CENTRE + p + d * lift


def _rows(steps=400):
    """Heights from chin to crown, closer together about the nose and mouth."""
    fine = [math.pi * (k / 4000 - 0.5) for k in range(4001)]
    total, run = [0.0], 0.0
    for e in fine[1:]:
        run += 1 + 2.6 * math.exp(-((e + 0.28) / 0.42) ** 2) + 5 * math.exp(-((e + 0.465) / 0.045) ** 2)
        total.append(run)
    out, k = [], 0
    for n in range(steps + 1):
        while k < 4000 and total[k] < run * n / steps:
            k += 1
        out.append(fine[k])
    return out


ROWS = _rows()


def direction(i, j, around=AROUND, up=UP):
    """Grid of directions, closer together towards the face."""
    t = 2 * i / around - 1
    a = math.pi * math.copysign(abs(t) ** 1.45, t)
    e = math.pi * (j / up - 0.5) if up < 70 else ROWS[min(j, up) * 400 // up]
    return Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))


def skull(name, face, mat, thickness, around=AROUND, up=UP):
    """A cap cut from the head's own surface wherever `thickness(d)` is positive."""
    def build(bm):
        grid = {}
        for j in range(1, up):
            for i in range(around):
                d = direction(i, j, around, up)
                t = thickness(d)
                grid[i, j] = (bm.verts.new(face.at(d, max(t, -0.004))), t)
        for j in range(1, up - 1):
            for i in range(around):
                quad = [grid[i, j], grid[(i + 1) % around, j], grid[(i + 1) % around, j + 1], grid[i, j + 1]]
                if any(t > 0 for _, t in quad):
                    bm.faces.new([v for v, _ in quad])
        top = [grid[i, up - 1] for i in range(around)]
        if all(t > 0 for _, t in top):
            bm.faces.new([v for v, _ in top])
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    return solid(name, build, mat)


def azimuth(d):
    """0 at the nose, pi at the nape."""
    return math.atan2(abs(d.x), -d.y)


def head(face):
    woman = face.woman
    skin = material('Skin', WHITE, rough=0.58)
    base = skull('head', face, skin, lambda d: 0.0001, 80, 92)

    def blush(co):
        d = co - CENTRE
        x, z = abs(d.x), d.z
        front = ease(-0.05, -0.08, d.y)
        lip = front * (ease(0.0215, 0.0165, x) if woman else ease(0.0235, 0.0195, x)) * ease(-0.0655, -0.0635, z) * ease(-0.0455 - 0.0035 * min(1, x / 0.02) - 0.0012 * math.exp(-(x / 0.003) ** 2), -0.0480 - 0.0035 * min(1, x / 0.02), z)
        cheek = front * math.exp(-((x - 0.046) / 0.018) ** 2 - ((z + 0.020) / 0.020) ** 2)
        socket = front * math.exp(-((x - 0.031) / 0.018) ** 2 - ((z - 0.014) / 0.013) ** 2)
        red = lip * (0.38 if woman else 0.32) + cheek * 0.10 + front * math.exp(-(x / 0.014) ** 2 - ((z + 0.017) / 0.012) ** 2) * 0.10
        gap = front * math.exp(-(x / 0.020) ** 4 - ((z - LIPS_MEET) / 0.0011) ** 2)
        nostril = front * math.exp(-((x - 0.0058) / 0.0030) ** 2 - ((z + 0.0335) / 0.0022) ** 2)
        dark = (1 - 0.16 * socket - 0.10 * lip) * (1 - 0.84 * gap) * (1 - 0.75 * nostril)
        return dark, dark * (1 - red), dark * (1 - red * 0.95)
    parts = [paint(base, blush)]
    if face.kind:
        parts.append(paint(rod((0, 0.028, 1.485), (0, 0.018, 1.665), 0.105 if face.kind == 'troll' else 0.066, 0.084 if face.kind == 'troll' else 0.051, skin, 24), lambda co: (0.94, 0.90, 0.88)))
    else:
        parts.append(neck(woman, skin))
    for s in (-1, 1):
        if face.kind == 'goblin':
            parts += eye(s, face)
            continue
        out = abs(face.at(Vector((1, 0, 0))).x) + 0.0025
        ear = ball_at((s * out, 0.012, 1.722), (0.011, 0.019, 0.031), skin, 18)
        for v in ear.data.vertices:  # hollow the shell inside its rim, and narrow the lobe
            off = v.co - Vector((s * out, 0.012, 1.722))
            away = math.hypot(off.y / 0.019, off.z / 0.031)
            v.co.x -= s * 0.0085 * math.exp(-((away - 0.10) / 0.52) ** 2) * (off.x * s > 0)
            v.co.y += 0.006 * off.z / 0.031 - (off.y * 0.35 if off.z < -0.012 else 0)
        ear.data.transform(Matrix.Translation((s * 0.004, 0, 0)))
        parts.append(paint(ear, lambda co: (0.95, 0.84, 0.82)))
        parts += eye(s, face)
    return join(parts, 'head')


def neck(woman, skin):
    """Wide where it meets the shoulders, with the two long muscles that turn the head, and a throat."""
    wide, slim, throat = (0.054, 0.0400, 0.0010) if woman else (0.066, 0.0480, 0.0042)

    def build(bm):
        rows = []
        for k in range(17):
            t = k / 16
            z, r = 1.470 + 0.200 * t, slim + (wide - slim) * (1 - t) ** 1.6
            row = []
            for i in range(40):
                a = 2 * math.pi * i / 40
                off = lambda at, spread: math.exp(-((math.pi - abs(abs(a - at) - math.pi)) / spread) ** 2)
                cord = 0.25 + 0.95 * t  # from the notch of the throat, round to behind the ear
                push = (0.0030 if woman else 0.0046) * (off(cord, 0.20) + off(2 * math.pi - cord, 0.20)) + throat * off(0, 0.24) * math.exp(-((t - 0.60) / 0.10) ** 2)
                push -= 0.0042 * off(0, 0.17) * ease(0.32, 0.05, t)
                row.append(bm.verts.new((math.sin(a) * (r + push), 0.028 - 0.010 * t - math.cos(a) * (r + push), z)))
            rows.append(row)
        for one, two in zip(rows, rows[1:]):
            for i in range(40):
                bm.faces.new((one[i], one[(i + 1) % 40], two[(i + 1) % 40], two[i]))

    def shade(co):  # darker under the jaw
        k = 1 - 0.20 * ease(1.600, 1.655, co.z)
        return 0.95 * k, 0.90 * k, 0.88 * k
    return paint(solid('neck', build, skin), shade)


def ball_at(at, size, mat, segments=12):
    def build(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=max(6, segments * 2 // 3), radius=1)
        for v in bm.verts:
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(at)
    return solid('ball', build, mat)


def eye(side, face):
    """White, iris and pupil in rings round the line of sight, between two lids."""
    skin = material('Skin', WHITE, rough=0.58)
    r = face.eye
    seat = eye_seat(face, side)
    centre = seat + Vector((0, r * 0.50, 0))

    def build(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=40, radius=r)
        bm.transform(Matrix.Translation(centre) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    white = solid('eye', build, material('Eye', WHITE, rough=0.12))

    def shade(co):
        d = (co - centre).normalized()
        off = math.degrees(math.acos(max(-1, min(1, -d.y))))
        if off < 11 or 24 < off < 28.5:  # the pupil, and the dark edge of the iris
            return 0.012, 0.011, 0.012
        if off < 28.5:
            return face.iris
        k = 1 - 0.38 * ease(0.10, 0.42, d.z) - 0.22 * ease(0.45, 0.85, abs(d.x))  # shaded by the lid, and at the corners
        return 0.74 * k, 0.69 * k, 0.66 * k
    paint(white, shade)

    def lid(edge, far):
        """From the edge of the opening back into the socket. The two edges meet at the corners."""
        def build(bm):
            rows = []
            for k in range(8):
                row = []
                for i in range(17):
                    a = (i / 16 - 0.5) * 2.5
                    start = edge * (1 - (a / 1.25) ** 2) - 0.05 * a * side * -1
                    e = start + (far - start) * k / 7
                    # A thin edge, a full lid, then the crease where it folds away.
                    reach = r * ((1.13 + 0.05 * math.sin(min(1, k / 3) * math.pi)) if k else 1.06)
                    row.append(bm.verts.new(centre + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * reach))
                rows.append(row)
            for one, two in zip(rows, rows[1:]):
                for i in range(16):
                    bm.faces.new((one[i], one[i + 1], two[i + 1], two[i]))
        return solid('lid', build, skin)

    def lashes(depth):
        def tone(co):
            d = (co - centre).length
            e = math.asin(max(-1, min(1, (co.z - centre.z) / d)))
            if d < r * 1.08 and depth:
                return 0.045, 0.030, 0.026
            k = 1 - 0.22 * math.exp(-((e - 0.86) / 0.16) ** 2) if depth else 1
            return 0.90 * k, 0.77 * k, 0.73 * k
        return tone
    upper, lower = paint(lid(LID, 1.45), lashes(True)), paint(lid(-0.27, -1.45), lashes(False))
    for part, kind in ((white, 1), (upper, 2), (lower, 3)):
        mark(part, side * kind)
    return [white, upper, lower]


def mark(part, kind):
    """Remember which vertices are eyeball (1), upper lid (2) and lower lid (3), negative on the left, through a join."""
    layer = part.data.attributes.new('organ', 'INT', 'POINT')
    for entry in layer.data:
        entry.value = kind


def eye_seat(face, side):
    out = 0.392 if face.kind else EYE_OUT
    return face.at(Vector((side * out, -math.sqrt(1 - out ** 2 - 0.105 ** 2), 0.105)))


def eye_centre(face, side):
    return eye_seat(face, side) + Vector((0, face.eye * 0.5, 0))


def expressions(face):
    """Ways a face moves: name -> function of (place on the head, organ) giving a shift."""
    def front(p):
        return ease(0.035, -0.045, p.y)

    def blink(p, organ):
        if abs(organ) != 2:
            return Vector()
        side = 1 if organ > 0 else -1
        centre = eye_centre(face, side) - CENTRE
        q = p - centre
        r = q.length
        a, e = math.atan2(q.x, -q.y), math.asin(max(-1, min(1, q.z / r)))
        slope = 0.05 * a * side
        open_at = LID * (1 - (a / 1.25) ** 2) + slope
        shut_at = -0.29 * (1 - (a / 1.25) ** 2) + slope
        e = 1.45 + (e - 1.45) * (1.45 - shut_at) / max(0.05, 1.45 - open_at)
        return centre + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * r * 1.015 - p

    def jaw(p, organ):
        if organ:
            return Vector()
        # Sharp between the lips, and spread over the cheek beyond their corners.
        soft = 0.0007 + 0.022 * ease(0.017, 0.040, abs(p.x))
        w = ease(LIPS_MEET + soft, LIPS_MEET - soft, p.z) * front(p) * ease(0.082, 0.045, abs(p.x))
        hinge = Vector((0, 0.012, -0.018))
        q = p - hinge
        turned = Vector((q.x, q.y * math.cos(0.13) - q.z * math.sin(0.13), q.z * math.cos(0.13) + q.y * math.sin(0.13)))
        return (turned - q) * w

    def smile(p, organ):
        if organ:
            return Vector()
        side = 1 if p.x > 0 else -1
        corner = math.exp(-((abs(p.x) - 0.025) / 0.014) ** 2 - ((p.z - LIPS_MEET) / 0.013) ** 2) * front(p)
        cheek = math.exp(-((abs(p.x) - 0.042) / 0.016) ** 2 - ((p.z + 0.026) / 0.016) ** 2) * front(p)
        return Vector((side * 0.0064, 0.0022, 0.0070)) * corner + Vector((side * 0.0006, -0.0034, 0.0048)) * cheek

    def purse(p, organ):
        if organ:
            return Vector()
        w = math.exp(-((p.x) / 0.026) ** 4 - ((p.z - LIPS_MEET) / 0.014) ** 2) * front(p)
        return Vector((-p.x * 0.30, -0.0042, 0)) * w

    def raise_brow(p, organ):
        if organ:
            return Vector()
        return Vector((0, 0, 0.0048)) * math.exp(-((abs(p.x) - 0.028) / 0.026) ** 2 - ((p.z - 0.031) / 0.013) ** 2) * front(p)

    def frown(p, organ):
        if organ:
            return Vector()
        side = 1 if p.x > 0 else -1
        return Vector((-side * 0.0022, -0.0008, -0.0040)) * math.exp(-((abs(p.x) - 0.015) / 0.014) ** 2 - ((p.z - 0.029) / 0.012) ** 2) * front(p) * min(1, abs(p.x) / 0.004)

    def grieve(p, organ):
        """The brows climb in the middle, and the corners of the mouth go down."""
        if organ:
            return Vector()
        side = 1 if p.x > 0 else -1
        inner = math.exp(-((abs(p.x) - 0.011) / 0.011) ** 2 - ((p.z - 0.031) / 0.012) ** 2)
        outer = math.exp(-((abs(p.x) - 0.042) / 0.013) ** 2 - ((p.z - 0.029) / 0.012) ** 2)
        corner = math.exp(-((abs(p.x) - 0.024) / 0.012) ** 2 - ((p.z - LIPS_MEET) / 0.012) ** 2)
        chin = math.exp(-(p.x / 0.016) ** 2 - ((p.z - LIPS_MEET + 0.020) / 0.009) ** 2)
        return (Vector((-side * 0.0010, -0.0006, 0.0052)) * inner + Vector((0, 0, -0.0020)) * outer
                + Vector((side * 0.0008, 0.0006, -0.0040)) * corner + Vector((0, -0.0012, 0.0016)) * chin) * front(p)

    def stare(p, organ):
        """The lids draw back from the eye."""
        if abs(organ) < 2:
            return Vector()
        q = p - (eye_centre(face, 1 if organ > 0 else -1) - CENTRE)
        a = math.atan2(q.x, -q.y)
        near = math.exp(-((math.asin(max(-1, min(1, q.z / q.length))) - (0.40 if abs(organ) == 2 else -0.27)) / 0.55) ** 2)
        return Vector((0, 0.0004, 0.0024 if abs(organ) == 2 else -0.0012)) * near * max(0, math.cos(a * 1.2))

    def snarl(p, organ):
        """The upper lip lifts off the teeth, the nose wrinkles, and the lower lids tighten."""
        if organ:
            if abs(organ) != 3:
                return Vector()
            q = p - (eye_centre(face, 1 if organ > 0 else -1) - CENTRE)
            return Vector((0, 0, 0.0018)) * max(0, math.cos(math.atan2(q.x, -q.y) * 1.2))
        lip = math.exp(-((abs(p.x) - 0.015) / 0.010) ** 2 - ((p.z - LIPS_MEET - 0.006) / 0.006) ** 2) * ease(LIPS_MEET - 0.0008, LIPS_MEET + 0.0008, p.z)
        wing = math.exp(-((abs(p.x) - 0.015) / 0.008) ** 2 - ((p.z + 0.030) / 0.010) ** 2)
        cheek = math.exp(-((abs(p.x) - 0.036) / 0.015) ** 2 - ((p.z + 0.014) / 0.013) ** 2)
        return (Vector((0, -0.0006, 0.0042)) * lip + Vector((0, 0.0004, 0.0024)) * wing + Vector((0, -0.0014, 0.0022)) * cheek) * front(p)

    def turn(axis):
        """An eyeball rolling in its socket. Straight-line shifts, so that the same key serves both ways."""
        def move(p, organ):
            if abs(organ) != 1:
                return Vector()
            q = p - (eye_centre(face, organ) - CENTRE)
            return axis.cross(q) * (0.30 if q.y < 0 else 0)
        return move
    return {'blink': blink, 'jaw': jaw, 'smile': smile, 'purse': purse, 'raise': raise_brow, 'frown': frown,
            'grieve': grieve, 'stare': stare, 'snarl': snarl, 'glance': turn(Vector((0, 0, 1))), 'lift': turn(Vector((-1, 0, 0)))}


def animate(obj, face):
    """Give a part of the face its shape keys, leaving out those that do not touch it."""
    mesh = obj.data
    organs = [entry.value for entry in mesh.attributes['organ'].data] if 'organ' in mesh.attributes else [0] * len(mesh.vertices)
    rest = [v.co.copy() for v in mesh.vertices]
    moves = {}
    for name, extra in VARIANTS.items():
        other = Face(face.woman, extra, face.kind)
        seats = {side: eye_centre(other, side) - eye_centre(face, side) for side in (-1, 1)}

        def shift(p, organ, other=other, seats=seats):
            if organ:  # an eye moves whole, with its lids
                return seats[1 if organ > 0 else -1]
            d = p.normalized()
            return other.at(d) - face.at(d)
        moves[name] = shift
    moves.update(expressions(face))
    obj.shape_key_add(name='Basis', from_mix=False)
    for name, move in moves.items():
        shifts = [move(co - CENTRE, organ) for co, organ in zip(rest, organs)]
        if max(s.length for s in shifts) < 0.0003:
            continue
        key = obj.shape_key_add(name=name, from_mix=False)
        for point, co, s in zip(key.data, rest, shifts):
            point.co = co + (s if s.length > 0.00002 else Vector())
    if 'organ' in mesh.attributes:
        mesh.attributes.remove(mesh.attributes['organ'])


def brow(face):
    hair = material('Hair', WHITE, rough=0.85)
    thick = 0.0038 if face.woman else 0.0044

    def ridge(d):
        x = abs(d.x)
        if d.y > 0 or not 0.12 < x < 0.68:
            return -0.004
        line = 0.225 + 0.045 * math.sin((x - 0.12) / 0.56 * math.pi * 0.85)
        wide = (0.026 if face.woman else 0.030) * ease(0.72, 0.40, x)
        t = thick * math.exp(-((d.z - line) / max(wide, 0.004)) ** 2) * ease(0.12, 0.20, x) - 0.0009
        return t if t > 0 else -0.004
    return paint(skull('brows', face, hair, ridge, 120, 120), lambda co: (0.85, 0.85, 0.85))


# --- hair ------------------------------------------------------------------------------------

def hairline(d, front=0.60):
    a = azimuth(d)
    line = front + 0.05 * math.cos(a * 3)
    line -= ease(0.75, 1.15, a) * (front - 0.16)       # temples
    line -= ease(1.20, 1.38, a) * 0.10                 # in front of the ear
    line -= ease(1.75, 2.10, a) * 0.72                 # behind it, down to the nape
    return line


def strands(d, seed, scale=1.0):
    a = math.atan2(d.x, -d.y)
    return noise.noise(Vector((a * 9 * scale, d.z * 1.6 + a, seed))) * 0.6 + noise.noise(Vector((a * 21 * scale, d.z * 2.5, seed + 4))) * 0.4


def shaded(obj, seed):
    """Lighter and darker locks, darker at the roots."""
    def shade(co):
        d = (co - CENTRE).normalized()
        k = 0.92 + 0.42 * strands(d, seed, 1.4)
        return k, k, k
    return paint(obj, shade)


def cap(face, name, depth, front=0.60, rough=0.35, seed=1, soft=0.13, top=0.0):
    hair = material('Hair', WHITE, rough=0.85)

    def thickness(d):
        over = d.z - hairline(d, front)
        if over <= -0.09:
            return -0.004
        # It rises out of the skin over a finger's width, so the hairline is a line and not a stair.
        return -0.004 + (0.004 + depth * (1 + rough * strands(d, seed)) + top * max(0, d.z) ** 2) * ease(-0.05, max(0.06, soft), over + 0.03 * strands(d, seed + 9, 2.2))
    obj = skull(name, face, hair, thickness, 92, 58)
    # How far above the hairline each point is, 0.02 to 0.49. The game's hair shader thins it out strand by strand near the line.
    layer = obj.data.uv_layers.get('UVMap') or obj.data.uv_layers.new(name='UVMap')
    for loop in obj.data.loops:
        d = (obj.data.vertices[loop.vertex_index].co - CENTRE).normalized()
        layer.data[loop.index].uv = (max(0.02, min(0.49, (d.z - hairline(d, front) + 0.10) * 1.5)), 0)
    return shaded(obj, seed)


def combed(d, crown, part):
    """Which way hair lies at `d`. `part` is None (down from the crown), 'back', or where the parting runs."""
    lie = d - crown * d.dot(crown)
    if part == 'back':
        lie = lie.normalized().lerp(Vector((0, 1, -0.10)), ease(0.95, 0.30, d.y) * 0.95)
    elif part is not None:
        side = 1 if d.x > part else -1
        lie = lie.normalized().lerp(Vector((side, 0.42, -0.10)), ease(0.45, -0.25, d.y) * ease(0.02, 0.40, d.z) * 0.95)
    return (lie - d * lie.dot(d)).normalized()


def locks(face, name, count, length, lift, seed, front=0.60, wide=0.0085, curl=0.0, part=None, stop=-0.16):
    """Tapered locks, combed. They break up the cap's surface and hide its cut edge."""
    hair = material('Hair', WHITE, rough=0.85)
    dice = random.Random(seed)
    crown = Vector((0.10, 0.42, 0.90)).normalized()
    roots = []
    for n in range(count * 6):  # an even scatter over the sphere, kept where hair grows
        z = 1 - 2 * (n + 0.5) / (count * 6)
        a = n * 2.399963 + dice.uniform(-0.2, 0.2)
        d = Vector((math.sin(a) * math.sqrt(1 - z * z), -math.cos(a) * math.sqrt(1 - z * z), z))
        if d.z - hairline(d, front) > 0.015 and d.angle(crown) > 0.10:
            roots.append(d)
    dice.shuffle(roots)

    def build(bm):
        layer = bm.loops.layers.uv.new('UVMap')
        for d in roots[:count]:
            away = combed(d, crown, part)
            first = dice.randint(1, 60)  # whole, so the shader can tell the edge of a lock from its middle
            axis = d.cross(away).normalized()
            long, sweep = length * dice.uniform(0.75, 1.2), dice.uniform(-0.35, 0.35) * (1 if curl else 0.4)
            girth, rise = wide * dice.uniform(0.7, 1.3), lift + dice.uniform(-0.0012, 0.0022)
            rows = []
            for k in range(5):
                t = k / 4
                bend = Matrix.Rotation(long * t, 3, axis)
                q = (bend @ d + axis * (sweep * long * t * t + curl * math.sin(t * 7 + n_of(d) * 9))).normalized()
                over = q.z - hairline(q, front)
                if over < stop:  # never down over the eyes
                    q = (q + Vector((0, 0, stop - over))).normalized()
                centre = face.at(q, rise * (0.75 + 0.55 * math.sin(math.pi * min(1, t * 1.1))) * (1 - 0.55 * t * t) if curl else rise - 0.0035 * (1 - t) ** 3 - 0.0042 * t ** 3)
                half = girth * (0.55 + 0.75 * math.sin(math.pi * (0.18 + 0.62 * t))) * (1 - t ** 3) + 0.0004
                rows.append([bm.verts.new(centre - axis * half - q * 0.003), bm.verts.new(centre + q * half * (0.42 if curl else 0.24)), bm.verts.new(centre + axis * half - q * 0.003)])
            for k, (one, two) in enumerate(zip(rows, rows[1:])):
                for i in range(2):
                    comb(bm.faces.new((one[i], two[i], two[i + 1], one[i + 1])), layer, first, ((i, k), (i, k + 1), (i + 1, k + 1), (i + 1, k)))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        for f in bm.faces:  # open strips have no inside: face them all away from the head
            if f.normal.dot(f.calc_center_median() - CENTRE) < 0:
                f.normal_flip()

    def shade(co):
        k = 0.86 + 0.34 * n_of((co - CENTRE).normalized() * 3)
        return k, k, k
    return paint(solid(name, build, hair), shade)


def comb(face, layer, first, corners, whole=False):
    """Say which way the strands run: u goes across them, v along. The game's hair shader draws them by it,
    and frays the edges of a lock unless it is `whole`."""
    for loop, (across, along) in zip(face.loops, corners):
        loop[layer].uv = (first + across * 0.5, along * 0.25 + (100 if whole else 0))


def n_of(d):
    return noise.noise(Vector((d.x * 5.1, d.y * 5.1, d.z * 5.1))) * 0.5 + 0.5


def hanging(face, a, z, lift):
    """Where hair lies that hangs down at azimuth `a`: on the skull, past the ear, in to the neck and out over the shoulder."""
    x, y = math.sin(a), -math.cos(a)
    rise = max(0, min(0.98, (z - CENTRE.z) / 0.122))
    flat = math.sqrt(1 - rise * rise)
    p = face.at(Vector((x * flat, y * flat, rise)), lift)
    down = max(0, CENTRE.z - 0.02 - z)
    tuck = 0.020 * ease(0.02, 0.11, down) - 0.046 * ease(0.09, 0.20, down)
    return Vector((p.x - x * tuck, p.y - y * tuck + 0.022 * ease(0.10, 0.24, down) * max(0, y), z))


def fall(face, name, length, seed, front=70, lift=0.012, count=90):
    """Long hair: tapered tresses side by side, rooted under the cap, over a plain sheet that fills the gaps."""
    hair = material('Hair', WHITE, rough=0.85)
    dice = random.Random(seed)
    lowest = CENTRE.z - 0.02 - length

    def build(bm):
        layer = bm.loops.layers.uv.new('UVMap')
        sheet, sides, rows = [], 26, 8
        for r in range(rows + 1):
            sheet.append([])
            for i in range(sides + 1):
                a = math.radians(front + 4 + (352 - 2 * front) * i / sides)
                sheet[r].append(bm.verts.new(hanging(face, a, 1.800 + (lowest + 0.030 - 1.800) * r / rows, lift - 0.004)))
        for r in range(rows):
            for i in range(sides):
                comb(bm.faces.new((sheet[r][i], sheet[r][i + 1], sheet[r + 1][i + 1], sheet[r + 1][i])), layer, 1 + i * 0.5, ((0, r), (1, r), (1, r + 1), (0, r + 1)), True)
        # Seen from the front, the far side shows its inside. Give the sheet a back.
        both = bmesh.ops.duplicate(bm, geom=bm.faces[:])
        bmesh.ops.reverse_faces(bm, faces=[g for g in both['geom'] if isinstance(g, bmesh.types.BMFace)])
        for n in range(count):
            turn = (n + dice.uniform(0, 1)) / count
            edge = min(turn, 1 - turn) * 2
            a = math.radians(front + (360 - 2 * front) * turn)
            top, end = 1.812 - dice.uniform(0, 0.03), lowest + dice.uniform(-0.022, 0.026) + 0.05 * (1 - ease(0, 0.35, edge)) * min(1, length / 0.2)
            half, bias, phase, first = dice.uniform(0.0090, 0.0145), dice.uniform(-0.05, 0.05), dice.uniform(0, 6), dice.randint(1, 60)
            over = lift + dice.uniform(0, 0.0055)
            strip, steps = [], 9
            for k in range(steps + 1):
                t = k / steps
                z = top + (end - top) * t
                b = a + bias * t * t + 0.035 * math.sin(t * 7 + phase) * t
                mid = hanging(face, b, z, over - 0.004 * (1 - t) ** 4 + 0.004 * t * math.sin(t * 9 + phase))
                out = Vector((math.sin(b), -math.cos(b), 0))
                along = Vector((math.cos(b), math.sin(b), 0))
                w = half * (1 - 0.88 * ease(0.62, 1, t)) * ease(-0.15, 0.2, t)
                strip.append([bm.verts.new(mid - along * w - out * 0.003), bm.verts.new(mid + out * w * 0.34), bm.verts.new(mid + along * w - out * 0.003)])
            for k, (one, two) in enumerate(zip(strip, strip[1:])):
                for i in range(2):
                    comb(bm.faces.new((one[i], one[i + 1], two[i + 1], two[i])), layer, first, ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)))

    obj = solid(name, build, hair)
    return paint(obj, lambda co: (lambda k: (k, k, k))((0.80 + 0.34 * n_of((co - CENTRE) * 9)) * (0.80 + 0.20 * ease(1.62, 1.72, co.z))))


def bun(face, at, size, seed):
    hair = material('Hair', WHITE, rough=0.85)
    lump = ball_at(at, size, hair, 14)
    for v in lump.data.vertices:
        v.co += (v.co - Vector(at)).normalized() * noise.noise(v.co * 60) * 0.004
    return paint(lump, lambda co: (0.86, 0.86, 0.86))


def plait(points, radius):
    """Three strands crossing over one another down a line, tied off with a tuft."""
    hair = material('Hair', WHITE, rough=0.85)
    points = [Vector(p) for p in points]
    spans = [(b - a).length for a, b in zip(points, points[1:])]
    total = sum(spans)

    def at(s):
        for a, b, span in zip(points, points[1:], spans):
            if s <= span:
                return a.lerp(b, s / span), (b - a).normalized()
            s -= span
        return points[-1].copy(), (points[-1] - points[-2]).normalized()

    def build(bm):
        layer = bm.loops.layers.uv.new('UVMap')
        steps = round(total / 0.0085)
        out = Vector((points[0].x, points[0].y, 0)).normalized()
        for n in range(3):
            rows = []
            for k in range(steps + 1):
                t = k / steps
                mid, along = at(t * total)
                side = along.cross(out).normalized()
                front = side.cross(along).normalized()
                turn = t * total / (radius * 4.2) * 2 * math.pi + n * 2 * math.pi / 3
                thick = radius * (1 - 0.35 * t)
                c = mid + side * math.sin(turn) * thick * 0.62 + front * math.sin(2 * turn) * thick * 0.34
                slim = thick * 0.60 * (1 if k < steps else 0.5)
                rows.append([bm.verts.new(c + (side * math.cos(q) + front * math.sin(q) * 0.85) * slim) for q in (2 * math.pi * i / 6 for i in range(6))])
            for k, (one, two) in enumerate(zip(rows, rows[1:])):
                for i in range(6):
                    j = (i + 1) % 6
                    comb(bm.faces.new((one[i], one[j], two[j], two[i])), layer, 3 + n * 9, ((i * 0.5, k * 0.3), (i * 0.5 + 0.5, k * 0.3), (i * 0.5 + 0.5, k * 0.3 + 0.3), (i * 0.5, k * 0.3 + 0.3)), True)
    end, down = at(total)
    tail = rod(end - down * 0.006, end + down * 0.045, radius * 0.62, radius * 0.12, hair, 9)
    tie = rod(end - down * 0.004, end + down * 0.006, radius * 0.74, radius * 0.74, material('Leather', LEATHER, rough=0.85), 10)
    return [paint(solid('plait', build, hair), lambda co: (0.92, 0.92, 0.92)), paint(tail, lambda co: (0.86, 0.86, 0.86)), paint(tie, lambda co: WHITE)]


def hair_styles(face):
    def make(name, *parts):
        return join(list(parts), name)
    styles = [
        make('hair_cropped', cap(face, 'c', 0.0040, 0.62, 0.20, 2, 0.08), locks(face, 'k', 400, 0.24, 0.0056, 2, 0.62, 0.0042, stop=-0.05)),
        make('hair_short', cap(face, 'c', 0.0125, 0.62, 0.25, 5, 0.20, 0.007), locks(face, 'k', 340, 0.62, 0.0175, 5, 0.62, 0.0070, part=0.30, stop=-0.06)),
        make('hair_swept', cap(face, 'c', 0.0170, 0.66, 0.30, 9, 0.16, 0.012), locks(face, 'k', 310, 0.80, 0.0205, 9, 0.66, 0.0079, part='back', stop=-0.04), fall(face, 'f', 0.105, 4, 98, 0.011, 44)),
        make('hair_long', cap(face, 'c', 0.0130, 0.60, 0.22, 7, 0.16, 0.005), locks(face, 'k', 310, 0.80, 0.0175, 7, 0.60, 0.0076, part=0.0, stop=-0.05), fall(face, 'f', 0.235, 7, 74, 0.0125, 66)),
        make('hair_tied', cap(face, 'c', 0.0090, 0.61, 0.20, 3, 0.14), locks(face, 'k', 310, 0.75, 0.0115, 3, 0.61, 0.0066, part='back', stop=-0.03), bun(face, (0, 0.122, 1.752), (0.026, 0.024, 0.026), 1),
             *plait([(0, 0.142, 1.74), (0, 0.150, 1.66), (0, 0.128, 1.52)], 0.019)),
        make('hair_bun', cap(face, 'c', 0.0105, 0.60, 0.20, 8, 0.14), locks(face, 'k', 310, 0.75, 0.0130, 8, 0.60, 0.0066, part='back', stop=-0.03), bun(face, (0, 0.118, 1.800), (0.044, 0.038, 0.040), 2)),
        make('hair_plaits', cap(face, 'c', 0.0100, 0.60, 0.20, 6, 0.14), locks(face, 'k', 310, 0.75, 0.0125, 6, 0.60, 0.0066, part=0.0, stop=-0.04),
             *[k for s in (-1, 1) for k in plait([(s * 0.088, 0.036, 1.735), (s * 0.098, 0.012, 1.62), (s * 0.092, -0.074, 1.47)], 0.019)]),
    ]
    curls = cap(face, 'c', 0.0240, 0.58, 0.2, 11, 0.12, 0.004)
    for v in curls.data.vertices:
        d = (v.co - CENTRE).normalized()
        if v.co.z > 1.66:
            v.co += d * (abs(noise.noise(v.co * 42)) * 0.026 - 0.004)
    curls.name = curls.data.name = 'hair_curly'
    styles.append(join([curls, locks(face, 'k', 190, 0.34, 0.0330, 11, 0.58, 0.0100, 0.10)], 'hair_curly'))
    return styles


def leaf_ears(woman):
    """The long ears of the Iven: a leaf swept up and back, over the common ear."""
    skin, tips = material('Skin', WHITE, rough=0.58), []
    for s in (-1, 1):
        ear = ball_at((0, 0, 0), (0.0065, 0.017, 0.052), skin, 18)
        for v in ear.data.vertices:
            t = max(0.0, v.co.z / 0.052)
            v.co.y = v.co.y * (1 - t * 0.55) + t * t * 0.022
            v.co.x = v.co.x * (1 - t * 0.5) + s * t * 0.012 - s * 0.0035 * max(0.0, 1 - (v.co.y / 0.012) ** 2) * (1 if v.co.x * s > 0 else 0)
        x = 0.0755 if not woman else 0.072
        ear.data.transform(Matrix.Translation((s * (x + 0.007), 0.018, 1.752)) @ Matrix.Rotation(-0.30, 4, 'X') @ Matrix.Rotation(s * 0.24, 4, 'Y'))
        tips.append(ear)
    return join(tips, 'ears_leaf')


def wild_parts(face):
    """What only a goblin or a troll wears: ears, quills and teeth, or moss and stone."""
    skin, hair, bone = material('Skin', WHITE, rough=0.58), material('Hair', WHITE, rough=0.85), material('Tusk', (0.62, 0.53, 0.36), rough=0.5)
    chance = random.Random(7)
    if face.kind == 'goblin':
        ears = []
        for s in (-1, 1):  # long as a hare's, held out and drooping at the tip
            def build(bm, s=s):
                rows = []
                for k in range(13):
                    t = k / 12
                    wide = 0.034 * math.sin(math.pi * min(1, t * 0.93 + 0.12)) ** 0.8 + 0.002
                    mid = Vector((s * (0.078 + 0.175 * t), 0.012 + 0.050 * t, 1.738 + 0.050 * math.sin(t * 2.5) - 0.045 * t * t))
                    rows.append([bm.verts.new(mid + Vector((0, math.cos(a) * 0.010 - 0.010 * (math.sin(a) ** 2 < 0.4 and math.cos(a) < 0), math.sin(a) * wide))) for a in (2 * math.pi * i / 12 for i in range(12))])
                for a, b in zip(rows, rows[1:]):
                    for i in range(12):
                        bm.faces.new((a[i], a[(i + 1) % 12], b[(i + 1) % 12], b[i]))
                bm.faces.new(rows[-1])
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
            ears.append(paint(solid('ear', build, skin), lambda co: (0.95 - 1.3 * max(0, abs(co.x) - 0.09), 0.84 - 1.3 * max(0, abs(co.x) - 0.09), 0.80 - 1.3 * max(0, abs(co.x) - 0.09))))
        quills = []
        for _ in range(120):
            a, e = chance.uniform(1.3, math.pi) * chance.choice((-1, 1)), chance.uniform(-0.25, 1.45)
            if e > 0.75:
                a = chance.uniform(-math.pi, math.pi)
            d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
            if d.y < -0.42:
                continue
            root = face.at(d, -0.004)
            quills.append(rod(root, root + (d * 0.6 + Vector((0, 0.9, 0.25))).normalized() * chance.uniform(0.045, 0.105), 0.0034, 0.0006, hair, 5))
        teeth = []
        for x in (-0.017, -0.009, 0.010, 0.018):
            root = face.at(Vector((x / 0.075, -0.95, -0.47)).normalized(), -0.002)
            teeth.append(rod(root, root + Vector((0, -0.004, 0.012)), 0.0026, 0.0005, bone, 6))
        return [join(ears, 'ears_long'), join(quills, 'hair_quills'), join(teeth, 'kit_teeth')], []
    moss, stone = material('Moss', (0.10, 0.16, 0.04), rough=1), material('Slab', (0.16, 0.155, 0.14), rough=0.95)
    teeth = []
    for s in (-1, 1):
        root = face.at(Vector((s * 0.30, -0.90, -0.50)).normalized(), -0.004)
        teeth.append(rod(root, root + Vector((s * 0.006, -0.012, 0.034)), 0.0075, 0.0012, bone, 8))

    def growth(d):
        t = 0.016 * ease(0.18, 0.50, d.z + 0.30 * noise.noise(d * 5) - (0.25 if d.y < -0.4 else 0)) * (1 + 0.9 * noise.noise(d * 14))
        return t if t > 0.001 else -0.004

    def slabs(places):
        made = []
        for k, (at, size) in enumerate(places):
            def build(bm, at=at, size=size, k=k):
                bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
                for v in bm.verts:
                    n = noise.noise(v.co * 1.7 + Vector((k * 5.1, 0, 0)))
                    v.co *= 1 + 0.35 * n
                    v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(at)
            made.append(solid('slab', build, stone))
        return made
    back = slabs([((0, 0.19, 1.42), (0.15, 0.07, 0.10)), ((-0.17, 0.13, 1.50), (0.11, 0.09, 0.07)), ((0.17, 0.13, 1.50), (0.11, 0.09, 0.07)),
                  ((-0.10, 0.20, 1.26), (0.10, 0.06, 0.09)), ((0.11, 0.20, 1.24), (0.10, 0.06, 0.09)), ((0, 0.19, 1.10), (0.12, 0.06, 0.08))])
    tufts = []
    for _ in range(26):
        x, z = chance.uniform(-0.22, 0.22), chance.uniform(1.08, 1.56)
        tufts.append(ball_at((x, 0.235 - 0.35 * abs(x) ** 1.4, z), (chance.uniform(0.02, 0.05), 0.016, chance.uniform(0.015, 0.035)), moss, 8))
    return [join(teeth, 'kit_teeth'), join([skull('moss', face, moss, growth, 72, 52)], 'hair_moss')], [join(back + tufts, 'kit_slabs')]


def swell(kind, armature):
    """Reshape a man's body and clothes: big hands and feet for a goblin, bulk for a troll."""
    place = lambda bone: armature.matrix_world @ armature.data.bones[bone].head_local
    palms = {s: place(f'middle_01_{k}').lerp(place(f'hand_{k}'), 0.35) for s, k in ((1, 'l'), (-1, 'r'))}
    palms = {(1 if p.x > 0 else -1): p for p in palms.values()}
    arm_at = palms[1]

    def move(co):
        side, x = (1 if co.x > 0 else -1), abs(co.x)
        p = co.copy()
        hand = ease(arm_at.x - 0.13, arm_at.x - 0.05, x)
        foot = ease(0.16, 0.06, co.z)
        limb = ease(0.22, 0.32, x) * (1 - hand)
        torso = ease(0.30, 0.18, x) * ease(0.86, 1.05, co.z)
        legs = ease(1.00, 0.80, co.z) * (1 - foot) if x < 0.4 else 0
        grow, thick, belly, stout, big = (1.38, 0.86, (0.88, 0.94), 0.86, 1.32) if kind == 'goblin' else (1.42, 1.60, (1.24, 1.34), 1.34, 1.35)
        palm = palms[side]
        p = p.lerp(palm + (co - palm) * grow, hand)
        axis = Vector((co.x, arm_at.y, 1.44 + (arm_at.z - 1.44) * ease(0.2, arm_at.x, x)))
        p = p.lerp(axis + (co - axis) * thick, limb)
        round_ = 1 + (0.22 * math.exp(-((co.z - 1.05) / 0.16) ** 2) if kind == 'troll' else 0.10 * math.exp(-((co.z - 1.02) / 0.10) ** 2) if co.y < 0 else 0)
        p = p.lerp(Vector((co.x * belly[0], co.y * belly[1] * round_, co.z)), torso)
        mid = Vector((side * 0.105, 0.02, co.z))
        p = p.lerp(mid + (co - mid) * stout, legs * (0 if x > 0.30 else 1))
        ankle = Vector((side * 0.11, 0.03, 0))
        return p.lerp(Vector((ankle.x + (co.x - ankle.x) * big, ankle.y + (co.y - ankle.y) * big, co.z)), foot)
    return move


def beards(face):
    hair = material('Hair', WHITE, rough=0.85)

    def shape(depth, long=0.0, stubble=False):
        def thickness(d):
            a = azimuth(d)
            top = -0.30 - 0.14 * math.exp(-(a / 0.42) ** 2) + ease(0.75, 1.25, a) * 0.36
            if d.z > top or a > 1.42 or d.z < -0.93:
                return -0.004
            mouth = math.exp(-(a / 0.24) ** 2 - ((d.z + 0.455) / 0.075) ** 2)
            edge = ease(0, 0.14, top - d.z) * ease(1.42, 1.22, a)
            t = depth * edge * (1 + 0.5 * strands(d, 3)) * (1 - mouth * 1.5) + long * ease(-0.55, -0.85, d.z) * ease(0.9, 0.2, a)
            return t if t > 0.0006 else -0.004
        return thickness

    def lip(d):
        a = azimuth(d)
        t = 0.0085 * math.exp(-((d.z + 0.350 + 0.16 * max(0, a - 0.12)) / 0.052) ** 2) * ease(0.50, 0.30, a) - 0.0022
        return t if t > 0 else -0.004

    def tache():
        return shaded(skull('m', face, hair, lip, 90, 64), 5)
    out = [join([tache()], 'beard_moustache'),
           join([tache(), shaded(skull('b', face, hair, shape(0.0095), 72, 52), 3)], 'beard_short')]
    full = shaded(skull('b', face, hair, shape(0.017, 0.030), 72, 52), 6)
    for v in full.data.vertices:  # weigh it down
        if v.co.z < 1.655:
            v.co.z -= (1.655 - v.co.z) * 0.55
            v.co.y -= (1.655 - v.co.z) * 0.10
    return out + [join([tache(), full], 'beard_full')]


# --- hats ----------------------------------------------------------------------------------------

def hats(face):
    cloth = material('Hat', WHITE, rough=1)
    linen = material('Linen', LINEN, rough=1)
    iron = material('Iron', IRON, 0.9, 0.42)

    def dome(name, mat, lift, line, back=None, flop=0.0):
        def thickness(d):
            low = line if back is None else line + (back - line) * ease(0.9, 1.9, azimuth(d))
            # Rising out of the skin over a finger's width, so the edge is a line and not a stair.
            return -0.004 + (lift + 0.004 + flop * max(0, d.z) * max(0, d.y + 0.5)) * ease(-0.05, 0.05, d.z - low)
        return skull(name, face, mat, thickness, 72, 56)

    def brim(inner, outer, z0, z1, mat, lift=0.0):
        def build(bm):
            rows = []
            for radius, z in ((inner, z0), ((inner + outer) / 2, (z0 + z1) / 2 + 0.004), (outer, z1)):
                rows.append([bm.verts.new((math.sin(a) * radius * 0.94, 0.006 - math.cos(a) * radius * 1.10, z + lift * abs(math.sin(a)) ** 2)) for a in (2 * math.pi * i / 32 for i in range(32))])
            for a, b in zip(rows, rows[1:]):
                for i in range(32):
                    bm.faces.new((a[i], a[(i + 1) % 32], b[(i + 1) % 32], b[i]))
            bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.005)
        return solid('brim', build, mat)

    def weave(np, u, v):
        k = 0.72 + 0.28 * np.abs(np.sin(u * 170) * np.sin(v * 170))
        return k[..., None] * np.array([0.60, 0.45, 0.20])
    straw = image_material('Straw', 128, weave, 1)
    hood = [draped(0.215, 1.470, cloth, 50, 0.004)]
    veil = [draped(0.165, 1.455, linen, 62)]
    coif = [dome('d', linen, 0.0125, 0.52, -0.72), ]
    kettle = [dome('d', iron, 0.020, 0.30), brim(0.098, 0.172, 1.772, 1.742, iron)]
    # A flat-topped helm, with a cross on the face to stiffen it and a slit to see through.
    harness, dark = material('Harness', (0.34, 0.35, 0.37), 0.9, 0.46), material('Dark', (0.01, 0.01, 0.01), rough=1)

    def barrel(bm):
        rows = []
        for z, wide, deep in ((1.560, 0.118, 0.142), (1.640, 0.120, 0.146), (1.730, 0.119, 0.142), (1.815, 0.112, 0.132), (1.862, 0.098, 0.116), (1.874, 0.070, 0.084)):
            rows.append([bm.verts.new((math.sin(a) * wide, 0.010 - math.cos(a) * deep * (1.05 if math.cos(a) > 0.92 else 1), z)) for a in (2 * math.pi * i / 36 for i in range(36))])
        for a, b in zip(rows, rows[1:]):
            for i in range(36):
                bm.faces.new((a[i], a[(i + 1) % 36], b[(i + 1) % 36], b[i]))
        bm.faces.new(rows[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    helm = [solid('barrel', barrel, harness)]
    for s in (-1, 1):
        helm.append(box((s * 0.050, -0.128, 1.728), (0.068, 0.030, 0.011), dark, turn=Matrix.Rotation(s * 0.42, 4, 'Z')))
        for i in range(8):
            helm.append(ball_at((s * (0.026 + 0.016 * (i % 4)), -0.142 + 0.007 * (i % 4), 1.655 - 0.022 * (i // 4)), (0.0045, 0.0045, 0.0045), dark, 6))
    brass = material('Brass', (0.55, 0.36, 0.10), 0.8, 0.35)
    helm += [box((0, -0.150, 1.705), (0.016, 0.012, 0.250), brass), box((0, -0.138, 1.752), (0.150, 0.016, 0.012), brass)]
    nasal = [dome('d', harness, 0.022, 0.34), box((0, -0.139, 1.715), (0.020, 0.008, 0.105), harness), rod((0, 0.0, 1.862), (0, 0.0, 1.885), 0.014, 0.002, harness, 8)]
    return [
        join(helm, 'hat_helm'), join(nasal + [draped(0.165, 1.478, mail_material(), 58, 0.002)], 'hat_nasal'), join([draped(0.190, 1.462, mail_material(), 52, 0.006)], 'hat_mail'),
        join(hood, 'hat_hood'), join(veil, 'hat_veil'), join(coif, 'hat_coif'), join(kettle, 'hat_kettle'),
        join([dome('d', straw, 0.018, 0.40), brim(0.096, 0.215, 1.782, 1.758, straw, 0.012)], 'hat_straw'),
        join([dome('d', cloth, 0.021, 0.44, 0.10, 0.020), brim(0.096, 0.112, 1.786, 1.796, cloth)], 'hat_cap'),
    ]


def draped(low, z1, mat, front, ease_=0.0):
    """One piece of cloth over the crown, open at the face and falling to the shoulders."""
    def build(bm):
        over, under, sides = 9, 9, 44
        width, depth, height, mid = 0.101 + ease_, 0.124 + ease_, 0.128 + ease_, 1.722
        grid = []
        for r in range(1, over + under + 1):
            if r <= over:  # over the skull
                e = math.pi / 2 * r / over
                z, wide, deep = mid + math.cos(e) * height, math.sin(e) ** 0.72 * width, math.sin(e) ** 0.72 * depth
            else:          # in to the neck, then out over the shoulders
                t = (r - over) / under
                z = mid + (z1 - mid) * t
                neck, flare = -0.010 * math.sin(math.pi * min(1, t * 1.6)), (low - width) * ease(0.35, 1, t)
                wide, deep = width + neck + flare, depth + neck + (low * 0.80 - depth) * ease(0.35, 1, t)
            open_ = front * ease(1.800, 1.750, z) * (1 - 0.80 * ease(1.62, 1.52, z))
            row = []
            for i in range(sides + 1):
                a = math.radians(open_ + (360 - 2 * open_) * i / sides)
                fold = 0.007 * math.sin(i * 1.15) * ease(1.66, z1, z) + 0.003 * noise.noise(Vector((i * 0.4, z * 18, low)))
                row.append(bm.verts.new((math.sin(a) * (wide + fold), 0.012 - math.cos(a) * (deep + fold), z)))
            grid.append(row)
        top = bm.verts.new((0, 0.012, mid + height))
        for i in range(sides):
            bm.faces.new((top, grid[0][i + 1], grid[0][i]))
        for a, b in zip(grid, grid[1:]):
            for i in range(sides):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0004)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.006)
        layer = bm.loops.layers.uv.verify()
        for face in bm.faces:
            for loop in face.loops:  # the seam falls at the open face
                x, y, z = loop.vert.co
                loop[layer].uv = (math.atan2(x, y) / (2 * math.pi) * 2, z * 3)
    return solid('cloth', build, mat)


# --- clothes -----------------------------------------------------------------------------------------

def cloth_material(name, folds=0.0, seam=0.0):
    """Undyed weave, tinted in the game."""
    def weave(np, u, v):
        thread = 0.90 + 0.06 * np.sin(u * 420) * np.sin(v * 420)
        blotch = 0.05 * np.sin(u * 17 + np.sin(v * 11) * 2) * np.sin(v * 13)
        shade = thread + blotch + folds * np.sin(u * 2 * np.pi * 7 + 0.8 * np.sin(v * 6))
        return np.repeat(np.clip(shade, 0.2, 1)[..., None], 3, axis=2)
    return image_material(name, 256, weave, 1)


def quilt_material():
    def quilt(np, u, v):
        rows = np.abs(np.sin(u * np.pi * 10))
        return np.repeat((0.42 + 0.50 * rows ** 0.5 + 0.04 * np.sin(v * 300))[..., None], 3, axis=2)
    return image_material('Gambeson', 256, quilt, 1)


def ringed_material():
    """Quilted linen with iron rings sewn on in staggered rows, each held by a stitch."""
    def sewn(np, u, v):
        cloth = 0.40 + 0.20 * np.abs(np.sin(u * np.pi * 12)) ** 0.5 + 0.03 * np.sin(u * 900) * np.sin(v * 900)
        row = np.floor(v * 12)
        x, y = (u * 12 + (row % 2) * 0.5) % 1 - 0.5, (v * 12) % 1 - 0.5
        r = np.hypot(x, y)
        ring = np.exp(-((r - 0.30) / 0.070) ** 2)
        shade = np.exp(-(np.hypot(x - 0.03, y + 0.07) - 0.31) ** 2 / 0.018) * 0.22
        stitch = np.exp(-((x / 0.035) ** 2 + ((y - 0.30) / 0.09) ** 2))
        k = (cloth - shade) * (1 - ring) + ring * (0.95 + 0.25 * np.sign(y) * np.abs(y)) - 0.5 * stitch
        return np.clip(k, 0.04, 1)[..., None] * np.ones(3)
    return image_material('Ringcoat', 512, sewn, 0.78, 0.25)


def leather_material():
    def hide(np, u, v):
        grain = 0.80 + 0.10 * np.sin(u * 60 + 3 * np.sin(v * 31)) * np.sin(v * 53 + 2 * np.sin(u * 23))
        lace = np.exp(-((np.abs(u * 3 % 1 - 0.5) - 0.02) / 0.012) ** 2) * (np.sin(v * 120) > 0)
        return np.repeat(np.clip(grain - 0.45 * lace, 0.1, 1)[..., None], 3, axis=2)
    return image_material('Jerkin', 256, hide, 0.72)


TOP = [(1.535, -0.090, 0.85), (1.505, -0.033, 1), (1.45, 0.010, 1), (1.32, 0.014, 1), (1.18, 0.013, 1), (1.05, 0.015, 1)]


def baldric(tailor, mat):
    """A strap from the left shoulder to the right hip, front and back."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new()
    rows, steps = [], 48
    high, wide = (0.212, 0.132) if tailor.woman else (0.235, 0.150)
    height = lambda i: 1.27 + high * math.cos(2 * math.pi * i / steps)  # tilted: high on the left, low on the right
    girths = [tailor.girth(height(i), 0.034 if tailor.woman else 0.020) for i in range(steps)]
    for i in range(steps):
        a = 2 * math.pi * i / steps
        c, s, z = math.cos(a), math.sin(a), height(i)
        # The body is measured in steps. Averaged along its length, leather lies in one line.
        w, front, back = (sum(girths[(i + n) % steps][k] for n in range(-5, 6)) / 11 for k in range(3))
        w = min(w, wide + 0.05 * ease(0.75, 0.25, c))
        k = (abs(c) ** 2.3 + abs(s) ** 2.3) ** (-1 / 2.3)
        x, y = c * k * w, 0.03 + s * k * (back if s > 0 else front)
        out = Vector((c, s, 0)).normalized()
        rows.append([bm.verts.new((x + out.x * o, y + out.y * o, z + h)) for h, o in ((-0.021, -0.004), (-0.019, 0.005), (0.019, 0.005), (0.021, -0.004))])
    for i, one in enumerate(rows):
        two = rows[(i + 1) % steps]
        for j in range(3):
            face = bm.faces.new((one[j], two[j], two[j + 1], one[j + 1]))
            face.smooth = True
            for loop, uv in zip(face.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))):
                loop[layer].uv = (uv[0] / 6, uv[1] / 3)
    return tailor.finish('strap', bm, mat)


def cuff(tailor, side, mat, x0, x1):
    """A buttoned linen band lying on the wrist: oval, as the wrist is, with a turned edge."""
    sign = -1 if side == 'r' else 1
    hand = tailor.armature.matrix_world @ tailor.armature.data.bones['hand_l'].head_local
    slim = 0.88 if tailor.woman else 1
    x0, x1 = (hand.x + x - 0.683 for x in (x0, x1))
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new()
    rows = []
    for t, y, z in ((0, 0.051, 0.049), (0.20, 0.050, 0.047), (0.38, 0.0465, 0.0435), (0.46, 0.0435, 0.0405), (0.70, 0.0405, 0.0350), (0.97, 0.0375, 0.0305), (1, 0.0360, 0.0290), (0.985, 0.0320, 0.0250)):
        rows.append([bm.verts.new((sign * (x0 + (x1 - x0) * t), hand.y + math.cos(a) * y * slim, hand.z - 0.004 + math.sin(a) * z * slim)) for a in (2 * math.pi * i / 24 for i in range(24))])
    for r, (one, two) in enumerate(zip(rows, rows[1:])):
        for i in range(24):
            j = (i + 1) % 24
            face = bm.faces.new((one[i], one[j], two[j], two[i]))
            face.smooth = True
            for loop, uv in zip(face.loops, ((i, r), (i + 1, r), (i + 1, r + 1), (i, r + 1))):
                loop[layer].uv = (uv[0] / 24, uv[1] / 6)
    band = tailor.finish('cuff', bm, mat, f'_{side}')
    band.vertex_groups.clear()
    lower, wrist = band.vertex_groups.new(name=f'lowerarm_{side}'), band.vertex_groups.new(name=f'hand_{side}')
    for v in band.data.vertices:  # it turns with the arm under it
        share = ease(hand.x - 0.040, hand.x + 0.026, abs(v.co.x))
        lower.add([v.index], 1 - share, 'REPLACE')
        wrist.add([v.index], share, 'REPLACE')
    return band


def collar(tailor, mat):
    """A shirt collar cut to the neck: it stands a little, folds over and lies on the tunic, and is open at the throat."""
    slim = 0.0405 if tailor.woman else 0.0490
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new()
    rows, sides = [], 44
    for z, out, spread in ((1.496, 0.022, 0.10), (1.522, 0.013, 0.12), (1.548, 0.0095, 0.17), (1.553, 0.0120, 0.19), (1.549, 0.0155, 0.20), (1.538, 0.0215, 0.23), (1.527, 0.0275, 0.27), (1.5245, 0.0285, 0.27), (1.5255, 0.0250, 0.27)):
        row = []
        for i in range(sides + 1):
            a = spread + (2 * math.pi - 2 * spread) * i / sides  # from one side of the throat round the back to the other
            front = ease(1.3, 0.2, min(a, 2 * math.pi - a))
            r = slim + out + 0.012 * ease(1.545, 1.500, z) + 0.0012 * math.sin(a * 7)
            row.append(bm.verts.new((math.sin(a) * r * 1.04, 0.026 - math.cos(a) * r, z - 0.020 * front + 0.008 * ease(0.4, -1, math.cos(a)))))
        rows.append(row)
    for r, (one, two) in enumerate(zip(rows, rows[1:])):
        for i in range(sides):
            face = bm.faces.new((one[i], one[i + 1], two[i + 1], two[i]))
            face.smooth = True
            for loop, uv in zip(face.loops, ((i, r), (i + 1, r), (i + 1, r + 1), (i, r + 1))):
                loop[layer].uv = (uv[0] / 14, uv[1] / 14)
    return tailor.finish('collar', bm, mat)


def wayfarer(tailor, leather):
    """What the hero sets out in: a linen shirt, a banded wool tunic, and a strapped purse. Our own cut."""
    wool, linen = cloth_material('Tunic', 0.03), material('Linen', (0.56, 0.50, 0.38), rough=1)
    brass = material('Brass', (0.55, 0.36, 0.10), 0.8, 0.35)
    # More rings than the plain tunic, so the shoulder falls away from the neck instead of standing square.
    top = [(1.530, -0.088, 0.86), (1.518, -0.062, 0.93), (1.500, -0.040, 0.97), (1.475, -0.016, 0.98), (1.44, 0.002, 0.99), (1.38, 0.010, 1), (1.28, 0.012, 1), (1.18, 0.012, 1), (1.09, 0.013, 1), (1.05, 0.012, 1)]
    skirt = [(1.00, 0.026, 1.01), (0.94, 0.040, 1.05), (0.86, 0.054, 1.11), (0.78, 0.062, 1.17), (0.695, 0.066, 1.22), (0.690, 0.069, 1.225), (0.640, 0.070, 1.25), (0.634, 0.062, 1.24)]
    slit = lambda a, z: z < 0.90 and min(abs(a - 180), abs(a), abs(a - 360)) < 7
    body = tailor.shell('t', top + skirt, wool, slit, sides=48)
    for v in body.data.vertices:  # the skirt hangs in folds from the belt
        drop = ease(1.02, 0.66, v.co.z)
        a = math.atan2(v.co.y - 0.03, v.co.x)
        push = drop * (0.010 * math.sin(a * 9 + 0.6) + 0.006 * math.sin(a * 5 + 2.0))
        v.co.x += math.cos(a) * push
        v.co.y += math.sin(a) * push
    band = (0.42, 0.36, 0.32)
    paint(body, lambda co: band if co.z < 0.6925 or co.z > 1.515 else WHITE)
    parts = [body, collar(tailor, linen)]
    for s in 'lr':
        sleeve = tailor.sleeve('s', s, 0.115, 0.43, 0.012, wool, 12, 20, 1.10)
        paint(sleeve, lambda co: band if abs(co.x) > 0.395 else WHITE)
        shirt = tailor.sleeve('u', s, 0.38, 0.600, 0.012, linen, 13, 20, 0.86)
        for v in shirt.data.vertices:  # rucked at the elbow and gathered at the wrist
            x = abs(v.co.x)
            v.co.z += 0.0045 * math.sin(x * 120 + v.co.y * 30) * ease(0.600, 0.560, x)
            v.co.y += 0.0030 * math.sin(x * 95 + 1.3) * ease(0.600, 0.560, x)
        parts += [sleeve, shirt, cuff(tailor, s, linen, 0.560, 0.660)]
    parts += [belt(tailor, 1.05, 0.026, leather), baldric(tailor, leather)]
    front = 0.03 - tailor.girth(1.05, 0.026)[1] - 0.010
    side = tailor.girth(1.0, 0.045)[0]
    for piece in (
        rod((-0.024, front, 1.074), (-0.024, front, 1.026), 0.0045, 0.0045, brass, 8), rod((0.024, front, 1.074), (0.024, front, 1.026), 0.0045, 0.0045, brass, 8),
        rod((-0.024, front, 1.074), (0.024, front, 1.074), 0.0045, 0.0045, brass, 8), rod((-0.024, front, 1.026), (0.024, front, 1.026), 0.0045, 0.0045, brass, 8),
        rod((0.000, front - 0.003, 1.05), (0.028, front - 0.003, 1.05), 0.0035, 0.0030, brass, 6),
        ball_at((-side - 0.004, -0.020, 0.965), (0.036, 0.062, 0.070), leather, 14), ball_at((-side - 0.030, -0.020, 0.985), (0.020, 0.056, 0.044), leather, 14),
        ball_at((-side - 0.050, -0.020, 0.958), (0.006, 0.008, 0.008), brass, 8),
    ):
        bind(piece, tailor.armature, 'pelvis')
        parts.append(piece)
    for part in parts:
        whiten(part)
    return parts


def clothes(tailor, woman):
    leather = material('Leather', LEATHER, rough=0.85)
    out = {
        'kit_mail': kit_mail(tailor, True),
        'kit_shield': round_shield(tailor),
        'kit_belt': [belt(tailor, 1.05, 0.020, leather)],
    }
    # Plain cloth, with UVs laid flat from the front: the game paints a device on it.
    sides = lambda a, z: min(abs(a - t) for t in (0, 180, 360)) < (34 if z > 1.30 else 24)
    out['kit_tabard'] = [tailor.shell('tabard', [(1.545, -0.075, 0.9), (1.515, -0.022, 1), (1.46, 0.020, 1), (1.34, 0.024, 1), (1.20, 0.022, 1), (1.05, 0.020, 1),
                                                 (0.95, 0.032, 1.03), (0.82, 0.040, 1.10), (0.68, 0.046, 1.19), (0.52, 0.050, 1.28)], material('Tabard', WHITE, rough=0.95), sides, 'front'),
                         belt(tailor, 1.05, 0.022, leather)]
    quilt = quilt_material()
    out['kit_gambeson'] = [tailor.shell('g', TOP + [(0.94, 0.046, 1.05), (0.82, 0.062, 1.13), (0.68, 0.066, 1.22)], quilt)] + [
        tailor.sleeve('s', s, 0.115, 0.66, 0.016, quilt, 14, 18, 0.94) for s in 'lr'] + [belt(tailor, 1.05, 0.026, leather)]
    ringed = ringed_material()
    slit = lambda a, z: z < 0.92 and min(abs(a - t) for t in (0, 180, 270, 360)) < 6
    out['kit_ringcoat'] = [tailor.shell('n', TOP + [(0.94, 0.048, 1.05), (0.82, 0.064, 1.13), (0.66, 0.070, 1.23), (0.56, 0.072, 1.27)], ringed, slit)] + [
        tailor.sleeve('s', s, 0.115, 0.50, 0.019, ringed, 12, 18, 1.02) for s in 'lr'] + [tailor.sleeve('u', s, 0.46, 0.655, 0.011, quilt, 9, 16, 0.90) for s in 'lr'] + [
        tailor.shell('neck', [(1.556, -0.070, 0.90), (1.530, -0.028, 0.98), (1.500, 0.016, 1.03), (1.465, 0.026, 1.06), (1.450, 0.016, 1.05)], leather, sides=40), belt(tailor, 1.05, 0.030, leather)]
    jerkin = leather_material()
    sides = lambda a, z: z < 0.98 and min(abs(a - t) for t in (0, 180, 360)) < 14
    out['kit_jerkin'] = [tailor.shell('j', TOP + [(0.94, 0.044, 1.05), (0.80, 0.060, 1.14)], jerkin, sides), belt(tailor, 1.05, 0.024, leather)] + [
        tailor.sleeve('b', s, 0.48, 0.66, 0.012, jerkin, 3, 10) for s in 'lr']
    robe = cloth_material('Robe', 0.10)
    out['kit_robe'] = [tailor.shell('r', TOP + [(0.92, 0.036, 1.08), (0.70, 0.060, 1.24), (0.42, 0.060, 1.34), (0.13, 0.066, 1.44)], robe)] + [
        tailor.sleeve('s', s, 0.115, 0.64, 0.020, robe, 14, 18, 1.35) for s in 'lr'] + [belt(tailor, 1.06, 0.022, material('Cord', LINEN, rough=1))]
    tunic = cloth_material('Tunic', 0.05)
    out['kit_tunic'] = [tailor.shell('t', TOP + [(0.94, 0.048, 1.06), (0.80, 0.066, 1.17), (0.64, 0.070, 1.28)], tunic)] + [
        tailor.sleeve('s', s, 0.115, 0.60, 0.013, tunic, 14, 18, 1.0) for s in 'lr'] + [belt(tailor, 1.05, 0.024, leather)]
    out['kit_wayfarer'] = wayfarer(tailor, leather)
    out['kit_skirt'] = [tailor.shell('k', [(1.12, 0.010, 1), (1.02, 0.017, 1), (0.92, 0.042, 1.10), (0.72, 0.075, 1.32), (0.45, 0.060, 1.38), (0.14, 0.070, 1.54)], cloth_material('Skirt', 0.13))]
    apron = cloth_material('Apron', 0.04)
    front = lambda a, z: abs(a - 270) > (40 if z > 1.10 else 58)
    flare = 1.30 if woman else 1.12
    out['kit_apron'] = [tailor.shell('a', [(1.40, 0.018, 1), (1.20, 0.020, 1), (1.04, 0.026, 1.01), (0.90, 0.052 if woman else 0.030, 1.10 if woman else 1.04), (0.52, 0.066 if woman else 0.040, flare)], apron, front),
                        belt(tailor, 1.06, 0.024, apron)]
    cloak = cloth_material('Cloak', 0.12)
    back = lambda a, z: abs(a - 270) < (24 if z > 1.44 else 74 if z > 1.1 else 82)
    out['kit_cloak'] = [tailor.shell('c', [(1.555, -0.060, 0.92), (1.525, 0.000, 1.08), (1.49, 0.026, 1.20), (1.43, 0.044, 1.31), (1.25, 0.060, 1.33), (1.00, 0.070, 1.33), (0.70, 0.076, 1.42), (0.36, 0.086, 1.52)], cloak, back, sides=56),
                        ball_at((0.070, -0.115, 1.475), (0.016, 0.010, 0.016), material('Brass', (0.55, 0.36, 0.10), 0.8, 0.35), 10)]
    bind(out['kit_cloak'][1], tailor.armature, 'spine_03')
    out.update(armour(tailor, belt(tailor, 1.05, 0.034, leather)))
    return out



def plates_material():
    """Cloth over iron: rows of rivet heads show where each hidden plate is held."""
    def cover(np, u, v):
        x, y = (u * 9) % 1 - 0.5, (v * 14) % 1 - 0.5
        rivet = np.exp(-(np.hypot(x, y * 0.7) / 0.10) ** 2)
        seam = np.exp(-(((v * 14) % 1 - 0.02) / 0.05) ** 2)
        weave = 0.62 + 0.05 * np.sin(u * 700) * np.sin(v * 700)
        return np.clip(weave - 0.28 * seam + 0.5 * rivet, 0.05, 1)[..., None] * np.ones(3)
    return image_material('Plates', 512, cover, 0.7, 0.15)


def fur_material():
    def pelt(np, u, v):
        tufts = np.sin(u * 190 + 4 * np.sin(v * 40)) * np.sin(v * 90 + 3 * np.sin(u * 60))
        return np.clip(0.62 + 0.30 * tufts, 0.1, 1)[..., None] * np.ones(3)
    return image_material('Fur', 256, pelt, 1)


def greave(tailor, side, iron, strap):
    """A plate over the shin, open behind, with a cup over the knee."""
    bones = tailor.armature.data.bones
    knee, ankle = (tailor.armature.matrix_world @ bones[f'{b}_{side}'].head_local for b in ('calf', 'foot'))
    near = [p for p, w in zip(tailor.points, tailor.weights) if w.get(f'calf_{side}', 0) > 0.4]
    grid = []
    for r in range(8):
        centre = knee.lerp(ankle, 0.10 + 0.72 * r / 7)
        ring = [math.hypot(p.x - centre.x, p.y - centre.y) for p in near if abs(p.z - centre.z) < 0.03]
        radius = min(0.088, sorted(ring)[int(len(ring) * 0.80)] if ring else 0.07) + 0.012
        grid.append((centre, radius))

    def shin(bm):
        rows = []
        for centre, radius in grid:
            row = []
            for i in range(13):
                a = math.radians(-105 + 210 * i / 12)
                ridge = 0.010 * max(0, math.cos(a * 1.8)) ** 3
                row.append(bm.verts.new((centre.x + math.sin(a) * radius, centre.y - math.cos(a) * (radius + ridge), centre.z)))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            for i in range(12):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=0.004)
    parts = [solid('shin', shin, iron), ball_at((knee.x, knee.y - 0.046, knee.z + 0.005), (0.080, 0.066, 0.078), iron, 18)]
    for r in (1, 5):
        centre, radius = grid[r]
        ring = [centre + Vector((math.sin(a) * (radius + 0.004), -math.cos(a) * (radius + 0.004), 0)) for a in (2 * math.pi * i / 14 for i in range(15))]
        parts += [rod(a, b, 0.006, 0.006, strap, 5) for a, b in zip(ring, ring[1:])]
    whole = join(parts, 'greave')
    bind(whole, tailor.armature, f'calf_{side}')
    return whole


def armour(tailor, girdle):
    """Pieces worn over the clothes. Each is one slot of a set, and takes its colour in the game."""
    iron, strap = material('Harness', (0.34, 0.35, 0.37), 0.9, 0.46), material('Leather', LEATHER, rough=0.85)
    fur = fur_material()
    mail = kit_mail(tailor, True)
    glove = image_material('Glove', 256, lambda np, u, v: np.repeat((0.80 + 0.10 * np.sin(u * 60 + 3 * np.sin(v * 31)) * np.sin(v * 53))[..., None], 3, axis=2), 0.72)
    out = {
        'kit_plates': [*mail, tailor.shell('p', [(1.500, 0.000, 0.98), (1.45, 0.024, 1), (1.32, 0.030, 1), (1.18, 0.028, 1), (1.05, 0.026, 1), (0.94, 0.044, 1.04), (0.86, 0.054, 1.08)], plates_material()), girdle],
        'kit_greaves': [greave(tailor, s, iron, strap) for s in 'lr'],
        'kit_mantle': [tailor.shell('m', [(1.560, -0.076, 0.90), (1.550, -0.040, 0.98), (1.520, 0.008, 1.10), (1.47, 0.030, 1.20), (1.40, 0.036, 1.26), (1.375, 0.020, 1.24)], fur, sides=48)],
        'kit_gloves': [tailor.sleeve('c', s, 0.555, 0.660, 0.018, glove, 3, 14, 0.86) for s in 'lr'],
        'kit_shoulders': [tailor.sleeve('d', s, 0.150 + i * 0.050, 0.215 + i * 0.050, 0.034 - i * 0.005, iron, 2, 16, 1.10) for s in 'lr' for i in range(3)],
    }
    return out


def round_shield(tailor):
    """A domed round shield on the left forearm. Its face carries the wearer's device."""
    centre, radius = Vector((0.56, 0.05, 1.560)), 0.30

    def disc(bm, r=radius, lift=0.0, rings=5, sides=28):
        layer = bm.loops.layers.uv.verify()
        rows = [[bm.verts.new(centre + Vector((math.cos(a) * r * k / rings, math.sin(a) * r * k / rings, lift - 0.055 * (k / rings) ** 2)))
                 for a in (2 * math.pi * i / sides for i in range(sides))] for k in range(1, rings + 1)]
        hub = bm.verts.new(centre + Vector((0, 0, lift)))
        for i in range(sides):
            bm.faces.new((hub, rows[0][i], rows[0][(i + 1) % sides]))
            for a, b in zip(rows, rows[1:]):
                bm.faces.new((a[i], b[i], b[(i + 1) % sides], a[(i + 1) % sides]))
        for face in bm.faces:
            for loop in face.loops:
                d = loop.vert.co - centre
                loop[layer].uv = (0.5 + d.x / (2 * radius), 0.5 - d.y / (2 * radius))
    iron = material('Iron', IRON, 0.9, 0.42)
    points = [centre + Vector((math.cos(a) * radius, math.sin(a) * radius, -0.055)) for a in (2 * math.pi * i / 20 for i in range(21))]
    parts = [solid('face', disc, material('Shield', WHITE, rough=0.75)), solid('back', lambda bm: disc(bm, radius, -0.012), material('Wood', WOOD, rough=0.9)),
             ball_at(centre, (0.062, 0.062, 0.030), iron, 14)] + [rod(a, b, 0.010, 0.010, iron, 6) for a, b in zip(points, points[1:])]
    shield = join(parts, 'shield')
    bind(shield, tailor.armature, 'lowerarm_l')
    return [shield]


# --- in the hand ---------------------------------------------------------------------------------------

def in_hand():
    steel, wood, leather = material('Steel', STEEL, 0.9, 0.26), material('Wood', WOOD, rough=0.9), material('Leather', LEATHER, rough=0.85)
    iron = material('Iron', IRON, 0.9, 0.42)
    straw = material('Broom', (0.45, 0.33, 0.13), rough=1)
    basket = material('Wicker', (0.36, 0.24, 0.11), rough=1)
    axe = [rod((0, -0.22, 0), (0, 0.62, 0), 0.016, 0.014, wood, 8),
           slab([(-0.015, 0.50), (0.035, 0.52), (0.115, 0.42), (0.135, 0.55), (0.110, 0.68), (0.035, 0.60), (-0.030, 0.60)], 0.008, steel)]
    mace = [rod((0, -0.14, 0), (0, 0.50, 0), 0.014, 0.014, wood, 8), rod((0, 0.48, 0), (0, 0.66, 0), 0.026, 0.022, iron, 8), rod((0, 0.66, 0), (0, 0.70, 0), 0.022, 0.004, iron, 8)]
    for i in range(6):
        t = Matrix.Rotation(i * math.pi / 3, 4, 'Y')
        flange = slab([(0.018, 0.49), (0.058, 0.54), (0.058, 0.61), (0.018, 0.66)], 0.005, iron)
        flange.data.transform(t)
        mace.append(flange)
    dagger = [blade(0.42, 0.016, 0.005, steel, 0.07, 0.10), rod((0, -0.06, 0), (0, 0.07, 0), 0.013, 0.013, leather, 8),
              rod((0, 0.066, 0), (0, 0.076, 0), 0.030, 0.030, steel, 12), rod((0, -0.072, 0), (0, -0.060, 0), 0.026, 0.026, steel, 12)]
    long_sword = [blade(1.12, 0.026, 0.007, steel, 0.14, 0.20), rod((0, -0.17, 0), (0, 0.13, 0), 0.015, 0.015, leather, 8),
                  box((0, 0.136, 0), (0.24, 0.018, 0.016), steel), ball_at((0, -0.185, 0), (0.024, 0.026, 0.018), steel, 10)]
    right = {
        'held_sword': weapon_sword(), 'held_longsword': long_sword, 'held_falchion': weapon_falchion(), 'held_spear': weapon_spear(),
        'held_broadsword': weapon_broadsword(), 'held_axe': axe, 'held_mace': mace, 'held_dagger': dagger,
        'held_hammer': [rod((0, -0.10, 0), (0, 0.28, 0), 0.013, 0.013, wood, 7), box((0.01, 0.29, 0), (0.12, 0.045, 0.045), iron)],
        'held_hoe': [rod((0, -0.35, 0), (0, 1.12, 0), 0.014, 0.014, wood, 7), box((0.06, 1.11, 0), (0.15, 0.012, 0.12), iron)],
        'held_broom': [rod((0, -0.35, 0), (0, 0.85, 0), 0.013, 0.013, wood, 7), rod((0, 0.80, 0), (0, 1.16, 0), 0.026, 0.085, straw, 9)],
        'held_club': [],
        'held_staff': [rod((0, -0.95, 0), (0, 0.85, 0), 0.016, 0.018, wood, 8), rod((0, 0.85, 0), (0.05, 0.98, 0), 0.020, 0.012, wood, 7)],
    }
    left = {
        'off_bow': weapon_bow(),
        'off_basket': [rod((0.0, 0, -0.34), (0.0, 0, -0.14), 0.12, 0.165, basket, 14), rod((-0.15, 0, -0.14), (-0.10, 0, -0.01), 0.010, 0.010, basket, 5),
                       rod((-0.10, 0, -0.01), (0.10, 0, -0.01), 0.010, 0.010, basket, 5), rod((0.10, 0, -0.01), (0.15, 0, -0.14), 0.010, 0.010, basket, 5)],
    }
    return right, left


def weld(obj):
    """Join the skin where its picture is cut. Left open, the cut edges are smoothed apart into a ring round the wrist."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0002)
    bm.to_mesh(obj.data)
    bm.free()


def wrists(obj, armature, woman):
    """Shape, weight and colour the forearm and hand. The palm faces down and the thumb forward, as the body is modelled."""
    bone = lambda name: armature.matrix_world @ armature.data.bones[name].head_local
    joint, knuckle = bone('hand_l'), bone('middle_01_l')
    into, back = obj.matrix_world.copy(), obj.matrix_world.inverted()
    points = [into @ v.co for v in obj.data.vertices]
    near = lambda x, k: [p[k] for p in points if p.x > 0 and abs(p.x - x) < 0.012]
    at = joint.x - 0.018  # the narrowest place is just short of the joint
    cy, cz = (sum((min(near(at, k)), max(near(at, k)))) / 2 for k in (1, 2))
    wide, thick = (max(near(at, k)) - min(near(at, k)) for k in (1, 2))
    flat, slim = (0.038 if woman else 0.043) / thick, (0.050 if woman else 0.058) / wide
    lump = lambda p, x, y, z, r: math.exp(-((p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2) / (2 * r * r))
    half_y, half_z = wide * slim / 2, thick * flat / 2
    groups = {g.name: g for g in obj.vertex_groups}
    shaded = []
    for v, p in zip(obj.data.vertices, points):
        sign = -1 if p.x < 0 else 1
        p = Vector((abs(p.x), p.y, p.z))
        narrow = ease(at - 0.115, at, p.x) * (1 - ease(joint.x + 0.004, joint.x + 0.045, p.x))
        p.y = cy + (p.y - cy) * (1 + (slim - 1) * narrow)
        p.z = cz + (p.z - cz) * (1 + (flat - 1) * narrow)
        out = Vector((0, (p.y - cy) / half_y, (p.z - cz) / half_z))
        if out.length > 0.2 and p.x < joint.x + 0.05:
            out.normalize()
            along = math.exp(-((p.x - at + 0.020) / 0.034) ** 2)
            p += out * 0.0042 * lump(p, at - 0.004, cy + half_y * 0.72, cz + half_z * 0.75, 0.0085)  # the knob of the ulna
            p += out * 0.0016 * along * sum(math.exp(-((p.y - cy - y) / 0.0036) ** 2) for y in (-0.005, 0.005)) * (p.z < cz)  # two cords inside
        v.co = back @ Vector((p.x * sign, p.y, p.z))
        if at - 0.09 < p.x < joint.x + 0.026:
            # The bend is shared over six centimetres, not taken at one ring.
            side = 'l' if sign > 0 else 'r'
            share = ease(joint.x - 0.040, joint.x + 0.026, p.x)
            for g in list(v.groups):
                obj.vertex_groups[g.group].remove([v.index])
            groups[f'hand_{side}'].add([v.index], share, 'REPLACE')
            groups[f'lowerarm_{side}'].add([v.index], 1 - share, 'REPLACE')
        shaded.append(p)

    def tint(p):
        r, g, b = 1.0, 1.0, 1.0
        def wash(amount, cr, cg, cb):
            nonlocal r, g, b
            r, g, b = r * (1 + (cr - 1) * amount), g * (1 + (cg - 1) * amount), b * (1 + (cb - 1) * amount)
        above = p.z > cz
        wash(0.9 * math.exp(-((p.x - knuckle.x) / 0.011) ** 2) * above, 0.97, 0.80, 0.76)   # knuckles
        wash(0.8 * ease(knuckle.x + 0.045, knuckle.x + 0.085, p.x), 0.98, 0.83, 0.80)       # finger ends
        wash(0.5 * (not above) * ease(joint.x, joint.x + 0.03, p.x), 1.0, 0.86, 0.83)       # palm
        wash(0.35 * (not above) * (p.x < joint.x), 1.04, 1.03, 1.0)                         # the pale side of the arm
        if not above:  # creases where the wrist folds
            wash(0.65 * max(math.exp(-((p.x - joint.x - d) / 0.0022) ** 2) for d in (0.002, 0.010)), 0.80, 0.66, 0.62)
        elif joint.x - 0.09 < p.x < knuckle.x - 0.012:  # veins, wandering towards the knuckles
            for y, sway in ((-0.012, 40), (0.004, 55), (0.017, 47)):
                line = cy + y * (1 + 5 * max(0, p.x - joint.x)) + 0.003 * math.sin(p.x * sway * 2)
                wash(0.40 * math.exp(-((p.y - line) / 0.0022) ** 2), 0.82, 0.92, 0.97)
        return r, g, b
    layer = obj.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
    for p, c in zip(shaded, layer.data):
        c.color = (*tint(p), 1)


def whiten(obj):
    """Every mesh in the file carries the attribute, so no part is multiplied by black."""
    if 'Color' not in obj.data.color_attributes:
        paint(obj, lambda co: WHITE)


def build(name, body_name, woman, kind=None):
    armature, body = load_body(body_name)
    for image in bpy.data.images:
        if image.size[0] > 1024:
            image.scale(1024, 1024)
    limit = min(1, 7500 / triangles(body))
    for obj in body:
        if 'arms' in obj.name.lower():
            weld(obj)
        bpy.context.view_layer.objects.active = obj
        reduce = obj.modifiers.new('Reduce', 'DECIMATE')
        reduce.ratio = limit
        bpy.ops.object.modifier_move_to_index(modifier='Reduce', index=0)
        bpy.ops.object.modifier_apply(modifier='Reduce')
        obj.name = obj.data.name = 'body_' + obj.name.split('_')[-1].lower()

    tailor = Tailor(body, armature)
    arms = next(o for o in body if o.name == 'body_arms')
    bpy.ops.object.select_all(action='DESELECT')
    arms.select_set(True)
    bpy.context.view_layer.objects.active = arms
    for poly in arms.data.polygons:
        poly.select = abs(sum((arms.matrix_world @ arms.data.vertices[i].co).x for i in poly.vertices) / len(poly.vertices)) < 0.53
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)  # by face, or every vertex counts as chosen
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.separate(type='SELECTED')
    bpy.ops.object.mode_set(mode='OBJECT')
    if woman:  # her hands come gloved; make them bare
        arms.data.materials.append(material('Skin', WHITE, rough=0.58))
        for poly in arms.data.polygons:
            if abs(sum((arms.matrix_world @ arms.data.vertices[i].co).x for i in poly.vertices) / len(poly.vertices)) > 0.50:
                poly.material_index = len(arms.data.materials) - 1
    sleeves = next(o for o in bpy.context.selected_objects if o != arms)
    # Rounder fingers: the hands are looked at more closely than anything but the face.
    bpy.context.view_layer.objects.active = arms
    smooth = arms.modifiers.new('Smooth', 'SUBSURF')
    smooth.levels = smooth.render_levels = 1
    bpy.ops.object.modifier_move_to_index(modifier='Smooth', index=0)
    bpy.ops.object.modifier_apply(modifier='Smooth')
    for poly in arms.data.polygons:
        poly.use_smooth = True
    wrists(arms, armature, woman)
    sleeves.name = sleeves.data.name = 'body_sleeves'
    body.append(sleeves)
    tailor, face, parts = tailor, Face(woman, kind=kind), []
    tailor.woman = woman
    faces = [head(face), brow(face), *([] if woman or kind else beards(face))]
    for part in faces:
        animate(part, face)
    extras, worn = wild_parts(face) if kind else ([*hair_styles(face), *hats(face), leaf_ears(woman)], [])
    seat = Matrix.Translation((0, 0.004, -0.054 if woman else -0.046))  # settle it on the neck
    if kind == 'goblin':
        seat = Matrix.Translation((0, -0.030, -0.030)) @ Matrix.Translation((0, 0, 1.62)) @ Matrix.Scale(1.26, 4) @ Matrix.Translation((0, 0, -1.62))
    elif kind == 'troll':  # sunk between the shoulders and thrust forward
        seat = Matrix.Translation((0, -0.105, -0.105)) @ Matrix.Translation((0, 0, 1.62)) @ Matrix.Scale(1.30, 4) @ Matrix.Translation((0, 0, -1.62))
    for part in [*faces, *extras]:
        part.data.transform(seat, shape_keys=True)
        bind(part, armature, 'Head')
        parts.append(part)
    for part in worn:
        bind(part, armature, 'spine_03')
        parts.append(part)
    for part_name, garments in clothes(tailor, woman).items():
        if not kind or part_name in KIND_KIT:
            parts.append(join(garments, part_name))
        else:
            for garment in garments:
                bpy.data.objects.remove(garment)
    if kind:
        reshape = swell(kind, armature)
        for obj in [*body, *(p for p in parts if p.name.startswith('kit_') and p.name not in ('kit_teeth', 'kit_slabs'))]:
            into, back = obj.matrix_world.copy(), obj.matrix_world.inverted()
            for v in obj.data.vertices:
                v.co = back @ reshape(into @ v.co)
    for side, held in zip('rl', in_hand()):
        for part_name, pieces in held.items():
            if kind and part_name not in KIND_KIT:
                for piece in pieces:
                    bpy.data.objects.remove(piece)
                continue
            if part_name == 'held_club':
                pieces = [rod((0, -0.20, 0), (0, 0.75, 0), 0.022, 0.075, material('Wood', WOOD, rough=0.9), 9)]
            tool = join(pieces, part_name)
            hold(tool, armature, side)
            bind(tool, armature, f'hand_{side}')
            parts.append(tool)
    for obj in parts:
        whiten(obj)
    print('PARTS', name, {o.name: triangles([o]) for o in body + parts})
    export(os.path.join(OUT, f'{name}.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=82,
           export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_morph_normal=True)


KIND_KIT = {'kit_jerkin', 'kit_gambeson', 'kit_belt', 'kit_shield', 'held_falchion', 'held_spear', 'held_mace', 'held_club', 'held_staff'}
PEOPLE = {'man': ('Male_Peasant', False), 'woman': ('Female_Peasant', True), 'goblin': ('Male_Peasant', False, 'goblin'), 'troll': ('Male_Peasant', False, 'troll')}

if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for person in args or PEOPLE:
        build(person, *PEOPLE[person])
