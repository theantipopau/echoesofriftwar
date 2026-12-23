"""Build the buildings, plants, animals and props of the Far Coast.

    npm run assets:world

Period and geography follow docs/LORE_BIBLE.md. Town walls and tiled roofs are
assembled from Quaternius' CC0 "Medieval Village MegaKit"; the rest is made
here. Everything is authored Z-up with its front towards -Y, which glTF turns
into +Z. Colliders are written beside the models as boxes.
"""

import json
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_characters import (ROOT, ball, box, export, image_material, join, material, rod, solid, tabard_material,  # noqa: E402
                              triangles, CRYDEE_BROWN, GOLD, SHINZAWAI, CREST)

KIT = os.path.join(ROOT, 'public', 'models', 'buildings')
OUT = os.path.join(ROOT, 'public', 'assets', 'env')
COLLIDERS = {}


def kit(name):
    """Import one village module, scaled and placed by the caller."""
    before = set(bpy.data.objects)
    known = {m.name for m in bpy.data.materials}
    bpy.ops.import_scene.gltf(filepath=os.path.join(KIT, f'{name}.gltf'))
    parts = [o for o in bpy.data.objects if o not in before and o.type == 'MESH']
    for obj in parts:
        obj.data.transform(obj.matrix_world)
        obj.matrix_world = Matrix.Identity(4)
        obj.parent = None
        for slot in obj.material_slots:  # reuse materials between modules
            base = slot.material.name.split('.')[0]
            if slot.material.name not in known and base in known:
                slot.material = bpy.data.materials[base]
    for stray in [o for o in bpy.data.objects if o not in before and o.type != 'MESH']:
        bpy.data.objects.remove(stray)
    return parts


def placed(name, x=0, y=0, z=0, turn=0, scale=(1, 1, 1)):
    parts = kit(name)
    matrix = Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Diagonal((*scale, 1))
    for obj in parts:
        obj.data.transform(matrix)
    return parts


def stone(name='MI_UnevenBrick', source='Wall_UnevenBrick_Straight'):
    if name not in bpy.data.materials:
        for obj in kit(source):
            bpy.data.objects.remove(obj)
    return bpy.data.materials[name]


def project(bm, scale):
    """Box-project UVs in metres, so masonry keeps one size everywhere."""
    layer = bm.loops.layers.uv.verify()
    bm.normal_update()
    for face in bm.faces:
        n = [abs(c) for c in face.normal]
        axis = n.index(max(n))
        for loop in face.loops:
            c = loop.vert.co
            loop[layer].uv = ((c.y, c.z), (c.x, c.z), (c.x, c.y))[axis][0] * scale, ((c.y, c.z), (c.x, c.z), (c.x, c.y))[axis][1] * scale


def mass(at, size, mat, turn=0, taper=1.0, scale=0.34):
    """A masonry or timber block. `at` is the centre of its base."""
    def build(bm):
        bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts:
            k = taper if v.co.z > 0 else 1
            v.co = Vector((v.co.x * size[0] * k, v.co.y * size[1] * k, (v.co.z + 0.5) * size[2]))
        project(bm, scale)
        bm.transform(Matrix.Translation(at) @ Matrix.Rotation(math.radians(turn), 4, 'Z'))
    return solid('mass', build, mat, smooth=False)


def drum(at, r0, r1, height, mat, sides=20, scale=0.34, smooth=True):
    def build(bm):
        layer = bm.loops.layers.uv.verify()
        rings = [[bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)) for a in (2 * math.pi * i / sides for i in range(sides))]
                 for r, z in ((r0, 0), (r1, height))]
        for i in range(sides):
            j = (i + 1) % sides
            face = bm.faces.new((rings[0][i], rings[0][j], rings[1][j], rings[1][i]))
            for loop, (u, v) in zip(face.loops, ((i, 0), (i + 1, 0), (i + 1, height), (i, height))):
                loop[layer].uv = (u / sides * 2 * math.pi * r0 * scale, v * scale)
        bm.faces.new(rings[1])
        bm.transform(Matrix.Translation(at))
    obj = solid('drum', build, mat, smooth=False)
    if smooth:
        for poly in obj.data.polygons:
            poly.use_smooth = abs(poly.normal.z) < 0.7
    return obj


def collide(name, x, y, z, sx, sy, sz, turn=0):
    """Record a box collider in glTF space: centre, half extents, yaw."""
    COLLIDERS.setdefault(name, []).append([round(v, 3) for v in (x, z + sz / 2, -y, sx / 2, sz / 2, sy / 2, math.radians(turn))])


def finish(name, parts, x=0):
    for part in parts:  # joining matches UV layers by name
        for i, layer in enumerate(part.data.uv_layers):
            layer.name = 'UVMap' if i == 0 else f'Extra{i}'
    obj = join(parts, name)
    print('TRIS', name, triangles([obj]))
    return obj


# --- painted surfaces -----------------------------------------------------------

def thatch():
    def paint(np, u, v):
        rng = np.random.default_rng(3)
        streak = np.repeat(rng.random((16, 512)), 32, axis=0)
        course = (v * 6) % 1
        tone = 0.45 + 0.35 * streak + 0.25 * course
        return tone[..., None] * np.array([0.42, 0.32, 0.17])
    return image_material('Thatch', 512, paint, 1.0)


def planks():
    def paint(np, u, v):
        rng = np.random.default_rng(5)
        board = np.floor(u * 8).astype(int) % 8
        tone = rng.random(8)[board] * 0.3 + 0.62 + 0.12 * np.sin(v * 60 + rng.random(8)[board] * 40 + np.sin(u * 200) * 2)
        gap = np.abs((u * 8) % 1 - 0.5) > 0.47
        return np.where(gap, 0.12, tone)[..., None] * np.array([0.30, 0.20, 0.12])
    return image_material('Planks', 512, paint, 0.95)


def rock_material():
    def paint(np, u, v):
        tone = np.zeros(u.shape)
        rng = np.random.default_rng(9)
        for octave in range(1, 6):
            f = 2 ** octave
            for _ in range(3):
                a, b = rng.integers(-f, f + 1, 2)
                tone += np.sin(2 * np.pi * (a * u + b * v) + rng.random() * 6) / f
        return np.clip(0.55 + tone * 0.22, 0.15, 1)[..., None] * np.array([0.36, 0.35, 0.34])
    return image_material('Rock', 512, paint, 0.95)


