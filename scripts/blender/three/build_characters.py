"""Build the Three.js characters and their shared animation clips.

    npm run assets:characters

Bodies are Quaternius' CC0 "Modular Character Outfits - Fantasy". Heads, armour,
weapons and every animation are authored here, to docs/LORE_BIBLE.md.
"""

import json
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
OUT = os.path.join(ROOT, 'public', 'assets', 'characters')
sys.path.insert(0, HERE)
import poser  # noqa: E402
from pack import pack  # noqa: E402

SKIN, FAIR = (0.62, 0.38, 0.25), (0.74, 0.55, 0.45)
GOBLIN, TROLL = (0.07, 0.19, 0.18), (0.34, 0.33, 0.30)
STEEL, IRON = (0.62, 0.66, 0.72), (0.30, 0.31, 0.33)
LEATHER, WOOD = (0.16, 0.08, 0.04), (0.24, 0.13, 0.06)
HAIR, BLACK = (0.10, 0.05, 0.03), (0.015, 0.013, 0.016)
CRYDEE_BROWN, GOLD = (0.17, 0.085, 0.035), (0.80, 0.52, 0.12)
LINEN, RESIN = (0.62, 0.55, 0.42), (0.42, 0.22, 0.08)
SHINZAWAI, CREST = (0.015, 0.055, 0.21), (0.60, 0.52, 0.36)

# Every choice here follows docs/LORE_BIBLE.md. `cloth` and `skin` multiply the
# outfit textures. Tsurani characters must use no metal material at all.
CHARACTERS = {
    'hero': dict(body='Male_Peasant', tris=7000, head='soldier', weapon='sword', kit=('mail', 'tabard', 'shield'),
                 cloth=(0.62, 0.55, 0.50)),
    'guard': dict(body='Male_Peasant', tris=6000, head='kettle_hat', weapon='spear', kit=('mail', 'tabard'),
                  cloth=(0.62, 0.55, 0.50)),
    'villager': dict(body='Male_Peasant', tris=6000, head='townsman', cloth=(0.85, 0.75, 0.62)),
    'goodwife': dict(body='Female_Peasant', tris=6000, head='veiled', kit=('gown',), cloth=(0.80, 0.62, 0.55)),
    'forester': dict(body='Male_Ranger', tris=9000, head='townsman', weapon='bow'),
    'moredhel': dict(body='Male_Ranger', tris=9000, head='moredhel', weapon='bow', cloth=(0.55, 0.42, 0.62)),
    'tsurani': dict(body='Male_Peasant', tris=5000, head='tsurani', weapon='broadsword', kit=('lacquer',),
                    cloth=(0.42, 0.38, 0.36), crest=0.10),
    'strike_leader': dict(body='Male_Peasant', tris=5500, head='tsurani', weapon='broadsword', kit=('lacquer',),
                          cloth=(0.42, 0.38, 0.36), crest=0.24),
}


def material(name, color, metal=0.0, rough=0.7, glow=0.0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    node = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    node.inputs['Base Color'].default_value = (*color, 1)
    node.inputs['Metallic'].default_value = metal
    node.inputs['Roughness'].default_value = rough
    if glow:
        node.inputs['Emission Color'].default_value = (*color, 1)
        node.inputs['Emission Strength'].default_value = glow
    return mat


def solid(name, build, mat, matrix=None, smooth=True):
    """Make an object from a bmesh-building callback."""
    bm = bmesh.new()
    build(bm)
    if matrix:
        bm.transform(matrix)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    for poly in mesh.polygons:
        poly.use_smooth = smooth
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def ball(at, size, mat, segments=14, shape=None):
    def build(bm):
        bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=max(6, segments * 2 // 3), radius=1)
        for v in bm.verts:
            if shape:
                shape(v.co)
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(at)
    return solid('ball', build, mat)


def box(at, size, mat, taper=1.0, turn=None):
    def build(bm):
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            k = taper if v.co.z > 0 else 1
            v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, v.co.z * size[2]))
        bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(size) * 0.18, segments=1, affect='EDGES')
        bm.transform(Matrix.Translation(at) @ (turn or Matrix.Identity(4)))
    return solid('box', build, mat, smooth=False)


def rod(a, b, r1, r2, mat, sides=10):
    a, b = Vector(a), Vector(b)
    def build(bm):
        bmesh.ops.create_cone(bm, cap_ends=True, segments=sides, radius1=r1, radius2=max(r2, 0.0005), depth=(b - a).length)
        bm.transform(Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4())
    return solid('rod', build, mat, smooth=sides > 6)


# --- heads: modelled around the Head joint at z=1.60, facing -Y ---------------

