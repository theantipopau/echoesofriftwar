"""Build what the Dry Host brought with it: the Standing Seam, their shelters, the frames that carry water off, and their banners.

    npm run assets:war

Same helpers and output as build_world.py. Every design here is our own. The host has clay, reed, hide and
undyed linen, and nothing that needs a wet country to make. Fronts face -Y, which becomes +Z in the game.
"""
import json
import math
import os
import random
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_world import COLLIDERS, OUT, ball, boulder, box, collide, drum, export, finish, mass, material, planks, rod, stone, thatch  # noqa: E402
from build_country import moved  # noqa: E402
from build_east import speckled  # noqa: E402


def linen():
    return speckled('HostLinen', (0.60, 0.55, 0.45), 31, 6)


def bleached():
    return speckled('BleachedPole', (0.42, 0.37, 0.29), 32, 8)


def clay():
    return speckled('RedClay', (0.33, 0.135, 0.075), 33, 2)


def hide():
    return speckled('WaterHide', (0.17, 0.105, 0.065), 34, 1, 0.55)


def salt():
    return speckled('SaltCrust', (0.62, 0.60, 0.55), 35)


def path(points, r0, r1, mat, sides=6):
    """A tapering strand through some points."""
    n = len(points) - 1
    return [rod(a, b, r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n, mat, sides) for i, (a, b) in enumerate(zip(points, points[1:]))]


def seam():
    """What lies round a tear in the air: pools, and ground gone dry. The tear and the water climbing into it are drawn by `src/render/Rift.ts`."""
    rng = random.Random(41)
    wet = material('ClimbingWater', (0.05, 0.15, 0.17), rough=0.06, glow=0.10)
    parts = []
    # A pool at the foot of each rope of water. The angles match `ropes` in Rift.ts.
    for i in range(7):
        a, far = i / 7 * math.tau + 0.3, 2.6 + (i * 0.618 % 1) * 1.2
        parts.append(drum((math.cos(a) * far, -math.sin(a) * far, 0.02), 0.62, 0.55, 0.05, wet, 14))
    # The ground round it has given up its water: plates of mud curled at the edges, and salt.
    for i in range(34):
        a, r = rng.uniform(0, math.tau), rng.uniform(0.7, 5.2)
        parts.append(boulder((math.cos(a) * r, math.sin(a) * r, 0.02), (rng.uniform(0.35, 0.8), rng.uniform(0.35, 0.8), 0.10), i, 1, 0.2, clay() if i % 3 else salt()))
    collide('seam', 0, 0, 0, 1.6, 0.6, 9)
    finish('seam', parts)


def shelter():
    """A low vault of linen over bent reeds, open at the front."""
    cloth, pole, red = linen(), bleached(), clay()
    r, length, panels, parts = 1.75, 4.2, 10, []
    for i in range(panels):
        a = math.pi * (i + 0.5) / panels
        parts += moved([box((0, 0, 0), (math.pi * r / panels + 0.05, length, 0.05), cloth)], (math.cos(a) * r, 0, math.sin(a) * r), 0, 90 - math.degrees(a), 'Y')
    for y in (-2.12, -0.7, 0.7, 2.12):
        arc = [(math.cos(math.pi * k / 12) * (r + 0.07), y, math.sin(math.pi * k / 12) * (r + 0.07)) for k in range(13)]
        parts += path(arc, 0.045, 0.045, pole, 5)
    parts += [box((0, 2.08, 0.175 + k * 0.35), (2 * math.sqrt(max(0.05, r * r - (0.35 * k + 0.2) ** 2)), 0.05, 0.36), cloth) for k in range(5)]
    # A red clay jar on each side of the door. One of them is always empty.
    parts += [part for s in (-1, 1) for part in (drum((s * 1.35, -2.55, 0), 0.20, 0.30, 0.34, red, 12), drum((s * 1.35, -2.55, 0.34), 0.30, 0.13, 0.26, red, 12), drum((s * 1.35, -2.55, 0.60), 0.15, 0.17, 0.08, red, 12))]
    parts += [box((0, 0, 0.03), (3.0, 3.9, 0.05), pole)]
    collide('host_shelter', 0, 0, 0, 3.5, 4.2, 1.7)
    finish('host_shelter', parts)


