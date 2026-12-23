"""Build what the Grey Summer left behind, sixty years on: a broken keep, field works, wrecks and graves, with the green coming back over them.

    npm run assets:ruins

Same helpers and output as build_world.py. Every design is our own. Fronts face -Y, which becomes +Z in the game.
"""
import json
import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_world import (COLLIDERS, OUT, ball, bark, boulder, box, branch, cards, collide, drum, export, finish, leaf_material, mass, material,  # noqa: E402
                         planks, rod, stone)
from build_country import moved  # noqa: E402
from build_east import speckled  # noqa: E402


def old():
    return speckled('GreyTimber', (0.235, 0.215, 0.185), 81, 9)


def char():
    return speckled('CharredTimber', (0.040, 0.034, 0.030), 82, 7)


def rust():
    return speckled('RustedIron', (0.20, 0.085, 0.040), 83, 1, 0.8)


def ivy():
    return leaf_material('IvyLeaf', (0.055, 0.125, 0.035))


def creeper(points, count, size, seed):
    """Leaves in a mat over a face. `points` are (corner, along, up, out)."""
    rng, items = random.Random(seed), []
    corner, along, up, out = map(Vector, points)
    for _ in range(count):
        u, v = rng.random(), rng.random() ** 1.6
        at = corner + along * u + up * v * (0.55 + 0.45 * math.sin(u * 7 + seed)) + out * rng.uniform(0.02, 0.14)
        facing = (out + Vector((rng.uniform(-.5, .5), rng.uniform(-.5, .5), rng.uniform(-.2, .6)))).normalized()
        items.append((at, size * rng.uniform(0.7, 1.3), facing.to_track_quat('-Y', 'Z').to_matrix() @ Matrix.Rotation(rng.uniform(-3, 3), 3, 'Y')))
    return cards(items, ivy(), corner + along / 2 - out * 3)


def broken(x0, x1, y, high, low, wall, rng, thick=0.9, step=0.85):
    """A wall whose top has come down in lumps, tallest at x0."""
    n, parts = max(2, round(abs(x1 - x0) / step)), []
    for i in range(n):
        t = (i + 0.5) / n
        h = high + (low - high) * t + rng.uniform(-0.35, 0.35)
        parts.append(mass((x0 + (x1 - x0) * t, y, -0.5), (abs(x1 - x0) / n + 0.01, thick, max(0.5, h) + 0.5), wall))
    return parts


def rubble(rng, count, spread, size, at=(0, 0)):
    out = []
    for _ in range(count):
        a, r, s = rng.random() * 6.3, spread * math.sqrt(rng.random()), size * rng.uniform(0.5, 1.2)
        out += moved([mass((0, 0, -s * 0.3), (s, s * rng.uniform(0.6, 1), s * rng.uniform(0.5, 0.8)), stone(), 0)], (at[0] + math.cos(a) * r, at[1] + math.sin(a) * r, 0), rng.uniform(0, 360), rng.uniform(-22, 22), 'X')
    return out