def base_head(skin):
    def jaw(co):
        if co.z < 0:
            co.x *= 1 + co.z * 0.34
            co.y = co.y * (1 + co.z * 0.10) - 0.10 * -co.z
        if co.y < -0.55:
            co.y = -0.55 + (co.y + 0.55) * 0.55
    parts = [ball((0, 0.0, 1.725), (0.083, 0.104, 0.122), skin, 20, jaw)]
    parts.append(rod((0, 0.02, 1.50), (0, 0.01, 1.66), 0.056, 0.050, skin, 12))
    parts.append(box((0, -0.098, 1.712), (0.022, 0.034, 0.044), skin, 0.55))
    for s in (-1, 1):
        parts.append(ball((s * 0.083, 0.012, 1.722), (0.012, 0.022, 0.030), skin, 8))
    return parts


def eyes(color, glow=0.0):
    mat = material(f'Eye_{glow}', color, rough=0.2, glow=glow)
    return [ball((s * 0.032, -0.079, 1.737), (0.013, 0.010, 0.008 if not glow else 0.010), mat, 8) for s in (-1, 1)]


def brows(color):
    return [box((side * 0.034, -0.090, 1.757), (0.036, 0.014, 0.010), color, turn=Matrix.Rotation(side * -0.15, 4, 'Y'))
            for side in (-1, 1)]


def clip_low(limit):
    def shape(co):
        co.z = max(co.z, limit)
    return shape


def clip_high(limit):
    def shape(co):
        co.z = min(co.z, limit)
    return shape


def bearded(skin, hair):
    return base_head(skin) + eyes((0.02, 0.04, 0.06)) + brows(hair) + [
        ball((0, -0.026, 1.656), (0.069, 0.078, 0.056), hair, 14, clip_high(0.35))]


def head_soldier(cfg):
    skin, hair = material('Skin', SKIN, rough=0.6), material('Hair', HAIR, rough=0.9)
    return bearded(skin, hair) + [ball((0, 0.020, 1.768), (0.090, 0.102, 0.098), hair, 14)]


def head_kettle_hat(cfg):
    """An open iron hat with a broad sloping brim over a mail coif."""
    parts = bearded(material('Skin', SKIN, rough=0.6), material('Hair', HAIR, rough=0.9))
    iron = material('Iron', IRON, 0.9, 0.42)
    parts.append(ball((0, 0.026, 1.700), (0.098, 0.094, 0.150), mail_material(), 16))
    parts.append(ball((0, 0.004, 1.785), (0.105, 0.122, 0.095), iron, 16, clip_low(0)))
    parts.append(rod((0, 0.004, 1.758), (0, 0.004, 1.792), 0.178, 0.112, iron, 20))
    return parts


def head_townsman(cfg):
    """A wool hood pushed back on the crown."""
    parts = bearded(material('Skin', SKIN, rough=0.6), material('Hair', HAIR, rough=0.9))
    wool = material('Wool', (0.20, 0.13, 0.07), rough=1)
    parts.append(ball((0, 0.030, 1.775), (0.096, 0.108, 0.094), wool, 14))
    return parts


def head_veiled(cfg):
    """Linen veil and wimple."""
    parts = base_head(material('FairSkin', FAIR, rough=0.6)) + eyes((0.02, 0.04, 0.06))
    linen = material('Linen', LINEN, rough=1)
    parts.append(ball((0, 0.056, 1.748), (0.106, 0.100, 0.124), linen, 16))
    parts.append(rod((0, 0.045, 1.49), (0, 0.030, 1.68), 0.098, 0.070, linen, 14))
    return parts


def head_moredhel(cfg):
    """An elf like any other: fair, fine-boned, dark hair. Not a drow."""
    skin, hair = material('FairSkin', FAIR, rough=0.5), material('BlackHair', BLACK, rough=0.5)
    parts = base_head(skin) + eyes((0.06, 0.09, 0.12)) + brows(hair)
    for side in (-1, 1):
        parts.append(rod((side * 0.076, 0.004, 1.715), (side * 0.104, 0.034, 1.812), 0.018, 0.001, skin, 6))
        parts.append(rod((side * 0.074, -0.010, 1.77), (side * 0.082, -0.030, 1.56), 0.022, 0.010, hair, 6))
    parts.append(ball((0, 0.026, 1.768), (0.089, 0.104, 0.094), hair, 14))
    for part in parts:
        part.data.transform(Matrix.Diagonal((0.93, 1, 1, 1)))
    return parts