def frame():
    """Bleached poles lashed over a clay trough, with three great hides of water hung to be carried away."""
    pole, skin, red, wet = bleached(), hide(), clay(), material('TroughWater', (0.05, 0.11, 0.12), rough=0.08)
    parts = []
    for y in (-2.3, 2.3):
        parts += [rod((s * 1.25, y, -0.3), (-s * 0.22, y, 3.9), 0.085, 0.06, pole, 7) for s in (-1, 1)]
        parts += [rod((-0.85, y, 1.3), (0.85, y, 1.3), 0.05, 0.05, pole, 6)]
        collide('water_frame', 0, y, 0, 2.2, 0.4, 3.4)
    parts += [rod((0, -2.9, 3.48), (0, 2.9, 3.48), 0.09, 0.09, pole, 8)]
    for i, y in enumerate((-1.35, 0, 1.35)):
        full = (1.0, 0.82, 0.94)[i]
        parts += [ball((0, y, 1.85), (0.50 * full, 0.46 * full, 0.72 * full), skin, 14), drum((0, y, 2.38), 0.22, 0.10, 0.35, skin, 10)]
        parts += [rod((s * 0.09, y, 2.68), (0, y, 3.48), 0.022, 0.022, pole, 4) for s in (-1, 1)] + [rod((0, y, 1.2), (0, y, 0.95), 0.05, 0.035, red, 6)]
    parts += [box((s * 0.42, 0, 0.28), (0.12, 4.0, 0.42), red) for s in (-1, 1)] + [box((0, s * 1.95, 0.28), (0.84, 0.12, 0.42), red) for s in (-1, 1)]
    parts += [box((0, 0, 0.08), (0.84, 4.0, 0.12), red), box((0, 0, 0.36), (0.74, 3.8, 0.03), wet)]
    collide('water_frame', 0, 0, 0, 1.0, 4.1, 0.5)
    finish('water_frame', parts)


def banner():
    """A hoop of dry gourds on a tall pole, one for each well that failed at home. They knock together in the wind."""
    pole, cloth, red = bleached(), linen(), clay()
    hoop = [(math.cos(k * math.tau / 14) * 0.72, 0, 4.7 + math.sin(k * math.tau / 14) * 0.72) for k in range(15)]
    parts = [rod((0, 0, -0.4), (0, 0, 5.9), 0.07, 0.04, pole, 7)] + path(hoop, 0.035, 0.035, pole, 5)
    for i in range(7):
        a = math.pi + (i + 0.5) * math.pi / 7
        x, z = math.cos(a) * 0.72, 4.7 + math.sin(a) * 0.72
        parts += [rod((x, 0, z), (x, 0, z - 0.22), 0.010, 0.010, pole, 4), ball((x, 0, z - 0.36), (0.11, 0.11, 0.15), red if i % 2 else pole, 9), ball((x, 0, z - 0.23), (0.05, 0.05, 0.08), red if i % 2 else pole, 7)]
    parts += [box((s * 0.30, 0.02, 4.0 - k * 0.42 - (s + 1) * 0.2), (0.26 - k * 0.025, 0.02, 0.43), cloth) for s in (-1, 1) for k in range(5)]
    collide('host_banner', 0, 0, 0, 0.3, 0.3, 5)
    finish('host_banner', parts)


def soot():
    return speckled('Soot', (0.040, 0.036, 0.034), 91, 6)


def ash():
    return speckled('ColdAsh', (0.13, 0.122, 0.112), 92)


def fresh():
    return speckled('NewTimber', (0.50, 0.36, 0.19), 93, 8)


WIDE, LONG = 5.0, 7.4  # of the farmhouse that burns and is raised again on the same stones


def footing(skip=()):
    """The one part of a farmhouse that does not burn: low stone walls with a gap for the door, and the chimney."""
    parts = [mass((0, LONG / 2, 0), (WIDE + 0.5, 0.5, 0.75), stone()), mass((-WIDE / 2, 0, 0), (0.5, LONG, 0.7), stone()), mass((WIDE / 2, 0, 0), (0.5, LONG, 0.62), stone())]
    parts += [mass((s * 1.75, -LONG / 2, 0), (2.0, 0.5, 0.6), stone()) for s in (-1, 1)]
    return parts + [mass((0, LONG / 2 - 0.15, 0), (1.5, 0.9, 2.6), stone(), taper=0.9), mass((0, LONG / 2 - 0.05, 2.6), (0.95, 0.7, 2.3), stone(), taper=0.92)]