def leaf_material(name, color, kind='broad'):
    """A cluster of leaves on a transparent card."""
    import numpy as np
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    size = 512
    axis = (np.arange(size) + 0.5) / size
    u, v = np.meshgrid(axis, axis)
    rng = np.random.default_rng(len(name))
    rgb = np.ones((size, size, 3)) * np.array(color) * 0.6
    alpha = np.zeros((size, size))
    count, long, wide = {'broad': (210, .040, .019), 'needle': (300, .080, .0042), 'frond': (62, .055, .0062), 'sprig': (270, .095, .0027)}[kind]
    for i in range(count):
        if kind == 'frond':
            t = i / count
            side = 1 if i % 2 else -1
            cx, cy, ang = 0.5 + side * 0.16 * (1 - t) ** 0.8, 0.06 + t * 0.88, math.pi / 2 - side * 0.75
            length, width = 0.17 * (1 - t) ** 0.8 + 0.012, wide
        elif kind == 'sprig':  # a twig, with side twigs, and needles down both sides of each
            arm, t = i % 5, (i // 5) / (count / 5)
            root, lean, run = ((0.5, 0.02), 0.0, 0.88) if arm == 0 else ((0.5, 0.14 + 0.15 * arm), (0.85 if arm % 2 else -0.85), 0.44 - 0.055 * arm)
            cx, cy = root[0] + math.sin(lean) * t * run, root[1] + math.cos(lean) * t * run
            ang = math.pi / 2 - lean + (0.75 if (i // 5) % 2 else -0.75) + rng.normal() * 0.16
            length, width = long * (0.55 + 0.35 * (1 - t)) * 0.62, wide
            cx, cy = cx + math.cos(ang) * length * 0.8, cy + math.sin(ang) * length * 0.8
        else:
            r, th = 0.44 * math.sqrt(rng.random()), rng.random() * 2 * math.pi
            cx, cy, ang = 0.5 + r * math.cos(th), 0.5 + r * math.sin(th), rng.random() * math.pi if kind == 'broad' else th + rng.normal() * 0.4
            length, width = long * (0.7 + rng.random() * 0.6), wide
        x, y = u - cx, v - cy
        a, b = x * math.cos(ang) + y * math.sin(ang), -x * math.sin(ang) + y * math.cos(ang)
        point = np.clip(1 - a / length, 0, 2) if kind == 'broad' else 1  # leaves narrow to a tip
        inside = (a / length) ** 2 + (b / (width * np.maximum(point, 0.05) ** 0.6)) ** 2 < 1
        shade = 0.55 + 0.75 * rng.random() + 0.30 * np.exp(-(b / (width * 0.13)) ** 2) + 0.12 * np.sign(b)
        rgb[inside] = (np.array(color) * shade[..., None])[inside] if hasattr(shade, 'shape') else np.array(color) * shade
        alpha[inside] = 1
    pixels = np.dstack([np.clip(rgb, 0, 1) ** (1 / 2.2), alpha]).astype(np.float32)
    image = bpy.data.images.new(name, size, size, alpha=True)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    mat = material(name, (1, 1, 1), rough=0.9)
    node = mat.node_tree.nodes.new('ShaderNodeTexImage')
    node.image = image
    bsdf = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    clip = mat.node_tree.nodes.new('ShaderNodeMath')  # exported as alphaMode MASK
    clip.operation = 'GREATER_THAN'
    clip.inputs[1].default_value = 0.5
    mat.node_tree.links.new(node.outputs['Color'], bsdf.inputs['Base Color'])
    mat.node_tree.links.new(node.outputs['Alpha'], clip.inputs[0])
    mat.node_tree.links.new(clip.outputs[0], bsdf.inputs['Alpha'])
    return mat


def cards(items, mat, center=None):
    """Crossed leaf cards from (position, size, rotation). Normals point away from
    `center`, so a canopy is lit as one soft volume instead of as loose cards."""
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new()
    for at, size, turn in items:
        for quarter in (0, math.pi / 2):
            m = Matrix.Translation(at) @ turn.to_4x4() @ Matrix.Rotation(quarter, 4, 'Z')
            verts = [bm.verts.new(m @ Vector((x * size, 0, z * size))) for x, z in ((-.5, -.5), (.5, -.5), (.5, .5), (-.5, .5))]
            face = bm.faces.new(verts)
            for loop, uv in zip(face.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
                loop[layer].uv = uv
    mesh = bpy.data.meshes.new('cards')
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(mat)
    if center is not None:
        for poly in mesh.polygons:
            poly.use_smooth = True
        mesh.normals_split_custom_set_from_vertices(
            [((v.co - Vector(center)).normalized() + Vector((0, 0, 0.35))).normalized() for v in mesh.vertices])
    obj = bpy.data.objects.new('cards', mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def boulder(at, size, seed, detail=2, rough=0.35, mat=None):
    fine = detail >= 4
    def build(bm):
        bmesh.ops.create_icosphere(bm, subdivisions=detail, radius=1)
        for v in bm.verts:
            n = noise.noise(v.co * 1.3 + Vector((seed * 7.1, 0, 0))) + 0.5 * noise.noise(v.co * 3.1 + Vector((0, seed * 3.7, 0)))
            if fine:  # broken faces and small chips, so it reads as stone and not as a gem
                n += 0.30 * abs(noise.noise(v.co * 5.3 + Vector((seed, seed, 0)))) - 0.10 + 0.12 * noise.noise(v.co * 11 + Vector((0, 0, seed)))
            v.co *= 1 + n * rough
            v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) + Vector(at)
        project(bm, 0.25)
    return solid('rock', build, mat or rock_material(), smooth=fine)


def weather(image, color):
    import numpy as np
    pixels = np.empty(len(image.pixels), dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(-1, 4)
    pixels[:, :3] *= color
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    image.pack()


# --- town ------------------------------------------------------------------------

def gable(width, length, rise, z, mat, eave=0.55, thick=0.30):
    """A steep thatched roof with its ridge along Y."""
    def build(bm):
        layer = bm.loops.layers.uv.verify()
        w, l = width / 2 + eave, length / 2 + eave
        drop = rise * eave / (width / 2)
        rows = []
        for y in (-l, -l / 3, l / 3, l):
            sag = 0.10 if abs(y) < l else 0
            rows.append([bm.verts.new(p) for p in ((-w, y, z - drop), (-w * 0.5, y, z + (rise - drop) / 2 + 0.10), (0, y, z + rise - sag + thick * 0.4),
                                                   (w * 0.5, y, z + (rise - drop) / 2 + 0.10), (w, y, z - drop), (w - 0.05, y, z - drop - thick), (0, y, z + rise - thick * 1.3), (-w + 0.05, y, z - drop - thick))])
        for a, b in zip(rows, rows[1:]):
            for i in range(8):
                j = (i + 1) % 8
                face = bm.faces.new((a[i], a[j], b[j], b[i]))
                for loop, (r, k) in zip(face.loops, ((a, i), (a, i + 1), (b, i + 1), (b, i))):
                    vert = r[k % 8]
                    loop[layer].uv = (vert.co.y * 0.4, abs(k - 2) * width * 0.12)
        for r in (rows[0], rows[-1]):
            bm.faces.new(r)
    return solid('thatch', build, mat, smooth=False)


def gable_end(width, rise, y, z, mat):
    def build(bm):
        for off in (-0.08, 0.08):
            bm.faces.new([bm.verts.new((x, y + off, z + h)) for x, h in ((-width / 2, 0), (width / 2, 0), (0, rise))])
        project(bm, 0.5)
    return solid('gable', build, mat, smooth=False)


def house(name, bays_x, bays_y, storeys, roof, seed, ground='Plaster', chimney=True):
    """Timber-framed house on 2 m bays. The door is in the -Y front."""
    rng = random.Random(seed)
    width, length = bays_x * 2, bays_y * 2
    parts = []
    for floor in range(storeys):
        z = floor * 3
        family = ground if floor == 0 else 'Plaster'
        plain = 'Wall_UnevenBrick_Straight' if family != 'Plaster' else None
        window = f'Wall_{family}_Window_Wide_Flat'
        for side, count, turn in (('front', bays_x, 0), ('back', bays_x, 180), ('left', bays_y, -90), ('right', bays_y, 90)):
            for i in range(count):
                along = -(count - 1) + i * 2
                x, y = {'front': (along, -length / 2), 'back': (along, length / 2), 'left': (-width / 2, along), 'right': (width / 2, along)}[side]
                is_door = side == 'front' and floor == 0 and i == bays_x // 2
                has_window = not is_door and (rng.random() < 0.42)
                module = f'Wall_{family}_Door_Flat' if is_door else window if has_window else plain or rng.choice(('Wall_Plaster_WoodGrid', 'Wall_Plaster_Straight'))
                parts += placed(module, x, y, z, turn)
                if has_window:
                    parts += placed('Window_Wide_Flat1', x, y, z, turn)
                    parts += placed('WindowShutters_Wide_Flat_Open', x, y, z, turn)
                if is_door:
                    parts += placed('DoorFrame_Flat_WoodDark', x, y, z, turn)
                    parts += placed('Door_1_Flat', x - 0.51, y, z, turn)
        for x in (-width / 2, width / 2):
            for y in (-length / 2, length / 2):
                parts += placed('Corner_Exterior_Wood', x, y, z)
    top = storeys * 3
    if roof == 'tile':
        parts += placed(f'Roof_RoundTiles_{width}x{length}', 0, 0, top)
        for y, turn in ((-length / 2, 0), (length / 2, 180)):
            parts += placed(f'Roof_Front_Brick{width}', 0, y, top, turn)
    else:
        rise = width * 0.62
        parts.append(gable(width, length, rise, top + 0.38, thatch()))
        parts += [gable_end(width, rise + 0.2, y, top, stone('MI_Plaster', 'Wall_Plaster_Straight')) for y in (-length / 2, length / 2)]
    if chimney:
        parts += placed('Prop_Chimney', width * 0.24, length * 0.22, top + 0.4, 0, (1, 1, 1.25))
    collide(name, 0, 0, 0, width + 0.3, length + 0.3, top + 3)
    return finish(name, parts)


def smithy():
    wood, name = planks(), 'smithy'
    parts = [mass((x, y, 0), (0.24, 0.24, 2.9), wood, scale=0.5) for x in (-2.8, 2.8) for y in (-2.2, 0, 2.2)]
    parts.append(gable(6, 5, 2.6, 2.9, thatch()))
    parts.append(mass((0, 2.3, 0), (5.8, 0.2, 2.9), wood, scale=0.5))
    parts.append(mass((1.3, 1.4, 0), (1.9, 1.3, 1.0), stone()))
    parts.append(mass((1.3, 1.6, 1.0), (1.3, 0.9, 5.2), stone(), taper=0.6))
    parts.append(box((1.3, 1.25, 1.02), (1.1, 0.6, 0.10), material('Embers', (1.0, 0.25, 0.03), rough=1, glow=5)))
    iron = material('Iron', (0.30, 0.31, 0.33), 0.9, 0.42)
    parts += [mass((-0.9, 0.1, 0), (0.42, 0.42, 0.55), wood), box((-0.9, 0.1, 0.72), (0.20, 0.52, 0.20), iron),
              rod((-0.9, -0.12, 0.76), (-0.9, -0.50, 0.78), 0.09, 0.01, iron, 8)]
    collide(name, 0, 2.3, 0, 5.8, 0.4, 3)
    collide(name, 1.3, 1.4, 0, 2.0, 1.5, 3)
    collide(name, -0.9, 0.1, 0, 0.6, 0.7, 1)
    return finish(name, parts)


def hut():
    parts = [mass((0, 0, 0), (3.8, 5.0, 2.1), planks(), scale=0.5), gable(3.8, 5.0, 2.3, 2.1, thatch(), 0.45, 0.22)]
    parts += [gable_end(3.8, 2.3, y, 2.1, planks()) for y in (-2.45, 2.45)]
    parts.append(mass((0, -2.52, 0), (0.95, 0.08, 1.85), material('DarkWood', (0.07, 0.045, 0.03), rough=0.95)))
    collide('hut', 0, 0, 0, 3.9, 5.1, 4)
    return finish('hut', parts)


def town():
    house('cottage', 2, 3, 1, 'thatch', 4, 'UnevenBrick')
    house('longhouse', 3, 4, 1, 'thatch', 8)
    house('townhouse', 2, 3, 2, 'tile', 11, 'UnevenBrick')
    house('inn', 3, 5, 2, 'tile', 21, 'UnevenBrick')
    smithy()
    hut()


# --- castle -----------------------------------------------------------------------

def crenels(a, b, z, mat, depth=0.5):
    """Merlons along the line a -> b."""
    a, b = Vector(a), Vector(b)
    length = (b - a).length
    count = max(2, round(length / 2.0))
    turn = math.degrees(math.atan2(b.y - a.y, b.x - a.x))
    return [mass((*(a + (b - a) * ((i + 0.5) / count)), z), (length / count * 0.56, depth, 1.0), mat, turn) for i in range(count)]


def ring_crenels(at, radius, z, mat, count):
    return [mass((at[0] + math.cos(t) * radius, at[1] + math.sin(t) * radius, z), (0.5, 1.0, 1.0), mat, math.degrees(t))
            for t in (2 * math.pi * (i + 0.5) / count for i in range(count))]


def castle():
    """Curtain wall, five towers, gatehouse and square keep. The gate faces west."""
    name, wall_stone = 'castle', stone()
    trim = stone('MI_RockTrim', 'Corner_Exterior_Brick')
    dark, wood = material('Void', (0.01, 0.01, 0.012), rough=1), planks()
    half, height, thick = 34, 8.5, 2.6
    parts = []

    def curtain(a, b):
        a, b = Vector(a), Vector(b)
        mid, length = (a + b) / 2, (b - a).length
        turn = math.degrees(math.atan2(b.y - a.y, b.x - a.x))
        out = Vector((mid.x, mid.y)).normalized() * (thick / 2 - 0.25)
        parts.append(mass((*mid, -4), (length, thick, height + 4), wall_stone, turn))
        parts.append(mass((*mid, height - 0.5), (length, thick + 0.35, 0.28), wall_stone, turn))
        parts.extend(crenels(a + out, b + out, height, wall_stone))
        collide(name, mid.x, mid.y, -4, length, thick, height + 6, turn)

    curtain((-half, -half), (half, -half))
    curtain((half, -half), (half, half))
    curtain((half, half), (-half, half))
    curtain((-half, half), (-half, 5.6))
    curtain((-half, -5.6), (-half, -half))
    for x, y, r, h in ((-half, -half, 4.6, 13), (half, -half, 4.6, 13), (half, half, 4.6, 13), (-half, half, 5.0, 18), (half, 0, 3.8, 11.5)):
        parts += [drum((x, y, -5), r * 1.12, r, h + 5, wall_stone, 22), drum((x, y, h - 0.6), r + 0.1, r + 0.45, 0.6, wall_stone, 22)]
        parts += ring_crenels((x, y), r + 0.12, h, wall_stone, 11)
        for t in range(0, 360, 90):
            a = math.radians(t + 45)
            parts.append(mass((x + math.cos(a) * r, y + math.sin(a) * r, h * 0.55), (0.16, 0.16, 1.4), dark, t + 45))
        collide(name, x, y, -5, r * 1.75, r * 1.75, h + 5)
        collide(name, x, y, -5, r * 1.75, r * 1.75, h + 5, 45)

    # Gatehouse: two drum towers and a vaulted passage with a raised portcullis.
    for y in (-5.0, 5.0):
        parts += [drum((-half - 1, y, -5), 3.5, 3.2, 17, wall_stone, 20), drum((-half - 1, y, 11.4), 3.3, 3.6, 0.6, wall_stone, 20)]
        parts += ring_crenels((-half - 1, y), 3.3, 12, wall_stone, 9)
        collide(name, -half - 1, y, -5, 5.4, 5.4, 17)
        collide(name, -half + 1.6, y * 0.82, -5, 5, 4.2, 15)
        parts.append(mass((-half + 2.0, y * 0.82, -4), (5.4, 4.2, 15.0), wall_stone))
    parts.append(mass((-half + 1.2, 0, 4.6), (6.6, 5.0, 6.4), wall_stone))
    collide(name, -half + 1.2, 0, 4.6, 6.6, 5.0, 6.4)
    parts += crenels((-half - 1.8, -2.4), (-half - 1.8, 2.4), 11, wall_stone)
    parts.append(mass((-half - 2.15, 0, 4.2), (0.3, 4.3, 0.6), trim))
    iron = material('Iron', (0.30, 0.31, 0.33), 0.9, 0.42)
    parts += [rod((-half - 1.2, y / 10, 3.6), (-half - 1.2, y / 10, 4.7), 0.05, 0.05, iron, 5) for y in range(-20, 21, 5)]
    for y in (-2.0, 2.0):  # gate leaves standing open
        parts.append(mass((-half + 0.4, y, 0), (2.3, 0.16, 4.2), wood, scale=0.5))

    # Keep: a square tower with corner turrets, entered by a stair on its west side.
    kx, ky, size, top = 13, 7, 17, 20
    parts += [mass((kx, ky, -2), (size + 1.2, size + 1.2, 4), wall_stone, taper=0.96), mass((kx, ky, 0), (size, size, top), wall_stone)]
    parts.append(mass((kx, ky, top - 0.6), (size + 0.6, size + 0.6, 0.5), wall_stone))
    collide(name, kx, ky, -2, size + 1, size + 1, top + 3)
    s = size / 2
    for a, b in (((-s, -s), (s, -s)), ((s, -s), (s, s)), ((s, s), (-s, s)), ((-s, s), (-s, -s))):
        parts += crenels((kx + a[0], ky + a[1]), (kx + b[0], ky + b[1]), top, wall_stone)
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(mass((kx + sx * s, ky + sy * s, -1), (3.0, 3.0, top + 4), wall_stone))
            for a, b in (((-1.3, -1.3), (1.3, -1.3)), ((1.3, -1.3), (1.3, 1.3)), ((1.3, 1.3), (-1.3, 1.3)), ((-1.3, 1.3), (-1.3, -1.3))):
                parts += crenels((kx + sx * s + a[0], ky + sy * s + a[1]), (kx + sx * s + b[0], ky + sy * s + b[1]), top + 3, wall_stone, 0.4)
    for level in (6, 11, 15.5):
        for off in (-4, 0, 4):
            for dx, dy, turn in ((off, -s, 0), (off, s, 0), (-s, off, 90), (s, off, 90)):
                parts.append(mass((kx + dx, ky + dy, level), (0.55, 0.12, 1.7), dark, turn))
                parts.append(mass((kx + dx, ky + dy, level - 0.25), (1.0, 0.34, 0.22), trim, turn))
    parts += [mass((kx - s - 0.05, ky, 2.4), (0.2, 2.0, 3.0), wood, scale=0.5), mass((kx - s - 0.1, ky, 5.4), (0.4, 2.6, 0.4), trim)]
    for i in range(8):
        parts.append(mass((kx - s - 0.4 - i * 0.42, ky, -1), (0.44, 3.2, 3.4 - i * 0.30), trim))
    collide(name, kx - s - 1.4, ky, -1, 3.0, 3.2, 2.6)

    # Gold gull on brown, over the gate and from the keep.
    pole = material('DarkWood', (0.07, 0.045, 0.03), rough=0.95)
    for x, y, z in ((-half - 1, 5.0, 12), (-half - 1, -5.0, 12), (kx, ky, top)):
        parts += [rod((x, y, z), (x, y, z + 6), 0.07, 0.05, pole, 6), pennant((x, y - 0.05, z + 5.8))]
    parts += [hanging((-half - 2.35, 0, 10.2), 2.4, 3.4)]
    return finish(name, parts)


def flag_quad(points, uvs, mat):
    def build(bm):
        layer = bm.loops.layers.uv.verify()
        face = bm.faces.new([bm.verts.new(p) for p in points])
        for loop, uv in zip(face.loops, uvs):
            loop[layer].uv = uv
    mat.use_backface_culling = False
    return solid('flag', build, mat, smooth=False)


GULL_UV = ((0.12, 0.52), (0.88, 0.52), (0.88, 0.98), (0.12, 0.98))


def pennant(at, w=2.6, h=1.7):
    x, y, z = at
    return flag_quad([(x, y, z - h), (x, y - w, z - h), (x, y - w, z), (x, y, z)], GULL_UV, tabard_material())


def hanging(at, w, h):
    x, y, z = at
    return flag_quad([(x, y + w / 2, z - h), (x, y - w / 2, z - h), (x, y - w / 2, z), (x, y + w / 2, z)], GULL_UV, tabard_material())


# --- harbour and road ---------------------------------------------------------------

def hull(length, beam, depth, sheer, mat, stations=11, thick=0.10):
    """A clinker hull along Y, keel at z = 0."""
    def build(bm):
        layer = bm.loops.layers.uv.verify()
        for inner in (0, 1):
            rows = []
            for i in range(stations):
                t = i / (stations - 1) * 2 - 1
                full = (1 - abs(t) ** 2.6)
                rise = sheer * abs(t) ** 2.4
                row = []
                for k in range(9):
                    a = k / 8 * 2 - 1
                    w = (beam / 2 - inner * thick) * max(full, 0.02) * math.sin(min(1, abs(a) * 1.15) * math.pi / 2)
                    z = rise * (0.35 + 0.65 * abs(a)) + depth * abs(a) ** 1.9 + inner * thick * (1 - abs(a))
                    row.append(bm.verts.new((math.copysign(w, a) if a else 0, t * length / 2, z)))
                rows.append(row)
            for a, b in zip(rows, rows[1:]):
                for k in range(8):
                    face = bm.faces.new((a[k], a[k + 1], b[k + 1], b[k]) if inner else (a[k + 1], a[k], b[k], b[k + 1]))
                    for loop in face.loops:
                        loop[layer].uv = (loop.vert.co.z * 0.9 + abs(loop.vert.co.x) * 0.3, loop.vert.co.y * 0.4)
    mat.use_backface_culling = False
    obj = solid('hull', build, mat)
    return obj


def ships():
    wood, dark = planks(), material('DarkWood', (0.07, 0.045, 0.03), rough=0.95)
    parts = [hull(17, 5.6, 3.0, 1.7, wood), mass((0, 0, 1.9), (4.3, 11.5, 0.12), wood, scale=0.5)]
    parts.append(rod((0, 0.6, 0.4), (0, 0.6, 14), 0.24, 0.14, dark, 8))
    parts.append(rod((-4.6, 0.6, 11.4), (4.6, 0.6, 11.4), 0.12, 0.12, dark, 6))
    parts.append(rod((-4.4, 0.6, 11.1), (4.4, 0.6, 11.1), 0.32, 0.32, material('Sailcloth', (0.62, 0.54, 0.40), rough=1), 8))  # furled square sail
    parts += [mass((0, 6.6, 3.2), (3.6, 2.8, 0.14), wood, scale=0.5), mass((0, 7.9, 3.3), (3.4, 0.14, 0.9), wood, scale=0.5)]
    parts += [mass((x, 6.6, 3.3), (0.14, 2.8, 0.9), wood, scale=0.5) for x in (-1.75, 1.75)]
    rope = material('Rope', (0.32, 0.25, 0.14), rough=1)
    parts += [rod((0, 0.6, 13.2), p, 0.025, 0.025, rope, 4) for p in ((0, -8.2, 4.4), (0, 8.2, 4.4), (-2.6, 1.4, 3), (2.6, 1.4, 3), (-2.6, -0.4, 3), (2.6, -0.4, 3))]
    collide('cog', 0, 0, 0, 5.2, 16, 4)
    finish('cog', parts)
    parts = [hull(4.6, 1.6, 0.62, 0.35, wood, 9, 0.05)] + [mass((0, y, 0.38), (1.35, 0.24, 0.05), wood) for y in (-1.0, 0.2, 1.3)]
    parts += [rod((s * 0.5, -1.6, 0.50), (s * 0.35, 1.5, 0.52), 0.025, 0.025, dark, 5) for s in (-1, 1)]
    finish('rowboat', parts)


def props():
    wood, dark, brick = planks(), material('DarkWood', (0.07, 0.045, 0.03), rough=0.95), stone()
    iron = material('Iron', (0.30, 0.31, 0.33), 0.9, 0.42)
    ships()

    parts = [mass((0, 0, -4), (10, 6, 4.9), brick), mass((0, 0, 0.9), (10.2, 6.2, 0.16), wood, scale=0.5)]
    parts += [rod((x, -2.7, 1), (x, -2.7, 1.8), 0.16, 0.14, dark, 8) for x in (-4, 0, 4)]
    collide('quay', 0, 0, -4, 10, 6, 5.05)
    finish('quay', parts)

    parts = [mass((0, 0, 0), (2.4, 12, 0.16), wood, scale=0.5)]
    parts += [rod((x, y, -4), (x, y, 0.75), 0.13, 0.11, dark, 7) for x in (-1.1, 1.1) for y in (-5.6, -1.9, 1.9, 5.6)]
    collide('jetty', 0, 0, -0.1, 2.4, 12, 0.26)
    finish('jetty', parts)

    parts = [mass((0, 0, 0), (4.4, 20, 0.22), wood, scale=0.5)]
    for x in (-2.1, 2.1):
        parts += [rod((x, y, -4), (x, y, 1.2), 0.15, 0.13, dark, 7) for y in (-9.6, -4.8, 0, 4.8, 9.6)]
        parts.append(mass((x, 0, 1.05), (0.13, 19.6, 0.12), wood))
        collide('bridge', x, 0, 0, 0.3, 20, 1.3)
    collide('bridge', 0, 0, -0.1, 4.4, 20, 0.32)
    finish('bridge', parts)

    # Longpoint light: a masonry tower with an open fire basket under a roof.
    white = stone('MI_Plaster', 'Wall_Plaster_Straight')
    parts = [drum((0, 0, -3), 4.4, 3.9, 5, brick), drum((0, 0, 1.5), 3.4, 2.4, 15.5, white), drum((0, 0, 17), 3.0, 3.1, 0.6, brick)]
    parts += ring_crenels((0, 0), 2.9, 17.6, brick, 10)
    parts += [rod((math.cos(a) * 1.7, math.sin(a) * 1.7, 17.6), (math.cos(a) * 1.7, math.sin(a) * 1.7, 20.6), 0.14, 0.14, dark, 6) for a in (i * math.pi / 3 for i in range(6))]
    parts += [drum((0, 0, 20.6), 2.6, 0.1, 2.2, thatch(), 10), drum((0, 0, 17.6), 0.5, 0.95, 1.1, iron, 10)]
    parts.append(boulder((0, 0, 18.9), (0.75, 0.75, 0.65), 3, 2, 0.5, material('Fire', (1.0, 0.42, 0.08), rough=1, glow=14)))
    parts += [mass((0, -3.55, 1.6), (1.2, 0.5, 2.2), dark)]
    collide('lighthouse', 0, 0, -3, 6.4, 6.4, 20)
    collide('lighthouse', 0, 0, -3, 6.4, 6.4, 20, 45)
    finish('lighthouse', parts)

    parts = [drum((0, 0, 0), 0.95, 0.95, 0.85, brick, 12)]
    parts += [mass((x, 0, 0), (0.14, 0.14, 2.3), wood) for x in (-0.95, 0.95)]
    parts += [gable(2.0, 1.0, 0.7, 2.3, thatch(), 0.2, 0.1), rod((-0.95, 0, 1.75), (0.95, 0, 1.75), 0.07, 0.07, dark, 7), drum((0, 0, 0.86), 0.7, 0.7, 0.01, material('Void', (0.01, 0.01, 0.012), rough=1), 12)]
    collide('well', 0, 0, 0, 1.9, 1.9, 1)
    finish('well', parts)

    def barrel(x, y, z=0):
        return [drum((x, y, z), 0.27, 0.34, 0.45, wood, 12, 0.8), drum((x, y, z + 0.45), 0.34, 0.27, 0.45, wood, 12, 0.8),
                drum((x, y, z + 0.16), 0.315, 0.325, 0.06, iron, 12), drum((x, y, z + 0.68), 0.325, 0.31, 0.06, iron, 12)]
    collide('barrels', 0, 0, 0, 1.4, 1.2, 0.9)
    finish('barrels', barrel(-0.36, 0) + barrel(0.36, 0.1) + barrel(0.02, -0.5))
    collide('crates', 0, 0, 0, 1.7, 1.1, 1)
    finish('crates', placed('Prop_Crate', -0.35, 0, 0, 8, (0.8, 0.8, 0.8)) + placed('Prop_Crate', 0.52, 0.1, 0, -14, (0.62, 0.62, 0.62)))
    collide('wagon', 0, 1.1, 0, 1.9, 2.6, 1.4)
    finish('wagon', placed('Prop_Wagon'))

    canvas = material('Canvas', (0.46, 0.20, 0.10), rough=1)
    parts = [mass((x, y, 0), (0.1, 0.1, 2.5 if y > 0 else 2.1), wood) for x in (-1.5, 1.5) for y in (-1, 1)]
    parts += [mass((0, -0.5, 0.82), (3.0, 1.0, 0.08), wood, scale=0.5), mass((0, -0.5, 0), (2.8, 0.08, 0.82), wood, scale=0.5)]
    parts.append(flag_quad([(-1.8, -1.5, 1.95), (1.8, -1.5, 1.95), (1.8, 1.2, 2.6), (-1.8, 1.2, 2.6)], ((0, 0), (1, 0), (1, 1), (0, 1)), canvas))
    for i, color in enumerate(((0.45, 0.10, 0.05), (0.50, 0.38, 0.12), (0.18, 0.28, 0.08))):
        parts += [ball((-1.0 + i + dx * 0.16, -0.5 + dy * 0.16, 0.95), (0.08, 0.08, 0.075), material(f'Produce{i}', color, rough=0.7), 7) for dx in (-1, 0, 1) for dy in (-1, 0, 1)]
    collide('stall', 0, -0.3, 0, 3.2, 1.6, 1.2)
    finish('stall', parts)

    parts = [mass((x, 0, 0), (0.1, 0.1, 1.15), wood) for x in (-1.5, 0, 1.5)] + [mass((0, 0, z), (3.1, 0.05, 0.13), wood, scale=0.5) for z in (0.4, 0.85)]
    collide('fence', 0, 0, 0, 3.1, 0.2, 1.2)
    finish('fence', parts)

    net = material('Net', (0.20, 0.17, 0.11), rough=1)
    parts = [rod((x, 0, 0), (x, 0, 2.1), 0.05, 0.05, wood, 5) for x in (-1.8, 1.8)] + [rod((-1.9, 0, 2.05), (1.9, 0, 2.05), 0.04, 0.04, wood, 5)]
    parts += [rod((-1.7 + i * 0.34, 0, 2.05), (-1.5 + i * 0.30, 0.18 * math.sin(i), 0.45), 0.012, 0.012, net, 3) for i in range(11)]
    parts += [rod((-1.7, 0.05 * z, 0.6 + z * 0.35), (1.7, -0.05 * z, 0.6 + z * 0.35), 0.012, 0.012, net, 3) for z in range(4)]
    finish('nets', parts)

    hay = thatch()
    collide('hayrick', 0, 0, 0, 2.6, 2.6, 2.5)
    finish('hayrick', [drum((0, 0, 0), 1.5, 1.75, 1.5, hay, 12, 0.5), drum((0, 0, 1.5), 1.85, 0.1, 1.5, hay, 12, 0.5)])

    parts = []
    for i in range(12):
        h = 3.1 + 0.25 * math.sin(i * 2.3)
        parts += [rod((-1.65 + i * 0.3, 0, -0.6), (-1.65 + i * 0.3, 0, h), 0.16, 0.15, wood, 7), rod((-1.65 + i * 0.3, 0, h), (-1.65 + i * 0.3, 0, h + 0.4), 0.15, 0.01, wood, 7)]
    collide('palisade', 0, 0, 0, 3.6, 0.4, 3.4)
    finish('palisade', parts)

    # A Keshian border fort, abandoned generations ago.
    rng = random.Random(4)
    parts = []
    for x, y, w, d, h in ((-6, 0, 1.2, 11, 3.6), (0, 6, 12, 1.2, 2.2), (6.5, 2, 1.2, 7, 4.8), (3, -5.5, 6, 1.2, 1.2)):
        n = max(1, round(max(w, d) / 2))
        for i in range(n):
            off = (i + 0.5) / n - 0.5
            hh = max(0.5, h * (0.45 + rng.random() * 0.75))
            sx, sy = (w / n, d) if w > d else (w, d / n)
            px, py = (x + off * w, y) if w > d else (x, y + off * d)
            parts.append(mass((px, py, -1), (sx, sy, hh + 1), brick))
            collide('ruin', px, py, -1, sx, sy, hh + 1)
    parts += [drum((-6, 6, -1), 3.0, 2.7, 6.4, brick, 14)] + [boulder((rng.uniform(-6, 6), rng.uniform(-5, 5), 0.1), (0.5, 0.4, 0.35), i) for i in range(9)]
    collide('ruin', -6, 6, -1, 4.6, 4.6, 6.4)
    finish('ruin', parts)

    # Tsurani field camp: hide and lacquered poles, house banner. No metal.
    hide, lacquer = material('Hide', (0.36, 0.24, 0.13), rough=0.95), material('Lacquer', SHINZAWAI, rough=0.22)
    parts = [gable(4.2, 5.2, 2.2, 0.5, hide, 0.25, 0.06), rod((0, -2.9, 0), (0, -2.9, 3.0), 0.06, 0.06, lacquer, 8), rod((0, 2.9, 0), (0, 2.9, 3.0), 0.06, 0.06, lacquer, 8)]
    collide('tsurani_tent', 0, 0, 0, 4.0, 5.2, 2.4)
    finish('tsurani_tent', parts)
    parts = [rod((0, 0, 0), (0, 0, 4.2), 0.05, 0.05, lacquer, 8), rod((-0.05, 0, 4.1), (0.75, 0, 4.1), 0.035, 0.035, lacquer, 6)]
    parts.append(flag_quad([(0.05, 0, 1.3), (0.7, 0, 1.3), (0.7, 0, 4.08), (0.05, 0, 4.08)], ((0, 0), (1, 0), (1, 1), (0, 1)), material('HouseCloth', (0.03, 0.11, 0.36), rough=1)))
    parts.append(drum((0.375, -0.012, 3.1), 0.2, 0.2, 0.0, material('CrestCord', CREST, rough=1), 14))
    parts[-1].data.transform(Matrix.Translation((0.375, -0.02, 3.2)) @ Matrix.Rotation(math.pi / 2, 4, 'X') @ Matrix.Translation((-0.375, 0.012, -3.1)))
    finish('tsurani_banner', parts)

    parts = [boulder((math.cos(a) * 0.62, math.sin(a) * 0.62, 0.05), (0.17, 0.15, 0.13), i, 1) for i, a in enumerate(i * math.pi / 5 for i in range(10))]
    parts += [rod((math.cos(a) * 0.42, math.sin(a) * 0.42, 0.04), (-math.cos(a) * 0.05, -math.sin(a) * 0.05, 0.34), 0.055, 0.045, dark, 6) for a in (i * 1.26 for i in range(5))]
    finish('campfire', parts)


# --- plants and rocks -------------------------------------------------------------------

def bark(color=(0.16, 0.11, 0.075), name='Bark'):
    def paint(np, u, v):
        def grain(across, along, seed):
            # Smooth noise on a grid that joins up at the edges.
            grid = np.random.default_rng(seed).random((along, across))
            x, y = u * across, v * along
            i, j = np.floor(x).astype(int), np.floor(y).astype(int)
            fx, fy = x - i, y - j
            fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
            at = lambda di, dj: grid[(j + dj) % along, (i + di) % across]
            return (at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy
        plates = np.abs(grain(14, 5, 1) + grain(30, 11, 2) * 0.5 - 0.75) * 2.6  # deep cracks between plates
        fine = grain(60, 26, 3) * 0.6 + grain(150, 60, 4) * 0.4
        moss = np.clip(grain(4, 3, 5) * 2 - 1.1, 0, 1)[..., None]
        tone = np.clip(0.28 + 0.85 * np.clip(plates, 0, 1) ** 0.6 * (0.55 + 0.65 * fine), 0, 1.5)[..., None]
        base = np.array(color)
        return tone * (base * (1 - moss * 0.5) + np.array((0.10, 0.13, 0.05)) * moss * 0.5)
    return image_material(name, 512, paint, 1.0)


def branch(points, radii, mat, sides=7):
    """A tapering limb through a list of points."""
    def build(bm):
        layer = bm.loops.layers.uv.verify()
        rows, run = [], 0
        for i, (p, r) in enumerate(zip(points, radii)):
            p = Vector(p)
            d = (Vector(points[min(i + 1, len(points) - 1)]) - Vector(points[max(i - 1, 0)])).normalized()
            q = d.to_track_quat('Z', 'Y').to_matrix()
            run += (p - Vector(points[i - 1])).length if i else 0
            rows.append(([bm.verts.new(p + q @ Vector((math.cos(a) * r, math.sin(a) * r, 0))) for a in (2 * math.pi * k / sides for k in range(sides))], run))
        for (a, va), (b, vb) in zip(rows, rows[1:]):
            for k in range(sides):
                face = bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
                for loop, uv in zip(face.loops, ((k, va), (k + 1, va), (k + 1, vb), (k, vb))):
                    loop[layer].uv = (uv[0] / sides, uv[1] * 0.35)
    return solid('branch', build, mat)


def tumble(rng):
    return (Matrix.Rotation(rng.random() * 6.3, 3, 'Z') @ Matrix.Rotation(rng.uniform(-0.9, 0.9), 3, 'X'))


def broadleaf(name, seed, height, spread, leaf, wood, trunk=0.38, clusters=70, card=1.9, lift=0.62):
    rng = random.Random(seed)
    lean = Vector((rng.uniform(-.4, .4), rng.uniform(-.4, .4), 0))
    crown = Vector((0, 0, height * lift)) + lean
    parts = [branch([(0, 0, -0.4), (0, 0, 0.15), (lean.x * 0.1, lean.y * 0.1, 0.9), lean * 0.4 + Vector((0, 0, height * 0.3)), crown], [trunk * 1.9, trunk * 1.35, trunk, trunk * 0.8, trunk * 0.35], wood, 12)]
    for i in range(4):  # roots
        a = i * 1.7 + rng.random()
        out = Vector((math.cos(a), math.sin(a), 0))
        parts.append(branch([out * trunk * 0.6 + Vector((0, 0, trunk * 1.3)), out * trunk * 1.7 + Vector((0, 0, 0.06)), out * trunk * 3.2 + Vector((0, 0, -0.25))], [trunk * 0.4, trunk * 0.28, 0.05], wood, 6))
    tips = []
    for i in range(6):
        a = i * 2.4 + rng.random()
        start = Vector((0, 0, height * rng.uniform(0.30, 0.52))) + lean * 0.5
        tip = crown + Vector((math.cos(a), math.sin(a), rng.uniform(-0.1, 0.5))) * spread * 0.62
        mid = (start + tip) / 2 + Vector((0, 0, -0.3))
        parts.append(branch([start, mid, tip], [trunk * 0.42, trunk * 0.26, 0.04], wood, 6))
        tips.append(tip)
        for fork in (-1, 1):
            side = Vector((-math.sin(a), math.cos(a), rng.uniform(0.2, 0.9))) * fork * spread * 0.30
            parts.append(branch([mid, (mid + tip) / 2 + side * 0.6 + Vector((0, 0, 0.3)), tip + side + Vector((0, 0, 0.4))], [trunk * 0.20, trunk * 0.12, 0.02], wood, 4))
    items = []
    for i in range(clusters * 2):
        hub = rng.choice(tips + [crown + Vector((0, 0, height * 0.14))])
        d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 0.75))).normalized()
        items.append((hub + d * spread * rng.uniform(0.12, 0.46), card * rng.uniform(0.55, 0.95), tumble(rng)))
    parts.append(cards(items, leaf, crown - Vector((0, 0, height * 0.12))))
    return finish(name, parts)


def pine(name, seed, height, leaf, wood):
    rng = random.Random(seed)
    parts = [branch([(0, 0, -0.4), (0, 0, 0.3), (0, 0, height * 0.97)], [0.42, 0.27, 0.03], wood, 9)]
    items = []
    layers = 15
    for i in range(layers):
        t = i / (layers - 1)
        z, reach = height * (0.20 + 0.76 * t), (1 - t) ** 0.85 * height * 0.24 + 0.25
        around = max(4, round(8 * (1 - t)))
        for k in range(around):
            a = k * 2 * math.pi / around + i * 0.7 + rng.uniform(-.2, .2)
            long = reach * rng.uniform(0.8, 1.15)
            out = Vector((math.cos(a), math.sin(a), 0))
            tip = Vector((0, 0, z)) + out * long + Vector((0, 0, -long * 0.30))
            if t < 0.8:
                parts.append(branch([(0, 0, z), (Vector((0, 0, z)) + tip) / 2 + Vector((0, 0, 0.12)), tip], [0.055 * (1 - t) + 0.015, 0.03, 0.008], wood, 3))
            size = min(long * 0.95, 1.5) + 0.35
            for f in ((0.98,) if long < 1.1 else (0.52, 1.0)):
                # The card's own up runs out along the branch, drooping at the tip.
                aim = (out + Vector((0, 0, -0.28 - 0.25 * f + rng.uniform(-.1, .1)))).normalized()
                turn = aim.to_track_quat('Z', 'Y').to_matrix() @ Matrix.Rotation(rng.uniform(0.6, 1.0), 3, 'Z')
                items.append((Vector((0, 0, z)) + out * long * f * 0.78 + Vector((0, 0, -long * f * 0.24)), size, turn))
    parts.append(cards(items, leaf, (0, 0, height * 0.30)))
    return finish(name, parts)


def tuft(name, seed, leaf, count, size, spread, height=0.0, wild=0.35):
    rng = random.Random(seed)
    items = []
    for _ in range(count):
        a, r = rng.random() * 6.3, spread * math.sqrt(rng.random())
        s = size * rng.uniform(0.75, 1.2)
        items.append(((math.cos(a) * r, math.sin(a) * r, s * 0.42 + rng.random() * height), s, Matrix.Rotation(a, 3, 'Z') @ Matrix.Rotation(rng.uniform(-wild, wild), 3, 'X')))
    return finish(name, [cards(items, leaf, (0, 0, -0.5))])


def nature():
    wood = bark()
    broadleaf('oak_a', 2, 11, 5.4, leaf_material('OakLeaf', (0.080, 0.135, 0.032)), wood, 0.46, 84, 2.3)
    broadleaf('oak_b', 7, 8.5, 4.6, leaf_material('OakLeafB', (0.105, 0.155, 0.040)), wood, 0.36, 66, 2.1)
    broadleaf('birch', 5, 9, 2.7, leaf_material('BirchLeaf', (0.19, 0.25, 0.06)), bark((0.56, 0.54, 0.50), 'BirchBark'), 0.17, 46, 1.5, 0.66)
    pine('pine_a', 3, 14, leaf_material('PineNeedle', (0.040, 0.085, 0.040), 'sprig'), wood)
    pine('pine_b', 9, 10, leaf_material('PineNeedle', (0.040, 0.085, 0.040), 'sprig'), wood)
    tuft('gorse', 4, leaf_material('Gorse', (0.12, 0.17, 0.04)), 16, 0.95, 0.7, 0.5, 1.0)
    bloom = tuft('gorse_bloom', 5, leaf_material('GorseBloom', (0.62, 0.44, 0.03)), 7, 0.5, 0.75, 0.75, 1.0)
    gorse = bpy.data.objects['gorse']
    finish('gorse', [gorse, bloom])
    tuft('heather', 6, leaf_material('Heather', (0.19, 0.085, 0.155)), 7, 0.48, 0.45)
    fern = leaf_material('Bracken', (0.13, 0.22, 0.04), 'frond')
    items = [((math.cos(a) * 0.34, math.sin(a) * 0.34, 0.36), 0.8 + 0.25 * (i % 3) / 2, Matrix.Rotation(a + math.pi / 2, 3, 'Z') @ Matrix.Rotation(-0.62 - 0.12 * (i % 2), 3, 'X')) for i, a in enumerate(i * 0.9 for i in range(7))]
    finish('bracken', [cards(items, fern, (0, 0, -0.6))])
    for i, (size, seed) in enumerate((((1.5, 1.2, 0.95), 1), ((0.8, 0.95, 0.6), 5), ((2.6, 2.0, 1.9), 8))):
        collide(f'rock_{"abc"[i]}', 0, 0, -0.4, size[0] * 1.5, size[1] * 1.5, size[2] + 0.3)
        finish(f'rock_{"abc"[i]}', [boulder((0, 0, size[2] * 0.25), size, seed, 4)])
    # Sailor's Grief: a leaning pinnacle with drowned teeth around it.
    collide('sailors_grief', 0, 0, -8, 13, 13, 36)
    finish('sailors_grief', [boulder((0, 0, 6), (8, 7, 13), 2, 4, 0.45), boulder((1.5, 1, 17), (4.6, 4, 12), 6, 4, 0.45), boulder((10, 5, -1), (4, 3, 4), 4, 3, 0.5),
                             boulder((-9, 7, -1.5), (3, 4, 4), 7, 3, 0.5), boulder((3, -11, -1.5), (4, 2.6, 3.6), 9, 3, 0.5)])
    parts = [branch([(-2.2, 0, 0.32), (0, 0.15, 0.36), (2.0, 0, 0.30)], [0.36, 0.33, 0.26], wood, 8), branch([(0.6, 0.1, 0.5), (0.9, 0.6, 1.2)], [0.12, 0.03], wood, 5)]
    collide('fallen_log', 0, 0, 0, 4.2, 0.7, 0.6)
    finish('fallen_log', parts)


# --- animals: rigid parts, moved in code by node name ----------------------------------------

def flesh(name, meshes, limit=2200):
    """Melt the balls and rods a beast is blocked out from into one body: skin runs over the joints, and muscle shows under it.
    Thin things, such as horns, toes and beaks, are left as they are."""
    from mathutils.bvhtree import BVHTree
    size = max(max(m.dimensions) for m in meshes)
    grain = max(0.002, min(0.030, size / 60))
    thick = [m for m in meshes if min(m.dimensions) > grain * 3.2]
    if not thick:
        return meshes
    body = join(thick, name)
    skins, corners, faces, kinds = list(body.data.materials), [v.co.copy() for v in body.data.vertices], [tuple(p.vertices) for p in body.data.polygons], [p.material_index for p in body.data.polygons]
    was = BVHTree.FromPolygons(corners, faces)
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    for kind, setup in (('REMESH', dict(mode='VOXEL', voxel_size=grain)), ('CORRECTIVE_SMOOTH', None), ('DECIMATE', None)):
        if kind == 'CORRECTIVE_SMOOTH':
            kind, setup = 'SMOOTH', dict(factor=0.5, iterations=7)
        if kind == 'DECIMATE':
            setup = dict(ratio=min(1, limit / max(1, triangles([body]))))
        step = body.modifiers.new(kind, kind)
        for key, value in setup.items():
            setattr(step, key, value)
        bpy.ops.object.modifier_apply(modifier=step.name)
    mesh = body.data
    for v in mesh.vertices:  # flanks, ribs and folds, finer than the blocking
        n = noise.noise(v.co * (2.2 / size) * 2.6) * 0.012 + noise.noise(v.co * (9 / size)) * 0.007
        v.co += v.normal * n * size
    mesh.materials.clear()
    for skin in skins:
        mesh.materials.append(skin)
    for p in mesh.polygons:
        p.use_smooth = True
        p.material_index = kinds[was.find_nearest(p.center)[2]]
    layer = mesh.uv_layers.new(name='UVMap') if not mesh.uv_layers else mesh.uv_layers[0]
    for p in mesh.polygons:
        for loop in p.loop_indices:
            co = mesh.vertices[mesh.loops[loop].vertex_index].co
            layer.data[loop].uv = ((co.x + co.y) * 1.3, co.z * 1.3)
    return [body, *(m for m in meshes if m not in thick)]


def limb(x, y, top, mat, r, foot=None):
    """A beast's leg with its joints: shoulder, knee and fetlock in front, or thigh, hock and fetlock behind. It faces -Y."""
    hind = y > 0
    # Along the leg: how far down, how far back, and how thick, in shares of its height and of `r`.
    line = ((-0.10, 0.00, 2.0), (0.16, -0.05, 1.85), (0.36, -0.03, 1.15), (0.53, 0.13, 0.80), (0.60, 0.13, 0.66), (0.84, 0.05, 0.52), (0.95, 0.00, 0.60)) if hind else \
        ((-0.08, 0.02, 1.65), (0.14, 0.02, 1.45), (0.34, 0.03, 0.98), (0.52, 0.00, 0.80), (0.60, 0.01, 0.62), (0.84, 0.01, 0.50), (0.95, -0.02, 0.60))
    # The thick end lies flat against the body, not out to the side.
    spots = [(Vector((x - math.copysign(max(0, thick - 1) * r * 0.45, x), y + back * top, max(r * 0.5, top * (1 - down)))), thick * r) for down, back, thick in line]
    parts = [rod(a, b, ra, rb, mat, 9) for (a, ra), (b, rb) in zip(spots, spots[1:])] + [ball(at, (thick * 0.98,) * 3, mat, 9) for at, thick in spots[:-1]]
    hoof = Vector((x, spots[-1][0].y - r * 0.25, r * 0.42))
    return ((x, y, top), parts + [ball(hoof, (r * 0.74, r * 0.98, r * 0.50), foot or mat, 9)])


def add_eyes(obj, y, z, r, color):
    """An eye on each side of a head, set where the skin really is: a lid, a wet iris, a pupil and a glint."""
    from mathutils.bvhtree import BVHTree
    skin = BVHTree.FromPolygons([v.co.copy() for v in obj.data.vertices], [tuple(p.vertices) for p in obj.data.polygons])
    iris, dark = material('Eye' + ''.join(f'{round(c * 99):02d}' for c in color), color, rough=0.08), material('EyePupil', (0.004, 0.004, 0.005), rough=0.05)
    glint, lid = material('EyeGlint', (0.9, 0.9, 0.86), rough=0.2, glow=0.6), material('EyeLid', (0.035, 0.026, 0.020), rough=0.8)
    parts = [obj]
    for s in (-1, 1):
        at, normal, _, _ = skin.ray_cast(Vector((s * 2, y, z)), Vector((-s, 0, 0)))
        if not at:
            continue
        out = (normal if normal.x * s > 0 else Vector((s, 0, 0))).normalized()
        out = (out + Vector((s * 0.6, -0.25, 0))).normalized()
        parts += [ball(at - out * r * 0.25, (r * 1.22, r * 1.42, r * 1.12), lid, 10), ball(at + out * r * 0.18, (r, r, r), iris, 12), ball(at + out * r * 0.62, (r * 0.62,) * 3, dark, 10), ball(at + out * r * 1.10 + Vector((0, -r * 0.18, r * 0.32)), (r * 0.17,) * 3, glint, 6)]
    return join(parts, obj.name)


def animal(name, parts, soft=True, eyes=None):
    """`parts` maps a node name to (pivot, meshes). The first is the root. Things of stone and thorn are not `soft`."""
    root, face = None, 'head' if 'head' in parts else 'body'
    for part, (pivot, meshes) in parts.items():
        obj = join(flesh(f'{name}_{part}', meshes, 500 if part.startswith('leg') else 2200) if soft else meshes, f'{name}_{part}')
        if eyes and part == face:
            obj = add_eyes(obj, *eyes)
        obj.data.transform(Matrix.Translation(-Vector(pivot)))
        obj.location = pivot
        if root:
            obj.parent = root
            obj.location = Vector(pivot) - root.location
        else:
            root = obj
            root.name = name
    return root


def fauna():
    hide, pale, dark = material('DeerHide', (0.30, 0.16, 0.07), rough=0.95), material('DeerPale', (0.55, 0.45, 0.32), rough=1), material('Hoof', (0.03, 0.025, 0.02), rough=0.7)
    antler = material('Antler', (0.42, 0.33, 0.20), rough=0.8)

    leg = lambda x, y, top, mat, r: limb(x, y, top, mat, r * 0.8, dark)

    rack = []
    for s in (-1, 1):
        pts = [(s * 0.05, -0.88, 1.60), (s * 0.18, -0.80, 1.82), (s * 0.27, -0.86, 2.06), (s * 0.22, -0.96, 2.24)]
        rack += [rod(pts[i], pts[i + 1], 0.020 - i * 0.004, 0.016 - i * 0.004, antler, 5) for i in range(3)]
        rack += [rod(pts[1], (s * 0.16, -1.00, 1.94), 0.012, 0.002, antler, 4), rod(pts[2], (s * 0.40, -0.92, 2.18), 0.011, 0.002, antler, 4)]
    animal('deer', {
        'body': ((0, 0, 1.0), [ball((0, 0, 1.02), (0.21, 0.56, 0.25), hide, 14), ball((0, -0.36, 1.08), (0.18, 0.26, 0.26), hide, 12), ball((0, 0.02, 0.90), (0.16, 0.44, 0.16), pale, 10), ball((0, 0.57, 1.08), (0.07, 0.08, 0.12), pale, 8)]),
        'head': ((0, -0.50, 1.18), [rod((0, -0.46, 1.10), (0, -0.80, 1.52), 0.135, 0.075, hide, 9), ball((0, -0.90, 1.55), (0.075, 0.15, 0.085), hide, 10), ball((0, -1.02, 1.51), (0.045, 0.07, 0.045), dark, 8)]
                 + [rod((s * 0.05, -0.82, 1.60), (s * 0.20, -0.78, 1.68), 0.035, 0.004, hide, 5) for s in (-1, 1)] + rack),
        **{f'leg{i}': leg(x, y, 0.92, hide, 0.075) for i, (x, y) in enumerate(((-0.12, -0.38), (0.12, -0.38), (-0.12, 0.40), (0.12, 0.40)))},
    }, eyes=(-0.92, 1.580, 0.020, (0.05, 0.022, 0.010)))
    wool, face = material('Fleece', (0.58, 0.54, 0.45), rough=1), material('SheepFace', (0.08, 0.065, 0.055), rough=0.9)
    fleece = boulder((0, 0, 0.62), (0.27, 0.46, 0.27), 3, 3, 0.16, wool)
    animal('sheep', {
        'body': ((0, 0, 0.62), [fleece]),
        'head': ((0, -0.40, 0.74), [ball((0, -0.54, 0.76), (0.075, 0.14, 0.09), face, 10), ball((0, -0.42, 0.82), (0.11, 0.10, 0.10), wool, 8)] + [rod((s * 0.05, -0.48, 0.80), (s * 0.17, -0.46, 0.76), 0.03, 0.005, face, 5) for s in (-1, 1)]),
        **{f'leg{i}': leg(x, y, 0.46, face, 0.04) for i, (x, y) in enumerate(((-0.13, -0.26), (0.13, -0.26), (-0.13, 0.26), (0.13, 0.26)))},
    }, eyes=(-0.575, 0.785, 0.016, (0.42, 0.24, 0.05)))
    white, grey, beak = material('GullWhite', (0.80, 0.80, 0.78), rough=0.9), material('GullGrey', (0.34, 0.37, 0.41), rough=0.9), material('Beak', (0.75, 0.42, 0.04), rough=0.6)

    def wing(s):
        def build(bm):
            pts = [(0.05, -0.12), (0.34, -0.17), (0.72, -0.02), (0.36, 0.06), (0.05, 0.13)]
            for z in (0.012, -0.012):
                bm.faces.new([bm.verts.new((s * x, y, 0.02 + z * (1 - x))) for x, y in pts])
        return ((s * 0.05, 0, 0.02), [solid('wing', build, grey, smooth=False)])
    animal('gull', {
        'body': ((0, 0, 0), [ball((0, 0, 0), (0.075, 0.21, 0.075), white, 10), ball((0, -0.20, 0.035), (0.05, 0.065, 0.05), white, 8), rod((0, -0.25, 0.03), (0, -0.33, 0.02), 0.016, 0.003, beak, 5), rod((0, 0.16, 0), (0, 0.34, 0.01), 0.04, 0.05, white, 5)]),
        'wing_l': wing(1), 'wing_r': wing(-1),
    }, eyes=(-0.222, 0.048, 0.008, (0.55, 0.42, 0.08)))


GROUPS = {'town': town, 'castle': castle, 'props': props, 'nature': nature, 'fauna': fauna}

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for group in only or GROUPS:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        COLLIDERS.clear()
        GROUPS[group]()
        tiles = bpy.data.materials.get('MI_RoundTiles')
        if tiles:  # weathered: this is a poor frontier, not a rich city
            weather(next(n.image for n in tiles.node_tree.nodes if n.type == 'TEX_IMAGE' and 'BaseColor' in n.image.name), (0.50, 0.46, 0.44))
        for image in bpy.data.images:
            if max(image.size) > 1024:
                image.scale(1024, 1024)
        export(os.path.join(OUT, f'{group}.glb'), export_animations=False, export_image_format='WEBP', export_image_quality=80)
        with open(os.path.join(OUT, f'{group}.json'), 'w', encoding='utf8') as handle:
            json.dump(COLLIDERS, handle, separators=(',', ':'))
            handle.write('\n')