def fallen_keep():
    """Wexcombe Keep: a round tower with its side out, a gate that still stands, and two walls that mostly do not."""
    rng, wall, parts = random.Random(7), stone(), []
    for i in range(26):  # the tower, in upright staves, with a bite out of the south-east
        a = math.tau * i / 26
        gone = max(0, math.cos(a + 0.9))
        h = 8.6 - 6.9 * gone ** 0.8 + rng.uniform(-0.5, 0.5)
        parts += moved([mass((0, 0, -0.6), (1.10, 1.05, h + 0.6), wall)], (math.cos(a) * 4.2 - 6, math.sin(a) * 4.2 + 5, 0), math.degrees(a) + 90)
        if gone < 0.75:
            collide('fallen_keep', math.cos(a) * 4.2 - 6, math.sin(a) * 4.2 + 5, 0, 1.15, 1.15, h)
    for z, back in ((3.1, 0.2), (5.9, -0.2)):  # stubs of two floors
        for k in range(5):
            x = -8.6 + k * 1.1
            parts.append(rod((x, 8.6, z), (x + rng.uniform(-.1, .1), 6.6 + back + rng.uniform(-1.2, 1.2), z - rng.uniform(0, .25)), 0.13, 0.11, old(), 6))
    # The gate, which looks south, with half its arch.
    for s in (-1, 1):
        parts.append(mass((s * 2.0 + 3, -7, -0.5), (1.3, 1.5, 4.6 if s < 0 else 5.6), wall))
        collide('fallen_keep', s * 2.0 + 3, -7, 0, 1.3, 1.5, 4.4)
    for k in range(5):
        a = math.pi * (0.06 + k * 0.105)
        parts += moved([mass((0, 0, -0.32), (0.62, 1.3, 0.64), wall)], (3 + math.cos(a) * 1.75, -7, 3.6 + math.sin(a) * 1.75), 0, -math.degrees(a) + 90, 'Y')
    parts += broken(3 + 2.7, 11, -7, 4.2, 0.7, wall, rng) + broken(0.3, -8.5, -7, 3.6, 1.2, wall, rng)
    parts += moved(broken(-6.6, 6.4, 0, 3.8, 1.3, wall, rng), (10.8, 0, 0), 90) + moved(broken(-6.2, 0.6, 0, 1.6, 3.9, wall, rng), (-9.3, 0, 0), 90)
    collide('fallen_keep', 7.0, -7, 0, 2.6, 0.9, 3)
    collide('fallen_keep', 9.6, -7, 0, 2.6, 0.9, 1.2)
    collide('fallen_keep', -4, -7, 0, 8.6, 0.9, 2)
    collide('fallen_keep', 10.8, 0, 0, 0.9, 13, 2.2)
    collide('fallen_keep', -9.3, -2.9, 0, 0.9, 6.8, 2.2)
    parts += rubble(rng, 26, 3.6, 0.75, (-2.2, 1.4)) + rubble(rng, 12, 2.4, 0.6, (9, -4.5)) + rubble(rng, 8, 1.6, 0.5, (3, -9.4))
    parts += [creeper(((-9.6, 0.9, 0), (4.4, -0.6, 0), (0, 0, 5.2), (0, -1, 0)), 120, 0.55, 3), creeper(((-8.4, -7.5, 0), (7.6, 0, 0), (0, 0, 2.6), (0, -1, 0)), 120, 0.5, 5), creeper(((5.8, -7.5, 0), (4.6, 0, 0), (0, 0, 2.8), (0, -1, 0)), 70, 0.5, 8)]
    # What the wind has left of a banner.
    parts += [rod((4.9, -7.0, 5.0), (5.2, -7.3, 7.4), 0.05, 0.035, old(), 6), box((5.55, -7.27, 6.7), (0.72, 0.02, 0.9), speckled('FadedBanner', (0.26, 0.25, 0.22), 84, 5))]
    finish('fallen_keep', parts)


def broken_wall():
    rng = random.Random(12)
    parts = broken(-2.7, 2.7, 0, 2.5, 0.5, stone(), rng, 0.75, 0.6) + rubble(rng, 10, 1.6, 0.42, (1.4, -0.9)) + [creeper(((-2.6, -0.4, 0), (3.6, 0, 0), (0, 0, 2.1), (0, -1, 0)), 60, 0.42, 2)]
    collide('broken_wall', -0.9, 0, 0, 3.6, 0.9, 2)
    finish('broken_wall', parts)


def stake_row():
    """Sharpened stakes in a bank, leaning out, some gone."""
    rng, wood, parts = random.Random(3), old(), [boulder((0, 0.15, -0.12), (3.1, 0.85, 0.42), 4, 3, 0.2, speckled('OldBank', (0.13, 0.125, 0.060), 85, 1))]
    for i in range(12):
        x = -2.6 + i * 0.47 + rng.uniform(-.08, .08)
        if i in (4, 9):
            continue
        long = rng.uniform(0.6, 1.0) if i in (3, 7) else rng.uniform(1.5, 1.9)
        base, tip = Vector((x, 0.1, 0.1)), Vector((x + rng.uniform(-.15, .15), 0.1 - long * 0.72, 0.1 + long * 0.80))
        parts += [rod(base, base.lerp(tip, 0.84), 0.075, 0.070, wood, 7), rod(base.lerp(tip, 0.84), tip, 0.070, 0.006, wood, 7)]
    collide('stake_row', 0, -0.2, 0, 5.6, 1.1, 1.0)
    finish('stake_row', parts)


def wheel(r, wood, spokes=8, missing=()):
    ring = [Vector((0, math.cos(math.tau * k / 18) * r, math.sin(math.tau * k / 18) * r)) for k in range(19)]
    return [rod(a, b, 0.05, 0.05, wood, 6) for a, b in zip(ring, ring[1:])] + [rod((0, 0, 0), (0, math.cos(math.tau * k / spokes) * r, math.sin(math.tau * k / spokes) * r), 0.032, 0.028, wood, 5) for k in range(spokes) if k not in missing] + [rod((-0.1, 0, 0), (0.1, 0, 0), 0.085, 0.085, wood, 8)]