def footing_solid(name):
    collide(name, 0, LONG / 2, 0, WIDE + 0.5, 0.9, 3)
    for s in (-1, 1):
        collide(name, s * WIDE / 2, 0, 0, 0.5, LONG, 0.8)
        collide(name, s * 1.75, -LONG / 2, 0, 2.0, 0.5, 0.8)


def burnt_house():
    """A farmhouse after the fire: black posts on stone, the roof fallen in, the chimney standing over it."""
    rng, wood, grey = random.Random(17), soot(), ash()
    parts = footing() + [ball((0, 0.3, -0.05), (WIDE * 0.47, LONG * 0.44, 0.34), grey, 18), ball((1.0, -4.6, -0.04), (2.0, 1.5, 0.10), grey, 14)]
    for x in (-WIDE / 2, WIDE / 2):
        for y in (-LONG / 2, -1.2, 1.2, LONG / 2):
            high = rng.uniform(0.9, 2.7)
            lean = (rng.uniform(-.16, .16), rng.uniform(-.16, .16))
            parts += [rod((x, y, 0.5), (x + lean[0], y + lean[1], 0.5 + high * 0.86), 0.12, 0.10, wood, 7), rod((x + lean[0], y + lean[1], 0.5 + high * 0.86), (x + lean[0] * 1.3, y + lean[1] * 1.3, 0.5 + high), 0.10, 0.015, wood, 7)]
    # Rafters that came down across one another, one end still propped on the wall.
    for i in range(9):
        s, y = (-1 if i % 2 else 1), -3.0 + i * 0.72
        parts += [rod((s * WIDE * 0.49, y, rng.uniform(0.7, 1.5)), (-s * rng.uniform(0.2, 1.7), y + rng.uniform(-.8, .8), 0.18), 0.085, 0.05, wood, 6)]
    parts += [rod((-0.5, -2.9, 0.4), (0.7, 3.1, 2.3), 0.12, 0.09, wood, 7)]
    parts += [mass((rng.uniform(-2, 2), rng.uniform(-3, 3), 0.12), (0.15, rng.uniform(0.5, 1.4), 0.09), wood, rng.uniform(0, 180)) for _ in range(12)]
    parts += [boulder((rng.uniform(-2, 2), rng.uniform(-3, 3), 0.2), (0.2, 0.17, 0.13), i, 1, 0.3, wood if i % 2 else grey) for i in range(10)]
    # What they got out: a pot and an iron-bound box, by the door.
    parts += [drum((-1.3, -4.7, 0), 0.20, 0.24, 0.30, wood, 12), mass((-2.0, -4.6, 0), (0.7, 0.42, 0.36), wood, 12)]
    footing_solid('burnt_house')
    collide('burnt_house', 0, 0.3, 0, 3.4, 5.2, 0.9)
    finish('burnt_house', parts)