def head_tsurani(cfg):
    """Lacquered hide helm: bowl, flared neck guard, cheek pieces and a crest."""
    parts = base_head(material('TsuraniSkin', (0.60, 0.40, 0.24), rough=0.6)) + eyes((0.02, 0.015, 0.01)) + brows(material('BlackHair', BLACK, rough=0.8))
    lacquer, trim = material('Lacquer', SHINZAWAI, rough=0.22), material('DarkLacquer', (0.03, 0.025, 0.03), rough=0.25)
    parts.append(ball((0, 0.008, 1.772), (0.106, 0.124, 0.106), lacquer, 18, clip_low(0)))
    for i in range(3):
        z = 1.775 - i * 0.036
        parts.append(solid('neck', lame_ring(z, z - 0.044, 0.108 + i * 0.016, 0.130 + i * 0.016, 200, -20), lacquer if i % 2 else trim))
    parts.append(solid('peak', lame_ring(1.790, 1.768, 0.112, 0.160, 200, 340), trim))
    for side in (-1, 1):
        parts.append(box((side * 0.090, -0.030, 1.690), (0.014, 0.062, 0.105), lacquer, 0.8))
    height = cfg.get('crest', 0.1)
    plume = material('Crest', CREST, rough=1)

    def crest(bm):
        steps = 9
        rows = []
        for i in range(steps):
            a = math.radians(35 + i * 125 / (steps - 1))
            inner = Vector((0, 0.008 - math.cos(a) * 0.118, 1.772 + math.sin(a) * 0.100))
            outer = inner + Vector((0, -math.cos(a) * 0.5, math.sin(a))).normalized() * height
            rows.append([bm.verts.new(p + Vector((x, 0, 0))) for p, x in ((inner, -0.012), (outer, -0.006), (outer, 0.006), (inner, 0.012))])
        for r, q in zip(rows, rows[1:]):
            for i in range(3):
                bm.faces.new((r[i], r[i + 1], q[i + 1], q[i]))
        bm.faces.new(rows[0])
        bm.faces.new(rows[-1])
    parts.append(solid('crest', crest, plume, smooth=False))
    return parts


def lame_ring(z0, z1, r0, r1, start, stop, sides=16):
    """An open, flared band around the head. Angles from +X, counter-clockwise."""
    def build(bm):
        rows = []
        for i in range(sides + 1):
            a = math.radians(start + (stop - start) * i / sides)
            c, s = math.cos(a), math.sin(a) * 1.12
            rows.append([bm.verts.new((c * r, s * r + 0.008, z)) for r, z in ((r0, z0), (r1, z1))])
        for a, b in zip(rows, rows[1:]):
            bm.faces.new((a[0], b[0], b[1], a[1]))
    return build


# --- weapons: built along +Y from a grip at the origin, then fitted to the hand

def blade(length, width, thick, mat, start=0.10, tip=0.18):
    def build(bm):
        rings = [(start, width), (length - tip, width * 0.80), (length, 0.001)]
        loops = []
        for y, w in rings:
            loops.append([bm.verts.new(p) for p in ((-w, y, 0), (0, y, thick), (w, y, 0), (0, y, -thick))])
        for a, b in zip(loops, loops[1:]):
            for i in range(4):
                bm.faces.new((a[i], a[(i + 1) % 4], b[(i + 1) % 4], b[i]))
        bm.faces.new(loops[0])
    return solid('blade', build, mat, smooth=False)


def slab(outline, thick, mat):
    """A flat single-edged blade from an (x, y) outline."""
    def build(bm):
        for z in (-thick, thick):
            bm.faces.new([bm.verts.new((x, y, z)) for x, y in outline])
        bm.verts.ensure_lookup_table()
        n = len(outline)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((bm.verts[i], bm.verts[j], bm.verts[n + j], bm.verts[n + i]))
    return solid('slab', build, mat, smooth=False)


def weapon_sword():
    """Arming sword, c. 1300: straight cross, disc pommel."""
    steel, grip = material('Steel', STEEL, 0.9, 0.26), material('Leather', LEATHER, rough=0.85)
    wheel = [rod((0, -0.108, -0.009), (0, -0.108, 0.009), 0.0235, 0.0235, steel, 20), rod((0, -0.108, -0.0135), (0, -0.108, 0.0135), 0.013, 0.013, steel, 16)]
    for part in wheel:  # a flat wheel with a raised middle: smoothed over, it looks like a ball
        for poly in part.data.polygons:
            poly.use_smooth = False
    return [
        blade(0.92, 0.027, 0.006, steel),
        rod((0, -0.09, 0), (0, 0.09, 0), 0.015, 0.015, grip, 8),
        box((0, 0.096, 0), (0.20, 0.018, 0.016), steel),
        *wheel,
    ]


def weapon_spear():
    steel, wood = material('Steel', STEEL, 0.9, 0.26), material('Wood', WOOD, rough=0.9)
    return [rod((0, -0.85, 0), (0, 1.12, 0), 0.015, 0.014, wood, 7), blade(1.38, 0.030, 0.008, steel, 1.10, 0.20)]


