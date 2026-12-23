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
from build_world import COLLIDERS, OUT, ball, boulder, box, collide, drum, export, finish, mass, material, rod  # noqa: E402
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
    """A tear standing on the hill, nine metres tall, with torn threads down both edges and water climbing into it."""
    rng = random.Random(41)
    light = material('SeamLight', (0.30, 0.66, 0.76), rough=1, glow=1.5)
    thread, wet = linen(), material('ClimbingWater', (0.12, 0.34, 0.38), rough=0.06, glow=0.25)
    steps = 18
    height = lambda i: 0.5 + i * 0.5
    width = lambda i: 0.06 + 0.62 * math.sin(math.pi * (i + 0.4) / (steps + 0.8)) ** 1.4
    sway = [0.32 * math.sin(i * 0.55) + rng.uniform(-0.10, 0.10) for i in range(steps + 1)]
    # Six thin slabs to every step, so that the edge runs smoothly from one to the next.
    fine = [i / 6 for i in range(steps * 6)]
    lean = lambda i: sway[int(i)] + (sway[int(i) + 1] - sway[int(i)]) * (i % 1)
    parts = [box((lean(i), 0, height(i) + 0.045), (2 * width(i), 0.07, 0.092), light) for i in fine]
    for i in range(steps + 1):
        for s in (-1, 1):
            x, z = sway[i] + s * width(i), height(i)
            for _ in range(2):
                out, drop, back = rng.uniform(0.35, 0.95), rng.uniform(-0.45, 0.30), rng.uniform(-0.45, 0.45)
                parts += path([(x, 0, z), (x + s * out * 0.55, back * 0.4, z + 0.10), (x + s * out, back, z + drop)], 0.045, 0.008, thread, 4)
    # Water leaves the ground in ropes, against all sense, and goes in at the middle.
    for i in range(7):
        a = i / 7 * math.tau + 0.3
        far, top = rng.uniform(2.6, 3.8), rng.uniform(3.0, 6.2)
        curve = [(math.cos(a + t * 0.9) * far * (1 - t) ** 1.5, math.sin(a + t * 0.9) * far * (1 - t) ** 1.5, 0.05 + top * t ** 1.8) for t in (k / 9 for k in range(10))]
        parts += path(curve, 0.13, 0.035, wet, 7) + [drum((curve[0][0], curve[0][1], 0.02), 0.62, 0.55, 0.05, wet, 14)]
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


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    COLLIDERS.clear()
    seam()
    shelter()
    frame()
    banner()
    export(os.path.join(OUT, 'war.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=80)
    with open(os.path.join(OUT, 'war.json'), 'w', encoding='utf8') as handle:
        json.dump(COLLIDERS, handle, separators=(',', ':'))
        handle.write('\n')
