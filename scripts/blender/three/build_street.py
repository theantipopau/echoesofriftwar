"""Build what tells one house in a village from the next, and the Wick House of Millbrook.

    npm run assets:street

Same helpers and output as build_world.py. Every design here is our own. The porch and the lean-to are built round
the middle of the house they belong to, so place them with the same `at` and `yaw` as the house.
"""
import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_world import COLLIDERS, OUT, ball, box, collide, drum, export, finish, flag_quad, gable, gable_end, house, mass, material, planks, rod, stone, thatch  # noqa: E402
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


def awning(stripe, plain, width=3.7, front=-1.55, back=1.2, low=2.02, high=2.62, stripes=9):
    """Striped cloth laid over a frame: it sags between the poles, and its front edge hangs in cut points."""
    colours = (material('CanvasDyed' + stripe[0], stripe[1], rough=1), material('CanvasPlain', plain, rough=1))
    bms, step, rows = (bmesh.new(), bmesh.new()), width / stripes, 6

    def at(x, v):
        across = 1 - (2 * x / width) ** 2
        return (x, front + (back - front) * v, low + (high - low) * v - 0.13 * math.sin(math.pi * v) * (0.35 + 0.65 * across) - 0.05 * across)
    for i in range(stripes):
        bm, x0 = bms[i % 2], -width / 2 + i * step
        for j in range(rows):
            for k in range(2):
                a, b = x0 + k * step / 2, x0 + (k + 1) * step / 2
                bm.faces.new([bm.verts.new(at(*c)) for c in ((a, j / rows), (b, j / rows), (b, (j + 1) / rows), (a, (j + 1) / rows))])
        left, right = at(x0, 0), at(x0 + step, 0)
        drop = [(left[0], front - 0.01, left[2] - 0.20), (x0 + step / 2, front - 0.02, (left[2] + right[2]) / 2 - 0.33), (right[0], front - 0.01, right[2] - 0.20)]
        bm.faces.new([bm.verts.new(c) for c in (left, drop[0], drop[1], drop[2], right)])
    made = []
    for bm, mat in zip(bms, colours):
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.001)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new('awning')
        bm.to_mesh(mesh)
        bm.free()
        mesh.uv_layers.new()
        for polygon in mesh.polygons:
            polygon.use_smooth = True
        mesh.materials.append(mat)
        made.append(bpy.data.objects.new('awning', mesh))
        bpy.context.collection.objects.link(made[-1])
        thick = made[-1].modifiers.new('Thick', 'SOLIDIFY')
        thick.thickness = 0.014
    return made


def basket(x, y, z, r=0.24, h=0.17):
    weave = material('Wicker', (0.30, 0.20, 0.10), rough=1)
    hoop = [(x + math.cos(a * math.tau / 12) * r, y + math.sin(a * math.tau / 12) * r, z + h) for a in range(13)]
    return [drum((x, y, z), r * 0.78, r, h, weave, 12)] + [rod(a, b, 0.018, 0.018, weave, 5) for a, b in zip(hoop, hoop[1:])]


def heap(x, y, z, spread, size, colours, count, rng, stalk=True):
    """A pile that leans on itself: wide below and one on top."""
    parts = []
    for i in range(count):
        lift = i / count
        reach, turn = spread * (1 - lift) ** 0.6, i * 2.4
        r = size * rng.uniform(0.88, 1.1)
        c = (x + math.cos(turn) * reach, y + math.sin(turn) * reach, z + lift * size * 2.4 + r * 0.5)
        parts.append(ball(c, (r, r, r * 0.9), colours[i % len(colours)], 8))
        if stalk:
            parts.append(rod((c[0], c[1], c[2] + r * 0.75), (c[0] + 0.012, c[1], c[2] + r * 1.25), 0.006, 0.004, material('Twig', (0.10, 0.07, 0.04), rough=1), 4))
    return parts