def burnt_wagon():
    rng, wood = random.Random(5), char()
    parts = moved([mass((0, 0, 0), (1.55, 3.1, 0.10), wood, scale=0.5)] + [rod((s * 0.72, y, 0.05), (s * 0.80 + rng.uniform(-.1, .1), y, rng.uniform(0.45, 1.25)), 0.045, 0.02, wood, 6) for s in (-1, 1) for y in (-1.3, -0.5, 0.3, 1.2)], (0, 0, 0.52), 0, 14, 'Y')
    parts += moved(wheel(0.6, wood, 8, (2, 5)), (-0.98, 0.9, 0.55), 0, 8, 'Y') + moved(wheel(0.6, wood), (-0.98, -1.0, 0.58)) + moved(wheel(0.6, wood, 8, (1,)), (1.75, 0.4, 0.06), 30, 87, 'Y')
    parts += [rod((0.2, -1.5, 0.45), (0.7, -3.4, 0.06), 0.06, 0.05, wood, 6), ball((0, 0.1, -0.05), (1.7, 2.1, 0.10), speckled('OldAsh', (0.085, 0.080, 0.072), 86, 1), 14)]
    parts += [mass((rng.uniform(-1.8, 1.8), rng.uniform(-2, 2), 0), (0.14, rng.uniform(0.5, 1.2), 0.07), wood, rng.uniform(0, 180)) for _ in range(7)]
    collide('burnt_wagon', 0, 0, 0, 2.0, 3.2, 1.0)
    finish('burnt_wagon', parts)


def bolt_thrower():
    """A great crossbow on a post frame, with its string gone and one arm snapped."""
    wood, iron = old(), rust()
    parts = [rod((s * 0.75, 0.9, 0), (0, 0.1, 1.15), 0.09, 0.08, wood, 7) for s in (-1, 1)] + [rod((0, -1.0, 0), (0, 0.1, 1.15), 0.09, 0.08, wood, 7), rod((-0.55, 0.68, 0.32), (0.55, 0.68, 0.32), 0.05, 0.05, wood, 6)]
    parts += moved([mass((0, 0.2, 0), (0.26, 2.9, 0.22), wood, scale=0.5), mass((0, 0.2, 0.22), (0.10, 2.7, 0.03), iron), rod((-0.22, 1.35, 0.12), (0.22, 1.35, 0.12), 0.10, 0.10, wood, 9)] + [rod((s * 0.22, 1.35, 0.12), (s * 0.24, 1.35 + 0.38, 0.32), 0.025, 0.02, iron, 5) for s in (-1, 1)], (0, 0, 1.12), 0, -9, 'X')
    parts += [rod((0.05, -1.05, 1.40), (0.85, -0.90, 1.42), 0.085, 0.060, wood, 7), rod((0.85, -0.90, 1.42), (1.45, -0.50, 1.44), 0.060, 0.030, wood, 7), rod((-0.05, -1.05, 1.40), (-0.50, -0.98, 1.36), 0.085, 0.055, wood, 7), rod((-0.9, -1.3, 0.04), (-1.6, -0.7, 0.05), 0.05, 0.03, wood, 6)]
    parts += [rod((0.7 + k * 0.16, 0.2, 0.04), (0.9 + k * 0.13, 1.7, 0.05), 0.022, 0.022, wood, 5) for k in range(3)]
    collide('bolt_thrower', 0, 0.1, 0, 1.4, 2.4, 1.5)
    finish('bolt_thrower', parts)


def helm(at, turn, lean):
    iron = rust()
    return moved([ball((0, 0, 0.02), (0.125, 0.145, 0.13), iron, 14), drum((0, 0, -0.09), 0.185, 0.145, 0.05, iron, 16), rod((0, -0.145, 0.0), (0, -0.150, -0.10), 0.016, 0.012, iron, 5)], at, turn, lean, 'X')