def weapon_falchion():
    iron, grip = material('Iron', IRON, 0.9, 0.42), material('Leather', LEATHER, rough=0.85)
    return [slab([(-0.018, 0.08), (0.024, 0.09), (0.052, 0.50), (0.026, 0.66), (-0.020, 0.58)], 0.005, iron),
            box((0, 0.086, 0), (0.12, 0.016, 0.018), iron), rod((0, -0.09, 0), (0, 0.09, 0), 0.015, 0.015, grip, 8)]


def weapon_broadsword():
    """Tsurani: layers of hide pressed in resin. The banding is the lamination."""
    resin, dark = material('Resin', RESIN, rough=0.35), material('ResinDark', (0.16, 0.07, 0.03), rough=0.35)
    cord = material('Cord', SHINZAWAI, rough=0.9)
    outline = [(-0.026, 0.12), (0.026, 0.12), (0.040, 0.82), (0.022, 0.98), (-0.030, 0.88)]
    inner = [(-0.012, 0.13), (0.012, 0.13), (0.022, 0.80), (0.010, 0.90), (-0.014, 0.82)]
    return [slab(outline, 0.006, resin), slab(inner, 0.010, dark),
            rod((0, 0.105, 0), (0, 0.122, 0), 0.052, 0.052, dark, 12),
            rod((0, -0.17, 0), (0, 0.11, 0), 0.016, 0.016, cord, 8)]


def weapon_club():
    wood, iron = material('Wood', WOOD, rough=0.9), material('Iron', IRON, 0.9, 0.42)
    parts = [rod((0, -0.16, 0), (0, 0.45, 0), 0.022, 0.034, wood, 8), rod((0, 0.45, 0), (0, 0.95, 0), 0.034, 0.078, wood, 9),
             rod((0, 0.60, 0), (0, 0.64, 0), 0.056, 0.060, iron, 9), rod((0, 0.86, 0), (0, 0.90, 0), 0.078, 0.082, iron, 9)]
    for i in range(6):
        a = i * math.pi / 3
        d = Vector((math.cos(a), 0, math.sin(a)))
        parts.append(rod(d * 0.05 + Vector((0, 0.76, 0)), d * 0.13 + Vector((0, 0.77, 0)), 0.014, 0.001, iron, 4))
    return parts


def weapon_bow():
    wood, string = material('Wood', WOOD, rough=0.9), material('String', (0.8, 0.76, 0.62), rough=1)
    pts = [(-0.20 + 0.21 * math.cos(a * 1.05), 0.86 * math.sin(a * 1.15), 0) for a in (i / 6 - 1 for i in range(13))]
    # The belly faces +X in weapon space, which the hand turns towards the target.
    parts = [rod(pts[i], pts[i + 1], 0.017 - abs(i - 5.5) * 0.0018, 0.017 - abs(i + 1 - 5.5) * 0.0018, wood, 6) for i in range(12)]
    parts.append(rod(pts[0], pts[-1], 0.0025, 0.0025, string, 4))
    return parts


# --- garments: shells fitted around the body and skinned from it ---------------

def image_material(name, size, paint, rough, metal=0.0):
    """Material whose base colour is painted by `paint(u, v) -> rgb arrays`."""
    import numpy as np
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = material(name, (1, 1, 1), metal, rough)
    axis = (np.arange(size) + 0.5) / size
    u, v = np.meshgrid(axis, axis)
    pixels = np.ones((size, size, 4), dtype=np.float32)
    pixels[..., :3] = paint(np, u, v) ** (1 / 2.2)
    image = bpy.data.images.new(name, size, size)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = image
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    mat.node_tree.links.new(node.outputs['Color'], bsdf.inputs['Base Color'])
    return mat


def mail_material():
    """Rows of linked rings."""
    def paint(np, u, v):
        rows = np.floor(v * 32)
        x = (u * 32 + (rows % 2) * 0.5) % 1 - 0.5
        y = (v * 32) % 1 - 0.5
        ring = np.exp(-((np.hypot(x, y * 1.15) - 0.34) / 0.13) ** 2)
        return (0.05 + ring * 0.42)[..., None] * np.array([1.0, 1.02, 1.08])
    return image_material('Mail', 512, paint, 0.42, 0.55)


# Half of a displayed gull, wings raised. Mirrored about x = 0. Units: metres.
GULL = [(0, .115), (.012, .112), (.020, .098), (.016, .082), (.030, .070), (.070, .098), (.112, .148), (.150, .160),
        (.138, .120), (.128, .086), (.104, .058), (.078, .030), (.046, .008), (.026, -.020), (.022, -.060), (.040, -.105), (0, -.094)]


