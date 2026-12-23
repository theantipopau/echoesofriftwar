"""Build the wider country: farms, marsh, moor, lake, camps and ruins.

    npm run assets:country

Same helpers and output as build_world.py. Every design here is our own.
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_world as w  # noqa: E402
from build_world import (COLLIDERS, OUT, animal, ball, bark, boulder, box, branch, broadleaf, cards, collide, drum, export, finish, gable, gable_end, limb,  # noqa: E402
                         leaf_material, mass, material, pine, planks, rod, stone, thatch, tuft)


def dark():
    return material('DarkWood', (0.07, 0.045, 0.03), rough=0.95)


def pale():
    return material('GreyWood', (0.23, 0.20, 0.165), rough=0.95)


def moved(parts, at, turn=0, tilt=0, axis='X'):
    for part in parts:
        part.data.transform(Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Rotation(math.radians(tilt), 4, axis))
    return parts


def plank_house(width, length, wall, rise, z=0.0, eave=0.5):
    parts = [mass((0, 0, z), (width, length, wall), planks(), scale=0.5), gable(width, length, rise, z + wall, thatch(), eave, 0.24)]
    parts += [gable_end(width, rise, y, z + wall, planks()) for y in (-length / 2 + 0.05, length / 2 - 0.05)]
    return parts + [mass((x, y, z), (0.20, 0.20, wall + 0.05), dark()) for x in (-width / 2, width / 2) for y in (-length / 2, 0, length / 2)]


def window(x, y, z, side='x', size=(0.7, 0.8)):
    """A shuttered opening that shows firelight after dark."""
    glow, frame = material('Window', (0.16, 0.10, 0.045), rough=0.6), dark()
    a, b = size
    if side == 'x':
        return [box((x, y, z), (a, 0.10, b), glow), box((x, y, z), (0.05, 0.14, b), frame)] + [box((x + s * a * 0.74, y, z), (a * 0.48, 0.08, b), frame) for s in (-1, 1)]
    return [box((x, y, z), (0.10, a, b), glow), box((x, y, z), (0.14, 0.05, b), frame)] + [box((x, y + s * a * 0.74, z), (0.08, a * 0.48, b), frame) for s in (-1, 1)]


# --- farm and village -------------------------------------------------------------------

def farm():
    wood, brick, black = planks(), stone(), dark()

    # Windmill: tapered tower and cap. The sails are a separate moving node.
    parts = [drum((0, 0, -0.5), 3.5, 3.2, 3.2, brick, 16), drum((0, 0, 2.7), 3.1, 2.1, 6.4, wood, 16, 0.5), drum((0, 0, 9.1), 2.45, 0.5, 2.0, thatch(), 16)]
    parts += [mass((0, -3.3, 0), (1.2, 0.5, 2.2), black)] + window(0, -2.55, 5.6) + window(2.65, 0, 4.2, 'y')
    parts += [rod((0, -1.0, 9.3), (0, -3.1, 9.3), 0.20, 0.18, black, 8)]
    collide('windmill', 0, 0, -0.5, 5.4, 5.4, 11)
    collide('windmill', 0, 0, -0.5, 5.4, 5.4, 11, 45)
    finish('windmill', parts)
    cloth, sails = material('SailCloth', (0.55, 0.49, 0.37), rough=1), [ball((0, 0, 0), (0.30, 0.30, 0.30), black, 10)]
    for i in range(4):
        arm = [rod((0, 0, 0), (0, 0, 6.2), 0.10, 0.06, black, 6), box((0.55, -0.02, 3.8), (0.95, 0.03, 4.4), cloth)]
        arm += [box((0.52, 0.03, 1.8 + k * 0.8), (1.05, 0.05, 0.06), black) for k in range(6)]
        for part in arm:
            part.data.transform(Matrix.Rotation(i * math.pi / 2, 4, 'Y'))
        sails += arm
    finish('windmill_sails', sails)

    # Watermill: house on a stone footing, wheel apart so that it turns.
    parts = moved(plank_house(5.4, 7.4, 3.0, 3.2, 1.0), (0, 0, 0)) + [mass((0, 0, -3), (5.8, 7.8, 4.1), brick), mass((0, -3.75, 1.0), (1.0, 0.12, 1.95), black)]
    parts += window(-1.7, -3.72, 2.7) + window(1.7, -3.72, 2.7) + [mass((0, -4.5 - k * 0.35, 0), (1.6, 0.36, 0.95 - k * 0.24), brick) for k in range(4)]
    parts += [rod((2.7, 0, 1.3), (4.4, 0, 1.3), 0.16, 0.16, black, 8)]
    collide('watermill', 0, 0, -3, 5.9, 7.9, 10)
    finish('watermill', parts)
    wheel = []
    for x in (-0.42, 0.42):
        rim = [Vector((x, math.cos(a) * 2.2, math.sin(a) * 2.2)) for a in (2 * math.pi * i / 16 for i in range(17))]
        wheel += [rod(a, b, 0.09, 0.09, black, 5) for a, b in zip(rim, rim[1:])]
        wheel += [rod((x, math.cos(a) * 2.2, math.sin(a) * 2.2), (x, -math.cos(a) * 2.2, -math.sin(a) * 2.2), 0.06, 0.06, black, 5) for a in (i * math.pi / 4 for i in range(4))]
    for i in range(16):
        paddle = [box((0, 0, 2.1), (0.86, 0.05, 0.55), wood)]
        paddle[0].data.transform(Matrix.Rotation(i * math.pi / 8, 4, 'X'))
        wheel += paddle
    finish('mill_wheel', wheel)

    parts = plank_house(7.0, 11.0, 3.4, 4.2, 0, 0.7) + [mass((0, -5.52, 0), (3.2, 0.10, 3.0), black), box((-0.8, -5.60, 1.5), (1.45, 0.08, 2.8), wood), box((0.8, -5.60, 1.5), (1.45, 0.08, 2.8), wood)]
    parts += [box((s * 0.8, -5.66, 1.5), (0.14, 0.05, 3.1), black) for s in (-1, 1)] + [mass((0, -5.45, 4.6), (1.1, 0.2, 1.1), black)]
    collide('barn', 0, 0, 0, 7.2, 11.2, 7)
    finish('barn', parts)

    # Wayside chapel: plain gable, bell cote, buttresses. No device of any known faith.
    white = stone('MI_Plaster', 'Wall_Plaster_Straight')
    parts = [mass((0, 0, 0), (5.6, 9.6, 4.0), brick), gable(5.6, 9.6, 4.0, 4.0, thatch(), 0.45), gable_end(5.6, 4.0, -4.7, 4.0, brick), gable_end(5.6, 4.0, 4.7, 4.0, brick)]
    parts += [mass((s * 2.9, y, 0), (0.7, 0.7, 3.2), brick, taper=0.8) for s in (-1, 1) for y in (-4.4, -1.4, 1.6, 4.4)]
    parts += [mass((0, -4.85, 0), (1.4, 0.16, 2.5), black), mass((0, -4.4, 7.0), (1.5, 0.9, 0.5), brick), mass((-0.6, -4.4, 7.5), (0.3, 0.8, 1.4), brick), mass((0.6, -4.4, 7.5), (0.3, 0.8, 1.4), brick), gable(1.7, 1.1, 0.8, 8.9, thatch(), 0.15, 0.1)]
    parts += [drum((0, -4.4, 8.0), 0.34, 0.14, 0.5, material('Brass', (0.55, 0.36, 0.10), 0.8, 0.35), 12)]
    for y in (-2.9, 0.1, 3.1):
        parts += window(-2.82, y, 2.4, 'y', (0.6, 1.6)) + window(2.82, y, 2.4, 'y', (0.6, 1.6))
    collide('chapel', 0, 0, 0, 6.2, 9.8, 7)
    finish('chapel', parts)

    # Everyday furniture of a farm.
    straw = material('Straw', (0.42, 0.32, 0.12), rough=1)
    cloth_a, cloth_b = material('OldCloth', (0.20, 0.13, 0.08), rough=1), material('Sack', (0.36, 0.29, 0.18), rough=1)
    finish('scarecrow', [rod((0, 0, 0), (0, 0, 1.9), 0.04, 0.035, pale(), 6), rod((-0.7, 0, 1.45), (0.7, 0, 1.45), 0.03, 0.03, pale(), 6), mass((0, 0, 0.85), (0.46, 0.22, 0.65), cloth_a, taper=0.9),
                         rod((-0.62, 0, 1.45), (0.62, 0, 1.45), 0.085, 0.085, cloth_a, 8), ball((0, 0, 1.72), (0.13, 0.13, 0.16), cloth_b, 10), drum((0, 0, 1.80), 0.30, 0.02, 0.22, straw, 10)])
    parts = [mass((0, 0, 0), (2.2, 0.5, 0.45), wood)]
    for x in (-0.75, 0, 0.75):
        parts += [drum((x, 0, 0.45 + k * 0.10), 0.27 - k * k * 0.012, 0.27 - (k + 1) ** 2 * 0.012, 0.10, straw, 12) for k in range(4)] + [ball((x, 0, 0.85), (0.08, 0.08, 0.05), straw, 8)]
    collide('beehives', 0, 0, 0, 2.2, 0.6, 0.9)
    finish('beehives', parts)
    parts = [mass((0, 0, 0.42), (1.7, 0.42, 0.08), wood), mass((-0.65, 0, 0), (0.10, 0.36, 0.42), wood), mass((0.65, 0, 0), (0.10, 0.36, 0.42), wood)]
    collide('bench', 0, 0, 0, 1.7, 0.42, 0.5)
    finish('bench', parts)
    parts = [mass((0, 0, 0.72), (2.0, 0.85, 0.07), wood)] + [mass((x, y, 0), (0.09, 0.09, 0.72), wood) for x in (-0.85, 0.85) for y in (-0.3, 0.3)]
    parts += [drum((-0.4, 0.1, 0.79), 0.06, 0.05, 0.14, black, 8), drum((0.35, -0.15, 0.79), 0.15, 0.17, 0.05, wood, 12), ball((0.35, -0.15, 0.86), (0.10, 0.07, 0.05), straw, 8)]
    collide('table', 0, 0, 0, 2.0, 0.85, 0.8)
    finish('table', parts)
    parts = [rod((0, 0, 0), (0, 0, 2.6), 0.07, 0.06, black, 7), rod((0, 0, 2.45), (0.55, 0, 2.5), 0.04, 0.03, black, 6), box((0.5, 0, 2.18), (0.20, 0.20, 0.28), material('LampGlow', (1, 0.55, 0.18), rough=1, glow=4)), drum((0.5, 0, 2.32), 0.16, 0.03, 0.12, black, 6)]
    collide('lamp_post', 0, 0, 0, 0.2, 0.2, 2.5)
    finish('lamp_post', parts)
    parts = [rod((0, 0, 0), (0, 0, 2.5), 0.08, 0.07, pale(), 7)]
    for z, turn, length in ((2.15, 0, 1.0), (1.80, 65, 0.85), (1.45, 200, 0.9)):
        parts += moved([box((length / 2 + 0.05, 0, 0), (length, 0.05, 0.22), wood)], (0, 0, z), turn)
    collide('signpost', 0, 0, 0, 0.25, 0.25, 2.5)
    finish('signpost', parts)
    paper, ink = material('Paper', (0.66, 0.58, 0.42), rough=1), material('Ink', (0.10, 0.07, 0.05), rough=1)
    parts = [mass((x, 0, 0), (0.12, 0.12, 2.1), black) for x in (-0.85, 0.85)] + [box((0, 0, 1.35), (1.7, 0.06, 1.0), wood), gable(1.9, 0.5, 0.22, 2.05, thatch(), 0.12, 0.08)]
    for x, z, a, b, tilt in ((-0.5, 1.5, 0.34, 0.46, 4), (0.0, 1.38, 0.38, 0.52, -3), (0.48, 1.52, 0.30, 0.40, 6), (0.45, 1.05, 0.26, 0.26, -8)):
        parts += moved([box((0, -0.04, 0), (a, 0.012, b), paper)] + [box((0, -0.048, b * 0.32 - k * 0.07), (a * (0.75 - 0.2 * (k % 3 == 2)), 0.006, 0.014), ink) for k in range(int(b / 0.09))], (x, 0, z), 0, tilt, 'Y')
    collide('notice_board', 0, 0, 0, 1.9, 0.25, 2.2)
    finish('notice_board', parts)
    parts = [mass((0, 0, 0), (0.36, 0.36, 0.08), wood), mass((0, 0, 0.08), (0.10, 0.10, 0.92), black)]
    parts += moved([box((0, 0, 0), (0.62, 0.46, 0.05), wood), box((-0.14, 0, 0.045), (0.26, 0.36, 0.04), paper), box((0.14, 0, 0.045), (0.26, 0.36, 0.04), paper), box((0, 0, 0.026), (0.58, 0.40, 0.012), material('BookCover', (0.20, 0.05, 0.035), rough=0.8))]
                   + [box((s * 0.14, 0.13 - k * 0.045, 0.066), (0.19, 0.010, 0.004), ink) for s in (-1, 1) for k in range(6)], (0, 0, 1.06), 0, 24)
    collide('lectern', 0, 0, 0, 0.5, 0.4, 1.1)
    finish('lectern', parts)
    parts = [rod((s * 1.3, 0, 0), (s * 1.3, 0, 1.9), 0.05, 0.05, pale(), 6) for s in (-1, 1)] + [rod((-1.3, 0, 1.82), (1.3, 0, 1.82), 0.012, 0.012, black, 4)]
    parts += [box((x, 0, 1.82 - h / 2), (wide, 0.025, h), m) for x, wide, h, m in ((-0.8, 0.5, 0.9, cloth_b), (-0.15, 0.6, 0.7, material('Linen', (0.62, 0.55, 0.42), rough=1)), (0.6, 0.55, 1.0, cloth_a))]
    finish('washing', parts)
    parts = [box((0, 0, 0.30), (1.9, 0.75, 0.08), wood)] + [box((0, s * 0.38, 0.45), (1.9, 0.06, 0.34), wood) for s in (-1, 1)] + [box((s * 0.95, 0, 0.45), (0.06, 0.75, 0.34), wood) for s in (-1, 1)]
    parts += [mass((s * 0.7, 0, 0), (0.10, 0.6, 0.30), wood) for s in (-1, 1)] + [box((0, 0, 0.55), (1.78, 0.66, 0.02), material('Trough', (0.03, 0.06, 0.07), rough=0.1))]
    collide('trough', 0, 0, 0, 1.95, 0.8, 0.65)
    finish('trough', parts)
    parts = [rod((x, -1.0 + (x > 9), z), (x, 1.0, z), 0.17, 0.17, bark(), 8) for x, z in ((-0.7, 0.17), (-0.35, 0.17), (0, 0.17), (0.35, 0.17), (0.7, 0.17), (-0.52, 0.47), (-0.17, 0.47), (0.17, 0.47), (0.52, 0.47), (-0.35, 0.77), (0, 0.77), (0.35, 0.77))]
    collide('woodpile', 0, 0, 0, 1.8, 2.0, 0.9)
    finish('woodpile', parts)
    parts = [drum((0, 0, 0), 1.5, 1.35, 1.2, brick, 14), drum((0, 0, 1.2), 1.35, 0.5, 1.5, brick, 14), mass((0, -1.35, 0), (0.7, 0.4, 0.7), material('Embers', (1.0, 0.25, 0.03), rough=1, glow=5))]
    collide('kiln', 0, 0, 0, 2.7, 2.7, 2.5)
    finish('kiln', parts)

    parts = [mass((0, 0, -2.5), (4.6, 15, 2.75), brick)] + [mass((s * 2.1, 0, 0.2), (0.45, 15, 0.95), brick) for s in (-1, 1)]
    parts += [mass((0, y, -5), (5.4, 1.6, 4.2), brick, taper=0.85) for y in (-4.2, 0, 4.2)]
    for s in (-1, 1):
        collide('stone_bridge', s * 2.1, 0, 0, 0.45, 15, 1.2)
    collide('stone_bridge', 0, 0, -0.4, 4.6, 15, 0.65)
    finish('stone_bridge', parts)


# --- marsh, moor and lake --------------------------------------------------------------------

def wilds():
    wood, black, brick, grey = planks(), dark(), stone(), pale()
    parts = plank_house(4.6, 5.6, 2.3, 2.5, 1.7) + [mass((0, -3.9, 1.52), (4.6, 2.4, 0.16), wood, scale=0.5), mass((0, 0, 1.5), (5.0, 6.0, 0.2), wood, scale=0.5), mass((0.6, -2.84, 1.7), (0.95, 0.10, 1.8), black)]
    parts += [rod((x, y, -3), (x, y, 1.6), 0.13, 0.12, black, 7) for x in (-2.1, 0, 2.1) for y in (-4.9, -2.6, 0, 2.6)] + window(-1.1, -2.84, 2.9)
    parts += [mass((0, -5.35 - k * 0.42, 0), (1.5, 0.40, 1.50 - k * 0.30), wood, scale=0.5) for k in range(5)]
    parts += [rod((s * 2.2, -5.0, 1.6), (s * 2.2, -5.0, 2.6), 0.05, 0.05, black, 6) for s in (-1, 1)] + [rod((s * 2.2, -5.0, 2.5), (s * 0.85, -5.0, 2.5), 0.035, 0.035, black, 6) for s in (-1, 1)]
    collide('stilt_house', 0, 0, 1.6, 4.8, 5.8, 5)
    collide('stilt_house', 0, -3.0, -1, 5.0, 4.2, 2.68)
    for k in range(5):
        collide('stilt_house', 0, -5.35 - k * 0.42, 0, 1.5, 0.42, 1.50 - k * 0.30)
    finish('stilt_house', parts)

    parts = [mass((0, 0, 0), (1.8, 8, 0.12), wood, scale=0.5)] + [rod((x, y, -3), (x, y, 0.35), 0.08, 0.07, black, 6) for x in (-0.85, 0.85) for y in (-3.6, 0, 3.6)]
    collide('boardwalk', 0, 0, -0.1, 1.8, 8, 0.22)
    finish('boardwalk', parts)

    parts = [rod((s * 1.2, y, 0), (s * 1.2, y, 1.7), 0.05, 0.05, grey, 6) for s in (-1, 1) for y in (-0.35, 0.35)] + [rod((-1.3, y, z), (1.3, y, z), 0.03, 0.03, grey, 5) for y in (-0.35, 0.35) for z in (1.6, 1.0)]
    fish = material('DriedFish', (0.30, 0.24, 0.17), rough=0.8)
    parts += [ball((-1.05 + k * 0.23, y, z - 0.20), (0.035, 0.018, 0.16), fish, 7) for k in range(10) for y, z in ((-0.35, 1.6), (0.35, 1.0))]
    collide('fish_rack', 0, 0, 0, 2.5, 0.8, 1.7)
    finish('fish_rack', parts)

    # Moor stones: leaning slabs with a plain pecked spiral of our own.
    glow = material('RuneGlow', (0.25, 0.75, 0.85), rough=1, glow=2.2)
    for name, seed, size in (('stone_tall', 4, (0.62, 0.36, 2.1)), ('stone_leaning', 9, (0.75, 0.42, 1.6))):
        slab = boulder((0, 0, size[2] * 0.72), size, seed, 3, 0.18)
        if name == 'stone_leaning':
            slab.data.transform(Matrix.Rotation(math.radians(13), 4, 'X'))
        collide(name, 0, 0, 0, size[0] * 1.6, size[1] * 1.8, 3)
        finish(name, [slab])
    slab = boulder((0, 0, 1.7), (0.95, 0.42, 2.4), 6, 4, 0.10)
    line = [Vector((math.cos(t * 0.55) * (0.06 + t * 0.017), -0.50, 2.2 + math.sin(t * 0.55) * (0.06 + t * 0.017))) for t in range(26)]
    collide('stone_marked', 0, 0, 0, 1.6, 0.9, 4)
    finish('stone_marked', [slab] + [rod(a, b, 0.016, 0.016, glow, 5) for a, b in zip(line, line[1:])])
    rng = random.Random(5)
    parts = [boulder((math.cos(a) * r, math.sin(a) * r, z), (0.34, 0.30, 0.20), i, 1, 0.3) for i, (a, r, z) in enumerate((rng.random() * 6.3, 1.0 * (1 - k / 34) ** 0.8, k * 0.055) for k in range(30))]
    collide('cairn', 0, 0, 0, 1.6, 1.6, 1.4)
    finish('cairn', parts)

    parts = [mass((0, 0, 0), (1.5, 1.1, 0.35), brick), mass((0, 0, 0.35), (0.9, 0.7, 1.0), brick), mass((0, 0.1, 1.35), (1.2, 0.8, 0.12), brick), mass((-0.5, 0.1, 1.45), (0.12, 0.6, 0.8), wood), mass((0.5, 0.1, 1.45), (0.12, 0.6, 0.8), wood), gable(1.2, 0.8, 0.5, 2.2, thatch(), 0.2, 0.08)]
    parts += [ball((0, 0.05, 1.68), (0.10, 0.10, 0.16), material('LampGlow', (1, 0.55, 0.18), rough=1, glow=4), 10)]
    collide('shrine', 0, 0, 0, 1.5, 1.1, 2.4)
    finish('shrine', parts)
    parts = []
    for i, (x, y) in enumerate(((-1.6, 0), (-0.5, 0.2), (0.7, -0.1), (1.8, 0.1), (-1.1, 2.2), (0.2, 2.0), (1.4, 2.3))):
        stone_ = mass((x, y, -0.1), (0.52, 0.12, 0.95 + (i % 3) * 0.12), brick, (i * 37) % 13 - 6, 0.86)
        parts += [stone_, boulder((x, y - 0.75, 0), (0.42, 0.75, 0.16), i, 2, 0.15, material('Turf', (0.085, 0.10, 0.035), rough=1))]
    finish('graves', parts)

    parts = [mass((x, y, 0), (0.30, 0.30, 7.2), black, taper=0.8) for x in (-1.6, 1.6) for y in (-1.6, 1.6)] + [mass((0, 0, 5.2), (4.2, 4.2, 0.18), wood, scale=0.5), gable(4.0, 4.0, 1.8, 7.2, thatch(), 0.4, 0.2)]
    parts += [rod((s * 1.6, -1.6, z), (-s * 1.6, -1.6, z + 2.2), 0.07, 0.07, black, 6) for s in (-1, 1) for z in (0.3, 2.7)] + [rod((s * 1.6, 1.6, z), (-s * 1.6, 1.6, z + 2.2), 0.07, 0.07, black, 6) for s in (-1, 1) for z in (0.3, 2.7)]
    parts += [mass((0, y, 5.4), (4.2, 0.10, 0.9), wood, scale=0.5) for y in (-2.05, 2.05)] + [mass((x, 0, 5.4), (0.10, 4.2, 0.9), wood, scale=0.5) for x in (-2.05, 2.05)]
    parts += [rod((2.2, 0.4 * k - 0.4, 0), (2.2, 0.4 * k - 0.4, 5.4), 0.04, 0.04, black, 5) for k in (0, 2)] + [rod((2.2, -0.4, 0.4 + k * 0.4), (2.2, 0.4, 0.4 + k * 0.4), 0.03, 0.03, black, 5) for k in range(13)]
    for x in (-1.6, 1.6):
        for y in (-1.6, 1.6):
            collide('watchtower', x, y, 0, 0.35, 0.35, 7)
    finish('watchtower', parts)

    canvas, stripe = material('Canvas', (0.44, 0.38, 0.27), rough=1), material('CanvasDark', (0.20, 0.24, 0.17), rough=1)
    for name, cloth in (('tent', canvas), ('tent_green', stripe)):
        parts = [gable(3.0, 3.8, 2.3, 0.18, cloth, 0.05, 0.05), gable_end(2.8, 2.1, 1.85, 0.1, cloth), rod((0, -1.95, 0), (0, -1.95, 2.6), 0.045, 0.04, black, 6), rod((0, 1.95, 0), (0, 1.95, 2.6), 0.045, 0.04, black, 6)]
        parts += [rod((0, s * 1.95, 2.5), (0, s * 3.4, 0), 0.012, 0.012, black, 4) for s in (-1, 1)]
        collide(name, 0, 0, 0, 2.6, 3.8, 2.2)
        finish(name, parts)

    # A timbered way into the hill, and the walls of what lies under it.
    rock = w.rock_material()
    parts = [boulder((s * 3.0, 1.6, 0.8), (1.9, 2.4, 2.8), 3 + s, 3, 0.35) for s in (-1, 1)] + [boulder((0, 2.6, 3.7), (3.4, 2.6, 1.6), 8, 3, 0.35)]
    parts += [mass((s * 1.25, 0, 0), (0.36, 0.40, 2.7), black) for s in (-1, 1)] + [mass((0, 0, 2.7), (3.3, 0.46, 0.40), black), mass((0, 0.6, 0), (2.4, 0.4, 2.75), material('Void', (0.01, 0.01, 0.012), rough=1))]
    parts += [box((0.95, -0.32, 2.2), (0.18, 0.18, 0.26), material('LampGlow', (1, 0.55, 0.18), rough=1, glow=4))]
    collide('delve_door', 0, 1.6, 0, 8.5, 3.0, 4)
    finish('delve_door', parts)
    collide('delve_wall', 0, 0, -0.5, 4, 0.8, 4.0)
    finish('delve_wall', [mass((0, 0, -0.5), (4.0, 0.7, 4.0), brick)] + [boulder((x, -0.30, z), (0.5, 0.22, 0.4), int(x * 9 + z * 5), 2, 0.4) for x, z in ((-1.3, 0.1), (0.9, 0.2), (0.1, 2.3))] + [mass((-2, 0, -0.5), (0.4, 1.0, 4.2), black)])
    finish('delve_floor', [mass((0, 0, -0.4), (4, 4, 0.4), stone(), scale=0.25)])
    parts = [rod((0, 0, 1.5), (0, -0.35, 2.0), 0.035, 0.05, black, 6), boulder((0, -0.38, 2.1), (0.10, 0.10, 0.14), 2, 2, 0.4, material('Fire', (1.0, 0.42, 0.08), rough=1, glow=14))]
    finish('wall_torch', parts)
    parts = [mass((0, 0, 0), (1.1, 0.65, 0.5), wood), rod((-0.55, 0, 0.5), (0.55, 0, 0.5), 0.325, 0.325, wood, 12)] + [box((x, 0, 0.42), (0.07, 0.69, 0.85), material('Iron', (0.30, 0.31, 0.33), 0.9, 0.42)) for x in (-0.4, 0, 0.4)]
    collide('chest', 0, 0, 0, 1.1, 0.7, 0.8)
    finish('chest', parts)
    crystal = material('Crystal', (0.20, 0.55, 0.62), rough=0.08, glow=1.4)
    parts = []
    for i in range(9):
        a, lean, tall = i * 2.4, 0.15 + (i % 3) * 0.22, 2.6 - i * 0.2
        foot = Vector((math.cos(a) * 0.14 * i ** 0.5, math.sin(a) * 0.14 * i ** 0.5, -0.1))
        tip = foot + Vector((math.cos(a) * lean * tall, math.sin(a) * lean * tall, tall))
        parts += [rod(foot, foot.lerp(tip, 0.82), 0.16, 0.13, crystal, 6), rod(foot.lerp(tip, 0.82), tip, 0.13, 0.005, crystal, 6)]
    collide('crystal', 0, 0, 0, 1.3, 1.3, 2.4)
    finish('crystal', parts + [boulder((0, 0, 0), (0.9, 0.8, 0.3), 5, 2, 0.4, rock)])


# --- growing things ------------------------------------------------------------------------------

def flora():
    wood = bark()
    reed, wheat, barley = leaf_material('ReedLeaf', (0.24, 0.27, 0.09), 'needle'), leaf_material('WheatLeaf', (0.56, 0.42, 0.13), 'needle'), leaf_material('KaleLeaf', (0.13, 0.26, 0.10))
    rng = random.Random(2)

    def blades(name, count, tall, spread, color, head=None, wide=0.022):
        """Upright stems, each a thin bent strip, some with a seed head."""
        import bmesh
        stem = material(name + 'Stem', color, rough=1)
        parts = []

        def build(bm):
            for _ in range(count):
                a, r = rng.random() * 6.3, math.sqrt(rng.random()) * spread
                x, y, h, b = math.cos(a) * r, math.sin(a) * r, tall * (0.75 + rng.random() * 0.4), rng.random() * 6.3
                dx, dy, lean = math.cos(b), math.sin(b), 0.16 * tall
                pts = [(0, 0, wide), (lean * 0.25, h * 0.55, wide * 0.8), (lean, h, 0.003)]
                rows = [[bm.verts.new((x + dx * o - dy * s * k, y + dy * o + dx * s * k, z)) for s in (-1, 1)] for o, z, k in pts]
                for p, q in zip(rows, rows[1:]):
                    bm.faces.new((p[0], p[1], q[1], q[0]))
        from build_characters import solid
        parts.append(solid(name, build, stem))
        if head:
            for i in range(head[1]):
                a, r = rng.random() * 6.3, math.sqrt(rng.random()) * spread
                h = tall * (0.9 + rng.random() * 0.25)
                x, y = math.cos(a) * r, math.sin(a) * r
                parts += [rod((x, y, 0), (x, y, h), 0.008, 0.007, stem, 4), rod((x, y, h), (x, y, h + head[2]), head[3], head[3] * 0.7, material(name + 'Head', head[0], rough=1), 5)]
        finish(name, parts)

    blades('reeds', 34, 1.9, 0.55, (0.20, 0.23, 0.08), ((0.13, 0.065, 0.025), 7, 0.24, 0.030))
    blades('wheat', 26, 0.95, 0.50, (0.52, 0.38, 0.12), ((0.60, 0.43, 0.14), 8, 0.13, 0.018), 0.016)
    blades('moor_grass', 36, 0.65, 0.40, (0.36, 0.31, 0.13))
    tuft('kale', 3, barley, 9, 0.42, 0.13, 0.13, 0.5)

    for name, petal in (('flowers_white', (0.75, 0.73, 0.66)), ('flowers_blue', (0.16, 0.20, 0.55)), ('flowers_red', (0.62, 0.07, 0.04))):
        stem, bloom, parts = material('FlowerStem', (0.10, 0.19, 0.05), rough=1), material(name + 'Petal', petal, rough=0.9), []
        for i in range(11):
            a, r, h = rng.random() * 6.3, math.sqrt(rng.random()) * 0.5, 0.22 + rng.random() * 0.22
            x, y = math.cos(a) * r, math.sin(a) * r
            parts += [rod((x, y, 0), (x, y, h), 0.006, 0.005, stem, 3), rod((x, y, h - 0.01), (x, y, h + 0.02), 0.012, 0.048, bloom, 6)]
        finish(name, parts)
    cap, gill, parts = material('MushroomCap', (0.36, 0.17, 0.08), rough=0.7), material('MushroomStem', (0.60, 0.53, 0.42), rough=0.9), []
    for i in range(7):
        a, r, h = i * 2.4, 0.09 * i ** 0.6, 0.07 + rng.random() * 0.08
        x, y = math.cos(a) * r, math.sin(a) * r
        parts += [rod((x, y, 0), (x, y, h), 0.015, 0.012, gill, 6), ball((x, y, h), (0.045 + h * 0.2, 0.045 + h * 0.2, 0.035), cap, 9)]
    finish('mushrooms', parts)

    broadleaf('willow', 14, 7.2, 3.4, leaf_material('WillowLeaf', (0.23, 0.30, 0.10), 'needle'), wood, 0.42, 80, 2.1, 0.45)
    broadleaf('apple_tree', 21, 4.6, 2.1, leaf_material('AppleLeaf', (0.17, 0.25, 0.07)), wood, 0.20, 46, 1.4, 0.55)
    broadleaf('maple', 33, 8.8, 3.3, leaf_material('MapleLeaf', (0.42, 0.20, 0.05)), wood, 0.34, 76, 1.8, 0.58)
    pine('pine_snow', 41, 10.5, leaf_material('SnowNeedle', (0.52, 0.58, 0.60), 'sprig'), wood)

    ash = bark((0.22, 0.20, 0.18), 'DeadBark')
    for name, seed, tall in (('dead_tree', 3, 6.5), ('dead_tree_b', 8, 4.8)):
        r = random.Random(seed)
        trunk = [Vector((0, 0, -0.2)), Vector((0.15, 0.1, tall * 0.35)), Vector((-0.1, 0.25, tall * 0.7)), Vector((0.2, 0.1, tall))]
        parts = [branch(trunk, [0.30, 0.21, 0.13, 0.03], ash)]
        for i in range(8):
            t = 0.35 + i * 0.075
            foot = trunk[1].lerp(trunk[3], (t - 0.3) / 0.7)
            a, long = i * 2.4 + r.random(), (1.1 - t) * tall * 0.42
            mid = foot + Vector((math.cos(a) * long * 0.6, math.sin(a) * long * 0.6, long * 0.28))
            parts.append(branch([foot, mid, mid + Vector((math.cos(a + 0.5) * long * 0.5, math.sin(a + 0.5) * long * 0.5, long * 0.45))], [0.09, 0.05, 0.012], ash, 5))
        finish(name, parts)


# --- beasts: rigid parts, moved in code like the sheep and deer -------------------------------------

def beasts():
    leg = quadruped_leg

    def coat(name, color):
        return material(name, color, rough=0.95)

    brown, cream, hoof = coat('CowHide', (0.20, 0.095, 0.045)), coat('CowPale', (0.55, 0.47, 0.36)), coat('Hoof', (0.05, 0.04, 0.035))
    horn = material('Horn', (0.45, 0.39, 0.28), rough=0.6)
    animal('cow', {
        'body': ((0, 0, 1.0), [ball((0, 0.05, 1.05), (0.34, 0.80, 0.40), brown, 16), ball((0, -0.55, 1.10), (0.29, 0.36, 0.38), brown, 14), ball((0, 0.65, 1.12), (0.30, 0.28, 0.34), cream, 14), ball((0, 0.42, 0.70), (0.15, 0.17, 0.11), cream, 10), rod((0, 0.92, 1.25), (0, 1.02, 0.55), 0.025, 0.02, brown, 5), ball((0, 1.02, 0.50), (0.04, 0.04, 0.10), hoof, 7)]),
        'head': ((0, -0.85, 1.25), [rod((0, -0.70, 1.15), (0, -1.02, 1.32), 0.21, 0.15, brown, 10), ball((0, -1.16, 1.27), (0.13, 0.24, 0.15), brown, 12), ball((0, -1.36, 1.19), (0.10, 0.09, 0.09), cream, 10)] + [rod((s * 0.10, -1.04, 1.40), (s * 0.30, -1.08, 1.54), 0.03, 0.006, horn, 6) for s in (-1, 1)] + [ball((s * 0.20, -1.00, 1.33), (0.09, 0.03, 0.05), brown, 7) for s in (-1, 1)]),
        **{f'leg{i}': leg(x, y, 0.88, brown, 0.085, hoof) for i, (x, y) in enumerate(((-0.19, -0.55), (0.19, -0.55), (-0.19, 0.62), (0.19, 0.62)))},
    }, eyes=(-1.10, 1.325, 0.027, (0.045, 0.022, 0.010)))
    for name, hide, mane in (('horse', (0.17, 0.085, 0.040), (0.03, 0.022, 0.018)), ('horse_grey', (0.36, 0.35, 0.33), (0.12, 0.12, 0.12))):
        body, hair = coat(name + 'Hide', hide), coat(name + 'Mane', mane)
        animal(name, {
            'body': ((0, 0, 1.2), [ball((0, 0, 1.22), (0.27, 0.74, 0.32), body, 16), ball((0, -0.52, 1.26), (0.24, 0.32, 0.34), body, 14), ball((0, 0.58, 1.30), (0.26, 0.32, 0.32), body, 14), rod((0, 0.86, 1.42), (0, 1.06, 0.72), 0.07, 0.035, hair, 7)]),
            'head': ((0, -0.72, 1.42), [rod((0, -0.60, 1.30), (0, -1.02, 1.92), 0.21, 0.115, body, 11), rod((0, -0.98, 1.95), (0, -1.40, 1.66), 0.115, 0.070, body, 10), ball((0, -1.40, 1.66), (0.072, 0.075, 0.075), hair, 9), rod((0, -0.48, 1.55), (0, -0.92, 2.04), 0.045, 0.045, hair, 6)] + [rod((s * 0.06, -0.94, 2.02), (s * 0.08, -0.93, 2.17), 0.03, 0.006, body, 5) for s in (-1, 1)]),
            **{f'leg{i}': leg(x, y, 1.12, body, 0.085, hoof) for i, (x, y) in enumerate(((-0.15, -0.54), (0.15, -0.54), (-0.15, 0.62), (0.15, 0.62)))},
        }, eyes=(-1.09, 1.895, 0.024, (0.040, 0.018, 0.008)))
    feather, comb, beak = coat('HenFeather', (0.38, 0.17, 0.06)), coat('HenComb', (0.55, 0.05, 0.03)), coat('HenBeak', (0.62, 0.40, 0.10))
    animal('hen', {
        'body': ((0, 0, 0.2), [ball((0, 0, 0.22), (0.10, 0.15, 0.11), feather, 11), rod((0, 0.10, 0.25), (0, 0.24, 0.38), 0.07, 0.03, feather, 7)]),
        'head': ((0, -0.10, 0.28), [rod((0, -0.09, 0.26), (0, -0.14, 0.38), 0.05, 0.032, feather, 7), ball((0, -0.15, 0.39), (0.034, 0.042, 0.036), feather, 8), rod((0, -0.18, 0.39), (0, -0.225, 0.38), 0.012, 0.002, beak, 5), ball((0, -0.145, 0.43), (0.008, 0.028, 0.020), comb, 6)]),
        **{f'leg{i}': leg(x, 0.0, 0.13, beak, 0.012) for i, x in enumerate((-0.045, 0.045))},
    }, eyes=(-0.160, 0.398, 0.0065, (0.55, 0.22, 0.03)))
    fur, tail = coat('RabbitFur', (0.24, 0.17, 0.11)), coat('RabbitTail', (0.70, 0.66, 0.58))
    animal('rabbit', {
        'body': ((0, 0, 0.13), [ball((0, 0.02, 0.13), (0.075, 0.14, 0.09), fur, 10), ball((0, 0.15, 0.14), (0.035, 0.035, 0.035), tail, 7)]),
        'head': ((0, -0.10, 0.18), [ball((0, -0.13, 0.20), (0.045, 0.06, 0.05), fur, 9)] + [rod((s * 0.02, -0.11, 0.23), (s * 0.03, -0.07, 0.35), 0.016, 0.010, fur, 5) for s in (-1, 1)]),
        **{f'leg{i}': leg(x, y, 0.08, fur, 0.02) for i, (x, y) in enumerate(((-0.04, -0.08), (0.04, -0.08), (-0.05, 0.08), (0.05, 0.08)))},
    }, eyes=(-0.148, 0.215, 0.0105, (0.045, 0.020, 0.010)))

    eye, tooth = material('BeastEye', (1.0, 0.45, 0.05), rough=0.4, glow=3), material('Tooth', (0.62, 0.56, 0.44), rough=0.5)

    def hound(name, color, bulk, spikes=None):
        hide, nose = coat(name + 'Hide', color), coat(name + 'Nose', tuple(c * 0.35 for c in color))
        ruff = [rod((math.cos(a) * 0.12 * bulk, -0.36 + k * 0.10, 0.80 + math.sin(a) * 0.16 * bulk), (math.cos(a) * 0.24 * bulk, -0.18 + k * 0.10, 0.80 + math.sin(a) * 0.34 * bulk), 0.07, 0.006, hide if not spikes else spikes, 5) for k in range(3) for a in (0.4, 1.0, 1.57, 2.14, 2.74)]
        animal(name, {
            'body': ((0, 0, 0.75), [ball((0, -0.20, 0.76), (0.20 * bulk, 0.36, 0.25 * bulk), hide, 14), ball((0, 0.26, 0.76), (0.155 * bulk, 0.34, 0.19 * bulk), hide, 12), rod((0, 0.52, 0.82), (0, 0.98, 0.52), 0.075, 0.02, hide, 7)] + ruff),
            'head': ((0, -0.48, 0.92), [rod((0, -0.40, 0.84), (0, -0.66, 1.00), 0.15 * bulk, 0.115 * bulk, hide, 10), ball((0, -0.70, 1.01), (0.115 * bulk, 0.15, 0.115), hide, 11), rod((0, -0.78, 0.98), (0, -1.02, 0.93), 0.075, 0.048, hide, 9), ball((0, -1.03, 0.95), (0.030, 0.028, 0.026), nose, 7), rod((0, -0.78, 0.92), (0, -0.98, 0.875), 0.050, 0.030, nose, 7)]
                     + [rod((s * 0.07, -0.66, 1.08), (s * 0.095, -0.62, 1.25), 0.042, 0.006, hide, 5) for s in (-1, 1)] + [ball((s * 0.062, -0.815, 1.035), (0.016, 0.012, 0.012), eye, 6) for s in (-1, 1)]
                     + [rod((s * 0.035, -0.97, 0.915), (s * 0.035, -0.975, 0.86), 0.010, 0.002, tooth, 4) for s in (-1, 1)]),
            **{f'leg{i}': leg(x * bulk, y, 0.66, hide, 0.070 * bulk) for i, (x, y) in enumerate(((-0.12, -0.34), (0.12, -0.34), (-0.11, 0.42), (0.11, 0.42)))},
        })
    hound('wolf', (0.17, 0.16, 0.155), 1.0)
    hound('blight_wolf', (0.075, 0.085, 0.070), 1.08, material('BlightSpine', (0.22, 0.40, 0.16), rough=0.4, glow=0.6))
    hound('war_hound', (0.24, 0.13, 0.065), 1.25, material('Iron', (0.30, 0.31, 0.33), 0.9, 0.42))
    hound('rift_beast', (0.10, 0.075, 0.13), 1.18, material('RiftSpine', (0.45, 0.25, 0.95), rough=0.3, glow=1.8))

    shell, joint, spots = coat('SpiderShell', (0.075, 0.065, 0.045)), coat('SpiderJoint', (0.16, 0.12, 0.07)), material('SpiderEye', (0.7, 0.05, 0.03), rough=0.2, glow=2)

    def spider_leg(s, y, reach):
        knee, foot = Vector((s * 0.55, y * 1.5, 0.95)), Vector((s * reach, y * 2.6, 0))
        return ((s * 0.15, y, 0.5), [rod((s * 0.15, y, 0.5), knee, 0.05, 0.04, shell, 6), rod(knee, foot, 0.04, 0.008, joint, 6), ball(knee, (0.055, 0.055, 0.055), joint, 7)])
    animal('spider', {
        'body': ((0, 0, 0.5), [ball((0, 0.48, 0.62), (0.36, 0.46, 0.34), shell, 16), ball((0, -0.10, 0.50), (0.22, 0.27, 0.17), joint, 13)] + [rod((s * 0.10, 0.3 + k * 0.18, 0.92 - k * 0.05), (s * 0.12, 0.34 + k * 0.18, 1.06 - k * 0.05), 0.02, 0.002, joint, 4) for s in (-1, 1) for k in range(3)]),
        'head': ((0, -0.30, 0.50), [ball((0, -0.36, 0.50), (0.14, 0.13, 0.12), shell, 11)] + [ball((s * x, -0.47, z), (0.022, 0.018, 0.022), spots, 7) for s in (-1, 1) for x, z in ((0.035, 0.56), (0.085, 0.54), (0.04, 0.50))] + [rod((s * 0.05, -0.45, 0.44), (s * 0.03, -0.54, 0.28), 0.028, 0.004, tooth, 5) for s in (-1, 1)]),
        **{f'leg{i}': spider_leg(-1 if i % 2 else 1, (-0.26, -0.10, 0.06, 0.20)[i // 2], 1.05) for i in range(8)},
    })


# --- two far countries: the living town of the Iven, and the black land of the glass folk ------------

def realms():
    rng = random.Random(41)
    silver, deep = bark((0.40, 0.41, 0.40), 'SilverBark'), bark((0.22, 0.19, 0.17), 'ElderBark')
    leaf = leaf_material('ElderLeaf', (0.13, 0.27, 0.23))
    glow, black = material('Window', (0.16, 0.10, 0.045), rough=0.6), dark()
    seed = material('SeedGlow', (0.95, 0.72, 0.34), rough=0.4, glow=2.6)
    broadleaf('silver_tree', 51, 12.5, 3.9, leaf, silver, 0.34, 84, 1.9, 0.66)

    def canopy(center, spread, count, card):
        items = []
        for _ in range(count):
            d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.55))).normalized()
            items.append((Vector(center) + Vector((d.x, d.y, d.z * 0.5)) * spread * rng.uniform(0.55, 1.0), card * rng.uniform(0.6, 1.0), w.tumble(rng)))
        return cards(items, leaf, Vector(center) - Vector((0, 0, spread * 0.4)))

    def roots(r, count, out, mat, high=1.0):
        parts = []
        for i in range(count):
            a = i * 2 * math.pi / count + 0.35 + rng.uniform(-.15, .15)
            if abs(math.atan2(math.sin(a + math.pi / 2), math.cos(a + math.pi / 2))) < 0.42:
                continue  # leave the door clear
            d = Vector((math.cos(a), math.sin(a), 0))
            parts.append(branch([d * r * 0.75 + Vector((0, 0, high * 1.7)), d * r * 1.12 + Vector((0, 0, high * 0.6)), d * (r + out) + Vector((0, 0, -0.35))], [r * 0.24, r * 0.17, 0.08], mat, 8))
        return parts

    def door(y, z=0.0):
        return [box((0, y, z + 1.05), (1.15, 0.16, 2.1), black), ball((0, y, z + 2.1), (0.575, 0.08, 0.42), black, 14),
                rod((-0.68, y - 0.02, z), (-0.60, y - 0.02, z + 2.15), 0.11, 0.09, silver, 7), rod((0.68, y - 0.02, z), (0.60, y - 0.02, z + 2.15), 0.11, 0.09, silver, 7),
                ball((0.36, y - 0.10, z + 1.1), (0.05, 0.05, 0.05), seed, 8)]

    def eye(a, r, z, size=0.42):
        """A round window grown into the wood, with a rim."""
        d = Vector((math.cos(a), math.sin(a), 0))
        pane, rim = ball((0, 0, 0), (size, 0.07, size), glow, 16), ball((0, 0, 0), (size * 1.28, 0.05, size * 1.28), silver, 16)
        return moved([pane, rim], d * r + Vector((0, 0, z)), math.degrees(a) + 90)

    # A house that is still a tree: a swollen trunk to live in, and its own roof of leaves.
    parts = [branch([(0, 0, -0.5), (0, 0, 0.2), (0, 0, 1.8), (0, 0, 3.6), (0.1, 0, 5.0), (0.25, 0.1, 7.4)], [3.3, 2.9, 2.75, 2.2, 1.0, 0.45], deep, 18)]
    parts += roots(2.7, 9, 1.9, deep) + door(-2.86) + eye(-0.55, 2.74, 1.7) + eye(-2.6, 2.74, 1.7) + eye(1.2, 2.5, 2.4, 0.34)
    for a in (0.4, 1.7, 2.9, 4.0, 5.3):
        tip = Vector((math.cos(a) * 3.0, math.sin(a) * 3.0, 7.2 + rng.random()))
        parts.append(branch([(0.1, 0, 5.0), Vector((math.cos(a) * 1.4, math.sin(a) * 1.4, 6.0)), tip], [0.5, 0.28, 0.06], deep, 7))
    parts.append(canopy((0.2, 0, 8.0), 3.9, 130, 2.1))
    collide('bough_house', 0, 0, 0, 5.0, 5.0, 6)
    finish('bough_house', parts)

    # The great tree, with a stair that winds up to a gallery.
    parts = [branch([(0, 0, -0.6), (0, 0, 0.5), (0.1, 0, 5), (-0.2, 0.1, 12), (0.2, 0, 19), (0.4, 0.2, 25)], [5.2, 4.2, 3.3, 2.8, 2.2, 0.9], deep, 22)]
    parts += roots(4.0, 11, 4.2, deep, 1.8) + door(-4.15) + eye(-0.7, 3.75, 3.2, 0.5) + eye(-2.4, 3.75, 3.2, 0.5) + eye(-1.57, 3.42, 5.6, 0.5)
    for i in range(38):
        a, z = -0.9 + i * 0.165, 0.35 + i * 0.235
        r = 3.9 - z * 0.075
        parts += moved([box((r + 0.75, 0, z), (1.9, 0.62, 0.10), planks())], (0, 0, 0), math.degrees(a))
        if i % 3 == 0:
            d = Vector((math.cos(a), math.sin(a), 0))
            parts.append(rod(d * (r + 1.6) + Vector((0, 0, z)), d * (r + 1.62) + Vector((0, 0, z + 1.0)), 0.045, 0.035, silver, 5))
    parts.append(drum((0, 0, 9.2), 5.6, 5.9, 0.28, planks(), 24))
    for i in range(20):
        a = i * math.pi / 10
        d, n = Vector((math.cos(a), math.sin(a), 0)), Vector((math.cos(a + math.pi / 10), math.sin(a + math.pi / 10), 0))
        parts += [rod(d * 5.6 + Vector((0, 0, 9.4)), d * 5.65 + Vector((0, 0, 10.5)), 0.06, 0.045, silver, 6), rod(d * 5.65 + Vector((0, 0, 10.45)), n * 5.65 + Vector((0, 0, 10.45)), 0.045, 0.045, silver, 5)]
        if i % 4 == 0:
            parts += [rod(d * 5.7 + Vector((0, 0, 9.2)), d * 5.7 + Vector((0, 0, 8.3)), 0.015, 0.015, black, 4), ball(d * 5.7 + Vector((0, 0, 8.15)), (0.17, 0.17, 0.24), seed, 10)]
    for i in range(9):
        a, z = i * 2.4, 14 + i * 1.15
        tip = Vector((math.cos(a) * 9.5, math.sin(a) * 9.5, z + 4.5))
        parts.append(branch([(0, 0, z), Vector((math.cos(a) * 4.5, math.sin(a) * 4.5, z + 1.5)), tip], [1.0, 0.55, 0.10], deep, 8))
        parts.append(canopy(tip, 4.6, 46, 2.9))
    parts.append(canopy((0.3, 0, 26), 7.5, 130, 3.0))
    collide('great_tree', 0, 0, 0, 7.4, 7.4, 24)
    finish('great_tree', parts)

    # A bowed stem with one bright seed: the lamps of the Iven.
    finish('seed_lantern', [branch([(0, 0, -0.2), (0.05, 0, 1.2), (0.0, 0, 2.3), (0.35, 0, 2.95), (0.75, 0, 2.75)], [0.10, 0.075, 0.055, 0.035, 0.015], silver, 8),
                            rod((0.75, 0, 2.75), (0.76, 0, 2.52), 0.012, 0.012, black, 4), ball((0.76, 0, 2.34), (0.15, 0.15, 0.21), seed, 12)]
           + [cards([((0.1 * k, 0.04, 2.35 + 0.16 * k), 0.5, w.tumble(rng)) for k in range(4)], leaf, (0, 0, 2))])
    # Two roots that grew to meet over the road.
    finish('root_arch', [branch([(s * 3.6, 0, -0.4), (s * 3.3, 0.1, 2.0), (s * 2.1, -0.1, 4.1), (-s * 0.4, 0.05 * s, 5.0), (-s * 1.5, 0.1 * s, 5.5)], [0.62, 0.44, 0.33, 0.20, 0.05], deep, 10) for s in (-1, 1)]
           + [canopy((0, 0, 5.3), 1.9, 34, 1.2)] + [part for x in (-1.3, 1.3) for part in (rod((x, 0, 4.5), (x, 0, 3.75), 0.012, 0.012, black, 4), ball((x, 0, 3.6), (0.13, 0.13, 0.18), seed, 10))])
    for s in (-1, 1):
        collide('root_arch', s * 3.4, 0, 0, 0.9, 0.9, 3)
    # Broad caps that shine a little at night.
    cap, gill, parts = material('GlowCap', (0.16, 0.42, 0.40), rough=0.5, glow=0.55), material('GlowGill', (0.55, 0.62, 0.55), rough=0.8), []
    for i, (x, y, h) in enumerate(((0, 0, 0.62), (0.34, 0.12, 0.40), (-0.24, 0.26, 0.48), (0.10, -0.32, 0.28), (-0.30, -0.14, 0.22))):
        parts += [rod((x, y, -0.05), (x + 0.03, y, h), 0.050, 0.032, gill, 8), ball((x + 0.03, y, h), (0.13 + h * 0.24, 0.13 + h * 0.24, 0.055 + h * 0.08), cap, 14)]
    finish('glow_caps', parts)

    # --- the black land
    soot, basalt = bark((0.045, 0.042, 0.042), 'CharBark'), boulder((0, 0, 0), (0.1, 0.1, 0.1), 1, 1).data.materials[0]
    dusk = material('BlackRock', (0.045, 0.043, 0.047), rough=0.85)
    lava = material('EmberCrack', (1.0, 0.26, 0.04), rough=0.6, glow=3.2)
    glass, clear = material('GreenGlass', (0.030, 0.115, 0.085), 0.0, 0.08), material('BlueGlass', (0.05, 0.13, 0.20), 0.0, 0.08)
    brick = stone()
    parts = [boulder((0, 0, 0.5), (2.7, 2.5, 1.7), 11, 4, 0.4, dusk), boulder((1.8, 0.9, 0.2), (1.3, 1.1, 0.9), 13, 3, 0.4, dusk), boulder((-1.7, -0.8, 0.1), (1.2, 1.4, 0.8), 15, 3, 0.4, dusk), drum((0, 0, 1.5), 0.95, 0.62, 0.75, lava, 14)]
    parts += [branch([(math.cos(a) * 0.7, math.sin(a) * 0.7, 1.95), (math.cos(a + .2) * 1.6, math.sin(a + .2) * 1.6, 1.62), (math.cos(a) * 2.75, math.sin(a) * 2.6, 0.55)], [0.10, 0.09, 0.03], lava, 5) for a in (0.3, 1.9, 3.4, 5.0)]
    collide('vent', 0, 0, -0.5, 3.6, 3.4, 2.5)
    finish('vent', parts)
    parts = []
    for i in range(9):
        a, r, h = i * 2.4, 0.16 * i ** 0.8, rng.uniform(0.7, 2.3) * (1 - i * 0.05)
        lean = Vector((math.cos(a) * h * 0.35, math.sin(a) * h * 0.35, h))
        foot = Vector((math.cos(a) * r, math.sin(a) * r, -0.15))
        parts += [rod(foot, foot + lean * 0.72, 0.17, 0.12, glass if i % 3 else clear, 5), rod(foot + lean * 0.72, foot + lean, 0.12, 0.004, glass if i % 3 else clear, 5)]
    for part in parts:
        for poly in part.data.polygons:
            poly.use_smooth = False
    collide('glass_shard', 0, 0, 0, 1.2, 1.2, 1.4)
    finish('glass_shard', parts)
    parts = []
    for i in range(17):
        q, r = (i % 5) - 2 + (0.5 if (i // 5) % 2 else 0), (i // 5) - 1.5
        x, y = q * 0.98, r * 0.86
        parts.append(drum((x, y, -0.4), 0.56, 0.55, 0.5 + max(0.2, 3.6 - (x * x + y * y) * 0.55 + rng.uniform(-.5, .5)), dusk, 6, smooth=False))
    collide('basalt', 0, 0, 0, 4.2, 3.0, 2.8)
    finish('basalt', parts)

    # A house shaped like the ovens they live by.
    parts = [drum((0, 0, -0.4), 3.5, 3.4, 2.0, brick, 20), ball((0, 0, 1.55), (3.4, 3.4, 2.5), material('BakedClay', (0.17, 0.090, 0.060), rough=0.95), 24), drum((0, 1.3, 3.0), 0.75, 0.52, 2.6, brick, 12), drum((0, 1.3, 5.6), 0.66, 0.62, 0.22, black, 12)]
    parts += [box((0, -3.35, 1.0), (1.15, 0.5, 2.0), black), mass((-0.78, -3.42, 0), (0.34, 0.7, 2.1), brick), mass((0.78, -3.42, 0), (0.34, 0.7, 2.1), brick), mass((0, -3.42, 2.1), (2.0, 0.75, 0.32), brick)]
    parts += window(2.0, -2.78, 1.35, 'x', (0.55, 0.55))[:2] + window(-2.0, -2.78, 1.35, 'x', (0.55, 0.55))[:2]
    parts += [ball((math.cos(a) * 2.6, math.sin(a) * 2.6, 2.95), (0.16, 0.16, 0.16), (glass, clear)[i % 2], 10) for i, a in enumerate(i * 0.7 for i in range(9))]
    collide('kiln_house', 0, 0, 0, 6.2, 6.2, 5)
    finish('kiln_house', parts)
    # The great furnace, never let go out.
    parts = [drum((0, 0, -0.5), 5.0, 4.2, 3.6, brick, 20), drum((0, 0, 3.1), 4.0, 1.7, 5.2, brick, 20), drum((0, 0, 8.3), 1.7, 1.5, 5.5, brick, 16), drum((0, 0, 13.8), 1.62, 1.75, 0.5, black, 16), drum((0, 0, 14.2), 1.2, 1.1, 0.12, lava, 14)]
    for a in (-90, 30, 150):
        parts += moved([box((0, -4.55, 1.15), (1.9, 0.5, 1.9), lava), mass((-1.15, -4.65, 0), (0.45, 0.9, 2.3), brick), mass((1.15, -4.65, 0), (0.45, 0.9, 2.3), brick), mass((0, -4.65, 2.2), (2.8, 0.95, 0.45), brick)], (0, 0, 0), a + 90)
    collide('great_furnace', 0, 0, 0, 8.4, 8.4, 9)
    finish('great_furnace', parts)
    # Work set out to cool, or to sell.
    parts = [box((0, 0, 0.86), (2.3, 0.85, 0.07), planks())] + [rod((x, y, 0), (x, y, 0.86), 0.05, 0.05, black, 6) for x in (-1.0, 1.0) for y in (-0.32, 0.32)]
    for i in range(9):
        x, y, m = -0.95 + i * 0.235, 0.17 * (-1) ** i, (glass, clear, seed)[i % 3 if i != 5 else 0]
        h = 0.16 + 0.05 * (i % 4)
        parts += [ball((x, y, 0.90 + h * 0.5), (0.085, 0.085, h * 0.5), m, 12), rod((x, y, 0.90 + h * 0.8), (x, y, 0.95 + h * 1.35), 0.035, 0.022, m, 8)]
    collide('glass_table', 0, 0, 0, 2.3, 0.85, 1)
    finish('glass_table', parts)
    del basalt, soot


# --- foes of our own that go on four legs or more ------------------------------------------------------

def monsters():
    leg = quadruped_leg

    def coat(name, color, rough=0.95):
        return material(name, color, rough=rough)
    ember = material('EmberCrack', (1.0, 0.26, 0.04), rough=0.6, glow=3.2)
    amber = material('BeastEye', (1.0, 0.45, 0.05), rough=0.4, glow=3)
    tooth = material('Tooth', (0.62, 0.56, 0.44), rough=0.5)
    wax, flame = material('OldWax', (0.72, 0.66, 0.50), rough=0.5), material('CandleFlame', (1.0, 0.70, 0.25), rough=0.5, glow=5)

    # Thornling: a hedge that got up. Twisted stems for limbs and a hollow face.
    stem, briar = bark((0.17, 0.12, 0.07), 'BriarBark'), coat('BriarThorn', (0.30, 0.16, 0.11), 0.6)
    leaves = leaf_material('BriarLeaf', (0.10, 0.17, 0.05))
    rng = random.Random(6)
    spikes = []
    for _ in range(30):
        d = Vector((rng.gauss(0, 1), rng.gauss(0, 1.2), abs(rng.gauss(0, 0.9)) + 0.1)).normalized()
        foot = Vector((d.x * 0.26, d.y * 0.50, 0.66 + d.z * 0.24))
        spikes.append(rod(foot, foot + d * rng.uniform(0.16, 0.34), 0.026, 0.002, briar, 5))
    twist = [branch([(math.cos(a) * 0.12, 0.55, 0.62 + math.sin(a) * 0.12), (math.cos(a + 1) * 0.27, 0.15, 0.68 + math.sin(a + 1) * 0.23), (math.cos(a + 2) * 0.27, -0.2, 0.70 + math.sin(a + 2) * 0.23), (math.cos(a + 3) * 0.10, -0.52, 0.80 + math.sin(a + 3) * 0.1)], [0.05, 0.10, 0.10, 0.05], stem, 7) for a in (i * 1.05 for i in range(6))]
    clump = cards([((rng.uniform(-.2, .2), rng.uniform(-.45, .5), rng.uniform(0.75, 1.0)), rng.uniform(0.35, 0.6), w.tumble(rng)) for _ in range(16)], leaves, (0, 0, 0.5))
    stick = lambda x, y: ((x, y, 0.66), [branch([(x * 0.8, y, 0.70), (x * 1.7, y - 0.05, 0.40), (x * 1.35, y + 0.05, 0.16), (x * 1.6, y - 0.10, 0.0)], [0.075, 0.055, 0.045, 0.012], stem, 6), rod((x * 1.7, y - 0.05, 0.40), (x * 2.3, y, 0.52), 0.024, 0.002, briar, 5)])
    animal('thornling', {
        'body': ((0, 0, 0.7), twist + spikes + [clump, ball((0, 0, 0.70), (0.19, 0.40, 0.17), stem, 12)]),
        'head': ((0, -0.52, 0.86), [ball((0, -0.70, 0.88), (0.15, 0.20, 0.13), stem, 12), rod((0, -0.80, 0.93), (0, -1.10, 0.86), 0.10, 0.03, stem, 8), rod((0, -0.78, 0.80), (0, -1.00, 0.72), 0.07, 0.02, stem, 7)] + [ball((s * 0.09, -0.83, 0.95), (0.026, 0.020, 0.022), amber, 7) for s in (-1, 1)]
                 + [branch([(s * 0.07, -0.62, 0.98), (s * 0.20, -0.55, 1.18), (s * 0.14, -0.70, 1.38)], [0.04, 0.026, 0.004], briar, 6) for s in (-1, 1)]),
        **{f'leg{i}': stick(x, y) for i, (x, y) in enumerate(((-0.17, -0.34), (0.17, -0.34), (-0.17, 0.40), (0.17, 0.40)))},
    }, soft=False)

    # Slagback: slow, low and broad, under plates of cooled rock with the fire still in them.
    crust, belly = coat('SlagCrust', (0.050, 0.046, 0.048), 0.8), coat('SlagHide', (0.13, 0.085, 0.07))
    plates = []
    for k in range(5):
        y = -0.55 + k * 0.32
        wide = 0.62 - abs(k - 1.8) * 0.09
        plates += [boulder((0, y, 1.04 - abs(k - 1.6) * 0.07), (wide, 0.25, 0.26), 20 + k, 4, 0.35, crust), ball((0, y + 0.16, 0.98 - abs(k - 1.6) * 0.07), (wide * 0.86, 0.055, 0.20), ember, 14)]
        plates += [rod((s * wide * 0.55, y, 1.14), (s * wide * 0.82, y + 0.05, 1.42 - abs(k - 1.6) * 0.06), 0.09, 0.008, crust, 5) for s in (-1, 1)]
    animal('slagback', {
        'body': ((0, 0, 0.8), [ball((0, 0.05, 0.74), (0.55, 0.92, 0.38), belly, 18), rod((0, 0.85, 0.72), (0, 1.55, 0.35), 0.22, 0.05, crust, 9)] + plates),
        'head': ((0, -0.82, 0.76), [ball((0, -1.02, 0.72), (0.27, 0.30, 0.22), belly, 14), boulder((0, -1.02, 0.86), (0.27, 0.27, 0.13), 31, 4, 0.3, crust), rod((0, -1.20, 0.66), (0, -1.42, 0.60), 0.17, 0.12, crust, 9), ball((0, -1.36, 0.53), (0.10, 0.10, 0.03), ember, 9)]
                 + [ball((s * 0.17, -1.22, 0.79), (0.032, 0.026, 0.026), ember, 8) for s in (-1, 1)] + [rod((s * 0.14, -1.38, 0.56), (s * 0.24, -1.52, 0.80), 0.042, 0.006, tooth, 6) for s in (-1, 1)]),
        **{f'leg{i}': leg(x, y, 0.66, crust, 0.15, crust) for i, (x, y) in enumerate(((-0.42, -0.50), (0.42, -0.50), (-0.42, 0.52), (0.42, 0.52)))},
    }, soft=False)

    # Shard lizard: long and flat, with a row of glass along its back.
    scale, under = coat('ShardScale', (0.075, 0.085, 0.080), 0.45), coat('ShardBelly', (0.26, 0.24, 0.18))
    shard = material('GreenGlass', (0.030, 0.115, 0.085), 0.0, 0.08)
    fins = [rod((0, -0.45 + k * 0.17, 0.46), (0, -0.40 + k * 0.17, 0.46 + 0.32 * math.sin(0.5 + k * 0.29)), 0.055, 0.004, shard, 4) for k in range(9)]
    crawl = lambda x, y: ((x, y, 0.36), [rod((x, y, 0.36), (x * 2.5, y - 0.04, 0.42), 0.075, 0.055, scale, 7), rod((x * 2.5, y - 0.04, 0.42), (x * 2.8, y - 0.08, 0.03), 0.05, 0.03, scale, 7)] + [rod((x * 2.8, y - 0.08, 0.03), (x * 2.8 + t * 0.07, y - 0.24, 0.01), 0.018, 0.003, tooth, 4) for t in (-1, 0, 1)])
    animal('shard_lizard', {
        'body': ((0, 0, 0.36), [ball((0, 0, 0.36), (0.24, 0.62, 0.17), scale, 16), ball((0, 0, 0.29), (0.20, 0.55, 0.12), under, 14), branch([(0, 0.45, 0.36), (0.06, 0.95, 0.27), (-0.05, 1.45, 0.15), (0.10, 1.95, 0.08)], [0.17, 0.11, 0.06, 0.008], scale, 9)] + fins),
        'head': ((0, -0.55, 0.38), [rod((0, -0.45, 0.36), (0, -0.78, 0.41), 0.16, 0.14, scale, 10), ball((0, -0.86, 0.42), (0.155, 0.17, 0.10), scale, 12), rod((0, -0.92, 0.42), (0, -1.24, 0.38), 0.115, 0.055, scale, 9), rod((0, -0.88, 0.33), (0, -1.20, 0.31), 0.085, 0.040, under, 8)] + [ball((s * 0.11, -0.93, 0.49), (0.028, 0.030, 0.026), amber, 8) for s in (-1, 1)]
                 + [rod((s * 0.06, -1.10 - k * 0.05, 0.36), (s * 0.065, -1.11 - k * 0.05, 0.30), 0.010, 0.001, tooth, 4) for s in (-1, 1) for k in range(3)]),
        **{f'leg{i}': crawl(x, y) for i, (x, y) in enumerate(((-0.17, -0.34), (0.17, -0.34), (-0.17, 0.36), (0.17, 0.36)))},
    }, soft=False)

    # Fen gulper: mostly mouth.
    slime, pale_, wart = coat('GulperHide', (0.10, 0.13, 0.055), 0.35), coat('GulperThroat', (0.42, 0.38, 0.22), 0.4), coat('GulperWart', (0.17, 0.17, 0.07), 0.4)
    bumps = [ball((rng.uniform(-.36, .36), rng.uniform(-.2, .6), 0.80 + rng.uniform(-.06, .05)), (0.05, 0.05, 0.035), wart, 7) for _ in range(20)]
    haunch = lambda x, y, big: ((x, y, 0.42), [ball((x * 1.12, y, 0.40), (0.17 * big, 0.28 * big, 0.21 * big), slime, 11), rod((x * 1.2, y + 0.12 * big, 0.30), (x * 1.45, y - 0.22, 0.05), 0.075, 0.05, slime, 7), ball((x * 1.45, y - 0.32, 0.035), (0.12, 0.17, 0.03), wart, 9)])
    animal('fen_gulper', {
        'body': ((0, 0, 0.5), [ball((0, 0.16, 0.52), (0.52, 0.62, 0.36), slime, 18), ball((0, 0.02, 0.36), (0.46, 0.52, 0.24), pale_, 14)] + bumps),
        'head': ((0, -0.30, 0.58), [ball((0, -0.52, 0.66), (0.50, 0.42, 0.22), slime, 18), ball((0, -0.50, 0.44), (0.47, 0.40, 0.20), pale_, 16), ball((0, -0.60, 0.555), (0.485, 0.37, 0.035), coat('GulperMouth', (0.20, 0.035, 0.03), 0.4), 16)]
                 + [ball((s * 0.27, -0.52, 0.87), (0.105, 0.105, 0.095), slime, 11) for s in (-1, 1)] + [ball((s * 0.28, -0.60, 0.89), (0.060, 0.050, 0.058), amber, 10) for s in (-1, 1)]
                 + [rod((math.sin(a) * 0.45, -0.60 - math.cos(a) * 0.33, 0.57), (math.sin(a) * 0.44, -0.61 - math.cos(a) * 0.33, 0.49), 0.018, 0.002, tooth, 4) for a in (-1.2, -0.8, -0.4, 0, 0.4, 0.8, 1.2)]),
        **{f'leg{i}': haunch(x, y, big) for i, (x, y, big) in enumerate(((-0.36, -0.12, 0.75), (0.36, -0.12, 0.75), (-0.40, 0.48, 1.15), (0.40, 0.48, 1.15)))},
    })

    # Rime bear: white, scarred, with ice grown into its shoulders.
    fur, muzzle, ice = coat('RimeFur', (0.50, 0.51, 0.50)), coat('RimeMuzzle', (0.10, 0.09, 0.09)), material('RimeIce', (0.35, 0.55, 0.66), 0.0, 0.12)
    shards = [rod((x, y, 1.42), (x * 1.6, y + 0.08, 1.42 + h), 0.085, 0.004, ice, 5) for x, y, h in ((-0.22, -0.32, 0.42), (0.0, -0.36, 0.56), (0.22, -0.30, 0.40), (-0.12, -0.05, 0.36), (0.14, -0.02, 0.34), (0.0, 0.25, 0.24))]
    animal('rime_bear', {
        'body': ((0, 0, 1.1), [ball((0, -0.28, 1.14), (0.46, 0.56, 0.48), fur, 18), ball((0, 0.42, 1.06), (0.45, 0.60, 0.46), fur, 18), ball((0, 0.05, 1.18), (0.42, 0.60, 0.42), fur, 16)] + shards),
        'head': ((0, -0.70, 1.18), [rod((0, -0.55, 1.14), (0, -0.98, 1.16), 0.32, 0.24, fur, 12), ball((0, -1.08, 1.18), (0.25, 0.26, 0.23), fur, 15), rod((0, -1.22, 1.14), (0, -1.50, 1.08), 0.145, 0.095, fur, 10), ball((0, -1.52, 1.11), (0.055, 0.045, 0.045), muzzle, 8), rod((0, -1.20, 1.03), (0, -1.42, 0.99), 0.085, 0.055, muzzle, 8)]
                 + [ball((s * 0.18, -0.98, 1.40), (0.075, 0.045, 0.075), fur, 9) for s in (-1, 1)] + [ball((s * 0.105, -1.29, 1.23), (0.022, 0.020, 0.022), ice, 7) for s in (-1, 1)] + [rod((s * 0.055, -1.44, 1.04), (s * 0.055, -1.45, 0.94), 0.018, 0.002, tooth, 5) for s in (-1, 1)]),
        **{f'leg{i}': leg(x, y, 0.95, fur, 0.165, muzzle) for i, (x, y) in enumerate(((-0.30, -0.48), (0.30, -0.48), (-0.29, 0.66), (0.29, 0.66)))},
    })

    # The Candle Hart: a stag of bare wood that carries other people's lights.
    bone, moss = bark((0.34, 0.31, 0.27), 'HartWood'), coat('HartMoss', (0.10, 0.15, 0.06))
    antlers = []
    for s in (-1, 1):
        main = [(s * 0.08, -1.22, 2.42), (s * 0.42, -1.10, 2.85), (s * 0.72, -1.15, 3.30), (s * 0.66, -1.30, 3.78)]
        antlers.append(branch(main, [0.065, 0.055, 0.042, 0.012], bone, 7))
        for (x, y, z), (dx, dy, dz) in zip([main[1], main[1], main[2], main[2]], ((0.10, -0.38, 0.30), (0.30, 0.18, 0.28), (0.34, -0.12, 0.30), (-0.16, 0.22, 0.38))):
            tip = Vector((x + s * dx, y + dy, z + dz))
            antlers.append(branch([(x, y, z), Vector((x, y, z)).lerp(tip, 0.55) + Vector((0, 0, -0.05)), tip], [0.040, 0.030, 0.018], bone, 6))
            antlers += [rod(tip - Vector((0, 0, 0.02)), tip + Vector((0, 0, 0.13)), 0.034, 0.030, wax, 8), ball(tip + Vector((0, 0, 0.19)), (0.024, 0.024, 0.055), flame, 8)]
    ribs = [branch([(0, -0.40 + k * 0.17, 1.86), (s * 0.34, -0.40 + k * 0.17, 1.62), (s * 0.22, -0.42 + k * 0.17, 1.24)], [0.045, 0.040, 0.014], bone, 6) for s in (-1, 1) for k in range(6)]
    animal('candle_hart', {
        'body': ((0, 0, 1.5), ribs + [branch([(0, 0.85, 1.72), (0, 0.4, 1.86), (0, -0.2, 1.88), (0, -0.62, 1.80)], [0.10, 0.12, 0.13, 0.15], bone, 9), ball((0, -0.48, 1.55), (0.30, 0.34, 0.40), bone, 14), ball((0, 0.62, 1.58), (0.27, 0.34, 0.33), bone, 14), ball((0, 0.05, 1.55), (0.15, 0.22, 0.16), flame, 12)]
                 + [ball((x, y, z), (0.16, 0.22, 0.07), moss, 9) for x, y, z in ((0.05, -0.50, 1.93), (-0.08, 0.60, 1.89), (0.06, 0.15, 1.97))]),
        'head': ((0, -0.72, 1.85), antlers + [branch([(0, -0.62, 1.72), (0, -0.88, 2.05), (0, -1.12, 2.32)], [0.24, 0.17, 0.13], bone, 10), ball((0, -1.22, 2.34), (0.115, 0.18, 0.13), bone, 12), rod((0, -1.32, 2.30), (0, -1.66, 2.10), 0.095, 0.050, bone, 9)] + [ball((s * 0.085, -1.36, 2.35), (0.024, 0.026, 0.026), flame, 7) for s in (-1, 1)]),
        **{f'leg{i}': ((x, y, 1.42), [branch([(x, y, 1.50), (x * 1.05, y + 0.05, 0.92), (x, y + 0.12 * (1 if y > 0 else 0.3), 0.72), (x, y, 0.05)], [0.13, 0.075, 0.062, 0.045], bone, 8), ball((x, y - 0.04, 0.05), (0.065, 0.085, 0.055), moss, 7)]) for i, (x, y) in enumerate(((-0.20, -0.52), (0.20, -0.52), (-0.20, 0.66), (0.20, 0.66)))},
    }, soft=False)


def quadruped_leg(x, y, top, mat, r, foot=None):
    if y:  # birds stand on two plain ones
        return limb(x, y, top, mat, r, foot)
    parts = [rod((x, y, top), (x, y + 0.02, top * 0.50), r * 1.25, r * 0.72, mat, 8), rod((x, y + 0.02, top * 0.50), (x, y, min(0.03, r * 0.3)), r * 0.66, r * 0.50, mat, 7), ball((x, y + 0.02, top * 0.50), (r * 0.74,) * 3, mat, 7)]
    parts.append(ball((x, y - r * 0.3, r * 0.4), (r * 0.72, r * 0.95, r * 0.45), foot or mat, 7))
    return ((x, y, top), parts)


def indoors():
    """Rooms: four-metre floors and walls, and what stands in them. Fronts face -Y."""
    wood, trim, brick, iron = planks(), dark(), stone(), material('Iron', (0.30, 0.31, 0.33), 0.9, 0.42)
    plaster, linen = stone('MI_Plaster', 'Wall_Plaster_Straight'), material('Sheet', (0.42, 0.37, 0.28), rough=1)
    wool, straw = material('Blanket', (0.20, 0.055, 0.040), rough=1), material('Reed', (0.33, 0.25, 0.10), rough=1)
    clay, wax, flame = material('Pot', (0.22, 0.10, 0.055), rough=0.8), material('Tallow', (0.60, 0.52, 0.36), rough=0.6), material('CandleFire', (1.0, 0.55, 0.16), rough=1, glow=9)
    embers = material('Embers', (1.0, 0.25, 0.03), rough=1, glow=5)

    finish('room_floor', [mass((0, 0, -0.2), (4, 4, 0.2), wood, scale=0.5)])
    for name, face in (('room_wall', plaster), ('room_wall_stone', brick), ('room_wall_wood', wood)):
        for door in (False, True):
            parts = [mass((0, 0, 2.95), (4.1, 0.26, 0.22), trim)]
            if door:
                parts += [mass((s * 1.32, 0, 0), (1.36, 0.18, 3), face) for s in (-1, 1)] + [mass((0, 0, 2.1), (1.3, 0.18, 0.9), face), mass((0, 0.02, 0), (1.12, 0.10, 2.1), trim, scale=0.5)]
                parts += [mass((s * 0.64, 0, 0), (0.16, 0.28, 2.2), trim) for s in (-1, 1)] + [mass((0, 0, 2.1), (1.44, 0.28, 0.16), trim), ball((0.40, -0.06, 1.02), (0.035, 0.035, 0.035), iron, 8), ball((0.40, 0.10, 1.02), (0.035, 0.035, 0.035), iron, 8)]
            else:
                parts.append(mass((0, 0, 0), (4, 0.18, 3), face))
            if name != 'room_wall_stone':
                parts += [mass((x, 0, 0), (0.18, 0.26, 3), trim) for x in (-1.96, 1.96)] + ([] if door else [mass((0, 0, 0), (0.14, 0.24, 3), trim), mass((0, 0, 1.45), (4, 0.23, 0.14), trim)])
            full = name + ('_door' if door else '')
            collide(full, 0, 0, 0, 4.1, 0.3, 3.2)
            for obj in parts:  # only what faces the room, so that from outside you look straight in
                bm = bmesh.new()
                bm.from_mesh(obj.data)
                bm.normal_update()
                bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.normal.y > 0.5 or f.normal.z > 0.5], context='FACES')
                bm.to_mesh(obj.data)
                bm.free()
            finish(full, parts)

    parts = [mass((s * 0.88, 0, 0), (0.34, 0.80, 1.35), brick) for s in (-1, 1)] + [mass((0, 0.28, 0), (1.5, 0.24, 1.35), brick), mass((0, 0, 1.35), (2.30, 0.90, 0.24), trim), mass((0, 0.10, 1.59), (1.9, 0.62, 1.7), brick, taper=0.72), mass((0, -0.25, 0), (2.3, 1.2, 0.10), brick)]
    parts += [rod((-0.40, -0.05, 0.18), (0.40, 0.06, 0.20), 0.07, 0.06, trim, 8), rod((-0.32, 0.12, 0.20), (0.36, -0.10, 0.30), 0.065, 0.055, trim, 8), mass((0, 0.02, 0.10), (0.9, 0.42, 0.06), embers)]
    parts += [rod((0, 0, 1.35), (0, 0, 0.84), 0.010, 0.010, iron, 5), drum((0, 0, 0.56), 0.13, 0.19, 0.28, iron, 14)]
    collide('hearth', 0, 0, 0, 2.3, 1.0, 3)
    finish('hearth', parts)

    parts = [mass((0, 0, 0.18), (1.1, 2.0, 0.16), trim, scale=0.5), mass((0, 0, 0.32), (1.0, 1.9, 0.16), linen), mass((0, -0.30, 0.38), (1.06, 1.34, 0.14), wool), ball((0, 0.72, 0.53), (0.36, 0.17, 0.09), linen, 14), mass((0, 0.98, 0), (1.14, 0.08, 1.0), trim, scale=0.5)]
    parts += [mass((x, y, 0), (0.10, 0.10, 0.5), trim) for x in (-0.5, 0.5) for y in (-0.94, 0.94)]
    collide('bed', 0, 0, 0, 1.15, 2.05, 0.6)
    finish('bed', parts)

    rng = random.Random(4)
    parts = [mass((s * 0.78, 0, 0), (0.07, 0.36, 1.9), trim) for s in (-1, 1)]
    for z in (0.35, 0.90, 1.45, 1.86):
        parts.append(mass((0, 0, z), (1.6, 0.38, 0.05), wood, scale=0.5))
        for k in range(5 if z < 1.8 else 3):
            r, x = rng.uniform(0.055, 0.10), -0.60 + k * 0.30 + rng.uniform(-0.05, 0.05)
            parts.append(drum((x, 0, z + 0.05), r * 0.8, r, rng.uniform(0.10, 0.24), rng.choice((clay, clay, trim, linen)), 12))
    collide('shelf', 0, 0, 0, 1.65, 0.42, 2)
    finish('shelf', parts)

    parts = [mass((0, 0, 0), (2.6, 0.60, 1.0), wood, scale=0.5), mass((0, 0, 1.0), (2.8, 0.76, 0.08), trim, scale=0.5)]
    parts += [drum((x, 0.05, 1.08), 0.055, 0.050, 0.14, clay, 12) for x in (-0.9, -0.7, 0.3)] + [rod((0.9, 0, 1.08), (0.9, 0, 1.24), 0.024, 0.022, wax, 8), ball((0.9, 0, 1.28), (0.014, 0.014, 0.032), flame, 7)]
    collide('counter', 0, 0, 0, 2.8, 0.8, 1.1)
    finish('counter', parts)

    parts = [mass((s * 0.70, 0, 0), (0.09, 0.09, 1.9), trim) for s in (-1, 1)] + [rod((-0.78, 0, 1.80), (0.78, 0, 1.80), 0.05, 0.05, wood, 8), mass((0, 0, 0.62), (1.24, 0.03, 1.16), wool)]
    parts += [rod((x / 14, 0, 0.18), (x / 14, 0, 1.78), 0.005, 0.005, linen, 4) for x in range(-8, 9)] + [ball((x / 7, 0, 0.16), (0.03, 0.03, 0.05), clay, 6) for x in range(-4, 5)]
    collide('loom', 0, 0, 0, 1.5, 0.3, 1.9)
    finish('loom', parts)

    finish('stool', [drum((0, 0, 0.40), 0.18, 0.18, 0.06, wood, 14)] + [rod((math.cos(a) * 0.12, math.sin(a) * 0.12, 0.42), (math.cos(a) * 0.17, math.sin(a) * 0.17, 0), 0.020, 0.018, trim, 6) for a in (0.4, 2.5, 4.6)])
    finish('rushes', [mass((0, 0, 0.004), (2.4, 1.7, 0.02), straw)])
    parts = [rod((0, 0, 0), (0, 0, 1.25), 0.030, 0.024, iron, 8), drum((0, 0, 0), 0.20, 0.05, 0.10, iron, 12)]
    for k in range(3):
        a = k * 2.1
        parts += [rod((0, 0, 1.15), (math.cos(a) * 0.17, math.sin(a) * 0.17, 1.25), 0.012, 0.010, iron, 6), rod((math.cos(a) * 0.17, math.sin(a) * 0.17, 1.25), (math.cos(a) * 0.17, math.sin(a) * 0.17, 1.41), 0.024, 0.022, wax, 8), ball((math.cos(a) * 0.17, math.sin(a) * 0.17, 1.45), (0.014, 0.014, 0.034), flame, 7)]
    finish('candle_stand', parts)


GROUPS = {'indoors': indoors, 'farm': farm, 'wilds': wilds, 'flora': flora, 'beasts': beasts, 'realms': realms, 'monsters': monsters}

if __name__ == '__main__':
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for group in only or GROUPS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        COLLIDERS.clear()
        GROUPS[group]()
        for image in bpy.data.images:
            if max(image.size) > 1024:
                image.scale(1024, 1024)
        export(os.path.join(OUT, f'{group}.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=80)
        with open(os.path.join(OUT, f'{group}.json'), 'w', encoding='utf8') as handle:
            json.dump(COLLIDERS, handle, separators=(',', ':'))
            handle.write('\n')