def helm_posts():
    """Soldiers buried where they stood, each under a spear with the helmet still on it."""
    rng, wood, parts = random.Random(9), old(), []
    for x, y in ((-1.7, 0.1), (-0.55, -0.15), (0.6, 0.2), (1.75, -0.05)):
        tilt, tall = Vector((rng.uniform(-.16, .16), rng.uniform(-.10, .10), 0)), rng.uniform(1.25, 1.5)
        top = Vector((x, y, tall)) + tilt
        parts += [boulder((x, y - 0.75, -0.06), (0.36, 0.85, 0.24), round(x * 9), 3, 0.18, speckled('OldBank', (0.13, 0.125, 0.060), 85, 1)), rod((x, y, -0.2), top, 0.026, 0.022, wood, 6), rod(top, top + tilt * 0.12 + Vector((0, 0, 0.24)), 0.028, 0.003, rust(), 6), *helm(top - Vector((0, 0, 0.05)), rng.uniform(-40, 40), rng.uniform(-8, 18))]
    collide('helm_posts', 0, 0, 0, 4.0, 0.4, 1.2)
    finish('helm_posts', parts)


def summer_stone():
    """A tall slab cut with rows of short strokes: one for each who stood here."""
    grey, dark, rng = speckled('SummerStone', (0.30, 0.31, 0.30), 87, 1), material('CutStone', (0.045, 0.045, 0.045), rough=1), random.Random(2)
    parts = [mass((0, 0, -0.4), (1.15, 0.36, 2.9), grey, taper=0.86, scale=0.5), mass((0, 0, -0.2), (1.9, 1.0, 0.42), stone(), 3)]
    for row in range(9):
        for k in range(9):
            if rng.random() < 0.9:
                parts.append(box((-0.40 + k * 0.10, -0.166 + row * 0.0015, 0.62 + row * 0.175), (0.014, 0.03, 0.115), dark))
    parts += [creeper(((-0.6, -0.2, 0), (0.7, 0, 0), (0, 0, 1.1), (0, -1, 0)), 16, 0.26, 4), rod((0.55, -0.42, 0.22), (0.62, -0.40, 0.34), 0.045, 0.055, material('ClayCup', (0.30, 0.15, 0.09), rough=1), 9)]
    collide('summer_stone', 0, 0, 0, 1.5, 0.8, 2.3)
    finish('summer_stone', parts)


# --- green things ---------------------------------------------------------------------------------