def raised_house():
    """The same stones with a new frame on them, half its rafters up and the thatch begun."""
    rng, wood = random.Random(18), fresh()
    parts, top, ridge = footing(), 2.9, 5.0
    ys = [-LONG / 2, -1.85, 0, 1.85, LONG / 2]
    for x in (-WIDE / 2, WIDE / 2):
        parts += [box((x, y, 0.6 + (top - 0.6) / 2), (0.19, 0.19, top - 0.6), wood) for y in ys]
        parts += [box((x, 0, top), (0.21, LONG + 0.3, 0.20), wood), box((x, 0, 1.75), (0.13, LONG, 0.14), wood)]
        parts += [rod((x, y, 1.9), (x, y + 0.75, top - 0.05), 0.055, 0.055, wood, 5) for y in ys[:-1]]
    parts += [box((0, y, top + 0.02), (WIDE + 0.2, 0.18, 0.18), wood) for y in ys] + [box((0, 0, ridge), (0.15, LONG + 0.5, 0.2), wood)]
    parts += [rod((s * (WIDE / 2 + 0.35), y, top - 0.2), (0, y, ridge), 0.07, 0.06, wood, 6) for s in (-1, 1) for y in [ys[0] + k * LONG / 10 for k in range(11 if s < 0 else 6)]]
    # Thatch on one side, as far as they have got.
    run = math.hypot(WIDE / 2 + 0.4, ridge - top + 0.25)
    for k in range(4):
        parts += moved([box((0, 0, 0), (run / 2 * (1 if k < 3 else 0.55), LONG * 0.245, 0.24), thatch())], (-WIDE / 2 * (0.56 if k < 3 else 0.80), LONG / 2 - LONG * 0.125 - k * LONG * 0.245, top + (ridge - top) * (0.46 if k < 3 else 0.24)), 0, -math.degrees(math.atan2(ridge - top, WIDE / 2)), 'Y')
    parts += [box((WIDE / 2, y, 1.15), (0.09, 1.7, 1.1), planks()) for y in (0.92, 2.78)]
    # Ladder, sawn boards and a trestle in the yard.
    parts += [rod((3.1 + s * 0.0, -1.9 + s * 0.23, 0), (WIDE / 2 + 0.05, -1.9 + s * 0.23, 3.5), 0.045, 0.04, wood, 6) for s in (-1, 1)]
    parts += [rod((3.1 - 0.55 * k / 9, -2.13, 3.5 * k / 9), (3.1 - 0.55 * k / 9, -1.67, 3.5 * k / 9), 0.028, 0.028, wood, 5) for k in range(1, 9)]
    parts += [box((-1.9 + rng.uniform(-.06, .06), -5.2 + (k % 4) * 0.25, 0.08 + (k // 4) * 0.09), (3.0, 0.22, 0.07), wood) for k in range(16)]
    parts += [rod((1.4 + a, -5.3 + b * 0.3, 0), (1.4 + a, -5.3 - b * 0.05, 0.75), 0.04, 0.04, wood, 5) for a in (-0.7, 0.7) for b in (-1, 1)] + [rod((0.4, -5.3, 0.80), (2.5, -5.3, 0.80), 0.11, 0.10, wood, 8)]
    footing_solid('raised_house')
    collide('raised_house', -1.9, -4.8, 0, 3.0, 1.0, 0.5)
    collide('raised_house', 1.45, -5.3, 0, 2.1, 0.4, 0.9)
    finish('raised_house', parts)


def burnt_rick():
    """Where a hayrick stood."""
    rng, wood = random.Random(19), soot()
    parts = [ball((0, 0, -0.1), (1.9, 1.8, 0.62), wood, 18), ball((0.1, 0, -0.08), (2.7, 2.5, 0.13), ash(), 18), rod((0, 0, 0), (0.12, 0.05, 2.1), 0.07, 0.03, wood, 6)]
    parts += [boulder((math.cos(a) * r, math.sin(a) * r, 0.12), (0.34, 0.28, 0.2), i, 1, 0.4, wood) for i, (a, r) in enumerate((rng.uniform(0, math.tau), rng.uniform(1.0, 2.1)) for _ in range(9))]
    collide('burnt_rick', 0, 0, 0, 2.4, 2.4, 0.6)
    finish('burnt_rick', parts)


def handcart():
    """All that a family could push: bedding, a chest, a chair, a pot, and a hen in a basket."""
    wood, cloth, blue, straw = speckled('CartWood', (0.23, 0.155, 0.085), 94, 6), speckled('Bedding', (0.55, 0.50, 0.40), 95), speckled('BlueWool', (0.13, 0.19, 0.28), 96), speckled('Wicker', (0.40, 0.29, 0.13), 97, 6)
    parts = [box((0, 0, 0.66), (1.05, 1.9, 0.07), wood)] + [box((s * 0.52, 0, 0.82), (0.05, 1.9, 0.26), wood) for s in (-1, 1)] + [box((0, 0.93, 0.82), (1.05, 0.05, 0.26), wood)]
    parts += [rod((s * 0.42, 0.9, 0.63), (s * 0.34, -2.1, 0.55), 0.04, 0.032, wood, 6) for s in (-1, 1)] + [rod((-0.34, -2.02, 0.55), (0.34, -2.02, 0.55), 0.03, 0.03, wood, 6), rod((-0.72, 0.15, 0.5), (0.72, 0.15, 0.5), 0.045, 0.045, wood, 6), rod((0, -1.0, 0.62), (0, -1.05, 0), 0.04, 0.035, wood, 6)]
    for s in (-1, 1):
        ring = [(s * 0.68, 0.15 + math.cos(math.tau * k / 16) * 0.5, 0.5 + math.sin(math.tau * k / 16) * 0.5) for k in range(17)]
        parts += path(ring, 0.04, 0.04, wood, 6) + [rod((s * 0.68, 0.15, 0.5), ring[k * 2], 0.025, 0.022, wood, 5) for k in range(8)]
    parts += [mass((-0.12, 0.45, 0.70), (0.72, 0.5, 0.42), wood), ball((0.05, -0.35, 0.92), (0.46, 0.52, 0.22), cloth, 14), ball((0, -0.32, 1.16), (0.40, 0.46, 0.16), blue, 14), ball((-0.1, 0.45, 1.22), (0.40, 0.30, 0.16), cloth, 12)]
    parts += [rod((s * 0.40, y, 0.98), (s * 0.05, y, 1.36), 0.012, 0.012, straw, 4) for s in (-1, 1) for y in (-0.55, -0.1)]
    # The chair rides upside down on top.
    parts += [box((0.05, 0.42, 1.42), (0.40, 0.38, 0.04), wood)] + [rod((0.05 + a * 0.17, 0.42 + b * 0.16, 1.42), (0.05 + a * 0.19, 0.42 + b * 0.18, 1.85), 0.02, 0.016, wood, 5) for a in (-1, 1) for b in (-1, 1)]
    parts += [drum((0.95, -0.7, 0), 0.20, 0.25, 0.30, soot(), 12), drum((-0.98, -0.6, 0), 0.24, 0.30, 0.30, straw, 12), ball((-0.98, -0.6, 0.33), (0.19, 0.24, 0.16), speckled('Hen', (0.33, 0.17, 0.08), 98), 10), ball((-0.98, -0.83, 0.50), (0.07, 0.08, 0.10), speckled('Hen', (0.33, 0.17, 0.08), 98), 8)]
    collide('handcart', 0, 0, 0, 1.3, 2.0, 1.3)
    finish('handcart', parts)


def lockup():
    """A hurdle pen under a scrap of thatch: a place to keep one man, put up in an afternoon by people who had never needed one."""
    wood, wicker, straw = speckled('CartWood', (0.23, 0.155, 0.085), 94, 6), speckled('Wicker', (0.40, 0.29, 0.13), 97, 6), speckled('Bedding', (0.55, 0.50, 0.40), 95)
    posts = [(x, y) for x in (-1.5, 0, 1.5) for y in (-1.3, 1.3)]
    parts = [rod((x, y, 0), (x, y, 2.25 if y < 0 else 1.95), 0.06, 0.05, wood, 7) for x, y in posts]
    walls = [((-1.5, 1.3), (1.5, 1.3)), ((-1.5, -1.3), (-1.5, 1.3)), ((1.5, -1.3), (1.5, 1.3))]
    for (ax, ay), (bx, by) in walls:
        for k in range(11):
            z, lean = 0.12 + k * 0.11, 0.035 * (-1) ** k
            parts.append(rod((ax + lean, ay + lean, z), (bx + lean, by + lean, z + 0.02), 0.032, 0.026, wicker, 5))
        for k in range(1, 7):
            x, y = ax + (bx - ax) * k / 7, ay + (by - ay) * k / 7
            parts.append(rod((x, y, 0), (x, y, 1.42), 0.024, 0.02, wood, 5))
    # The front has one bar, at the height of a hand. He could step over it.
    parts.append(rod((-1.5, -1.36, 0.95), (1.5, -1.36, 0.95), 0.04, 0.035, wood, 6))
    parts += moved([box((0, 0, 0), (3.5, 3.1, 0.14), thatch())], (0, 0, 2.17), 0, -6.5, 'X')
    parts += [ball((0.7, 0.75, 0.08), (0.62, 0.42, 0.12), straw, 12), drum((-1.0, -0.9, 0), 0.10, 0.12, 0.13, clay(), 12)]
    collide('lockup', 0, 1.3, 0, 3.1, 0.2, 1.5)
    collide('lockup', -1.5, 0, 0, 0.2, 2.6, 1.5)
    collide('lockup', 1.5, 0, 0, 0.2, 2.6, 1.5)
    finish('lockup', parts)


def clerk_table():
    """The law, on a trestle: a ledger, a jug to hold it open, and a stool."""
    wood, page, cover = speckled('CartWood', (0.23, 0.155, 0.085), 94, 6), speckled('Page', (0.66, 0.60, 0.47), 101), speckled('Cover', (0.16, 0.06, 0.045), 102)
    parts = [box((0, 0, 0.76), (1.7, 0.75, 0.05), wood)]
    parts += [rod((s * 0.62, t * 0.32, 0), (s * 0.62, -t * 0.12, 0.74), 0.035, 0.03, wood, 6) for s in (-1, 1) for t in (-1, 1)]
    parts += [box((0, 0, 0.795), (0.62, 0.42, 0.02), cover)] + moved([box((-0.15, 0, 0), (0.29, 0.38, 0.05), page)], (0, 0, 0.83), 0, 4, 'Y') + moved([box((0.15, 0, 0), (0.29, 0.38, 0.04), page)], (0, 0, 0.83), 0, -4, 'Y')
    parts += [drum((0.55, 0.1, 0.785), 0.07, 0.09, 0.17, clay(), 12), drum((-0.55, 0.15, 0.785), 0.035, 0.03, 0.06, soot(), 10), rod((-0.55, 0.15, 0.80), (-0.48, 0.10, 1.04), 0.005, 0.014, page, 5)]
    parts += [rod((-0.72, -0.18, 0.80), (-0.40, -0.20, 0.80), 0.035, 0.035, page, 9), rod((-0.70, -0.25, 0.80), (-0.42, -0.24, 0.80), 0.03, 0.03, page, 9)]
    parts += [drum((0, 0.75, 0.42), 0.19, 0.20, 0.05, wood, 12)] + [rod((math.cos(a) * 0.12, 0.75 + math.sin(a) * 0.12, 0.42), (math.cos(a) * 0.2, 0.75 + math.sin(a) * 0.2, 0), 0.022, 0.018, wood, 5) for a in (0.4, 2.5, 4.6)]
    collide('clerk_table', 0, 0, 0, 1.7, 0.75, 0.85)
    finish('clerk_table', parts)


def yoke(x=0.0, y=0.0):
    """A carrying yoke and two full skins, laid down side by side and stopped, so that nothing was spilt."""
    pole, skin, cord = bleached(), hide(), linen()
    parts = path([(x - 0.95, y, 0.10), (x - 0.4, y + 0.03, 0.13), (x, y + 0.05, 0.14), (x + 0.4, y + 0.03, 0.13), (x + 0.95, y, 0.10)], 0.035, 0.035, pole, 7)
    for s in (-1, 1):
        parts += [ball((x + s * 0.72, y - 0.38, 0.17), (0.25, 0.32, 0.17), skin, 14), ball((x + s * 0.72, y - 0.72, 0.20), (0.075, 0.10, 0.07), skin, 9), rod((x + s * 0.72, y - 0.79, 0.21), (x + s * 0.72, y - 0.87, 0.22), 0.028, 0.022, pole, 7)]
        parts += path([(x + s * 0.72, y - 0.66, 0.27), (x + s * 0.80, y - 0.3, 0.30), (x + s * 0.90, y, 0.13)], 0.012, 0.012, cord, 4)
    return parts


def two_cups():
    """An old boundary stone, broken off flat, with two clay cups on it and room for a third."""
    grey = speckled('BoundaryStone', (0.27, 0.265, 0.245), 103)
    parts = [boulder((0, 0, 0.32), (1.35, 0.85, 0.62), 5, 2, 0.08, grey)] + moved([box((0, 0, 0), (1.55, 0.95, 0.16), grey)], (0, 0, 0.86), 0, 1.5, 'Y')
    parts += [boulder((1.35, 0.45, 0.10), (0.42, 0.34, 0.26), 8, 1, 0.14, grey), boulder((-1.3, 0.5, 0.08), (0.34, 0.30, 0.22), 9, 1, 0.14, grey)]
    parts += [drum((s * 0.24, -0.1, 0.93), 0.06, 0.09, 0.12, clay(), 14) for s in (-1, 1)]
    parts += [rod((s * 1.25, -0.75, 0), (s * 1.28, -0.75, 1.9), 0.035, 0.028, bleached(), 7) for s in (-1, 1)] + [box((s * 1.28 + 0.19, -0.75, 1.62), (0.36, 0.02, 0.44), linen()) for s in (-1, 1)]
    collide('two_cups', 0, 0, 0, 1.7, 1.1, 0.75)
    finish('two_cups', parts)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    COLLIDERS.clear()
    seam()
    shelter()
    frame()
    banner()
    burnt_house()
    raised_house()
    burnt_rick()
    handcart()
    lockup()
    clerk_table()
    finish('yoke', yoke())
    two_cups()
    export(os.path.join(OUT, 'war.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=80)
    with open(os.path.join(OUT, 'war.json'), 'w', encoding='utf8') as handle:
        json.dump(COLLIDERS, handle, separators=(',', ':'))
        handle.write('\n')