def tabard_material():
    """Brown field, gold gull on the breast, gold hem."""
    def paint(np, u, v):
        x, z = np.abs(u - 0.5) * 0.60, v * 1.20 + 0.40 - 1.26
        inside = np.zeros(x.shape, dtype=bool)
        for (x1, y1), (x2, y2) in zip(GULL, GULL[1:] + GULL[:1]):
            if y1 != y2:
                inside ^= ((y1 > z) != (y2 > z)) & (x < (x2 - x1) * (z - y1) / (y2 - y1) + x1)
        gold = inside | (np.abs(z + 0.74) < 0.012)
        weave = 0.92 + 0.08 * np.sin(u * 900) * np.sin(v * 1500)
        return np.where(gold[..., None], np.array(GOLD), np.array(CRYDEE_BROWN)) * weave[..., None]
    return image_material('Tabard', 1024, paint, 0.95)


TORSO = ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'neck_01')


class Tailor:
    """Measures a body once, then cuts garments to fit it."""

    def __init__(self, body, armature):
        from mathutils.kdtree import KDTree
        self.armature = armature
        self.woman = False
        self.arm = [armature.matrix_world @ armature.data.bones[b].head_local for b in ('upperarm_l', 'lowerarm_l')]
        self.joint = self.arm[0].x
        self.points, self.weights = [], []
        for obj in body:
            names = {g.index: g.name for g in obj.vertex_groups}
            for v in obj.data.vertices:
                w = {names[g.group]: g.weight for g in v.groups if g.weight > 0.01}
                if w:
                    self.points.append(obj.matrix_world @ v.co)
                    self.weights.append(w)
        self.tree = KDTree(len(self.points))
        for i, p in enumerate(self.points):
            self.tree.insert(p, i)
        self.tree.balance()
        self.torso = [p for p, w in zip(self.points, self.weights) if sum(w.get(b, 0) for b in TORSO) > 0.6]

    def girth(self, z, ease):
        """Half width, front depth and back depth of the torso at a height."""
        near = [p for p in self.torso if abs(p.z - max(z, 0.98)) < 0.045] or self.torso
        width = min(0.215, max(abs(p.x) for p in near))
        if self.woman and 1.14 < z < 1.44:
            ease += 0.016
        return width + ease, max(0.03 - min(p.y for p in near), 0.06) + ease, max(max(p.y for p in near) - 0.03, 0.06) + ease

    def skin(self, obj, limb=None):
        """Weight a garment from the nearest body, or to the legs below the hip."""
        groups = {}
        def give(index, bone, weight):
            if weight > 0.01:
                (groups.get(bone) or groups.setdefault(bone, obj.vertex_groups.new(name=bone))).add([index], weight, 'REPLACE')
        for v in obj.data.vertices:
            if limb is None and v.co.z < 0.98:
                # The cloth over a thigh goes with it, or a lifted knee comes through. A long hem swings less.
                swing = min(1, (0.98 - v.co.z) / 0.24) * (0.84 - 0.30 * max(0, min(1, (0.62 - v.co.z) / 0.40)))
                left = max(0, min(1, v.co.x / 0.14 + 0.5))
                left = left * left * (3 - 2 * left)
                give(v.index, 'pelvis', 1 - swing)
                give(v.index, 'thigh_l', swing * left)
                give(v.index, 'thigh_r', swing * (1 - left))
                continue
            total = {}
            for _, i, d in self.tree.find_n(v.co, 10):
                for bone, w in self.weights[i].items():
                    if (bone in TORSO) if limb is None else bone.endswith(limb):
                        total[bone] = total.get(bone, 0) + w / (d + 0.01)
            if limb and abs(v.co.x) < self.joint + 0.12:
                # Turn the shoulder over its whole width, so a lowered arm rounds instead of folding.
                turn = max(0, min(1, (abs(v.co.x) - self.joint + 0.035) / 0.07))
                turn = turn * turn * (3 - 2 * turn)
                total = {f'upperarm{limb}': turn, f'clavicle{limb}': 1 - turn}
            total = total or {'spine_03': 1}
            scale = sum(total.values())
            for bone, w in total.items():
                give(v.index, bone, w / scale)
        obj.modifiers.new('Armature', 'ARMATURE').object = self.armature
        obj.parent = self.armature
        return obj

    def shell(self, name, rings, mat, gap=None, uv='wrap', sides=28):
        """Loft rings of (z, ease, flare) around the torso. `gap(angle, z)` cuts holes."""
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new()
        rows = []
        for z, ease, flare in rings:
            w, front, back = self.girth(z, ease)
            row = []
            for i in range(sides):
                a = 2 * math.pi * i / sides
                c, s = math.cos(a), math.sin(a)
                k = (abs(c) ** 2.5 + abs(s) ** 2.5) ** (-1 / 2.5)
                row.append(bm.verts.new((c * k * w * flare, 0.03 + s * k * (back if s > 0 else front) * flare, z)))
            rows.append(row)
        for r, (a, b) in enumerate(zip(rows, rows[1:])):
            for i in range(sides):
                j = (i + 1) % sides
                if gap and gap(360 * (i + 0.5) / sides, (rings[r][0] + rings[r + 1][0]) / 2):
                    continue
                face = bm.faces.new((a[i], a[j], b[j], b[i]))
                face.smooth = True
                for loop, (col, vert) in zip(face.loops, ((i, a[i]), (i + 1, a[j]), (i + 1, b[j]), (i, b[i]))):
                    if uv == 'front':
                        loop[layer].uv = (vert.co.x / 0.60 + 0.5, (vert.co.z - 0.40) / 1.20)
                    else:
                        loop[layer].uv = (col / sides * 3, vert.co.z * 3)
        loose = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
        return self.finish(name, bm, mat)

    def sleeve(self, name, side, x0, x1, ease, mat, rings=6, sides=12, flare=1.0):
        sign = -1 if side == 'r' else 1
        bm = bmesh.new()
        layer = bm.loops.layers.uv.new()
        rows = []
        for r in range(rings + 1):
            x = x0 + (x1 - x0) * r / rings
            near = [p for p, w in zip(self.points, self.weights) if abs(p.x * sign - x) < 0.03 and p.z > 1.25
                    and sum(v for b, v in w.items() if 'arm_' in b) > 0.4]
            cy = sum(p.y for p in near) / len(near) if near else 0.07
            cz = sum(p.z for p in near) / len(near) if near else 1.46
            radius = (sorted(math.hypot(p.y - cy, p.z - cz) for p in near)[int(len(near) * 0.9)] if near else 0.06) + ease
            radius *= 1 + (flare - 1) * r / rings
            # The shoulder is measured with some of the chest in it, so hold it to the arm's own size.
            radius = min(radius, 0.064 + ease + 0.10 * max(0, x - x0) * (flare > 1.2))
            shoulder, elbow = self.arm
            down = max(0, min(1, (x - shoulder.x) / (elbow.x - shoulder.x)))
            if down < 1:
                # Follow the bone to the elbow: the shirt underneath is padded, and copying it makes puffed shoulders.
                cy, cz = shoulder.y + (elbow.y - shoulder.y) * down, shoulder.z
                radius = min(radius, 0.36 * shoulder.x * (1 - 0.12 * down) + ease + 0.10 * max(0, x - x0) * (flare > 1.2))
            radius *= min(1, 0.62 + 5.5 * (x - x0))  # tuck the end inside the body of the garment
            rows.append([bm.verts.new((sign * x, cy + math.cos(t) * radius, cz + math.sin(t) * radius))
                         for t in (2 * math.pi * i / sides for i in range(sides))])
        for r, (a, b) in enumerate(zip(rows, rows[1:])):
            for i in range(sides):
                j = (i + 1) % sides
                face = bm.faces.new((a[i], a[j], b[j], b[i]))
                face.smooth = True
                for loop, (cu, cv) in zip(face.loops, ((i, r), (i + 1, r), (i + 1, r + 1), (i, r + 1))):
                    loop[layer].uv = (cu / sides, cv * (x1 - x0) / rings * 3)
        return self.finish(name, bm, mat, f'_{side}')

    def finish(self, name, bm, mat, limb=None):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return self.skin(obj, limb)


