"""Build what tells one house in a village from the next, and the Wick House of Millbrook.

    npm run assets:street

Same helpers and output as build_world.py. Every design here is our own. The porch and the lean-to are built round
the middle of the house they belong to, so place them with the same `at` and `yaw` as the house.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_world import COLLIDERS, OUT, ball, box, collide, drum, export, finish, gable, gable_end, house, mass, material, planks, rod, stone, thatch  # noqa: E402
from build_country import dark, moved, window  # noqa: E402


def lamp(x, y, z, lit):
    """A road lamp on its hook: an iron cage with a cap, alight or cold."""
    iron, core = material('LampIron', (0.05, 0.05, 0.055), 0.6, 0.6), material('LampGlow', (1, 0.55, 0.18), rough=1, glow=4) if lit else material('ColdHorn', (0.30, 0.26, 0.18), rough=0.5)
    return [rod((x, y, z), (x, y, z - 0.10), 0.012, 0.012, iron, 5), drum((x, y, z - 0.18), 0.10, 0.02, 0.08, iron, 6), box((x, y, z - 0.29), (0.12, 0.12, 0.20), core), box((x, y, z - 0.41), (0.16, 0.16, 0.03), iron)]


def wick_house():
    """Where the road lamps are kept: a narrow store on a stone foot, with a lamp room open to the wind on top.

    Eleven hooks run along the beam over the door, one for each lamp of the road. One lamp is alight."""
    brick, white, wood, black = stone(), stone('MI_Plaster', 'Wall_Plaster_Straight'), planks(), dark()
    parts = [mass((0, 0, -0.6), (4.3, 4.3, 3.4), brick, taper=0.96), mass((0, 0, 2.8), (4.8, 4.8, 0.26), black), mass((0, 0, 3.06), (4.6, 4.6, 2.7), white)]
    for s in (-1, 1):
        for t in (-1, 1):
            parts += [mass((s * 2.28, t * 2.28, 3.06), (0.24, 0.24, 2.7), black), rod((s * 1.95, t * 2.1, 1.9), (s * 2.3, t * 2.36, 2.85), 0.09, 0.09, black, 6)]
        # Short braces from the foot of each corner post, clear of the windows.
        for t in (-1, 1):
            parts += [rod((t * 2.15, s * 2.33, 4.5), (t * 1.05, s * 2.33, 3.12), 0.08, 0.08, black, 4), rod((s * 2.33, t * 2.15, 4.5), (s * 2.33, t * 1.05, 3.12), 0.08, 0.08, black, 4)]
    parts += [mass((0, 0, 5.76), (4.8, 4.8, 0.22), black)]
    # A roof in two pitches, with the lamp room between them.
    parts += [spire(3.0, 1.25, 5.9, 2.3), mass((0, 0, 8.1), (2.3, 2.3, 0.16), black)]
    parts += [mass((s * 0.95, t * 0.95, 8.2), (0.15, 0.15, 1.5), black) for s in (-1, 1) for t in (-1, 1)]
    parts += [box((0, t * 0.95, 8.75), (1.9, 0.06, 0.08), black) for t in (-1, 1)] + [box((s * 0.95, 0, 8.75), (0.06, 1.9, 0.08), black) for s in (-1, 1)]
    parts += [drum((0, 0, 8.26), 0.34, 0.26, 0.24, material('LampIron', (0.05, 0.05, 0.055), 0.6, 0.6), 10), ball((0, 0, 8.86), (0.27, 0.27, 0.38), material('LampGlow', (1, 0.55, 0.18), rough=1, glow=4), 12)]
    parts += [spire(1.5, 0.04, 9.65, 1.9), rod((0, 0, 11.4), (0, 0, 12.1), 0.03, 0.015, black, 6)]
    # The door is in the -Y front, under the hooks.
    parts += [mass((0, -2.15, 0), (1.25, 0.16, 2.15), black), box((0, -2.24, 1.05), (1.02, 0.08, 2.0), wood), ball((0.36, -2.31, 1.05), (0.04, 0.04, 0.04), material('LampIron', (0.05, 0.05, 0.055), 0.6, 0.6), 8), mass((0, -2.65, -0.3), (1.7, 0.9, 0.42), brick)]
    parts += window(0, -2.32, 4.5, 'x', (0.8, 0.95)) + window(2.32, 0.5, 4.5, 'y', (0.7, 0.8)) + window(-2.32, -0.5, 4.5, 'y', (0.7, 0.8))
    for i in range(11):
        parts += lamp(-2.1 + i * 0.42, -2.52, 2.86, i == 4)
    collide('wick_house', 0, 0, 0, 4.8, 4.8, 8)
    finish('wick_house', parts)


def spire(low, high, z, rise):
    """A four-sided roof of split boards."""
    roof = drum((0, 0, z), low * math.sqrt(2), high * math.sqrt(2), rise, planks(), 4, scale=0.5)
    return moved([roof], (0, 0, 0), 45)[0]


def dressings():
    wood, black, brick = planks(), dark(), stone()
    # The longhouse is 6 m by 8 m, with its door in the middle of the front.
    parts = [mass((s * 1.15, -5.35, 0), (0.18, 0.18, 2.35), black) for s in (-1, 1)] + [mass((0, -5.35, 2.35), (2.6, 0.18, 0.18), black), gable(2.6, 1.7, 1.1, 2.5, thatch(), 0.30, 0.18), gable_end(2.5, 1.0, -5.32, 2.5, wood)]
    parts[3].data.transform(Matrix.Translation((0, -4.75, 0)))
    parts += [mass((0, -4.75, -0.3), (2.4, 1.4, 0.36), brick)] + [mass((s * 1.15, -4.7, 0.42), (0.26, 0.95, 0.07), wood) for s in (-1, 1)]
    for s in (-1, 1):
        collide('longhouse_porch', s * 1.15, -4.85, 0, 0.3, 1.2, 2.3)
    finish('longhouse_porch', parts)

    # The cottage is 4 m by 6 m. This goes against its long side, open to the front and half full of logs.
    roof = mass((0, 0, 0), (1.95, 4.2, 0.12), wood, scale=0.5)
    parts = moved([roof], (3.0, 0.4, 2.05), 0, 17, 'Y') + [mass((3.75, y, 0), (0.14, 0.14, 1.85), black) for y in (-1.5, 0.4, 2.3)] + [mass((2.95, 2.4, 0), (1.6, 0.08, 1.8), wood)]
    for row in range(5):
        parts += [rod((2.35, -0.2 + i * 0.27 + (row % 2) * 0.13, 0.13 + row * 0.23), (3.55, -0.2 + i * 0.27 + (row % 2) * 0.13, 0.13 + row * 0.23), 0.125, 0.115, black if (i * 7 + row) % 5 == 0 else wood, 7) for i in range(9 - row % 2)]
    collide('cottage_lean_to', 3.0, 0.5, 0, 1.7, 4.0, 2.1)
    finish('cottage_lean_to', parts)

    # A sign that needs no reading: a jug.
    clay, board = material('SignJug', (0.62, 0.52, 0.36), rough=0.9), material('SignBoard', (0.10, 0.17, 0.15), rough=0.9)
    parts = [mass((0, 0, 0), (0.17, 0.17, 3.5), black), mass((0.62, 0, 3.16), (1.25, 0.11, 0.12), black), rod((0.08, 0, 2.6), (0.6, 0, 3.15), 0.045, 0.045, black, 6)]
    parts += [rod((x, 0, 3.18), (x, 0, 2.98), 0.012, 0.012, black, 5) for x in (0.42, 1.02)] + [box((0.72, 0, 2.55), (0.94, 0.06, 0.86), board), box((0.72, 0, 2.99), (1.02, 0.09, 0.05), black), box((0.72, 0, 2.11), (1.02, 0.09, 0.05), black)]
    parts += [ball((0.72, 0, 2.45), (0.19, 0.05, 0.21), clay, 14), box((0.72, 0, 2.68), (0.15, 0.09, 0.20), clay), box((0.72, 0, 2.79), (0.23, 0.09, 0.05), clay), box((0.94, 0, 2.62), (0.14, 0.08, 0.04), clay), box((0.99, 0, 2.52), (0.04, 0.08, 0.22), clay)]
    collide('inn_sign', 0, 0, 0, 0.25, 0.25, 3)
    finish('inn_sign', parts)


def lamp_tree():
    """A post with three curled arms at three heights, where lamps wait for the road. Two are cold and one is alight."""
    black, brick = dark(), stone()
    parts = [drum((0, 0, -0.3), 0.42, 0.34, 0.52, brick, 9), rod((0, 0, 0.2), (0, 0, 2.95), 0.085, 0.06, black, 8), ball((0, 0, 3.0), (0.09, 0.09, 0.13), black, 8)]
    for turn, z, lit in ((-90, 2.62, True), (35, 2.25, False), (150, 1.95, False)):
        curl = [(0, z - 0.35), (0.22, z - 0.12), (0.45, z), (0.62, z - 0.04)]
        arm = [rod((a, 0, b), (c, 0, d), 0.035, 0.030, black, 6) for (a, b), (c, d) in zip(curl, curl[1:])]
        parts += moved(arm + lamp(0.60, 0, z - 0.04, lit), (0, 0, 0), turn)
    collide('lamp_tree', 0, 0, 0, 0.6, 0.6, 2.9)
    finish('lamp_tree', parts)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    COLLIDERS.clear()
    wick_house()
    dressings()
    lamp_tree()
    house('tiled_cottage', 2, 3, 1, 'tile', 17, 'Plaster')
    for image in bpy.data.images:
        if max(image.size) > 1024:
            image.scale(1024, 1024)
    export(os.path.join(OUT, 'street.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=80)
    with open(os.path.join(OUT, 'street.json'), 'w', encoding='utf8') as handle:
        json.dump(COLLIDERS, handle, separators=(',', ':'))
        handle.write('\n')
