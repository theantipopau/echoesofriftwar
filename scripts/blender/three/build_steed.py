"""Build the horse the hero rides: one skinned body with a saddle, a bridle and reins. Our own design.

    npm run assets:steed

The grazing horses in build_country.py are rigid pieces, which is enough across a meadow. This one is looked at from
three metres away for as long as you ride it. `src/actors/Steed.ts` moves its bones: there are no clips in the file.
"""
import math
import os
import sys

import bpy
from mathutils import Vector, noise
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_world import OUT, add_eyes, ball, box, export, join, limb, material, rod, triangles  # noqa: E402

TOP = 1.10
#        where a leg leaves the body: right fore, left fore, right hind, left hind
LEGS = ((-0.155, -0.50), (0.155, -0.50), (-0.15, 0.60), (0.15, 0.60))
BONES = {
    'back': (None, (0, 0.45, 1.28), (0, -0.40, 1.30)),
    'neck': ('back', (0, -0.50, 1.36), (0, -0.98, 1.92)),
    'head': ('neck', (0, -0.98, 1.92), (0, -1.36, 1.58)),
    'tail': ('back', (0, 0.84, 1.42), (0, 1.02, 0.95)),
    'tail_end': ('tail', (0, 1.02, 0.95), (0, 1.06, 0.45)),
}
for i, (x, y) in enumerate(LEGS):
    joint = (x, y + (0.13 * TOP if y > 0 else 0.0), TOP * 0.47)
    BONES[f'leg{i}'] = ('back', (x, y, TOP), joint)
    BONES[f'shin{i}'] = (f'leg{i}', joint, (x, y + 0.02, 0.10))
    BONES[f'hoof{i}'] = (f'shin{i}', (x, y + 0.02, 0.10), (x, y - 0.06, 0.0))


def melt(meshes, limit, grain=0.015):
    """Run the blocked-out muscles together under one skin, and keep each patch the colour it was."""
    body = join(meshes, 'steed_body')
    skins = list(body.data.materials)
    was = BVHTree.FromPolygons([v.co.copy() for v in body.data.vertices], [tuple(p.vertices) for p in body.data.polygons])
    kinds = [p.material_index for p in body.data.polygons]
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    for kind, setup in (('REMESH', dict(mode='VOXEL', voxel_size=grain)), ('SMOOTH', dict(factor=0.5, iterations=9)), ('DECIMATE', None)):
        step = body.modifiers.new(kind, kind)
        for key, value in (setup or dict(ratio=min(1, limit / max(1, triangles([body]))))).items():
            setattr(step, key, value)
        bpy.ops.object.modifier_apply(modifier=step.name)
    mesh = body.data
    for v in mesh.vertices:
        v.co += v.normal * (noise.noise(v.co * 3.2) * 0.010 + noise.noise(v.co * 9) * 0.003)
    mesh.materials.clear()
    for skin in skins:
        mesh.materials.append(skin)
    layer = mesh.uv_layers.new(name='UVMap') if not mesh.uv_layers else mesh.uv_layers[0]
    for p in mesh.polygons:
        p.use_smooth, p.material_index = True, kinds[was.find_nearest(p.center)[2]]
        for loop in p.loop_indices:
            co = mesh.vertices[mesh.loops[loop].vertex_index].co
            layer.data[loop].uv = ((co.x + co.y) * 1.3, co.z * 1.3)
    return body


def bind(obj, weigh):
    """`weigh` gives a corner its bones and their shares."""
    groups = {}
    for v in obj.data.vertices:
        shares = weigh(v.co)
        whole = sum(shares.values())
        for bone, share in shares.items():
            groups.setdefault(bone, obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)).add([v.index], share / whole, 'REPLACE')
    return obj


def near(co):
    """The four nearest bones, the closest by far the strongest."""
    def gap(a, b):
        a, b = Vector(a), Vector(b)
        along = max(0, min(1, (co - a).dot(b - a) / (b - a).length_squared))
        return (co - a.lerp(b, along)).length
    spans = {name: max(0.01, gap(a, b) - (0.19 if name == 'back' else 0.05 if name in ('neck', 'head') else 0.0)) for name, (_, a, b) in BONES.items() if not name.startswith('tail')}
    return {name: spans[name] ** -4 for name in sorted(spans, key=spans.get)[:4]}


