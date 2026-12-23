"""Build the country beyond the eastern passes: turf houses and kites, slate houses and bells, a pier crane, and a dead city.

    npm run assets:east

Same helpers and output as build_world.py. Every design here is our own. Fronts face -Y, which becomes +Z in the game.
"""
import json
import math
import os
import random
import sys

import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_world import COLLIDERS, OUT, project, solid, ball, boulder, box, collide, drum, export, finish, gable, image_material, mass, material, planks, rod, stone  # noqa: E402
from build_country import dark, moved, window  # noqa: E402


def speckled(name, color, seed, streak=1, rough=1.0):
    """A painted surface of soft blotches, stretched into courses when `streak` is above 1."""
    def paint(np, u, v):
        rng = np.random.default_rng(seed)
        tone = np.zeros(u.shape)
        for size, weight in ((8, 0.22), (32, 0.16), (128, 0.14)):
            grid = rng.random((size, size))
            tone += weight * grid[(v * size).astype(int) % size, (u * max(1, size // streak)).astype(int) % size]
        return (0.70 + tone)[..., None] * np.array(color)
    return image_material(name, 256, paint, rough)


def turf():
    return speckled('Turf', (0.26, 0.22, 0.075), 4)


def slate():
    def paint(np, u, v):
        rng = np.random.default_rng(6)
        row = np.floor(v * 10).astype(int)
        slab = np.floor(u * 6 + (row % 2) * 0.5).astype(int) % 6
        tone = 0.72 + 0.34 * rng.random((10, 6))[row % 10, slab]
        edge = ((v * 10) % 1 < 0.10) | ((u * 6 + (row % 2) * 0.5) % 1 < 0.03)
        return np.where(edge, 0.35, tone)[..., None] * np.array([0.155, 0.185, 0.215])
    return image_material('Slate', 512, paint, 0.75)


def city():
    """The pale stone of Orrimund, stained grey where the rain runs."""
    return speckled('CityStone', (0.46, 0.445, 0.40), 11, 4)


def bronze():
    return material('BellBronze', (0.20, 0.165, 0.075), 0.75, 0.46)


def bell(x, y, z, size, split=False):
    """A bell hanging from (x, y, z), with a crack up from the lip if `split`."""
    # Up the inside, over the lip and down the outside again, so that you can look into it.
    outside = [(0.02, 0.10), (0.20, 0.08), (0.34, 0.0), (0.42, -0.16), (0.45, -0.38), (0.49, -0.60), (0.56, -0.80), (0.67, -0.96), (0.80, -1.10)]
    inside = [(0.74, -1.10), (0.60, -0.93), (0.49, -0.74), (0.41, -0.45), (0.36, -0.16), (0.24, -0.05), (0.02, -0.02)]
    def build(bm):
        rings = [[bm.verts.new((x + math.cos(a) * r * size, y + math.sin(a) * r * size, z + h * size)) for a in (2 * math.pi * i / 28 for i in range(28))] for r, h in outside + inside]
        for step, (low, high) in enumerate(zip(rings, rings[1:])):
            for i in range(28):
                if split and i == 3 + (step % 2) and 3 <= step <= 11:
                    continue
                bm.faces.new((low[i], high[i], high[(i + 1) % 28], low[(i + 1) % 28]))
        project(bm, 0.3)
    return [solid('bell', build, bronze())] + [rod((x, y, z - 0.5 * size), (x, y, z - 1.16 * size), 0.03 * size, 0.07 * size, dark(), 8), ball((x, y, z - 1.2 * size), (0.10 * size,) * 3, dark(), 10)]


def downs():
    """The Amber Downs: houses dug into the grass, and kites that carry the news."""
    wood, black, brick, door = planks(), dark(), stone(), material('DoorBlue', (0.055, 0.17, 0.235), rough=0.8)
    parts = [ball((0, 1.0, -0.5), (3.9, 4.6, 3.7), turf(), 26), ball((-2.2, 2.6, -0.8), (3.0, 3.2, 2.6), turf(), 18), ball((2.4, 2.9, -0.8), (2.7, 3.0, 2.4), turf(), 18)]
    parts += [mass((0, -2.85, -0.4), (5.0, 0.9, 3.05), brick, taper=0.93), mass((0, -2.95, 2.6), (4.9, 1.2, 0.20), black), mass((0, -2.75, 2.76), (4.3, 1.0, 0.30), turf(), taper=0.9)]
    parts += [mass((s * 2.75, -2.75, -0.4), (0.95, 1.3, 2.2), brick, turn=s * 20, taper=0.75) for s in (-1, 1)]
    parts += [mass((0.55, -3.30, 0), (1.35, 0.16, 2.25), black), box((0.55, -3.39, 1.06), (1.08, 0.08, 2.05), door), ball((0.93, -3.46, 1.05), (0.04, 0.04, 0.04), black, 8)]
    parts += [rod((0.05 + i * 0.25, -3.44, 0.1), (0.05 + i * 0.25, -3.44, 2.0), 0.012, 0.012, black, 4) for i in range(5)] + window(-1.35, -3.36, 1.45, 'x', (0.75, 0.75))
    parts += [drum((1.2, 1.4, 2.4), 0.46, 0.34, 1.55, brick, 10), mass((1.2, 1.4, 3.95), (0.95, 0.95, 0.12), brick), mass((0.55, -3.8, -0.25), (1.7, 1.0, 0.33), brick)]
    collide('turf_house', 0, 0.7, 0, 6.2, 7.6, 3)
    finish('turf_house', parts)

    parts = [drum((0, 0, -0.4), 1.25, 0.9, 1.2, brick, 10), rod((0, 0, 0.5), (0, 0, 12.5), 0.23, 0.11, wood, 9), ball((0, 0, 12.6), (0.18, 0.18, 0.24), material('DoorBlue', (0.055, 0.17, 0.235)), 10)]
    for z, reach, turn in ((7.4, 2.5, 0), (9.6, 1.9, 60), (11.3, 1.3, 120)):
        parts += moved([rod((-reach, 0, z), (reach, 0, z), 0.075, 0.075, wood, 7)] + [drum((s * reach * 0.92, 0, z - 0.26), 0.13, 0.13, 0.16, black, 10) for s in (-1, 1)], (0, 0, 0), turn)
    for i in range(3):
        a = 2.1 * i + 0.5
        parts += [rod((0, 0, 8.8), (math.cos(a) * 4.6, math.sin(a) * 4.6, 0), 0.02, 0.02, black, 4), rod((math.cos(a) * 4.6, math.sin(a) * 4.6, -0.3), (math.cos(a) * 4.8, math.sin(a) * 4.8, 0.55), 0.07, 0.05, wood, 6)]
    for i, tone in enumerate(((0.55, 0.12, 0.07), (0.62, 0.55, 0.40), (0.06, 0.19, 0.26), (0.62, 0.38, 0.06), (0.55, 0.12, 0.07))):
        parts.append(box((0.42, 0, 5.9 - i * 0.62), (0.78, 0.02, 0.44), material(f'Cloth{i % 4}', tone, rough=1), 0.8))
    collide('kite_mast', 0, 0, 0, 1.9, 1.9, 9)
    finish('kite_mast', parts)

    # The origin is the peg in the ground, so a sway of the whole model swings the kite and keeps the line fast.
    for name, sail, trim, (kx, kz) in (('kite_red', (0.56, 0.10, 0.06), (0.70, 0.62, 0.45), (7.5, 21)), ('kite_blue', (0.05, 0.20, 0.30), (0.72, 0.45, 0.08), (5.5, 25)), ('kite_white', (0.70, 0.65, 0.52), (0.56, 0.10, 0.06), (9.0, 17.5))):
        cloth, edge = material(f'Sail_{name}', sail, rough=1), material(f'Trim_{name}', trim, rough=1)
        shape = [rod((0, 0, -1.7), (0, 0, 1.1), 0.03, 0.03, dark(), 5), rod((-1.15, 0, 0.25), (1.15, 0, 0.25), 0.03, 0.03, dark(), 5)]
        def sheet(points, mat):
            mesh = bpy.data.meshes.new('sheet')
            mesh.from_pydata([(x, y - 0.03, z) for x, y, z in points] + [(x, y + 0.03, z) for x, y, z in points], [], [(0, 1, 2), (5, 4, 3)])
            mesh.uv_layers.new(name='UVMap')
            mesh.materials.append(mat)
            obj = bpy.data.objects.new('sheet', mesh)
            bpy.context.collection.objects.link(obj)
            return obj
        top, low, left, right, mid = (0, 0, 1.1), (0, 0, -1.7), (-1.15, 0, 0.25), (1.15, 0, 0.25), (0, 0, 0.25)
        shape += [sheet((top, left, mid), cloth), sheet((top, mid, right), edge), sheet((low, mid, left), edge), sheet((low, right, mid), cloth)]
        for i in range(7):
            shape += [rod((0.16 * math.sin(i), 0, -1.7 - i * 0.55), (0.16 * math.sin(i + 1), 0, -2.25 - i * 0.55), 0.012, 0.012, dark(), 4), box((0.16 * math.sin(i + 1), 0, -2.25 - i * 0.55), (0.40, 0.02, 0.15), edge if i % 2 else cloth)]
        parts = moved(shape, (kx, 0, kz), 0, -24) + [rod((0, 0, 0), (kx, 0, kz - 0.2), 0.012, 0.012, dark(), 4), rod((0, 0, -0.3), (0, 0, 0.6), 0.06, 0.05, planks(), 6)]
        finish(name, parts)

    # A stone cut into a comb. The wind plays it.
    tall = speckled('CombStone', (0.30, 0.285, 0.25), 15, 2)
    parts = [mass((0, 0, -0.6), (3.5, 0.9, 1.5), tall, taper=0.96)]
    parts += [mass((-1.4 + i * 0.56, 0, 0.8), (0.34, 0.68, 2.3 + 0.42 * i), tall, taper=0.88) for i in range(6)]
    collide('comb_stone', 0, 0, 0, 3.5, 0.9, 4)
    finish('comb_stone', parts)


def hills():
    """The Ringing Hills: slate houses set against the snow, and bells to ask it to stay where it is."""
    wood, black, brick = planks(), dark(), speckled('HillStone', (0.27, 0.285, 0.30), 21, 3)
    parts = [mass((0, 0, -0.6), (5.8, 7.6, 3.7), brick, taper=0.97), gable(5.7, 7.4, 3.3, 3.05, slate(), 0.45, 0.24)]
    for s in (-1, 1):  # gables stepped like stairs
        parts += [mass((0, s * 3.62, 3.0 + i * 0.58), (5.5 - i * 1.05, 0.42, 0.62), brick) for i in range(6)]
    parts += [mass((0.9, -3.86, 0), (1.35, 0.2, 2.2), black), box((0.9, -3.97, 1.05), (1.06, 0.08, 2.0), material('DoorRust', (0.26, 0.085, 0.04), rough=0.85)), mass((0.9, -4.3, -0.3), (1.8, 0.9, 0.4), brick), mass((0.9, -4.25, 2.3), (1.9, 1.1, 0.1), slate())]
    parts += window(-1.4, -3.88, 1.5, 'x', (0.8, 0.9)) + window(0, -3.90, 4.4, 'x', (0.6, 0.7)) + window(2.94, 1.2, 1.5, 'y', (0.8, 0.9)) + window(-2.94, -1.0, 1.5, 'y', (0.8, 0.9))
    parts += [mass((1.5, 1.8, 4.2), (0.95, 0.95, 3.3), brick), mass((1.5, 1.8, 7.5), (1.2, 1.2, 0.14), slate())]
    collide('slate_house', 0, 0, 0, 5.9, 7.7, 5)
    finish('slate_house', parts)

    parts = [mass((0, 0, -0.7), (4.4, 4.4, 1.9), brick, taper=0.9)]
    legs = [(s, t) for s in (-1, 1) for t in (-1, 1)]
    parts += [rod((s * 1.65, t * 1.65, 1.1), (s * 0.95, t * 0.95, 7.6), 0.19, 0.15, black, 7) for s, t in legs]
    for z, r in ((3.2, 1.45), (5.4, 1.22), (7.5, 1.02)):
        parts += [box((0, t * r, z), (2 * r + 0.3, 0.16, 0.18), black) for t in (-1, 1)] + [box((s * r, 0, z), (0.16, 2 * r + 0.3, 0.18), black) for s in (-1, 1)]
    parts += [box((0, 0, 7.5), (0.26, 2.2, 0.26), black)] + bell(0, 0, 7.3, 1.35) + moved([drum((0, 0, 7.75), 2.05, 0.10, 2.0, slate(), 4, scale=0.5)], (0, 0, 0), 45) + [rod((0, 0, 9.6), (0, 0, 10.5), 0.04, 0.02, black, 6), rod((0.3, 0, 5.6), (0.3, 0, 1.6), 0.018, 0.018, wood, 4)]
    collide('bell_tower', 0, 0, 0, 4.2, 4.2, 6)
    finish('bell_tower', parts)

    # The Old Tongue: a bell as big as a house, fallen on its side, with a split up it.
    parts = moved(bell(0, 0, 0, 4.6, split=True), (0, 2.2, 2.3), 0, -72) + [boulder((s * 3.3, y, 0.1), (1.0, 0.8, 0.7), i, 2, 0.35, brick) for i, (s, y) in enumerate(((-1, 0.6), (1, 1.6), (-0.9, -2.2)))]
    collide('old_tongue', 0, 0, 0, 6.0, 5.6, 5)
    finish('old_tongue', parts)


def piers():
    """Broadmere: the crane that lifts the grain barges' loads. Two people walk inside the wheel."""
    wood, black, brick = planks(), dark(), stone()
    parts = [mass((0, 0, -0.6), (3.6, 4.4, 1.0), brick), rod((0, -0.6, 0.3), (0, -0.6, 6.4), 0.24, 0.20, wood, 9), rod((0, 1.4, 5.0), (0, -5.0, 8.4), 0.19, 0.12, wood, 8), rod((0, -0.6, 3.4), (0, -2.8, 7.1), 0.11, 0.11, black, 7)]
    wheel = [rod((0.62 * s, math.cos(a) * 1.75, 2.35 + math.sin(a) * 1.75), (0.62 * s, math.cos(b) * 1.75, 2.35 + math.sin(b) * 1.75), 0.075, 0.075, black, 5) for s in (-1, 1) for a, b in ((i * math.pi / 8, (i + 1) * math.pi / 8) for i in range(16))]
    wheel += [box((0, math.cos(i * math.pi / 8) * 1.72, 2.35 + math.sin(i * math.pi / 8) * 1.72), (1.25, 0.12, 0.12), wood) for i in range(16)]
    wheel += [rod((0.62 * s, 0, 2.35), (0.62 * s, math.cos(i * math.pi / 2 + 0.4) * 1.75, 2.35 + math.sin(i * math.pi / 2 + 0.4) * 1.75), 0.05, 0.05, black, 5) for s in (-1, 1) for i in range(4)]
    parts += moved(wheel, (0, 1.2, 0)) + [rod((s * 0.95, 1.2, 0.2), (s * 0.95, 1.2, 2.6), 0.11, 0.10, wood, 7) for s in (-1, 1)] + [rod((-1.0, 1.2, 2.35), (1.0, 1.2, 2.35), 0.09, 0.09, black, 8)]
    parts += [rod((0, -4.95, 8.35), (0, -4.95, 2.6), 0.02, 0.02, black, 4), drum((0, -4.95, 1.75), 0.34, 0.34, 0.85, wood, 12), rod((0, 1.4, 5.0), (0, 1.2, 3.0), 0.02, 0.02, black, 4)]
    collide('pier_crane', 0, 0.4, 0, 2.6, 4.4, 4.5)
    finish('pier_crane', parts)


def dead_city():
    """Orrimund: pale stone, no roofs, and lamps that nobody ever lit."""
    pale, iron = city(), material('LampIron', (0.05, 0.05, 0.055), 0.6, 0.6)
    rng = random.Random(5)
    rubble = lambda n, w, d, y=0: [boulder((rng.uniform(-w, w), y + rng.uniform(-d, d), 0.05), (rng.uniform(0.3, 0.85), rng.uniform(0.3, 0.7), rng.uniform(0.2, 0.5)), i + n, 1, 0.25, pale) for i in range(n)]
    parts = [mass((-3.2, 0, -0.8), (1.9, 1.7, 7.0), pale, taper=0.94), mass((3.2, 0, -0.8), (1.9, 1.7, 5.6), pale, taper=0.95), mass((-3.2, 0, 6.2), (2.2, 2.0, 0.36), pale), mass((3.2, 0, 4.8), (2.1, 1.9, 0.30), pale)]
    parts += [mass((-3.0 + 3.0 * (1 - math.cos(a)), 0, 6.4 + 2.6 * math.sin(a)), (0.95, 1.5, 0.95), pale, taper=0.95) for a in (0.1, 0.42, 0.74, 1.06, 1.38)] + rubble(7, 3.6, 2.4)
    for s, h in ((-1, 6.5), (1, 5)):
        collide('city_arch', s * 3.2, 0, 0, 1.9, 1.7, h)
    finish('city_arch', parts)

    # Courses of great blocks, each laid across the joints of the last, broken off along a slope, with a doorway and windows.
    parts = []
    for course in range(15):
        for i in range(12):
            a = (i + 0.5 * (course % 2)) * math.pi / 6
            top = 4.2 + 6.6 * (0.5 + 0.5 * math.sin(a + 0.6)) + 0.9 * math.sin(a * 5)
            z = -0.8 + course * 0.8
            door, slit = abs(a - 1.5 * math.pi) < 0.36 and z < 2.2, abs((a % (math.pi / 2)) - 0.55) < 0.2 and course in (6, 7)
            if z > top or door or slit:
                continue
            r = 3.2 - course * 0.022 + rng.uniform(-0.05, 0.05)
            parts.append(mass((math.cos(a) * r, math.sin(a) * r, z), (0.72, 1.70, 0.78), pale, math.degrees(a) + rng.uniform(-1.5, 1.5)))
    for i in range(16):
        a = i * math.pi / 8
        if i == 12:
            continue
        collide('city_tower', math.cos(a) * 3.2, math.sin(a) * 3.2, 0, 0.7, 1.3, 5, math.degrees(a))
    finish('city_tower', parts + rubble(8, 5, 5))

    parts = [mass((0, 0, -0.5), (11.6, 2.2, 0.85), pale), mass((0, 0, 0.35), (11.0, 1.7, 0.22), pale)]
    for i, h in enumerate((4.6, 4.6, 4.6, 2.1, 3.2)):
        x = -4.6 + i * 2.3
        parts += [drum((x, 0, 0.57), 0.52, 0.42, h, pale, 14), mass((x, 0, 0.5), (1.25, 1.25, 0.24), pale)]
        parts += [mass((x, 0, 0.57 + h), (1.2, 1.2, 0.3), pale)] if h > 4 else []
        collide('colonnade', x, 0, 0, 1.2, 1.2, h)
    parts += [mass((-2.3, 0, 5.47), (6.0, 1.15, 0.8), pale)] + moved([drum((0, 0, 0), 0.46, 0.42, 2.4, pale, 14)], (2.9, -2.0, 0.45), 30, 90) + rubble(5, 5, 1.8, -1.6)
    finish('colonnade', parts)

    parts = [drum((0, 0, -0.4), 0.42, 0.34, 0.75, pale, 8), drum((0, 0, 0.35), 0.17, 0.12, 3.0, pale, 8), mass((0, 0, 3.3), (0.5, 0.5, 0.12), pale)]
    parts += [rod((s * 0.17, t * 0.17, 3.4), (s * 0.13, t * 0.13, 3.95), 0.018, 0.018, iron, 4) for s in (-1, 1) for t in (-1, 1)] + [drum((0, 0, 3.95), 0.27, 0.03, 0.26, iron, 4)]
    collide('cold_lamp', 0, 0, 0, 0.6, 0.6, 3.5)
    finish('cold_lamp', parts)

    # The Last Lamp: the end of the road, or the start of it.
    parts = [drum((0, 0, -0.6 + i * 0.42), 4.2 - i * 0.62, 4.2 - i * 0.62, 0.84, pale, 8, smooth=False) for i in range(4)]
    parts += [drum((0, 0, 1.4), 1.25, 0.86, 14.6, pale, 12), mass((0, 0, 16.0), (2.9, 2.9, 0.4), pale), mass((0, 0, 16.4), (2.3, 2.3, 0.3), pale)]
    parts += [drum((0, 0, z), 1.12 - z * 0.022, 1.12 - z * 0.022, 0.22, iron, 12) for z in (5.0, 9.4, 13.4)]
    parts += [rod((s * 0.95, t * 0.95, 16.7), (s * 0.75, t * 0.75, 20.2), 0.07, 0.06, iron, 6) for s in (-1, 1) for t in (-1, 1)] + [ball((0, 0, 18.4), (0.62, 0.62, 1.0), material('LampGlow', (1, 0.55, 0.18), rough=1, glow=4), 16)]
    parts += moved([drum((0, 0, 20.2), 1.75, 0.10, 1.5, iron, 4)], (0, 0, 0), 45) + [rod((0, 0, 21.6), (0, 0, 22.7), 0.05, 0.02, iron, 6)]
    # A stair of iron pegs climbs round the column.
    parts += [rod((math.cos(i * 0.45) * 1.0, math.sin(i * 0.45) * 1.0, 2.6 + i * 0.33), (math.cos(i * 0.45) * 1.75, math.sin(i * 0.45) * 1.75, 2.6 + i * 0.33), 0.045, 0.045, iron, 5) for i in range(40)]
    collide('last_lamp', 0, 0, 0, 6.4, 6.4, 1.2)
    collide('last_lamp', 0, 0, 1, 2.2, 2.2, 14)
    finish('last_lamp', parts)


def hill():
    """The Evenlight: eleven globes on one iron stem, all at one height. Its flames are a second model, put up when it is lit."""
    iron, pale, oak = dark(), stone(), planks()
    glass = material('EvenGlass', (0.42, 0.50, 0.50), 0.0, 0.18)
    ring = [(math.cos(i / 11 * math.tau), math.sin(i / 11 * math.tau)) for i in range(11)]
    parts = [drum((0, 0, -0.5 + i * 0.38), 2.5 - i * 0.55, 2.42 - i * 0.55, 0.74, pale, 11, smooth=False) for i in range(3)]
    parts += [drum((0, 0, 0.9), 0.24, 0.13, 4.6, iron, 12), ball((0, 0, 2.6), (0.27, 0.27, 0.2), iron, 12), ball((0, 0, 5.6), (0.24, 0.24, 0.34), iron, 12)]
    for x, y in ring:
        # Each arm dips from the stem, then climbs to hold its globe from beneath.
        curve = [(0.10, 3.3), (0.55, 2.95), (1.10, 2.95), (1.58, 3.25), (1.75, 3.72)]
        parts += [rod((x * a, y * a, h), (x * b, y * b, k), 0.045, 0.040, iron, 6) for (a, h), (b, k) in zip(curve, curve[1:])]
        parts += [drum((x * 1.75, y * 1.75, 3.70), 0.10, 0.17, 0.09, iron, 10), drum((x * 1.75, y * 1.75, 4.24), 0.17, 0.03, 0.17, iron, 10)]
        parts += [rod((x * 1.75 + a * 0.15, y * 1.75 + b * 0.15, 3.78), (x * 1.75 + a * 0.15, y * 1.75 + b * 0.15, 4.25), 0.010, 0.010, iron, 4) for a, b in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        parts += [ball((x * 1.75, y * 1.75, 3.93), (0.055, 0.055, 0.15), glass, 8)]
    parts += [rod((ring[i][0] * 1.10, ring[i][1] * 1.10, 2.95), (ring[(i + 1) % 11][0] * 1.10, ring[(i + 1) % 11][1] * 1.10, 2.95), 0.022, 0.022, iron, 5) for i in range(11)]
    collide('evenlight', 0, 0, 0, 3.6, 3.6, 1.0)
    collide('evenlight', 0, 0, 1, 0.6, 0.6, 5)
    finish('evenlight', parts)
    finish('evenlight_fire', [ball((x * 1.75, y * 1.75, 3.99), (0.125, 0.125, 0.21), material('LampGlow', (1, 0.55, 0.18), rough=1, glow=4), 12) for x, y in ring])

    parts = [box((0, 0.02, 0.44), (0.74, 0.60, 0.08), oak), box((0, 0.29, 0.92), (0.70, 0.07, 0.86), oak), mass((0, 0.0, 0.05), (0.80, 0.62, 0.74), pale)]
    parts += [box((s * 0.36, 0.0, 0.66), (0.08, 0.54, 0.07), oak) for s in (-1, 1)] + [box((s * 0.36, -0.22, 0.53), (0.07, 0.07, 0.22), oak) for s in (-1, 1)]
    collide('light_seat', 0, 0.05, 0, 0.8, 0.7, 1.2)
    finish('light_seat', parts)


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    COLLIDERS.clear()
    downs()
    hills()
    piers()
    dead_city()
    hill()
    for image in bpy.data.images:
        if max(image.size) > 1024:
            image.scale(1024, 1024)
    export(os.path.join(OUT, 'east.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=80)
    with open(os.path.join(OUT, 'east.json'), 'w', encoding='utf8') as handle:
        json.dump(COLLIDERS, handle, separators=(',', ':'))
        handle.write('\n')