def kit_mail(tailor, long_sleeves=False):
    """Hauberk to mid-thigh with sleeves to the elbow, or to the wrist where no shirt is worn under it."""
    mail = mail_material()
    parts = [tailor.shell('hauberk', [(1.535, -0.09, 0.85), (1.505, -0.035, 1), (1.45, 0.006, 1), (1.32, 0.012, 1), (1.18, 0.012, 1), (1.04, 0.014, 1),
                                      (0.94, 0.040, 1.04), (0.82, 0.056, 1.12), (0.70, 0.062, 1.20), (0.62, 0.064, 1.24)], mail)]
    if long_sleeves:
        return parts + [tailor.sleeve('sleeve', s, 0.115, 0.615, 0.016, mail, 14, 18, 0.98) for s in 'lr']
    return parts + [tailor.sleeve('sleeve', s, 0.14, 0.47, 0.014, mail, flare=1.12) for s in 'lr']


def belt(tailor, z, ease, mat):
    return tailor.shell('belt', [(z + 0.022, ease, 1), (z + 0.020, ease + 0.008, 1), (z - 0.020, ease + 0.008, 1), (z - 0.022, ease, 1)], mat)


def kit_tabard(tailor):
    side = lambda a, z: min(abs(a - t) for t in (0, 180, 360)) < (34 if z > 1.30 else 24)
    cloth = tailor.shell('tabard', [(1.545, -0.075, 0.9), (1.515, -0.022, 1), (1.46, 0.020, 1), (1.34, 0.024, 1), (1.20, 0.022, 1), (1.05, 0.020, 1),
                                    (0.95, 0.032, 1.03), (0.82, 0.040, 1.10), (0.68, 0.046, 1.19), (0.52, 0.050, 1.28)], tabard_material(), side, 'front')
    return [cloth, belt(tailor, 1.05, 0.022, material('Leather', LEATHER, rough=0.85))]