def stall(name, stripe, plain, goods):
    """A trader's booth: poles let into a trestle, boards, a cloth down the front, and a rail to hang things from."""
    wood, black, rope = planks(), dark(), material('RopeHemp', (0.34, 0.26, 0.15), rough=1)
    parts = [rod((x, y, 0), (x * 1.01, y, top), 0.055, 0.045, black, 7) for x in (-1.6, 1.6) for y, top in ((-1.1, 2.12), (1.0, 2.62))]
    parts += [rod((-1.72, -1.1, 2.06), (1.72, -1.1, 2.06), 0.035, 0.035, black, 6), rod((-1.72, 1.0, 2.58), (1.72, 1.0, 2.58), 0.035, 0.035, black, 6)]
    parts += [rod((x, -1.1, 1.62), (x * 0.78, -1.1, 2.04), 0.028, 0.028, black, 5) for x in (-1.6, 1.6)]
    for i in range(4):
        parts.append(box((0, -0.86 + i * 0.27, 0.86 + i * 0.012), (3.1, 0.255, 0.045), wood))
    for x in (-1.2, 1.2):
        parts += [rod((x, -0.92, 0), (x, -0.55, 0.84), 0.04, 0.04, black, 5), rod((x, 0.02, 0), (x, -0.35, 0.84), 0.04, 0.04, black, 5), rod((x, -0.78, 0.32), (x, -0.12, 0.32), 0.03, 0.03, black, 5)]
    # Sacking pinned along the front board, in folds.
    sack, folds = material('Sacking', (0.27, 0.20, 0.12), rough=1), 22
    front = [(-1.5 + 3.0 * i / folds, -1.0 - 0.025 * math.sin(i * 1.9)) for i in range(folds + 1)]
    parts += [flag_quad([(a[0], a[1] - 0.02, 0.16), (b[0], b[1] - 0.02, 0.16), (b[0], b[1], 0.87), (a[0], a[1], 0.87)], ((0, 0), (1, 0), (1, 1), (0, 1)), sack) for a, b in zip(front, front[1:])]
    for x in (-1.6, 1.6):
        parts += [rod((x, -1.1, 2.06), (x * 1.22, -1.75, 0.02), 0.010, 0.010, rope, 4), rod((x * 1.22, -1.75, 0.12), (x * 1.24, -1.79, -0.1), 0.025, 0.015, black, 5)]
    parts += awning(stripe, plain) + goods(random.Random(name))
    collide(name, 0, -0.3, 0, 3.2, 1.6, 1.2)
    finish(name, parts)


def greens(rng):
    red, blush, green, gold, leek = (material(n, c, rough=0.55) for n, c in (('AppleRed', (0.30, 0.045, 0.03)), ('AppleBlush', (0.36, 0.17, 0.05)), ('PearGreen', (0.24, 0.26, 0.06)), ('OnionSkin', (0.38, 0.19, 0.06)), ('Cabbage', (0.12, 0.20, 0.07))))
    parts = []
    for x, y, colours, size, count, stalk in ((-1.15, -0.62, (red, blush, red), 0.055, 19, True), (-0.55, -0.5, (green, blush, green), 0.052, 17, True), (0.05, -0.66, (gold,), 0.05, 17, False), (0.62, -0.5, (blush, red), 0.055, 17, True)):
        parts += basket(x, y, 0.89) + heap(x, y, 1.0, 0.15, size, colours, count, rng, stalk)
    parts += heap(1.18, -0.5, 0.92, 0.17, 0.12, (leek,), 6, rng, False)
    # Onions on strings.
    for x in (-0.9, 0.85, 1.1):
        parts += [rod((x, -1.1, 2.05), (x, -1.1, 1.45), 0.008, 0.008, material('RopeHemp', (0.34, 0.26, 0.15), rough=1), 4)]
        parts += [ball((x + 0.035 * math.cos(i * 2.2), -1.1 + 0.035 * math.sin(i * 2.2), 1.44 + i * 0.062), (0.042, 0.042, 0.04), gold, 7) for i in range(8)]
    return parts + basket(-1.2, -1.45, 0, 0.30, 0.26) + heap(-1.2, -1.45, 0.2, 0.19, 0.058, (red, blush), 17, rng)