def ring(centre, wide, tall, mat, thick, lean=0.0, count=18):
    """A strap round something: `lean` tips the top of it back."""
    at = [Vector((centre[0] + wide * math.sin(a), centre[1] + lean * math.cos(a), centre[2] + tall * math.cos(a))) for a in (k * math.tau / count for k in range(count + 1))]
    return [rod(a, b, thick, thick, mat, 6) for a, b in zip(at, at[1:])]


def steed():
    hide, points, hoof, sock = material('SteedHide', (0.23, 0.115, 0.050), rough=0.8), material('PointHide', (0.040, 0.026, 0.020), rough=0.8), material('Hoof', (0.05, 0.04, 0.035), rough=0.7), material('SockHide', (0.52, 0.46, 0.38), rough=0.85)
    mane = material('SteedMane', (0.022, 0.016, 0.013), rough=0.9)
    leather, dark = material('SaddleLeather', (0.17, 0.075, 0.032), rough=0.6), material('BridleLeather', (0.070, 0.035, 0.018), rough=0.6)
    wool, trim, iron = material('BlanketWool', (0.10, 0.15, 0.19), rough=1), material('BlanketWoolPale', (0.40, 0.33, 0.21), rough=1), material('SteelDull', (0.26, 0.26, 0.27), 0.7, 0.5)

    blocks = [
        ball((0, 0.05, 1.22), (0.265, 0.66, 0.31), hide, 20), ball((0, 0.10, 1.08), (0.225, 0.48, 0.21), hide, 16),                       # barrel and belly
        ball((0, -0.46, 1.23), (0.215, 0.30, 0.32), hide, 16), ball((0, -0.59, 1.18), (0.170, 0.15, 0.20), hide, 14),                      # shoulders and breast
        ball((0, -0.30, 1.47), (0.085, 0.27, 0.13), hide, 12),                                                                             # withers
        ball((0, 0.62, 1.28), (0.235, 0.32, 0.30), hide, 16), ball((0, 0.44, 1.42), (0.15, 0.30, 0.14), hide, 12),                          # croup and loin
        rod((0, -0.46, 1.32), (0, -0.74, 1.62), 0.215, 0.150, hide, 14), rod((0, -0.74, 1.62), (0, -0.97, 1.90), 0.150, 0.108, hide, 14),  # neck
        ball((0, -1.00, 1.88), (0.098, 0.145, 0.125), hide, 14), rod((0, -1.02, 1.86), (0, -1.30, 1.635), 0.100, 0.066, hide, 14),         # skull and nose
        ball((0, -0.99, 1.77), (0.062, 0.120, 0.100), hide, 12), rod((0, -1.02, 1.74), (0, -1.27, 1.575), 0.055, 0.036, hide, 10),         # cheek and jaw
        ball((0, -1.335, 1.60), (0.064, 0.072, 0.074), points, 12), ball((0, -1.315, 1.545), (0.045, 0.050, 0.036), points, 10),           # muzzle and lip
        rod((0, 0.80, 1.43), (0, 0.93, 1.30), 0.050, 0.036, hide, 8),                                                                     # dock
    ]
    blocks += [ball((s * 0.13, 0.62, 1.10), (0.115, 0.215, 0.27), hide, 12) for s in (-1, 1)] + [ball((s * 0.125, -0.48, 1.10), (0.095, 0.155, 0.22), hide, 12) for s in (-1, 1)]
    for i, (x, y) in enumerate(LEGS):
        _, parts = limb(x, y, TOP, hide, 0.079, hoof)
        for part in parts:  # black below the knee, but for one white sock
            low = sum((v.co.z for v in part.data.vertices)) / len(part.data.vertices)
            if low < 0.52 and part.data.materials[0].name.startswith('SteedHide'):
                part.data.materials[0] = sock if i == 3 and low < 0.36 else points
        blocks += parts
    body = add_eyes(melt(blocks, 9000), -1.085, 1.865, 0.021, (0.040, 0.018, 0.008))
    # A blaze down the face.
    body.data.materials.append(sock)
    for p in body.data.polygons:
        c = p.center
        if abs(c.x) < 0.030 - 0.010 * (c.z - 1.75) and -1.29 < c.y < -1.06 and p.normal.z > 0.35 and p.normal.y < 0:
            p.material_index = len(body.data.materials) - 1
    made = [bind(body, near)]

    def tack(bone, parts):
        made.append(bind(join(parts, f'steed_{len(made)}'), bone if callable(bone) else lambda _co: {bone: 1}))

    tack('head', [rod((s * 0.055, -0.955, 1.955), (s * 0.075, -0.965, 2.045), 0.034, 0.030, hide, 8) for s in (-1, 1)] + [rod((s * 0.075, -0.965, 2.045), (s * 0.066, -0.985, 2.135), 0.030, 0.004, hide, 8) for s in (-1, 1)])
    # Mane: locks off the crest that all fall to the right, and a forelock.
    locks = []
    for k in range(26):
        t = k / 25
        crest = Vector((0, -0.42, 1.55)).lerp(Vector((0, -0.93, 2.02)), t) + Vector((0, 0.03, 0.02 * math.sin(math.pi * t)))
        long, sway = 0.25 + 0.05 * math.sin(k * 2.3), 0.02 * math.sin(k * 1.7)
        out = 0.175 - 0.075 * t
        mid = crest + Vector((-out * 0.85, 0.02 + sway, -long * 0.38))
        end = crest + Vector((-out * 1.08, 0.05 + sway * 2, -long))
        locks += [rod(crest, mid, 0.024, 0.021, mane, 5), rod(mid, end, 0.021, 0.004, mane, 5)]
    tack(near, locks)
    tack('head', [rod((s * 0.012, -0.985, 2.01), (s * 0.025, -1.10, 1.90), 0.022, 0.018, mane, 5) for s in (-1, 0, 1)] + [rod((s * 0.025, -1.10, 1.90), (s * 0.018, -1.18, 1.79), 0.018, 0.004, mane, 5) for s in (-1, 0, 1)])
    hairs = []
    for k in range(15):
        a = k * 2.4
        spread = 0.045 * math.sqrt(k / 15)
        root, mid, end = Vector((math.cos(a) * spread * 0.5, 0.91, 1.35 + math.sin(a) * spread * 0.5)), Vector((math.cos(a) * spread * 1.6, 1.04 + math.sin(a) * spread, 0.98)), Vector((math.cos(a) * spread * 1.4, 1.05 + math.sin(a) * spread, 0.44 + 0.05 * math.sin(k * 1.9)))
        hairs += [rod(root, mid, 0.024, 0.032, mane, 5), rod(mid, mid.lerp(end, 0.55), 0.032, 0.026, mane, 5), rod(mid.lerp(end, 0.55), end, 0.026, 0.004, mane, 5)]
    tack(lambda co: {'tail': max(0.001, min(1, (co.z - 0.75) / 0.35)), 'tail_end': max(0.001, min(1, (1.10 - co.z) / 0.35))}, hairs)

    # Blanket: the upper half of a shell a finger thicker than the barrel.
    skin = BVHTree.FromPolygons([v.co.copy() for v in body.data.vertices], [tuple(p.vertices) for p in body.data.polygons])

    def drape(y0, y1, reach, lift, mat, rows, across=18):
        import bmesh
        bm = bmesh.new()
        grid = []
        for j in range(rows + 1):
            line = []
            for i in range(across + 1):
                a = -reach + 2 * reach * i / across
                aim = Vector((math.sin(a), 0, math.cos(a)))
                y = y0 + (y1 - y0) * j / rows
                hit = skin.ray_cast(Vector((0, y, 1.20)) + aim, -aim)[0] or Vector((0, y, 1.20)) + aim * 0.3
                line.append(bm.verts.new(hit + aim * lift))
            grid.append(line)
        for a, b in zip(grid, grid[1:]):
            for i in range(across):
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new('drape')
        bm.to_mesh(mesh)
        bm.free()
        layer = mesh.uv_layers.new(name='UVMap')
        for p in mesh.polygons:
            p.use_smooth = True
            for loop in p.loop_indices:
                co = mesh.vertices[mesh.loops[loop].vertex_index].co
                layer.data[loop].uv = (co.y * 1.3, co.z * 1.3)
        mesh.materials.append(mat)
        obj = bpy.data.objects.new('drape', mesh)
        bpy.context.collection.objects.link(obj)
        thick = obj.modifiers.new('Thick', 'SOLIDIFY')
        thick.thickness, thick.offset = 0.012, 1
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier='Thick')
        return obj
    gear = [drape(-0.36, 0.42, 1.45, 0.010, wool, 12), drape(-0.39, -0.35, 1.47, 0.013, trim, 1), drape(0.41, 0.45, 1.47, 0.013, trim, 1)]
    gear += [drape(-0.20, 0.20, 1.18, 0.028, leather, 8), drape(-0.05, 0.02, 3.1, 0.022, dark, 1, 40)]
    top = 1.555
    gear += [ball((0, 0.04, top), (0.150, 0.255, 0.045), leather, 16), ball((0, -0.215, top + 0.055), (0.095, 0.045, 0.085), leather, 12), ball((0, 0.285, top + 0.060), (0.160, 0.045, 0.095), leather, 12)]
    # A rolled cloak behind the saddle.
    gear += [rod((-0.25, 0.41, top + 0.02), (0.25, 0.41, top + 0.02), 0.070, 0.070, trim, 12)] + [rod((x, 0.41, top + 0.02), (x + 0.018, 0.41, top + 0.02), 0.076, 0.076, dark, 12) for x in (-0.16, 0.14)]
    for s in (-1, 1):
        foot = Vector((s * 0.345, -0.10, 0.80))
        gear += [rod((s * 0.262, -0.02, 1.36), foot + Vector((0, 0, 0.12)), 0.013, 0.013, dark, 5)]
        gear += [rod(foot + Vector((0, 0, 0.12)), foot + Vector((s * d, 0, 0)), 0.008, 0.008, iron, 5) for d in (-0.055, 0.055)] + [box(tuple(foot), (0.12, 0.05, 0.014), iron)]
    tack('back', gear)

    straps = ring((0, -1.215, 1.665), 0.086, 0.088, dark, 0.008, 0.055) + ring((0, -0.995, 1.865), 0.113, 0.150, dark, 0.008, 0.045)
    for s in (-1, 1):
        straps += [rod((s * 0.108, -1.01, 1.88), (s * 0.084, -1.20, 1.665), 0.008, 0.008, dark, 5), rod((s * 0.084, -1.20, 1.665), (s * 0.064, -1.265, 1.590), 0.008, 0.008, dark, 5), ball((s * 0.068, -1.265, 1.588), (0.010, 0.024, 0.024), iron, 8)]
    tack('head', straps)
    bit, hand = Vector((0.070, -1.265, 1.588)), Vector((0.045, -0.29, 1.665))
    reins = []
    for s in (-1, 1):
        line = [bit.lerp(hand, t) + Vector((0.13 * math.sin(math.pi * t), 0, -0.13 * math.sin(math.pi * t))) for t in (k / 10 for k in range(11))]
        reins += [rod(Vector((a.x * s, a.y, a.z)), Vector((b.x * s, b.y, b.z)), 0.007, 0.007, dark, 5) for a, b in zip(line, line[1:])]

    def slack(co):
        t = max(0.0, min(1.0, (co.y + 1.265) / 0.975))
        return {'head': (1 - t) ** 2 + 0.0001, 'neck': 2 * t * (1 - t) + 0.0001, 'back': t ** 2 + 0.0001}
    tack(slack, reins)

    for part in made:  # joining matches UV layers by name
        for i, layer in enumerate(part.data.uv_layers):
            layer.name = 'UVMap' if i == 0 else f'Extra{i}'
    whole = join(made, 'steed_mesh')
    print('TRIS steed', triangles([whole]))

    data = bpy.data.armatures.new('steed')
    armature = bpy.data.objects.new('steed', data)
    bpy.context.collection.objects.link(armature)
    bpy.ops.object.select_all(action='DESELECT')
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (parent, head, tail) in BONES.items():
        bone = data.edit_bones.new(name)
        bone.head, bone.tail = head, tail
        if parent:
            bone.parent = data.edit_bones[parent]
    bpy.ops.object.mode_set(mode='OBJECT')
    whole.parent = armature
    whole.modifiers.new('Armature', 'ARMATURE').object = armature


if __name__ == '__main__':
    bpy.ops.wm.read_factory_settings(use_empty=True)
    steed()
    export(os.path.join(OUT, 'steed.glb'), export_animations=False)
    with open(os.path.join(OUT, 'steed.json'), 'w', encoding='utf8') as handle:
        handle.write('{}\n')