def kit_gown(tailor):
    wool = material('GownWool', (0.24, 0.10, 0.07), rough=1)
    return [tailor.shell('gown', [(1.10, 0.010, 1), (1.02, 0.016, 1), (0.92, 0.042, 1.10), (0.72, 0.080, 1.34), (0.45, 0.060, 1.38), (0.16, 0.070, 1.55)], wool)]


def kit_lacquer(tailor):
    """Rows of lacquered hide lames, laced at the waist, with hanging skirt plates."""
    blue, dark = material('Lacquer', SHINZAWAI, rough=0.22), material('DarkLacquer', (0.03, 0.025, 0.03), rough=0.25)
    cord = material('CrestCord', CREST, rough=1)
    parts = []
    for i in range(6):
        z = 1.475 - i * 0.066
        lame = [(z, 0.012, 1), (z - 0.074, 0.028, 1)]
        arm = (lambda a, z: min(abs(a - t) for t in (0, 180, 360)) < 30) if i < 2 else None
        parts.append(tailor.shell('lame', lame, blue if i % 3 else dark, arm))
    parts.append(tailor.shell('yoke', [(1.54, -0.075, 0.9), (1.505, -0.015, 1), (1.462, 0.014, 1)], dark))
    parts.append(belt(tailor, 1.065, 0.026, cord))
    for row, (top, low) in enumerate(((1.05, 0.90), (0.92, 0.76), (0.78, 0.62))):
        plates = lambda a, z: (a % 51.43) > 45
        parts.append(tailor.shell('skirt', [(top, 0.026 + row * 0.012, 1.02 + row * 0.07), (low, 0.044 + row * 0.012, 1.09 + row * 0.07)],
                                  blue if row != 1 else dark, plates, sides=42))
    for s in 'lr':
        for i in range(3):
            parts.append(tailor.sleeve('pauldron', s, 0.155 + i * 0.062, 0.235 + i * 0.062, 0.030 - i * 0.004, blue if i != 1 else dark, 1, 12, 1.22))
        parts.append(tailor.sleeve('bracer', s, 0.50, 0.65, 0.010, dark, 2, 10))
    return parts


def kit_shield(tailor):
    """Heater shield strapped along the left forearm, face away from the body."""
    outline = [(-0.21, 0.24), (0.21, 0.24), (0.205, 0.05), (0.15, -0.14), (0, -0.33), (-0.15, -0.14), (-0.205, 0.05)]

    def build(bm, inset=1.0, lift=0.0, thick=0.014):
        rows = []
        for z in (lift, lift + thick):
            rows.append([bm.verts.new((0.56 + x * inset, 0.07 - y * inset, 1.535 + z - x * x * 1.1)) for x, y in outline])
        bm.faces.new(rows[0])
        bm.faces.new(rows[1])
        for i in range(len(outline)):
            j = (i + 1) % len(outline)
            bm.faces.new((rows[0][i], rows[0][j], rows[1][j], rows[1][i]))

    def gull(bm):
        points = GULL + [(-x, y) for x, y in reversed(GULL) if x > 0]
        bm.faces.new([bm.verts.new((0.56 + x, 0.07 - y * 1.05 - 0.01, 1.556 - x * x * 1.1)) for x, y in points])
        bmesh.ops.triangulate(bm, faces=bm.faces[:])
    parts = [solid('rim', build, material('Leather', LEATHER, rough=0.85), smooth=False),
             solid('face', lambda bm: build(bm, 0.93, 0.004), material('TabardBrown', CRYDEE_BROWN, rough=0.8), smooth=False),
             solid('gull', gull, material('GoldPaint', GOLD, rough=0.6), smooth=False)]
    shield = join(parts, 'shield')
    bind(shield, tailor.armature, 'lowerarm_l')
    return [shield]


# --- assembly -----------------------------------------------------------------