def bakes(rng):
    crust, pale, cloth = material('Crust', (0.30, 0.15, 0.05), rough=0.85), material('CrustPale', (0.42, 0.26, 0.11), rough=0.9), material('Linen', (0.50, 0.46, 0.38), rough=1)
    parts = [box((-0.75, -0.48, 0.915), (1.2, 0.8, 0.012), cloth)]
    for i in range(9):
        x, y = -1.2 + (i % 3) * 0.42, -0.76 + (i // 3) * 0.27
        parts += [drum((x, y, 0.925), 0.10, 0.125, 0.07, crust, 14), ball((x, y, 0.99), (0.122, 0.122, 0.045), pale, 10)]
        parts += [box((x + d, y, 1.034), (0.012, 0.07, 0.006), crust) for d in (-0.03, 0.03)]
    for i in range(10):
        layer = 0 if i < 5 else 1 if i < 9 else 2
        n = i if i < 5 else i - 5 if i < 9 else 0
        parts.append(ball((0.42 + layer * 0.09 + n * 0.19, -0.5 + rng.uniform(-0.03, 0.03), 0.97 + layer * 0.115), (0.10, 0.21, 0.075), crust if i % 3 else pale, 10))
    for x in (0.9, 1.15):
        ring = [(x + 0.10 * math.cos(a * math.tau / 9), -1.1, 1.72 + 0.10 * math.sin(a * math.tau / 9)) for a in range(10)]
        parts += [rod((x, -1.1, 2.05), (x, -1.1, 1.81), 0.007, 0.007, cloth, 4)] + [rod(a, b, 0.032, 0.032, crust, 6) for a, b in zip(ring, ring[1:])]
    return parts + basket(1.2, -1.45, 0, 0.32, 0.30) + [rod((1.05 + i * 0.09, -1.55 + (i % 2) * 0.16, 0.12), (1.0 + i * 0.12, -1.5 + (i % 2) * 0.14, 0.72), 0.045, 0.035, crust, 8) for i in range(4)]


def wares(rng):
    clay, glaze, tin, rope = material('PotClay', (0.27, 0.12, 0.06), rough=0.95), material('PotGlaze', (0.13, 0.16, 0.08), rough=0.35), material('SteelDull', (0.26, 0.26, 0.27), 0.7, 0.5), material('RopeHemp', (0.34, 0.26, 0.15), rough=1)
    parts = []

    def pot(x, y, z, r, mat):
        return [drum((x, y, z), r * 0.6, r, r * 0.8, mat, 14), drum((x, y, z + r * 0.8), r, r * 0.55, r * 0.7, mat, 14), drum((x, y, z + r * 1.5), r * 0.55, r * 0.68, r * 0.22, mat, 14)]
    for x, y, r, mat in ((-1.2, -0.45, 0.17, clay), (-0.85, -0.65, 0.12, glaze), (-0.62, -0.38, 0.15, clay), (-0.3, -0.68, 0.10, glaze), (-1.25, -0.82, 0.10, clay)):
        parts += pot(x, y, 0.92, r, mat)
    for i in range(5):
        parts.append(drum((0.15, -0.5, 0.925 + i * 0.03), 0.09, 0.15, 0.035, clay if i % 2 else glaze, 14))
    for x, y in ((0.62, -0.5), (1.12, -0.6)):
        for lap in range(4):
            ring = [(x + 0.17 * math.cos(a * math.tau / 11), y + 0.17 * math.sin(a * math.tau / 11), 0.945 + lap * 0.045) for a in range(12)]
            parts += [rod(a, b, 0.024, 0.024, rope, 5) for a, b in zip(ring, ring[1:])]
    for x, r in ((-1.05, 0.13), (-0.7, 0.10), (0.75, 0.15), (1.15, 0.11)):
        parts += [rod((x, -1.1, 2.04), (x, -1.1, 1.72), 0.014, 0.012, tin, 5), drum((x, -1.1, 1.72 - r * 0.75), r * 0.8, r, r * 0.75, tin, 14)]
    return parts + pot(1.25, -1.45, 0, 0.27, clay) + pot(0.78, -1.5, 0, 0.18, glaze)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    COLLIDERS.clear()
    wick_house()
    dressings()
    lamp_tree()
    stall('stall_greens', ('Madder', (0.30, 0.075, 0.045)), (0.46, 0.40, 0.29), greens)
    stall('stall_bakes', ('Weld', (0.36, 0.25, 0.07)), (0.46, 0.40, 0.29), bakes)
    stall('stall_wares', ('Woad', (0.085, 0.13, 0.20)), (0.46, 0.40, 0.29), wares)
    house('tiled_cottage', 2, 3, 1, 'tile', 17, 'Plaster')
    for image in bpy.data.images:
        if max(image.size) > 1024:
            image.scale(1024, 1024)
    export(os.path.join(OUT, 'street.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=80)
    with open(os.path.join(OUT, 'street.json'), 'w', encoding='utf8') as handle:
        json.dump(COLLIDERS, handle, separators=(',', ':'))
        handle.write('\n')