def greens():
    rng, wood = random.Random(23), bark()
    # A stump taken by ivy.
    parts = [rod((0, 0, -0.3), (0.05, 0, 0.95), 0.46, 0.36, wood, 12)] + [branch([(math.cos(a) * 0.3, math.sin(a) * 0.3, 0.32), (math.cos(a) * 0.75, math.sin(a) * 0.75, 0.05), (math.cos(a) * 1.25, math.sin(a) * 1.25, -0.2)], [0.17, 0.11, 0.03], wood, 6) for a in (0.4, 1.7, 2.9, 4.2, 5.4)]
    items = []
    for k in range(64):
        a, z = k * 2.4, rng.uniform(0.02, 1.05)
        r = 0.50 - 0.08 * z + (0.35 * (1 - z / 0.4) if z < 0.4 else 0)
        items.append(((math.cos(a) * r, math.sin(a) * r, z), rng.uniform(0.24, 0.42), Matrix.Rotation(a + math.pi / 2, 3, 'Z') @ Matrix.Rotation(rng.uniform(-.5, .3), 3, 'X') @ Matrix.Rotation(rng.uniform(-3, 3), 3, 'Y')))
    collide('ivy_stump', 0, 0, 0, 0.9, 0.9, 0.9)
    finish('ivy_stump', [cards(items, ivy(), (0, 0, 0.2))] + parts)  # leaves first: the first part's texture layer is the one kept
    # Bramble: arching canes, leaves and fruit.
    cane, fruit, items, parts = material('BrambleCane', (0.16, 0.055, 0.050), rough=0.9), material('Blackberry', (0.028, 0.010, 0.030), rough=0.35), [], []
    for k in range(13):
        a, long, high = k * 2.4 + rng.uniform(-.3, .3), rng.uniform(0.9, 1.6), rng.uniform(0.5, 0.95)
        out = Vector((math.cos(a), math.sin(a), 0))
        line = [out * long * t + Vector((0, 0, high * 4 * t * (1 - t * 0.93) * 0.95)) for t in (0.04, 0.28, 0.52, 0.76, 1.0)]
        parts.append(branch(line, [0.016, 0.014, 0.011, 0.008, 0.004], cane, 4))
        for at in line[1:]:
            items += [(at + Vector((rng.uniform(-.12, .12), rng.uniform(-.12, .12), rng.uniform(-.05, .1))), rng.uniform(0.32, 0.50), Matrix.Rotation(rng.uniform(0, 6), 3, 'Z') @ Matrix.Rotation(rng.uniform(-1, 1), 3, 'X')) for _ in range(2)]
            if rng.random() < 0.5:
                parts.append(ball(at + Vector((0, 0, -0.05)), (0.022, 0.022, 0.026), fruit, 6))
    finish('bramble', [cards(items, leaf_material('BrambleLeaf', (0.085, 0.150, 0.045)), (0, 0, -0.4))] + parts)
    # Tall ferns in a crown.
    fern = leaf_material('TallFern', (0.075, 0.175, 0.045), 'frond')
    items = [((math.cos(a) * 0.42, math.sin(a) * 0.42, 0.50), 1.10 + 0.25 * (i % 3) / 2, Matrix.Rotation(a + math.pi / 2, 3, 'Z') @ Matrix.Rotation(-0.50 - 0.22 * (i % 3), 3, 'X')) for i, a in enumerate(i * 0.7 for i in range(12))]
    finish('tall_fern', [cards(items, fern, (0, 0, -0.8))])

    # Verge plants: a stalk, some leaf, and a head of its own kind.
    def stalks(name, count, tall, spread, leaf, head):
        green, parts, items = material(name + 'Stem', tuple(c * 0.8 for c in leaf), rough=1), [], []
        for _ in range(count):
            a, r, h = rng.random() * 6.3, math.sqrt(rng.random()) * spread, tall * rng.uniform(0.75, 1.15)
            foot = Vector((math.cos(a) * r, math.sin(a) * r, 0))
            top = foot + Vector((rng.uniform(-.1, .1) * h, rng.uniform(-.1, .1) * h, h))
            parts += [rod(foot, top, 0.009, 0.005, green, 4)] + head(foot, top, h)
            items += [(foot.lerp(top, t), h * 0.30, Matrix.Rotation(rng.uniform(0, 6), 3, 'Z') @ Matrix.Rotation(rng.uniform(0.4, 1.0), 3, 'X')) for t in (0.18, 0.42)]
        finish(name, [cards(items, leaf_material(name + 'Leaf', leaf), (0, 0, -0.5))] + parts)
    lace, seed = material('LacePetal', (0.78, 0.78, 0.70), rough=1), material('NettleTassel', (0.20, 0.22, 0.10), rough=1)
    trumpet, cup = material('LentPetal', (0.80, 0.62, 0.08), rough=0.9), material('LentCup', (0.78, 0.40, 0.02), rough=0.9)

    def umbel(foot, top, h):
        out = []
        for k in range(7):
            a, r = k * 2.4, 0.075 * math.sqrt(k + 0.5) / 1.6
            tip = top + Vector((math.cos(a) * r * 1.8, math.sin(a) * r * 1.8, 0.09))
            out += [rod(top, tip, 0.003, 0.003, seed, 3), drum(tip, 0.004, 0.038, 0.014, lace, 6)]
        return out

    def flower(foot, top, h):
        a = rng.uniform(0, 6.3)
        out = Vector((math.cos(a), math.sin(a), 0.1)).normalized()
        side, up = out.cross(Vector((0, 0, 1))).normalized(), Vector((0, 0, 1))
        petals = [rod(top, top + (side * math.cos(b) + up * math.sin(b)) * 0.062 + out * 0.012, 0.012, 0.016, trumpet, 4) for b in (k * math.tau / 6 for k in range(6))]
        return petals + [rod(top, top + out * 0.055, 0.016, 0.028, cup, 7)]
    stalks('cow_parsley', 7, 1.0, 0.40, (0.12, 0.22, 0.06), umbel)
    stalks('nettles', 15, 0.85, 0.50, (0.060, 0.135, 0.040), lambda foot, top, h: [rod(foot.lerp(top, t), foot.lerp(top, t) + Vector((math.cos(t * 40) * 0.09, math.sin(t * 40) * 0.09, -0.05)), 0.007, 0.004, seed, 3) for t in (0.6, 0.75, 0.9)])
    stalks('lent_lilies', 13, 0.36, 0.42, (0.10, 0.22, 0.10), flower)


BUILD = [fallen_keep, broken_wall, stake_row, burnt_wagon, bolt_thrower, helm_posts, summer_stone, greens]

if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    COLLIDERS.clear()
    for make in BUILD:
        make()
    for image in bpy.data.images:
        if max(image.size) > 1024:
            image.scale(1024, 1024)
    export(os.path.join(OUT, 'ruins.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=80)
    with open(os.path.join(OUT, 'ruins.json'), 'w', encoding='utf8') as handle:
        json.dump(COLLIDERS, handle, separators=(',', ':'))
        handle.write('\n')