def join(objects, name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    objects[0].name = objects[0].data.name = name
    return objects[0]


def bind(obj, armature, bone):
    """Rigidly weight a whole object to one joint."""
    obj.vertex_groups.new(name=bone).add(range(len(obj.data.vertices)), 1.0, 'REPLACE')
    obj.modifiers.new('Armature', 'ARMATURE').object = armature
    obj.parent = armature


def hold(obj, armature, side):
    """Place a weapon in the T-posed hand: blade along the thumb, at the palm."""
    sign = -1 if side == 'r' else 1
    hand = armature.data.bones[f'hand_{side}'].matrix_local.translation
    knuckle = armature.data.bones[f'middle_01_{side}'].matrix_local.translation
    grip = hand.lerp(knuckle, 0.92) + Vector((0, 0, -0.030))
    # Weapon +Y -> thumb (-Y); weapon +X -> fingertips.
    basis = Matrix(((sign, 0, 0), (0, -1, 0), (0, 0, -sign))).to_4x4()
    if side == 'r':
        basis = basis @ Matrix.Rotation(-math.radians(poser.SLANT), 4, 'Z')
    obj.data.transform(Matrix.Translation(grip) @ basis)
    obj.data.update()


def triangles(objects):
    return sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons)


def tint_textures(cloth, skin):
    """Multiply base colour textures, so one CC0 outfit serves several peoples."""
    import numpy as np
    for image in bpy.data.images:
        color = (skin if 'Regular' in image.name else cloth) if 'BaseColor' in image.name else None
        if color:
            pixels = np.empty(len(image.pixels), dtype=np.float32)
            image.pixels.foreach_get(pixels)
            pixels = pixels.reshape(-1, 4)
            pixels[:, :3] *= color
            image.pixels.foreach_set(np.clip(pixels, 0, 1).ravel())
            image.update()
            image.pack()


def load_body(name):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, 'public', 'models', 'outfits', f'{name}.gltf'))
    armature = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.find_armature() == armature]
    # A single plate pauldron is wrong for foresters and moredhel alike.
    meshes = [o for o in meshes if 'Pauldron' not in o.name]
    for stray in [o for o in bpy.data.objects if o is not armature and o not in meshes]:
        bpy.data.objects.remove(stray)
    return armature, meshes


def export(path, **options):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=False, **options)
    if 'characters' in path:
        pack(path)
    print('BUILT', os.path.relpath(path, ROOT), f'{os.path.getsize(path) // 1024} KB')


def build_character(name, cfg):
    armature, body = load_body(cfg['body'])
    for image in bpy.data.images:
        if image.size[0] > 1024:
            image.scale(1024, 1024)
    tint_textures(cfg.get('cloth'), cfg.get('skin'))

    ratio = min(1, cfg['tris'] / triangles(body))
    for obj in body:
        bpy.context.view_layer.objects.active = obj
        reduce = obj.modifiers.new('Reduce', 'DECIMATE')
        reduce.ratio = ratio
        bpy.ops.object.modifier_move_to_index(modifier='Reduce', index=0)
        bpy.ops.object.modifier_apply(modifier='Reduce')

    tailor = Tailor(body, armature)
    head = join(globals()[f"head_{cfg['head']}"](cfg), f'{name}_head')
    bind(head, armature, 'Head')
    extras = [head]
    if cfg.get('weapon'):
        side = 'l' if cfg['weapon'] == 'bow' else 'r'
        weapon = join(globals()[f"weapon_{cfg['weapon']}"](), f'{name}_weapon')
        hold(weapon, armature, side)
        bind(weapon, armature, f'hand_{side}')
        extras.append(weapon)
    garments = [part for piece in cfg.get('kit', ()) for part in globals()[f'kit_{piece}'](tailor)]
    if garments:
        extras.append(join(garments, f'{name}_kit'))
    if name in ('tsurani', 'strike_leader'):
        metal = [m.name for o in body + extras for m in o.data.materials for n in m.node_tree.nodes
                 if n.type == 'BSDF_PRINCIPLED' and not n.inputs['Metallic'].is_linked and n.inputs['Metallic'].default_value > 0]
        assert not metal, f'Tsurani use no metal: {metal}'

    print('TRIS', name, triangles(body + extras))
    export(os.path.join(OUT, f'{name}.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=82)


def build_clips():
    armature, meshes = load_body('Male_Ranger')
    for obj in meshes:
        bpy.data.objects.remove(obj)
    bpy.context.scene.render.fps = poser.FPS
    manifest = poser.bake(armature)
    export(os.path.join(OUT, 'clips.glb'), export_animation_mode='NLA_TRACKS', export_optimize_animation_size=True,
           export_force_sampling=True)
    with open(os.path.join(OUT, 'clips.json'), 'w', encoding='utf8') as handle:
        json.dump(manifest, handle, indent=2)
        handle.write('\n')


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for part in only or ['clips', *CHARACTERS]:
        build_clips() if part == 'clips' else build_character(part, CHARACTERS[part])
